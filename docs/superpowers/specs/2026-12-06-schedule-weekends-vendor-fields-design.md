# 공정표 주말 제외 · 업무 분야로 업체 고르기 · 협력업체 분야별 목록 — design

Approved in conversation on 2026-12-06 (the three requests, the proposed behaviour, and "기존은 그대로" for schedules made
before this change). Calls marked *(my call)* were not discussed and may be corrected.

## Why

- Picking the 담당 업체 for a 공사 means scrolling every vendor; the vendors whose 업무 분야 is that 공사 should come first.
- The 협력업체 list is one long list; it should be grouped by 업무 분야.
- Crews do not work weekends by default, so a task's days should skip Saturday and Sunday (목요일부터 3일 = 목·금·월),
  with weekend work possible for a task that needs it.

## 1. Weekends

- A task carries `skipWeekends`. True: Saturday and Sunday are not work days for it, like the 지정 휴일. Missing or false:
  the old rule (weekends count). Every task made from now on starts with `skipWeekends: true`; tasks saved before keep
  their dates ("기존은 그대로"), and turning the option off/on in the editor changes them from then on.
- The edit window gets a checkbox **'주말에도 작업'** (= `skipWeekends` false). Dropping a 공사 on, or adding a task from,
  a Saturday or Sunday cell starts it with '주말에도 작업' on, because the weekend was chosen on purpose *(my call)*.
- `durationDays` counts work days. `scheduleTaskEnd(task, holidays)` walks from the start, skipping 지정 휴일 and, for a
  `skipWeekends` task, weekends; the saved `endDate` stays the raw one as today. The old path is unchanged for other tasks.
- Calendar bars of a `skipWeekends` task leave out the weekend cells: weeks run Sunday–Saturday, so `layoutCalendarWeek`
  trims a Sunday start and a Saturday end in each week and drops a week segment that is only weekend. Same bars on the
  PC 공정 달력, the printed 공정표 and the customer progress calendar.
- The staff app's 일정 lists a `skipWeekends` task only on its work days, and counts its 'N일째 / N일' in work days. The
  staff overview now also reads the estimate's 지정 휴일 so its end dates match the PC *(my call: it ignored them before)*.
- The schedule text adds ' (주말 제외)' to a task line whose range contains a Saturday or Sunday and that skips weekends.
- The estimate API keeps the field on save; the customer and staff readers carry it.

## 2. Vendors that match the 공사

- The edit window's 담당 작업자 select shows `<optgroup label="업무 분야가 맞는 업체">` first, then "다른 업체"; any vendor
  can still be picked *(my call)*.
- Match (`app/lib/vendor-service.ts`): spaces ignored; the 업무 분야 is split on `, / · |` and 줄바꿈; a part matches when
  it contains the 공사 name or the 공사 name contains it (목공 ↔ 목공사, 전기 ↔ 전기공사, 도배 ↔ 도배/장판). A part shorter
  than 2 letters only matches exactly *(my call: avoids '공' matching everything)*.

## 3. 협력업체 list by 업무 분야

- The 협력업체 tab's list is grouped by each 업무 분야 part (a vendor with '도배/장판' shows under 도배 and 장판), groups in
  가나다 order with their count, '업무 분야 없음' last, each group foldable (`<details>`, open by default).
- The 업무 분야 field suggests the names already in use (`<datalist>`), so one field does not split into 목공/목공사.

## Not in this change

- Moving existing schedules to the weekend rule; per-day exceptions inside a task; holidays for the whole company.
