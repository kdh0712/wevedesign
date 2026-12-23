import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ASK_AGAIN_DAYS,
  KEEP_HANDLED_DAYS,
  decideNotificationAction,
  notificationText,
  parseNotificationAction,
  planSiteStatusAlerts,
  siteNotificationId,
  splitNotifications,
  statusSitesFrom,
  toSiteNotification,
} from '../app/lib/site-status-alerts.ts';

const today = '2026-12-15';
const nowIso = '2026-12-15T00:10:00.000Z';

const site = (fields = {}) => ({
  id: 's1',
  title: '산본 321동',
  status: '계약',
  deleted: false,
  autoStartedFor: '',
  startDate: '2026-12-15',
  endDate: '2026-12-28',
  ...fields,
});

const note = (fields = {}) => ({
  id: 'site-finish-s1-2026-12-14',
  kind: 'finish',
  siteId: 's1',
  siteTitle: '산본 321동',
  date: '2026-12-14',
  createdAt: '2026-12-15T00:10:00.000Z',
  state: 'open',
  asked: 1,
  ...fields,
});

const plan = (sites, notifications = []) => planSiteStatusAlerts({ sites, notifications, today, nowIso });

const isEmpty = (result) =>
  result.startSites.length === 0 && result.create.length === 0 && result.reopen.length === 0 && result.autoClose.length === 0 && result.prune.length === 0;

test('the numbers the spec fixes', () => {
  assert.equal(ASK_AGAIN_DAYS, 3);
  assert.equal(KEEP_HANDLED_DAYS, 30);
  assert.equal(siteNotificationId('start', 's1', '2026-12-15'), 'site-start-s1-2026-12-15');
  assert.equal(siteNotificationId('finish', 's1', '2026-12-28'), 'site-finish-s1-2026-12-28');
});

test('a 계약 site moves on its start day', () => {
  const result = plan([site()]);
  assert.deepEqual(result.startSites, [{ siteId: 's1', startDate: '2026-12-15' }]);
  assert.deepEqual(result.create, [
    { id: 'site-start-s1-2026-12-15', kind: 'start', siteId: 's1', siteTitle: '산본 321동', date: '2026-12-15', createdAt: nowIso, state: 'open', asked: 1 },
  ]);
});

test('not before the start day', () => {
  assert.ok(isEmpty(plan([site({ startDate: '2026-12-16' })])));
});

test('planSiteStatusAlerts is idempotent', () => {
  const stored = note({ id: 'site-start-s1-2026-12-15', kind: 'start', date: '2026-12-15' });
  assert.ok(isEmpty(plan([site({ status: '시공중', autoStartedFor: '2026-12-15' })], [stored])));
});

test('a site set back by hand is not moved again', () => {
  const stored = note({ id: 'site-start-s1-2026-12-15', kind: 'start', date: '2026-12-15', state: 'done', doneAt: nowIso, doneAction: 'ack' });
  const result = plan([site({ status: '계약', autoStartedFor: '2026-12-15' })], [stored]);
  assert.deepEqual(result.startSites, []);
  assert.deepEqual(result.create, []);
});

test('a moved start date moves it again', () => {
  const result = plan([site({ autoStartedFor: '2026-12-01' })]);
  assert.deepEqual(result.startSites, [{ siteId: 's1', startDate: '2026-12-15' }]);
});

test('start and finish in one run', () => {
  const result = plan([site({ startDate: '2026-12-01', endDate: '2026-12-10' })]);
  assert.deepEqual(result.startSites, [{ siteId: 's1', startDate: '2026-12-01' }]);
  assert.deepEqual(
    result.create.map((item) => item.id),
    ['site-start-s1-2026-12-01', 'site-finish-s1-2026-12-10'],
  );
});

test('finish waits for the day after the last day', () => {
  assert.deepEqual(plan([site({ status: '시공중', endDate: '2026-12-15' })]).create, []);
  const result = plan([site({ status: '시공중', endDate: '2026-12-14' })]);
  assert.deepEqual(result.create, [
    { id: 'site-finish-s1-2026-12-14', kind: 'finish', siteId: 's1', siteTitle: '산본 321동', date: '2026-12-14', createdAt: nowIso, state: 'open', asked: 1 },
  ]);
});

test('an existing finish question is not asked twice', () => {
  assert.ok(isEmpty(plan([site({ status: '시공중', endDate: '2026-12-14' })], [note()])));
});

test('보류, 완료, deleted and undated sites are left alone', () => {
  for (const fields of [
    { status: '보류', startDate: '2026-12-01', endDate: '2026-12-10' },
    { status: '완료', startDate: '2026-12-01', endDate: '2026-12-10' },
    { deleted: true, startDate: '2026-12-01', endDate: '2026-12-10' },
    { status: '계약', startDate: '', endDate: '' },
    { status: '시공중', startDate: '', endDate: '' },
  ]) {
    assert.ok(isEmpty(plan([site(fields)])), JSON.stringify(fields));
  }
});

