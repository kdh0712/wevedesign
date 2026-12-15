# 알림 아이콘과 공정표에 따른 현장 상태 자동 변경 — design

Asked for by the 대표 on 2026-12-15, with a marked-up screenshot of the manager header: move '사용 설명서' next to the title
'사무업무 통합 콘솔', put a notification icon where it was with the count of 처리되지 않은 알림, and let the 공정표 drive the site
status: when a 계약 site reaches its 공사 시작일 it becomes 시공중 with a notification, and when its 공사 일정 ends a notification
asks whether it is finished, and 확인 makes it 완료. Screen approved from a mockup (header with the bell, the open panel with
three open and two handled notifications). Decisions below marked *(대표)* were the 대표's; the rest are my calls, marked
*(my call)* where a builder might otherwise wonder.

## Why

Staff change site status by hand, so 계약 sites stay 계약 after work starts and 시공중 sites stay 시공중 after it ends; the
dashboard, the 현장 폴더 (진행중), the staff app's 시공중 list and the margin chart all read that status. The 공정표 already
knows the dates. The bell gathers what needs a person (is it finished?) in one place that cannot be missed.

## Goals

- Header: '사용 설명서' sits right after the h1 '사무업무 통합 콘솔' on the same line; the bell takes its old place between
  '갱신 …' and '로그아웃'. *(대표)*
- The bell shows the number of open notifications as a red badge (none when 0) and opens a panel. *(대표, approved mockup)*
- A 계약 site whose 공사 시작일 has come becomes 시공중 automatically, with a '공사 시작' notification. *(대표)*
- A 시공중 site whose 공사 마지막 날 has passed gets a '완료 확인' notification asking whether the work is finished;
  '완료로 변경' makes it 완료. *(대표)*
- One shared list for the office: a notification handled by anyone is handled for everyone. *(대표: '다 같이 하나로')*

## Non-goals

- No phone push and no 알림톡/문자 for these notifications (can be added later). *(approved with the design)*
- No other kinds of notification (consultations, sales, …) in this change; the store and panel are built so a new kind is a
  new `kind` value, nothing more.
- No per-person read state.
- The staff phone app gets no bell in this change.

## Anti-goals

- A status must never flip back and forth: once the automation has moved a site for a given 시작일, staff may set it back by
  hand and it stays where they put it.
- No notification floods: one notification per site per 시작일 and per 마지막 날, however often the check runs.
- Never touch a site in the 휴지통, or one that is 보류 or 완료.

## Definitions

- **The 공정표 of a site**: the same one the staff app and the dashboard calendar use: the site's active estimate versions,
  `pickScheduleEstimate` (newest 최종안, else newest version), its `scheduleJson` and `holidaysJson`.
- **공사 시작일 / 공사 마지막 날**: `schedule.startDate` / `schedule.endDate` of `buildMobileSites` (`app/lib/mobile-overview.ts`):
  the first task start and the last task end, each end walked past 지정 휴일 and, for 주말 제외 tasks, weekends — the dates staff
  see on the phone. A site without a dated task has neither and is never touched.
- **Today**: `todayInSeoul()` (`app/lib/site-progress.ts`).
- **The site has started**: `startDate <= today`. **The work has ended**: `endDate < today` (the day after the last day).

## Rules

### 공사 시작 (start)

For every site that is not deleted, has status exactly '계약', has a 공사 시작일 with `startDate <= today`, and whose
`autoStartedFor` is not that `startDate`:

1. Set its status to '시공중' and `autoStartedFor = startDate` (one masked write; stamp `updatedAt` as an office save does so
   the PC and phone lists refresh).
2. Create notification `site-start-<siteId>-<startDate>`: kind 'start', open.

`autoStartedFor` is a new server-written site field (add it to `SERVER_WRITTEN_SITE_FIELDS` in `_site-fields.ts`), so a
staff save never writes it and the 'set it back by hand' rule holds: the site keeps `autoStartedFor = startDate` and is not
moved again. If the 공정표 moves the 시작일, `autoStartedFor` no longer matches and the new date can move it once more.
A site whose start date is already past when this ships is moved on the first run (the 대표 was told several may come at
once).

