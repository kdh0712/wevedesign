import test from 'node:test';
import assert from 'node:assert/strict';
import { groupVendorsByService, splitVendorsForWork, vendorMatchesWork, vendorServiceParts, vendorServiceSuggestions } from '../app/lib/vendor-service.ts';

// 업무 분야로 업체 고르기 · 분야별 목록 (spec docs/superpowers/specs/2026-12-06-schedule-weekends-vendor-fields-design.md).

test('vendorServiceParts splits the 업무 분야 into its fields', () => {
  assert.deepEqual(vendorServiceParts(' 도배 / 장판 '), ['도배', '장판']);
  assert.deepEqual(vendorServiceParts('도배, 장판·필름|몰딩\n타일'), ['도배', '장판', '필름', '몰딩', '타일']);
  assert.deepEqual(vendorServiceParts('목 공'), ['목공']);
  assert.deepEqual(vendorServiceParts('도배/도배'), ['도배']);
  assert.deepEqual(vendorServiceParts(''), []);
  assert.deepEqual(vendorServiceParts(undefined), []);
});

test('vendorMatchesWork: one name inside the other counts, spaces ignored', () => {
  assert.equal(vendorMatchesWork('목공', '목공사'), true);
  assert.equal(vendorMatchesWork('전기', '전기 공사'), true);
  assert.equal(vendorMatchesWork('도배/장판', '도배'), true);
  assert.equal(vendorMatchesWork('타일공사', '타일'), true);
  assert.equal(vendorMatchesWork('도배', '목공'), false);
  assert.equal(vendorMatchesWork('', '목공'), false);
  assert.equal(vendorMatchesWork('목공', ''), false);
});

test('a one-letter field only matches exactly, so it does not match every 공사', () => {
  assert.equal(vendorMatchesWork('공', '목공사'), false);
  assert.equal(vendorMatchesWork('공', '공'), true);
});

const vendors = [
  { _id: 'a', name: '한결목공', service: '목공' },
  { _id: 'b', name: '바른전기', service: '전기' },
  { _id: 'c', name: '우리인테리어', service: '도배/목공' },
  { _id: 'd', name: '무명', service: '' },
];

test('splitVendorsForWork puts the vendors whose 업무 분야 matches the 공사 first, keeping the order', () => {
  const { matching, others } = splitVendorsForWork(vendors, '목공사');
  assert.deepEqual(matching.map((vendor) => vendor._id), ['a', 'c']);
  assert.deepEqual(others.map((vendor) => vendor._id), ['b', 'd']);
  assert.deepEqual(splitVendorsForWork(vendors, '').matching, []);
});

test('groupVendorsByService lists each field in 가나다 order with its vendors, none last', () => {
  const groups = groupVendorsByService(vendors);
  assert.deepEqual(
    groups.map((group) => [group.field, group.vendors.map((vendor) => vendor._id)]),
    [
      ['도배', ['c']],
      ['목공', ['a', 'c']],
      ['전기', ['b']],
      ['업무 분야 없음', ['d']],
    ],
  );
});

test('groupVendorsByService joins fields written with and without spaces under the first spelling', () => {
  const groups = groupVendorsByService([
    { _id: 'a', service: '목공' },
    { _id: 'b', service: '목 공' },
  ]);
  assert.deepEqual(groups.map((group) => [group.field, group.vendors.length]), [['목공', 2]]);
});

test('vendorServiceSuggestions gives each field once, in 가나다 order', () => {
  assert.deepEqual(vendorServiceSuggestions(vendors), ['도배', '목공', '전기']);
});

test('the separators Korean users type also split the fields (review finding)', () => {
  assert.deepEqual(vendorServiceParts('도배ㆍ장판'), ['도배', '장판']);
  assert.deepEqual(vendorServiceParts('도배•장판，필름、몰딩+타일&욕실'), ['도배', '장판', '필름', '몰딩', '타일', '욕실']);
});
