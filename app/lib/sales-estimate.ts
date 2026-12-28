// 매출 기준 버전: the estimate version a site's sales use (매출 등록's 기준 견적 and 매출액) and the dashboard's 견적 기준 예상
// sums. Staff pick it per site in 견적 작업's cards → 요약 (officeSites.salesEstimateId, written only by
// /api/manager/sales-estimate). Without a pick, or when the picked version was deleted, it is 변경견적, then 최종안, 수정안,
// 초안, the newest of a kind first. A sale already saved keeps its amount. Pure, so the tests load it directly.
import { isActiveEstimate } from './site-estimate-trash.ts';

const PRIORITY: Record<string, number> = { change: 0, final: 1, revision: 2, draft: 3 };

export function estimateVersionRank(type: unknown): number {
  return PRIORITY[typeof type === 'string' ? type : ''] ?? PRIORITY.draft;
}

type Version = { _id: string; versionType?: unknown; updatedAt?: unknown; createdAt?: unknown };

const timeOf = (version: Version) => {
  const ms = Date.parse(String(version.updatedAt || version.createdAt || ''));
  return Number.isFinite(ms) ? ms : 0;
};

// The versions in the order the sales screens offer them: the picked one first, then by kind, the newest of a kind first.
export function sortEstimatesForSales<T extends Version>(versions: readonly T[], chosenId = ''): T[] {
  return [...versions].sort((a, b) => {
    if (chosenId && (a._id === chosenId) !== (b._id === chosenId)) return a._id === chosenId ? -1 : 1;
    const rank = estimateVersionRank(a.versionType) - estimateVersionRank(b.versionType);
    return rank !== 0 ? rank : timeOf(b) - timeOf(a);
  });
}

export function pickSalesEstimate<T extends Version>(versions: readonly T[], chosenId = ''): T | undefined {
  return sortEstimatesForSales(versions, chosenId)[0];
}

// A long list of versions cut to the newest `limit` (rows come newest first), plus the 매출 기준 버전 of every listed site that
// the cut would drop. Without them the management page would use another version than the one 견적 작업's 요약 shows.
export function newestAndSalesVersions<T extends Version & { siteId?: unknown }>(
  rows: readonly T[],
  limit: number,
  sites: readonly { _id: string; salesEstimateId?: unknown }[],
): T[] {
  if (rows.length <= limit) return [...rows];
  const bySite = new Map<string, T[]>();
  for (const row of rows) {
    const siteId = String(row.siteId || '');
    const versions = bySite.get(siteId);
    if (versions) versions.push(row);
    else bySite.set(siteId, [row]);
  }
  const used = new Set(sites.map((site) => pickSalesEstimate(bySite.get(site._id) || [], String(site.salesEstimateId || ''))?._id));
  return rows.filter((row, index) => index < limit || used.has(row._id));
}

// Why a version cannot be a site's 매출 기준 버전, or null when it can.
export function salesEstimateRefusal(siteId: string, estimate: { siteId?: unknown; deletedAt?: unknown } | null): string | null {
  if (!estimate) return '견적 버전을 찾을 수 없습니다.';
  if (estimate.siteId !== siteId) return '이 현장의 견적이 아닙니다.';
  if (!isActiveEstimate(estimate)) return '삭제된 견적 버전은 매출 기준으로 정할 수 없습니다.';
  return null;
}
