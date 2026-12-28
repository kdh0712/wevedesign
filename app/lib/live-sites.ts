// 홈페이지 공사 안내문 (첫 화면 띠 + 안내문 줄): which sites the public homepage shows as under construction, and exactly
// what it says about them. Staff turn a site on and tick its photos in 홈페이지 관리 > 공사 안내문; everything else is
// filled from the site and its 공정표.
//
// The homepage is public, so nothing typed freely leaves this file: the place is a 시·군·구 and a 동·읍·면 read out of the
// address, the kind is a word from the list below, and the size is a number. A site title, a customer name, a phone number,
// an apartment name or a 동·호수 can therefore never appear. Nor does it say how the work is going: no 공정, no count of
// days, not even until the start (대표, 2026-12-28).
// Pure, so Node tests load it directly. Spec: docs/superpowers/specs/2026-12-28-live-site-notices-design.md
// (공사안내문 on the 서류 출력 tab, the paper put up for the neighbours, is app/lib/site-notice.ts.)
import { parseHolidays, pickScheduleEstimate, summarizeSchedule, type ProgressScheduleTask } from './site-progress.ts';
import { isDateKey, scheduleTaskEnd } from './schedule-calendar.ts';
import { NO_REGION, siteRegion } from './site-folders.ts';

export type LiveSiteState = 'working' | 'upcoming' | 'done';

/** group: a word of LIVE_ROOMS or LIVE_WORKS, whichever the site is sorted by, or '' when staff chose none */
export type LiveSitePhoto = { id: string; date: string; width: number; height: number; group: string };

export type LiveSite = {
  key: string;
  state: LiveSiteState;
  /** '의왕시 내손동' */
  place: string;
  /** '아파트', or '' when the site's kind is not one of the known words */
  kind: string;
  /** '32평' or '' */
  size: string;
  startDate: string;
  endDate: string;
  /** Days until an upcoming site starts; null without a start date or once it has come */
  startsInDays: number | null;
  photos: LiveSitePhoto[];
};

export const LIVE_SITE_MAX_PHOTOS = 12;

/**
 * What the photos of a site can be sorted by in the popup: the place (위치별) or the kind of work (공사별). Chosen from these
 * lists, never typed; the popup lists them in this order, the works as they follow each other on a site.
 */
export const LIVE_ROOMS = ['현관', '거실', '주방', '안방', '작은방', '드레스룸', '화장실', '다용도실', '베란다', '복도', '입구', '홀', '외관'];
export const LIVE_WORKS = ['철거', '창호', '설비', '난방', '단열', '방수', '전기', '에어컨', '목공', '금속', '유리', '타일', '욕실', '필름', '도장', '도배', '바닥', '중문', '가구', '조명', '외부', '청소'];
export type LiveGroupBy = 'room' | 'work';

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function liveSiteState(status: unknown): LiveSiteState | null {
  if (status === '시공중') return 'working';
  if (status === '계약') return 'upcoming';
  if (status === '완료') return 'done';
  return null;
}

// 구 of a city (동안구), 동 (평촌동, 산본2동), 읍, 면. A building wing (가동, 나동) is one of the counting letters and 동.
const DISTRICT = /^[가-힣]{1,4}구$/;
const NEIGHBOURHOOD = /^[가-힣]{1,5}\d{0,2}(?:동|읍|면)$/;
const BUILDING_WING = /^[가나다라마바사아자차카타파하]동$/;
const isNeighbourhood = (word: string) => NEIGHBOURHOOD.test(word) && !BUILDING_WING.test(word);

/**
 * '경기 의왕시 내손로 12 (내손동, 포일자이) 101동 1203호' → '의왕시 내손동'. The 동 is taken only right after the 시·군·구, or as
 * the first word in parentheses (how a road-name address writes it), so '상가동' or '101동' further on is never read as one.
 * '' when the address names no 시·군: the notice is then not shown.
 */
export function publicPlace(address: unknown): string {
  const written = text(address);
  const region = siteRegion(written);
  if (region === NO_REGION) return '';
  const words = written.replace(/\([^)]*\)?/g, ' ').split(/[\s,[\]]+/).filter(Boolean);
  const at = words.findIndex((word) => siteRegion(word) === region || word.replace(/특례시$/, '시') === region);
  let next = at + 1;
  const district = DISTRICT.test(words[next] || '') ? words[next] : '';
  if (district) next += 1;
  const inParentheses = text(/\(([^,)]*)/.exec(written)?.[1]).split(/\s+/)[0] || '';
  const neighbourhood = [words[next] || '', inParentheses].find(isNeighbourhood) || '';
  return [region, neighbourhood || district].filter(Boolean).join(' ');
}

