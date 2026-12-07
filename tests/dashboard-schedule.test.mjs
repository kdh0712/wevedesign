import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarMonth, scheduleSiteColors, siteWorkRuns, slimEstimateSchedules, weekSiteCount } from '../app/lib/dashboard-schedule.ts';
import { SITE_COLORS } from '../app/lib/mobile-schedule.ts';

const task = (fields) => ({
  id: 't1',
  name: '철거',
  startDate: '2026-12-07',
  endDate: '2026-12-08',
  durationDays: 2,
  progress: 50,
  skipWeekends: true,
  vendorName: '한빛철거',
  vendorPhone: '010-1111-2222',
  memo: '현관 보양 먼저',
  color: '#ff0000',
  ...fields,
});
const json = (value) => JSON.stringify(value);

const estimates = () => [
  { _id: 'a-old-final', siteId: 'a', versionType: 'final', updatedAt: '2026-11-01T00:00:00Z', scheduleJson: json([task({ id: 'old' })]), holidaysJson: json(['2026-12-25']) },
  { _id: 'a-final', siteId: 'a', versionType: 'final', updatedAt: '2026-11-10T00:00:00Z', scheduleJson: json([task()]), holidaysJson: json(['2026-12-09']), linesJson: '[]' },
  { _id: 'a-change', siteId: 'a', versionType: 'change', updatedAt: '2026-11-20T00:00:00Z', scheduleJson: json([task({ id: 'change' })]), holidaysJson: '[]' },
  { _id: 'b-draft', siteId: 'b', versionType: 'draft', updatedAt: '2026-11-01T00:00:00Z', scheduleJson: json([task({ id: 'b1' })]) },
  { _id: 'b-revision', siteId: 'b', versionType: 'revision', updatedAt: '2026-11-05T00:00:00Z', scheduleJson: 'not json', holidaysJson: '{oops' },
  { _id: 'loose', versionType: 'final', scheduleJson: json([task()]), holidaysJson: '[]' },
];
const byId = (list) => Object.fromEntries(list.map((estimate) => [estimate._id, estimate]));

test('only the version the schedule is read from keeps it; the others lose 공정표 and 휴일', () => {
  const slim = byId(slimEstimateSchedules(estimates(), { showVendors: true }));
  assert.ok(slim['a-final'].scheduleJson);
  assert.equal(slim['a-final'].holidaysJson, json(['2026-12-09']));
  for (const id of ['a-old-final', 'a-change', 'b-draft']) {
    assert.equal('scheduleJson' in slim[id], false, id);
    assert.equal('holidaysJson' in slim[id], false, id);
  }
  assert.equal(slim['a-final'].linesJson, '[]');
});

test('the kept tasks carry only the fields the calendar needs', () => {
  const [kept] = JSON.parse(byId(slimEstimateSchedules(estimates(), { showVendors: true }))['a-final'].scheduleJson);
  assert.deepEqual(kept, { id: 't1', name: '철거', startDate: '2026-12-07', endDate: '2026-12-08', durationDays: 2, progress: 50, skipWeekends: true, vendorName: '한빛철거' });
});

test('업체 names only for accounts that may see estimates or vendors', () => {
  const [kept] = JSON.parse(byId(slimEstimateSchedules(estimates(), { showVendors: false }))['a-final'].scheduleJson);
  assert.equal('vendorName' in kept, false);
  assert.equal('vendorPhone' in kept, false);
});

test('unreadable 공정표 or 휴일 on the picked version are dropped', () => {
  const slim = byId(slimEstimateSchedules(estimates(), { showVendors: true }));
  assert.equal('scheduleJson' in slim['b-revision'], false);
  assert.equal('holidaysJson' in slim['b-revision'], false);
});

test('a version without a site keeps no 공정표 either, and the input is not changed', () => {
  const input = estimates();
  const slim = byId(slimEstimateSchedules(input, { showVendors: false }));
  assert.equal('scheduleJson' in slim.loose, false);
  assert.equal(slim.loose.versionType, 'final');
  assert.ok(input[0].scheduleJson);
  assert.equal(JSON.parse(input[1].scheduleJson)[0].memo, '현관 보양 먼저');
});

// 2026-12-07 is a Monday; the week of the 7th runs Sunday 12-06 to Saturday 12-12.
const site = (id, title, tasks) => ({
  id,
  title,
  address: '',
  status: '시공중',
  customerName: '',
  schedule: { percent: 0, startDate: '', endDate: '', tasks: tasks.map((fields, index) => ({ id: `${id}-${index}`, name: `공정${index}`, state: 'planned', percent: 0, ...fields })) },
});

