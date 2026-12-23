# 현장 대화방 (사내 메신저 1단계) — design

Asked for by the 대표 on 2026-12-23. They looked at how KakaoTalk works because they are thinking of an in-house messenger,
did not know how to go about it, and picked "현장 대화방" from three sketched shapes. They also decided the two points marked
**(대표)** below. Everything marked *(my call)* is mine and can be changed when they read this.

## Intent

Staff talk about sites in KakaoTalk. The talk and photos of one site are mixed with everything else and are hard to find
later. A room per site keeps them with the site, next to its schedule and estimate, in the staff app and on the PC.
The reason is my reading of the choice, not something the 대표 has said: the two-week trial is there to test it.

## Goals

- Every site has one room; there is also one 전체 방 for talk that belongs to no site.
- Write text and photos, on the phone and on the PC, and see new messages within a few seconds while the room is open.
- See how many people have not read a message, and who.
- A phone alert for new messages, which each person can turn off, for a phone or for one room.

Success after two weeks on one or two sites: staff write site matters here without being reminded. If they do not, stop there.

## Non-goals (first version)

1:1 rooms, picking the members of a room, files other than photos, calls, reactions, replies, editing a message, search,
turning a message into a 할 일, and the 견적 작업 page's header. Search inside a room is the first thing to add if the trial
goes well. KakaoTalk stays in use; nothing is imported from it.

**Would make it a failure even if it works:** two places to write the same thing. 현장 기록·할 일 stay as they are (things to
remember and to do); the room is talk. The customer never sees any of it.

## Who is in a room

- **(대표)** Every staff member: whoever has the `sites` permission sees every room, as with the sites themselves.
- 'Everyone' for the 안 읽음 count = people with `sites` who used the console or the staff app in the last 30 days *(my call)*.
  Accounts live in four places (Firestore ID accounts, Firebase e-mail accounts, older Sanity accounts, the master login) and
  only an admin can list them, so a person is added when their own session first asks for the chat totals, which both screens
  do by themselves. A removed account leaves the count after 30 days at most.
- A person is `<src>:<sub>` of the signed session, stored as `p` + the first 24 hex characters of its SHA-256 (a plain
  Firestore field name). Name and person always come from the session, never from the request.
- Everyone on the shared master login is one person, '총괄 관리자'. Staff need their own accounts for names and 안 읽음 to
  mean anything. The trial starts with that check.

## Screens

Sketched for the 대표 on 2026-12-23 (list, room, PC panel).

**Staff app**
- A 대화 tab after 현장 (needs `sites`), with the unread total on it. Rooms a person turned the alerts off for keep their own
  count in the list but are left out of this total *(my call)*: everyone is in every room, so it would otherwise never be zero.
  Six tabs must fit at 360 px.
- The list: 전체 방 first, always. Then rooms that have a message, newest first: site name, last line ('이름: 내용',
  '이름: 사진 N장', '지운 메시지입니다'), unread count or the time. A bell-off mark on a room with alerts off. Below:
  '다른 현장에서 대화 시작' opens a searchable list of the sites the phone has. Rooms of sites in the 휴지통 are left out. Rooms of
  완료 and 보류 sites stay, although the phone's own site data leaves those out, so the name comes from the chat API.
- The room: back, site name, a button to the site detail (only when the phone has that site), the room's alert switch.
  Messages oldest to newest with a day line, name and time; own messages on the right. The newest 50 load first, 50 more on
  scrolling up. Pull-to-refresh is off inside a room, and the floating 실행내역서 등록 button is hidden on the 대화 tab: it would
  cover the input.
- Under the newest own message and any message tapped: 'N명 안 읽음'; tapping it lists 읽음 and 안 읽음 by name. '모두 읽음' at zero.
- Input: text up to 2,000 characters, up to 5 photos per message, camera or album. Web addresses in a message are links.
- Site detail gets a 대화 button with that room's unread count. The Android back button closes the room first, as with 견적.

**PC console**
- A '대화' button beside the 알림 bell with the unread total, for people with `sites`. It opens a panel on the right over any
  tab: list on the left, room on the right. Enter sends, Shift+Enter breaks the line; Enter that ends Korean composition
  must not send (`isComposing`).
- '이 현장 대화' in the 고객·현장 tab's site panels opens the panel on that room.

**Sending** *(my call)*: the message appears at once as '보내는 중'. If it fails it stays with '다시 보내기' and '지우기'. A retry
carries the same id, so a message can never be posted twice. Unsent text is kept per room while the page is open.

**Deleting** *(my call)*: the writer or an admin. The text and photos are erased from storage; '지운 메시지입니다' stays in place.

## What counts as read

