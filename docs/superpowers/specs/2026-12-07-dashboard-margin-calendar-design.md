# 업무 현황: 현장별 마진 그래프와 공정 달력 — design

Asked for on 2026-12-07 (관리페이지 업무 현황의 'BUSINESS DASHBOARD / 업무 현황' 칸에 마진 그래프와 그 옆 공정 달력).
Decided in conversation: 그래프 범위 "계약·시공중·완료", 달력은 "견적·매출 권한만", "월 달력만", 이어진 막대(목업 B),
for the height "둘 다 넣기" (높이 줄이기 + 접기 버튼), and the chart's version "최신 최종안 기준". Mockups: `.superpowers/mockups/dashboard-margin-calendar-mockup.html`
(B vs A) and `-v2.html` (the approved compact one; not committed). Calls marked *(my call)* were not discussed.

## Why

The 대표 wants to see, on the first screen, whether each site is keeping the margin its estimate promised (예상 마진 vs the
현재 마진 the 실행 내역서 shows), and what every site is doing this month, without opening each site's 견적 작업 page.
The page must not get much longer: the 업무 현황 tab is also the screen for 상담 and 현장 below.

## Goals

- **현장별 마진** (left): one row per site, two horizontal bars — 예상 마진 and 현재 마진 — from the same figures the
  견적 작업 page's cards show.
- **공정 달력** (right): one month of every site's 공정 일정, bars like the PC 공정 달력, colours like the phone's 일정 tab.
- Both fit a fixed, compact height, and fold into one line.

## Non-goals

- No new Firestore reads, no new API.
- No editing from the dashboard (the calendar and the chart only show and select).
- No week/list view (the phone's 목록) and no period filter for the chart.
- The phone's 일정 tab and the 견적 작업 page do not change.

## Anti-goals

- A 현재 마진 that differs from the 견적 작업 page's for the same version.
- Money shown to an account without the `estimates`/`sales` permission.
- An 업무 현황 칸 that pushes 상담·현장 off the first screen.

## Approaches

Where the calendar's schedules come from (the margin figures are already in the dashboard's estimate summaries):

1. **Three more fields on the estimate summaries the dashboard already reads** — `scheduleJson`, `holidaysJson`,
   `additionalCostTotal`. Firestore bills per document, so the read count stays the same; the answer gets a little
   larger (one slimmed schedule per site, see Data). Only accounts that receive estimate
   summaries (`estimates` or `sales`) see the calendar. **Chosen** ("견적·매출 권한만").
2. A separate schedule read like the phone's overview (`siteEstimates` with a field mask): would let `sites`-only
   accounts see it, but costs up to 300 document reads each time the dashboard opens. Rejected.
3. A copy of the schedule on each site document: no extra reads, but a new write path and a backfill. Too much for this.

The calendar's look: **B, one continuous bar per site with its name** (the PC 공정 달력's `layoutCalendarWeek`), chosen over
A, the phone's short per-day bars without names. The height: **fixed compact height + the day's work in a small window +
a 접기 button**, chosen over a day list growing under the calendar (the first mockup, about 860px taller).

## What

### Where and who

- Inside the existing top section of `DashboardOverview` (`app/manager-weve-7519/page.tsx`), under the title and the three
  `SummaryMetric` cards, only when `access.estimates` (`estimates` or `sales`). Without it the section is exactly as today.
- Order inside: a **fold bar** (one summary line + 접기 button), then a two-column grid — 현장별 마진 left, 공정 달력 right —
  from the `xl` breakpoint; below it the two stack.

### Fold bar

- Summary line, always shown: `지출을 적은 N곳 · 예상 마진 A → 현재 마진 B (±차이) · 이번 주 공사 M곳`.
  - N, A, B: the chart's sites whose 현재 마진 is known (not 미작성); A and B are the sums of their 예상 and 현재 마진;
    the difference is red when negative. No such site: `지출을 적은 현장 없음`.
  - M: the calendar's sites with work on any day of this week (Sunday to Saturday, Seoul date).
- Button `접기 ▲` / `그래프·달력 펼치기 ▼`. Folded hides the grid; the line stays. The state is remembered per computer in
  `localStorage` (`weve-dashboard-insights-folded`), unfolded by default. *(my call: key name)*

