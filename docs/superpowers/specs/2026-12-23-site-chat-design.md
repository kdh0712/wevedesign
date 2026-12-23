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
  Accounts live in three places (Firestore ID accounts, Firebase e-mail accounts, the master login) and only an admin can
  list them all, so a person is added when their own session first asks for the chat summary, which both screens do by
  themselves. A removed account leaves the count after 30 days at most.
- A person is `<src>:<sub>` of the signed session, stored as `p` + the first 24 hex characters of its SHA-256 (a plain
  Firestore field name). Name and person always come from the session, never from the request.
- Everyone on the shared master login is one person, '총괄 관리자'. Staff need their own accounts for names and 안 읽음 to
  mean anything. The trial starts with that check.

## Screens

Sketched for the 대표 on 2026-12-23 (list, room, PC panel).

**Staff app**
- A 대화 tab after 현장 (needs `sites`), with the unread total on it. Six tabs must fit at 360 px.
- The list: 전체 방 first, always. Then rooms that have a message, newest first: site name, last line ('이름: 내용',
  '이름: 사진 N장', '지운 메시지입니다'), unread count or the time. A bell-off mark on a room with alerts off. Below:
  '다른 현장에서 대화 시작' opens a searchable site list. Sites in the 휴지통 are left out; 완료 sites stay.
- The room: back, site name, a button to the site detail, the room's alert switch. Messages oldest to newest with a day line,
  name and time; own messages on the right. The newest 50 load first, 50 more on scrolling up.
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

The room is open and the page is visible, the same rule as the customer 읽음 표시. The reader's mark is the newest message
actually shown. The writer is never counted as unread. A new person starts with everything already in the rooms as read.

## Alerts

- **(대표)** The alert shows the talk, as KakaoTalk does: title '평촌 34평 · 김실장', body the text (120 characters) or '사진 N장'.
  This is on the lock screen. It differs on purpose from the 새 상담 alert, which never shows customer details.
- Turned on per phone in the 대화 tab, with the panel 상담 already has. One browser subscription serves both kinds:
  `pushSubscriptions` gains `topics: { consultations, chat }`. A record without `topics` means consultations only, so nobody
  starts getting chat alerts unasked, and turning one off never turns off the other. Each topic checks its own permission.
- Sent after the answer (`after()`), to every phone with the chat topic on, except the writer's own phones and people who
  turned that room off. Login and account are checked again at each send, as `notifyNewConsultations` does, with `sites`.
- One alert per room (`tag: chat-<roomId>`) that sounds again for a newer message (`renotify`). Tapping it opens that room.
  With the app already open, the service worker tells the page instead of reloading it, and leaving a half-written 보고 still
  asks first. Reading a room clears its alert. An alert always shows, even with the room open: iPhone ends a
  subscription whose pushes show nothing.
- Failing to alert never changes the saved message.

## Data

All in Firestore, server service account only. Browsers must be denied on every new collection *and its subcollections*, as on
`siteNotes`. The rules are not in this repository, so this is checked by hand in the Firebase console before the trial.

| Document | Content |
|---|---|
| `siteChatIndex/rooms` | `rooms.<roomId>`: `{ count, lastAt, lastText, lastByName }`. One read gives the whole list |
| `siteChatRooms/<roomId>` | `count`, `reads.<person>`: `{ at, count }`. One read tells an open room whether anything changed |
| `siteChatRooms/<roomId>/messages/<id>` | `text`, `photos`, `createdAt`, `createdBy` (person), `createdByName`, `deletedAt`, `deletedBy` |
| `siteChatPeople/<person>` | `name`, `lastSeenAt` (written at most once a day), `reads.<roomId>`: count read, `muted.<roomId>` |

- `roomId` is the site id, or `all`. Site ids are not always plain field names, so map keys are quoted (`quoteFieldPath`).
- Messages are a subcollection so 'newest 50' and 'after this one' are ordered by `createdAt` alone and need no composite index.
- Message ids come from the browser (`cm-` + 24 hex) and are created with `exists: false`; 'already exists' by the same person
  answers as sent.