The room is open, the page is visible and the newest message is on screen. Someone reading old messages higher up sees a
'새 메시지' button, and the new ones count as read when they go down to them *(my call)*. The writer is never counted as unread,
and sending marks the room as read for the writer. A new person starts with everything already in the rooms as read.

## Alerts

- **(대표)** The alert shows the talk, as KakaoTalk does: title '평촌 34평 · 김실장', body the text (120 characters) or '사진 N장'.
  This is on the lock screen. It differs on purpose from the 새 상담 alert, which never shows customer details.
- Turned on per phone in the 대화 tab, with the panel 상담 already has. One browser subscription serves both kinds:
  `pushSubscriptions` gains `topics: { consultations, chat }`. A record without `topics` means consultations only, so nobody
  starts getting chat alerts unasked, and turning one off never turns off the other. Each topic checks its own permission.
- Sent after the answer (`after()`), to every phone with the chat topic on, except the writer's own phones and people who
  turned that room off. Login and account are checked again at each send, as `notifyNewConsultations` does, with `sites`.
- One alert per room (`tag: chat-<roomId>`) that sounds again for a newer message (`renotify`). Tapping it opens that room.
  With the app already open, the service worker tells the page instead of reloading it, and the room opens over whatever is
  there, so a half-written 보고 stays under it. Going on from the room to its site still asks first. Reading a room clears its alert. An alert always shows, even with the room open: iPhone ends a
  subscription whose pushes show nothing.
- Failing to alert never changes the saved message.
- A phone login ends after 30 days and the next one is a new device, so today alerts silently stop once a month. The phone
  remembers who had which alerts on; when the same person logs in again and the browser still allows alerts, they are turned
  back on. If that fails, the 대화 tab says '알림이 꺼졌어요' with a button. Logging out by hand forgets it. This also mends the 새 상담
  alerts *(my call)*.

## Data

All in Firestore, server service account only. Browsers must be denied on every new collection *and its subcollections*, as on
`siteNotes`. In Firestore rules a deny does not override a broader allow, so what has to be checked, by hand in the Firebase
console, is that no wildcard rule allows them. The rules are not in this repository.

