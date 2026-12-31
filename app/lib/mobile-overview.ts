// What the staff phone app shows (spec docs/superpowers/specs/2026-10-20-staff-mobile-app-design.md §4–6).
// Pure functions only, shared by GET /api/manager/mobile/overview, the consultation API and the phone screens.
import { parseHolidays, pickScheduleEstimate, summarizeSchedule, type ProgressScheduleTask } from './site-progress.ts';
import { scheduleTaskEnd } from './schedule-calendar.ts';
import { isActiveEstimate } from './site-estimate-trash.ts';

export type MobileTab = 'today' | 'sites' | 'chat' | 'schedule' | 'report' | 'consultations';

export type MobileTask = {
  id: string;
  name: string;
  state: 'done' | 'active' | 'upcoming' | 'delayed';
  percent: number;
  startDate: string;
  endDate: string;
  vendorName?: string;
  vendorPhone?: string;
  // 주말 제외 (spec 2026-12-06): the task does not work on Saturday or Sunday.
  skipWeekends?: boolean;
};

export type MobileSite = {
  id: string;
  title: string;
  address: string;
  status: string;
  customerName: string;
  customerPhone?: string;
  // The PC site form's 메모 (internal), shown read-only on the phone.
  memo?: string;
  schedule: { percent: number; startDate: string; endDate: string; tasks: MobileTask[] } | null;
};

export type MobileConsultation = {
  id: string;
  name: string;
  phone?: string;
  createdAt: string;
  status: string;
  siteType: string;
  areaRange: string;
  reason: string;
  // 상담 신청's 이메일 and 원하는 공사; '' on older ones.
  email: string;
  workScope: string;
  workDetail: string;
  timeline: string;
  region: string;
  message: string;
  memo: string;
};

export type MobileTomorrowTask = { siteId: string; siteTitle: string; taskId: string; taskName: string; vendorName?: string };

// One open 할 일 given to whoever asks. done: ticked on 오늘 just now; the next load leaves it out.
export type MobileTodo = { id: string; siteId: string; siteTitle: string; text: string; createdAt: string; byName: string; fromName?: string; done?: boolean };

export type MobileOverview = {
  today: string;
  sites: MobileSite[];
  activeSiteIds: string[];
  tomorrow: MobileTomorrowTask[];
  consultations?: MobileConsultation[];
  // Open 할 일 per site id (sites with none are left out).
  openTodoCounts: Record<string, number>;
  myTodos: MobileTodo[];
  // The 할 일 could not be read: the counts and 내 할 일 are empty for that reason only.
  todosFailed?: true;
  // The phone shows the 견적 button only with the estimates permission; the estimate API checks it again.
  canViewEstimates: boolean;
};

export const CONSULTATION_STATUSES = ['신규', '상담중', '견적', '계약', '완료'] as const;
export const CONSULTATION_MEMO_MAX = 2000;

const HIDDEN_SITE_STATUSES = new Set(['완료', '보류']);
const FINISHED_CONSULTATION_STATUSES = new Set(['계약', '완료']);
const FINISHED_CONSULTATION_DAYS = 30;
const DAY_MS = 86400000;

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

// A number a phone can dial: at least 8 digits (1588-0000, 02-123-4567). Placeholders such as "-" or "미정" give '', so
// no call button is drawn for them.
const dialable = (value: unknown) => {
  const text = str(value);
  return text.replace(/\D/g, '').length >= 8 ? text : '';
};

export function visibleMobileTabs(perms: { sites: boolean; dashboard: boolean; consultations: boolean }): MobileTab[] {
  const tabs: MobileTab[] = [];
  if (perms.sites) tabs.push('today', 'sites', 'chat', 'schedule');
  // Posting a progress record needs 'dashboard' as well, the same rule as the PC screen (POST_NEEDS_DASHBOARD).
  if (perms.sites && perms.dashboard) tabs.push('report');
  if (perms.consultations) tabs.push('consultations');
  return tabs;
}

export function listedSites<T extends { status?: unknown; deletedAt?: unknown }>(sites: T[]): T[] {
  return sites.filter((site) => !site.deletedAt && !HIDDEN_SITE_STATUSES.has(str(site.status)));
}

