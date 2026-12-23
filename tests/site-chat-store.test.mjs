import test from 'node:test';
import assert from 'node:assert/strict';
import { FirestoreConflictError, buildCommitWrite, buildOrderedQuery, retryOnContention } from '../app/api/manager/_firestore-rest.ts';
import { answerWithin, createChatStore, personId } from '../app/api/manager/_site-chat-core.ts';

// A small Firestore: documents by path, versions checked at the commit of a transaction, server-side transforms.
function memoryDb() {
  const docs = new Map();
  const log = { gets: 0, queries: 0, lists: 0, commits: 0, aborts: 0 };
  const key = (path) => path.join('/');
  const copy = (value) => (value === undefined ? undefined : structuredClone(value));
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  const read = (path) => (docs.has(key(path)) ? { ...copy(docs.get(key(path)).data), _id: path.at(-1) } : null);
  const at = (data, field) => field.reduce((value, part) => value?.[part], data);
  const put = (data, field, value) => {
    let target = data;
    for (const part of field.slice(0, -1)) target = target[part] ??= {};
    if (value === undefined) delete target[field.at(-1)];
    else target[field.at(-1)] = copy(value);
  };
  const apply = (writes) => {
    // Refused here too when the real one would refuse it.
    for (const write of writes) buildCommitWrite(write, key, (value) => value);
    for (const write of writes) {
      const exists = docs.has(key(write.path));
      if (write.exists !== undefined && write.exists !== exists) throw new FirestoreConflictError(exists ? 'ALREADY_EXISTS' : 'NOT_FOUND', key(write.path));
    }
    for (const write of writes) {
      const id = key(write.path);
      if (write.delete) {
        docs.delete(id);
        continue;
      }
      const data = copy(docs.get(id)?.data) ?? {};
      for (const [field, value] of write.set ?? []) put(data, field, value);
      for (const [field, value] of write.increment ?? []) put(data, field, (at(data, field) ?? 0) + value);
      for (const [field, value] of write.maximum ?? []) put(data, field, Math.max(at(data, field) ?? 0, value));
      docs.set(id, { data, version: (docs.get(id)?.version ?? 0) + 1 });
    }
  };
  const children = (path) => [...docs.keys()].filter((id) => id.startsWith(`${key(path)}/`) && id.split('/').length === path.length + 1).map((id) => read(id.split('/')));
  const db = {
    async get(paths) {
      await tick();
      log.gets += paths.length;
      return paths.map(read);
    },
    async list(path) {
      await tick();
      log.lists += 1;
      return children(path);
    },
    async query(path, { orderBy, above, below, desc, limit }) {
      await tick();
      log.queries += 1;
      return children(path)
        .filter((row) => (above === undefined || row[orderBy] > above) && (below === undefined || row[orderBy] < below))
        .sort((a, b) => (desc ? b[orderBy] - a[orderBy] : a[orderBy] - b[orderBy]))
        .slice(0, limit);
    },
    async commit(writes) {
      await tick();
      log.commits += 1;
      apply(writes);
    },
    transaction: (work) =>
      retryOnContention(
        async () => {
          const seen = new Map();
          const { writes, result } = await work(async (paths) => {
            await tick();
            for (const path of paths) seen.set(key(path), docs.get(key(path))?.version ?? 0);
            return paths.map(read);
          });
          await tick();
          for (const [id, version] of seen) {
            if ((docs.get(id)?.version ?? 0) !== version) {
              log.aborts += 1;
              throw new FirestoreConflictError('ABORTED', id);
            }
          }
          apply(writes);
          return result;
        },
        { wait: async () => tick() },
      ),
  };
  return { db, docs, log, read };
}

const kim = { person: 'pKim', name: '김실장', role: 'staff' };
const park = { person: 'pPark', name: '박과장', role: 'staff' };
const boss = { person: 'pBoss', name: '대표', role: 'admin' };
const site = { title: '평촌 34평', trashed: false };
const cm = (n) => `cm-${String(n).padStart(24, '0')}`;
const photo = { id: '0123456789abcdef', pathname: 'chat/0123456789abcdef01234567.jpg', width: 1600, height: 1200 };

function setup() {
  const memory = memoryDb();
  let nowMs = Date.parse('2026-12-23T00:00:00.000Z');
  const store = createChatStore(memory.db, { nowMs: () => nowMs });
  const send = (viewer, n, text = `글 ${n}`, room = 's1', photos = []) => store.send(viewer, room, { id: cm(n), text, photos }, site.title);
  return { ...memory, store, send, pass: (ms) => (nowMs += ms) };
}
const roomOf = (summary, id) => summary.rooms.find((room) => room.id === id);