test('a site works on the days any of its tasks works, as runs of days in a row', () => {
  const runs = siteWorkRuns([
    site('a', '주말 제외', [{ startDate: '2026-12-04', endDate: '2026-12-08', skipWeekends: true }]),
    site('b', '겹치는 공정', [
      { startDate: '2026-12-01', endDate: '2026-12-03' },
      { startDate: '2026-12-03', endDate: '2026-12-05' },
      { startDate: '2026-12-06', endDate: '2026-12-06' },
    ]),
    site('c', '일정 없음', []),
    { ...site('d', '공정표 없음', []), schedule: null },
  ]);
  assert.deepEqual(runs, [
    { siteId: 'a', siteTitle: '주말 제외', startDate: '2026-12-04', endDate: '2026-12-04' },
    { siteId: 'a', siteTitle: '주말 제외', startDate: '2026-12-07', endDate: '2026-12-08' },
    { siteId: 'b', siteTitle: '겹치는 공정', startDate: '2026-12-01', endDate: '2026-12-06' },
  ]);
});

test('colours go by first work day, then title, and stay when a later site is added', () => {
  const later = site('x', '나중 현장', [{ startDate: '2026-12-10', endDate: '2026-12-11' }]);
  const first = site('y', '먼저 현장', [{ startDate: '2026-12-01', endDate: '2026-12-02' }]);
  const sameDayB = site('z2', '나 현장', [{ startDate: '2026-12-10', endDate: '2026-12-10' }]);
  const colours = scheduleSiteColors([later, first, sameDayB]);
  assert.equal(colours.get('y'), SITE_COLORS[0]);
  assert.equal(colours.get('x'), SITE_COLORS[2]);
  assert.equal(colours.get('z2'), SITE_COLORS[1]);
  const withNew = scheduleSiteColors([later, first, sameDayB, site('n', '새 현장', [{ startDate: '2026-12-20', endDate: '2026-12-22' }])]);
  for (const id of ['x', 'y', 'z2']) assert.equal(withNew.get(id), colours.get(id), id);
  assert.equal(withNew.get('n'), SITE_COLORS[3]);
});

test('a month: Sunday weeks, three lanes shown, the rest counted per day', () => {
  const busy = ['가', '나', '다', '라', '마'].map((title, index) => site(`s${index}`, title, [{ startDate: '2026-12-09', endDate: '2026-12-09' }]));
  const weeks = calendarMonth(busy, '2026-12', '2026-12-07');
  assert.deepEqual(weeks.map((week) => week.weekStart), ['2026-11-29', '2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27']);
  const week = weeks[1];
  assert.equal(week.days.length, 7);
  assert.equal(week.days[1].isToday, true);
  assert.equal(week.days[3].entries.length, 5);
  assert.equal(week.bars.length, 3);
  assert.ok(week.bars.every((bar) => bar.lane < 3 && bar.startCol === 3 && bar.endCol === 3));
  assert.deepEqual(week.more, [0, 0, 0, 2, 0, 0, 0]);
  assert.equal(weeks[0].days[0].inMonth, false);
});

test('a run across a weekend boundary splits into the two weeks', () => {
  const weeks = calendarMonth([site('a', '현장', [{ startDate: '2026-12-12', endDate: '2026-12-14' }])], '2026-12', '2026-12-07');
  const [end] = weeks[1].bars;
  const [start] = weeks[2].bars;
  assert.deepEqual([end.startCol, end.endCol, end.startsHere, end.endsHere], [6, 6, true, false]);
  assert.deepEqual([start.startCol, start.endCol, start.startsHere, start.endsHere], [0, 1, false, true]);
  assert.equal(end.task.siteId, 'a');
});

test('이번 주 공사: sites with work Sunday to Saturday of today', () => {
  const sites = [
    site('a', '이번 주', [{ startDate: '2026-12-09', endDate: '2026-12-09' }]),
    site('b', '다음 주', [{ startDate: '2026-12-14', endDate: '2026-12-15' }]),
    site('c', '주말만', [{ startDate: '2026-12-05', endDate: '2026-12-06', skipWeekends: true }]),
    site('d', '두 공정', [
      { startDate: '2026-12-06', endDate: '2026-12-06' },
      { startDate: '2026-12-12', endDate: '2026-12-12' },
    ]),
  ];
  assert.equal(weekSiteCount(sites, '2026-12-07'), 2);
  assert.equal(weekSiteCount([], '2026-12-07'), 0);
});
