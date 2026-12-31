// 도면 그림 of a site (spec docs/superpowers/specs/2026-12-31-site-floor-plans-design.md): a floor plan staff found or
// snapped, kept with the site. Pure rules shared by /api/manager/site-plans, 견적 작업, the staff phone and Node tests;
// relative .ts imports only. Staff only: nothing here reaches a customer page.
import { isOfficeRecordId } from './mobile-overview.ts';
import { todayInSeoul, type ProgressPhotoView, type StoredProgressPhoto } from './site-progress.ts';

export const SITE_PLANS_COLLECTION = 'sitePlans';
export const MAX_PLANS_PER_SITE = 10;
export const PLAN_NAME_MAX = 40;

const PLAN_ID = /^pl-[0-9a-f]{24}$/;
const PLAN_PHOTO_PATHNAME = /^plans\/[0-9a-f]{24}\.(jpg|png|webp)$/;

export const isPlanId = (value: unknown): value is string => typeof value === 'string' && PLAN_ID.test(value);
export const isPlanPhotoPathname = (value: unknown): value is string => typeof value === 'string' && PLAN_PHOTO_PATHNAME.test(value);

// Made in the browser, once per picture: the same picture sent again after a lost answer is stored once.
export const newPlanId = () => `pl-${Array.from(globalThis.crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('')}`;

const str = (value: unknown) => (typeof value === 'string' ? value : '');

// ---- 찾을 말 ----
// What a search site is given: the neighbourhood, the building and the 평수. Staff note names, phone numbers and door codes in
// an address or a title in every way there is, so this does not hunt for what to leave out: it keeps only what reads as a
// building's name, in the place where one stands, and stops at the first word that does not. Too little is fine (staff see
// the words and can type), too much is not.

const REGION = /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$|.(특별시|광역시|특별자치시|특별자치도|도|시|군|구)$/;
const NEIGHBOURHOOD = /^[가-힣]+\d*(동|읍|면|리)$|^[가-힣]+\d+가$/;
const ROAD = /^[가-힣0-9]+(로|길)$/;
const LOT = /^(산|\d+(-\d+)?(번지)?)$/;
// 105동, 제105동, A동, 가동, 105동1201호, 105동1201, 1201호, 3층, 지하1층, 101-1201, 105-1201호, B.
const UNIT = /^([가-힣]동|[A-Za-z]|제?[0-9A-Za-z]+동(제?\d+호?)?|제?[0-9A-Za-z]+호|(지하|지상|B)?\d+층|지하|지상|옥탑|[\d-]+호?)$/i;
const WORK = /^(리모델링|인테리어|공사|현장|시공|올수리|부분|전체|신축|상담|견적|철거)$/;
const NOTE = /비번|비밀|번호|현관|세대|열쇠|연락|전화|문의|남편|아내|와이프|부인|입주|이사|방문|경비|관리실|담당|소개|지인|주차|호출/;
const PERSON_TITLE = /^(고객님?|님|씨|댁|고객님댁|님댁|사모님|사장님|대표님)$/;
const WITH_PERSON_TITLE = /^.+(고객님?|님|님댁|고객님댁)$|^[가-힣]{2,4}씨$/;
const PERSON_NAME = /^[가-힣]{2,4}$/;
const SURNAMED = /^[김이박최정강조윤장임한오서신권황안송류전홍고문양손배백허유남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국][가-힣]{2}$/;
const KIND = /(아파트|에이피티|apt|빌라|빌딩|상가|오피스텔|맨션|멘션|타워|주택|단지|마을|캐슬|타운|하우스|플라자|프라자|센터|스퀘어|빌리지|팰리스|파크|뷰|빌|힐스|시티|가든|연립|다세대)$/i;
const BRAND = /푸르지오|자이|래미안|힐스테이트|더샵|편한세상|아이파크|센트레빌|꿈에그린|포레나|비발디|우미린|어울림|베르디움|써밋|하늘채|휴먼시아|주공|데시앙|스위첸|예가|플래티넘|블루밍|코아루|파라곤|풍경채|유보라|해링턴|위브|아너스|부영|사랑으로|스타힐스|더휴|로얄듀크|메르디앙|신동아|극동|벽산|대림|현대|삼성|대우|우성|한신|한양|쌍용|청구|건영|삼익/;
const SERIAL = /^제?\d{1,2}(차|단지|블록|블럭)$/;
// '1차아파트', '푸르지오': a name only together with the word before it.
const BARE = /^(제?\d{1,2}(차|단지)?)?(아파트|apt|빌라|빌딩|상가|오피스텔|맨션|타워|주택|단지|연립)$|^(푸르지오|자이|래미안|힐스테이트|더샵|e편한세상|아이파크|주공|현대|삼성|대우|우성|한신|한양|쌍용)/i;

