// 알림 and the 공정표-driven site status (spec docs/superpowers/specs/2026-12-15-site-status-notifications-design.md).
// Pure decisions only: the cron route (/api/cron/site-status) applies planSiteStatusAlerts to Firestore, and
// /api/manager/notifications applies decideNotificationAction for the bell. Node tests load this file directly.
import { buildMobileSites } from './mobile-overview.ts';
import { addDays } from './schedule-calendar.ts';
import { todayInSeoul } from './site-progress.ts';

// '아직이에요' asks again this many days later; handled notifications are kept this many days.
export const ASK_AGAIN_DAYS = 3;
export const KEEP_HANDLED_DAYS = 30;

export type SiteNotificationKind = 'start' | 'finish';
export type SiteNotificationState = 'open' | 'done' | 'later';
export type SiteNotificationAction = 'ack' | 'complete' | 'later';

export type SiteNotification = {
  id: string;
  kind: SiteNotificationKind;
  siteId: string;
  siteTitle: string;
  // The 공사 시작일 (start) or 공사 마지막 날 (finish) it is about.
  date: string;
  createdAt: string;
  state: SiteNotificationState;
  // How many times a finish question has been asked (1, then 2 after one '아직이에요', …).
  asked: number;
  askAgainOn?: string;
  doneAt?: string;
  doneBy?: string;
  doneAction?: SiteNotificationAction | 'auto';
  note?: string;
};

// A site as the check sees it: its dates are the staff app's (first task start, last task end past 휴일 and weekends).
export type StatusSite = { id: string; title: string; status: string; deleted: boolean; autoStartedFor: string; startDate: string; endDate: string };

export type StatusPlan = {
  startSites: Array<{ siteId: string; startDate: string }>;
  create: SiteNotification[];
  reopen: Array<{ id: string; asked: number }>;
  autoClose: Array<{ id: string; note: string }>;
  prune: string[];
};

const CONTRACT = '계약';
const WORKING = '시공중';
const KINDS: readonly string[] = ['start', 'finish'];
const STATES: readonly string[] = ['open', 'done', 'later'];
const ACTIONS: readonly string[] = ['ack', 'complete', 'later'];
const DONE_ACTIONS: readonly string[] = [...ACTIONS, 'auto'];

const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function siteNotificationId(kind: SiteNotificationKind, siteId: string, date: string): string {
  return `site-${kind}-${siteId}-${date}`;
}

export function statusSitesFrom(sites: Array<Record<string, unknown>>, estimates: Array<Record<string, unknown>>, today: string): StatusSite[] {
  const dated = new Map(buildMobileSites({ sites, estimates, today, showVendors: false }).map((site) => [site.id, site.schedule]));
  return sites
    .filter((site) => str(site._id))
    .map((site) => {
      const id = str(site._id);
      const schedule = dated.get(id);
      return {
        id,
        title: str(site.title) || '이름 없는 현장',
        status: str(site.status),
        deleted: Boolean(site.deletedAt),
        autoStartedFor: str(site.autoStartedFor),
        startDate: schedule?.startDate || '',
        endDate: schedule?.endDate || '',
      };
    });
}

// The Seoul day an ISO time falls on ('' when it is not a time).
function seoulDay(iso: string | undefined): string {
  const ms = Date.parse(iso || '');
  return Number.isNaN(ms) ? '' : todayInSeoul(ms);
}

