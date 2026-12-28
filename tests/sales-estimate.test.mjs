import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateVersionRank, newestAndSalesVersions, pickSalesEstimate, salesEstimateRefusal, sortEstimatesForSales } from '../app/lib/sales-estimate.ts';

// 매출 기준 버전: the estimate version a site's sales and the dashboard's 견적 기준 예상 use. Staff pick it in 견적 작업's 요약; without
// a pick it is 변경견적, then 최종안, 수정안, 초안, the newest of a kind first.

const v = (_id, versionType, updatedAt) => ({ _id, versionType, updatedAt });
const versions = [
  v('draft-1', 'draft', '2026-11-01T00:00:00Z'),
  v('final-1', 'final', '2026-11-10T00:00:00Z'),
  v('final-2', 'final', '2026-11-20T00:00:00Z'),
  v('change-1', 'change', '2026-11-25T00:00:00Z'),
  v('revision-1', 'revision', '2026-11-30T00:00:00Z'),
];

test('without a pick: 변경견적, then 최종안, 수정안, 초안, the newest of a kind first', () => {
  assert.deepEqual([...'change final revision draft'.split(' ').map(estimateVersionRank)], [0, 1, 2, 3]);
  assert.equal(estimateVersionRank(undefined), 3);
  assert.deepEqual(sortEstimatesForSales(versions).map((item) => item._id), ['change-1', 'final-2', 'final-1', 'revision-1', 'draft-1']);
  assert.equal(pickSalesEstimate(versions)?._id, 'change-1');
  assert.equal(pickSalesEstimate(versions.filter((item) => item.versionType !== 'change'))?._id, 'final-2');
  assert.equal(pickSalesEstimate([]), undefined);
});

test('a picked version comes first, whatever its kind', () => {
  assert.equal(pickSalesEstimate(versions, 'final-1')?._id, 'final-1');
  assert.deepEqual(sortEstimatesForSales(versions, 'draft-1').map((item) => item._id), ['draft-1', 'change-1', 'final-2', 'final-1', 'revision-1']);
});

test('a pick that is no longer one of the versions (deleted) falls back to the order', () => {
  assert.equal(pickSalesEstimate(versions, 'gone'), versions.find((item) => item._id === 'change-1'));
  assert.equal(pickSalesEstimate(versions, ''), versions.find((item) => item._id === 'change-1'));
});

// The management page's list of versions is cut to the newest; 견적 작업's cards read them all. Both must name the same version.
test('newestAndSalesVersions: a cut list still has the version each site\'s sales use', () => {
  const rows = [
    { ...v('new-1', 'draft', '2026-12-05T00:00:00Z'), siteId: 'busy' },
    { ...v('new-2', 'draft', '2026-12-04T00:00:00Z'), siteId: 'busy' },
    { ...v('old-final', 'final', '2026-03-02T00:00:00Z'), siteId: 'busy' },
    { ...v('old-draft', 'draft', '2026-03-01T00:00:00Z'), siteId: 'quiet' },
    { ...v('picked', 'draft', '2026-02-02T00:00:00Z'), siteId: 'quiet' },
    { ...v('older', 'draft', '2026-02-01T00:00:00Z'), siteId: 'quiet' },
    { ...v('elsewhere', 'final', '2026-01-01T00:00:00Z'), siteId: 'not-listed' },
  ];
  const sites = [{ _id: 'busy' }, { _id: 'quiet', salesEstimateId: 'picked' }, { _id: 'no-versions' }];
  const kept = newestAndSalesVersions(rows, 2, sites);
  assert.deepEqual(kept.map((row) => row._id), ['new-1', 'new-2', 'old-final', 'picked']);
  for (const site of sites) {
    const of = (list) => pickSalesEstimate(list.filter((row) => row.siteId === site._id), site.salesEstimateId)?._id;
    assert.equal(of(kept), of(rows));
  }
});

test('newestAndSalesVersions: a list that is not cut stays as it is', () => {
  const rows = [{ ...versions[0], siteId: 'a' }, { ...versions[1], siteId: 'a' }];
  assert.deepEqual(newestAndSalesVersions(rows, 2, []), rows);
});

test('salesEstimateRefusal: the version must be a live version of that site', () => {
  assert.equal(salesEstimateRefusal('site-1', { siteId: 'site-1' }), null);
  assert.match(salesEstimateRefusal('site-1', null), /찾을 수 없/);
  assert.match(salesEstimateRefusal('site-1', { siteId: 'site-2' }), /이 현장의 견적이 아닙니다/);
  assert.match(salesEstimateRefusal('site-1', { siteId: 'site-1', deletedAt: '2026-12-01T00:00:00Z' }), /삭제된/);
});
