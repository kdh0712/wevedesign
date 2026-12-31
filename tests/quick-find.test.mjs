import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FIND_COMMANDS,
  findAll,
  findRange,
  findStart,
  findTargetUrl,
  officeTabOf,
  officeTargetFrom,
  estimateViewFrom,
  siteWays,
  sitesToPick,
} from '../app/lib/quick-find.ts';
import { canOpenTab } from '../app/lib/manager-tabs.ts';
import { parseRecentSites, recentLabel, withRecentSite } from '../app/lib/recent-sites.ts';

const admin = { role: 'admin', permissions: [] };
const staff = (...permissions) => ({ role: 'staff', permissions });
const cut = (text, query) => {
  const range = findRange(text, query);
  return range ? text.slice(...range) : null;
};

const sites = [
  { _id: 's1', title: '행복마을3단지 101동 1203호', customerName: '홍길동', customerPhone: '010-1234-5678', address: '경기 예시시 행복로 36', status: '견적', createdAt: '2026-12-01' },
  { _id: 's2', title: '사랑마을 202동 503호', customerName: '박견본', customerPhone: '010-2222-3333', address: '경기 예시시 사랑로 5 (행복마을 옆)', status: '계약', createdAt: '2026-12-20' },
  { _id: 's3', title: '값진상가 1층', customerName: '이보기', customerPhone: '', address: '', status: '시공중', createdAt: '2026-11-01' },
];
const customers = [
  { _id: 'c1', name: '홍길동', phone: '010-1234-5678' },
  { _id: 'c2', name: '최새별', phone: '010-9999-0000' },
];
const consultations = [
  { _id: 'q1', name: '이보기', phone: '010-5555-6666', address: '', message: '안녕하세요. 이사 앞두고 있는데 행복마을 34평 욕실 문의드려요.', createdAt: '2026-12-29T01:00:00Z' },
];
const lists = { sites, customers, consultations };
const keys = (groups) => groups.map((group) => [group.key, group.rows.map((row) => row.id)]);

test('초성 find a name, and a part typed so far does too', () => {
  assert.equal(cut('행복마을3단지', 'ㅎㅂㅁㅇ'), '행복마을');
  assert.equal(cut('우리 행복마을', 'ㅎㅂ'), '행복');
  assert.equal(cut('행복마을', '행복ㅁ'), '행복마');
  assert.equal(cut('행복마을', 'ㅂㅎ'), null);
  // Half-typed: 행보 → 행복, 해 → 행.
  assert.equal(cut('행복마을', '행보'), '행복');
  assert.equal(cut('행복마을', '해'), '행');
  // Only the last letter may be half-typed.
  assert.equal(cut('행복마을', '해복'), null);
});

test('letters the keyboard joins on the way are read apart', () => {
  // ㄱㅅ comes out of the Korean keyboard as ㄳ.
  assert.equal(cut('공사안내문', 'ㄳ'), '공사');
  assert.equal(cut('부가세 별도', 'ㅄ'), null);
  assert.equal(cut('발주서', 'ㅂㅈㅅ'), '발주서');
  // 사랑 passes through 살, 갑시 through 값.
  assert.equal(cut('사랑마을', '살'), '사랑');
  assert.equal(cut('갑시다', '값'), '갑시');
  assert.equal(cut('값진상가', '값'), '값');
});

test('spaces and capitals do not matter', () => {
  assert.equal(cut('행복마을 3단지 101동', '마을3단지'), '마을 3단지');
  assert.equal(cut('LG 자이', 'lg자'), 'LG 자');
  assert.equal(cut('행복마을', '   '), null);
});

test('every word has to fit somewhere, in any field', () => {
  assert.deepEqual(keys(findAll('행복 1203', lists, admin)), [['sites', ['s1']]]);
  assert.deepEqual(keys(findAll('홍길동 101동', lists, admin)), [['sites', ['s1']]]);
  assert.deepEqual(findAll('행복 없는말', lists, admin), []);
});

