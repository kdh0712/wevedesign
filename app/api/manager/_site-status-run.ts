// The 10-minute check behind /api/cron/site-status (spec docs/superpowers/specs/2026-12-15-site-status-notifications-design.md):
// 계약 sites whose 공사 시작일 has come move to 시공중 with a '공사 시작' notification, 시공중 sites past their 공사 마지막 날
// get a '완료 확인' question, stale questions close, and handled notifications older than 30 days go. The decisions are
// planSiteStatusAlerts (app/lib/site-status-alerts.ts); this file only reads and writes. One failed write is logged and the
// rest go on; the next run tries again, and the fixed ids keep it from doubling anything.
import { listFirestoreCollection, officeFirestoreCollections, patchFirestoreFields } from './firestore';
import { createSiteNotification, deleteSiteNotification, listSiteNotifications, updateSiteNotification } from './_notifications-store';
import { planSiteStatusAlerts, statusSitesFrom } from '../../lib/site-status-alerts';
import { isActiveEstimate } from '../../lib/site-estimate-trash';
import { todayInSeoul } from '../../lib/site-progress';

const SITE_FIELDS = ['title', 'status', 'deletedAt', 'autoStartedFor'];
const ESTIMATE_FIELDS = ['siteId', 'versionType', 'updatedAt', 'createdAt', 'scheduleJson', 'holidaysJson', 'deletedAt'];

export type SiteStatusRun = { started: number; created: number; reopened: number; closed: number; pruned: number };

async function each<T>(items: readonly T[], label: string, write: (item: T) => Promise<unknown>): Promise<number> {
  let done = 0;
  for (const item of items) {
    try {
      await write(item);
      done += 1;
    } catch (error) {
      console.error(`Site status check: ${label} failed:`, error instanceof Error ? error.message : error);
    }
  }
  return done;
}

export async function runSiteStatusCheck(nowMs: number = Date.now()): Promise<SiteStatusRun> {
  const today = todayInSeoul(nowMs);
  const nowIso = new Date(nowMs).toISOString();
  const [sites, estimates, notifications] = await Promise.all([
    listFirestoreCollection<Record<string, unknown>>(officeFirestoreCollections.site, undefined, 1000, SITE_FIELDS),
    listFirestoreCollection<Record<string, unknown>>('siteEstimates', undefined, 1000, ESTIMATE_FIELDS),
    listSiteNotifications(),
  ]);
  // Versions in the 휴지통 never set a 공정표 (buildMobileSites skips them too).
  const plan = planSiteStatusAlerts({ sites: statusSitesFrom(sites, estimates.filter(isActiveEstimate), today), notifications, today, nowIso });

  // The status write stamps updatedAt like an office save, and bumps the office change marker, so open consoles refresh.
  const started = await each(plan.startSites, 'start', ({ siteId, startDate }) =>
    patchFirestoreFields(officeFirestoreCollections.site, siteId, { status: '시공중', autoStartedFor: startDate, updatedAt: nowIso }, { precondition: { exists: true } }),
  );
  let created = 0;
  await each(plan.create, 'create', async (notification) => {
    if (await createSiteNotification(notification)) created += 1;
  });
  const reopened = await each(plan.reopen, 'reopen', ({ id, asked }) =>
    updateSiteNotification(id, { state: 'open', asked, createdAt: nowIso, askAgainOn: null, doneAt: null, doneBy: null, doneAction: null }),
  );
  const closed = await each(plan.autoClose, 'close', ({ id, note }) =>
    updateSiteNotification(id, { state: 'done', doneAt: nowIso, doneBy: '', doneAction: 'auto', note }),
  );
  const pruned = await each(plan.prune, 'prune', (id) => deleteSiteNotification(id));
  return { started, created, reopened, closed, pruned };
}