test('a sent message is numbered, listed, and never unread for its writer', async () => {
  const { store, send } = setup();
  await store.summary(park);
  const first = await send(kim, 1);
  const second = await send(kim, 2, '둘째');
  assert.deepEqual([first.message.no, second.message.no, first.already], [1, 2, false]);
  const mine = roomOf(await store.summary(kim), 's1');
  assert.deepEqual([mine.unread, mine.lastLine, mine.title], [0, '김실장: 둘째', '평촌 34평']);
  assert.equal(roomOf(await store.summary(park), 's1').unread, 2);
  assert.equal((await store.totals(park)).total, 2);
});

test('the same message sent again after a lost answer is saved once', async () => {
  const { store, send } = setup();
  await send(kim, 1);
  const again = await send(kim, 1);
  assert.deepEqual([again.already, again.message.no], [true, 1]);
  assert.equal((await store.openRoom(kim, 's1', site)).messages.length, 1);
  await assert.rejects(send(park, 1), (error) => error.status === 409);
});

test('a message saved although the store never answered counts as sent now, so its alert still goes out', async () => {
  const memory = memoryDb();
  let broken = 'after';
  const transaction = async (work) => {
    if (broken === 'before') throw new Error('socket hang up');
    const result = await memory.db.transaction(work);
    if (broken === 'after') throw new Error('socket hang up');
    return result;
  };
  const store = createChatStore({ ...memory.db, transaction });
  const sent = await store.send(kim, 's1', { id: cm(1), text: '글', photos: [] }, site.title);
  assert.deepEqual([sent.already, sent.message.no, sent.message.text], [false, 1, '글']);
  await assert.rejects(store.send(kim, 's1', { id: cm(1), text: '글', photos: [] }, site.title), /socket/, 'sent before: not a new message');
  broken = 'before';
  await assert.rejects(store.send(kim, 's1', { id: cm(2), text: '글', photos: [] }, site.title), /socket/);
});

test('the same message sent twice at once is saved once', async () => {
  const { store, send } = setup();
  const both = await Promise.all([send(kim, 1), send(kim, 1)]);
  assert.deepEqual(both.map((sent) => sent.already).sort(), [false, true]);
  assert.equal((await store.openRoom(kim, 's1', site)).messages.length, 1);
});

test('people sending at the same moment all keep their message, with different numbers', async () => {
  const { store, send, log } = setup();
  await Promise.all([kim, park, boss].map((viewer) => store.summary(viewer)));
  await Promise.all([send(kim, 1), send(park, 2), send(boss, 3)]);
  assert.ok(log.aborts > 0, 'the test really made them collide');
  const room = await store.openRoom(kim, 's1', site);
  assert.deepEqual(room.messages.map((message) => message.no), [1, 2, 3]);
  const last = room.messages.at(-1);
  assert.equal(roomOf(await store.summary(kim), 's1').lastLine, `${last.byName}: ${last.text}`);
});

test('reading: the count falls for the reader only, never goes back, never past the last message', async () => {
  const { store, send, read } = setup();
  await store.summary(park);
  await store.summary(boss);
  for (const n of [1, 2, 3]) await send(kim, n);
  const room = await store.openRoom(park, 's1', site);
  await store.sync(park, 's1', room.rev, 3);
  assert.equal((await store.totals(park)).total, 0);
  assert.equal((await store.totals(boss)).total, 3);
  await store.sync(park, 's1', room.rev, 1);
  assert.equal(read(['siteChatPeople', 'pPark']).reads.s1, 3);
  await store.sync(boss, 's1', room.rev, 99);
  assert.equal(read(['siteChatPeople', 'pBoss']).reads.s1, 3);
});

test('a message that lands while someone reads stays unread for them', async () => {
  const { store, send } = setup();
  await store.summary(park);
  await send(kim, 1);
  const room = await store.openRoom(park, 's1', site);
  await send(kim, 2);
  await store.sync(park, 's1', room.rev, room.messages.at(-1).no);
  assert.equal((await store.totals(park)).total, 1);
});

test('a new person starts with nothing unread and turns no old message back to unread', async () => {
  const { store, send } = setup();
  await send(kim, 1);
  await send(kim, 2);
  assert.equal((await store.totals(park)).total, 0);
  const people = (await store.openRoom(kim, 's1', site)).people;
  assert.equal(people.find((person) => person.id === 'pPark').read, 2);
  await send(kim, 3);
  assert.equal((await store.totals(park)).total, 1);
});

