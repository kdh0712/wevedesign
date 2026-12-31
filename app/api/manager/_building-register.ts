import type { BuildingLot } from '../../lib/site-address.ts';

// 건축물대장 전유공용면적 (spec docs/superpowers/specs/2026-12-31-site-address-search-design.md): one home's 전용 and 공급 area
// by its lot, 동 and 호, from 국토교통부 건축HUB (data.go.kr 15134735). Only type imports, so Node tests load it directly.

const ENDPOINT = 'https://apis.data.go.kr/1613000/BldRgstHubService/getBrExposPubuseAreaInfo';
const PAGE_ROWS = 100;
const MAX_PAGES = 10;
const M2_PER_PYEONG = 3.305785;
// 전용 ÷ 공급 of a home. Outside it the shared rows were not what we take them for.
const MIN_PRIVATE_SHARE = 0.55;
const MAX_PRIVATE_SHARE = 0.92;

type Row = Record<string, unknown>;
export type RegisterFailure = 'key' | 'limit' | 'down';
export type UnitArea = { privateArea: number; supplyArea: number | null; pyeong: number | null };
export type UnitRequest = { lot: BuildingLot; dong: string; ho: string };
export type AreaLookup = ({ ok: true; found: true } & UnitArea) | { ok: true; found: false; reason: 'none' | 'several' } | Refusal;
// detail: what the service answered (status and its own code), for the server log only.
type Refusal = { ok: false; reason: RegisterFailure; detail: string };
type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

// The same name however it is written: '제101동', '101동' and '0101' are '101'; '1502호' is '1502'.
const nameKey = (value: unknown, word: '동' | '호') =>
  text(value).replace(/\s+/g, '').replace(/^제(?=\d)/, '').replace(new RegExp(`${word}$`), '').replace(/^0+(?=\d)/, '').toUpperCase();

export function parseUnitRequest(body: unknown): { request: UnitRequest } | { error: string } {
  const { lot, dong, ho } = (body && typeof body === 'object' ? body : {}) as { lot?: Partial<BuildingLot> | null; dong?: unknown; ho?: unknown };
  const numbers = /^\d{1,4}$/;
  if (!lot || typeof lot !== 'object' || !/^\d{10}$/.test(text(lot.bcode)) || !numbers.test(text(lot.bun)) || !numbers.test(text(lot.ji))) {
    return { error: '주소를 다시 찾아 주세요.' };
  }
  const unit = { dong: text(dong), ho: text(ho) };
  if (!nameKey(unit.ho, '호')) return { error: '호수를 넣어 주세요.' };
  if (![unit.dong, unit.ho].every((name) => /^[가-힣A-Za-z0-9\s-]{0,20}$/.test(name))) return { error: '동·호를 확인해 주세요.' };
  return { request: { lot: { bcode: text(lot.bcode), mountain: lot.mountain === true, bun: text(lot.bun), ji: text(lot.ji) }, ...unit } };
}

export function registerUrl(key: string, lot: BuildingLot, unit: { dong?: string; ho: string }, page = 1): string {
  // 공공데이터포털 shows the key twice, as it is and URL-encoded; either may have been pasted.
  let serviceKey = key.trim();
  if (/%[0-9a-f]{2}/i.test(serviceKey)) serviceKey = decodeURIComponent(serviceKey);
  const query = new URLSearchParams({
    serviceKey,
    sigunguCd: lot.bcode.slice(0, 5),
    bjdongCd: lot.bcode.slice(5),
    platGbCd: lot.mountain ? '1' : '0',
    bun: lot.bun.padStart(4, '0'),
    ji: lot.ji.padStart(4, '0'),
    ...(unit.dong ? { dongNm: unit.dong } : {}),
    hoNm: unit.ho,
    numOfRows: String(PAGE_ROWS),
    pageNo: String(page),
    _type: 'json',
  });
  return `${ENDPOINT}?${query}`;
}

// The service refuses in several shapes: a plain word with 401/403, XML with a message even when JSON was asked, or a
// result code.
export function readRegister(status: number, body: string): { ok: true; rows: Row[]; total: number } | Refusal {
  type Envelope = { response?: { header?: { resultCode?: unknown }; body?: { items?: { item?: Row | Row[] } | ''; totalCount?: unknown } } };
  let data: Envelope | null = null;
  try {
    // The register's key may come as a number too long for JavaScript, and two homes would then share one: kept as text.
    data = JSON.parse(body.replace(/("mgmBldrgstPk"\s*:\s*)(\d+)/g, '$1"$2"')) as Envelope | null;
  } catch {
    data = null;
  }
  const code = text(data?.response?.header?.resultCode);
  if (status === 200 && data?.response && (/^0+$/.test(code) || code === '03')) {
    const items = data.response.body?.items;
    const item = items && typeof items === 'object' ? items.item : undefined;
    const rows = Array.isArray(item) ? item : item ? [item] : [];
    return { ok: true, rows, total: Number(data.response.body?.totalCount) || rows.length };
  }
  const detail = [String(status), code || /<returnAuthMsg>([A-Z_]{1,80})</.exec(body)?.[1]].filter(Boolean).join(' ');
  if (status === 429 || code === '22' || /LIMITED_NUMBER/i.test(body)) return { ok: false, reason: 'limit', detail };
  const refused = status === 401 || status === 403 || ['20', '30', '31', '32'].includes(code);
  if (refused || /SERVICE_KEY|ACCESS_DENIED|DEADLINE_HAS_EXPIRED|UNREGISTERED_IP/i.test(body)) return { ok: false, reason: 'key', detail };
  return { ok: false, reason: 'down', detail };
}

