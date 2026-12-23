import test from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { PROGRESS_LINK_OFF_MESSAGE, PROGRESS_UNAVAILABLE_MESSAGE } from '../app/lib/progress-public.ts';
import { PROGRESS_COOKIE_MAX_AGE_SECONDS, progressCookieName, signProgressCookie } from '../app/api/progress/_access.ts';
import { VERIFY_BAD_REQUEST_MESSAGE } from '../app/api/progress/_verify.ts';
import { MAX_SEEN_IDS, VISIT_WRITE_GAP_MS, lastCustomerVisit, recordProgressSeen } from '../app/api/progress/_seen.ts';
import { customerSeenBadge } from '../app/manager-weve-7519/progress-manager.ts';

const CODE = 'abcDEF123_-abcDEF123_-';
const PHONE = '010-1234-5678';
const PHONE_DIGITS = '01012345678';
const key = Buffer.from('seen-test-key');
const now = Date.UTC(2026, 11, 23, 5, 10, 0);
const AT = new Date(now).toISOString();
const goodCookie = signProgressCookie(CODE, PHONE_DIGITS, key, now);

function fakeStore({ site = {}, updates = [], phone = PHONE, failRead = false, failMark = [], failVisit = false } = {}) {
  const doc = { _id: 'site-1', title: '테스트 현장', progressCode: CODE, progressEnabled: true, ...site };
  const rows = structuredClone(updates);
  const calls = { list: 0, marked: [], visits: [] };
  return {
    calls,
    rows,
    async findSiteByCode(code) {
      if (failRead) throw new Error('store is down');
      return doc.progressCode === code ? structuredClone(doc) : null;
    },
    async resolvePhone() {
      return phone;
    },
    async listUpdates(siteId) {
      calls.list += 1;
      return siteId === doc._id ? structuredClone(rows) : [];
    },
    async markSeen(updateId, at) {
      if (failMark.includes(updateId)) throw new Error('write failed');
      calls.marked.push(updateId);
      rows.find((row) => row._id === updateId).customerSeenAt = at;
    },
    async writeLastVisit(siteId, at) {
      if (failVisit) throw new Error('write failed');
      calls.visits.push([siteId, at]);
    },
  };
}

const deps = (store, overrides = {}) => ({
  store,
  storeReady: true,
  key,
  readCookie: (name) => (name === progressCookieName(CODE) ? goodCookie : undefined),
  nowMs: now,
  ...overrides,
});

const unseen = (id) => ({ _id: id, customerSeenAt: '' });
const seenBody = (...updateIds) => ({ code: CODE, updateIds });

test('the records on the customer screen are marked with the server time, and the visit is kept', async () => {
  const store = fakeStore({ updates: [unseen('u1'), unseen('u2')] });
  const result = await recordProgressSeen(seenBody('u1', 'u2'), deps(store));
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true });
  assert.deepEqual(store.rows, [{ _id: 'u1', customerSeenAt: AT }, { _id: 'u2', customerSeenAt: AT }]);
  assert.deepEqual(store.calls.visits, [['site-1', AT]]);
});

test('a record posted after the page was opened stays unread until the customer really sees it', async () => {
  const store = fakeStore({ updates: [unseen('u1'), unseen('newer')] });
  await recordProgressSeen(seenBody('u1'), deps(store));
  assert.deepEqual(store.calls.marked, ['u1']);
});

test('the first time a record was seen is kept', async () => {
  const first = '2026-12-20T01:00:00.000Z';
  const store = fakeStore({ updates: [{ _id: 'u1', customerSeenAt: first }] });
  assert.equal((await recordProgressSeen(seenBody('u1'), deps(store))).status, 200);
  assert.deepEqual(store.calls.marked, []);
  assert.equal(store.rows[0].customerSeenAt, first);
});

test('a record from before 읽음 was tracked is never marked', async () => {
  const store = fakeStore({ updates: [{ _id: 'old' }] });
  await recordProgressSeen(seenBody('old'), deps(store));
  assert.deepEqual(store.calls.marked, []);
});

test('an id that is not a record of this site is ignored', async () => {
  const store = fakeStore({ updates: [unseen('u1')] });
  assert.equal((await recordProgressSeen(seenBody('someone-elses'), deps(store))).status, 200);
  assert.deepEqual(store.calls.marked, []);
});

test('opening the page without the photo section keeps only the visit', async () => {
  const store = fakeStore({ updates: [unseen('u1')] });
  assert.equal((await recordProgressSeen(seenBody(), deps(store))).status, 200);
  assert.equal(store.calls.list, 0);
  assert.deepEqual(store.calls.visits, [['site-1', AT]]);
});

test('visits close together are written once', async () => {
  const visit = async (msAgo) => {
    const store = fakeStore({ site: { progressLastVisitAt: new Date(now - msAgo).toISOString() } });
    await recordProgressSeen(seenBody(), deps(store));
    return store.calls.visits.length;
  };
  assert.equal(await visit(VISIT_WRITE_GAP_MS - 1000), 0);
  assert.equal(await visit(VISIT_WRITE_GAP_MS), 1);
  // A stored time that cannot be read, or one in the future, never blocks a new one.
  const broken = fakeStore({ site: { progressLastVisitAt: 'x' } });
  await recordProgressSeen(seenBody(), deps(broken));
  assert.equal(broken.calls.visits.length, 1);
  assert.equal(await visit(-60 * 60 * 1000), 1);
});