const isNamed = (word: string) => KIND.test(word) || BRAND.test(word);
const isPersonLike = (word: string) => SURNAMED.test(word) && !isNamed(word);

// '김철수 고객님' -> '김철수'.
const bareName = (name: string) => name.replace(/[^가-힣A-Za-z0-9 ]/g, ' ').replace(/\s*(고객님?|님|씨|댁)\s*$/, '').replace(/\s+/g, ' ').trim();

function wordsOf(text: string, customerName: string): string[] {
  const name = bareName(customerName);
  let plain = text
    .replace(/\d+(\.\d+)?\s*평(형|대)?/g, ' ')
    .replace(/e\s*-?\s*편한/gi, 'e편한')
    .replace(/[^가-힣A-Za-z0-9\s-]/g, ' ')
    // A hyphen joins numbers (12-3, 105-1201); anything else it only separates.
    .replace(/(?<!\d)-|-(?!\d)/g, ' ')
    // '한빛아파트105동', unlike the neighbourhoods 다라1동 and 다라10동.
    .replace(/([가-힣A-Za-z])(제?(?:\d{3,}|\d{1,2}동(?=\s*제?\d+호)))/g, '$1 $2')
    .replace(/([가-힣])([A-Za-z]동)/g, '$1 $2')
    .replace(/\s+/g, ' ');
  if (name.length >= 3) plain = plain.split(name).join(' ');
  const words: string[] = [];
  for (const word of plain.split(' ')) {
    if (!word || word === name || WITH_PERSON_TITLE.test(word)) continue;
    if (PERSON_TITLE.test(word)) {
      // '홍길동 고객님': the name before it goes too.
      if (words.length && PERSON_NAME.test(words[words.length - 1])) words.pop();
      continue;
    }
    words.push(word);
  }
  return words;
}

// sure: the first word stands where a building's name does (after the lot of an address). Otherwise only a word that names a
// building by itself is taken.
function buildingOf(words: string[], sure: boolean): string {
  const kept: string[] = [];
  let before = '';
  for (const word of words) {
    if (NOTE.test(word)) break;
    if (kept.length) {
      if (!SERIAL.test(word) && !isNamed(word)) break;
      kept.push(word);
    } else if (UNIT.test(word)) {
      // What follows a 호 without a building before it is a note, unless it names a building.
      sure = false;
      before = '';
    } else if (WORK.test(word) || (isPersonLike(word) && !NEIGHBOURHOOD.test(word))) {
      if (!WORK.test(word)) sure = false;
      before = '';
    } else if (isPersonLike(word)) {
      before = '';
    } else if (isNamed(word) || (sure && word.length >= 2)) {
      if (before && BARE.test(word)) kept.push(before);
      kept.push(word);
    } else {
      before = word.length >= 2 ? word : '';
    }
  }
  return kept.slice(0, 5).join(' ');
}

type Place = { neighbourhood: string; building: string };

