import test from 'node:test';
import assert from 'node:assert/strict';
import { SITE_LIST_FILTERS, countSiteListFilters, filterSiteList, siteMatchesListFilter } from '../app/lib/site-list-filter.ts';

const site = (status, extra = {}) => ({ title: `${status || '없음'} 현장`, status, ...extra });

test("the filters of 견적 작업's site cards are 전체 · 진행중 · 미체결 · 완료 · 상담중", () => {
  assert.deepEqual([...SITE_LIST_FILTERS], ['전체', '진행중', '미체결', '완료', '상담중']);
});

test('진행중 · 미체결 · 완료 follow the 현장 폴더 (계약·시공중 are 진행중; anything else not 완료 is 미체결)', () => {
  for (const status of ['계약', '시공중']) assert.equal(siteMatchesListFilter(site(status), '진행중'), true, status);
  for (const status of ['상담중', '상담완료', '실측 예정', '견적', '보류', '', undefined]) {
    assert.equal(siteMatchesListFilter(site(status), '미체결'), true, String(status));
    assert.equal(siteMatchesListFilter(site(status), '진행중'), false, String(status));
  }
  assert.equal(siteMatchesListFilter(site('완료'), '완료'), true);
  assert.equal(siteMatchesListFilter(site('완료'), '미체결'), false);
});

test('상담중 is a site still in 상담중; a site without a status shows as 상담중, so it counts too', () => {
  assert.equal(siteMatchesListFilter(site('상담중'), '상담중'), true);
  assert.equal(siteMatchesListFilter(site(''), '상담중'), true);
  assert.equal(siteMatchesListFilter(site(undefined), '상담중'), true);
  for (const status of ['상담완료', '견적', '계약', '완료']) assert.equal(siteMatchesListFilter(site(status), '상담중'), false, status);
});

test('전체 keeps every site, and an unknown filter reads as 전체', () => {
  for (const status of ['상담중', '계약', '완료', '']) {
    assert.equal(siteMatchesListFilter(site(status), '전체'), true);
    assert.equal(siteMatchesListFilter(site(status), 'nope'), true);
  }
});

test('countSiteListFilters counts each filter over all sites', () => {
  const sites = [site('상담중'), site(''), site('견적'), site('계약'), site('시공중'), site('완료')];
  assert.deepEqual(countSiteListFilters(sites), { 전체: 6, 진행중: 2, 미체결: 3, 완료: 1, 상담중: 2 });
});

test('filterSiteList keeps the sites of the filter that match the search (현장명·고객명·연락처·주소)', () => {
  const sites = [
    site('계약', { title: '호계동 e편한세상 105동', customerName: '김고객' }),
    site('상담중', { title: '샛별 한양 616동', customerName: '윤고객' }),
    site('완료', { title: '요가쉼', customerName: '심고객', address: '안양시 동안구' }),
  ];
  assert.deepEqual(filterSiteList(sites, '전체', '').map((item) => item.title), ['호계동 e편한세상 105동', '샛별 한양 616동', '요가쉼']);
  assert.deepEqual(filterSiteList(sites, '전체', '한양').map((item) => item.title), ['샛별 한양 616동']);
  assert.deepEqual(filterSiteList(sites, '전체', ' 동안구 ').map((item) => item.title), ['요가쉼']);
  assert.deepEqual(filterSiteList(sites, '진행중', '').map((item) => item.title), ['호계동 e편한세상 105동']);
  assert.deepEqual(filterSiteList(sites, '진행중', '한양'), []);
});
