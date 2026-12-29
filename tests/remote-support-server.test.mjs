import test from 'node:test';
import assert from 'node:assert/strict';
import { remoteSupportGet, remoteSupportPost } from '../app/api/manager/_remote-support-core.ts';

const MIN = 60_000;
const T0 = Date.parse('2026-12-29T02:00:00.000Z');
const staff = { sub: 'staff-1', name: '김하늘', loginId: 'haneul', role: 'staff' };
const other = { sub: 'staff-2', name: '박바다', loginId: 'bada', role: 'staff' };
const boss = { sub: 'admin', name: '총괄 관리자', loginId: 'admin', role: 'admin' };

// The same promises as the Firestore store: put replaces the document, touch fails on a missing one, remove is quiet.
function memoryStore(seed = []) {
  const docs = new Map(seed.map((doc) => [doc.id, doc]));
  return {
    docs,
    list: async () => [...docs.values()].map((doc) => ({ ...doc })),
    get: async (id) => (docs.has(id) ? { ...docs.get(id) } : null),
    put: async (doc) => void docs.set(doc.id, { ...doc }),
    touch: async (id, fields) => (docs.has(id) ? (docs.set(id, { ...docs.get(id), ...fields }), true) : false),
    remove: async (id) => void docs.delete(id),
    removeUntouched: async (id, touchedAt) => void (docs.get(id)?.touchedAt === touchedAt && docs.delete(id)),
  };
}
const ask = (store, who, pc, now = T0, from = 'estimate') => remoteSupportPost(store, who, { action: 'ask', pc, from }, now);
const list = async (store, now = T0) => (await remoteSupportGet(store, boss, null, now)).body.requests;
const own = async (store, who, pc, now = T0) => (await remoteSupportGet(store, who, pc, now)).body.request;

test('a request shows on the 총괄 관리자 list with the name of the signed-in account', async () => {
  const store = memoryStore();
  const asked = await remoteSupportPost(store, staff, { action: 'ask', pc: '123 456 789', from: 'estimate', name: '대표님', userId: 'admin' }, T0);
  assert.equal(asked.status, 200);
  assert.deepEqual(asked.body, { request: { state: 'waiting' } });
  const [row, ...rest] = await list(store, T0 + 3 * MIN);
  assert.equal(rest.length, 0);
  assert.deepEqual({ ...row, id: '' }, { id: '', name: '김하늘', pc: '123456789', from: 'estimate', state: 'waiting', minutes: 3 });
});

test('only a 총괄 관리자 may see the list or connect', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  const [row] = await list(store);
  assert.equal((await remoteSupportGet(store, other, null, T0)).status, 403);
  assert.equal((await remoteSupportPost(store, other, { action: 'call', id: row.id }, T0)).status, 403);
  assert.equal((await own(store, staff, '123456789')).state, 'waiting');
});

test('a wrong PC number never becomes a request', async () => {
  const store = memoryStore();
  for (const pc of ['', 'k7m2xq', '12345', '123456789?password=1', undefined, 5]) {
    const result = await ask(store, staff, pc);
    assert.equal(result.status, 400);
    assert.ok(result.body.error);
  }
  assert.equal(store.docs.size, 0);
});

test('a stored number that is not a number is never handed to the list', async () => {
  const good = { id: 'a-1', userId: 'a', name: '가', pc: '123456789', from: 'office', state: 'waiting', requestedAt: new Date(T0).toISOString(), touchedAt: new Date(T0).toISOString() };
  const store = memoryStore([good, { ...good, id: 'a-2', pc: '1?password=x' }, { ...good, id: 'a-3', touchedAt: undefined }]);
  assert.deepEqual((await list(store)).map((row) => row.id), ['a-1']);
});

test('pressing 요청 twice keeps one request, two people make two, and one person on two PCs makes two', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  await ask(store, staff, '123 456 789', T0 + MIN);
  assert.equal((await list(store, T0 + MIN)).length, 1);
  await ask(store, other, '222333444', T0 + 2 * MIN);
  await ask(store, staff, '555666777', T0 + 3 * MIN);
  // The newest first.
  assert.deepEqual((await list(store, T0 + 3 * MIN)).map((row) => [row.name, row.pc]), [['김하늘', '555666777'], ['박바다', '222333444'], ['김하늘', '123456789']]);
});

