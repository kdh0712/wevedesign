# 공정 일정 문자 보내기 (협력업체 일정 공유) — design

Approved in conversation on 2026-12-05 ("이대로 진행") after the owner saw the approaches, the popup layout and the message
preview below. Calls marked *(my call)* were not discussed and may be corrected.

## Why

Staff tell each 협력업체 담당자 the site address, their days on the 공정표 and the door codes one by one in KakaoTalk.
The owner wants one button in 견적 작업 → 공정 일정 that sends every vendor on the 공정표 a text message (SMS/LMS, not
KakaoTalk) with their own dates, and a way to see who has been told and which tasks still have no vendor.

## Provider facts (checked 2026-12-05 on smartsms.aligo.in)

- 알리고 문자 API `POST https://apis.aligo.in/send/` (form fields `key`, `user_id`, `sender`, `receiver`, `msg`,
  `msg_type` SMS/LMS, `title` 1–44 bytes for LMS, `testmode_yn`). `msg` is 1–2,000 bytes; without `msg_type` a message over
  90 bytes becomes LMS. Response JSON: `result_code` (1 = accepted, below 0 = failed with `message`), `msg_id`,
  `success_cnt`, `error_cnt`, `msg_type`.
- The API key comes from the same 신청/인증 page as the alimtalk key, so `ALIGO_API_KEY` / `ALIGO_USER_ID` are reused.
  The sender must be a number registered in Aligo: `ALIGO_SENDER_PHONE`.
- `testmode_yn=Y` runs everything except billing and the real send. `ALIGO_TEST_MODE=Y` maps to it, as for the alimtalk.
- Carrier systems use EUC-KR: emoji and some symbols arrive as '?'.
- Price (Aligo FAQ, posted 2023-04): SMS 8.4원, LMS 25.9원 per message, VAT extra, from the same prepaid balance as the
  alimtalk. With an address, dates and codes almost every message is over 90 bytes, so LMS.
- Aligo requires the calling server's fixed IP to be registered (dynamic IPs are refused with `-101 인증오류 ... IP`).
  Vercel's IPs change, but the alimtalk already reaches Aligo from production (#18 fixed a template error returned by
  Aligo), so the same registration probably covers SMS. The first production send must be a test-mode send.
- Per-number delivery results come only from `/sms_list/` and are final after 24 hours, so '보냄' means "Aligo accepted
  it" and records the time.

## Approaches

1. **Server sends through the Aligo SMS API (picked).** One click, the record is kept automatically.
2. Build the text and copy it / open the phone's 문자 app (`sms:` link): free, but a PC cannot open it and '보냄' would be
   marked by hand.
3. Another provider (e.g. Solapi): a new contract and no advantage over the Aligo account already in use.

## What