### 완료 확인 (finish)

For every site that is not deleted, has status exactly '시공중' and a 공사 마지막 날 with `endDate < today`:
create notification `site-finish-<siteId>-<endDate>` (kind 'finish', open) unless it already exists.

A site that was 계약 with both dates in the past is moved to 시공중 and asked in the same run.

Buttons on an open 'finish' notification:

- **완료로 변경**: sets the site to '완료' (masked write, `updatedAt` stamped) and, exactly like an office save into 완료, closes
  the customer progress link when it was on (`shouldCloseLinkOnSave`, `saveSiteProgressFields(siteId, { progressEnabled:
  false })`; a failure there is logged, not shown). The notification becomes done with action 'complete'. If the site is
  no longer 시공중 when the button is pressed (someone changed it meanwhile), the status is not touched and the
  notification is closed with a note '이미 <status>' *(my call)*.
- **아직이에요**: the notification becomes 'later' with `askAgainOn = today + 3 days`; it shows among the handled ones
  ('아직이에요 · <name> · <date>'). On or after `askAgainOn`, if the site is still 시공중 with the same `endDate`, the check
  reopens it (open again, `createdAt` now, `asked` + 1, shown as '완료 확인 · 다시 물어봄'). *(approved with the design)*

The check also closes, without a person, an open or 'later' finish notification whose site is no longer 시공중 (someone set
it by hand; note '이미 <status>'), is deleted, or whose 공사 마지막 날 moved (note '공정표가 바뀜'); a new one comes when the new
date passes. *(my call: a stale question must not stay in the count)*

### A site form opened before the change *(my call, from the builder check)*

The 고객·현장 tab's site form (`customer-site-form.tsx`) copies the site when it opens and sends `status` with every save,
and the office save merges it over the stored site with no version check. So a form left open on a 계약 site overnight would,
on its next save of any field, put 계약 back after the automation moved it — and `autoStartedFor` would keep it there for
good; the same would undo '완료로 변경'. To stop that, the form remembers the status it opened with and, when editing, sends
`status` only if the person changed it in the form; otherwise the stored status stays. A new site still sends its status.
(It is the only place that saves a site's status; the 견적 작업 현장 정보 popup already sends only changed fields.)

### 공사 시작 notification buttons

- **확인**: done with action 'ack'. Nothing else changes.

### Both kinds

- **현장 보기**: closes the panel and selects the site in 업무 현황's 현장별 바로 보기 (the same `onSelectSite` the dashboard
  chart uses, switching to the dashboard tab first). It does not handle the notification. *(my call)*
- 'Handled by' is the session's `name`; handled time is stored as ISO and shown as M/D.

## Store

Firestore collection `managerNotifications` (Firestore only, like 일정 문자; with Firestore not configured the bell shows no
count and the check does nothing). One document per notification, id as above (deterministic, so creating twice is
harmless: create with `exists: false` precondition, or read-then-skip):

```
{ kind: 'start' | 'finish', siteId, siteTitle, date /* the startDate or endDate */, createdAt,
  state: 'open' | 'done' | 'later', asked /* finish: 1, 2, … */, askAgainOn?, doneAt?, doneBy?, doneAction? /* ack | complete | later | auto */, note? }
```

`siteTitle` is copied at creation so the list reads without the site; the panel shows the live title when the site is in the
office data *(my call)*. Handled notifications older than 30 days are deleted by the check. Writes to this collection do not
bump the office change markers.

## Where the check runs

- `POST /api/cron/site-status`, authorized exactly like `/api/cron/kakao-bizform` (`CRON_SECRET`, `isCronAuthorized`), runs
  the start and finish rules over all sites and their estimates (read with the summary select used by the office list, plus
  `scheduleJson`/`holidaysJson`) and returns counts.