export function planSiteStatusAlerts(input: { sites: StatusSite[]; notifications: SiteNotification[]; today: string; nowIso: string }): StatusPlan {
  const { today, nowIso } = input;
  const stored = new Map(input.notifications.map((item) => [item.id, item]));
  const plan: StatusPlan = { startSites: [], create: [], reopen: [], autoClose: [], prune: [] };
  // A site moved in this run counts as 시공중 for the finish rule and for closing stale questions.
  const statusOf = new Map(input.sites.map((site) => [site.id, site.status]));
  const fresh = (kind: SiteNotificationKind, site: StatusSite, date: string): SiteNotification => ({
    id: siteNotificationId(kind, site.id, date),
    kind,
    siteId: site.id,
    siteTitle: site.title,
    date,
    createdAt: nowIso,
    state: 'open',
    asked: 1,
  });

  for (const site of input.sites) {
    if (site.deleted || site.status !== CONTRACT || !site.startDate || site.startDate > today || site.autoStartedFor === site.startDate) continue;
    plan.startSites.push({ siteId: site.id, startDate: site.startDate });
    statusOf.set(site.id, WORKING);
    if (!stored.has(siteNotificationId('start', site.id, site.startDate))) plan.create.push(fresh('start', site, site.startDate));
  }

  for (const site of input.sites) {
    if (site.deleted || statusOf.get(site.id) !== WORKING || !site.endDate || site.endDate >= today) continue;
    const existing = stored.get(siteNotificationId('finish', site.id, site.endDate));
    if (!existing) plan.create.push(fresh('finish', site, site.endDate));
    else if (existing.state === 'later' && existing.askAgainOn && existing.askAgainOn <= today) plan.reopen.push({ id: existing.id, asked: existing.asked + 1 });
  }

  const sitesById = new Map(input.sites.map((site) => [site.id, site]));
  const cutoff = addDays(today, -KEEP_HANDLED_DAYS);
  for (const item of input.notifications) {
    if (item.state === 'done') {
      const day = seoulDay(item.doneAt);
      if (day && day < cutoff) plan.prune.push(item.id);
      continue;
    }
    if (item.kind !== 'finish') continue;
    const site = sitesById.get(item.siteId);
    const status = statusOf.get(item.siteId) || '';
    if (!site || site.deleted) plan.autoClose.push({ id: item.id, note: '현장이 휴지통에 있음' });
    else if (status !== WORKING) plan.autoClose.push({ id: item.id, note: `이미 ${status || '상태 없음'}` });
    else if (site.endDate !== item.date) plan.autoClose.push({ id: item.id, note: '공정표가 바뀜' });
  }

  return plan;
}

export function toSiteNotification(record: Record<string, unknown>): SiteNotification | null {
  const id = str(record._id) || str(record.id);
  const kind = str(record.kind);
  const state = str(record.state);
  const siteId = str(record.siteId);
  const date = str(record.date);
  if (!id || !KINDS.includes(kind) || !STATES.includes(state) || !siteId || !date) return null;
  const doneAction = str(record.doneAction);
  return {
    id,
    kind: kind as SiteNotificationKind,
    siteId,
    siteTitle: str(record.siteTitle),
    date,
    createdAt: str(record.createdAt),
    state: state as SiteNotificationState,
    asked: Math.max(1, Math.round(Number(record.asked) || 1)),
    ...(str(record.askAgainOn) ? { askAgainOn: str(record.askAgainOn) } : {}),
    ...(str(record.doneAt) ? { doneAt: str(record.doneAt) } : {}),
    ...(str(record.doneBy) ? { doneBy: str(record.doneBy) } : {}),
    ...(DONE_ACTIONS.includes(doneAction) ? { doneAction: doneAction as SiteNotification['doneAction'] } : {}),
    ...(str(record.note) ? { note: str(record.note) } : {}),
  };
}

export function splitNotifications(list: SiteNotification[], today: string): { open: SiteNotification[]; handled: SiteNotification[] } {
  const cutoff = addDays(today, -KEEP_HANDLED_DAYS);
  const open = list.filter((item) => item.state === 'open').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const handled = list
    .filter((item) => item.state !== 'open' && seoulDay(item.doneAt) >= cutoff)
    .sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  return { open, handled };
}

// 2026-12-05 → 12/5.
export function monthDay(date: string): string {
  const [, month, day] = date.split('-');
  return month && day ? `${Number(month)}/${Number(day)}` : date;
}

export function notificationText(notification: Pick<SiteNotification, 'kind' | 'date'>): string {
  const date = monthDay(notification.date);
  return notification.kind === 'start'
    ? `공정표 시작일(${date})이 되어 '계약' → '시공중'으로 바꿨어요.`
    : `공정표 마지막 날(${date})이 지났어요. 공사가 끝났나요?`;
}

export function parseNotificationAction(body: unknown): { ok: true; id: string; action: SiteNotificationAction } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: '요청 형식이 올바르지 않습니다.' };
  const record = body as Record<string, unknown>;
  const id = str(record.id);
  const action = str(record.action);
  if (!id) return { ok: false, error: '알림을 골라 주세요.' };
  if (!ACTIONS.includes(action)) return { ok: false, error: '알 수 없는 동작입니다.' };
  return { ok: true, id, action: action as SiteNotificationAction };
}

