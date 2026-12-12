// 현장 삭제 → 휴지통, 견적 버전과 함께 (critique F9). A site with estimate versions goes to the 휴지통 after one question and
// takes its live versions with it: each gets the site's deletedAt and deletedBy and trashedWithSite = the site's id. 복구
// brings back exactly the versions marked with the site, and 영구 삭제 removes every version of the site with it. A version in
// the 휴지통 is invisible and read-only everywhere (isActiveEstimate), but keeps its receipts locked (estimateLocksReceipts).
// Deleting a single version in 견적 작업 stays permanent.
// No imports, so node tests load it directly; the office route does the reading and writing.

type EstimateRow = { _id?: unknown; siteId?: unknown; deletedAt?: unknown; deletedBy?: unknown; trashedWithSite?: unknown };

const text = (value: unknown) => (typeof value === 'string' ? value : '');

// The one rule every estimate reader uses: a version with deletedAt went to the 휴지통 with its site, so it is neither shown
// nor used, and nothing is saved to it.
export function isActiveEstimate(estimate: { deletedAt?: unknown } | null | undefined): boolean {
  return Boolean(estimate) && !estimate?.deletedAt;
}

export function activeEstimates<T extends { deletedAt?: unknown }>(estimates: readonly T[]): T[] {
  return estimates.filter((estimate) => isActiveEstimate(estimate));
}

// A version that went to the 휴지통 with its site still locks the receipts its work lines were made from: 복구 brings the
// version back as it was, so its receipts must still be there, unchanged. Only a version trashed on its own lets them go.
export function estimateLocksReceipts(estimate: EstimateRow | null | undefined): boolean {
  return isActiveEstimate(estimate) || Boolean(text(estimate?.trashedWithSite));
}

// What a field-masked read must include so the rule above and the 휴지통 can see the trash state.
export const ESTIMATE_TRASH_FIELDS = ['deletedAt', 'deletedBy', 'trashedWithSite'] as const;

const idsOf = (rows: readonly EstimateRow[]) => rows.map((row) => text(row._id)).filter(Boolean);

const wentWithSite = (estimate: EstimateRow, siteId: string) =>
  Boolean(siteId) && !isActiveEstimate(estimate) && estimate.trashedWithSite === siteId;

// 휴지통으로: the site's live versions.
export function estimatesToTrashWithSite(estimates: readonly EstimateRow[], siteId: string): string[] {
  if (!siteId) return [];
  return idsOf(estimates.filter((estimate) => isActiveEstimate(estimate) && estimate.siteId === siteId));
}

// 복구: only the versions that went to the 휴지통 with this site.
export function estimatesToRestoreWithSite(estimates: readonly EstimateRow[], siteId: string): string[] {
  return idsOf(estimates.filter((estimate) => wentWithSite(estimate, siteId)));
}

// 영구 삭제: every version of the site, the ones that went with it and any left live (one saved while the site was being
// moved), so none stays behind without its site. Each once.
export function estimatesToDeleteWithSite(estimates: readonly EstimateRow[], siteId: string): string[] {
  if (!siteId) return [];
  return [...new Set(idsOf(estimates.filter((estimate) => estimate.siteId === siteId || estimate.trashedWithSite === siteId)))];
}

type Trash = { deletedAt: string; deletedBy: string };

export function estimateTrashFields(trash: Trash, siteId: string) {
  return { deletedAt: trash.deletedAt, deletedBy: trash.deletedBy, trashedWithSite: siteId };
}

// For a field-masked write (Firestore): every key is in the update mask and none has a value, so the fields are removed, as
// the Sanity path unsets ESTIMATE_TRASH_FIELDS.
export function estimateRestoreFields(): { deletedAt: undefined; deletedBy: undefined; trashedWithSite: undefined } {
  return { deletedAt: undefined, deletedBy: undefined, trashedWithSite: undefined };
}

// The site's own trash fields, written alone (a masked write), so a staff edit saved a moment before stays; null removes them.
export function siteTrashFields(trash: Trash | null): { deletedAt: string | undefined; deletedBy: string | undefined } {
  return { deletedAt: trash?.deletedAt, deletedBy: trash?.deletedBy };
}

