import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_VENDOR_FIELD,
  defaultVendorFolder,
  groupVendorsByService,
  resolveVendorFolder,
  splitVendorsForWork,
  vendorFolderList,
  vendorInFolder,
  vendorMatchesQuery,
  vendorMatchesWork,
  vendorServiceParts,
  vendorServiceSuggestions,
} from '../app/lib/vendor-service.ts';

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

// 협력업체 폴더 (spec docs/superpowers/specs/2026-12-06-vendor-folders-design.md).
const many = [
  { _id: 'a', name: '한결목공', manager: '김반장', phone: '010-1234-5678', service: '목공' },
  { _id: 'b', name: '바른전기', manager: '', phone: '02-511-4560', service: '전기' },
  { _id: 'c', name: '우리인테리어', manager: '박실장', phone: '', service: '도배/목공' },
  { _id: 'd', name: '나무공방', manager: '', phone: '', service: '목공' },
  { _id: 'e', name: '무명', manager: '', phone: '', service: '' },
  { _id: 'f', name: '철거왕', manager: '이사장', phone: '010-5555-6666', service: '철거' },
];

test('vendorFolderList: folders by most vendors, then 가나다, 업무 분야 없음 last, with the total of vendors', () => {
  const { total, folders } = vendorFolderList(many);
  assert.equal(total, 6);
  assert.deepEqual(
    folders.map((folder) => [folder.field, folder.count, folder.matches]),
    [
      ['목공', 3, false],
      ['도배', 1, false],
      ['전기', 1, false],
      ['철거', 1, false],
      ['업무 분야 없음', 1, false],
    ],
  );
});

test('vendorFolderList puts the folders that fit the 공사 first', () => {
  const { folders } = vendorFolderList(many, '철거 공사');
  assert.deepEqual(folders.map((folder) => [folder.field, folder.matches]).slice(0, 2), [['철거', true], ['목공', false]]);
  assert.equal(defaultVendorFolder(folders), '철거');
  assert.equal(defaultVendorFolder(vendorFolderList(many, '방수').folders), '');
});

test('vendorInFolder: 전체, a field, or 업무 분야 없음', () => {
  assert.equal(vendorInFolder(many[2], ''), true);
  assert.equal(vendorInFolder(many[2], '도배'), true);
  assert.equal(vendorInFolder(many[2], '목공'), true);
  assert.equal(vendorInFolder(many[2], '전기'), false);
  assert.equal(vendorInFolder(many[4], NO_VENDOR_FIELD), true);
  assert.equal(vendorInFolder(many[0], NO_VENDOR_FIELD), false);
  assert.equal(vendorInFolder({ service: '목 공' }, '목공'), true);
});

test('vendorMatchesQuery finds a vendor by name, 담당자, number or 업무 분야, spaces and dashes ignored', () => {
  assert.equal(vendorMatchesQuery(many[0], ''), true);
  assert.equal(vendorMatchesQuery(many[0], '한결'), true);
  assert.equal(vendorMatchesQuery(many[0], '김반장'), true);
  assert.equal(vendorMatchesQuery(many[0], '5678'), true);
  assert.equal(vendorMatchesQuery(many[0], '010-1234'), true);
  assert.equal(vendorMatchesQuery(many[2], '도 배'), true);
  assert.equal(vendorMatchesQuery(many[0], '전기'), false);
});

test('resolveVendorFolder keeps a remembered folder only while it still exists', () => {
  const { folders } = vendorFolderList(many);
  assert.equal(resolveVendorFolder('목공', folders), '목공');
  assert.equal(resolveVendorFolder('방수', folders), '');
  assert.equal(resolveVendorFolder('', folders), '');
  assert.equal(resolveVendorFolder(NO_VENDOR_FIELD, folders), NO_VENDOR_FIELD);
});
