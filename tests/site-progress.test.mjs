import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomerProgressView,
  canNotify,
  fillProgressTemplate,
  phoneLast4,
  pickScheduleEstimate,
  summarizeSchedule,
  todayInSeoul,
} from '../app/lib/site-progress.ts';

test('todayInSeoul uses Korea time', () => {
  assert.equal(todayInSeoul(Date.UTC(2026, 9, 16, 15, 30)), '2026-10-17'); // KST 00:30
  assert.equal(todayInSeoul(Date.UTC(2026, 9, 17, 14, 59)), '2026-10-17');
});

test('phoneLast4 keeps digits only', () => {
  for (const value of ['010-1234-5678', '01012345678', '+82 10-1234-5678', ' 010 1234 5678 ']) assert.equal(phoneLast4(value), '5678');
  assert.equal(phoneLast4('12'), '');
  assert.equal(phoneLast4(undefined), '');
});

test('pickScheduleEstimate prefers the newest final version', () => {
  const picked = pickScheduleEstimate([
    { _id: 'a', versionType: 'revision', updatedAt: '2026-10-10' },
    { _id: 'b', versionType: 'final', updatedAt: '2026-10-01' },
    { _id: 'c', versionType: 'final', updatedAt: '2026-10-05' },
  ]);
  assert.equal(picked._id, 'c');
  assert.equal(pickScheduleEstimate([{ _id: 'x', updatedAt: '2026-10-01' }, { _id: 'y', updatedAt: '2026-10-02' }])._id, 'y');
  assert.equal(pickScheduleEstimate([]), null);
});

test('summarizeSchedule states, weighted percent and next task', () => {
  const tasks = [
    { id: '1', name: '철거', startDate: '2026-10-01', endDate: '2026-10-02', durationDays: 2, progress: 0 },
    { id: '2', name: '목공', startDate: '2026-10-03', endDate: '2026-10-08', durationDays: 6, progress: 0 },
    { id: '3', name: '타일', startDate: '2026-10-09', endDate: '2026-10-10', durationDays: 2, progress: 0 },
  ];
  const s = summarizeSchedule(tasks, '2026-10-05');
  assert.deepEqual(s.tasks.map((t) => t.state), ['done', 'active', 'upcoming']);
  assert.equal(s.percent, 50); // (2*100 + 6*50 + 2*0) / 10
  assert.equal(s.current[0].name, '목공');
  assert.equal(s.next.name, '타일');
  assert.equal(s.startDate, '2026-10-01');
  assert.equal(s.endDate, '2026-10-10');
});

test('summarizeSchedule uses a positive progress value and 100 means done', () => {
  const s = summarizeSchedule([{ id: '1', name: '도배', startDate: '2026-10-20', endDate: '2026-10-21', durationDays: 2, progress: 100 }], '2026-10-05');
  assert.equal(s.tasks[0].state, 'done');
  assert.equal(s.percent, 100);
});

test('a task past its end date with an entered progress below 100 is delayed, not done', () => {
  const tasks = [
    { id: '1', name: '철거', startDate: '2026-10-01', endDate: '2026-10-02', durationDays: 2, progress: 60 },
    { id: '2', name: '목공', startDate: '2026-10-01', endDate: '2026-10-02', durationDays: 2, progress: 0 },
    { id: '3', name: '설비', startDate: '2026-10-01', endDate: '2026-10-02', durationDays: 2, progress: 100 },
  ];
  const s = summarizeSchedule(tasks, '2026-10-05');
  assert.deepEqual(s.tasks.map((t) => t.state), ['delayed', 'done', 'done'], 'no progress entered keeps the date rule');
  assert.equal(s.tasks[0].percent, 60, 'the delayed task shows its real progress');
  assert.equal(s.percent, 87); // (2*60 + 2*100 + 2*100) / 6
  assert.deepEqual(s.current.map((t) => t.name), ['철거'], 'a delayed task is still current work');
});

test('summarizeSchedule ignores broken tasks and never returns NaN', () => {
  const s = summarizeSchedule([
    { id: '1', name: '', startDate: '', endDate: '', durationDays: 0, progress: 0 },
    { id: '2', name: '전기', startDate: '2026-10-09', endDate: '2026-10-03', durationDays: 0, progress: 0 },
  ], '2026-10-05');
  assert.ok(s === null || Number.isFinite(s.percent));
  assert.equal(summarizeSchedule([], '2026-10-05'), null);
});

const signedPhoto = (n, overrides = {}) => ({
  id: `${n}`.padStart(16, '0'),
  url: `https://storage.googleapis.com/weve-7420b.firebasestorage.app/progress/${`${n}`.padStart(24, '0')}.jpg?X-Goog-Algorithm=GOOG4-RSA-SHA256&X-Goog-Expires=7200&X-Goog-Signature=sig${n}`,
  width: 1600,
  height: 1200,
  ...overrides,
});

