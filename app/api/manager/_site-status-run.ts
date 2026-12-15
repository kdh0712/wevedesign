// The 10-minute check behind /api/cron/site-status (spec docs/superpowers/specs/2026-12-15-site-status-notifications-design.md):
// 계약 sites whose 공사 시작일 has come move to 시공중 with a '공사 시작' notification, 시공중 sites past their 공사 마지막 날
// get a '완료 확인' question, stale questions close, and handled notifications older than 30 days go. The decisions are
// planSiteStatusAlerts and the write order applySiteStatusPlan (app/lib/site-status-alerts.ts); this file only reads and
// writes. A failed write is logged and the next run tries again; the fixed ids keep it from doubling anything.
import { getFirestoreDocument, listFirestoreCollection, officeFirestoreCollections, patchFirestoreFields } from './firestore';
import { createSiteNotification, deleteSiteNotification, listSiteNotifications, updateSiteNotification } from './_notifications-store';
import { OFFICE_CHANGES_COLLECTION, OFFICE_CHANGES_DOCUMENT_ID } from '../../lib/office-changes';
import {
  applySiteStatusPlan,
  planSiteStatusAlerts,
  siteStatusCheckNeeded,
  statusSitesFrom,
  type SiteStatusCheckState,
  type SiteStatusRun,
} from '../../lib/site-status-alerts';
import { isActiveEstimate } from '../../lib/site-estimate-trash';
import { todayInSeoul } from '../../lib/site-progress';

const SITE_FIELDS = ['title', 'status', 'deletedAt', 'autoStartedFor'];
const ESTIMATE_FIELDS = ['siteId', 'versionType', 'updatedAt', 'createdAt', 'scheduleJson', 'holidaysJson', 'deletedAt'];
// What the last clean run saw (managerSettings is not a tracked collection, so writing it bumps nothing).
const CHECK_STATE_COLLECTION = 'managerSettings';
const CHECK_STATE_DOCUMENT_ID = 'siteStatusCheck';

const token = (value: unknown) => (typeof value === 'string' ? value : '');

export async function runSiteStatusCheck(nowMs: number = Date.now()): Promise<SiteStatusRun | { skipped: string }> {
  const today = todayInSeoul(nowMs);
  const nowIso = new Date(nowMs).toISOString();

  // Two small reads decide whether anything can have changed since the last clean run; most runs stop here.
  const [marker, last] = await Promise.all([
    getFirestoreDocument<Record<string, unknown>>(OFFICE_CHANGES_COLLECTION, OFFICE_CHANGES_DOCUMENT_ID).catch(() => null),
    getFirestoreDocument<Record<string, unknown>>(CHECK_STATE_COLLECTION, CHECK_STATE_DOCUMENT_ID).catch(() => null),
  ]);
  const seen: SiteStatusCheckState = { day: today, sites: token(marker?.officeSites), estimates: token(marker?.siteEstimates) };
  const lastSeen = last ? { day: token(last.day), sites: token(last.sites), estimates: token(last.estimates) } : null;
  if (!siteStatusCheckNeeded(lastSeen, seen)) return { skipped: '바뀐 것 없음' };

  const [sites, estimates, notifications] = await Promise.all([
    listFirestoreCollection<Record<string, unknown>>(officeFirestoreCollections.site, undefined, 1000, SITE_FIELDS),
    listFirestoreCollection<Record<string, unknown>>('siteEstimates', undefined, 1000, ESTIMATE_FIELDS),
    listSiteNotifications(),
  ]);
  // Versions in the 휴지통 never set a 공정표 (buildMobileSites skips them too).
  const plan = planSiteStatusAlerts({ sites: statusSitesFrom(sites, estimates.filter(isActiveEstimate), today), notifications, today, nowIso });

  const run = await applySiteStatusPlan(plan, {
    // The status write stamps updatedAt like an office save, and bumps the office change marker, so open consoles refresh.
    startSite: (siteId, startDate) =>
      patchFirestoreFields(officeFirestoreCollections.site, siteId, { status: '시공중', autoStartedFor: startDate, updatedAt: nowIso }, { precondition: { exists: true } }),
    create: createSiteNotification,
    reopen: (id, asked) => updateSiteNotification(id, { state: 'open', asked, createdAt: nowIso, askAgainOn: null, doneAt: null, doneBy: null, doneAction: null }),
    close: (id, note) => updateSiteNotification(id, { state: 'done', doneAt: nowIso, doneBy: '', doneAction: 'auto', note }),
    prune: deleteSiteNotification,
    log: (label, error) => console.error(`Site status check: ${label} failed:`, error instanceof Error ? error.message : error),
  });

  // Only a clean run is remembered, so a failed write is tried again on the next run. The tokens are the ones read before
  // this run's own status writes bumped them: the next run then reads once more and finds nothing new.
  if (!run.failed && seen.sites && seen.estimates) {
    await patchFirestoreFields(CHECK_STATE_COLLECTION, CHECK_STATE_DOCUMENT_ID, seen).catch((error) =>
      console.error('Site status check: state save failed:', error instanceof Error ? error.message : error),
    );
  }
  return run;
}