// '가나시 다라동 12-3 한빛아파트 105동': the regions, the neighbourhood, the road and the lot head it; the building follows.
function placeOfAddress(address: string, customerName: string): Place {
  // '… (다라동, 한빛아파트)', as the address search writes it. Any other bracket is a note.
  const listed = /\(([^(),]*)(?:,([^()]*))?\)/.exec(address);
  const [head = ''] = wordsOf(listed?.[1] ?? '', customerName);
  const inBrackets = NEIGHBOURHOOD.test(head) ? { neighbourhood: head, building: buildingOf(wordsOf(listed?.[2] ?? '', customerName), true) } : null;

  const words = wordsOf(address.replace(/\([^()]*\)?/g, ' '), customerName);
  let index = 0;
  let neighbourhood = '';
  let lot = false;
  while (index < words.length && REGION.test(words[index])) index += 1;
  for (; index < words.length; index += 1) {
    const word = words[index];
    if (LOT.test(word)) lot = true;
    else if (!lot && NEIGHBOURHOOD.test(word) && (!neighbourhood || /[읍면]$/.test(neighbourhood))) neighbourhood = word;
    else if (lot || !ROAD.test(word)) break;
  }
  return {
    neighbourhood: inBrackets?.neighbourhood || neighbourhood,
    building: inBrackets?.building || buildingOf(words.slice(index), true),
  };
}

// A title is looser: '홍길동 한빛아파트', '다라동 동백 105동 1901호'. A word that names no building by itself counts only when a
// 동·호 follows, and '김기동' is not read as a neighbourhood.
function placeOfTitle(title: string, customerName: string): Place {
  const words = wordsOf(title, customerName);
  let index = 0;
  while (index < words.length && REGION.test(words[index])) index += 1;
  const isPlace = /(동|읍)$/.test(words[index] ?? '') && NEIGHBOURHOOD.test(words[index]) && !UNIT.test(words[index]);
  const neighbourhood = isPlace && !isPersonLike(words[index]) ? words[index] : '';
  const rest = words.slice(isPlace ? index + 1 : index);
  return { neighbourhood, building: buildingOf(rest, rest.some((word) => UNIT.test(word))) };
}

export type PlanSearchSite = { title?: string; address?: string; area?: string; customerName?: string };

// '다라동 한빛아파트 32평 평면도', or '' when neither the address nor the title names a building.
export function planSearchText(site: PlanSearchSite): string {
  const customerName = str(site.customerName);
  const title = str(site.title);
  let { neighbourhood, building } = placeOfAddress(str(site.address), customerName);
  if (!building) {
    const fromTitle = placeOfTitle(title, customerName);
    building = fromTitle.building;
    neighbourhood ||= fromTitle.neighbourhood;
  }
  if (!building) return '';
  const area = Number(/^\s*(\d+(?:\.\d+)?)/.exec(str(site.area))?.[1]) || Number(/(\d+(?:\.\d+)?)\s*평/.exec(title)?.[1]) || 0;
  return [building.startsWith(neighbourhood) ? '' : neighbourhood, building, area >= 1 ? `${Math.floor(area)}평` : '', '평면도'].filter(Boolean).join(' ');
}

// 부동산 is searched by the building's name alone: no 평수, type or 평면도.
export function landSearchText(text: string): string {
  const words = text.trim().split(/\s+/);
  const name = words.filter((word) => !/^(평면도|도면|구조도|타입|type|\d+(\.\d+)?평(형|대)?|\d{2,3}(\.\d+)?[a-z]?\d?(㎡|m²|m2|타입)?)$/i.test(word));
  return (name.length ? name : words).join(' ');
}

export const naverImageUrl = (text: string) => `https://search.naver.com/search.naver?where=image&query=${encodeURIComponent(text.trim())}`;
export const naverLandUrl = (text: string) => `https://fin.land.naver.com/search?q=${encodeURIComponent(landSearchText(text))}`;

// ---- the picture ----

export function cleanPlanName(value: unknown): string {
  return str(value).replace(/\s+/g, ' ').trim().slice(0, PLAN_NAME_MAX).trim() || '도면';
}

