// 업무 현황 마진 그래프 (spec docs/superpowers/specs/2026-12-07-dashboard-margin-calendar-design.md): per site, the 예상 and
// 현재 마진 of the version the 견적 작업 screen works on, worked out the way its cards do.
import { pickWorkLineTarget, workLedgerMoney } from './estimate-work-lines.ts';

export type MarginEstimate = {
  _id?: string;
  siteId?: string;
  versionType?: string;
  versionLabel?: string;
  customerEstimateTotal?: number;
  executionCostTotal?: number;
  marginAmount?: number;
  marginRate?: number;
  estimateExecutionCostTotal?: number;
  estimatedMarginAmount?: number;
  estimatedMarginRate?: number;
  additionalCostTotal?: number;
  updatedAt?: string;
  createdAt?: string;
  deletedAt?: string;
};

export type MarginSite = { _id: string; title?: string; status?: string; deletedAt?: string };

export type MarginFigures = {
  customerTotal: number;
  estimatedCost: number;
  estimatedMargin: number;
  estimatedRate: number;
  expense: number;
  additionalCost: number;
  currentMargin: number | null;
  currentRate: number | null;
  // Saved before 2026-06-29, when 예상 and 현재 were not yet apart: no 현재 마진 to show.
  legacy: boolean;
};

export type MarginRow = {
  siteId: string;
  siteTitle: string;
  status: string;
  estimateId: string;
  versionName: string;
  figures: MarginFigures;
};

const numberOr = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  return value === undefined || value === null || value === '' || !Number.isFinite(parsed) ? fallback : parsed;
};
const rateOf = (margin: number, total: number) => (total > 0 ? Math.round((margin / total) * 1000) / 10 : 0);

export function estimateMargins(estimate: MarginEstimate): MarginFigures {
  const customerTotal = numberOr(estimate.customerEstimateTotal, 0);
  const legacy = estimate.estimateExecutionCostTotal === undefined || estimate.estimateExecutionCostTotal === null;
  if (legacy) {
    const estimatedCost = numberOr(estimate.executionCostTotal, 0);
    const estimatedMargin = numberOr(estimate.marginAmount, customerTotal - estimatedCost);
    return {
      customerTotal,
      estimatedCost,
      estimatedMargin,
      estimatedRate: numberOr(estimate.marginRate, rateOf(estimatedMargin, customerTotal)),
      expense: 0,
      additionalCost: numberOr(estimate.additionalCostTotal, 0),
      currentMargin: null,
      currentRate: null,
      legacy,
    };
  }
  const estimatedCost = numberOr(estimate.estimateExecutionCostTotal, 0);
  const estimatedMargin = numberOr(estimate.estimatedMarginAmount, customerTotal - estimatedCost);
  const expense = numberOr(estimate.executionCostTotal, 0);
  const additionalCost = numberOr(estimate.additionalCostTotal, 0);
  const money = workLedgerMoney(
    { customerEstimateTotal: customerTotal, estimateExecutionCostTotal: estimatedCost, additionalCostTotal: additionalCost },
    { income: 0, expense, unpaid: 0 },
    // Only 남은 받을 금액 depends on 부가세, and the graph does not show it.
    'excluded',
  );
  return {
    customerTotal,
    estimatedCost,
    estimatedMargin,
    estimatedRate: numberOr(estimate.estimatedMarginRate, rateOf(estimatedMargin, customerTotal)),
    expense,
    additionalCost,
    currentMargin: money.currentMargin,
    currentRate: money.currentMargin === null ? null : rateOf(money.currentMargin, customerTotal),
    legacy,
  };
}

const VERSION_NAMES: Record<string, string> = { draft: '초안', revision: '수정안', final: '최종안', change: '변경견적' };
export const versionName = (estimate: MarginEstimate) =>
  (estimate.versionLabel || '').trim() || VERSION_NAMES[estimate.versionType || ''] || '초안';

// 시공중 first, then 계약, then 완료; 견적·보류 sites have no margin worth comparing yet.
const STATUS_ORDER = ['시공중', '계약', '완료'];

export function marginChartRows(sites: readonly MarginSite[], estimates: readonly MarginEstimate[]): MarginRow[] {
  const bySite = new Map<string, MarginEstimate[]>();
  for (const estimate of estimates) {
    if (!estimate.siteId) continue;
    const list = bySite.get(estimate.siteId) || [];
    list.push(estimate);
    bySite.set(estimate.siteId, list);
  }
  const rows: Array<MarginRow & { order: number }> = [];
  sites.forEach((site, index) => {
    const rank = STATUS_ORDER.indexOf(site.status || '');
    if (rank < 0 || site.deletedAt) return;
    const picked = pickWorkLineTarget(bySite.get(site._id) || []);
    if (!picked) return;
    rows.push({
      siteId: site._id,
      siteTitle: site.title || '이름 없는 현장',
      status: site.status || '',
      estimateId: picked._id || '',
      versionName: versionName(picked),
      figures: estimateMargins(picked),
      order: rank * 100000 + index,
    });
  });
  return rows.sort((a, b) => a.order - b.order).map(({ order: _order, ...row }) => row);
}

// The summary line adds only the sites whose 지출 is written, so 예상 and 현재 compare like with like.
export function marginTotals(rows: ReadonlyArray<{ figures: Pick<MarginFigures, 'estimatedMargin' | 'currentMargin'> }>) {
  let count = 0;
  let estimated = 0;
  let current = 0;
  for (const row of rows) {
    if (row.figures.currentMargin === null) continue;
    count += 1;
    estimated += row.figures.estimatedMargin;
    current += row.figures.currentMargin;
  }
  return { count, estimated, current, difference: current - estimated };
}

const AXIS_STEPS = [1, 2, 5];
const MAX_TICKS = 6;

// Round 만원 ticks covering zero and every value: 100만, 200만, 500만, 1,000만 … steps, at most six ticks.
export function marginAxis(values: readonly number[]) {
  const finite = values.filter((value) => Number.isFinite(value));
  const low = Math.min(0, ...finite);
  const high = Math.max(0, ...finite);
  for (let power = 1_000_000; ; power *= 10) {
    for (const factor of AXIS_STEPS) {
      const step = power * factor;
      const min = Math.floor(low / step) * step;
      let max = Math.ceil(high / step) * step;
      if (max === min) max = min + step;
      const count = Math.round((max - min) / step) + 1;
      if (count > MAX_TICKS) continue;
      const ticks = Array.from({ length: count }, (_, index) => min + index * step);
      return { min, max, ticks: ticks.map((tick) => (Object.is(tick, -0) ? 0 : tick)) };
    }
  }
}

const withCommas = (value: number) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// '1,170만', '−42만', '8,000원': short labels for the bars and the axis.
export function compactWon(value: number): string {
  if (!value) return '0';
  const sign = value < 0 ? '−' : '';
  const size = Math.abs(value);
  return size >= 10_000 ? `${sign}${withCommas(Math.round(size / 10_000))}만` : `${sign}${withCommas(Math.round(size))}원`;
}