export const SITE_TRASH_FAILED = '현장을 휴지통으로 옮기지 못했습니다. 바뀐 것은 없으니 잠시 후 다시 삭제해 주세요.';
export const SITE_TRASH_PARTIAL = '현장을 휴지통으로 옮기지 못했고 견적 일부만 휴지통으로 옮겨졌습니다. 다시 삭제를 눌러 주세요.';
export const SITE_TRASH_UNKNOWN = '현장을 휴지통으로 옮겼는지 확인하지 못했습니다. 화면을 새로 고친 뒤 현장이 남아 있으면 다시 삭제해 주세요.';
export const SITE_RESTORE_PARTIAL = '현장은 복구했지만 견적 일부를 복구하지 못했습니다. 다시 복구를 눌러 주세요.';
export const SITE_DELETE_FOREVER_PARTIAL = '견적 일부를 영구 삭제하지 못해 현장은 휴지통에 남겨 두었습니다. 다시 영구 삭제를 눌러 주세요.';
export const TRASHED_SITE_ESTIMATE_SAVE_REFUSED = '휴지통에 있는 현장의 견적이라 저장하지 않았습니다. 휴지통에서 현장을 복구한 뒤 다시 저장해 주세요.';
export const TRASHED_SITE_ESTIMATE_DELETE_REFUSED = '휴지통에 있는 현장의 견적이라 삭제하지 않았습니다. 휴지통에서 현장을 복구한 뒤 다시 시도해 주세요.';
export const SITE_ESTIMATE_COUNT_FAILED = '연결된 견적 버전을 확인하지 못했습니다. 잠시 후 다시 삭제해 주세요.';
export const ESTIMATE_SITE_MISSING = '현장을 찾을 수 없어 견적을 저장하지 않았습니다. 화면을 새로 고친 뒤 현장을 다시 선택해 주세요.';

// A new version is saved only to a site that exists and is not in the 휴지통 (견적 작업 always saves to a site from its list).
export function newEstimateSiteRefusal(site: { deletedAt?: unknown } | null | undefined): string {
  if (!site) return ESTIMATE_SITE_MISSING;
  return site.deletedAt ? TRASHED_SITE_ESTIMATE_SAVE_REFUSED : '';
}

const countOf = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0);

// The one question before a record goes to the 휴지통. Without linked versions it is the question the screen always asked.
export function officeDeleteConfirmText(input: { target: string; isAdmin: boolean; estimateCount?: number }): string {
  const restoreHint = input.isAdmin ? '휴지통에서 복구할 수 있습니다.' : '총괄 관리자가 휴지통에서 복구할 수 있습니다.';
  const count = countOf(input.estimateCount);
  if (count === 0) return `${input.target} 삭제할까요?\n삭제한 항목은 휴지통으로 옮겨지며 ${restoreHint}`;
  return `${input.target} 삭제할까요?\n연결된 견적 버전 ${count}개도 함께 휴지통으로 옮겨집니다.\n${restoreHint} 현장을 복구하면 견적도 함께 복구됩니다.`;
}

export function trashDeleteForeverConfirmText(input: { target: string; isSite: boolean; estimateCount?: number }): string {
  const count = countOf(input.estimateCount);
  return [
    `${input.target} 영구 삭제할까요?`,
    '영구 삭제한 항목은 휴지통에서도 사라지며 되돌릴 수 없습니다.',
    ...(input.isSite ? ['이 현장의 고객 진행 현황 기록과 사진도 함께 삭제됩니다.'] : []),
    ...(input.isSite && count > 0 ? [`연결된 견적 버전 ${count}개도 함께 영구 삭제됩니다.`] : []),
  ].join('\n');
}

// The 휴지통 row of a site: how many versions went with it. Versions are never rows of their own.
export function trashedEstimatesNote(count: unknown): string {
  const value = countOf(count);
  return value > 0 ? `견적 ${value}개 함께` : '';
}