test('a first message from someone never seen before does not leave other rooms unread for them', async () => {
  const { store, send } = setup();
  await send(kim, 1, '다른 방', 's2');
  await send(park, 2);
  assert.equal((await store.totals(park)).total, 0);
});

test('an open room with nothing new costs one read', async () => {
  const { store, send, log } = setup();
  await send(kim, 1);
  const room = await store.openRoom(kim, 's1', site);
  const before = { ...log };
  const answer = await store.sync(kim, 's1', room.rev, 0);
  assert.deepEqual([answer.changed, log.gets - before.gets, log.queries - before.queries, log.lists - before.lists, log.commits - before.commits], [false, 1, 0, 0, 0]);
});

test('new and deleted messages and reads reach an open room', async () => {
  const { store, send } = setup();
  await store.summary(park);
  await send(kim, 1);
  const open = await store.openRoom(park, 's1', site);
  await send(kim, 2);
  await store.remove(kim, 's1', cm(1));
  const answer = await store.sync(park, 's1', open.rev, 0);
  assert.equal(answer.changed, true);
  assert.deepEqual(answer.messages.map((message) => [message.no, message.deleted]).sort(), [[1, true], [2, false]]);
  await store.sync(park, 's1', answer.rev, 2);
  const seen = await store.sync(kim, 's1', answer.rev, 0);
  assert.equal(seen.people.find((person) => person.id === 'pPark').read, 2);
});

test('deleting: writer or admin only, content erased, photos handed back for deletion', async () => {
  const { store, send, read } = setup();
  await send(kim, 1, '비밀', 's1', [photo]);
  await assert.rejects(store.remove(park, 's1', cm(1)), (error) => error.status === 403);
  assert.deepEqual(await store.remove(boss, 's1', cm(1)), { photos: [photo.pathname] });
  const stored = read(['siteChatRooms', 's1', 'messages', cm(1)]);
  assert.deepEqual([stored.text, stored.photos, Boolean(stored.deletedAt)], ['', [], true]);
  assert.equal(roomOf(await store.summary(kim), 's1').lastLine, '지운 메시지입니다');
  assert.deepEqual(await store.remove(boss, 's1', cm(1)), { photos: [] });
  await assert.rejects(store.remove(kim, 's1', cm(9)), (error) => error.status === 404);
});

test('deleting the last message while a newer one lands keeps the newer line', async () => {
  const { store, send } = setup();
  await send(kim, 1, '지울 글');
  await Promise.all([store.remove(kim, 's1', cm(1)), send(park, 2, '새 글')]);
  assert.equal(roomOf(await store.summary(kim), 's1').lastLine, '박과장: 새 글');
});

test('muting is per person and per room', async () => {
  const { store, send } = setup();
  await store.summary(park);
  await store.mute(park, 's1', true);
  await send(kim, 1);
  assert.deepEqual([(await store.totals(park)).total, roomOf(await store.summary(park), 's1').muted], [0, true]);
  await store.mute(park, 's1', false);
  assert.equal((await store.totals(park)).total, 1);
});

test('a renamed or trashed site: the list follows, an open room notices, nothing can be sent', async () => {
  const { store, send } = setup();
  await store.setSiteState('s1', { title: '없는 방', hidden: true });
  await send(kim, 1);
  const room = await store.openRoom(kim, 's1', site);
  const { version } = await store.totals(kim);
  await store.setSiteState('s1', { title: '평촌 34평 (주방)' });
  assert.equal(roomOf(await store.summary(kim), 's1').title, '평촌 34평 (주방)');
  assert.notEqual((await store.totals(kim)).version, version);
  await store.setSiteState('s1', { hidden: true });
  assert.equal(roomOf(await store.summary(kim), 's1'), undefined);
  assert.equal((await store.sync(kim, 's1', room.rev, 0)).gone, true);
  await assert.rejects(send(kim, 2), (error) => error.status === 409);
  await store.setSiteState('s1', { hidden: false });
  assert.equal((await send(kim, 2)).message.no, 2);
});

test('opening a room puts right a name or 휴지통 mark whose copy had failed', async () => {
  const { store, send } = setup();
  await send(kim, 1);
  await store.setSiteState('s1', { hidden: true });
  await store.openRoom(kim, 's1', { title: '새 이름', trashed: false });
  assert.equal(roomOf(await store.summary(kim), 's1').title, '새 이름');
  assert.equal((await send(kim, 2)).message.no, 2);
});

