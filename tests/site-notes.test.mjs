import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SITE_NOTE_MAX,
  assigneeFields,
  canDeleteSiteNote,
  countOpenTodos,
  deletedFields,
  doneFields,
  isPersonId,
  isSiteNoteId,
  myOpenTodos,
  newSiteNoteRecord,
  parseSiteNoteAction,
  shortSeoulDate,
  siteAcceptsNotes,
  sortSiteNotes,
  toSiteNoteView,
  withNewTicks,
  withSiteTodos,
  withTodoDone,
} from '../app/lib/site-notes.ts';

const author = { loginId: 'staff1', name: '김직원', role: 'staff' };
const id = 'sn-0123456789abcdef01234567';
const now = '2026-10-21T01:00:00.000Z';

test('add needs a known kind, a well formed site id and 1 to 1000 characters', () => {
  assert.equal(SITE_NOTE_MAX, 1000);
  assert.deepEqual(parseSiteNoteAction({ action: 'add', siteId: 's1', kind: 'todo', text: '  타일 확인  ' }), {
    ok: true,
    action: 'add',
    siteId: 's1',
    kind: 'todo',
    text: '타일 확인',
  });
  assert.equal(parseSiteNoteAction({ action: 'add', siteId: 's1', kind: 'todo', text: '첫 줄\n둘째 줄' }).text, '첫 줄\n둘째 줄');
  for (const bad of [{ text: '   ' }, { text: 'x'.repeat(1001) }, { text: 42 }, { kind: 'memo' }, { siteId: '../x' }, { siteId: '' }]) {
    assert.equal(parseSiteNoteAction({ action: 'add', siteId: 's1', kind: 'note', text: '글', ...bad }).ok, false, JSON.stringify(bad));
  }
  assert.equal(parseSiteNoteAction({ action: 'add', siteId: 's1', kind: 'note', text: 'x'.repeat(1000) }).ok, true);
});

test('setDone and delete need a note id we issue', () => {
  assert.equal(isSiteNoteId(id), true);
  assert.deepEqual(parseSiteNoteAction({ action: 'setDone', id, done: true }), { ok: true, action: 'setDone', id, done: true });
  assert.deepEqual(parseSiteNoteAction({ action: 'delete', id }), { ok: true, action: 'delete', id });
  assert.equal(parseSiteNoteAction({ action: 'setDone', id, done: 'yes' }).ok, false);
  assert.equal(parseSiteNoteAction({ action: 'delete', id: 'sn-xyz' }).ok, false);
  assert.equal(parseSiteNoteAction({ action: 'delete', id: '../sn-0123456789abcdef01234567' }).ok, false);
  assert.equal(parseSiteNoteAction({ action: 'rename', id }).ok, false);
  assert.equal(parseSiteNoteAction(null).ok, false);
});

test('a new record takes its author from the session and a todo starts open', () => {
  const todo = newSiteNoteRecord({ id, siteId: 's1', kind: 'todo', text: '타일 확인' }, author, now);
  assert.deepEqual(todo, {
    _id: id,
    siteId: 's1',
    kind: 'todo',
    text: '타일 확인',
    createdAt: now,
    createdBy: 'staff1',
    createdByName: '김직원',
    todoState: 'open',
  });
  assert.equal(newSiteNoteRecord({ id, siteId: 's1', kind: 'note', text: '기록' }, author, now).todoState, '');
});

test('done and undone fields', () => {
  assert.deepEqual(doneFields(true, author, now), { todoState: 'done', doneAt: now, doneBy: 'staff1', doneByName: '김직원' });
  assert.deepEqual(doneFields(false, author, now), { todoState: 'open', doneAt: '', doneBy: '', doneByName: '' });
  assert.deepEqual(deletedFields(author, now), { deletedAt: now, deletedBy: '김직원', todoState: '' });
});