// The 휴지통's sites with the number of versions that went with each (trashedEstimateCount, "견적 N개 함께") and the number
// 영구 삭제 would remove with it (siteEstimateCount, as estimatesToDeleteWithSite picks them). A live site that still has
// versions in the 휴지통 (a 복구 that could not bring every version back, or a 삭제 whose undo failed) is listed too, with
// the versions' deletion time and partlyRestored, so another 복구 can finish the job; it is never deleted for good from there.
export function sitesForTrashView<S extends EstimateRow>(
  sites: readonly S[],
  estimates: readonly EstimateRow[],
): Array<S & { trashedEstimateCount: number; siteEstimateCount: number; partlyRestored?: true }> {
  const bySite = new Map<string, { count: number; deletedAt: string; deletedBy: string }>();
  const allBySite = new Map<string, number>();
  for (const estimate of estimates) {
    for (const siteId of new Set([text(estimate.siteId), text(estimate.trashedWithSite)])) {
      if (siteId) allBySite.set(siteId, (allBySite.get(siteId) || 0) + 1);
    }
    const siteId = text(estimate.trashedWithSite);
    if (!siteId || isActiveEstimate(estimate)) continue;
    const current = bySite.get(siteId);
    const deletedAt = text(estimate.deletedAt);
    const newer = !current || deletedAt > current.deletedAt;
    bySite.set(siteId, {
      count: (current?.count || 0) + 1,
      deletedAt: newer ? deletedAt : current.deletedAt,
      deletedBy: newer ? text(estimate.deletedBy) : current.deletedBy,
    });
  }
  return sites.flatMap((site) => {
    const went = bySite.get(text(site._id));
    const siteEstimateCount = allBySite.get(text(site._id)) || 0;
    if (site.deletedAt) return [{ ...site, trashedEstimateCount: went?.count || 0, siteEstimateCount }];
    if (!went) return [];
    return [
      { ...site, deletedAt: went.deletedAt, deletedBy: went.deletedBy, trashedEstimateCount: went.count, siteEstimateCount, partlyRestored: true as const },
    ];
  });
}

const rejectedIds = (ids: readonly string[], results: readonly PromiseSettledResult<unknown>[]) =>
  ids.filter((_, index) => results[index]?.status === 'rejected');
const firstReason = (results: readonly PromiseSettledResult<unknown>[]) =>
  results.find((result): result is PromiseRejectedResult => result.status === 'rejected')?.reason;

// After the site is in the 휴지통: a version saved while it was being moved (the save checked the site just before) is still
// live. A re-read by siteId finds it and it gets the same trash fields. The site is already in the 휴지통, so nothing is
// undone here; what could not be read or moved is reported for the log, and 영구 삭제 removes such a version with the site.
export async function sweepLiveEstimates(steps: {
  liveEstimateIds: () => Promise<readonly string[]>;
  trashEstimate: (id: string) => Promise<unknown>;
}): Promise<{ swept: number; unswept?: string[]; sweepError?: unknown }> {
  let ids: readonly string[];
  try {
    ids = await steps.liveEstimateIds();
  } catch (error) {
    return { swept: 0, sweepError: error };
  }
  const writes = await Promise.allSettled(ids.map((id) => steps.trashEstimate(id)));
  const unswept = rejectedIds(ids, writes);
  if (unswept.length === 0) return { swept: ids.length };
  return { swept: ids.length - unswept.length, unswept, sweepError: firstReason(writes) };
}

type TrashOk = { ok: true; estimates: number; siteWriteError?: unknown; unswept?: string[]; sweepError?: unknown };

