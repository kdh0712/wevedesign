import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_ROOM,
  ALL_ROOM_TITLE,
  activePeople,
  canDeleteMessage,
  chatPhotoPathname,
  chatRooms,
  chatTotal,
  isChatMessageId,
  isChatPhotoPathname,
  isChatRoomId,
  mergeMessages,
  newestLine,
  newPersonReads,
  parseChatAction,
  pollDelay,
  readState,
  splitLinks,
  toChatMessage,
} from '../app/lib/site-chat.ts';

const id = 'cm-0123456789abcdef01234567';
const photo = { id: '0123456789abcdef', pathname: 'chat/0123456789abcdef01234567.jpg', width: 1600, height: 1200 };
const send = (extra) => parseChatAction({ action: 'send', room: 's1', id, text: '타일 2시 도착', photos: [], ...extra });

test('room and message ids', () => {
  assert.equal(isChatRoomId(ALL_ROOM), true);
  assert.equal(isChatRoomId('officeSites-abc123'), true);
  for (const bad of ['', '../x', 'a/b', null, 3]) assert.equal(isChatRoomId(bad), false, String(bad));
  assert.equal(isChatMessageId(id), true);
  assert.equal(isChatMessageId('cm-xyz'), false);
});

test('a message needs text or a photo, up to 2000 characters and 5 photos', () => {
  assert.deepEqual(send({ text: '  타일 2시 도착 ' }), { ok: true, action: 'send', room: 's1', id, text: '타일 2시 도착', photos: [] });
  assert.equal(send({ text: 'x'.repeat(2000) }).ok, true);
  assert.equal(send({ text: 'x'.repeat(2001) }).ok, false);
  assert.equal(send({ text: '   ' }).ok, false);
  assert.deepEqual(send({ text: '', photos: [photo] }).photos, [photo]);
  assert.equal(send({ photos: Array(5).fill(photo) }).ok, true);
  assert.equal(send({ photos: Array(6).fill(photo) }).ok, false);
  assert.equal(send({ id: 'x' }).ok, false);
  assert.equal(send({ room: '../x' }).ok, false);
});

test('only photos uploaded for the chat are accepted, rebuilt from the known fields', () => {
  assert.equal(chatPhotoPathname('image/jpeg', '0123456789abcdef01234567'), photo.pathname);
  assert.equal(isChatPhotoPathname(photo.pathname), true);
  assert.equal(isChatPhotoPathname('progress/0123456789abcdef01234567.jpg'), false);
  assert.equal(send({ photos: [{ ...photo, url: 'https://x' }] }).ok, false);
  assert.equal(send({ photos: [{ ...photo, pathname: 'receipts/0123456789abcdef01234567.jpg' }] }).ok, false);
  assert.equal(send({ photos: [{ ...photo, width: 0 }] }).ok, false);
  assert.deepEqual(send({ photos: [{ ...photo, extra: 1 }] }).photos, [photo]);
});

test('sync, delete and mute', () => {
  assert.deepEqual(parseChatAction({ action: 'sync', room: 'all', rev: 12, read: 5 }), { ok: true, action: 'sync', room: 'all', rev: 12, read: 5 });
  assert.deepEqual(parseChatAction({ action: 'sync', room: 'all', rev: 0 }), { ok: true, action: 'sync', room: 'all', rev: 0, read: 0 });
  for (const bad of [-1, 1.5, '3', null]) assert.equal(parseChatAction({ action: 'sync', room: 'all', rev: bad }).ok, false, String(bad));
  assert.equal(parseChatAction({ action: 'sync', room: 'all', rev: 1, read: -2 }).ok, false);
  assert.deepEqual(parseChatAction({ action: 'delete', room: 's1', id }), { ok: true, action: 'delete', room: 's1', id });
  assert.deepEqual(parseChatAction({ action: 'mute', room: 's1', muted: true }), { ok: true, action: 'mute', room: 's1', muted: true });
  assert.equal(parseChatAction({ action: 'mute', room: 's1', muted: 'yes' }).ok, false);
  for (const bad of [null, [], 'x', { action: 'other' }]) assert.equal(parseChatAction(bad).ok, false);
});

