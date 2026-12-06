import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  clampMonthKey,
  isTaskWorkDay,
  isWeekendDate,
  layoutCalendarWeek,
  printBarSize,
  savedTaskSkipsWeekends,
  monthKeysBetween,
  monthWeekStarts,
  scheduleSpan,
  scheduleTaskEnd,
  shiftMonthKey,
  sundayOf,
  weekPages,
} from '../app/lib/schedule-calendar.ts';

const task = (id, startDate, endDate) => ({ id, startDate, endDate });
const lanesOf = (layout) => Object.fromEntries(layout.bars.map((bar) => [bar.task.id, bar.lane]));

test('date helpers work on YYYY-MM-DD keys across months and years', () => {
  assert.equal(addDays('2026-10-31', 1), '2026-11-01');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(sundayOf('2026-10-23'), '2026-10-18'); // Friday
  assert.equal(sundayOf('2026-10-18'), '2026-10-18'); // Sunday starts its week
  assert.equal(sundayOf('2026-10-24'), '2026-10-18'); // Saturday ends the week that started on Sunday
  assert.equal(sundayOf('2027-01-01'), '2026-12-27');
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
});

test('scheduleTaskEnd counts the days from the start and moves past holidays like the manager calendar', () => {
  assert.equal(scheduleTaskEnd({ startDate: '2026-10-21', endDate: '2026-10-27', durationDays: 7 }, []), '2026-10-27');
  // One holiday inside the task pushes the end one day; a holiday reached by that push pushes it again.
  assert.equal(scheduleTaskEnd({ startDate: '2026-10-21', endDate: '2026-10-27', durationDays: 7 }, ['2026-10-24']), '2026-10-28');
  assert.equal(scheduleTaskEnd({ startDate: '2026-10-21', endDate: '2026-10-27', durationDays: 7 }, ['2026-10-24', '2026-10-28']), '2026-10-29');
  assert.equal(scheduleTaskEnd({ startDate: '2026-10-21', endDate: '2026-10-27', durationDays: 7 }, ['2026-10-20', '2026-11-30']), '2026-10-27', 'holidays outside the task do not count');
  // Without a duration the saved end date is used; without a start, there is no end.
  assert.equal(scheduleTaskEnd({ startDate: '2026-10-21', endDate: '2026-10-23', durationDays: 0 }, []), '2026-10-23');
  assert.equal(scheduleTaskEnd({ startDate: '', endDate: '', durationDays: 3 }, []), '');
  assert.equal(scheduleTaskEnd({ startDate: 'not a date', endDate: '', durationDays: 3 }, []), '');
});

test('layoutCalendarWeek puts the longest task on top and keeps each task on one lane in the week', () => {
  // The screenshot case: a two-day 욕실 and a one-day 욕실 on the same Friday.
  const short = task('short', '2026-10-16', '2026-10-16');
  const long = task('long', '2026-10-16', '2026-10-17');
  const layout = layoutCalendarWeek([short, long], '2026-10-12');
  assert.deepEqual(lanesOf(layout), { long: 0, short: 1 });
  assert.equal(layout.laneCount, 2);
  const longBar = layout.bars.find((bar) => bar.task.id === 'long');
  assert.deepEqual([longBar.startCol, longBar.endCol, longBar.startsHere, longBar.endsHere], [4, 5, true, true]);
  assert.equal(layout.bars[0].task.id, 'long', 'bars come out top lane first');
});

test('layoutCalendarWeek packs tasks that do not overlap into the same lane', () => {
  const layout = layoutCalendarWeek(
    [task('tile', '2026-10-26', '2026-10-28'), task('paint', '2026-10-29', '2026-10-30'), task('electric', '2026-10-21', '2026-10-27')],
    '2026-10-26',
  );
  // 전기 is the longest (7 days) so it is on top even though only two of its days are in this week.
  assert.deepEqual(lanesOf(layout), { electric: 0, tile: 1, paint: 0 });
  assert.equal(layout.laneCount, 2);
  const electric = layout.bars.find((bar) => bar.task.id === 'electric');
  assert.deepEqual([electric.startCol, electric.endCol, electric.startsHere, electric.endsHere], [0, 1, false, true]);
});

