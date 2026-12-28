// The site cards of 견적 작업 (spec docs/superpowers/specs/2026-12-28-estimate-site-cards-design.md): what each card shows and
// the order the cards come in. Pure, so the tests load it directly.
import { sortEstimatesForSales } from './sales-estimate.ts';

export const ESTIMATE_WORK_PATH = '/manager-weve-7519/estimate';

// One site's estimate, or the cards when there is no site.
export function estimateWorkUrl(siteId = ''): string {
  return siteId ? `${ESTIMATE_WORK_PATH}?siteId=${encodeURIComponent(siteId)}` : ESTIMATE_WORK_PATH;
}

// All that GET /api/manager/estimate?part=siteCards sends of a site and of a version: no lines, no schedules, no memos and
// nothing of the customer page's link.
export const CARD_SITE_FIELDS = ['_id', 'title', 'customerName', 'customerPhone', 'address', 'status', 'salesEstimateId', 'createdAt'] as const;
export const CARD_ESTIMATE_FIELDS = [
  '_id',
  'siteId',
  'versionType',
  'versionLabel',
  'customerEstimateTotal',
  'executionCostTotal',
  'marginAmount',
  'marginRate',
  'estimateExecutionCostTotal',
  'estimatedMarginAmount',
  'estimatedMarginRate',
  'updatedAt',
  'createdAt',
] as const;

export function pickFields(record: Record<string, unknown>, fields: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(fields.filter((field) => field in record).map((field) => [field, record[field]]));
}

export type CardSite = {
  _id: string;
  title?: string;
  customerName?: string;
  customerPhone?: string;
  address?: string;
  status?: string;
  // The picked 매출 기준 버전 (app/lib/sales-estimate.ts); empty is 자동.
  salesEstimateId?: string;
  createdAt?: string;
};

type ExpectedFigures = {
  executionCostTotal?: number;
  marginAmount?: number;
  marginRate?: number;
  estimateExecutionCostTotal?: number;
  estimatedMarginAmount?: number;
  estimatedMarginRate?: number;
};

export type CardEstimate = ExpectedFigures & {
  _id: string;
  siteId?: string;
  versionType?: string;
  versionLabel?: string;
  customerEstimateTotal?: number;
  updatedAt?: string;
  createdAt?: string;
};

export type SiteCard = {
  site: CardSite;
  // In the order the sales screens offer them: the 매출 기준 버전 first.
  versions: CardEstimate[];
  // The 매출 기준 버전, whose amounts the card and its 요약 show.
  base?: CardEstimate;
  // What 자동 picks, for the 요약's select.
  autoBase?: CardEstimate;
  // The picked version while it still exists; '' is 자동.
  chosenId: string;
  // When the site's estimate was last changed, or when the site was registered while it has none; '' when unknown.
  workedAt: string;
};

const timeOf = (value?: string) => {
  const ms = Date.parse(value || '');
  return Number.isFinite(ms) ? ms : 0;
};

export function buildSiteCards(sites: readonly CardSite[], estimates: readonly CardEstimate[]): SiteCard[] {
  const bySite = new Map<string, CardEstimate[]>();
  for (const estimate of estimates) {
    if (estimate.siteId) bySite.set(estimate.siteId, [...(bySite.get(estimate.siteId) || []), estimate]);
  }
  const cards = sites.map((site): SiteCard => {
    const own = bySite.get(site._id) || [];
    const chosenId = own.some((estimate) => estimate._id === site.salesEstimateId) ? site.salesEstimateId || '' : '';
    const versions = sortEstimatesForSales(own, chosenId);
    const times = own.length ? own.map((estimate) => estimate.updatedAt || estimate.createdAt || '') : [site.createdAt || ''];
    const workedAt = times.reduce((latest, time) => (timeOf(time) > timeOf(latest) ? time : latest), '');
    return { site, versions, base: versions[0], autoBase: sortEstimatesForSales(own)[0], chosenId, workedAt };
  });
  // The sort is stable, so sites worked at the same time (or never) keep the order they came in.
  return cards.sort((a, b) => timeOf(b.workedAt) - timeOf(a.workedAt));
}

const SEOUL_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
const SEOUL_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' });

// '오늘 14:20 수정', '어제 수정', '12월 26일 수정'; '… 등록' for a site without a version.
export function workedLabel(card: SiteCard, now: Date = new Date()): string {
  const ms = timeOf(card.workedAt);
  if (!ms) return '';
  const action = card.versions.length ? '수정' : '등록';
  const time = new Date(ms);
  const day = SEOUL_DAY.format(time);
  const today = SEOUL_DAY.format(now);
  if (day === today) return `오늘 ${SEOUL_TIME.format(time)} ${action}`;
  // Korea has no daylight saving time, so a day is always 24 hours.
  if (day === SEOUL_DAY.format(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return `어제 ${action}`;
  const [year, month, date] = day.split('-').map(Number);
  return `${year === Number(today.slice(0, 4)) ? '' : `${year}년 `}${month}월 ${date}일 ${action}`;
}

const VERSION_TYPE_LABELS: Record<string, string> = { draft: '초안', revision: '수정안', final: '최종안', change: '변경견적' };

export function versionTypeLabel(type?: string): string {
  return VERSION_TYPE_LABELS[type || ''] ?? VERSION_TYPE_LABELS.draft;
}

// The 예상 figures of an estimate: the estimate-based ones, or for a version saved before they were stored, the old fields.
export const estimatedCostOf = (estimate?: ExpectedFigures) => Number(estimate?.estimateExecutionCostTotal ?? estimate?.executionCostTotal ?? 0);
export const estimatedMarginOf = (estimate?: ExpectedFigures) => Number(estimate?.estimatedMarginAmount ?? estimate?.marginAmount ?? 0);
export const estimatedMarginRateOf = (estimate?: ExpectedFigures) => Number(estimate?.estimatedMarginRate ?? estimate?.marginRate ?? 0);