const index = {
  rooms: {
    s1: { no: 7, title: '평촌 34평', hidden: false, lastAt: '2026-12-23T02:00:00.000Z', lastText: '확인 부탁드려요', lastByName: '박과장' },
    s2: { no: 3, title: '분당 25평', hidden: false, lastAt: '2026-12-23T05:00:00.000Z', lastText: '사진 2장', lastByName: '김실장' },
    s3: { no: 9, title: '지운 현장', hidden: true, lastAt: '2026-12-23T06:00:00.000Z', lastText: '글', lastByName: '김실장' },
    s4: { no: 4, title: '알림 끈 현장', hidden: false, lastAt: '2026-12-20T06:00:00.000Z', lastText: '글', lastByName: '김실장' },
  },
};

test('the list: 전체 방 first even when empty, then newest first, without rooms in the 휴지통', () => {
  const rooms = chatRooms(index, { reads: { s1: 5, s2: 3, s4: 1 }, muted: { s4: true } });
  assert.deepEqual(rooms.map((room) => room.id), [ALL_ROOM, 's2', 's1', 's4']);
  assert.equal(rooms[0].title, ALL_ROOM_TITLE);
  assert.deepEqual(rooms.map((room) => room.unread), [0, 0, 2, 3]);
  assert.equal(rooms[2].lastLine, '박과장: 확인 부탁드려요');
  assert.equal(rooms[3].muted, true);
  // A muted room keeps its own count but is left out of the total.
  assert.equal(chatTotal(rooms), 2);
  assert.deepEqual(chatRooms(null, null).map((room) => room.id), [ALL_ROOM]);
});

test('unread never goes below zero, and a room never read counts from the first message', () => {
  const rooms = chatRooms(index, { reads: { s1: 99 }, muted: {} });
  assert.equal(rooms.find((room) => room.id === 's1').unread, 0);
  assert.equal(rooms.find((room) => room.id === 's2').unread, 3);
});

test('a new person starts with everything already in the rooms as read', () => {
  assert.deepEqual(newPersonReads(index), { s1: 7, s2: 3, s3: 9, s4: 4 });
  assert.equal(chatTotal(chatRooms(index, { reads: newPersonReads(index), muted: {} })), 0);
});

const nowMs = Date.parse('2026-12-23T00:00:00.000Z');
const daysAgo = (days) => new Date(nowMs - days * 86400000).toISOString();
const people = [
  { _id: 'pA', name: '김실장', lastSeenAt: daysAgo(0), reads: { s1: 7 } },
  { _id: 'pB', name: '박과장', lastSeenAt: daysAgo(29), reads: { s1: 6 } },
  { _id: 'pC', name: '이대리', lastSeenAt: daysAgo(3), reads: {} },
  { _id: 'pD', name: '그만둔 직원', lastSeenAt: daysAgo(31), reads: {} },
];

test("'everyone' is whoever was seen in the last 30 days", () => {
  assert.deepEqual(activePeople(people, 's1', nowMs), [
    { id: 'pA', name: '김실장', read: 7 },
    { id: 'pB', name: '박과장', read: 6 },
    { id: 'pC', name: '이대리', read: 0 },
  ]);
});

test('who has read a message: the writer is on neither side', () => {
  const active = activePeople(people, 's1', nowMs);
  assert.deepEqual(readState({ no: 7, by: 'pB' }, active), { read: ['김실장'], unread: ['이대리'] });
  assert.deepEqual(readState({ no: 6, by: 'pC' }, active), { read: ['김실장', '박과장'], unread: [] });
});

test('a stored message becomes a view; a deleted one keeps nothing of its content', () => {
  const stored = { _id: id, no: 3, rev: 8, text: '글', photos: [photo], createdAt: '2026-12-23T00:00:00.000Z', createdBy: 'pA', createdByName: '김실장' };
  assert.deepEqual(toChatMessage(stored), { id, no: 3, text: '글', photos: [photo], createdAt: stored.createdAt, by: 'pA', byName: '김실장', deleted: false });
  const gone = toChatMessage({ ...stored, deletedAt: '2026-12-23T01:00:00.000Z' });
  assert.deepEqual([gone.deleted, gone.text, gone.photos], [true, '', []]);
  assert.equal(toChatMessage({ ...stored, no: 0 }), null);
  assert.equal(toChatMessage({ ...stored, _id: 'x' }), null);
});