test('asks again after 아직이에요', () => {
  const later = note({ state: 'later', askAgainOn: '2026-12-15', doneAt: '2026-12-12T01:00:00.000Z', doneAction: 'later' });
  assert.deepEqual(plan([site({ status: '시공중', endDate: '2026-12-14' })], [later]).reopen, [{ id: 'site-finish-s1-2026-12-14', asked: 2 }]);
  const notYet = { ...later, askAgainOn: '2026-12-16' };
  assert.ok(isEmpty(plan([site({ status: '시공중', endDate: '2026-12-14' })], [notYet])));
});

test('stale questions close themselves', () => {
  assert.deepEqual(plan([site({ status: '완료', endDate: '2026-12-14' })], [note()]).autoClose, [{ id: 'site-finish-s1-2026-12-14', note: '이미 완료' }]);
  assert.deepEqual(plan([site({ status: '시공중', endDate: '2026-12-20' })], [note()]).autoClose, [{ id: 'site-finish-s1-2026-12-14', note: '공정표가 바뀜' }]);
  assert.deepEqual(plan([site({ status: '시공중', deleted: true, endDate: '2026-12-14' })], [note()]).autoClose, [
    { id: 'site-finish-s1-2026-12-14', note: '현장이 휴지통에 있음' },
  ]);
  assert.deepEqual(plan([], [note()]).autoClose, [{ id: 'site-finish-s1-2026-12-14', note: '현장이 휴지통에 있음' }]);
  const later = note({ state: 'later', askAgainOn: '2026-12-17', doneAt: nowIso, doneAction: 'later' });
  assert.deepEqual(plan([site({ status: '보류', endDate: '2026-12-14' })], [later]).autoClose, [{ id: 'site-finish-s1-2026-12-14', note: '이미 보류' }]);
});

test('start notifications are never closed by the check', () => {
  const stored = note({ id: 'site-start-s1-2026-12-15', kind: 'start', date: '2026-12-15' });
  assert.deepEqual(plan([site({ status: '완료', autoStartedFor: '2026-12-15' })], [stored]).autoClose, []);
});

test('old handled notifications are pruned (by the Seoul day they were handled)', () => {
  // 2026-11-14 19:00 and 2026-11-15 01:00 in Seoul; the 30 days run back to 2026-11-15.
  const old = note({ id: 'a', state: 'done', doneAt: '2026-11-14T10:00:00.000Z', doneAction: 'ack' });
  const kept = note({ id: 'b', state: 'done', doneAt: '2026-11-14T16:00:00.000Z', doneAction: 'ack' });
  assert.deepEqual(plan([], [old, kept]).prune, ['a']);
});

test('statusSitesFrom reads the schedule estimate', () => {
  const sites = [
    { _id: 's1', title: '산본 321동', status: '계약', autoStartedFor: '2026-12-01' },
    { _id: 's2', title: '평촌 102동', status: '계약' },
    { _id: 's3', title: '휴지통 현장', status: '시공중', deletedAt: '2026-12-01T00:00:00.000Z' },
  ];
  const schedule = JSON.stringify([
    { id: 't1', name: '철거', startDate: '2026-12-15', endDate: '2026-12-16', durationDays: 2, progress: 0 },
    { id: 't2', name: '목공', startDate: '2026-12-17', endDate: '2026-12-20', durationDays: 4, progress: 0 },
  ]);
  const estimates = [
    { _id: 'e1', siteId: 's1', versionType: 'final', updatedAt: '2026-12-10T00:00:00.000Z', scheduleJson: schedule, holidaysJson: '[]' },
    { _id: 'e2', siteId: 's1', versionType: 'draft', updatedAt: '2026-12-11T00:00:00.000Z', scheduleJson: '[]' },
  ];
  assert.deepEqual(statusSitesFrom(sites, estimates, today), [
    { id: 's1', title: '산본 321동', status: '계약', deleted: false, autoStartedFor: '2026-12-01', startDate: '2026-12-15', endDate: '2026-12-20' },
    { id: 's2', title: '평촌 102동', status: '계약', deleted: false, autoStartedFor: '', startDate: '', endDate: '' },
    { id: 's3', title: '휴지통 현장', status: '시공중', deleted: true, autoStartedFor: '', startDate: '', endDate: '' },
  ]);
});