test('buildCustomerProgressView drops prices, vendors and memos', () => {
  const view = buildCustomerProgressView({
    site: { title: '용호마을 24평', customerName: '홍길동', customerPhone: '010-1111-2222' },
    updates: [{ _id: 'u1', siteId: 's', reportDate: '2026-10-05', designer: '김동호 실장', workDetail: '철거 완료', photos: [signedPhoto(1)], createdAt: 'x', createdBy: 'staff-login', notifyLog: [{ sentAt: 'x', ok: true, by: 'staff-login' }], customerSeenAt: '2026-12-23T05:10:00.000Z' }],
    estimates: [{ versionType: 'final', updatedAt: '2026-10-01', linesJson: '[{"customerUnitPrice":900000}]',
      scheduleJson: JSON.stringify([{ id: '1', name: '철거', startDate: '2026-10-01', endDate: '2026-10-02', durationDays: 2, progress: 0, vendorName: '거래처', vendorPhone: '010-9999-9999', memo: '내부 메모' }]) }],
    today: '2026-10-05',
  });
  const text = JSON.stringify(view);
  for (const banned of ['900000', '거래처', '010-9999-9999', '내부 메모', '010-1111-2222', 'customerUnitPrice', 'customerPhone', 'staff-login', 'notifyLog', 'customerSeenAt', 'pathname']) {
    assert.ok(!text.includes(banned), banned);
  }
  assert.equal(view.contactPhone, '031-381-0489');
  assert.equal(view.updates[0].workDetail, '철거 완료');
  assert.deepEqual(view.updates[0].photos, [signedPhoto(1)]);
});

test('buildCustomerProgressView passes signed photos through as id, url, width and height only', () => {
  const view = buildCustomerProgressView({
    site: { title: '현장' },
    updates: [
      {
        _id: 'u1',
        siteId: 's',
        reportDate: '2026-10-05',
        designer: '',
        workDetail: 'w',
        // A stray pathname is never copied; a photo whose URL could not be made is left out.
        photos: [signedPhoto(1, { pathname: 'progress/0123456789abcdef01234567.jpg' }), signedPhoto(2, { url: '' }), signedPhoto(3, { width: 900, height: 1600 })],
        createdAt: 'x',
      },
    ],
    estimates: [],
    today: '2026-10-05',
  });
  assert.deepEqual(view.updates[0].photos, [signedPhoto(1), signedPhoto(3, { width: 900, height: 1600 })]);
  for (const photo of view.updates[0].photos) assert.deepEqual(Object.keys(photo), ['id', 'url', 'width', 'height']);
  assert.equal('photosUnavailable' in view, false);
});

test('buildCustomerProgressView carries photosUnavailable so the page can say the photos did not load', () => {
  const update = { _id: 'u1', siteId: 's', reportDate: '2026-10-05', designer: '', workDetail: 'w', photos: [signedPhoto(1, { url: '' })], createdAt: 'x' };
  const view = buildCustomerProgressView({ site: {}, updates: [update], estimates: [], today: '2026-10-05', photosUnavailable: true });
  assert.equal(view.photosUnavailable, true);
  assert.deepEqual(view.updates[0].photos, []);
  assert.equal(view.updates[0].workDetail, 'w', 'the record itself still shows');
});

test('fillProgressTemplate and canNotify', () => {
  assert.equal(fillProgressTemplate('#{고객명}/#{현장명}/#{날짜}/#{코드}', { customerName: '홍길동', siteTitle: 'A', date: '2026-10-05', code: 'abc' }), '홍길동/A/2026-10-05/abc');
  assert.equal(canNotify({ notifyLog: [] }, false), true);
  assert.equal(canNotify({ notifyLog: [{ sentAt: 'x', ok: false, by: 'a' }] }, false), true);
  assert.equal(canNotify({ notifyLog: [{ sentAt: 'x', ok: true, by: 'a' }] }, false), false);
  assert.equal(canNotify({ notifyLog: [{ sentAt: 'x', ok: true, by: 'a' }] }, true), true);
});