test('a permanently deleted site takes its room, messages and photos with it', async () => {
  const { store, send, docs } = setup();
  await send(kim, 1, '글', 's1', [photo]);
  for (let n = 2; n <= 230; n += 1) await send(kim, n);
  await send(kim, 500, '남는 글', 's2');
  const gone = [];
  await store.deleteRoom('s1', (pathnames) => gone.push(...pathnames));
  assert.deepEqual(gone, [photo.pathname]);
  assert.deepEqual([...docs.keys()].filter((id) => id.includes('/s1')), []);
  assert.deepEqual((await store.summary(kim)).rooms.map((room) => room.id), ['all', 's2']);
  await store.deleteRoom('never-used', () => assert.fail('no photos'));
});

test('a permanent delete that stops part way has already handed over the photos of what it erased', async () => {
  const memory = memoryDb();
  let commits = Infinity;
  const store = createChatStore({
    ...memory.db,
    commit: async (writes) => {
      if ((commits -= 1) < 0) throw new Error('socket hang up');
      return memory.db.commit(writes);
    },
  });
  await store.send(kim, 's1', { id: cm(1), text: '', photos: [photo] }, site.title);
  commits = 1;
  const gone = [];
  await assert.rejects(store.deleteRoom('s1', (pathnames) => gone.push(...pathnames)), /socket/);
  assert.deepEqual([gone, memory.docs.has(`siteChatRooms/s1/messages/${cm(1)}`), memory.docs.has('siteChatRooms/s1')], [[photo.pathname], false, true]);
  commits = Infinity;
  await store.deleteRoom('s1', (pathnames) => gone.push(...pathnames));
  assert.deepEqual([gone, memory.docs.has('siteChatRooms/s1')], [[photo.pathname], false]);
});

test('a slow answer is given up, so what waits for it can go on', async () => {
  assert.equal(await answerWithin(20, new Promise(() => {})), null);
  assert.equal(await answerWithin(1000, Promise.resolve(7)), 7);
  await assert.rejects(answerWithin(1000, Promise.reject(new Error('x'))), /x/);
});

test('older messages come 50 at a time', async () => {
  const { store, send } = setup();
  for (let n = 1; n <= 120; n += 1) await send(kim, n);
  const room = await store.openRoom(kim, 's1', site);
  assert.deepEqual([room.messages[0].no, room.messages.at(-1).no, room.more], [71, 120, true]);
  const older = await store.olderMessages('s1', 71);
  assert.deepEqual([older.messages[0].no, older.messages.at(-1).no, older.more], [21, 70, true]);
  assert.deepEqual([(await store.olderMessages('s1', 21)).messages.length, (await store.olderMessages('s1', 21)).more], [20, false]);
});

test('too much missed at once asks the browser to open the room again', async () => {
  const { store, send } = setup();
  await send(kim, 1);
  const room = await store.openRoom(kim, 's1', site);
  for (let n = 2; n <= 110; n += 1) await send(kim, n);
  assert.equal((await store.sync(kim, 's1', room.rev, 0)).reset, true);
});

test('a person is seen at most once a day in writing, and a changed name is kept', async () => {
  const { store, log, pass, read } = setup();
  await store.totals(kim);
  const commits = log.commits;
  await store.totals(kim);
  assert.equal(log.commits, commits);
  pass(25 * 3600000);
  await store.totals(kim);
  assert.equal(log.commits, commits + 1);
  await store.totals({ ...kim, name: '김부장' });
  assert.equal(read(['siteChatPeople', 'pKim']).name, '김부장');
});

test('a person id is a plain field name and differs by login kind', () => {
  assert.match(personId('firestore', 'acct-1'), /^p[0-9a-f]{24}$/);
  assert.notEqual(personId('firestore', 'x'), personId('firebase', 'x'));
});

