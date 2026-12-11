import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HISTORY_LEN_MAX,
  HISTORY_LEN_MIN,
  HISTORY_MAX_ITEMS,
  HISTORY_X_MAX,
  historyFromProjects,
  historyInReadingOrder,
  historyLatestYear,
  layoutHistoryItems,
  newHistoryItem,
  placeDraggedBlock,
  readHistoryItems,
  toStoredHistoryItems,
} from '../app/lib/history-wall-rules.ts';

// 홈페이지 연혁 벽(시안 I): 관리자에서 연도·현장명·사진을 적고 벽 위에 끌어 놓는다.

test('saved rows and manager drafts read the same way', () => {
  const fromSanity = readHistoryItems([{ _key: 'a1', year: '2012', sites: '제주 단독 주택\n\n 목조주택 ', x: 12.34, side: 'down', len: 40, photo: 'https://cdn.sanity.io/images/x/y/a.jpg' }]);
  const fromDraft = readHistoryItems([{ key: 'a1', year: '2012', sites: ['제주 단독 주택', '', '목조주택'], x: 12.34, side: 'down', len: 40, photo: 'https://cdn.sanity.io/images/x/y/a.jpg' }]);
  assert.deepEqual(fromSanity, fromDraft);
  assert.deepEqual(fromSanity[0], { key: 'a1', year: '2012', sites: ['제주 단독 주택', '목조주택'], x: 12.3, side: 'down', len: 40, photo: 'https://cdn.sanity.io/images/x/y/a.jpg' });
});

test('values are kept on the wall and bad input is dropped', () => {
  const [item] = readHistoryItems([{ _key: 'bad key!', year: ' 2020 ', sites: 'a', x: 140, side: 'sideways', len: 9999, photo: 'http://evil.example/p.jpg' }]);
  assert.equal(item.key, 'badkey');
  assert.equal(item.year, '2020');
  assert.equal(item.x, HISTORY_X_MAX);
  assert.equal(item.side, 'up');
  assert.equal(item.len, HISTORY_LEN_MAX);
  assert.equal(item.photo, '');
  assert.equal(readHistoryItems([{ year: '2021', len: -5 }])[0].len, HISTORY_LEN_MIN);
  assert.deepEqual(readHistoryItems('nope'), []);
  assert.deepEqual(readHistoryItems([null, 3, { year: '', sites: '' }]), []);
});

test('duplicate keys get a unique key and the list stops at the limit', () => {
  const items = readHistoryItems([{ _key: 'k', year: '2011' }, { _key: 'k', year: '2012' }]);
  assert.notEqual(items[0].key, items[1].key);
  const many = Array.from({ length: 40 }, (_, i) => ({ year: String(2000 + i) }));
  assert.equal(readHistoryItems(many).length, HISTORY_MAX_ITEMS);
});

test('stored rows round-trip', () => {
  const items = readHistoryItems([{ key: 'k1', year: '2026', sites: ['요가, 쉼', '인덕삼성'], x: 80, side: 'up', len: 30, photo: '' }]);
  const stored = toStoredHistoryItems(items);
  assert.deepEqual(stored[0], { _type: 'object', _key: 'k1', year: '2026', sites: '요가, 쉼\n인덕삼성', x: 80, side: 'up', len: 30, photo: '' });
  assert.deepEqual(readHistoryItems(stored), items);
});

test('reading order follows the wall from left to right', () => {
  const items = readHistoryItems([{ key: 'b', year: '2020', x: 50 }, { key: 'a', year: '2011', x: 5 }, { key: 'c', year: '2026', x: 80 }]);
  assert.deepEqual(historyInReadingOrder(items).map((item) => item.year), ['2011', '2020', '2026']);
});

test('auto layout spreads years and alternates above and below', () => {
  const items = layoutHistoryItems([{ year: '2011', sites: ['a'] }, { year: '2012', sites: ['b'] }, { year: '2013', sites: ['c'] }]);
  assert.deepEqual(items.map((item) => item.side), ['up', 'down', 'up']);
  assert.ok(items[0].x < items[1].x && items[1].x < items[2].x);
  assert.ok(items.every((item) => item.x >= 0 && item.x <= HISTORY_X_MAX));
});

test('fill from 시공 사례: one year per project year, oldest first, titles as sites', () => {
  const items = historyFromProjects([
    { title: '인덕삼성', year: '2026' },
    { title: '수원상가주택', year: '2021. 04' },
    { title: '요가, 쉼', year: '2026' },
    { title: '연도 없음' },
    { title: '', year: '2012' },
  ]);
  assert.deepEqual(items.map((item) => [item.year, item.sites]), [['2021', ['수원상가주택']], ['2026', ['인덕삼성', '요가, 쉼']]]);
});

test('the right end shows the newest year written', () => {
  const items = readHistoryItems([{ year: '2011' }, { year: '2026~' }, { year: '준비 중' }]);
  assert.equal(historyLatestYear(items, '2030'), '2026');
  assert.equal(historyLatestYear([], '2030'), '2030');
});

test('a new year goes into the widest gap on the side with fewer years', () => {
  const items = readHistoryItems([{ key: 'a', year: '2011', x: 3, side: 'up' }, { key: 'b', year: '2012', x: 10, side: 'up' }]);
  const added = newHistoryItem(items, 'new');
  assert.equal(added.key, 'new');
  assert.equal(added.side, 'down');
  assert.ok(added.x > 10, `x ${added.x} should be in the empty right part`);
});

test('dragging: the block middle above the line puts it above, the gap becomes the line length', () => {
  // wall 1280px wide, main line at 360px from the top, block 80px tall
  assert.deepEqual(placeDraggedBlock({ blockLeft: 640, blockTop: 200, blockHeight: 80, wallWidth: 1280, axisY: 360 }), { x: 50, side: 'up', len: 80 });
  assert.deepEqual(placeDraggedBlock({ blockLeft: 128, blockTop: 420, blockHeight: 80, wallWidth: 1280, axisY: 360 }), { x: 10, side: 'down', len: 60 });
  // too close to the line and past the right edge are held inside the limits
  const close = placeDraggedBlock({ blockLeft: 5000, blockTop: 300, blockHeight: 80, wallWidth: 1280, axisY: 360 });
  assert.equal(close.x, HISTORY_X_MAX);
  assert.equal(close.len, HISTORY_LEN_MIN);
});