- `.github/workflows/site-status.yml`, every 10 minutes, the same shape as `kakao-bizform-sync.yml` (same secrets). So a 시작일
  is acted on within about 10 minutes after midnight (KST), whether or not anyone has the console open. *(my call; Vercel
  Hobby allows only daily crons, which is why the project already uses GitHub Actions)*
- The decision logic is a pure function in `app/lib/site-status-alerts.ts` (sites with their dates and `autoStartedFor`, the
  existing notifications, today → the writes to make), tested with Node tests like the other `app/lib` rules.

## API for the bell

`/api/manager/notifications`, `sites` permission (the admin has all):

- `GET` → `{ open: Notification[], handled: Notification[] }`: open (state 'open') newest first; handled ('done' and 'later')
  from the last 30 days, newest handled first.
- `POST { id, action: 'ack' | 'complete' | 'later' }` → the updated notification (and for 'complete' the new site status).
  The action must fit the kind ('ack' for start, 'complete'/'later' for finish) and the notification must be open; otherwise
  409 with a Korean message, and the panel reloads.

## The screen

- Header (page.tsx): the h1 and `ManualDownloadButton` in one `flex flex-wrap items-center gap-3` row; the bell
  (`NotificationBell`, new file `app/manager-weve-7519/notification-bell.tsx`) where the manual button was. The bell renders
  only for users with `sites` *(my call)*.
- The bell: a 36px square button with `Bell` (lucide), `aria-label="알림 N개"`; the red badge (`#e5484d`, white text, white
  ring) shows N when N > 0, '99+' above 99. It loads on mount and every `OFFICE_REFRESH_SECONDS`, and again right after an
  action.
- The panel (as the approved mockup): 400px wide (never wider than the screen minus 24px), under the bell, right-aligned;
  heading '알림' and '처리 안 한 알림 N개'; the open list (max ~60vh, scrolls), then '처리한 알림 · 최근 30일' with the handled
  ones at 60% opacity and '<name> 확인 · M/D' (or '완료로 변경', '아직이에요', '자동으로 닫힘 · <note>'). Each row: a round
  icon (공사 시작: hammer on the 시공중 colours `#efeafa`/`#6341a3`; 완료 확인: check on the 완료 colours `#e8f5ed`/`#277a46`),
  the kind and time, the site title, one line of text, the buttons. Empty: '새 알림이 없습니다.'
  - start text: "공정표 시작일(M/D)이 되어 '계약' → '시공중'으로 바꿨어요."
  - finish text: "공정표 마지막 날(M/D)이 지났어요. 공사가 끝났나요?"
- Closes on Esc, on a click outside, and on 현장 보기. Buttons are disabled while their request runs; an error shows in the
  console's fixed message area (`setError`).
- Buttons in the panel get their small size from the container (`text-xs` on the button row), because the global
  `button { font: inherit }` rule overrides a button's own text-size utility.
- After 'complete' the console refreshes its office data at once so the site's new status shows without waiting.
- Phone-width console: the header's right group wraps under the title as today; the panel stays right-aligned within the
  screen.

## Constraints

- Keep each file's line endings; minimal diffs.
- Every new rule goes into `docs/WEVE_WORKING_RULES.md` (Manager UX for the header and bell; Schedule Calendar for the
  status automation).
- The staff manuals (`npm run manuals`) are not rebuilt in this change.

## Approaches considered

1. **A scheduled check (GitHub Actions every 10 minutes) writing to a Firestore notification store** — chosen. Works with no
   one logged in, reuses the cron pattern and secrets the project already has, and gives one shared list.
2. **Check when the console loads or refreshes** — no new workflow, but nothing happens on days no one opens the PC
   console, and every open console would race to make the same writes.
3. **A Vercel cron** — the project is on the Hobby plan, which allows only daily runs; a 시작일 could wait most of a day.

## Left to the builder

- Exact Firestore write helpers (masked patch with preconditions) and how the cron reads sites/estimates efficiently.
- Component structure inside the bell file; polling implementation; tests' file names.
- Wording of error messages, in the existing style.
