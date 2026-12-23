// 읽음 표시: what the customer has looked at on the progress page, decided against a store the caller passes in (the same
// pattern as _acquisition.ts), so tests can drive every branch with a fake store. No Next.js imports; only relative .ts modules.
//
// Only a customer who passed the phone check (the progress cookie) counts. The page sends the ids of the records it is
// showing, so one posted after the page was opened stays unread until it is really on the screen. A record keeps the first
// time it was seen. One without the field was posted before this was tracked and is left alone: nobody knows whether it was
// read. The code and the cookie are never logged.
import { MAX_SEEN_IDS, PROGRESS_LINK_OFF_MESSAGE, PROGRESS_UNAVAILABLE_MESSAGE, isProgressCodeShape } from '../../lib/progress-public.ts';
import { progressCookieName, progressPhoneDigits, verifyProgressCookie, type ProgressAccessState } from './_access.ts';
import { VERIFY_BAD_REQUEST_MESSAGE, isProgressLinkOpen, progressReply, type VerifyResult, type VerifySite } from './_verify.ts';
import { ACQUISITION_NEEDS_CHECK_MESSAGE } from './_acquisition.ts';

export { MAX_SEEN_IDS };

// Opening the page, moving between its sections and reloading within this time is one visit, written once.
export const VISIT_WRITE_GAP_MS = 10 * 60 * 1000;

export type SeenSite = VerifySite & { progressLastVisitAt?: unknown };

export type SeenStore<S extends SeenSite = SeenSite> = {
  findSiteByCode(code: string): Promise<S | null>;
  resolvePhone(site: S): Promise<string>;
  listUpdates(siteId: string): Promise<Array<{ _id: string; customerSeenAt?: string }>>;
  // Writes only customerSeenAt, and only while the record still exists.
  markSeen(updateId: string, at: string): Promise<unknown>;
  // Writes only progressLastVisitAt.
  writeLastVisit(siteId: string, at: string): Promise<unknown>;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= MAX_SEEN_IDS && value.every((id) => typeof id === 'string' && id !== '' && id.length <= 200);

const linkOff = () => progressReply(404, { error: PROGRESS_LINK_OFF_MESSAGE });
const unavailable = () => progressReply(500, { error: PROGRESS_UNAVAILABLE_MESSAGE });

const timeOf = (value: unknown) => (typeof value === 'string' ? Date.parse(value) : Number.NaN);

// For staff: when the customer last had the page open. The phone check alone is not enough (its cookie lasts 180 days, so
// later visits pass without it), but it is all there is for a site last opened before visits were kept.
export function lastCustomerVisit(site: { progressLastVisitAt?: unknown; progressAccess?: Pick<ProgressAccessState, 'lastOkAt'> }): string {
  const times = [timeOf(site.progressLastVisitAt), timeOf(site.progressAccess?.lastOkAt)].filter((time) => !Number.isNaN(time));
  return times.length > 0 ? new Date(Math.max(...times)).toISOString() : '';
}

export async function recordProgressSeen<S extends SeenSite>(
  body: unknown,
  deps: { store: SeenStore<S>; storeReady: boolean; key: Buffer | null; readCookie: (name: string) => string | undefined; nowMs: number },
): Promise<Omit<VerifyResult, 'cookie'>> {
  if (!isRecord(body) || typeof body.code !== 'string' || !isIdList(body.updateIds)) return progressReply(400, { error: VERIFY_BAD_REQUEST_MESSAGE });
  const { code, updateIds } = body;
  if (!isProgressCodeShape(code) || !deps.storeReady) return linkOff();

  const { store, key, nowMs } = deps;
  const at = new Date(nowMs).toISOString();
  const writes: Array<Promise<unknown>> = [];
  try {
    const site = await store.findSiteByCode(code);
    if (!isProgressLinkOpen(site, code)) return linkOff();
    if (!key) {
      console.error('Progress seen unavailable: neither MANAGER_SESSION_SECRET nor SANITY_WRITE_TOKEN is set.');
      return unavailable();
    }

    // The same cookie the page itself requires, bound to the code and the customer's whole number.
    const phone = await store.resolvePhone(site);
    if (!verifyProgressCookie(deps.readCookie(progressCookieName(code)), code, progressPhoneDigits(phone), key, nowMs)) {
      return progressReply(401, { error: ACQUISITION_NEEDS_CHECK_MESSAGE });
    }

    const sinceVisit = nowMs - timeOf(site.progressLastVisitAt);
    if (!(sinceVisit >= 0 && sinceVisit < VISIT_WRITE_GAP_MS)) writes.push(store.writeLastVisit(site._id, at));

    if (updateIds.length > 0) {
      const shown = new Set(updateIds);
      // Only this site's own records, so an id from anywhere else does nothing.
      const updates = await store.listUpdates(site._id);
      for (const update of updates) {
        if (update.customerSeenAt === '' && shown.has(update._id)) writes.push(store.markSeen(update._id, at));
      }
    }
  } catch (error) {
    // A visit write already on its way still finishes, and its failure is not left unhandled.
    await Promise.allSettled(writes);
    console.error('Progress seen failed:', error);
    return unavailable();
  }

  const failed = (await Promise.allSettled(writes)).filter((result) => result.status === 'rejected');
  for (const result of failed) console.error('Progress seen could not be saved:', result.reason);
  return failed.length > 0 ? unavailable() : progressReply(200, { ok: true });
}