test('sites whose name fits come before those that only mention it', () => {
  const [group, second] = findAll('ㅎㅂㅁㅇ', lists, admin);
  assert.deepEqual(group.rows.map((row) => row.id), ['s1', 's2']);
  assert.deepEqual(group.rows[0].marks.title, [[0, 4]]);
  assert.equal(group.rows[1].marks.title.length, 0);
  assert.equal(sites[1].address.slice(...group.rows[1].marks.address[0]), '행복마을');
  assert.deepEqual([second.key, second.rows.map((row) => row.id)], ['consultations', ['q1']]);
});

test('a site opened lately comes first among equals', () => {
  const twins = { sites: [{ _id: 'a', title: '행복 1' }, { _id: 'b', title: '행복 2' }] };
  assert.deepEqual(findAll('행복', twins, admin, ['b'])[0].rows.map((row) => row.id), ['b', 'a']);
});

test('a phone number is found however it is written, and shown', () => {
  for (const query of ['1234', '010-1234', '01012345678', '010 1234 5678', '+82 10-1234-5678']) {
    const groups = findAll(query, lists, admin);
    assert.deepEqual(keys(groups), [['sites', ['s1']], ['customers', ['c1']]], query);
    assert.equal(groups[0].rows[0].byPhone, true, query);
  }
  // Three digits are a 동 or a 호, not a phone number.
  assert.deepEqual(keys(findAll('101', lists, admin)), [['sites', ['s1']]]);
});

test('a name and a phone number together, as they are pasted', () => {
  for (const query of ['홍길동 5678', '홍길동 010-1234-5678', '홍길동 010 1234 5678', '5678 홍길동']) {
    const groups = findAll(query, lists, admin);
    assert.deepEqual(keys(groups).map(([, ids]) => ids[0]).sort(), ['c1', 's1'], query);
    assert.ok(groups.every((group) => group.rows[0].kind !== 'site' || group.rows[0].byPhone), query);
  }
  assert.deepEqual(findAll('홍길동 9999', lists, admin), []);
  assert.deepEqual(findAll('없는말 5678', lists, admin), []);
});

test('동 and 호 written with a hyphen', () => {
  assert.deepEqual(keys(findAll('101-1203', lists, admin)), [['sites', ['s1']]]);
  // A lot number stays one word: 1 and 2 on their own would fit nearly every site.
  assert.deepEqual(findAll('1-2', { sites: [{ _id: 'x', title: '예시 1동 2호' }] }, admin), []);
});

// 카카오 상담 keeps every answer in the message, 예산 too, and a customer may be looking at the screen.
test('a consultation found by its message says so and never prints the message', () => {
  const budget = { _id: 'k1', name: '고예시', message: '공간유형: 아파트 평수: 30평대 예산: 5,000만원', status: '신규' };
  for (const query of ['30평대', '고예시', '5,000']) {
    const [row] = findAll(query, { consultations: [budget] }, admin)[0].rows;
    assert.equal(row.inMessage, query !== '고예시', query);
    assert.equal(row.detail.text, '', query);
    assert.equal(JSON.stringify({ ...row, consultation: null }).includes('만원'), false, query);
  }
  const row = findAll('욕실', lists, admin).find((group) => group.key === 'consultations').rows[0];
  assert.equal(row.inMessage, true);
  assert.equal(row.detail.text.includes('욕실'), false);
});

test('functions are found by name, by 초성 and by other words for them', () => {
  const names = (query, user = admin) => findAll(query, {}, user).flatMap((group) => group.rows.map((row) => row.name));
  assert.equal(names('부가세')[0], '부가세 포함 견적서 뽑기');
  assert.ok(names('부가세').includes('계약서 부가세 포함·별도 바꾸기'));
  assert.equal(names('ㅂㅈㅅ')[0], '발주서 만들기');
  assert.ok(names('엑셀').includes('견적서 엑셀로 받기'));
  assert.ok(names('복구').includes('휴지통'));
  assert.deepEqual(names('복구', staff('sites')), []);
});

