// 현장 삭제 → 휴지통, 견적 버전과 함께 (critique F9). A site with estimate versions goes to the 휴지통 after one question and
// takes its live versions with it: each gets the site's deletedAt and deletedBy and trashedWithSite = the site's id. 복구
// brings back exactly the versions marked with the site, and 영구 삭제 removes them with it. A version in the 휴지통 is
// invisible and read-only everywhere (isActiveEstimate). Deleting a single version in 견적 작업 stays permanent.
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

// 영구 삭제: the same versions; a live one is never removed with the site.
export function estimatesToDeleteWithSite(estimates: readonly EstimateRow[], siteId: string): string[] {
  return idsOf(estimates.filter((estimate) => wentWithSite(estimate, siteId)));
}

export function estimateTrashFields(trash: { deletedAt: string; deletedBy: string }, siteId: string) {
  return { deletedAt: trash.deletedAt, deletedBy: trash.deletedBy, trashedWithSite: siteId };
}

// Written as nulls, like a restored office record (Firestore); the Sanity path unsets ESTIMATE_TRASH_FIELDS instead.
export function estimateRestoreFields(): { deletedAt: null; deletedBy: null; trashedWithSite: null } {
  return { deletedAt: null, deletedBy: null, trashedWithSite: null };
}

export const SITE_TRASH_FAILED = '현장을 휴지통으로 옮기지 못했습니다. 바뀐 것은 없으니 잠시 후 다시 삭제해 주세요.';
export const SITE_TRASH_PARTIAL = '현장을 휴지통으로 옮기지 못했고 견적 일부만 휴지통으로 옮겨졌습니다. 다시 삭제를 눌러 주세요.';
export const SITE_RESTORE_PARTIAL = '현장은 복구했지만 견적 일부를 복구하지 못했습니다. 다시 복구를 눌러 주세요.';
export const SITE_DELETE_FOREVER_PARTIAL = '견적 일부를 영구 삭제하지 못해 현장은 휴지통에 남겨 두었습니다. 다시 영구 삭제를 눌러 주세요.';
export const TRASHED_SITE_ESTIMATE_SAVE_REFUSED = '휴지통에 있는 현장의 견적이라 저장하지 않았습니다. 휴지통에서 현장을 복구한 뒤 다시 저장해 주세요.';
export const TRASHED_SITE_ESTIMATE_DELETE_REFUSED = '휴지통에 있는 현장의 견적이라 삭제하지 않았습니다. 휴지통에서 현장을 복구한 뒤 다시 시도해 주세요.';
export const SITE_ESTIMATE_COUNT_FAILED = '연결된 견적 버전을 확인하지 못했습니다. 잠시 후 다시 삭제해 주세요.';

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

// The 휴지통's sites with the number of versions that went with each. A live site that still has versions in the 휴지통 (a
// 복구 that could not bring every version back, or a 삭제 whose undo failed) is listed too, with the versions' deletion
// time, so another 복구 can finish the job.
export function sitesForTrashView<S extends EstimateRow>(
  sites: readonly S[],
  estimates: readonly EstimateRow[],
): Array<S & { trashedEstimateCount: number }> {
  const bySite = new Map<string, { count: number; deletedAt: string; deletedBy: string }>();
  for (const estimate of estimates) {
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
    if (site.deletedAt) return [{ ...site, trashedEstimateCount: went?.count || 0 }];
    if (!went) return [];
    return [{ ...site, deletedAt: went.deletedAt, deletedBy: went.deletedBy, trashedEstimateCount: went.count }];
  });
}

// 휴지통으로 (Firestore, which has no transaction here): the versions first, then the site. If a version or the site
// cannot be written, the versions already moved are put back, so the site stays live with all its versions and nothing
// changed. Only if putting one back fails too does a live site keep hidden versions; the answer says so, the 휴지통 lists
// the site (sitesForTrashView), and either another 삭제 or a 복구 there finishes it. Versions go first because a trashed
// site whose versions are still live would show them on every screen with no site to hold them.
export async function trashSiteWithEstimates(steps: {
  estimateIds: readonly string[];
  trashEstimate: (id: string) => Promise<unknown>;
  untrashEstimate: (id: string) => Promise<unknown>;
  trashSite: () => Promise<unknown>;
}): Promise<{ ok: true; estimates: number } | { ok: false; error: string; cause: unknown; stillHidden: string[] }> {
  const moved: string[] = [];
  let cause: unknown;
  try {
    for (const id of steps.estimateIds) {
      await steps.trashEstimate(id);
      moved.push(id);
    }
    await steps.trashSite();
    return { ok: true, estimates: moved.length };
  } catch (error) {
    cause = error;
  }
  const stillHidden: string[] = [];
  for (const id of [...moved].reverse()) {
    try {
      await steps.untrashEstimate(id);
    } catch {
      stillHidden.push(id);
    }
  }
  return { ok: false, error: stillHidden.length > 0 ? SITE_TRASH_PARTIAL : SITE_TRASH_FAILED, cause, stillHidden: stillHidden.reverse() };
}

// 복구: the site first (a failure there throws and changes nothing), then every version that went with it, each on its own.
// Run again on a site that is already live it only retries the versions still in the 휴지통, so a second click finishes.
export async function restoreSiteWithEstimates(steps: {
  siteTrashed: boolean;
  estimateIds: readonly string[];
  restoreSite: () => Promise<unknown>;
  restoreEstimate: (id: string) => Promise<unknown>;
}): Promise<{ ok: true; estimates: number } | { ok: false; error: string; cause: unknown; failed: string[] }> {
  if (steps.siteTrashed) await steps.restoreSite();
  const failed: string[] = [];
  let cause: unknown;
  for (const id of steps.estimateIds) {
    try {
      await steps.restoreEstimate(id);
    } catch (error) {
      failed.push(id);
      cause ??= error;
    }
  }
  if (failed.length > 0) return { ok: false, error: SITE_RESTORE_PARTIAL, cause, failed };
  return { ok: true, estimates: steps.estimateIds.length };
}

// 영구 삭제: the versions first, then the site's other records and the site. A version that cannot be deleted stops it
// with the site still in the 휴지통, so another 영구 삭제 finds what is left and finishes.
export async function deleteSiteForeverWithEstimates(steps: {
  estimateIds: readonly string[];
  deleteEstimate: (id: string) => Promise<unknown>;
  deleteSiteAndRecords: () => Promise<unknown>;
}): Promise<{ ok: true; estimates: number } | { ok: false; error: string; cause: unknown }> {
  for (const id of steps.estimateIds) {
    try {
      await steps.deleteEstimate(id);
    } catch (error) {
      return { ok: false, error: SITE_DELETE_FOREVER_PARTIAL, cause: error };
    }
  }
  await steps.deleteSiteAndRecords();
  return { ok: true, estimates: steps.estimateIds.length };
}