test('REST shapes: quoted field paths, nested maps, transforms, preconditions', () => {
  const built = buildCommitWrite(
    {
      path: ['siteChatIndex', 'rooms'],
      set: [[['rooms', 'site-1', 'title'], '평촌'], [['rooms', 'site-1', 'old'], undefined], [['plain'], 1]],
      increment: [[['version'], 1]],
      maximum: [[['reads', 'site-1'], 5]],
      exists: true,
    },
    (path) => `docs/${path.join('/')}`,
    (value) => ({ v: value }),
  );
  assert.deepEqual(built, {
    update: { name: 'docs/siteChatIndex/rooms', fields: { rooms: { mapValue: { fields: { 'site-1': { mapValue: { fields: { title: { v: '평촌' } } } } } } }, plain: { v: 1 } } },
    updateMask: { fieldPaths: ['rooms.`site-1`.title', 'rooms.`site-1`.old', 'plain'] },
    updateTransforms: [
      { fieldPath: 'version', increment: { integerValue: '1' } },
      { fieldPath: 'reads.`site-1`', maximum: { integerValue: '5' } },
    ],
    currentDocument: { exists: true },
  });
  assert.deepEqual(buildCommitWrite({ path: ['a', 'b'], delete: true }, (path) => path.join('/'), String), { delete: 'a/b' });
  assert.throws(() => buildCommitWrite({ path: ['a', 'b'], increment: [[['n'], 1]] }, String, String));
  assert.deepEqual(buildOrderedQuery('messages', { orderBy: 'no', below: 71, desc: true, limit: 50 }), {
    structuredQuery: {
      from: [{ collectionId: 'messages' }],
      where: { fieldFilter: { field: { fieldPath: 'no' }, op: 'LESS_THAN', value: { integerValue: '71' } } },
      orderBy: [{ field: { fieldPath: 'no' }, direction: 'DESCENDING' }],
      limit: 50,
    },
  });
});

test('only contention is tried again, at most 5 times', async () => {
  let tries = 0;
  const failing = (status) => async () => {
    tries += 1;
    throw new FirestoreConflictError(status, 'x');
  };
  await assert.rejects(retryOnContention(failing('ABORTED'), { wait: async () => undefined }));
  assert.equal(tries, 5);
  tries = 0;
  await assert.rejects(retryOnContention(failing('ALREADY_EXISTS'), { wait: async () => undefined }));
  assert.equal(tries, 1);
});

test('a read mark that loses to another write is tried again, not dropped', async () => {
  const { db, store, send, read } = setup();
  await store.summary(park);
  await send(kim, 1);
  const { commit } = db;
  let lost = 0;
  db.commit = async (writes) => {
    if (lost < 1) {
      lost += 1;
      throw new FirestoreConflictError('ABORTED', 'x');
    }
    return commit(writes);
  };
  await store.sync(park, 's1', 1, 1);
  assert.equal(read(['siteChatPeople', 'pPark']).reads.s1, 1);
});

const personOf = (n) => `p${String(n).repeat(24)}`;
const author = (viewer) => ({ loginId: viewer.person, name: viewer.name, role: viewer.role });
const sn = (n) => `sn-${String(n).padStart(24, '0')}`;
const keep = (store, viewer, n, input = {}, room = 's1') =>
  store.keep(viewer, room, { id: cm(n), noteId: sn(n), kind: 'todo', text: '타일 주문', assignee: '', author: author(viewer), ...input });

test('a message sent to 할 일 becomes an open one of that site, and everyone sees the mark', async () => {
  const { store, send, read } = setup();
  await store.summary(park);
  await send(kim, 1, '타일 두 박스 모자라요');
  const before = await store.openRoom(park, 's1', site);
  const kept = await keep(store, park, 1, { assignee: park.person });
  assert.deepEqual([kept.message.todo, kept.message.note, kept.message.text], [true, undefined, '타일 두 박스 모자라요']);
  assert.deepEqual(kept.note, {
    id: sn(1), siteId: 's1', kind: 'todo', text: '타일 주문', createdAt: '2026-12-23T00:00:00.000Z', createdBy: 'pPark', createdByName: '박과장',
    done: false, assignee: 'pPark', assigneeName: '박과장', fromName: '김실장',
  });
  assert.equal(read(['siteNotes', sn(1)]).todoState, 'open');
  const synced = await store.sync(kim, 's1', before.rev, 0);
  assert.deepEqual(synced.messages.map((message) => [message.no, message.todo]), [[1, true]]);
});

test('a message goes to 할 일 once and to 현장 기록 once', async () => {
  const { store, send, docs } = setup();
  await send(kim, 1);
  await keep(store, kim, 1);
  await assert.rejects(keep(store, park, 1, { noteId: sn(7) }), (error) => error.status === 409 && /이미/.test(error.message));
  const noted = await keep(store, park, 1, { noteId: sn(8), kind: 'note' });
  assert.deepEqual([noted.message.todo, noted.message.note, noted.note.kind], [true, true, 'note']);
  assert.deepEqual([...docs.keys()].filter((key) => key.startsWith('siteNotes/')), [`siteNotes/${sn(1)}`, `siteNotes/${sn(8)}`]);
});