export function decideNotificationAction(input: {
  notification: SiteNotification;
  action: SiteNotificationAction;
  siteStatus: string | null;
  today: string;
  nowIso: string;
  by: string;
}): { ok: true; fields: Partial<SiteNotification>; completeSite: boolean } | { ok: false; error: string } {
  const { notification, action, siteStatus, today, nowIso, by } = input;
  if (notification.state !== 'open') return { ok: false, error: '이미 처리된 알림입니다.' };
  const fits = notification.kind === 'start' ? action === 'ack' : action === 'complete' || action === 'later';
  if (!fits) return { ok: false, error: '이 알림에서는 할 수 없는 동작입니다.' };
  const handled = { doneAt: nowIso, doneBy: by };
  if (action === 'ack') return { ok: true, completeSite: false, fields: { state: 'done', ...handled, doneAction: 'ack' } };
  if (action === 'later') {
    return { ok: true, completeSite: false, fields: { state: 'later', askAgainOn: addDays(today, ASK_AGAIN_DAYS), ...handled, doneAction: 'later' } };
  }
  if (siteStatus !== WORKING) {
    return { ok: true, completeSite: false, fields: { state: 'done', ...handled, doneAction: 'auto', note: `이미 ${siteStatus || '없는 현장'}` } };
  }
  return { ok: true, completeSite: true, fields: { state: 'done', ...handled, doneAction: 'complete' } };
}

export type SiteStatusRun = { started: number; created: number; reopened: number; closed: number; pruned: number; failed: number };

export type SiteStatusWrites = {
  startSite: (siteId: string, startDate: string) => Promise<unknown>;
  // False when the notification already existed.
  create: (notification: SiteNotification) => Promise<boolean>;
  reopen: (id: string, asked: number) => Promise<unknown>;
  close: (id: string, note: string) => Promise<unknown>;
  prune: (id: string) => Promise<unknown>;
  log: (label: string, error: unknown) => void;
};

// Applies a plan in an order a failure cannot break: a site's '공사 시작' notification is made BEFORE its status moves, so
// a run that fails between the two leaves either nothing (the next run does both) or the notification without the move
// (the next run moves it and keeps the notification). A site whose notification failed gets no other notification this run.
export async function applySiteStatusPlan(plan: StatusPlan, writes: SiteStatusWrites): Promise<SiteStatusRun> {
  const run: SiteStatusRun = { started: 0, created: 0, reopened: 0, closed: 0, pruned: 0, failed: 0 };
  const attempt = async (label: string, write: () => Promise<unknown>) => {
    try {
      await write();
      return true;
    } catch (error) {
      run.failed += 1;
      writes.log(label, error);
      return false;
    }
  };
  const createOne = (notification: SiteNotification) =>
    attempt('create', async () => {
      if (await writes.create(notification)) run.created += 1;
    });

  const creates = new Map(plan.create.map((notification) => [notification.id, notification]));
  const skipped = new Set<string>();
  for (const { siteId, startDate } of plan.startSites) {
    const notice = creates.get(siteNotificationId('start', siteId, startDate));
    if (notice) {
      creates.delete(notice.id);
      if (!(await createOne(notice))) {
        skipped.add(siteId);
        continue;
      }
    }
    if (await attempt('start', () => writes.startSite(siteId, startDate))) run.started += 1;
  }
  for (const notification of creates.values()) {
    if (!skipped.has(notification.siteId)) await createOne(notification);
  }
  for (const { id, asked } of plan.reopen) if (await attempt('reopen', () => writes.reopen(id, asked))) run.reopened += 1;
  for (const { id, note } of plan.autoClose) if (await attempt('close', () => writes.close(id, note))) run.closed += 1;
  for (const id of plan.prune) if (await attempt('prune', () => writes.prune(id))) run.pruned += 1;
  return run;
}

// What the last clean run saw. The check can only find something new on a new Seoul day (start days, last days and 아직이에요
// dates come due) or after a site or an estimate version changed (the office change marker's tokens), so other runs skip
// reading every site and version.
export type SiteStatusCheckState = { day: string; sites: string; estimates: string };

export function siteStatusCheckNeeded(last: SiteStatusCheckState | null, current: SiteStatusCheckState): boolean {
  if (!last || !current.sites || !current.estimates) return true;
  return last.day !== current.day || last.sites !== current.sites || last.estimates !== current.estimates;
}