test('buildCustomerProgressView sorts updates newest first and survives a broken schedule', () => {
  const update = (_id, reportDate, createdAt) => ({ _id, siteId: 's', reportDate, designer: '실장', workDetail: _id, photos: [], createdAt });
  const view = buildCustomerProgressView({
    site: { title: '현장', customerName: '고객' },
    updates: [update('old', '2026-10-01', '2026-10-01T09:00:00Z'), update('late', '2026-10-05', '2026-10-05T18:00:00Z'), update('early', '2026-10-05', '2026-10-05T09:00:00Z')],
    estimates: [{ versionType: 'final', updatedAt: '2026-10-01', scheduleJson: '{not json' }],
    today: '2026-10-05',
  });
  assert.deepEqual(view.updates.map((u) => u.id), ['late', 'early', 'old']);
  assert.equal(view.schedule, null);
  assert.equal(buildCustomerProgressView({ site: {}, updates: [], estimates: [], today: '2026-10-05' }).schedule, null);
});

test('buildCustomerProgressView moves end dates past holidays like the manager calendar and passes colors and holidays', () => {
  const view = buildCustomerProgressView({
    site: { title: '현장' },
    updates: [],
    estimates: [
      {
        versionType: 'final',
        updatedAt: '2026-10-01',
        scheduleJson: JSON.stringify([
          { id: '1', name: '전기', startDate: '2026-10-21', endDate: '2026-10-27', durationDays: 7, progress: 0, color: '#f0a35e', vendorName: '김전기' },
          { id: '2', name: '도장', startDate: '2026-10-29', endDate: '2026-10-30', durationDays: 2, progress: 0, color: 'url(javascript:alert(1))' },
        ]),
        holidaysJson: JSON.stringify(['2026-10-24', '2026-12-25', 'nope', '2026-10-24']),
      },
    ],
    today: '2026-10-23',
  });
  assert.deepEqual(
    view.schedule.tasks.map((t) => [t.name, t.endDate, t.color]),
    [
      ['전기', '2026-10-28', '#f0a35e'],
      ['도장', '2026-10-30', ''],
    ],
  );
  assert.equal(view.schedule.endDate, '2026-10-30');
  assert.deepEqual(view.schedule.holidays, ['2026-10-24'], 'only real holidays inside the construction period, once each');
  assert.ok(!JSON.stringify(view).includes('김전기'));
});

test('buildCustomerProgressView ignores unreadable holidays', () => {
  const view = buildCustomerProgressView({
    site: {},
    updates: [],
    estimates: [
      {
        versionType: 'final',
        scheduleJson: JSON.stringify([{ id: '1', name: '전기', startDate: '2026-10-21', endDate: '2026-10-27', durationDays: 7, progress: 0 }]),
        holidaysJson: '{not json',
      },
    ],
    today: '2026-10-23',
  });
  assert.equal(view.schedule.tasks[0].endDate, '2026-10-27');
  assert.deepEqual(view.schedule.holidays, []);
});

test('fillProgressTemplate inserts values literally', () => {
  assert.equal(
    fillProgressTemplate('#{고객명} #{코드}', { customerName: '$& #{코드}', siteTitle: '', date: '', code: 'z' }),
    '$& #{코드} z',
  );
});

test('summarizeSchedule lists tasks in start date order and keeps input order for equal dates', () => {
  const tasks = [
    { id: '1', name: '타일', startDate: '2026-10-09', endDate: '2026-10-10', durationDays: 2, progress: 0 },
    { id: '2', name: '목공', startDate: '2026-10-03', endDate: '2026-10-08', durationDays: 6, progress: 0 },
    { id: '3', name: '전기', startDate: '2026-10-03', endDate: '2026-10-04', durationDays: 2, progress: 0 },
    { id: '4', name: '철거', startDate: '2026-10-01', endDate: '2026-10-02', durationDays: 2, progress: 0 },
  ];
  const s = summarizeSchedule(tasks, '2026-10-04');
  assert.deepEqual(s.tasks.map((t) => t.name), ['철거', '목공', '전기', '타일']);
  assert.deepEqual(s.current.map((t) => t.name), ['목공', '전기']);
  assert.equal(s.next.name, '타일');
  assert.equal(s.startDate, '2026-10-01');
  assert.equal(s.endDate, '2026-10-10');
});

test('buildCustomerProgressView skips weekends for a task that skips them and tells the calendar (spec 2026-12-06)', () => {
  const view = buildCustomerProgressView({
    site: {},
    updates: [],
    estimates: [
      {
        versionType: 'final',
        scheduleJson: JSON.stringify([
          { id: '1', name: '목공', startDate: '2026-12-10', endDate: '2026-12-12', durationDays: 3, progress: 0, skipWeekends: true },
          { id: '2', name: '도배', startDate: '2026-12-10', endDate: '2026-12-12', durationDays: 3, progress: 0 },
        ]),
      },
    ],
    today: '2026-12-01',
  });
  assert.deepEqual(
    view.schedule.tasks.map((t) => [t.name, t.endDate, t.skipWeekends === true]),
    [
      ['목공', '2026-12-14', true],
      ['도배', '2026-12-12', false],
    ],
  );
});
