# 고객 진행 현황 읽음 표시 — design

Asked for by the 대표 on 2026-12-23, after a look at how KakaoTalk works: the unread number next to a message is what tells the
sender it arrived. Staff post records to the customer progress page (`2026-10-17-customer-progress-page-design.md`) and send
an alimtalk, but cannot tell whether the customer looked. The 대표 picked this one ("읽음 표시부터") over a customer reply box.
The criteria below are my calls, marked *(my call)* where a builder might otherwise wonder.

## Goals

- Each record in the 일일 보고서 window's '이 현장의 진행 기록' list shows '고객 읽음 12.23 14:10' or '아직 안 읽음'.
- '고객이 마지막으로 들어온 때' in the link panel is really the last visit. It was the last time the customer typed the four
  digits; the cookie that follows lasts 180 days, so every later visit left it unchanged.

## Non-goals

- No notification to staff when a record is read, no read count, no list of every visit.
- Nothing changes on the customer's screen.
- The customer reply box ('고객 한마디') is a later step.

## Approaches

1. **The page reports what it shows, after it is visible** (picked). A small client component posts the ids on the screen.
2. Mark on the server while rendering the page. No client code, but a prefetch or a tab opened in the background would count,
   and the server cannot know whether the customer went to 현황 사진 (sections switch in the browser).
3. Compare the last visit with each record's time and store nothing per record. Simplest, but the shown time would move with
   every visit and a visit to 공사 일정 alone would count as reading the photos.

## What counts as read *(my call)*

- The customer passed the phone check (the progress cookie), the 현황 사진 section is open and the page is visible.
- Only the records on that screen: the page sends their ids, so one posted after the page was opened stays unread.
- The first time is kept. Later looks do not move it.
- When the photos could not be loaded (`photosUnavailable`), nothing is reported as read.
- A record posted before this shipped has no `customerSeenAt` and shows no badge: nobody knows whether it was read.
- The manager's 미리보기 never counts. Staff who open the customer's own link with the four digits do count: the server cannot
  tell them from the customer.

## Data

| Where | Field | Content |
|---|---|---|
| `siteProgressUpdates` | `customerSeenAt` | `''` when posted, then the ISO time of the first look. Missing on older records |
| `officeSites` | `progressLastVisitAt` | ISO time of the last visit. Server-owned: masked out of site saves, never sent with a site record |

`progressLastVisitAt` is its own field, not part of `progressAccess`: the phone check rebuilds that object on every attempt and
a new link resets it, while a visit stays a fact. Visits less than 10 minutes apart are written once. The panel shows the later
of `progressLastVisitAt` and `progressAccess.lastOkAt`, so sites last opened before this shipped still show a time.

## Flow

`app/lib/progress-seen.tsx` → `POST /progress/<code>/seen` `{ updateIds }` → `app/api/progress/_seen.ts`. The route is under
`/progress` because the cookie is scoped to that path (like the 유입 경로 answer). `ProgressView` renders the reporter only with
`seenCode`, which only the public page passes. The page reports a visit (no ids) when it opens and the ids when 현황 사진 opens;
at most the newest 200.

The server checks the link and the cookie exactly as the page does, ignores ids that are not this site's records, and writes
each field alone with a masked write. A record deleted a moment ago is not recreated. A failed write is logged without the code
and the customer sees nothing; the next visit reports again.

## Wording

'고객 읽음', not '고객 확인': '확인' already means the phone check here ("이전 링크와 고객 확인 기록이 모두 무효가 됩니다").
