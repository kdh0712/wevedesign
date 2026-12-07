import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactWon, estimateMargins, marginAxis, marginChartRows, marginTotals } from '../app/lib/dashboard-margins.ts';

const version = (fields) => ({ _id: 'e', siteId: 's1', versionType: 'final', updatedAt: '2026-12-01T00:00:00Z', ...fields });

test('예상 and 현재 마진 as the 견적 작업 cards work them out', () => {
  const figures = estimateMargins(
    version({ customerEstimateTotal: 50_000_000, estimateExecutionCostTotal: 38_000_000, executionCostTotal: 30_000_000, additionalCostTotal: 1_000_000 }),
  );
  assert.equal(figures.customerTotal, 50_000_000);
  assert.equal(figures.estimatedCost, 38_000_000);
  assert.equal(figures.estimatedMargin, 12_000_000);
  assert.equal(figures.estimatedRate, 24);
  assert.equal(figures.expense, 30_000_000);
  assert.equal(figures.additionalCost, 1_000_000);
  assert.equal(figures.currentMargin, 19_000_000);
  assert.equal(figures.currentRate, 38);
  assert.equal(figures.legacy, false);
});

test('stored 예상 마진 and rate win over the recomputed ones', () => {
  const figures = estimateMargins(version({ customerEstimateTotal: 10_000_000, estimateExecutionCostTotal: 7_000_000, estimatedMarginAmount: 2_900_000, estimatedMarginRate: 29 }));
  assert.equal(figures.estimatedMargin, 2_900_000);
  assert.equal(figures.estimatedRate, 29);
});

test('no 지출 yet: 현재 마진 is 미작성 (null)', () => {
  const figures = estimateMargins(version({ customerEstimateTotal: 10_000_000, estimateExecutionCostTotal: 7_000_000, executionCostTotal: 0 }));
  assert.equal(figures.currentMargin, null);
  assert.equal(figures.currentRate, null);
});

test('negative 현재 마진', () => {
  const figures = estimateMargins(version({ customerEstimateTotal: 10_000_000, estimateExecutionCostTotal: 9_000_000, executionCostTotal: 10_420_000 }));
  assert.equal(figures.currentMargin, -420_000);
  assert.equal(figures.currentRate, -4.2);
});

test('a version saved before 2026-06-29: 예상 from the old fields, 현재 미작성', () => {
  const figures = estimateMargins(version({ customerEstimateTotal: 20_000_000, executionCostTotal: 15_000_000, marginAmount: 5_000_000, marginRate: 25 }));
  assert.equal(figures.legacy, true);
  assert.equal(figures.estimatedCost, 15_000_000);
  assert.equal(figures.estimatedMargin, 5_000_000);
  assert.equal(figures.estimatedRate, 25);
  assert.equal(figures.expense, 0);
  assert.equal(figures.currentMargin, null);
});

test('a 0 견적 금액 gives rate 0', () => {
  assert.equal(estimateMargins(version({ customerEstimateTotal: 0, estimateExecutionCostTotal: 0 })).estimatedRate, 0);
});

const sites = [
  { _id: 'a', title: '완료 현장', status: '완료' },
  { _id: 'b', title: '계약 현장', status: '계약' },
  { _id: 'c', title: '시공 현장', status: '시공중' },
  { _id: 'd', title: '견적 현장', status: '견적' },
  { _id: 'e', title: '견적 없는 시공', status: '시공중' },
  { _id: 'f', title: '두 번째 시공', status: '시공중' },
];
const estimates = [
  { _id: 'a1', siteId: 'a', versionType: 'final', customerEstimateTotal: 1, estimateExecutionCostTotal: 1, updatedAt: '2026-11-01T00:00:00Z' },
  { _id: 'b1', siteId: 'b', versionType: 'final', versionLabel: '계약 견적', customerEstimateTotal: 1, estimateExecutionCostTotal: 1, updatedAt: '2026-11-01T00:00:00Z' },
  { _id: 'b2', siteId: 'b', versionType: 'change', customerEstimateTotal: 1, estimateExecutionCostTotal: 1, updatedAt: '2026-11-20T00:00:00Z' },
  { _id: 'b0', siteId: 'b', versionType: 'final', versionLabel: '옛 최종', customerEstimateTotal: 1, estimateExecutionCostTotal: 1, updatedAt: '2026-10-01T00:00:00Z' },
  { _id: 'c1', siteId: 'c', versionType: 'draft', customerEstimateTotal: 1, estimateExecutionCostTotal: 1, updatedAt: '2026-11-01T00:00:00Z' },
  { _id: 'c2', siteId: 'c', versionType: 'revision', customerEstimateTotal: 1, estimateExecutionCostTotal: 1, updatedAt: '2026-11-05T00:00:00Z' },
  { _id: 'd1', siteId: 'd', versionType: 'final', customerEstimateTotal: 1, estimateExecutionCostTotal: 1, updatedAt: '2026-11-01T00:00:00Z' },
  { _id: 'f1', siteId: 'f', versionType: 'final', customerEstimateTotal: 1, estimateExecutionCostTotal: 1, updatedAt: '2026-11-01T00:00:00Z' },
];

test('rows: 시공중 → 계약 → 완료, sites with an estimate only, the newest 최종안 else the newest version', () => {
  const rows = marginChartRows(sites, estimates);
  assert.deepEqual(rows.map((row) => [row.siteId, row.estimateId, row.versionName]), [
    ['c', 'c2', '수정안'],
    ['f', 'f1', '최종안'],
    ['b', 'b1', '계약 견적'],
    ['a', 'a1', '최종안'],
  ]);
  assert.equal(rows[0].siteTitle, '시공 현장');
});

test('rows skip deleted sites and deleted versions', () => {
  const rows = marginChartRows([{ ...sites[2], deletedAt: '2026-12-01' }, sites[1]], [...estimates, { _id: 'b9', siteId: 'b', versionType: 'final', updatedAt: '2026-12-01T00:00:00Z', deletedAt: '2026-12-02' }]);
  assert.deepEqual(rows.map((row) => row.estimateId), ['b1']);
});

test('totals add only the rows with a 현재 마진', () => {
  const row = (estimatedMargin, currentMargin) => ({ figures: { estimatedMargin, currentMargin } });
  assert.deepEqual(marginTotals([row(100, 120), row(50, -10), row(70, null)]), { count: 2, estimated: 150, current: 110, difference: -40 });
  assert.deepEqual(marginTotals([]), { count: 0, estimated: 0, current: 0, difference: 0 });
});

test('axis: round 만원 ticks from below zero to above the largest value', () => {
  assert.deepEqual(marginAxis([11_700_000, 9_000_000]), { min: 0, max: 15_000_000, ticks: [0, 5_000_000, 10_000_000, 15_000_000] });
  assert.deepEqual(marginAxis([3_000_000, -420_000]), { min: -1_000_000, max: 3_000_000, ticks: [-1_000_000, 0, 1_000_000, 2_000_000, 3_000_000] });
  assert.deepEqual(marginAxis([]), { min: 0, max: 1_000_000, ticks: [0, 1_000_000] });
  const big = marginAxis([123_000_000]);
  assert.ok(big.ticks.length <= 6 && big.max >= 123_000_000 && big.min === 0);
});

test('compact won labels', () => {
  assert.equal(compactWon(11_700_000), '1,170만');
  assert.equal(compactWon(-420_000), '−42만');
  assert.equal(compactWon(8_000), '8,000원');
  assert.equal(compactWon(0), '0');
  assert.equal(compactWon(123_456_789), '12,346만');
});
