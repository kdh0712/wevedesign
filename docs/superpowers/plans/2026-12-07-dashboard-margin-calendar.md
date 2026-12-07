# 업무 현황 마진 그래프·공정 달력 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Under the 업무 현황 summary cards, a fold bar plus a 현장별 마진 chart and an all-sites 공정 달력, for `estimates`/`sales` accounts.

**Architecture:** Two pure modules compute everything (margins, calendar weeks, server-side schedule slimming); one client
file draws it. The server adds three fields to the estimate summaries it already sends and slims the schedules.

**Tech Stack:** Next.js app router (TS), Tailwind, node:test.

**Spec:** `docs/superpowers/specs/2026-12-07-dashboard-margin-calendar-design.md`

## Global Constraints

- Version per site: `pickWorkLineTarget` (newest 최종안, else newest), for both bars and in the tooltip's name.
- 현재 마진 = `workLedgerMoney(...).currentMargin` with 지출 = `executionCostTotal`; null (미작성) when 지출 is 0 or the
  version has no `estimateExecutionCostTotal` (legacy).
- Colours: 예상 `#84b9f3`, 현재 `#1b64be`, negative text `#b42318`; sites use the phone's eight `SITE_COLORS`.
- Fold key `weve-dashboard-insights-folded`; weeks 62px; at most 3 lanes, `+N` for the rest.
- Schedules leave the server only on the `pickScheduleEstimate` version, with `id, name, startDate, endDate,
  durationDays, progress, skipWeekends` and `vendorName` only for `estimates`/`vendors` sessions.
- `page.tsx` keeps its mixed line endings (edit by exact single-occurrence replacements, check `git diff --stat`).

## Review Focus

- A site with versions but none 최종안: the newest version is used and named in the tooltip.
- A version saved before 2026-06-29 (no `estimateExecutionCostTotal`): 예상 from the old fields, 현재 미작성.
- Negative current margin: the bar goes left of zero, red label; axis includes it.
- A 주말 제외 task over a weekend: two runs, no bar on Saturday/Sunday.
- A `sales`-only session: no vendor names in the schedule JSON it receives.

---

### Task 1: Server data

**Files:** `app/lib/dashboard-schedule.ts` (`slimEstimateSchedules`), `app/api/manager/firestore.ts`
(`estimateSummaryFields` + `additionalCostTotal`, `scheduleJson`, `holidaysJson`), `app/api/manager/office/route.ts`
(Sanity projection; every answer goes through `slimEstimateSchedules` after `filterOfficeData`); test
`tests/dashboard-schedule.test.mjs`.

- `slimEstimateSchedules<T extends Record<string, unknown>>(estimates: T[], options: { showVendors: boolean }): T[]`
- [ ] Tests: other versions lose `scheduleJson`/`holidaysJson`; the picked one keeps only the listed task fields;
  `vendorName` only with `showVendors`; invalid JSON → field removed; estimates without a site untouched.

### Task 2: Margin module

**Files:** `app/lib/dashboard-margins.ts`, `tests/dashboard-margins.test.mjs`.

- `estimateMargins(e) → { customerTotal, estimatedCost, estimatedMargin, estimatedRate, expense, additionalCost, currentMargin: number|null, currentRate: number|null, legacy }`
- `marginChartRows(sites, estimates) → MarginRow[]` (`{ siteId, siteTitle, status, estimateId, versionName, figures }`), 시공중 → 계약 → 완료, input order within.
- `marginTotals(rows) → { count, estimated, current, difference }` over rows with a current margin.
- `marginAxis(values) → { min, max, ticks }`, ticks on 100만·200만·500만·1,000만·2,000만·5,000만·1억… steps, ≤ 6 ticks.
- `compactWon(value) → '1,170만' | '−42만' | '8,000원'`.
- [ ] Tests for each, with the Review Focus cases.

### Task 3: Calendar module

**Files:** `app/lib/dashboard-schedule.ts`, `app/lib/mobile-schedule.ts` (export `SITE_COLORS`, moved from
`m/schedule-tab.tsx`), `tests/dashboard-schedule.test.mjs`.

- `siteWorkRuns(sites: MobileSite[]) → SiteRun[]` (`{ siteId, siteTitle, startDate, endDate }`, consecutive work days, union of tasks).
- `scheduleSiteColors(sites) → Map<siteId, colour>` by first work day, ties by title.
- `calendarMonth(sites, month, today, maxLanes = 3) → Array<{ weekStart, days: MonthDay[], bars: CalendarBar<SiteRun>[], more: number[] }>`.
- `weekSiteCount(sites, today) → number` (Sunday-to-Saturday week of today).
- [ ] Tests: runs incl. 주말 제외 and two overlapping tasks; colour stability when a later site is added; lanes capped and `+N`.

### Task 4: UI and wiring

**Files:** `app/manager-weve-7519/dashboard-insights.tsx`; `page.tsx` (`EstimateSummary` + 3 optional fields, import,
render inside the first section when `access.estimates`, `id="dashboard-site-panel"` on the site section);
`m/schedule-tab.tsx` imports `SITE_COLORS`.

- [ ] Fold bar, chart (hover/focus tooltip, click selects and scrolls), calendar (month nav, day window, Esc/outside close).

### Task 5: Mock, rules, verify

- [ ] `scripts/manuals/mock-data.mjs`: summaries get `estimateExecutionCostTotal`/`estimatedMargin*`, 지출 from work lines,
  `scheduleJson`/`holidaysJson`; one more site schedule. `docs/WEVE_WORKING_RULES.md` bullet.
- [ ] `npm test`, `npx tsc --noEmit -p .`, `npm run build`; screen check where possible.
