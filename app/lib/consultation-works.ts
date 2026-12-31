// 상담 신청의 공사 고르기 (spec docs/superpowers/specs/2026-12-31-consultation-email-works-design.md): the list of parts and
// works staff keep in 상담 설문 편집, what a customer picks from it, and the text that is stored. No imports, so node tests
// load this file directly.

// One part of the space (욕실) and the works in it. hiddenFor: the question groups (주거 공간, 상업 공간, …) it is not shown
// to, so that a group added later sees every part until staff say otherwise.
export type WorkPart = { id: string; name: string; works: string[]; hiddenFor: string[] };
export type WorksConfig = { title: string; parts: WorkPart[] };
// Part id → the works picked in it, or WHOLE_PART alone.
export type WorkPicks = Record<string, string[]>;

// '전체' comes first in every part by itself; it is never in the list.
export const WHOLE_PART = '전체';
export const WORK_SCOPE_PARTIAL = '부분 공사';
export const WORK_SCOPES = [
  { value: '전체 공사', note: '공간 전체를 한 번에 바꿔요' },
  { value: WORK_SCOPE_PARTIAL, note: '필요한 곳만 골라요' },
  { value: '아직 정하지 못했어요', note: '상담하면서 정할게요' },
] as const;

// Small enough for a phone, and the longest possible answer stays under CONSULTATION_FIELD_LIMITS.workDetail.
export const WORK_LIMITS = { parts: 15, works: 15, name: 16 } as const;

const part = (id: string, name: string, works: string[], hiddenFor: string[] = []): WorkPart => ({ id, name, works, hiddenFor });

// Shown until staff save their own. 'residential' and 'commercial' are the ids of the two question groups the survey starts with.
export const DEFAULT_WORKS: WorksConfig = {
  title: '어떤 공사를 생각하고 계세요?',
  parts: [
    part('bath', '욕실', ['타일', '변기·세면대', '샤워부스·욕조', '천장·환풍기']),
    part('kitchen', '주방', ['싱크대', '상판', '수전·후드', '벽 타일']),
    part('rooms', '거실·방', ['도배', '바닥', '문·몰딩', '조명', '붙박이장'], ['commercial']),
    part('entrance', '현관', ['중문', '신발장', '바닥 타일'], ['commercial']),
    part('balcony', '발코니·창', ['샷시(창호)', '확장', '바닥·도장', '수납장'], ['commercial']),
    part('hall', '매장·사무실', ['바닥', '벽·천장', '조명', '파티션·유리', '가구·집기'], ['residential']),
    part('sign', '간판·외부', ['간판', '어닝', '외벽', '출입문'], ['residential']),
    part('systems', '설비', ['전기', '배관·난방', '단열', '에어컨']),
  ],
};

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const texts = (value: unknown) => (Array.isArray(value) ? [...new Set(value.map(text).filter(Boolean))] : []);

function freeId(taken: ReadonlySet<string>) {
  let index = 1;
  while (taken.has(`part-${index}`)) index += 1;
  return `part-${index}`;
}

// The saved list, read as far as it makes sense. No list saved: the starting one. An emptied list stays empty.
export function readWorks(value: unknown): WorksConfig {
  const saved = value && typeof value === 'object' ? (value as { title?: unknown; parts?: unknown }) : {};
  if (!Array.isArray(saved.parts)) return DEFAULT_WORKS;
  const ids = new Set<string>();
  const parts: WorkPart[] = [];
  for (const item of saved.parts.slice(0, WORK_LIMITS.parts)) {
    const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const name = text(entry.name);
    if (!name) continue;
    const savedId = text(entry.id);
    const id = savedId && !ids.has(savedId) ? savedId : freeId(ids);
    ids.add(id);
    parts.push({ id, name, works: texts(entry.works).filter((work) => work !== WHOLE_PART).slice(0, WORK_LIMITS.works), hiddenFor: texts(entry.hiddenFor) });
  }
  return { title: text(saved.title) || DEFAULT_WORKS.title, parts };
}

export function workPartsFor(works: WorksConfig, groupId: string): WorkPart[] {
  return works.parts.filter((item) => !item.hiddenFor.includes(groupId));
}