test('toSiteNotification reads a stored record and rejects a broken one', () => {
  assert.deepEqual(toSiteNotification({ _id: 'site-finish-s1-2026-12-14', kind: 'finish', siteId: 's1', siteTitle: '산본 321동', date: '2026-12-14', createdAt: nowIso, state: 'open', asked: 1 }), note());
  assert.equal(toSiteNotification({ _id: 'x', kind: 'other', siteId: 's1', date: '2026-12-14', state: 'open' }), null);
  assert.equal(toSiteNotification({ _id: 'x', kind: 'finish', siteId: '', date: '2026-12-14', state: 'open' }), null);
});

test('splitNotifications keeps open ones newest first and 30 days of handled ones', () => {
  const list = [
    note({ id: 'o1', createdAt: '2026-12-13T00:10:00.000Z' }),
    note({ id: 'o2', createdAt: '2026-12-15T00:10:00.000Z' }),
    note({ id: 'h1', state: 'done', doneAt: '2026-12-10T00:00:00.000Z', doneAction: 'ack' }),
    note({ id: 'h2', state: 'later', askAgainOn: '2026-12-17', doneAt: '2026-12-14T00:00:00.000Z', doneAction: 'later' }),
    note({ id: 'h3', state: 'done', doneAt: '2026-11-14T00:00:00.000Z', doneAction: 'ack' }),
  ];
  const { open, handled } = splitNotifications(list, today);
  assert.deepEqual(open.map((item) => item.id), ['o2', 'o1']);
  assert.deepEqual(handled.map((item) => item.id), ['h2', 'h1']);
});

test('notificationText', () => {
  assert.equal(notificationText({ kind: 'start', date: '2026-12-05' }), "공정표 시작일(12/5)이 되어 '계약' → '시공중'으로 바꿨어요.");
  assert.equal(notificationText({ kind: 'finish', date: '2026-01-28' }), '공정표 마지막 날(1/28)이 지났어요. 공사가 끝났나요?');
});

test('parseNotificationAction', () => {
  assert.deepEqual(parseNotificationAction({ id: 'site-finish-s1-2026-12-14', action: 'complete' }), { ok: true, id: 'site-finish-s1-2026-12-14', action: 'complete' });
  assert.equal(parseNotificationAction({ action: 'ack' }).ok, false);
  assert.equal(parseNotificationAction({ id: 'x', action: 'delete' }).ok, false);
  assert.equal(parseNotificationAction(null).ok, false);
  assert.equal(parseNotificationAction('ack').ok, false);
});

const decide = (notification, action, siteStatus = '시공중') => decideNotificationAction({ notification, action, siteStatus, today, nowIso, by: '김실장' });

test('decideNotificationAction: 확인 on a start notification', () => {
  const start = note({ id: 'site-start-s1-2026-12-15', kind: 'start', date: '2026-12-15' });
  assert.deepEqual(decide(start, 'ack'), { ok: true, completeSite: false, fields: { state: 'done', doneAt: nowIso, doneBy: '김실장', doneAction: 'ack' } });
});

test('decideNotificationAction: 완료로 변경 on a 시공중 site', () => {
  assert.deepEqual(decide(note(), 'complete'), { ok: true, completeSite: true, fields: { state: 'done', doneAt: nowIso, doneBy: '김실장', doneAction: 'complete' } });
});

test('complete on a site that is no longer 시공중', () => {
  assert.deepEqual(decide(note(), 'complete', '완료'), {
    ok: true,
    completeSite: false,
    fields: { state: 'done', doneAt: nowIso, doneBy: '김실장', doneAction: 'auto', note: '이미 완료' },
  });
  assert.equal(decide(note(), 'complete', null).fields.note, '이미 없는 현장');
});

test('decideNotificationAction: 아직이에요 asks again in 3 days', () => {
  assert.deepEqual(decide(note(), 'later'), {
    ok: true,
    completeSite: false,
    fields: { state: 'later', askAgainOn: '2026-12-18', doneAt: nowIso, doneBy: '김실장', doneAction: 'later' },
  });
});

test('decideNotificationAction refuses a handled notification or an action of the other kind', () => {
  assert.deepEqual(decide(note({ state: 'done', doneAt: nowIso, doneAction: 'complete' }), 'complete'), { ok: false, error: '이미 처리된 알림입니다.' });
  assert.deepEqual(decide(note(), 'ack'), { ok: false, error: '이 알림에서는 할 수 없는 동작입니다.' });
  assert.deepEqual(decide(note({ kind: 'start' }), 'later'), { ok: false, error: '이 알림에서는 할 수 없는 동작입니다.' });
});

// --- Final review fixes ---
import { applySiteStatusPlan, siteStatusCheckNeeded } from '../app/lib/site-status-alerts.ts';
import { readFileSync } from 'node:fs';

