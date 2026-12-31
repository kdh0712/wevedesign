# 상담 신청: 이메일과 공사 고르기 (2026-12-31)

Asked for by the 대표 on 2026-12-31: the consultation form has no email, so an estimate cannot be sent, and customers should pick what work they want, and on which parts, in a popup. The list has to be easy to edit in the management page. The example pictures were approved as they are ("이대로 만들기").

## What the customer sees

- A new fifth question, "어떤 공사를 생각하고 계세요?", between the 인테리어 이유 and the 예산: 전체 공사, 부분 공사, 아직 정하지 못했어요. The form goes from 7 steps to 8.
- 부분 공사 opens a popup with the parts (욕실, 주방, …) and the work in each, several can be picked. "○○ 전체" comes first in every part; it and the single works of that part replace each other. What was picked shows under the question, with [다시 고르기].
- Nobody gets stuck: with nothing picked the button reads [건너뛰기]; closing the popup keeps what was picked.
- 이메일 is required, under 휴대폰번호, with one-tap endings (@naver.com, …).

## What staff see

- 홈페이지 관리 > 상담 설문 편집 > "5 공사 고르기": the question, the parts (name, order, delete, add) and their works (add by typing, × to delete), and for which question groups (주거 공간, 상업 공간, …) a part shows.
- 상담 요청 shows 이메일 (with 복사) and 원하는 공사, on the PC and on the phone page. Registering the customer keeps the email with the customer (`officeCustomers.email`) and the wanted work in the site memo. A linked existing customer without an email gets it; one that has an email keeps their own.

## Rules

- `consultationSurveyConfig` gets a new key `works` beside the old ones, never a new entry in `commonSteps`: older code cuts that list by position. Without the key the starting list is used; an empty list stays empty (부분 공사 then just goes on).
- A part is kept away from a group by `hiddenFor`, so a new group sees every part until staff say otherwise.
- The record stores two texts, `workScope` and `workDetail` (one line per part, "욕실: 타일, 천장"), like the other answers: later edits of the list never change what a customer said.
- The server requires both new answers, except from a page opened before this change, which sends neither key: a real customer is never turned away because their page is old.
- The same number again within 10 minutes is still a double submission, except with another email: a customer putting a mistyped address right is saved again.
- The list is not saved while a part with works has no name or a name stands twice (the window says which), and closing the window with changes asks first: nothing staff typed goes missing without a word.
- The consent notice names the email. A notice saved in the settings gets "이메일" added to its 수집 항목 line where it is read; the rest of the saved text stays as staff wrote it.
- The 상담 알림톡 is unchanged: its template is approved text. The notification mail has both new rows.

## Approaches

1. **A new question with a popup, stored as text (chosen).** Same shape as the other answers, no schema or migration.
2. The picker as a field in the last step: keeps 7 steps, but makes the longest step longer.
3. Storing part and work ids: needs the list to read an old answer, and a renamed part would rewrite history.

## Parts

- `app/lib/consultation-works.ts`: the list, picking, the stored text, editing. `app/lib/consultation-guard.ts`: email and required fields. Both pure and tested.
- `app/lib/consultation-works-dialog.tsx`: the popup (a native `<dialog>`: focus stays inside, Esc and the phone's back button close it).
- `app/manager-weve-7519/consultation-works-editor.tsx`: the list editor.