### 현장별 마진 (chart)

- **Sites:** status 시공중, 계약 or 완료 with an estimate, ordered 시공중 → 계약 → 완료; within a status, the order of
  `officeData.sites` (newest first).
- **Version:** the newest 최종안, else the newest version ("최신 최종안 기준", decided 2026-12-07) — `pickWorkLineTarget`
  (`app/lib/estimate-work-lines.ts`, skips deleted versions), the same version the phone's schedule and work lines use,
  so the chart and the calendar show one version per site. Both bars come from it, and the tooltip names it
  (its `versionLabel`, else the type: 초안 / 수정안 / 최종안 / 변경견적). The 견적 예상 card above still adds up the 매출 기준 버전, so for
  a site whose 매출 기준 버전 is not its newest 최종안 the two can differ; the tooltip's version name shows which one the
  chart used.
- **Figures** (a pure module, below), the same as the 견적 작업 cards:
  - 견적 금액 = `customerEstimateTotal`.
  - 예상 마진 = 견적 금액 − 견적 예상원가 (`estimateExecutionCostTotal`).
  - 현재 마진 = 견적 금액 − 지출 (`executionCostTotal`) − 추가 비용 (`additionalCostTotal`), worked out by
    `workLedgerMoney` itself; **미작성** while 지출 is 0 (the same rule as the card).
  - Rates as on the cards: round(마진 ÷ 견적 금액 × 1000) / 10, 0 for a 0 견적 금액.
  - A version saved before 2026-06-29 has no `estimateExecutionCostTotal`: its 예상 figures fall back the way
    `estimatedCostOf`/`estimatedMarginOf` do, and its 현재 마진 is 미작성 (its old `executionCostTotal` was the estimate's cost,
    not a 지출). *(my call)*
- **Drawing:** one horizontal axis from min(0, smallest value) to the largest value, with round ticks in 만원
  (0 / 500만 / 1,000만 …) and hairline gridlines; per row the site name (one line, ellipsis), a status chip and
  `견적 N만`, then the 예상 bar (light blue `#84b9f3`) over the 현재 bar (dark blue `#1b64be`), 10px each, 4px rounded at the
  value end, value label at the tip in 만원 (`1,170만`; under 1만원 in 원). A negative margin draws left of the zero line
  with a red (`#b42318`) `−42만`. 미작성 shows the grey text `미작성` instead of the 현재 bar. Legend above (예상 마진,
  현재 마진). The two blues passed the dataviz palette check (CVD ΔE 26, normal ΔE 27); the light one is under 3:1
  contrast, which the always-visible value labels cover.
- **Hover:** a small dark tooltip with 견적 금액, 견적 예상원가, 예상 마진 (율), 지출 합계 (없음), 추가 비용, 현재 마진 (율 or
  미작성).
- **Click:** selects the site in '현장별 바로 보기' (`onSelectSite`) and scrolls that panel into view. *(my call)*
- **Height:** the chart column takes the calendar's height and scrolls inside (axis row sticky); stacked (below `xl`) it is
  at most about 360px tall.
- No site: `계약·시공중·완료 현장의 견적이 없습니다.`

### 공정 달력

- **Sites and tasks:** exactly the phone's 일정 data, built in the browser from the dashboard's own lists with
  `buildMobileSites({ sites, estimates, today, showVendors: true })` (`app/lib/mobile-overview.ts`): the listed sites (not
  완료·보류, not trashed), each site's schedule version (`pickScheduleEstimate`: newest 최종안, else newest), task ends past
  the 지정 휴일 and, for a 주말 제외 task, past weekends (`scheduleTaskEnd`), states with 지연. *(my call: the phone's site
  rule, so both show the same sites)*
- **Month:** Sunday-first weeks of one month (`monthWeekStarts`, `CALENDAR_WEEKDAYS`, 토·일 red), `‹` / `›` and
  `이번 달로` (shown only away from this month); starts on this month (Seoul date).