- A button **[일정 문자 보내기]** beside '달력 출력' in the 공정 달력 head opens the popup.
- Top of the popup (shared by every message):
  - 현장 주소 from the selected site (read-only; the server uses the stored site's address).
  - 현장 비밀번호. Left blank, the message says "현장 비밀번호: 비밀번호 없음".
  - 1층 공동현관 비밀번호 behind an on/off switch (off by default, line left out when off).
  - 추가 안내 (one memo for everyone).
- 업체 목록: the tasks of the 공정표 grouped by 담당자 (`vendorId`), each vendor with
  - a checkbox (checked by default when the vendor can receive *(my call)*), name · 담당자 · phone,
  - its dates (the displayed, holiday-adjusted end date) and task names,
  - a status: 안 보냄 / 보냄 (date, time, who) / 보낸 뒤 일정 바뀜 / 실패 (reason),
  - '이 업체만 메모' (a memo added to that vendor's message only) and a preview of that exact message.
  - A vendor without a mobile number in 협력업체 cannot be checked and says why.
- 담당자 미정 일정: the named, dated tasks with no vendor are listed separately with their count; clicking one opens the
  existing 공정 일정 수정 window to pick a 담당자.
- Bottom: number of vendors checked and the estimated cost (LMS 25.9원 × N, VAT extra), then **[N곳에 문자 보내기]** with a
  confirmation step.
- While the estimate has unsaved changes the send button is replaced by "먼저 저장해 주세요", so the dates sent are the
  saved 공정표. *(my call, shown to the owner)*
- Message (the preview and the sent text come from the same function):

  ```
  [위브디자인] 공정 일정 안내
  현장: 서울 성동구 ○○로 12, 101동 1203호
  일정: 12월 8일(월) ~ 12월 10일(수) 목공
  현장 비밀번호: 1234*
  공동현관 비밀번호: #5678
  안내: 주차는 지하 2층만 가능합니다.
  추가: 자재는 오전에 들어옵니다.
  ```

  With more than one task the dates go one per line under "일정:" as "- 12월 8일(월) ~ 12월 10일(수) 목공"; a one-day task is
  "12월 15일(월) 목공 마감"; a date in another year than today starts with the year. *(my call)* Emoji are removed from the
  typed text before sending and the preview says so. *(my call)*

## How (my calls)

- `app/lib/schedule-sms.ts` (pure, tested in `tests/schedule-sms.test.mjs`): grouping the 공정표 by vendor and the
  unassigned tasks, date formatting, the message text, EUC-KR byte length and SMS/LMS choice, emoji removal, input limits
  and request validation, the status of a vendor against its last send.
- `app/api/manager/schedule-sms/route.ts`, `requireManager` with `estimates`:
  - `GET ?siteId=` → whether sending is configured (Aligo env), whether test mode is on, the site's saved settings
    (passwords, switch) and each vendor's last send.
  - `POST { siteId, sitePassword, entranceEnabled, entrancePassword, commonMemo, recipients: [{ vendorId, memo, tasks }] }`
    → for each recipient the server reads the vendor (not in the 휴지통) and its phone from 협력업체, refuses a non-mobile,
    reads the site's address, builds the message and sends one `/send/` call per vendor (so each vendor's success or
    failure is exact; at most 50 vendors, 5 at a time). The receiver never comes from the browser.
  - Firestore only (the stored site and vendors are read with the server service account); without it the API answers
    503 and the popup explains why.
- Send log: Firestore collection `scheduleSmsLogs`, one document per site (`_id` = siteId), server service account only.
  Top-level fields `settings` (`sitePassword`, `entrancePassword`, `entranceEnabled`, `updatedAt`, `updatedBy`) and one
  field per vendor `vendor:<vendorId>` with `lastSent` (a real send: `at`, `by`, `tasks` sent, `msgType`, `msgId`),
  `lastTest` (the same for a test-mode send, which never counts as told) and `lastError` (`at`, `by`, `error`,
  `uncertain` when Aligo gave no clear answer and the text may have gone out). Writes are masked to the fields of that
  send, so two people sending to different vendors do not overwrite each other. Kept per site, not per estimate version,
  so switching versions keeps it. Settings are written before the sends and each vendor's field as soon as its send
  finishes; no send starts after 35 s, so a request never runs past its time limit with texts sent and not recorded.
- Final review fixes (2026-12-05): a separate confirm panel (보내기 on the left, 취소 where the send button was, clicks
  ignored for 0.7 s, closed by any change), statuses 확인 필요 (uncertain) and 테스트로만 보냄 (test), pre-check only vendors
  not told, keep only clear failures checked after a send, and after an unclear server answer clear the selection and
  reload the log.
- 'Saved passwords' are saved with a send and prefill the popup next time (approved).
- `sendAligoSms` in `app/api/manager/_aligo-sms.ts`: the request above with `msg_type` set from the byte length, title
  "공정 일정 안내" for LMS, 15 s timeout, success only for `result_code` 1. The receiver number stays out of logs.
- `tests/manager-api-matrix.mjs` gets the new route's rows (estimates allowed, others 403, no session 401); its POST uses
  an empty recipient list, so it can never send.
- `docs/KAKAO_BIZFORM_SETUP.md` lists the SMS settings and the fixed-IP caveat; `docs/WEVE_WORKING_RULES.md` gets the rules.

## Not in this change

- Delivery results per number (`/sms_list/`), reservations (`rdate`/`rtime`), MMS, sending to customers or staff.