- One `:commit` writes the message, adds one to both counts (`increment`) and sets the last line, so they never disagree. A read
  writes the room and the person in one commit and never moves backwards.
- Reading a room takes the room document first and the messages second, and the browser reports back the count it was given.
  A message that lands in between is then unread, never silently read.
- `createdAt` is the server's clock. Two server instances can differ slightly, so 'after' asks from 10 seconds earlier and
  the browser drops ids it has.
- Photos: the private progress bucket, new folder `chat/`, shrunk in the browser as for 보고, one upload per photo, signed URLs.
  URLs last one to two hours: a photo that fails to load asks for its message again once.
- A site in the 휴지통 hides its room; writing to it is refused. Permanently deleting a site deletes its room, messages, photos
  and list entry. Otherwise messages are kept without a time limit *(my call)*.

`firestore.ts` has no commit, increment, nested-field or subcollection query yet. Those are new helpers beside the existing ones.

## Getting new messages

| | When | How often |
|---|---|---|
| Open room | page visible | every 4 seconds for 2 minutes after a message or typing, then every 15 |
| Unread totals | page visible | every 30 seconds, and on coming back to the page |
| Either | an alert arrives while the app is open | at once |

An idle check of an open room is one Firestore read; the totals are two. Nothing is asked while the page is hidden. With ten
people this is far below what the console already does, but the Vercel plan is Hobby, so look at its usage page after the first
week and lengthen the times if needed.

## API

`/api/manager/site-chat`, every call `requireManager` with `sites`, `Cache-Control: no-store`, 503 without the service account.
`GET ?summary=1`, `GET ?room=<id>` with `before` or `after`, and `POST` `send`, `delete`, `read`, `mute`, `uploadPhoto`. Rules and
parsing are pure functions in `app/lib/site-chat.ts` with Node tests; the route stays thin, like `site-notes`. Message text is
never logged.

## Approaches

**Shape** (the 대표 picked 1)
1. **A room per site.** Talk stays with the site. Staff must get used to writing here.
2. 전달 확인: instructions with a check per person. Smaller, but no conversation.
3. A general messenger like KakaoTalk. The largest, and it gives no reason to leave KakaoTalk.

**Getting new messages** *(my call)*
1. **Asking every few seconds, plus phone alerts.** Uses the login, permissions and hosting as they are. A message shows up to
   4 seconds late (15 in a quiet room).
2. Firestore listeners in the browser. Instant, but browsers would read Firestore directly: a second login path and security
   rules that repeat the permission table, on collections that are closed to browsers today.
3. A paid realtime service. Instant, but one more account and bill, and staff talk goes through another company.

The API stays the same if 2 or 3 is wanted later; only the way the browser learns of a new message changes.

## Before the trial

1. Every person has their own account with `sites`, and nobody shares the master login.
2. The Firestore rules deny browsers on `siteChatIndex`, `siteChatRooms` (with `messages`) and `siteChatPeople`.
3. Each phone turns on 대화 알림 (iPhone: only from the home screen app, iOS 16.4 or later).
4. Agree on one or two sites. The rooms are there for every site from the first day; the trial is an agreement, not a switch.

## Checks

- Node tests for every rule above that can go wrong quietly: a double send, two people sending at once, reading while a message
  lands, a new person's starting point, who gets an alert (writer, muted, topic off, account without `sites`), who may delete.
- Browser checks with a mocked server at 360, 390 and 1280 px: six tabs, Korean input with Enter, a failed send and its retry,
  scrolling up through old messages without a jump, a new message while reading old ones ('새 메시지' button, no jump).
- With the 대표 on the deployed site: two phones and a PC, a real alert, and a deleted site.

## Left to the builder

Component split, exact look within the staff app's and console's styles, wording not given here, and the order of the work.