test('연결하기 shows on the staff side, and may be pressed again', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  const [row] = await list(store);
  assert.equal((await remoteSupportPost(store, boss, { action: 'call', id: row.id }, T0 + MIN)).status, 200);
  assert.deepEqual(await own(store, staff, '123456789', T0 + MIN), { state: 'calling' });
  assert.equal((await remoteSupportPost(store, boss, { action: 'call', id: row.id }, T0 + 2 * MIN)).status, 200);
  assert.equal((await list(store, T0 + 2 * MIN))[0].state, 'calling');
  // Asking again starts over.
  await ask(store, staff, '123456789', T0 + 3 * MIN);
  assert.deepEqual(await own(store, staff, '123456789', T0 + 3 * MIN), { state: 'waiting' });
});

test('a cancelled request leaves the list, and connecting to it says so', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  const [row] = await list(store);
  assert.equal((await remoteSupportPost(store, staff, { action: 'cancel', pc: '123456789' }, T0)).status, 200);
  assert.equal((await list(store)).length, 0);
  assert.equal(await own(store, staff, '123456789'), null);
  const late = await remoteSupportPost(store, boss, { action: 'call', id: row.id }, T0);
  assert.equal(late.status, 404);
  assert.match(late.body.error, /취소했거나/);
  // Cancelling twice is quiet.
  assert.equal((await remoteSupportPost(store, staff, { action: 'cancel', pc: '123456789' }, T0)).status, 200);
});

test('nobody can cancel or read another account’s request', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  await remoteSupportPost(store, other, { action: 'cancel', pc: '123456789' }, T0);
  assert.equal(await own(store, other, '123456789'), null);
  assert.equal((await list(store)).length, 1);
});

test('a request that was cancelled between reading and connecting is not brought back', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  const [row] = await list(store);
  const racing = { ...store, get: async (id) => { const doc = await store.get(id); await store.remove(id); return doc; } };
  assert.equal((await remoteSupportPost(racing, boss, { action: 'call', id: row.id }, T0)).status, 404);
  assert.equal(store.docs.size, 0);
});

test('after ten minutes a request is gone on both sides', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  const [row] = await list(store);
  assert.equal((await list(store, T0 + 10 * MIN)).length, 0);
  assert.equal(await own(store, staff, '123456789', T0 + 10 * MIN), null);
  assert.equal((await remoteSupportPost(store, boss, { action: 'call', id: row.id }, T0 + 10 * MIN)).status, 404);
});

test('connecting gives the request ten more minutes', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  const [row] = await list(store);
  await remoteSupportPost(store, boss, { action: 'call', id: row.id }, T0 + 9 * MIN);
  assert.equal((await own(store, staff, '123456789', T0 + 18 * MIN)).state, 'calling');
  assert.equal(await own(store, staff, '123456789', T0 + 19 * MIN), null);
});

test('old requests are cleared away by the list, and a failing clean-up does not hide the live ones', async () => {
  const store = memoryStore();
  await ask(store, other, '222333444');
  await ask(store, staff, '123456789', T0 + 90 * MIN);
  const failing = { ...store, removeUntouched: async () => { throw new Error('down'); } };
  assert.equal((await list(failing, T0 + 90 * MIN)).length, 1);
  assert.equal((await list(store, T0 + 90 * MIN)).length, 1);
  assert.equal(store.docs.size, 1);
});

test('a request sent again while the list was clearing the old one away is kept', async () => {
  const store = memoryStore();
  await ask(store, staff, '123456789');
  // The list has read yesterday's document; the staff member presses 요청 just before the clean-up.
  const racing = { ...store, list: async () => { const docs = await store.list(); await ask(store, staff, '123456789', T0 + 90 * MIN); return docs; } };
  await list(racing, T0 + 90 * MIN);
  assert.equal((await own(store, staff, '123456789', T0 + 90 * MIN)).state, 'waiting');
});

test('a request with no or an odd action, id or body is refused, not crashed on', async () => {
  const store = memoryStore();
  for (const body of [null, undefined, 'ask', [], {}, { action: 'delete' }]) assert.equal((await remoteSupportPost(store, staff, body, T0)).status, 400);
  for (const id of [undefined, 5, '', 'a/b', '../managerAccounts', 'x'.repeat(400)]) assert.equal((await remoteSupportPost(store, boss, { action: 'call', id }, T0)).status, 400);
  assert.equal((await remoteSupportGet(store, staff, 'abc', T0)).status, 400);
});

test('an account id with odd characters still makes a safe document id', async () => {
  const store = memoryStore();
  await ask(store, { ...staff, sub: 'a/b c' }, '123456789');
  const [row] = await list(store);
  assert.doesNotMatch(row.id, /[/\s]/);
  assert.equal((await remoteSupportPost(store, boss, { action: 'call', id: row.id }, T0)).status, 200);
});