test('a function whose name fits is put before sites that only mention the word', () => {
  const groups = findAll('발주서', { sites: [{ _id: 'x', title: '예시', address: '옛 발주서 상가' }] }, admin);
  assert.deepEqual(groups.map((group) => group.key), ['commands', 'sites']);
});

test('long lists are cut and say how many more there are', () => {
  const many = Array.from({ length: 30 }, (_, index) => ({ _id: `m${index}`, title: `행복 ${index}` }));
  const [group] = findAll('행복', { sites: many }, admin);
  assert.equal(group.rows.length, 6);
  assert.equal(group.more, 24);
});

test('only the ways in the account has are offered', () => {
  assert.deepEqual(siteWays(admin).map((way) => way.key), ['estimate', 'site', 'chat', 'schedule']);
  assert.deepEqual(siteWays(staff('estimates')).map((way) => way.key), ['estimate', 'schedule']);
  assert.deepEqual(siteWays(staff('customers')).map((way) => way.key), ['site']);
  // 매출 관리 alone gets the site list from the server, but has no page to open one on.
  assert.deepEqual(findAll('행복', lists, staff('sales')), []);
  assert.deepEqual(findAll('행복', lists, null), []);
  assert.deepEqual(findStart(lists, null, []), []);
});

test('every function opens a menu the account has', () => {
  for (const user of [staff('estimates'), staff('sites'), staff('customers'), staff('sales'), staff('portfolio'), staff('dashboard'), staff()]) {
    for (const group of [...findStart(lists, user, []), ...'견현매재업홈외계휴상발공'.split('').flatMap((letter) => findAll(letter, lists, user))]) {
      if (group.key !== 'commands') continue;
      for (const row of group.rows) {
        const tab = row.view ? 'estimates' : row.target.kind === 'tab' ? row.target.tab : row.target.kind === 'newSite' ? 'sites' : 'estimates';
        assert.ok(canOpenTab(user, tab), `${JSON.stringify(user.permissions)} ${row.name}`);
      }
    }
  }
  assert.equal(new Set(FIND_COMMANDS.map((command) => command.id)).size, FIND_COMMANDS.length);
});

test('tabs open as the menus always did', () => {
  assert.equal(canOpenTab(staff('customers'), 'sites'), true);
  assert.equal(canOpenTab(staff('sites'), 'acquisition'), true);
  assert.equal(canOpenTab(staff('customers'), 'acquisition'), false);
  assert.equal(canOpenTab(staff('sales'), 'lab'), true);
  assert.equal(canOpenTab(staff('accounts'), 'accounts'), false);
  assert.equal(canOpenTab(staff('dashboard', 'sites'), 'trash'), false);
  assert.equal(canOpenTab(admin, 'trash'), true);
});

test('with nothing typed: recent sites that still exist, then the usual functions', () => {
  const groups = findStart(lists, admin, ['s2', 'gone', 's1']);
  assert.deepEqual(keys(groups)[0], ['recent', ['s2', 's1']]);
  assert.deepEqual(groups[1].rows.map((row) => row.name), ['새 현장 등록', '견적서 뽑기', '발주서 만들기']);
  assert.deepEqual(findStart(lists, admin, []).map((group) => group.key), ['commands']);
  assert.deepEqual(findStart(lists, staff('estimates'), [])[0].rows.map((row) => row.name), ['견적서 뽑기', '발주서 만들기']);
});

test('picking the site for a function: recent ones first, or the newest when none', () => {
  assert.deepEqual(keys(sitesToPick('', sites, ['s3'])), [['recent', ['s3']], ['sites', ['s2', 's1']]]);
  assert.deepEqual(keys(sitesToPick('', sites, [])), [['sites', ['s2', 's1', 's3']]]);
  assert.deepEqual(keys(sitesToPick('ㅅㄹ', sites, [])), [['sites', ['s2']]]);
});