- **Bars:** one bar per site per run of consecutive work days (a 주말 제외 task's weekend days are not work days, as on the
  phone; the union of a site's tasks), laid out per week with `layoutCalendarWeek` (longest on top, shared lanes), at most
  **3 lanes**; a day with more sites than shown gets a small `+N` beside its date. The bar shows the site title (ellipsis),
  is 12px tall, square where it continues into the next/previous week, and is faded on days outside the month.
- **Colours:** the phone's eight site colours (moved to `app/lib/mobile-schedule.ts` and shared), given by each site's
  first work day (earliest first, ties by title), so a newly added site does not repaint the others and sites that work
  at the same time get different colours. *(my call)*
- **Day window:** clicking a day opens a small window by that day (under it in the upper half of the month, above it in
  the lower half) listing that day's entries exactly as the phone's day list: colour dot, `현장 · 공정` (지연 in orange with
  `(지연)`), then `n/m일 · 시작 · 마감 · 업체`; `일정 없음` when empty. It closes with ✕, Esc, a click elsewhere, or a month
  change. Clicking an entry selects that site in '현장별 바로 보기' like the chart. Today's date is a dark circle.
- **Height:** each week is a fixed 62px (date row + 3 lanes), so the whole calendar is about 340–400px.

### Data (server)

- `estimateSummaryFields` in `app/api/manager/firestore.ts` and the `estimates` projection of the Sanity query in
  `app/api/manager/office/route.ts` add `additionalCostTotal`, `scheduleJson`, `holidaysJson`. The permission filter
  (`filterOfficeData`: estimates need `estimates` or `sales`) and the change-marker refresh are unchanged.
- **The schedules are slimmed before they leave the server** *(my call, after the builder check: a Vercel function answer
  must stay under 4.5 MB and `linesJson` is already large)*: only the version the calendar uses for each site
  (`pickScheduleEstimate`) keeps `scheduleJson`/`holidaysJson`; every other version loses both. The kept schedule holds
  only `id`, `name`, `startDate`, `endDate`, `durationDays`, `progress`, `skipWeekends` and `vendorName` — never
  `vendorPhone`, memos or colours. `vendorName` stays only for a session with `estimates` or `vendors` (the phone's rule);
  a `sales`-only account sees no 업체 in the day window. One pure function (`slimEstimateSchedules`) does this for the
  Firestore and the Sanity reads alike.
- `EstimateSummary` in `page.tsx` gets the three optional fields.

## How

- `app/lib/dashboard-margins.ts` (pure, relative `.ts` imports): `estimateMargins(estimate)` → the figures above (uses
  `workLedgerMoney` from `estimate-work-lines.ts`); `marginChartRows(sites, estimateBySite)` → filtered, ordered rows;
  `marginTotals(rows)`; `marginAxis(values)` → domain and round 만원 ticks; `compactWon(value)`.
- `app/lib/dashboard-schedule.ts` (pure): `siteWorkRuns(sites)` → per-site runs of work days; `scheduleSiteColors(sites)`;
  `calendarMonth(sites, month, today, maxLanes)` → per week: its days (entries from `buildMonthSchedule`), the shown bars
  and the `+N` per column; `weekSiteCount(sites, today)`.
- `app/manager-weve-7519/dashboard-insights.tsx` ('use client'): `DashboardInsights` (fold bar + grid),
  `DashboardMarginChart`, `DashboardScheduleCalendar`. `DashboardOverview` renders it and passes `officeData` and
  `onSelectSite`; the chart picks each site's version itself with `pickWorkLineTarget`.
- Tests (node:test): `tests/dashboard-margins.test.mjs`, `tests/dashboard-schedule.test.mjs` — the card formula incl.
  미작성, negative, additional cost and legacy versions; row filter/order; totals; ticks; runs incl. 주말 제외 and holidays;
  lanes and `+N`; colours stable when a site is added.
- `docs/WEVE_WORKING_RULES.md`: a bullet for the two panels (scope, version, formula, permission, fold, colours) and the
  estimate summary's new fields.
- `scripts/manuals/mock-data.mjs`: the office estimates get the new fields (and schedules) so the local mock and the PDF
  설명서 show the panels. Whether to rebuild the 설명서 (`npm run manuals`) is asked after the change.
- `page.tsx` keeps its line endings; the diff stays limited to the type, the prop and the render (`git diff --stat`).

## Left to the builder

- Exact Tailwind classes, the tooltip and day-window markup, keyboard focus details, and test case names.
- How the chart column takes the calendar's height (e.g. `contain: size` at `xl`).