test('layoutCalendarWeek breaks ties by the earlier start, then by the given order', () => {
  const layout = layoutCalendarWeek(
    [task('b', '2026-10-21', '2026-10-22'), task('a', '2026-10-20', '2026-10-21'), task('c', '2026-10-21', '2026-10-22')],
    '2026-10-19',
  );
  assert.deepEqual(layout.bars.map((bar) => bar.task.id), ['a', 'b', 'c']);
  assert.deepEqual(lanesOf(layout), { a: 0, b: 1, c: 2 });
});

test('layoutCalendarWeek clips tasks that cross the week and skips tasks outside it or with broken dates', () => {
  const layout = layoutCalendarWeek(
    [
      task('across', '2026-10-15', '2026-10-28'),
      task('before', '2026-10-01', '2026-10-18'),
      task('after', '2026-10-26', '2026-10-27'),
      task('broken', '2026-10-22', '2026-10-20'),
      task('empty', '', ''),
    ],
    '2026-10-19',
  );
  assert.deepEqual(layout.bars.map((bar) => bar.task.id), ['across']);
  const across = layout.bars[0];
  assert.deepEqual([across.startCol, across.endCol, across.startsHere, across.endsHere], [0, 6, false, false]);
  assert.deepEqual(layoutCalendarWeek([], '2026-10-19'), { bars: [], laneCount: 0 });
});

test('monthWeekStarts lists the Sundays of the weeks that hold the month', () => {
  assert.deepEqual(monthWeekStarts('2026-10'), ['2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18', '2026-10-25']);
  assert.deepEqual(monthWeekStarts('2026-02'), ['2026-02-01', '2026-02-08', '2026-02-15', '2026-02-22']); // 28 days from a Sunday
  assert.equal(monthWeekStarts('2026-08').length, 6); // Saturday the 1st to Monday the 31st
});

test('scheduleSpan finds the first start and the last end; monthKeysBetween lists months up to a limit', () => {
  assert.deepEqual(scheduleSpan([task('a', '2026-10-16', '2026-10-17'), task('b', '2026-11-02', '2026-11-09'), task('x', '', '')]), {
    start: '2026-10-16',
    end: '2026-11-09',
  });
  assert.equal(scheduleSpan([task('x', '', '')]), null);
  assert.deepEqual(monthKeysBetween('2026-11', '2027-01'), ['2026-11', '2026-12', '2027-01']);
  assert.deepEqual(monthKeysBetween('2026-11', '2026-10'), ['2026-11'], 'a reversed range gives the first month');
  assert.equal(monthKeysBetween('2026-01', '2027-12').length, 12, 'never more than a year of pages');
  assert.equal(clampMonthKey('2026-09', '2026-10', '2026-11'), '2026-10');
  assert.equal(clampMonthKey('2026-12', '2026-10', '2026-11'), '2026-11');
  assert.equal(clampMonthKey('2026-10', '2026-10', '2026-11'), '2026-10');
});

test('weekPages splits the weeks from the start week to the last week into pages', () => {
  assert.deepEqual(weekPages('2026-10-19', '2026-11-09', 5), [['2026-10-18', '2026-10-25', '2026-11-01', '2026-11-08']]);
  const pages = weekPages('2026-10-21', '2026-12-01', 5);
  assert.deepEqual(pages.map((page) => page.length), [5, 2]);
  assert.equal(pages[0][0], '2026-10-18', 'the first page starts on the Sunday of the start week');
  assert.equal(pages[1][1], '2026-11-29');
  assert.deepEqual(weekPages('2026-10-21', '2026-10-01', 5), [['2026-10-18']], 'an end before the start gives the start week');
});

test('printBarSize: the printed 공정표 shrinks its bars when the lanes of a sheet would not fit at full size (review finding)', () => {
  assert.equal(printBarSize([2, 3, 1, 2, 2]), 'normal');
  assert.equal(printBarSize([3, 3, 3, 3, 3, 3]), 'compact');
  assert.equal(printBarSize([]), 'normal');
});

// 주말 제외 (spec docs/superpowers/specs/2026-12-06-schedule-weekends-vendor-fields-design.md).
test('isWeekendDate and isTaskWorkDay: a task that skips weekends does not work on Saturday or Sunday', () => {
  assert.equal(isWeekendDate('2026-12-05'), true); // Saturday
  assert.equal(isWeekendDate('2026-12-06'), true); // Sunday
  assert.equal(isWeekendDate('2026-12-07'), false);
  assert.equal(isWeekendDate('nope'), false);
  assert.equal(isTaskWorkDay('2026-12-05', { skipWeekends: true }), false);
  assert.equal(isTaskWorkDay('2026-12-05', { skipWeekends: false }), true);
  assert.equal(isTaskWorkDay('2026-12-05', {}), true);
  assert.equal(isTaskWorkDay('2026-12-07', { skipWeekends: true }), true);
});