// Like the customer page's reader, but the staff app may also see the task's vendor. Ids are made unique (a copied task
// can repeat one, a missing one falls back to the position), because the screens key their rows and vendors by it.
function parseScheduleWithVendors(scheduleJson: unknown): Array<ProgressScheduleTask & { vendorName: string; vendorPhone: string }> {
  if (typeof scheduleJson !== 'string' || !scheduleJson.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(scheduleJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const uniqueId = (raw: string, index: number) => {
    let id = raw;
    for (let n = index; seen.has(id); n += 1) id = `${raw}~${n}`;
    seen.add(id);
    return id;
  };
  return parsed
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item, index) => ({
      id: uniqueId(String(item.id ?? index), index),
      name: typeof item.name === 'string' ? item.name : '',
      startDate: typeof item.startDate === 'string' ? item.startDate : '',
      endDate: typeof item.endDate === 'string' ? item.endDate : '',
      durationDays: Number(item.durationDays) || 0,
      progress: Number(item.progress) || 0,
      skipWeekends: item.skipWeekends === true,
      vendorName: str(item.vendorName),
      vendorPhone: dialable(item.vendorPhone),
    }));
}

export function buildMobileSites(input: {
  sites: Array<Record<string, unknown>>;
  estimates: Array<Record<string, unknown>>;
  today: string;
  showVendors: boolean;
}): MobileSite[] {
  const estimatesBySite = new Map<string, Array<Record<string, unknown>>>();
  for (const estimate of input.estimates) {
    const siteId = str(estimate.siteId);
    if (!siteId || !isActiveEstimate(estimate)) continue;
    estimatesBySite.set(siteId, [...(estimatesBySite.get(siteId) || []), estimate]);
  }

  return listedSites(input.sites).map((site) => {
    const id = str(site._id);
    const picked = pickScheduleEstimate(estimatesBySite.get(id) || []);
    // Each task ends on the day the PC calendar shows: past the 지정 휴일, and past weekends for a task that skips them.
    const holidays = picked ? parseHolidays(picked.holidaysJson) : [];
    const rawTasks = (picked ? parseScheduleWithVendors(picked.scheduleJson) : []).map((task) => ({ ...task, endDate: scheduleTaskEnd(task, holidays) || task.endDate }));
    const summary = summarizeSchedule(rawTasks, input.today);
    const vendorsById = new Map(rawTasks.map((task) => [task.id, task]));
    const customerPhone = dialable(site.customerPhone);
    const memo = str(site.memo);

    return {
      id,
      title: str(site.title) || '이름 없는 현장',
      address: str(site.address),
      status: str(site.status),
      customerName: str(site.customerName),
      ...(customerPhone ? { customerPhone } : {}),
      ...(memo ? { memo } : {}),
      schedule: summary
        ? {
            percent: summary.percent,
            startDate: summary.startDate,
            endDate: summary.endDate,
            tasks: summary.tasks.map((view) => {
              const raw = vendorsById.get(view.id);
              const vendor =
                input.showVendors && raw
                  ? { ...(raw.vendorName ? { vendorName: raw.vendorName } : {}), ...(raw.vendorPhone ? { vendorPhone: raw.vendorPhone } : {}) }
                  : {};
              return { ...view, ...vendor };
            }),
          }
        : null,
    };
  });
}

const hasWorkToday = (site: MobileSite) => Boolean(site.schedule?.tasks.some((task) => task.state === 'active' || task.state === 'delayed'));
const hasDelay = (site: MobileSite) => Boolean(site.schedule?.tasks.some((task) => task.state === 'delayed'));

// Today's sites: under construction, or with work scheduled today. Delayed sites first, then by start date (none last).
export function pickActiveSiteIds(sites: MobileSite[]): string[] {
  return sites
    .filter((site) => site.status === '시공중' || hasWorkToday(site))
    .map((site, index) => ({ site, index }))
    .sort((a, b) => {
      const delay = Number(hasDelay(b.site)) - Number(hasDelay(a.site));
      if (delay !== 0) return delay;
      const aStart = a.site.schedule?.startDate || '￿';
      const bStart = b.site.schedule?.startDate || '￿';
      return aStart < bStart ? -1 : aStart > bStart ? 1 : a.index - b.index;
    })
    .map(({ site }) => site.id);
}

export function nextDay(date: string): string {
  const ms = Date.parse(`${date}T00:00:00Z`);
  return Number.isNaN(ms) ? '' : new Date(ms + DAY_MS).toISOString().slice(0, 10);
}

