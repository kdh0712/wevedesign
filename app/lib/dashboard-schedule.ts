// 업무 현황 공정 달력 (spec docs/superpowers/specs/2026-12-07-dashboard-margin-calendar-design.md).
import type { MobileSite } from './mobile-overview.ts';
import { SITE_COLORS, buildMonthSchedule, buildWeekSchedule, type MonthDay } from './mobile-schedule.ts';
import { addDays, isDateKey, isTaskWorkDay, layoutCalendarWeek, monthWeekStarts, sundayOf, type CalendarBar } from './schedule-calendar.ts';
import { pickScheduleEstimate } from './site-progress.ts';
import { isActiveEstimate } from './site-estimate-trash.ts';

// The fields a calendar task needs; vendor names only for accounts that may see estimates or vendors.
const TASK_FIELDS = ['id', 'name', 'startDate', 'endDate', 'durationDays', 'progress', 'skipWeekends'];

const readList = (value: unknown): unknown[] | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
};

const slimTasks = (scheduleJson: unknown, showVendors: boolean): string | null => {
  const tasks = readList(scheduleJson);
  if (!tasks) return null;
  const fields = showVendors ? [...TASK_FIELDS, 'vendorName'] : TASK_FIELDS;
  return JSON.stringify(
    tasks
      .filter((task): task is Record<string, unknown> => typeof task === 'object' && task !== null)
      .map((task) => Object.fromEntries(fields.filter((field) => field in task).map((field) => [field, task[field]]))),
  );
};

const slimHolidays = (holidaysJson: unknown): string | null => {
  const days = readList(holidaysJson);
  return days ? JSON.stringify(days.filter((day) => typeof day === 'string')) : null;
};

// The office answer's estimate summaries carry 공정표 and 휴일 only on the version each site's schedule is read from
// (the phone's rule, pickScheduleEstimate), and only the task fields above. Every other version loses both.
export function slimEstimateSchedules<T extends Record<string, unknown>>(estimates: readonly T[], options: { showVendors: boolean }): T[] {
  const bySite = new Map<string, Array<T & { versionType?: string; updatedAt?: string; createdAt?: string }>>();
  for (const estimate of estimates) {
    const siteId = typeof estimate.siteId === 'string' ? estimate.siteId : '';
    if (!siteId || !isActiveEstimate(estimate)) continue;
    bySite.set(siteId, [...(bySite.get(siteId) || []), estimate as T & { versionType?: string }]);
  }
  const picked = new Set<T>();
  for (const list of bySite.values()) {
    const chosen = pickScheduleEstimate(list);
    if (chosen) picked.add(chosen);
  }
  return estimates.map((estimate) => {
    if (!('scheduleJson' in estimate) && !('holidaysJson' in estimate)) return estimate;
    const { scheduleJson, holidaysJson, ...rest } = estimate;
    if (!picked.has(estimate)) return rest as unknown as T;
    const schedule = slimTasks(scheduleJson, options.showVendors);
    const holidays = slimHolidays(holidaysJson);
    return { ...rest, ...(schedule ? { scheduleJson: schedule } : {}), ...(holidays ? { holidaysJson: holidays } : {}) } as unknown as T;
  });
}

// A site's 공사 days on the calendar: every day any of its tasks works (a 주말 제외 task skips Saturday and Sunday), as runs
// of days in a row, so one bar covers a stretch and a gap (a weekend off, a pause between tasks) breaks it.
export type SiteRun = { siteId: string; siteTitle: string; startDate: string; endDate: string };

// A task longer than ten years is a typo; its days are not walked one by one.
const MAX_TASK_DAYS = 3660;

function siteWorkDays(site: MobileSite): string[] {
  const days = new Set<string>();
  for (const task of site.schedule?.tasks || []) {
    if (!isDateKey(task.startDate) || !isDateKey(task.endDate) || task.endDate < task.startDate) continue;
    for (let day = task.startDate, count = 0; day && day <= task.endDate && count < MAX_TASK_DAYS; day = addDays(day, 1), count += 1) {
      if (isTaskWorkDay(day, task)) days.add(day);
    }
  }
  return [...days].sort();
}

export function siteWorkRuns(sites: readonly MobileSite[]): SiteRun[] {
  const runs: SiteRun[] = [];
  for (const site of sites) {
    let run: SiteRun | null = null;
    for (const day of siteWorkDays(site)) {
      if (run && addDays(run.endDate, 1) === day) {
        run.endDate = day;
        continue;
      }
      run = { siteId: site.id, siteTitle: site.title, startDate: day, endDate: day };
      runs.push(run);
    }
  }
  return runs;
}

// The calendar's colour per site: in the order sites start work (then by name), the phone's eight colours in turn. A
// site added later starts later, so the colours already on screen stay.
export function scheduleSiteColors(sites: readonly MobileSite[]): Map<string, string> {
  const starts = sites
    .map((site) => ({ site, first: siteWorkDays(site)[0] || '' }))
    .filter((item) => item.first)
    .sort((a, b) => a.first.localeCompare(b.first) || a.site.title.localeCompare(b.site.title, 'ko'));
  return new Map(starts.map((item, index) => [item.site.id, SITE_COLORS[index % SITE_COLORS.length]]));
}

export type CalendarWeek = {
  weekStart: string;
  // The seven days (Sunday to Saturday) with the phone's entries for the day window.
  days: MonthDay[];
  // The site bars in the first maxLanes lanes.
  bars: CalendarBar<SiteRun>[];
  // Per column, how many sites work that day beyond the bars shown ('+N').
  more: number[];
};

export function calendarMonth(sites: MobileSite[], month: string, today: string, maxLanes = 3): CalendarWeek[] {
  const runs = siteWorkRuns(sites);
  const weeks = buildMonthSchedule(sites, month, today, maxLanes);
  return monthWeekStarts(month).map((weekStart, index) => {
    const { bars } = layoutCalendarWeek(runs, weekStart);
    const hidden = bars.filter((bar) => bar.lane >= maxLanes);
    return {
      weekStart,
      days: weeks[index] || [],
      bars: bars.filter((bar) => bar.lane < maxLanes),
      more: Array.from({ length: 7 }, (_, column) => hidden.filter((bar) => bar.startCol <= column && column <= bar.endCol).length),
    };
  });
}

// 이번 주 공사: how many sites work on any day of today's week (Sunday to Saturday).
export function weekSiteCount(sites: MobileSite[], today: string): number {
  const days = buildWeekSchedule(sites, sundayOf(today), today);
  return new Set(days.flatMap((day) => day.entries.map((entry) => entry.siteId))).size;
}