| Document | Content |
|---|---|
| `siteChatIndex/rooms` | `rooms.<roomId>`: `{ no, title, hidden, lastAt, lastText, lastByName }`. The whole list in one read |
| `siteChatRooms/<roomId>` | `no` (the last message's number), `rev` (goes up at every change), `hidden` |
| `siteChatRooms/<roomId>/messages/<id>` | `no`, `rev`, `text`, `photos`, `createdAt`, `createdBy` (person), `createdByName`, `deletedAt`, `deletedBy` |
| `siteChatPeople/<person>` | `name`, `lastSeenAt` (written at most once a day), `reads.<roomId>`: the last number read, `muted.<roomId>` |

- **Numbers decide everything; clocks decide nothing.** Messages of a room are numbered 1, 2, 3. Unread in the list is the
  room's `no` minus the person's `reads`. A message is unread for everyone, except its writer, whose `reads` is below its `no`.
  `createdAt` is only shown. A new person's document starts with the current number of every room.
- `reads` lives only in the person's document. There is no second copy to disagree with.
- `rev` is one counter per room for new messages, deletions and reads. A message keeps the `rev` of its own last change, so
  'everything with a higher rev than mine' brings new and deleted messages together. An open room with the same `rev` as the
  server has nothing to fetch.
- **Sending is a Firestore transaction**: read the message id, the room and the index; if the id is already there from the same
  person, answer as sent; otherwise write the message with the next `no` and `rev`, the room, the index line and the writer's
  own `reads`. Contention (`ABORTED`) is tried again up to 5 times with a short random wait. `_firestore-rest.ts` reports
  contention and 'already exists' as the same conflict error: a send must never take contention for 'already sent'.
- Deleting is a transaction too. It changes the list's last line only when that message is still the last one.
- Marking as read raises `reads` with the `maximum` transform (never backwards) and `rev` with `increment`, in one commit.
- Message ids come from the browser (`cm-` + 24 hex). `roomId` is the site id, or `all`. Site ids are not always plain field
  names, so map keys are quoted (`quoteFieldPath`).
- Queries order by `no` or by `rev` alone, so no composite index is needed.
- The site's name is copied into the index at each send and when the site is renamed. Moving a site to the 휴지통 or back sets
  `hidden` on the index line and the room and raises `rev`, so an open room notices. If that copy fails the site change still
  stands, and it is put right when the room is next opened. Sending always checks the site itself: a room in the 휴지통 refuses.
- Permanently deleting a site deletes its room, messages, photos and index line. Otherwise messages are kept without a time
  limit *(my call)*.
- Photos: the private progress bucket, new folder `chat/`, shrunk in the browser as for 보고, one upload per photo, signed URLs.
  URLs last one to two hours: a photo that fails to load asks for its message again once.

`firestore.ts` has no transaction, transform, nested-field or subcollection query yet. Those are new helpers beside the
existing ones.

## Getting new messages

| | When | How often |
|---|---|---|
| Open room, in use | for 1 minute after a message, typing or scrolling | every 5 seconds |
| Open room, quiet | the next 5 minutes | every 20 seconds |
| Open room, left alone | after that | with the totals; the room is fetched only when its number changed |
| Totals on the PC | page visible | with the 알림 bell's own request, every 30 seconds: no extra request |
| Totals on the phone | page visible | every 60 seconds |
| Any of them | coming back to the page, or an alert arriving while the app is open | at once |

Nothing is asked while the page is hidden. Marking as read travels with the room's request, so it is not a request of its own.

**The Vercel limit is real.** The Hobby plan includes 1,000,000 function calls and 4 CPU-hours a month, and a team that goes
over can be paused; the public homepage is in the same project. (Vercel docs, 'Hobby Plan' and 'Fair Use Guidelines', read
2026-12-23.) Supposing ten people with the console visible 8 hours a day for 22 days, the console asks about 420,000 times a
month today. The first draft of this design would have added up to 630,000. This one adds about 130,000, supposing each person
uses rooms for 30 minutes, leaves one quiet for an hour and has the phone app open for an hour a day. The real use today is
not known here: it is on Vercel's Usage page, and CPU time may run out before the number of calls does.

Apart from the messenger, Vercel's Terms of Service allow the Hobby plan only for 'personal or non-commercial use', and this is
a company's site and console. Moving to Pro settles both; it is the 대표's decision.

## API

`/api/manager/site-chat`, every call `requireManager` with `sites`, `Cache-Control: no-store`, 503 without the service account.
`GET ?summary=1` (list and totals), `GET ?room=<id>` with `before` (older messages), and `POST` `sync` (what changed since `rev`,
and what I have read), `send`, `delete`, `mute`, `uploadPhoto`. The PC's totals come with `/api/manager/notifications`. Rules and
parsing are pure functions in `app/lib/site-chat.ts` with Node tests; the route stays thin, like `site-notes`. Message text is
never logged.

## Approaches

**Shape** (the 대표 picked 1)
1. **A room per site.** Talk stays with the site. Staff must get used to writing here.
2. 전달 확인: instructions with a check per person. Smaller, but no conversation.
3. A general messenger like KakaoTalk. The largest, and it gives no reason to leave KakaoTalk.

**Getting new messages** *(my call)*
1. **Asking every few seconds, plus phone alerts.** Uses the login, permissions and hosting as they are. A message shows up to
   5 seconds late in a room in use, 20 to 60 in a quiet one. It uses up part of the Vercel limit (above).
2. Firestore listeners in the browser. Instant, but browsers would read Firestore directly: a second login path and security
   rules that repeat the permission table, on collections that are closed to browsers today.
3. A paid realtime service. Instant, but one more account and bill, and staff talk goes through another company.

The API stays the same if 2 or 3 is wanted later; only the way the browser learns of a new message changes.

## Before the trial

1. Every person has their own account with `sites`, and nobody shares the master login.
2. No Firestore rule lets a browser reach `siteChatIndex`, `siteChatRooms` (with `messages`) or `siteChatPeople`.
3. Each phone turns on 대화 알림 (iPhone: only from the home screen app, iOS 16.4 or later).
4. Vercel's Usage page shows function calls and CPU time under about 70% of the month's limit. If not, lengthen the times, or
   move to Pro (20 dollars a month per developer seat), before staff start.
5. Agree on one or two sites. The rooms are there for every site from the first day; the trial is an agreement, not a switch.

## Checks

- Node tests for every rule above that can go wrong quietly: a double send, two people sending at once, contention that is not
  'already sent', reading while a message lands, a new person's starting point, deleting the last message while another lands,
  who gets an alert (writer, muted, topic off, account without `sites`), who may delete, how often a room is asked for.
- Browser checks with a mocked server at 360, 390 and 1280 px: six tabs, Korean input with Enter, a failed send and its retry,
  scrolling up through old messages without a jump, a new message while reading old ones ('새 메시지' button, no jump).
- With the 대표 on the deployed site: two phones and a PC, a deleted site, and real alerts. Whether an iPhone sounds again for a
  second message of the same room is not known until it is tried.

## Left to the builder

Component split, exact look within the staff app's and console's styles, wording not given here, and the order of the work.
