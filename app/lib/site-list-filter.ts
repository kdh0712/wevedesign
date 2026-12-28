// 견적 작업's site cards (estimate/site-cards.tsx): a search and the filters 전체 · 진행중 · 미체결 · 완료 · 상담중. 진행중 ·
// 미체결 · 완료 are the 현장 폴더 (app/lib/site-folders.ts), so the counts match the other screens; 상담중 narrows to the
// sites still in 상담중 (a site without a status shows as 상담중 and counts too). Pure, so the tests load it directly.
import { siteMatchesQuery } from './customer-match.ts';
import { siteStage } from './site-folders.ts';

export const SITE_LIST_FILTERS = ['전체', '진행중', '미체결', '완료', '상담중'] as const;
export type SiteListFilter = (typeof SITE_LIST_FILTERS)[number];

type ListSite = { _id: string; title?: string; customerName?: string; customerPhone?: string; address?: string; status?: string };

export function siteMatchesListFilter(site: ListSite, filter: string): boolean {
  if (filter === '진행중' || filter === '미체결' || filter === '완료') return siteStage(site.status) === filter;
  if (filter === '상담중') return (site.status || '상담중') === '상담중';
  return true;
}

export function countSiteListFilters(sites: readonly ListSite[]): Record<SiteListFilter, number> {
  const counts = { 전체: 0, 진행중: 0, 미체결: 0, 완료: 0, 상담중: 0 };
  for (const site of sites) for (const filter of SITE_LIST_FILTERS) if (siteMatchesListFilter(site, filter)) counts[filter] += 1;
  return counts;
}

export function filterSiteList<T extends ListSite>(sites: readonly T[], filter: string, query: string): T[] {
  return sites.filter((site) => siteMatchesListFilter(site, filter) && siteMatchesQuery(site, query));
}