test('a 할 일 saved although the store never answered counts as saved, so its 담당자 still gets the alert', async () => {
  const memory = memoryDb();
  let broken = false;
  const store = createChatStore({
    ...memory.db,
    transaction: async (work) => {
      const result = await memory.db.transaction(work);
      if (broken) throw new Error('socket hang up');
      return result;
    },
  });
  await store.send(kim, 's1', { id: cm(1), text: '글', photos: [] }, site.title);
  broken = true;
  const kept = await keep(store, kim, 1, { assignee: kim.person });
  assert.deepEqual([kept.message.todo, kept.note.id, kept.note.assignee], [true, sn(1), kim.person]);
  await assert.rejects(keep(store, kim, 1, { noteId: sn(2) }), /이미/);
  const down = createChatStore({ ...memory.db, transaction: async () => Promise.reject(new Error('socket hang up')) });
  await assert.rejects(keep(down, kim, 1, { noteId: sn(3), kind: 'note' }), /socket/);
});

test('two people sending the same message to 할 일 at once leave one', async () => {
  const { store, send, docs } = setup();
  await send(kim, 1);
  const results = await Promise.allSettled([keep(store, kim, 1, { noteId: sn(5) }), keep(store, park, 1, { noteId: sn(6) })]);
  assert.deepEqual(results.map((result) => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal([...docs.keys()].filter((key) => key.startsWith('siteNotes/')).length, 1);
});

test('nothing is kept from 전체 방, a deleted message, a closed room or for someone unknown', async () => {
  const { store, send, docs } = setup();
  await send(kim, 1);
  await send(kim, 2, '전체', 'all');
  await assert.rejects(keep(store, kim, 2, {}, 'all'), (error) => error.status === 400);
  await assert.rejects(keep(store, kim, 9), (error) => error.status === 404);
  await assert.rejects(keep(store, kim, 1, { assignee: personOf(1) }), (error) => error.status === 400);
  await store.setSiteState('s1', { hidden: true });
  await assert.rejects(keep(store, kim, 1), (error) => error.status === 409);
  await store.setSiteState('s1', { hidden: false });
  await store.remove(kim, 's1', cm(1));
  await assert.rejects(keep(store, kim, 1), (error) => error.status === 404);
  assert.equal([...docs.keys()].some((key) => key.startsWith('siteNotes/')), false);
});

test('one message is pinned at a time, and everyone sees it change', async () => {
  const { store, send } = setup();
  await send(kim, 1, '비밀번호는 관리실에');
  await send(park, 2, '', 's1', [photo]);
  const opened = await store.openRoom(park, 's1', site);
  assert.equal(opened.pin, null);
  const first = { id: cm(1), text: '비밀번호는 관리실에', photos: 0, byName: '김실장', pinnedByName: '박과장' };
  assert.deepEqual(await store.pin(park, 's1', cm(1)), first);
  assert.deepEqual((await store.sync(kim, 's1', opened.rev, 0)).pin, first);
  const second = await store.pin(kim, 's1', cm(2));
  assert.deepEqual([second.id, second.photos], [cm(2), 1]);
  // Someone unpins what they still see, but another message took its place.
  assert.equal((await store.unpin('s1', cm(1))).id, cm(2));
  assert.equal(await store.unpin('s1', cm(2)), null);
  assert.equal((await store.openRoom(kim, 's1', site)).pin, null);
});

test('deleting the pinned message unpins it, deleting another does not', async () => {
  const { store, send } = setup();
  await send(kim, 1);
  await send(kim, 2);
  await store.pin(kim, 's1', cm(1));
  await store.remove(kim, 's1', cm(2));
  assert.equal((await store.openRoom(kim, 's1', site)).pin.id, cm(1));
  await store.remove(kim, 's1', cm(1));
  assert.equal((await store.openRoom(kim, 's1', site)).pin, null);
  await assert.rejects(store.pin(kim, 's1', cm(1)), (error) => error.status === 404);
});

test('who can be a 담당자: whoever was seen in the last 30 days, by name', async () => {
  const { store, pass } = setup();
  await store.summary(boss);
  pass(31 * 86400000);
  await store.summary(park);
  await store.summary(kim);
  assert.deepEqual(await store.people(), [{ id: 'pKim', name: '김실장' }, { id: 'pPark', name: '박과장' }]);
  assert.deepEqual(await store.personNamed('pPark'), { id: 'pPark', name: '박과장' });
  assert.equal(await store.personNamed('pNobody'), null);
});
