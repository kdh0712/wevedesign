# 대화를 일로 잇기 (현장 대화방 step 2)

Builds on `2026-12-23-site-chat-design.md`. Chosen by the 대표 on 2026-12-23 from three directions (this one, search and photos,
replies and mentions).

## Why

"내일까지 주문해 주세요" scrolls away in a chat. The ERP already has 할 일 and 현장 기록 per site; KakaoTalk has neither. A message
becomes one of them in two taps, the person who has to do it is told, and sees it on their 오늘 screen.

## What it does

- Tapping a message shows, under who has read it: **할 일로 보내기**, **현장 기록에 남기기**, **위에 고정**.
- 할 일로 보내기 opens the text to edit and the 담당자 to pick (안 정함, 나, everyone else). 현장 기록 is the same without a 담당자.
- The message then says '할 일로 보냄' / '현장 기록에 남김' for everyone, so two people do not send it twice.
- One message per room can be pinned; it stays above the talk until someone unpins it or pins another. Everyone may do both.
- 할 일 on the PC site screen and the phone site detail also get a 담당자, on adding and later.
- 오늘 on the phone lists **내 할 일** of every site, with a tick. That includes finished sites (완료, 보류), which the phone's site list leaves out.
- The 담당자 gets a phone alert through the 대화 alerts they already turned on. Not when they gave it to themselves. A muted room does
  not stop it: it is meant for one person.

## Decisions

- **담당자, no due date.** The question was put to the 대표, who said to go on without answering; this was the recommended option. A date is one
  more choice at every message. Add it when someone misses it.
- **전체 방 only pins.** It belongs to no site, so it has no 할 일 or 기록.
- **The text is copied, photos are not.** Editing or deleting the message later does not change the 할 일. A message with only photos needs text.
- **Who can be a 담당자**: whoever the 대화방 counts as 'everyone' (seen in the last 30 days). The name always comes from the server.
- **Sent once per kind.** After its 할 일 was deleted, a message is not sent again; it can be written on the site screen.

## Approaches

1. *Copy into `siteNotes` and mark the message, in one transaction* (chosen): the two can never disagree, and every existing 할 일 screen works.
2. Keep the 할 일 inside the chat and show it elsewhere: two kinds of 할 일, which the first spec names as a failure.
3. Copy from the browser with the existing 'add' call: no mark on the message, and a lost answer leaves duplicates.

## Data

- `siteNotes/<id>` gains `assignee` (person id of the 대화방), `assigneeName`, `fromName` (who wrote the message). All optional; old records stay valid.
- `siteChatRooms/<room>/messages/<id>` gains `todoId`, `noteId`.
- `siteChatRooms/<room>` gains `pin: { id, text, photos, byName, pinnedByName }`. Deleting the pinned message removes it.
- Each change raises the room's `rev` and the index `version`, so open rooms show it as they show a deletion.

## API

- `/api/manager/site-chat`: `keep { room, id, kind, text, assignee? }`, `pin { room, id }`, `unpin { room, id }`; `pin` in the answers of open and sync.
- `/api/manager/site-notes`: `assignee?` in `add`; `assign { id, assignee }` ('' for nobody); GET also answers `people` and `me`.
- `/api/manager/mobile/overview`: `myTodos`, from the open 할 일 it already reads.

## Not now

Due dates, 내 할 일 on the PC dashboard, sending photos along, using chat photos in a customer 보고, automatic messages about the schedule.