test('scheduleTaskEnd skips weekends for a task that skips them, and still skips the 지정 휴일', () => {
  // 목요일부터 3일 = 목·금·월
  assert.equal(scheduleTaskEnd({ startDate: '2026-12-10', durationDays: 3, skipWeekends: true }, []), '2026-12-14');
  assert.equal(scheduleTaskEnd({ startDate: '2026-12-10', durationDays: 3, skipWeekends: true }, ['2026-12-14']), '2026-12-15');
  assert.equal(scheduleTaskEnd({ startDate: '2026-12-10', durationDays: 3, skipWeekends: true }, ['2026-12-12']), '2026-12-14', 'a holiday on a weekend counts once');
  // A start on a weekend counts from the Monday.
  assert.equal(scheduleTaskEnd({ startDate: '2026-12-12', durationDays: 2, skipWeekends: true }, []), '2026-12-15');
  // Weekends count for the other tasks, as before.
  assert.equal(scheduleTaskEnd({ startDate: '2026-12-10', durationDays: 3, skipWeekends: false }, []), '2026-12-12');
  assert.equal(scheduleTaskEnd({ startDate: '2026-12-10', durationDays: 3 }, []), '2026-12-12');
  assert.equal(scheduleTaskEnd({ startDate: '2026-12-10', durationDays: 10, skipWeekends: true }, []), '2026-12-23');
});

const skipping = (id, startDate, endDate) => ({ id, startDate, endDate, skipWeekends: true });
const barsById = (layout) => Object.fromEntries(layout.bars.map((bar) => [bar.task.id, [bar.startCol, bar.endCol, bar.startsHere, bar.endsHere]]));

test('layoutCalendarWeek leaves the weekend cells out of a task that skips weekends', () => {
  // Weeks run Sunday (column 0) to Saturday (column 6).
  assert.deepEqual(barsById(layoutCalendarWeek([skipping('a', '2026-12-10', '2026-12-14')], '2026-12-06')), { a: [4, 5, true, false] });
  assert.deepEqual(barsById(layoutCalendarWeek([skipping('a', '2026-12-10', '2026-12-14')], '2026-12-13')), { a: [1, 1, false, true] });
  assert.deepEqual(barsById(layoutCalendarWeek([task('b', '2026-12-10', '2026-12-14')], '2026-12-06')), { b: [4, 6, true, false] });
});

test('a week where a weekend-skipping task only has weekend days draws no bar for it, and freed cells are shared', () => {
  assert.deepEqual(barsById(layoutCalendarWeek([skipping('a', '2026-12-12', '2026-12-15')], '2026-12-06')), {});
  assert.deepEqual(barsById(layoutCalendarWeek([skipping('a', '2026-12-12', '2026-12-15')], '2026-12-13')), { a: [1, 2, false, true] });
  const layout = layoutCalendarWeek([skipping('a', '2026-12-10', '2026-12-14'), task('s', '2026-12-12', '2026-12-12')], '2026-12-06');
  assert.deepEqual(lanesOf(layout), { a: 0, s: 0 });
  assert.equal(layout.laneCount, 1);
});

test('savedTaskSkipsWeekends: only an explicit flag, or the blank placeholder that has no dates to keep (review finding)', () => {
  assert.equal(savedTaskSkipsWeekends({ name: '목공', startDate: '2026-12-10', skipWeekends: true }), true);
  assert.equal(savedTaskSkipsWeekends({ name: '목공', startDate: '2026-12-10' }), false);
  assert.equal(savedTaskSkipsWeekends({ name: '목공', startDate: '2026-12-10', skipWeekends: false }), false);
  assert.equal(savedTaskSkipsWeekends({ name: '', startDate: '' }), true);
  assert.equal(savedTaskSkipsWeekends({ name: '  ', startDate: '' }), true);
  assert.equal(savedTaskSkipsWeekends({ name: '', startDate: '2026-12-10' }), false);
});