const KINDS = ['아파트', '빌라', '단독주택', '주택', '오피스텔', '상가', '오피스', '사무실'];
export const publicKind = (siteType: unknown): string => (KINDS.includes(text(siteType)) ? text(siteType) : '');

export function publicSize(area: unknown): string {
  const match = /^(\d{1,4})(?:\.\d+)?\s*평?$/.exec(text(area));
  return match && Number(match[1]) > 0 ? `${Number(match[1])}평` : '';
}

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
function scheduleTasks(scheduleJson: unknown): ProgressScheduleTask[] {
  try {
    const parsed: unknown = JSON.parse(text(scheduleJson) || '[]');
    return Array.isArray(parsed) ? parsed.filter((task): task is ProgressScheduleTask => typeof task === 'object' && task !== null) : [];
  } catch {
    return [];
  }
}

function publicSchedule(estimates: ReadonlyArray<Record<string, unknown>>, today: string) {
  const none = { startDate: '', endDate: '' };
  const estimate = pickScheduleEstimate([...estimates]);
  if (!estimate) return none;
  const holidays = parseHolidays(estimate.holidaysJson);
  // Each task ends on the day the manager calendar shows, as on the customer's progress page.
  const tasks = scheduleTasks(estimate.scheduleJson).map((task) => ({ ...task, endDate: scheduleTaskEnd(task, holidays) || task.endDate }));
  const summary = summarizeSchedule(tasks, today);
  return summary ? { startDate: summary.startDate, endDate: summary.endDate } : none;
}

type SiteRecord = Record<string, unknown> | null | undefined;

/** What the homepage says about one site, without its photos; null when the site cannot be shown (see liveSiteProblem). */
export function buildLiveSite(site: SiteRecord, estimates: ReadonlyArray<Record<string, unknown>>, today: string): Omit<LiveSite, 'key' | 'photos'> | null {
  if (!site || site.deletedAt) return null;
  const state = liveSiteState(site.status);
  const place = publicPlace(site.address);
  if (!state || !place) return null;
  const schedule = publicSchedule(estimates, today);
  const ahead = state === 'upcoming' && isDateKey(schedule.startDate) ? daysBetween(today, schedule.startDate) : 0;
  return {
    state,
    place,
    kind: publicKind(site.siteType),
    size: publicSize(site.area),
    startDate: schedule.startDate,
    endDate: schedule.endDate,
    startsInDays: ahead > 0 ? ahead : null,
  };
}

/** Why a turned-on site is not on the homepage, for the manager; '' when it is shown. */
export function liveSiteProblem(site: SiteRecord): string {
  if (!site || site.deletedAt) return '삭제된 현장입니다.';
  if (!liveSiteState(site.status)) return '계약, 시공중, 완료 상태인 현장만 홈페이지에 나옵니다.';
  if (!publicPlace(site.address)) return "주소에서 시·군을 찾지 못했습니다. 현장 주소를 '의왕시 내손동'처럼 시부터 적으면 나옵니다.";
  return '';
}

const STATE_ORDER: Record<LiveSiteState, number> = { working: 0, upcoming: 1, done: 2 };

/**
 * 시공 중 first (the latest start first), then 계약 완료 (the nearest start first), then 완공 (the latest end first). Within each,
 * the sites with photos come before those without.
 */
export function sortLiveSites<T extends Pick<LiveSite, 'state' | 'startDate' | 'endDate'> & { photos: readonly unknown[] }>(sites: readonly T[]): T[] {
  return [...sites].sort((a, b) => {
    if (a.state !== b.state) return STATE_ORDER[a.state] - STATE_ORDER[b.state];
    if (!a.photos.length !== !b.photos.length) return a.photos.length ? -1 : 1;
    if (a.state === 'upcoming') return (a.startDate || '9999').localeCompare(b.startDate || '9999');
    return a.state === 'working' ? b.startDate.localeCompare(a.startDate) : b.endDate.localeCompare(a.endDate);
  });
}

// ---- What staff chose, one record per site (Firestore homepageLiveSites/<siteId>) ----

// A photo keeps both words, so changing groupBy and back loses nothing.
export type LivePhotoPick = { updateId: string; photoId: string; room: string; work: string };
export type LiveSiteChoice = { on: boolean; groupBy: LiveGroupBy; photos: LivePhotoPick[] };

export const readGroupBy = (value: unknown): LiveGroupBy => (value === 'work' ? 'work' : 'room');
const known = (words: readonly string[], value: unknown) => (words.includes(text(value)) ? text(value) : '');

const PICK_ID = /^[A-Za-z0-9_-]{1,80}$/;