test('a malformed request is refused before anything is read', async () => {
  const bodies = [null, 'x', { code: 1, updateIds: [] }, { code: CODE }, { code: CODE, updateIds: 'u1' }, { code: CODE, updateIds: [1] }, { code: CODE, updateIds: [''] }, { code: CODE, updateIds: Array.from({ length: MAX_SEEN_IDS + 1 }, (_, index) => `u${index}`) }];
  for (const body of bodies) {
    const store = fakeStore({ failRead: true });
    const result = await recordProgressSeen(body, deps(store));
    assert.equal(result.status, 400, JSON.stringify(body)?.slice(0, 80));
    assert.deepEqual(result.body, { error: VERIFY_BAD_REQUEST_MESSAGE });
  }
});

test('an unknown, switched-off or trashed link and a missing store answer like a link that is off, without a write', async () => {
  const cases = [
    [fakeStore(), { code: 'zzzDEF123_-abcDEF123_-', updateIds: [] }, {}],
    [fakeStore({ site: { progressEnabled: false } }), seenBody('u1'), {}],
    [fakeStore({ site: { deletedAt: AT } }), seenBody('u1'), {}],
    [fakeStore(), seenBody('u1'), { storeReady: false }],
  ];
  for (const [store, body, overrides] of cases) {
    const result = await recordProgressSeen(body, deps(store, overrides));
    assert.equal(result.status, 404);
    assert.deepEqual(result.body, { error: PROGRESS_LINK_OFF_MESSAGE });
    assert.deepEqual(store.calls, { list: 0, marked: [], visits: [] });
  }
});

test('only a customer who passed the phone check counts', async () => {
  const expired = signProgressCookie(CODE, PHONE_DIGITS, key, now - (PROGRESS_COOKIE_MAX_AGE_SECONDS + 60) * 1000);
  const otherPhone = signProgressCookie(CODE, '01099998888', key, now);
  for (const cookie of [undefined, 'garbage', expired, otherPhone]) {
    const store = fakeStore({ updates: [unseen('u1')] });
    assert.equal((await recordProgressSeen(seenBody('u1'), deps(store, { readCookie: () => cookie }))).status, 401);
    assert.deepEqual(store.calls, { list: 0, marked: [], visits: [] });
  }
});

test('one failed write does not stop the others, and the answer says it was not all kept', async () => {
  const store = fakeStore({ updates: [unseen('u1'), unseen('u2')], failMark: ['u1'], failVisit: true });
  const original = console.error;
  console.error = () => {};
  try {
    const result = await recordProgressSeen(seenBody('u1', 'u2'), deps(store));
    assert.equal(result.status, 500);
    assert.deepEqual(result.body, { error: PROGRESS_UNAVAILABLE_MESSAGE });
  } finally {
    console.error = original;
  }
  assert.deepEqual(store.calls.marked, ['u2']);
});

test('every answer is private and the logs never carry the code', async () => {
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.map((arg) => (typeof arg === 'string' ? arg : inspect(arg, { depth: 5 }))).join(' '));
  try {
    for (const [store, overrides] of [[fakeStore(), {}], [fakeStore({ failRead: true }), {}], [fakeStore({ failVisit: true }), {}], [fakeStore(), { key: null }]]) {
      const result = await recordProgressSeen(seenBody('u1'), deps(store, overrides));
      assert.equal(result.headers['Cache-Control'], 'private, no-store');
    }
  } finally {
    console.error = original;
  }
  assert.ok(logged.length >= 3);
  for (const line of logged) assert.ok(!line.includes(CODE), line);
});

test('the last visit is the later of the page visit and the phone check', () => {
  const early = '2026-12-01T00:00:00.000Z';
  const late = '2026-12-20T00:00:00.000Z';
  assert.equal(lastCustomerVisit({ progressLastVisitAt: late, progressAccess: { failedCount: 0, lockedUntil: '', lastOkAt: early } }), late);
  assert.equal(lastCustomerVisit({ progressLastVisitAt: early, progressAccess: { failedCount: 0, lockedUntil: '', lastOkAt: late } }), late);
  assert.equal(lastCustomerVisit({ progressAccess: { failedCount: 0, lockedUntil: '', lastOkAt: early } }), early);
  assert.equal(lastCustomerVisit({ progressLastVisitAt: 'x' }), '');
  assert.equal(lastCustomerVisit({}), '');
});

test('the manager badge: read with its Korean time, not read yet, or nothing for a record that was never tracked', () => {
  assert.deepEqual(customerSeenBadge({ customerSeenAt: AT }), { seen: true, text: '고객 읽음 12.23 14:10', title: '고객이 처음 본 때: 2026.12.23 14:10' });
  assert.deepEqual(customerSeenBadge({ customerSeenAt: '' }), { seen: false, text: '아직 안 읽음', title: '고객이 현황 사진 화면을 아직 열지 않았습니다.' });
  assert.equal(customerSeenBadge({}), null);
});
