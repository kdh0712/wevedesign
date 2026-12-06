// Calendar rules for the construction schedule (공정 일정). Pure functions only, so the manager calendar, its printed
// 공정표 and the customer progress page draw the same bars from the same dates.
// Dates are YYYY-MM-DD keys and months YYYY-MM keys; the math runs in UTC so the time zone never shifts a day.

const DAY_MS = 24 * 60 * 60 * 1000;

function dayNumber(key: string): number | null {
  const text = String(key ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const ms = Date.parse(`${text}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== text) return null;
  return Math.round(ms / DAY_MS);
}

function keyOf(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function isDateKey(value: string): boolean {
  return dayNumber(value) !== null;
}

export function addDays(key: string, days: number): string {
  const day = dayNumber(key);
  return day === null ? '' : keyOf(day + days);
}

// The Sunday of the week that holds the date (calendar weeks run Sunday to Saturday).
export function sundayOf(key: string): string {
  const day = dayNumber(key);
  if (day === null) return '';
  return keyOf(day - new Date(day * DAY_MS).getUTCDay());
}

// The weekday heads of a calendar week, Sunday first; 일 (index 0) and 토 (index 6) are the weekend, drawn in red.
export const CALENDAR_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;
export const isWeekendColumn = (index: number) => index === 0 || index === 6;

export function shiftMonthKey(monthKey: string, offset: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return date.toISOString().slice(0, 7);
}

export function clampMonthKey(monthKey: string, from: string, to: string): string {
  return monthKey < from ? from : monthKey > to ? to : monthKey;
}

// Every month from `from` to `to`, at most `limit` of them (a reversed range gives `from` alone).
export function monthKeysBetween(from: string, to: string, limit = 12): string[] {
  const months = [from];
  while (months.length < limit && months[months.length - 1] < to) months.push(shiftMonthKey(months[months.length - 1], 1));
  return months;
}

// The Sundays of the weeks that hold any day of the month (4 to 6 weeks).
export function monthWeekStarts(monthKey: string): string[] {
  const first = `${monthKey}-01`;
  const last = addDays(`${shiftMonthKey(monthKey, 1)}-01`, -1);
  const weeks: string[] = [];
  for (let week = sundayOf(first); week && week <= last; week = addDays(week, 7)) weeks.push(week);
  return weeks;
}

// The weeks from the week of `from` to the week of `to`, split into pages of `weeksPerPage` weeks.
export function weekPages(from: string, to: string, weeksPerPage = 5): string[][] {
  const first = sundayOf(from);
  if (!first) return [];
  const last = sundayOf(to > from ? to : from);
  const pages: string[][] = [];
  for (let week = first; week <= last; week = addDays(week, 7)) {
    if (pages.length === 0 || pages[pages.length - 1].length >= weeksPerPage) pages.push([]);
    pages[pages.length - 1].push(week);
  }
  return pages;
}

// 주말 제외 (spec docs/superpowers/specs/2026-12-06-schedule-weekends-vendor-fields-design.md): a task with skipWeekends does
// not work on Saturday or Sunday; tasks saved before the option existed (no flag) keep counting weekends.
export function isWeekendDate(key: string): boolean {
  const day = dayNumber(key);
  if (day === null) return false;
  const weekday = new Date(day * DAY_MS).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function isTaskWorkDay(key: string, task: { skipWeekends?: boolean }): boolean {
  return !(task.skipWeekends === true && isWeekendDate(key));
}

// The flag of a task read back from a saved 공정표: only an explicit true, so a task saved before the option existed keeps
// counting weekends ("기존은 그대로"). The blank placeholder row (no name, no start) has no dates to keep and is filled in
// as a new task, so it takes the new default (review finding).
export function savedTaskSkipsWeekends(task: { name?: string; startDate?: string; skipWeekends?: boolean }): boolean {
  return task.skipWeekends === true || (!String(task.name || '').trim() && !String(task.startDate || '').trim());
}

// For a task that skips weekends: walk from the start, counting only days that are neither a weekend nor a 지정 휴일.
function workDaysEnd(start: string, duration: number, holidays: Set<string>): string {
  const first = dayNumber(start);
  if (first === null) return '';
  let day = first;
  let counted = 0;
  for (;;) {
    const key = keyOf(day);
    if (!isWeekendDate(key) && !holidays.has(key)) counted += 1;
    if (counted >= duration) return key;
    day += 1;
  }
}

// The last day of a task, as the manager calendar shows it: durationDays days from the start, moved one day later for every
// holiday that falls inside (and again for a holiday that the move reaches). Without a duration the saved end date is used.
// A task with skipWeekends also passes over Saturdays and Sundays.
export function scheduleTaskEnd(
  task: { startDate?: string; endDate?: string; durationDays?: number; skipWeekends?: boolean },
  holidays: Iterable<string>,
): string {
  const start = task.startDate || task.endDate || '';
  if (!isDateKey(start)) return '';
  const duration = Number(task.durationDays);
  if (task.skipWeekends === true && duration) return workDaysEnd(start, Math.max(1, Math.round(duration)), new Set(holidays));
  const rawEnd = duration ? addDays(start, Math.max(1, Math.round(duration)) - 1) : task.endDate || start;
  if (!isDateKey(rawEnd)) return '';
  const holidayList = Array.from(holidays);
  let end = rawEnd;
  let previous = '';
  while (end !== previous) {
    previous = end;
    const count = holidayList.filter((date) => date >= start && date <= end).length;
    end = addDays(rawEnd, count);
  }
  return end;
}

// The first start and the last end of the tasks that have real dates.
export function scheduleSpan(tasks: ReadonlyArray<{ startDate: string; endDate: string }>): { start: string; end: string } | null {
  const dated = tasks.filter((task) => isDateKey(task.startDate) && isDateKey(task.endDate) && task.startDate <= task.endDate);
  if (dated.length === 0) return null;
  return {
    start: dated.reduce((min, task) => (task.startDate < min ? task.startDate : min), dated[0].startDate),
    end: dated.reduce((max, task) => (task.endDate > max ? task.endDate : max), dated[0].endDate),
  };
}

export type CalendarBar<T> = {
  task: T;
  // Columns 0 (Sunday) to 6 (Saturday) that the bar covers in this week.
  startCol: number;
  endCol: number;
  lane: number;
  // false when the task began in an earlier week / goes on into a later week.
  startsHere: boolean;
  endsHere: boolean;
};

// Bars for one week (weekStart is a Sunday). endDate must already be the shown last day (see scheduleTaskEnd).
// The longest task takes the top lane, then the earlier start, then the given order; each task takes the first lane that is
// free for all of its days, so tasks that do not overlap share a lane. A task with skipWeekends leaves out the weekend
// cells: they are the first and last columns, so its bar is trimmed there, and a week with only its weekend days has none.
export function layoutCalendarWeek<T extends { startDate: string; endDate: string; skipWeekends?: boolean }>(
  tasks: readonly T[],
  weekStart: string,
): { bars: CalendarBar<T>[]; laneCount: number } {
  const weekFirst = dayNumber(weekStart);
  if (weekFirst === null) return { bars: [], laneCount: 0 };
  const weekLast = weekFirst + 6;

  const inWeek = tasks
    .map((task) => ({ task, start: dayNumber(task.startDate), end: dayNumber(task.endDate) }))
    .filter((item): item is { task: T; start: number; end: number } => item.start !== null && item.end !== null && item.start <= item.end)
    .filter((item) => item.start <= weekLast && item.end >= weekFirst)
    .map((item) => {
      let startCol = Math.max(item.start, weekFirst) - weekFirst;
      let endCol = Math.min(item.end, weekLast) - weekFirst;
      if (item.task.skipWeekends === true) {
        if (startCol === 0) startCol = 1;
        if (endCol === 6) endCol = 5;
      }
      return { ...item, startCol, endCol };
    })
    .filter((item) => item.startCol <= item.endCol)
    .sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);

  const lanes: Array<Array<[number, number]>> = [];
  const bars = inWeek.map(({ task, start, end, startCol, endCol }) => {
    let lane = lanes.findIndex((used) => used.every(([from, to]) => endCol < from || startCol > to));
    if (lane < 0) {
      lane = lanes.length;
      lanes.push([]);
    }
    lanes[lane].push([startCol, endCol]);
    return { task, startCol, endCol, lane, startsHere: start >= weekFirst, endsHere: end <= weekLast };
  });

  bars.sort((a, b) => a.lane - b.lane || a.startCol - b.startCol);
  return { bars, laneCount: lanes.length };
}

// The printed 공정표's bars: full size (a 22px bar and its margins, 26px a lane) when every week of a sheet fits the about
// 520px an A4 landscape page leaves under the head and the weekday row, else compact (18px a lane), so a busy sheet does
// not run off the page. Each week also has its 24px date row.
const PRINT_WEEKS_HEIGHT = 520;
const PRINT_DATE_ROW = 24;
const PRINT_LANE = 26;
export function printBarSize(laneCounts: readonly number[]): 'normal' | 'compact' {
  const needed = laneCounts.reduce((sum, lanes) => sum + PRINT_DATE_ROW + lanes * PRINT_LANE, 0);
  return needed > PRINT_WEEKS_HEIGHT ? 'compact' : 'normal';
}