// The first picture of what was pasted, dropped or picked; an error to show when there were only other files.
export function pickPlanFile<T extends { type: string }>(files: readonly T[]): { file: T } | { error: string } | null {
  if (files.length === 0) return null;
  const file = files.find((item) => item.type.startsWith('image/'));
  if (file) return { file };
  if (files.some((item) => item.type === 'application/pdf')) return { error: 'PDF는 바로 넣을 수 없어요. 화면을 캡처해서 Ctrl+V로 넣어 주세요.' };
  return { error: '그림 파일만 넣을 수 있어요. JPG나 PNG로 넣어 주세요.' };
}

// Larger than the other photos, so the sizes written on a plan stay readable. Vercel refuses a request near 4.5MB.
export const PLAN_IMAGE_SIZES = [
  { edge: 2400, quality: 0.9 },
  { edge: 1600, quality: 0.82 },
] as const;
const PLAN_REQUEST_BYTES = 3_800_000;

export async function shrinkPlan<F, B extends { size: number }>(
  file: F,
  resize: (file: F, maxEdge: number, quality: number) => Promise<{ blob: B; width: number; height: number }>,
): Promise<{ blob: B; width: number; height: number }> {
  let shrunk = await resize(file, PLAN_IMAGE_SIZES[0].edge, PLAN_IMAGE_SIZES[0].quality);
  if (shrunk.blob.size > PLAN_REQUEST_BYTES) shrunk = await resize(file, PLAN_IMAGE_SIZES[1].edge, PLAN_IMAGE_SIZES[1].quality);
  return shrunk;
}

// ---- records ----

export type SitePlan = { id: string; siteId: string; name: string; photo: StoredProgressPhoto; createdAt: string; createdByName: string };
// What a browser receives: a signed picture URL, never a pathname, and no login id.
export type SitePlanView = Omit<SitePlan, 'photo'> & { photo: ProgressPhotoView };

export function newPlanRecord(
  input: { id: string; siteId: string; name: string; photo: StoredProgressPhoto },
  author: { loginId: string; name: string },
  nowIso: string,
): Record<string, unknown> {
  return {
    _id: input.id,
    siteId: input.siteId,
    name: cleanPlanName(input.name),
    photo: input.photo,
    createdAt: nowIso,
    createdBy: author.loginId,
    createdByName: (author.name || author.loginId).slice(0, 80),
  };
}

export function toSitePlan(record: Record<string, unknown> | null | undefined): SitePlan | null {
  if (!record || !isPlanId(record._id) || !isOfficeRecordId(record.siteId)) return null;
  const photo = record.photo as Record<string, unknown> | null | undefined;
  if (typeof photo !== 'object' || photo === null || !isPlanPhotoPathname(photo.pathname)) return null;
  return {
    id: record._id,
    siteId: record.siteId,
    name: cleanPlanName(record.name),
    photo: { id: str(photo.id), pathname: photo.pathname, width: Number(photo.width) || 0, height: Number(photo.height) || 0 },
    createdAt: str(record.createdAt),
    createdByName: str(record.createdByName),
  };
}

export function parsePlanDelete(body: unknown): { ok: true; id: string } | { ok: false; error: string } {
  const input = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  if (input.action !== 'delete') return { ok: false, error: '알 수 없는 요청입니다.' };
  return isPlanId(input.id) ? { ok: true, id: input.id } : { ok: false, error: '도면을 찾을 수 없어요.' };
}

// '84A 타입 · 2026.12.31 김위브' for one plan, '84A 타입 외 2장' for more (newest first, as the server sends them).
export function planSummary(plans: ReadonlyArray<Pick<SitePlanView, 'name' | 'createdAt' | 'createdByName'>>): string {
  if (plans.length === 0) return '';
  const [plan] = plans;
  if (plans.length > 1) return `${plan.name} 외 ${plans.length - 1}장`;
  const time = Date.parse(plan.createdAt);
  const day = Number.isNaN(time) ? '' : todayInSeoul(time).replace(/-/g, '.');
  const made = [day, plan.createdByName].filter(Boolean).join(' ');
  return made ? `${plan.name} · ${made}` : plan.name;
}