// '전체' and the single works of a part replace each other.
export function togglePick(picks: WorkPicks, target: WorkPart, work: string): WorkPicks {
  const current = picks[target.id] || [];
  let next: string[];
  if (current.includes(work)) next = current.filter((item) => item !== work);
  else if (work === WHOLE_PART) next = [WHOLE_PART];
  else next = [...current.filter((item) => item !== WHOLE_PART), work];
  const { [target.id]: _replaced, ...rest } = picks;
  return next.length ? { ...rest, [target.id]: next } : rest;
}

// What is picked among the parts on screen, in the order of the list.
export function pickedParts(parts: readonly WorkPart[], picks: WorkPicks): Array<{ name: string; works: string[] }> {
  return parts
    .map((item) => ({ name: item.name, works: [WHOLE_PART, ...item.works].filter((work) => picks[item.id]?.includes(work)) }))
    .filter((item) => item.works.length > 0);
}

export function countPicks(parts: readonly WorkPart[], picks: WorkPicks): number {
  return pickedParts(parts, picks).reduce((sum, item) => sum + item.works.length, 0);
}

// The stored answer: one line per part, '욕실: 타일, 천장'.
export function workDetailText(parts: readonly WorkPart[], picks: WorkPicks): string {
  return pickedParts(parts, picks)
    .map((item) => `${item.name}: ${item.works.join(', ')}`)
    .join('\n');
}

// Both stored answers on one line, for the notification mail and the site memo.
export function wantedWorkText(scope: unknown, detail: unknown): string {
  const lines = text(detail).split('\n').map((line) => line.trim()).filter(Boolean).join(' / ');
  const chosen = text(scope);
  if (!lines) return chosen;
  return chosen ? `${chosen} (${lines})` : lines;
}

// ---- 상담 설문 편집 ----

// Typed works, several separated by commas. problem: why one was left out ('' for a repeat among others that were added).
export function addWorks(target: WorkPart, typed: string): { part: WorkPart; problem: string } {
  const works = [...target.works];
  let repeated = '';
  let problem = '';
  for (const work of typed.split(',').map((item) => item.trim()).filter(Boolean)) {
    if (work === WHOLE_PART) repeated = `‘${WHOLE_PART}’는 자동으로 붙어요.`;
    else if (work.length > WORK_LIMITS.name) problem = `공사 이름은 ${WORK_LIMITS.name}자 이내로 적어 주세요.`;
    else if (works.includes(work)) repeated = '이미 있는 공사예요.';
    else if (works.length >= WORK_LIMITS.works) problem = `한 부분에 ${WORK_LIMITS.works}개까지 넣을 수 있어요.`;
    else works.push(work);
  }
  if (works.length === target.works.length) return { part: target, problem: problem || repeated };
  return { part: { ...target, works }, problem };
}

export function addPart(works: WorksConfig): WorksConfig {
  if (works.parts.length >= WORK_LIMITS.parts) return works;
  return { ...works, parts: [...works.parts, part(freeId(new Set(works.parts.map((item) => item.id))), '', [])] };
}

export function movePart(works: WorksConfig, index: number, by: -1 | 1): WorksConfig {
  const to = index + by;
  if (to < 0 || to >= works.parts.length) return works;
  const parts = [...works.parts];
  [parts[index], parts[to]] = [parts[to], parts[index]];
  return { ...works, parts };
}

// Why the list cannot be saved yet, '' when it can: nothing staff typed may go missing without a word.
export function worksProblem(works: WorksConfig): string {
  if (works.parts.some((item) => !item.name.trim() && item.works.length > 0)) return '이름이 없는 부분이 있어요. 이름을 적거나 빼 주세요.';
  const names = works.parts.map((item) => item.name.trim()).filter(Boolean);
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  return twice ? `‘${twice}’이(가) 두 개 있어요. 이름을 바꾸거나 하나를 빼 주세요.` : '';
}

// What is saved once worksProblem is '': the named parts, without the groups that are gone.
export function cleanWorks(works: WorksConfig, groupIds: readonly string[]): WorksConfig {
  const read = readWorks(works);
  return { ...read, parts: read.parts.map((item) => ({ ...item, hiddenFor: item.hiddenFor.filter((id) => groupIds.includes(id)) })) };
}