// 휴지통으로 (Firestore, which has no transaction here): the versions first, all at once, then the site, then the sweep above.
// If a version or the site cannot be written, every version tried is put back (a write that failed may still have been
// saved, and putting back one that was not changes nothing), so the site stays live with all its versions. A site write that
// fails is checked by reading the site again: if it is in the 휴지통 after all (the answer was lost), the versions stay with
// it; if that read fails too, the versions stay in the 휴지통 and the answer says the outcome is unknown (put back, they could
// be live under a site that did go to the 휴지통; kept, they are either with their site or hidden under a live one). A live site
// with hidden versions (that, or a version that could not be put back) is told, listed in the 휴지통 (sitesForTrashView), and
// either another 삭제 or a 복구 there finishes it. Versions go first because a trashed site whose versions are still live
// would show them on every screen with no site to hold them.
export async function trashSiteWithEstimates(steps: {
  estimateIds: readonly string[];
  trashEstimate: (id: string) => Promise<unknown>;
  untrashEstimate: (id: string) => Promise<unknown>;
  trashSite: () => Promise<unknown>;
  siteIsTrashed: () => Promise<boolean>;
  liveEstimateIds: () => Promise<readonly string[]>;
}): Promise<TrashOk | { ok: false; error: string; cause: unknown; stillHidden: string[] }> {
  const tried = [...steps.estimateIds];
  const finish = async (extra: { siteWriteError?: unknown }): Promise<TrashOk> => {
    const { swept, ...sweep } = await sweepLiveEstimates({ liveEstimateIds: steps.liveEstimateIds, trashEstimate: steps.trashEstimate });
    return { ok: true, estimates: tried.length + swept, ...extra, ...sweep };
  };

  const writes = await Promise.allSettled(tried.map((id) => steps.trashEstimate(id)));
  let cause: unknown = firstReason(writes);
  let siteUnknown = false;
  if (rejectedIds(tried, writes).length === 0) {
    try {
      await steps.trashSite();
      return await finish({});
    } catch (error) {
      cause = error;
    }
    try {
      if (await steps.siteIsTrashed()) return await finish({ siteWriteError: cause });
    } catch {
      siteUnknown = true;
    }
  }

  if (siteUnknown) return { ok: false, error: SITE_TRASH_UNKNOWN, cause, stillHidden: tried };

  const undo = await Promise.allSettled(tried.map((id) => steps.untrashEstimate(id)));
  const stillHidden = rejectedIds(tried, undo);
  return { ok: false, error: stillHidden.length > 0 ? SITE_TRASH_PARTIAL : SITE_TRASH_FAILED, cause, stillHidden };
}

// 복구: the site first (a failure there throws and changes nothing), then every version that went with it, all at once, each
// on its own. Run again on a site that is already live it only retries the versions still in the 휴지통, so a second click
// finishes.
export async function restoreSiteWithEstimates(steps: {
  siteTrashed: boolean;
  estimateIds: readonly string[];
  restoreSite: () => Promise<unknown>;
  restoreEstimate: (id: string) => Promise<unknown>;
}): Promise<{ ok: true; estimates: number } | { ok: false; error: string; cause: unknown; failed: string[] }> {
  if (steps.siteTrashed) await steps.restoreSite();
  const ids = [...steps.estimateIds];
  const writes = await Promise.allSettled(ids.map((id) => steps.restoreEstimate(id)));
  const failed = rejectedIds(ids, writes);
  if (failed.length > 0) return { ok: false, error: SITE_RESTORE_PARTIAL, cause: firstReason(writes), failed };
  return { ok: true, estimates: ids.length };
}

// 영구 삭제: the versions first, all at once, then the site's other records and the site. A version that cannot be deleted
// stops it with the site still in the 휴지통, so another 영구 삭제 finds what is left and finishes.
export async function deleteSiteForeverWithEstimates(steps: {
  estimateIds: readonly string[];
  deleteEstimate: (id: string) => Promise<unknown>;
  deleteSiteAndRecords: () => Promise<unknown>;
}): Promise<{ ok: true; estimates: number } | { ok: false; error: string; cause: unknown }> {
  const ids = [...steps.estimateIds];
  const writes = await Promise.allSettled(ids.map((id) => steps.deleteEstimate(id)));
  if (rejectedIds(ids, writes).length > 0) return { ok: false, error: SITE_DELETE_FOREVER_PARTIAL, cause: firstReason(writes) };
  await steps.deleteSiteAndRecords();
  return { ok: true, estimates: ids.length };
}