test('views drop deleted records and internal fields', () => {
  const record = { ...newSiteNoteRecord({ id, siteId: 's1', kind: 'todo', text: '타일' }, author, now), ...doneFields(true, author, now) };
  const view = toSiteNoteView(record);
  assert.deepEqual(view, {
    id,
    siteId: 's1',
    kind: 'todo',
    text: '타일',
    createdAt: now,
    createdBy: 'staff1',
    createdByName: '김직원',
    done: true,
    doneAt: now,
    doneByName: '김직원',
  });
  assert.equal(toSiteNoteView({ ...record, ...deletedFields(author, now) }), null);
  assert.equal(toSiteNoteView({ ...record, kind: 'memo' }), null);
  assert.equal(toSiteNoteView({ ...record, _id: 'x' }), null);
  const open = toSiteNoteView(newSiteNoteRecord({ id, siteId: 's1', kind: 'todo', text: '타일' }, author, now));
  assert.equal(open.done, false);
  assert.ok(!('doneAt' in open));
});

test('open todos first, then newest', () => {
  const note = (suffix, createdAt, done) => ({ id: `sn-${suffix.repeat(24)}`, siteId: 's1', kind: 'todo', text: suffix, createdAt, createdBy: 'a', createdByName: 'a', done });
  const sorted = sortSiteNotes([note('1', '2026-10-01', false), note('2', '2026-10-03', true), note('3', '2026-10-02', false)]);
  assert.deepEqual(sorted.map((item) => item.text), ['3', '1', '2']);
});

test('only the author or an admin deletes', () => {
  assert.equal(canDeleteSiteNote({ createdBy: 'staff1' }, author), true);
  assert.equal(canDeleteSiteNote({ createdBy: 'staff2' }, author), false);
  assert.equal(canDeleteSiteNote({ createdBy: 'staff2' }, { ...author, role: 'admin' }), true);
});

test('notes go only to a live site', () => {
  assert.equal(siteAcceptsNotes({ _id: 's1' }), true);
  assert.equal(siteAcceptsNotes({ _id: 's1', deletedAt: '2026-10-21T00:00:00Z' }), false);
  assert.equal(siteAcceptsNotes(null), false);
});

test('open todos are counted per site', () => {
  const records = [
    { siteId: 's1', todoState: 'open' },
    { siteId: 's1', todoState: 'open' },
    { siteId: 's1', todoState: 'done' },
    { siteId: 's1', todoState: 'open', deletedAt: now },
    { siteId: 's2', todoState: 'open' },
  ];
  assert.deepEqual(countOpenTodos(records), { s1: 2, s2: 1 });
});

test('shortSeoulDate', () => {
  assert.equal(shortSeoulDate('2026-10-20T16:30:00.000Z'), '10/21');
  assert.equal(shortSeoulDate('nope'), '');
});

const person = `p${'a'.repeat(24)}`;

test('a 할 일 may name its 담당자, a 기록 may not', () => {
  assert.equal(isPersonId(person), true);
  assert.equal(isPersonId('pKim'), false);
  const add = (extra) => parseSiteNoteAction({ action: 'add', siteId: 's1', kind: 'todo', text: '글', ...extra });
  assert.equal(add({ assignee: person }).assignee, person);
  assert.ok(!('assignee' in add({ assignee: '' })));
  assert.equal(add({ assignee: 'x' }).ok, false);
  assert.equal(add({ assignee: person, kind: 'note' }).ok, false);
  assert.deepEqual(parseSiteNoteAction({ action: 'assign', id, assignee: person }), { ok: true, action: 'assign', id, assignee: person });
  assert.deepEqual(parseSiteNoteAction({ action: 'assign', id, assignee: '' }), { ok: true, action: 'assign', id, assignee: '' });
  assert.equal(parseSiteNoteAction({ action: 'assign', id }).ok, false);
});

