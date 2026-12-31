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

const str = (value: unknown) => (typeof value === 'string' ? value : '');

// ---- 찾을 말 ----
// What a search site is given: the neighbourhood, the building and the 평수. Never the customer's name, a phone number, the
// 동·호, or anything written after them (people note door codes there). Staff see the words and can change them first.

const REGION = /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$|.(특별시|광역시|특별자치시|특별자치도|도|시|군|구)$/;
const NEIGHBOURHOOD = /^[가-힣]+\d*(동|읍|면|리)$|^[가-힣]+\d+가$/;
const ROAD = /^[가-힣0-9]+(로|길)$/;
const LOT = /^(산|\d+(-\d+)?(번지)?)$/;
// 105동, 제105동, A동, 가동, 105동1201호, 1201호, 3층, 지하1층, 101-1201.
const UNIT = /^([가-힣]동|제?[0-9A-Za-z]+동(제?\d+호)?|제?[0-9A-Za-z]+호|(지하|지상|[Bb])?\d+층|지하|\d+(-\d+)*)$/;
// '한빛아파트105동': written together, unlike the neighbourhoods 다라1동 and 다라10동.
const JOINED_UNIT = /([가-힣A-Za-z])(제?(?:\d{3,4}동|\d{1,4}동(?=\s*제?\d+호)|\d{3,4}호))/g;
const AREA = /^\d+(\.\d+)?평(형|대)?$/;
const WORK = /^(리모델링|인테리어|공사|현장|시공|올수리|부분|전체|신축|상담|견적|철거|고객|고객님|님|씨|댁)$/;
const PERSON_TITLE = /^(고객님?|님|씨|댁|고객님댁|님댁|사모님|사장님|대표님)$/;
const WITH_PERSON_TITLE = /.(고객님?|님|님댁|고객님댁)$/;
const PERSON_NAME = /^[가-힣]{2,4}$/;

function wordsOf(text: string, customerName: string): string[] {
  const name = customerName.trim().replace(/\s+/g, ' ');
  let plain = ` ${text.replace(/\d{2,4}-\d{3,4}-\d{4}/g, ' ').replace(/[(),]/g, ' ').replace(JOINED_UNIT, '$1 $2').replace(/\s+/g, ' ')} `;
  if (name.includes(' ')) plain = plain.split(name).join(' ');
  const words: string[] = [];
  for (const word of plain.split(' ')) {
    if (!word || word === name) continue;
    if (PERSON_TITLE.test(word)) {
      // '홍길동 고객님': the name before it goes too.
      if (words.length && PERSON_NAME.test(words[words.length - 1])) words.pop();
      continue;
    }
    if (WITH_PERSON_TITLE.test(word)) continue;
    words.push(word);
  }
  return words;
}

function buildingOf(words: string[]): string {
  const kept: string[] = [];
  for (const word of words) {
    if (AREA.test(word) || WORK.test(word)) continue;
    if (UNIT.test(word)) {
      if (kept.length) break;
      continue;
    }
    kept.push(word);
  }
  return kept.slice(0, 4).join(' ');
}

type Place = { neighbourhood: string; building: string };

// '가나시 다라동 12-3 한빛아파트 105동': the regions, the neighbourhood, the road and the lot head it; the building follows.
function placeOf(words: string[]): Place {
  let index = 0;
  let neighbourhood = '';
  while (index < words.length && REGION.test(words[index])) index += 1;
  for (let lot = false; index < words.length; index += 1) {
    const word = words[index];
    if (LOT.test(word)) lot = true;
    else if (!lot && NEIGHBOURHOOD.test(word) && (!neighbourhood || /[읍면]$/.test(neighbourhood))) neighbourhood = word;
    else if (!ROAD.test(word)) break;
  }
  return { neighbourhood, building: buildingOf(words.slice(index)) };
}

function placeOfAddress(address: string, customerName: string): Place {
  const place: Place = { neighbourhood: '', building: '' };
  // '(다라동, 한빛아파트)', as the address search writes it.
  for (const [, group] of address.matchAll(/\(([^()]*)\)/g)) {
    for (const part of group.split(',')) {
      const inside = placeOf(wordsOf(part, customerName));
      place.neighbourhood ||= inside.neighbourhood;
      place.building ||= inside.building;
    }
  }
  const outside = placeOf(wordsOf(address.replace(/\([^()]*\)/g, ' '), customerName));
  return { neighbourhood: place.neighbourhood || outside.neighbourhood, building: place.building || outside.building };
}

export type PlanSearchSite = { title?: string; address?: string; area?: string; customerName?: string };

// '다라동 한빛아파트 32평 평면도', or '' when neither the address nor the title names a building.
export function planSearchText(site: PlanSearchSite): string {
  const customerName = str(site.customerName);
  const title = str(site.title);
  let { neighbourhood, building } = placeOfAddress(str(site.address), customerName);
  if (!building) {
    const words = wordsOf(title, customerName);
    const fromTitle = placeOf(words);
    building = fromTitle.building || buildingOf(words);
    neighbourhood ||= fromTitle.building ? fromTitle.neighbourhood : '';
  }
  if (!building) return '';
  const area = Number(str(site.area)) || Number(/(\d+(?:\.\d+)?)\s*평/.exec(title)?.[1]) || 0;
  return [building.startsWith(neighbourhood) ? '' : neighbourhood, building, area >= 1 ? `${Math.floor(area)}평` : '', '평면도'].filter(Boolean).join(' ');
}

// 부동산 is searched by the building's name alone: no 평수, type or 평면도.
export function landSearchText(text: string): string {
  const words = text.trim().split(/\s+/);
  const name = words.filter((word) => !AREA.test(word) && !/^(평면도|도면|구조도|타입|type|\d{2,3}(\.\d+)?[a-z]?\d?(㎡|m²|m2|타입)?)$/i.test(word));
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