/** The chosen photos as saved or as sent by the manager: known shape only, each photo once, at most LIVE_SITE_MAX_PHOTOS. */
export function readPhotoPicks(value: unknown): LivePhotoPick[] {
  if (!Array.isArray(value)) return [];
  const picks: LivePhotoPick[] = [];
  for (const item of value) {
    const updateId = text((item as LivePhotoPick | null)?.updateId);
    const photoId = text((item as LivePhotoPick | null)?.photoId);
    if (!PICK_ID.test(updateId) || !PICK_ID.test(photoId) || picks.some((pick) => pick.photoId === photoId)) continue;
    picks.push({ updateId, photoId, room: known(LIVE_ROOMS, item.room), work: known(LIVE_WORKS, item.work) });
  }
  return picks.slice(0, LIVE_SITE_MAX_PHOTOS);
}

type PhotoRecord = { _id: string; siteId: string; reportDate: string; photos: ReadonlyArray<{ id: string; pathname: string; width: number; height: number }> };
export type ChosenPhoto = LiveSitePhoto & { pathname: string };

/** The chosen photos that still exist in this site's own records, newest day first. pathname stays on the server. */
export function chosenPhotos(siteId: string, { photos: picks, groupBy }: Pick<LiveSiteChoice, 'photos' | 'groupBy'>, updates: ReadonlyArray<PhotoRecord | null>): ChosenPhoto[] {
  const groups = new Map(picks.map((pick) => [`${pick.updateId}/${pick.photoId}`, pick[groupBy]]));
  return updates
    .filter((update): update is PhotoRecord => update !== null && update.siteId === siteId)
    .sort((a, b) => b.reportDate.localeCompare(a.reportDate))
    .flatMap((update) =>
      update.photos
        .filter((photo) => photo.id && groups.has(`${update._id}/${photo.id}`))
        .map((photo) => ({ id: photo.id, pathname: photo.pathname, date: update.reportDate, width: photo.width, height: photo.height, group: groups.get(`${update._id}/${photo.id}`) || '' })),
    );
}

const GROUP_ORDER = [...LIVE_ROOMS, ...LIVE_WORKS];
/**
 * The photos by place or by work, in the order of the lists above; those without a word come last as 기타. When no photo has
 * one there is a single group with no name, and the popup then shows no list.
 */
export function photosByGroup<T extends Pick<LiveSitePhoto, 'group'>>(photos: readonly T[]): Array<{ name: string; photos: T[] }> {
  const groups = GROUP_ORDER.map((name) => ({ name, photos: photos.filter((photo) => photo.group === name) })).filter((group) => group.photos.length > 0);
  const rest = photos.filter((photo) => !GROUP_ORDER.includes(photo.group));
  if (rest.length) groups.push({ name: groups.length ? '기타' : '', photos: rest });
  return groups;
}

// ---- The words on the homepage ----

export const livePlaceText = (site: Pick<LiveSite, 'place' | 'kind'>) => [site.place, site.kind].filter(Boolean).join(' ');

const monthDay = (date: string) => (isDateKey(date) ? `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일` : '');
export const liveDateText = monthDay;

export function livePeriodText({ startDate, endDate }: Pick<LiveSite, 'startDate' | 'endDate'>): string {
  return monthDay(startDate) && monthDay(endDate) ? `${monthDay(startDate)} ~ ${monthDay(endDate)}` : '';
}

export function countLiveSites(sites: ReadonlyArray<Pick<LiveSite, 'state'>>) {
  const count = (state: LiveSiteState) => sites.filter((site) => site.state === state).length;
  return { working: count('working'), upcoming: count('upcoming'), done: count('done') };
}

/** '시공 중 3곳, 계약 완료 2곳' */
export function liveCountText(sites: ReadonlyArray<Pick<LiveSite, 'state'>>): string {
  const { working, upcoming, done } = countLiveSites(sites);
  return [working && `시공 중 ${working}곳`, upcoming && `계약 완료 ${upcoming}곳`, done && `완공 ${done}곳`].filter(Boolean).join(', ');
}

/** The strip's last words about the sites not started yet: '1월에 시작합니다', '1월부터 시작합니다', or '곧 시작합니다'. */
export function upcomingStartText(sites: ReadonlyArray<Pick<LiveSite, 'state' | 'startDate' | 'startsInDays'>>): string {
  const months = [...new Set(sites.filter((site) => site.state === 'upcoming' && site.startsInDays !== null).map((site) => site.startDate.slice(0, 7)))].sort();
  if (!months.length) return '곧 시작합니다';
  return `${Number(months[0].slice(5))}월${months.length > 1 ? '부터' : '에'} 시작합니다`;
}

export const livePhotoSrc = (id: string, width: 640 | 1600) => `/api/live-sites/photo/${encodeURIComponent(id)}?w=${width}`;