test('merging answers: a deleted message is replaced in place, order follows the number', () => {
  const a = { id: 'cm-a', no: 1, text: 'a' };
  const b = { id: 'cm-b', no: 2, text: 'b' };
  const c = { id: 'cm-c', no: 3, text: 'c' };
  const merged = mergeMessages([a, b], [c, { ...a, text: '', deleted: true }]);
  assert.deepEqual(merged.map((item) => item.id), ['cm-a', 'cm-b', 'cm-c']);
  assert.equal(merged[0].deleted, true);
  assert.deepEqual(mergeMessages([c], [a]).map((item) => item.no), [1, 3]);
});

test('the last line of a room', () => {
  assert.equal(newestLine('확인\n부탁드려요', 0), '확인 부탁드려요');
  assert.equal(newestLine('', 2), '사진 2장');
  assert.equal(newestLine('주방 벽', 1), '주방 벽');
  assert.equal(newestLine('가'.repeat(200), 0).length, 100);
});

test('how often an open room is asked for', () => {
  assert.equal(pollDelay(0), 5000);
  assert.equal(pollDelay(59_000), 5000);
  assert.equal(pollDelay(61_000), 20000);
  assert.equal(pollDelay(359_000), 20000);
  assert.equal(pollDelay(361_000), null);
});

test('web addresses become links without the text around them', () => {
  assert.deepEqual(splitLinks('도면 https://a.kr/x?b=1 봐 주세요'), [
    { text: '도면 ' },
    { text: 'https://a.kr/x?b=1', href: 'https://a.kr/x?b=1' },
    { text: ' 봐 주세요' },
  ]);
  assert.deepEqual(splitLinks('(https://a.kr/x)입니다.'), [{ text: '(' }, { text: 'https://a.kr/x', href: 'https://a.kr/x' }, { text: ')입니다.' }]);
  assert.deepEqual(splitLinks('https://a.kr/x에서'), [{ text: 'https://a.kr/x', href: 'https://a.kr/x' }, { text: '에서' }]);
  assert.deepEqual(splitLinks('javascript:alert(1)'), [{ text: 'javascript:alert(1)' }]);
});

test('only the writer or an admin deletes', () => {
  assert.equal(canDeleteMessage({ by: 'pA' }, { person: 'pA', role: 'staff' }), true);
  assert.equal(canDeleteMessage({ by: 'pA' }, { person: 'pB', role: 'staff' }), false);
  assert.equal(canDeleteMessage({ by: 'pA' }, { person: 'pB', role: 'admin' }), true);
});

test('keep, pin and unpin', () => {
  const id = `cm-${'1'.repeat(24)}`;
  const assignee = `p${'a'.repeat(24)}`;
  const keep = (extra) => parseChatAction({ action: 'keep', room: 's1', id, kind: 'todo', text: ' 타일 주문 ', ...extra });
  assert.deepEqual(keep({ assignee }), { ok: true, action: 'keep', room: 's1', id, kind: 'todo', text: '타일 주문', assignee });
  assert.equal(keep({}).assignee, '');
  assert.deepEqual([keep({ text: ' ' }).ok, keep({ text: 'x'.repeat(1001) }).ok, keep({ kind: 'memo' }).ok, keep({ id: 'cm-1' }).ok, keep({ assignee: 'x' }).ok], [false, false, false, false, false]);
  assert.equal(keep({ room: 'all' }).ok, false, '전체 방 belongs to no site');
  assert.deepEqual(parseChatAction({ action: 'pin', room: 'all', id }), { ok: true, action: 'pin', room: 'all', id });
  assert.deepEqual(parseChatAction({ action: 'unpin', room: 's1', id }), { ok: true, action: 'unpin', room: 's1', id });
  assert.equal(parseChatAction({ action: 'pin', room: 's1' }).ok, false);
});
