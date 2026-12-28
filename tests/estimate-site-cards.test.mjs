import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_ESTIMATE_FIELDS,
  CARD_SITE_FIELDS,
  buildSiteCards,
  estimateWorkUrl,
  estimatedCostOf,
  estimatedMarginOf,
  estimatedMarginRateOf,
  pickFields,
  versionTypeLabel,
  workedLabel,
} from '../app/lib/estimate-site-cards.ts';

// The cards of 견적 작업 (spec docs/superpowers/specs/2026-12-28-estimate-site-cards-design.md).

const site = (_id, extra = {}) => ({ _id, title: `${_id} 현장`, createdAt: '2026-12-01T00:00:00.000Z', ...extra });
const version = (_id, siteId, extra = {}) => ({ _id, siteId, versionType: 'draft', updatedAt: '2026-12-10T00:00:00.000Z', ...extra });

test('the most recently worked site comes first; a site without a version counts from its registration', () => {
  const cards = buildSiteCards(
    [
      site('old', { createdAt: '2026-12-20T00:00:00.000Z' }),
      site('worked', { createdAt: '2026-01-01T00:00:00.000Z' }),
      site('new', { createdAt: '2026-12-26T00:00:00.000Z' }),
    ],
    [
      version('a', 'worked', { updatedAt: '2026-12-02T00:00:00.000Z' }),
      version('b', 'worked', { updatedAt: '2026-12-28T00:00:00.000Z' }),
      version('c', 'old', { updatedAt: '2026-12-21T00:00:00.000Z' }),
    ],
  );
  assert.deepEqual(cards.map((card) => card.site._id), ['worked', 'new', 'old']);
  assert.deepEqual(cards.map((card) => card.workedAt), ['2026-12-28T00:00:00.000Z', '2026-12-26T00:00:00.000Z', '2026-12-21T00:00:00.000Z']);
});

test('sites with no usable time go last and keep their order', () => {
  const cards = buildSiteCards([site('x', { createdAt: undefined }), site('y', { createdAt: 'garbage' }), site('z')], []);
  assert.deepEqual(cards.map((card) => card.site._id), ['z', 'x', 'y']);
  assert.deepEqual(cards.map((card) => card.workedAt), ['2026-12-01T00:00:00.000Z', '', '']);
});

test("a card's version is the site's 매출 기준 버전: the picked one, else 변경견적 → 최종안 → 수정안 → 초안", () => {
  const versions = [
    version('draft', 's', { updatedAt: '2026-12-28T00:00:00.000Z' }),
    version('final', 's', { versionType: 'final' }),
    version('revision', 's', { versionType: 'revision' }),
  ];
  const [auto] = buildSiteCards([site('s')], versions);
  assert.equal(auto.base?._id, 'final');
  assert.equal(auto.chosenId, '');
  assert.equal(auto.autoBase?._id, 'final');
  assert.equal(auto.versions.length, 3);

  const [picked] = buildSiteCards([site('s', { salesEstimateId: 'draft' })], versions);
  assert.equal(picked.base?._id, 'draft');
  assert.equal(picked.chosenId, 'draft');
  assert.equal(picked.autoBase?._id, 'final');
});

test('a picked version that was deleted counts as not picked', () => {
  const [card] = buildSiteCards([site('s', { salesEstimateId: 'gone' })], [version('draft', 's')]);
  assert.equal(card.base?._id, 'draft');
  assert.equal(card.chosenId, '');
});

test("another site's version never shows on a card, and a site without one has no base", () => {
  const cards = buildSiteCards([site('a'), site('b')], [version('v', 'a'), version('lost', undefined), version('w', 'trashed')]);
  const byId = Object.fromEntries(cards.map((card) => [card.site._id, card]));
  assert.deepEqual(byId.a.versions.map((item) => item._id), ['v']);
  assert.deepEqual(byId.b.versions, []);
  assert.equal(byId.b.base, undefined);
});

test('workedLabel says 오늘 with the time, 어제, then the date, in Korean time', () => {
  // 2026-12-28 14:30 in Seoul.
  const now = new Date('2026-12-28T05:30:00.000Z');
  const label = (updatedAt) => workedLabel(buildSiteCards([site('s')], [version('v', 's', { updatedAt })])[0], now);
  assert.equal(label('2026-12-28T05:20:00.000Z'), '오늘 14:20 수정');
  // 00:05 in Seoul is still the day before in UTC.
  assert.equal(label('2026-12-27T15:05:00.000Z'), '오늘 00:05 수정');
  assert.equal(label('2026-12-27T14:59:00.000Z'), '어제 수정');
  assert.equal(label('2026-12-26T05:00:00.000Z'), '12월 26일 수정');
  assert.equal(label('2025-12-26T05:00:00.000Z'), '2025년 12월 26일 수정');
});

test('어제 works across the new year', () => {
  const now = new Date('2027-01-01T03:00:00.000Z');
  const [card] = buildSiteCards([site('s')], [version('v', 's', { updatedAt: '2026-12-31T03:00:00.000Z' })]);
  assert.equal(workedLabel(card, now), '어제 수정');
});

test('workedLabel of a site without a version says when it was registered, and nothing without a time', () => {
  const now = new Date('2026-12-28T05:30:00.000Z');
  assert.equal(workedLabel(buildSiteCards([site('s', { createdAt: '2026-12-26T05:00:00.000Z' })], [])[0], now), '12월 26일 등록');
  assert.equal(workedLabel(buildSiteCards([site('s', { createdAt: undefined })], [])[0], now), '');
});

test('versionTypeLabel names the kinds, and an unknown one reads as 초안', () => {
  assert.deepEqual(['draft', 'revision', 'final', 'change', undefined, 'x'].map(versionTypeLabel), ['초안', '수정안', '최종안', '변경견적', '초안', '초안']);
});

test('the 예상 figures are the estimate-based ones, or the old fields of a version saved before they were stored', () => {
  const now = { executionCostTotal: 1, marginAmount: 2, marginRate: 3, estimateExecutionCostTotal: 700, estimatedMarginAmount: 300, estimatedMarginRate: 30 };
  assert.deepEqual([estimatedCostOf(now), estimatedMarginOf(now), estimatedMarginRateOf(now)], [700, 300, 30]);
  const old = { executionCostTotal: 700, marginAmount: 300, marginRate: 30 };
  assert.deepEqual([estimatedCostOf(old), estimatedMarginOf(old), estimatedMarginRateOf(old)], [700, 300, 30]);
  assert.deepEqual([estimatedCostOf(undefined), estimatedMarginOf(undefined), estimatedMarginRateOf(undefined)], [0, 0, 0]);
  // An 예상 of 0 is a real 0, not a missing one.
  assert.equal(estimatedMarginOf({ marginAmount: 5, estimatedMarginAmount: 0 }), 0);
});

test('estimateWorkUrl opens one site, and the cards without one', () => {
  assert.equal(estimateWorkUrl('site 1/2'), '/manager-weve-7519/estimate?siteId=site%201%2F2');
  assert.equal(estimateWorkUrl(), '/manager-weve-7519/estimate');
});

test('the cards get no lines, schedules or customer-page fields', () => {
  for (const field of CARD_ESTIMATE_FIELDS) assert.doesNotMatch(field, /Json$|memo/i);
  for (const field of CARD_SITE_FIELDS) assert.doesNotMatch(field, /^progress|memo/i);
  assert.deepEqual(pickFields({ _id: 's', title: '현장', progressCode: 'secret', memo: 'x', deletedAt: '' }, CARD_SITE_FIELDS), { _id: 's', title: '현장' });
});