test('the 담당자 and whose message it was are kept and shown; taken away again they are gone', () => {
  const record = newSiteNoteRecord({ id, siteId: 's1', kind: 'todo', text: '타일', assignee: { id: person, name: '박과장' }, fromName: '김실장' }, author, now);
  const view = toSiteNoteView(record);
  assert.deepEqual([view.assignee, view.assigneeName, view.fromName], [person, '박과장', '김실장']);
  assert.deepEqual(assigneeFields(null), { assignee: '', assigneeName: '' });
  const nobody = toSiteNoteView({ ...record, ...assigneeFields(null) });
  assert.ok(!('assignee' in nobody) && !('assigneeName' in nobody));
});

const openTodo = (n, siteId, assignee, createdAt = `2026-12-0${n}`) => ({
  ...newSiteNoteRecord({ id: `sn-${String(n).repeat(24)}`, siteId, kind: 'todo', text: `일 ${n}`, ...(assignee ? { assignee: { id: assignee, name: '나' } } : {}) }, author, createdAt),
});
const sites = [{ id: 's1', title: '평촌' }, { id: 's2', title: '분당' }];

test('내 할 일: mine only, newest first, of sites still listed', () => {
  const records = [openTodo(1, 's1', person), openTodo(2, 's1', `p${'b'.repeat(24)}`), openTodo(3, 's2', person), openTodo(4, 'gone', person), openTodo(5, 's1')];
  assert.deepEqual(myOpenTodos(records, person, sites), [
    { id: `sn-${'3'.repeat(24)}`, siteId: 's2', siteTitle: '분당', text: '일 3', createdAt: '2026-12-03', byName: '김직원' },
    { id: `sn-${'1'.repeat(24)}`, siteId: 's1', siteTitle: '평촌', text: '일 1', createdAt: '2026-12-01', byName: '김직원' },
  ]);
});

test('오늘 follows what was changed on a site, and a tick on 오늘', () => {
  const views = (...records) => records.map(toSiteNoteView);
  const overview = { sites, openTodoCounts: { s1: 1, s2: 1 }, myTodos: myOpenTodos([openTodo(1, 's1', person), openTodo(3, 's2', person)], person, sites) };
  const next = withSiteTodos(overview, 's1', views(openTodo(4, 's1', person), openTodo(5, 's1')), person);
  assert.deepEqual([next.openTodoCounts, next.myTodos.map((todo) => todo.text)], [{ s1: 2, s2: 1 }, ['일 4', '일 3']]);
  assert.deepEqual(withSiteTodos(next, 's1', [], person).openTodoCounts, { s2: 1 });

  const mine = `sn-${'3'.repeat(24)}`;
  const ticked = withTodoDone(overview, mine, true);
  assert.deepEqual([ticked.openTodoCounts, ticked.myTodos.map((todo) => Boolean(todo.done))], [{ s1: 1 }, [true, false]]);
  const back = withTodoDone(ticked, mine, false);
  assert.deepEqual([back.openTodoCounts, back.myTodos.map((todo) => Boolean(todo.done))], [{ s1: 1, s2: 1 }, [false, false]]);
  assert.equal(withTodoDone(ticked, mine, true), ticked, 'told twice');
});

test('an overview asked for before a tick was saved does not undo the tick', () => {
  const [first, second] = [`sn-${'1'.repeat(24)}`, `sn-${'3'.repeat(24)}`];
  const answer = { sites, openTodoCounts: { s1: 1, s2: 1 }, myTodos: myOpenTodos([openTodo(1, 's1', person), openTodo(3, 's2', person)], person, sites) };
  const shown = (ticks) => withNewTicks(answer, new Map(ticks), 1000).myTodos.filter((todo) => todo.done).map((todo) => todo.id);
  assert.deepEqual(shown([[first, { done: true }]]), [first], 'still being saved');
  assert.deepEqual(shown([[first, { done: true, savedAt: 1000 }], [second, { done: true, savedAt: 999 }]]), [first], 'the answer knows what was saved before');
  assert.deepEqual(shown([[first, { done: false, savedAt: 2000 }]]), []);
});