function recorder({ failCreate = [], existing = [], failStart = [] } = {}) {
  const calls = [];
  const writes = {
    startSite: async (siteId) => {
      calls.push(`start:${siteId}`);
      if (failStart.includes(siteId)) throw new Error('write failed');
    },
    create: async (notification) => {
      calls.push(`create:${notification.id}`);
      if (failCreate.includes(notification.id)) throw new Error('create failed');
      return !existing.includes(notification.id);
    },
    reopen: async (id) => calls.push(`reopen:${id}`),
    close: async (id) => calls.push(`close:${id}`),
    prune: async (id) => calls.push(`prune:${id}`),
    log: () => undefined,
  };
  return { calls, writes };
}

test('the start notification is made before the status write', async () => {
  const { calls, writes } = recorder();
  const result = await applySiteStatusPlan(plan([site({ startDate: '2026-12-01', endDate: '2026-12-10' })]), writes);
  assert.deepEqual(calls, ['create:site-start-s1-2026-12-01', 'start:s1', 'create:site-finish-s1-2026-12-10']);
  assert.deepEqual(result, { started: 1, created: 2, reopened: 0, closed: 0, pruned: 0, failed: 0 });
});

test('a failed start notification leaves the site for the next run', async () => {
  const { calls, writes } = recorder({ failCreate: ['site-start-s1-2026-12-01'] });
  const result = await applySiteStatusPlan(plan([site({ startDate: '2026-12-01', endDate: '2026-12-10' })]), writes);
  assert.deepEqual(calls, ['create:site-start-s1-2026-12-01']);
  assert.equal(result.failed, 1);
  assert.equal(result.started, 0);
});

test('a start notification made by an earlier run still lets the status move', async () => {
  const { calls, writes } = recorder({ existing: ['site-start-s1-2026-12-15'] });
  await applySiteStatusPlan(plan([site()]), writes);
  assert.deepEqual(calls, ['create:site-start-s1-2026-12-15', 'start:s1']);
  const stored = note({ id: 'site-start-s1-2026-12-15', kind: 'start', date: '2026-12-15' });
  const again = recorder();
  await applySiteStatusPlan(plan([site()], [stored]), again.writes);
  assert.deepEqual(again.calls, ['start:s1']);
});

test('a failed status write is counted and the other writes go on', async () => {
  const { calls, writes } = recorder({ failStart: ['s1'] });
  const later = note({ id: 'site-finish-s2-2026-12-14', siteId: 's2', state: 'later', askAgainOn: '2026-12-15', doneAt: nowIso, doneAction: 'later' });
  const old = note({ id: 'old', state: 'done', doneAt: '2026-11-01T00:00:00.000Z', doneAction: 'ack' });
  const result = await applySiteStatusPlan(plan([site(), site({ id: 's2', status: '시공중', endDate: '2026-12-14' })], [later, old]), writes);
  assert.deepEqual(calls, ['create:site-start-s1-2026-12-15', 'start:s1', 'reopen:site-finish-s2-2026-12-14', 'prune:old']);
  assert.deepEqual(result, { started: 0, created: 1, reopened: 1, closed: 0, pruned: 1, failed: 1 });
});

test('the check runs only on a new day or after a site or estimate changed', () => {
  const last = { day: '2026-12-15', sites: 'a', estimates: 'b' };
  assert.equal(siteStatusCheckNeeded(last, { day: '2026-12-15', sites: 'a', estimates: 'b' }), false);
  assert.equal(siteStatusCheckNeeded(last, { day: '2026-12-16', sites: 'a', estimates: 'b' }), true);
  assert.equal(siteStatusCheckNeeded(last, { day: '2026-12-15', sites: 'c', estimates: 'b' }), true);
  assert.equal(siteStatusCheckNeeded(last, { day: '2026-12-15', sites: 'a', estimates: 'c' }), true);
  assert.equal(siteStatusCheckNeeded(null, { day: '2026-12-15', sites: 'a', estimates: 'b' }), true);
  // Without the change marker nothing can be ruled out.
  assert.equal(siteStatusCheckNeeded(last, { day: '2026-12-15', sites: '', estimates: 'b' }), true);
});

test("the bell's 30-second check reads only the open notifications", () => {
  const bell = readFileSync(new URL('../app/manager-weve-7519/notification-bell.tsx', import.meta.url), 'utf8');
  assert.match(bell, /\/api\/manager\/notifications\?open=1/);
  assert.match(bell, /const loadVisible = \(\) => \{\s*if \(!document\.hidden\) void loadOpen\(\);/);
  assert.match(bell, /setInterval\(loadVisible,/);
  const route = readFileSync(new URL('../app/api/manager/notifications/route.ts', import.meta.url), 'utf8');
  assert.match(route, /listOpenSiteNotifications\(\)/);
});