test('a target survives the trip through the address', () => {
  const params = (target) => new URL(findTargetUrl(target), 'https://example.test');
  for (const target of [
    { kind: 'tab', tab: 'sales' },
    { kind: 'newSite' },
    { kind: 'site', siteId: 'a b&c' },
    { kind: 'chat', siteId: 's1' },
    { kind: 'customer', customerId: 'c1' },
    { kind: 'consultation', consultationId: 'q1' },
  ]) {
    const url = params(target);
    assert.equal(url.pathname, '/manager-weve-7519');
    assert.deepEqual(officeTargetFrom(url.searchParams), target);
  }
  const url = params({ kind: 'estimate', siteId: 's1', view: { tab: 'documents', doc: 'summary', vat: 'included' } });
  assert.equal(url.pathname, '/manager-weve-7519/estimate');
  assert.equal(url.searchParams.get('siteId'), 's1');
  assert.deepEqual(estimateViewFrom(url.searchParams), { tab: 'documents', doc: 'summary', vat: 'included' });
  assert.equal(findTargetUrl({ kind: 'estimate', siteId: 's1' }), '/manager-weve-7519/estimate?siteId=s1');
  assert.equal(findTargetUrl({ kind: 'estimateCards' }), '/manager-weve-7519/estimate');
});

test('an address made by hand opens nothing odd', () => {
  assert.equal(officeTargetFrom(new URLSearchParams('')), null);
  assert.equal(officeTargetFrom(new URLSearchParams('tab=nothing')), null);
  assert.deepEqual(officeTargetFrom(new URLSearchParams('tab=sales&site=s1')), { kind: 'tab', tab: 'sales' });
  assert.deepEqual(officeTargetFrom(new URLSearchParams('tab=sites')), { kind: 'tab', tab: 'sites' });
  assert.equal(estimateViewFrom(new URLSearchParams('siteId=s1')), null);
  assert.equal(estimateViewFrom(new URLSearchParams('view=nothing&doc=cover')), null);
  assert.deepEqual(estimateViewFrom(new URLSearchParams('view=documents&doc=nothing&vat=half')), { tab: 'documents' });
  assert.deepEqual(estimateViewFrom(new URLSearchParams('view=schedule&doc=cover')), { tab: 'schedule' });
});

test('recent sites: newest first, once each, eight at most', () => {
  let list = [];
  for (let index = 0; index < 10; index += 1) list = withRecentSite(list, `s${index}`, 1000 + index);
  list = withRecentSite(list, 's5', 2000);
  assert.deepEqual(list.map((item) => item.id), ['s5', 's9', 's8', 's7', 's6', 's4', 's3', 's2']);
  assert.deepEqual(withRecentSite([], '', 1), []);
  assert.deepEqual(parseRecentSites('nonsense'), []);
  assert.deepEqual(parseRecentSites('{"id":1}'), []);
  assert.deepEqual(parseRecentSites('[{"id":"a","at":5},{"id":3,"at":5},null,{"id":"b"}]'), [{ id: 'a', at: 5 }]);
});

test('when a recent site was opened', () => {
  const now = Date.parse('2026-12-31T03:00:00Z');
  const ago = (minutes) => recentLabel(now - minutes * 60_000, now);
  assert.equal(ago(0), '방금');
  assert.equal(ago(-3), '방금');
  assert.equal(ago(10), '10분 전');
  assert.equal(ago(125), '2시간 전');
  // 12:00 in Seoul: thirteen hours ago was yesterday.
  assert.equal(ago(13 * 60), '어제');
  assert.equal(ago(3 * 24 * 60), '12월 28일');
});

test('the tab of the management page a target is in', () => {
  assert.equal(officeTabOf({ kind: 'tab', tab: 'vendors' }), 'vendors');
  assert.equal(officeTabOf({ kind: 'newSite' }), 'sites');
  assert.equal(officeTabOf({ kind: 'site', siteId: 's1' }), 'sites');
  assert.equal(officeTabOf({ kind: 'customer', customerId: 'c1' }), 'sites');
  assert.equal(officeTabOf({ kind: 'consultation', consultationId: 'q1' }), 'consultations');
  // A chat opens over any tab, and the estimates are a page of their own.
  assert.equal(officeTabOf({ kind: 'chat', siteId: 's1' }), null);
  assert.equal(officeTabOf({ kind: 'estimate', siteId: 's1' }), null);
});