export function tomorrowTasks(sites: MobileSite[], activeIds: string[], tomorrow: string): MobileTomorrowTask[] {
  const active = new Set(activeIds);
  return sites
    .filter((site) => active.has(site.id))
    .flatMap((site) =>
      (site.schedule?.tasks || [])
        .filter((task) => task.startDate === tomorrow)
        .map((task) => ({
          siteId: site.id,
          siteTitle: site.title,
          taskId: task.id,
          taskName: task.name,
          ...(task.vendorName ? { vendorName: task.vendorName } : {}),
        })),
    );
}

// "경기 안양시 동안구 평촌동 123" → "안양 평촌동": enough to tell consultations apart without the full address.
export function shortRegion(address: string): string {
  const words = String(address || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const cityWord = words.find((word) => word.length > 1 && /(특별자치시|특별시|광역시|시)$/.test(word));
  if (!cityWord) return words.slice(0, 2).join(' ');
  const city = cityWord.replace(/(특별자치시|특별시|광역시|시)$/, '');
  const dong = words.find((word) => /^[가-힣][가-힣0-9]*(동|읍|면)$/.test(word));
  return [city, dong].filter(Boolean).join(' ');
}

export function toMobileConsultation(record: Record<string, unknown>): MobileConsultation {
  const phone = dialable(record.phone);
  return {
    id: str(record._id),
    name: str(record.name) || '이름 없음',
    ...(phone ? { phone } : {}),
    createdAt: str(record.createdAt),
    status: str(record.status) || '신규',
    siteType: str(record.siteType) || str(record.propertyType),
    areaRange: str(record.areaRange),
    reason: str(record.reason),
    email: str(record.email),
    workScope: str(record.workScope),
    workDetail: str(record.workDetail),
    timeline: str(record.timeline),
    region: shortRegion(str(record.fullAddress) || str(record.address)),
    message: str(record.message),
    memo: str(record.memo),
  };
}

// Open ones all, 계약·완료 only from the last 30 days (by their last change), newest first.
export function listedConsultations(records: Array<Record<string, unknown>>, nowMs: number): MobileConsultation[] {
  const cutoff = nowMs - FINISHED_CONSULTATION_DAYS * DAY_MS;
  return records
    .filter((record) => !record.deletedAt)
    .filter((record) => {
      if (!FINISHED_CONSULTATION_STATUSES.has(str(record.status))) return true;
      const changed = Date.parse(str(record.updatedAt) || str(record.createdAt));
      return Number.isFinite(changed) && changed >= cutoff;
    })
    .map(toMobileConsultation)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

export type ConsultationPatch = { ok: true; id: string; fields: { status?: string; memo?: string } } | { ok: false; error: string };

// A Firestore document id as this site makes them (kakao-bizform-<hash>, auto ids, ids carried over from Sanity): letters,
// digits, '_', '-' and '.', starting with a letter or digit, so '.', '..' and '__reserved__' names never reach Firestore.
// Used for consultations and sites alike.
const OFFICE_RECORD_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export const isOfficeRecordId = (value: unknown): value is string => typeof value === 'string' && OFFICE_RECORD_ID.test(value);

export function parseConsultationPatch(body: unknown): ConsultationPatch {
  if (typeof body !== 'object' || body === null) return { ok: false, error: '잘못된 요청입니다.' };
  const input = body as Record<string, unknown>;
  const id = str(input.id);
  if (!isOfficeRecordId(id)) return { ok: false, error: '상담을 선택해 주세요.' };

  const fields: { status?: string; memo?: string } = {};
  if (input.status !== undefined) {
    const status = str(input.status);
    if (!(CONSULTATION_STATUSES as readonly string[]).includes(status)) return { ok: false, error: '알 수 없는 상담 상태입니다.' };
    fields.status = status;
  }
  if (input.memo !== undefined) {
    if (typeof input.memo !== 'string') return { ok: false, error: '메모 형식이 올바르지 않습니다.' };
    const memo = input.memo.trim();
    if (memo.length > CONSULTATION_MEMO_MAX) return { ok: false, error: `메모는 ${CONSULTATION_MEMO_MAX}자까지 쓸 수 있습니다.` };
    fields.memo = memo;
  }
  if (fields.status === undefined && fields.memo === undefined) return { ok: false, error: '바꿀 내용이 없습니다.' };
  return { ok: true, id, fields };
}

// "14분 전", "2시간 전", "3일 전"; older than a week becomes the date ("9월 10일"), in Korea time.
export function timeAgo(iso: string, nowMs: number): string {
  const ms = Date.parse(iso);
  if (!iso || Number.isNaN(ms)) return '';
  const diff = Math.max(0, nowMs - ms);
  if (diff < 60000) return '방금';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}분 전`;
  if (diff < DAY_MS) return `${Math.floor(diff / 3600000)}시간 전`;
  if (diff < 7 * DAY_MS) return `${Math.floor(diff / DAY_MS)}일 전`;
  const seoul = new Date(ms + 9 * 3600000);
  return `${seoul.getUTCMonth() + 1}월 ${seoul.getUTCDate()}일`;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

// "2026-10-20" → "10월 20일 화요일"
export function koreanDateLabel(date: string): string {
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms)) return '';
  const day = new Date(ms);
  return `${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일 ${WEEKDAYS[day.getUTCDay()]}요일`;
}

export type ConsultationGroup = 'new' | 'open' | 'done';

export function consultationGroup(status: string): ConsultationGroup {
  if (status === '상담중' || status === '견적') return 'open';
  if (FINISHED_CONSULTATION_STATUSES.has(status)) return 'done';
  return 'new';
}

// Sites under way first, then the earlier stages; unknown statuses last. Same status: by title.
const SITE_LIST_ORDER = ['시공중', '계약', '실측 예정', '견적', '상담완료', '상담중'];

export function sortSitesForList(sites: MobileSite[]): MobileSite[] {
  const rank = (status: string) => {
    const index = SITE_LIST_ORDER.indexOf(status);
    return index === -1 ? SITE_LIST_ORDER.length : index;
  };
  return [...sites].sort((a, b) => rank(a.status) - rank(b.status) || a.title.localeCompare(b.title, 'ko'));
}

// The 현장 tab shows one category at a time, chosen with chips above the list, in work order. 상담중·상담완료 share 상담;
// any other status (none set, an old value) is 기타. '' (전체) shows every category, each under its own heading.
export const SITE_CATEGORIES = ['시공중', '계약', '실측 예정', '견적', '상담', '기타'] as const;
export type SiteCategory = (typeof SITE_CATEGORIES)[number];
export type SiteCategoryChoice = SiteCategory | '';
const STATUS_CATEGORY = new Map<string, SiteCategory>([
  ['시공중', '시공중'],
  ['계약', '계약'],
  ['실측 예정', '실측 예정'],
  ['견적', '견적'],
  ['상담중', '상담'],
  ['상담완료', '상담'],
]);

export function siteCategory(status: string): SiteCategory {
  return STATUS_CATEGORY.get(status) || '기타';
}

export function countSiteCategories(sites: readonly { status: string }[]): Record<SiteCategory, number> {
  const counts: Record<SiteCategory, number> = { 시공중: 0, 계약: 0, '실측 예정': 0, 견적: 0, 상담: 0, 기타: 0 };
  for (const site of sites) counts[siteCategory(site.status)] += 1;
  return counts;
}

// The category to open with: the one remembered on this phone (전체 included) while it still has sites, else the first
// category in work order that has any, else 전체.
export function pickSiteCategory(remembered: unknown, counts: Record<SiteCategory, number>): SiteCategoryChoice {
  if (remembered === '') return '';
  if ((SITE_CATEGORIES as readonly unknown[]).includes(remembered) && counts[remembered as SiteCategory] > 0) return remembered as SiteCategory;
  return SITE_CATEGORIES.find((category) => counts[category] > 0) || '';
}

// The phone report form checks what POST /api/manager/progress (parseCreateUpdate) would refuse, before any photo goes up.
export const REPORT_MAX_PHOTOS = 40;
export const REPORT_MAX_TEXT = 5000;

export function reportBlockReason(input: { siteId: string; photoCount: number; text: string }): string | null {
  if (!input.siteId) return '현장을 골라 주세요.';
  if (input.photoCount === 0) return '사진을 한 장 이상 넣어 주세요.';
  if (input.photoCount > REPORT_MAX_PHOTOS) return `사진은 한 번에 ${REPORT_MAX_PHOTOS}장까지 올릴 수 있어요.`;
  const text = input.text.trim();
  if (!text) return '고객에게 보이는 내용을 써 주세요.';
  if (text.length > REPORT_MAX_TEXT) return `내용은 ${REPORT_MAX_TEXT}자까지 쓸 수 있어요.`;
  return null;
}