// 주거공용 is the shared area above ground (계단, 복도, 현관, 벽체); 지하층, 관리사무소, 노인정 and the like are 그 밖의 공용
// (주택공급에 관한 규칙), which 공급면적 leaves out.
const OTHER_SHARED = /지하|주차|관리|경비|기계|전기|발전|펌프|저수|정화조|방재|노인|경로|보육|어린이|유치원|놀이|주민|커뮤니티|운동|헬스|휘트니스|독서|도서|문고|회의|창고|대피|재활용|쓰레기|상가|근린/;
const HOME_SHARED = /계단|복도|현관|승강|엘리베이터|홀|벽/;
// Kept with a home but not lived in.
const NOT_LIVED_IN = /대피|주차|창고/;
const isShared = (row: Row) => text(row.exposPubuseGbCd) === '2';
const isAboveGround = (row: Row) => text(row.mainAtchGbCd) !== '1' && text(row.flrGbCdNm) !== '지하' && !/지하/.test(text(row.etcPurps));

const round2 = (value: number) => Math.round(value * 100) / 100;
const sumArea = (rows: Row[]) => rows.reduce((sum, row) => sum + (Number(row.area) || 0), 0);

// One home's rows. null without a 전용 area.
export function unitArea(rows: Row[]): UnitArea | null {
  const own = rows.filter((row) => text(row.exposPubuseGbCd) === '1' && text(row.mainAtchGbCd) !== '1');
  const lived = own.filter((row) => !NOT_LIVED_IN.test(text(row.etcPurps)));
  const privateArea = sumArea(lived.length > 0 ? lived : own);
  if (!(privateArea > 0)) return null;
  const shared = rows.filter((row) => isShared(row) && isAboveGround(row));
  const others = shared.filter((row) => OTHER_SHARED.test(text(row.etcPurps)));
  // One row for both kinds ('계단실, 전기실') cannot be split.
  const mixed = others.some((row) => HOME_SHARED.test(text(row.etcPurps)));
  const supplyArea = privateArea + sumArea(shared.filter((row) => !others.includes(row)));
  const share = privateArea / supplyArea;
  if (mixed || share < MIN_PRIVATE_SHARE || share > MAX_PRIVATE_SHARE) return { privateArea: round2(privateArea), supplyArea: null, pyeong: null };
  return { privateArea: round2(privateArea), supplyArea: round2(supplyArea), pyeong: Math.round(supplyArea / M2_PER_PYEONG) };
}

export async function lookupBuildingArea(key: string, request: UnitRequest, fetchImpl: FetchLike, signal?: AbortSignal): Promise<AreaLookup> {
  const dong = nameKey(request.dong, '동');
  const ho = nameKey(request.ho, '호');
  // As it was typed too: a register that keeps '0101' only answers to that.
  const typedHo = request.ho.replace(/[\s호]/g, '');
  const hoNames = [...new Set(ho.endsWith('층') ? [ho] : [`${ho}호`, ho, `${typedHo}호`, typedHo])];

  const ask = async (unit: { dong?: string; ho: string }) => {
    const rows: Row[] = [];
    let total = 0;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      let answer: ReturnType<typeof readRegister>;
      try {
        const response = await fetchImpl(registerUrl(key, request.lot, unit, page), { signal, cache: 'no-store' });
        answer = readRegister(response.status, await response.text());
      } catch {
        answer = { ok: false, reason: 'down', detail: 'no answer' };
      }
      if (!answer.ok) return answer;
      rows.push(...answer.rows);
      total = answer.total;
      if (answer.rows.length === 0 || rows.length >= total) break;
    }
    // cut: not read to its end, so a home in it may lack some of its rows.
    return { ok: true as const, cut: rows.length < total, rows: rows.filter((row) => nameKey(row.hoNm, '호') === ho) };
  };

  // The rows of one question only: two questions may bring the same rows, and adding them up would double the area.
  const search = async (units: { dong?: string; ho: string }[], pick: (rows: Row[]) => Row[]): Promise<AreaLookup> => {
    const answers = await Promise.all(units.map(ask));
    for (const answer of answers) {
      const rows = answer.ok && !answer.cut ? pick(answer.rows) : [];
      if (rows.length === 0) continue;
      if (new Set(rows.map((row) => [row.mgmBldrgstPk, row.dongNm, row.bldNm].map(text).join('|'))).size > 1) return { ok: true, found: false, reason: 'several' };
      const area = unitArea(rows);
      if (area) return { ok: true, found: true, ...area };
    }
    const refusals = answers.flatMap((answer) => (answer.ok ? [] : [answer]));
    const refusal = (['key', 'limit', 'down'] as const).map((reason) => refusals.find((item) => item.reason === reason)).find(Boolean);
    if (refusal) return refusal;
    return { ok: true, found: false, reason: answers.some((answer) => answer.ok && answer.cut) ? 'several' : 'none' };
  };

  const byHo = hoNames.map((name) => ({ ho: name }));
  if (!dong) return search(byHo, (rows) => rows);

  const first = await search(
    [`${dong}동`, dong].flatMap((name) => hoNames.map((door) => ({ dong: name, ho: door }))),
    (rows) => rows.filter((row) => nameKey(row.dongNm, '동') === dong),
  );
  if (!first.ok || first.found || first.reason === 'several') return first;
  // The 동 may be written another way, stand in the building's name, or not be kept at all (a single building).
  return search(byHo, (rows) => {
    const lastWord = (row: Row) => text(row.bldNm).split(/\s+/).pop() || '';
    const named = rows.filter((row) => nameKey(row.dongNm, '동') === dong || (/동$/.test(lastWord(row)) && nameKey(lastWord(row), '동') === dong));
    if (named.length > 0) return named;
    return rows.every((row) => !text(row.dongNm) && !/동$/.test(lastWord(row))) ? rows : [];
  });
}
