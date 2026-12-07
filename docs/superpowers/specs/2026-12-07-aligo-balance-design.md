# 외부 채널: 알리고 잔여 포인트 카드 — design

Asked for on 2026-12-07 ("외부 채널 칸에 알리고 잔여포인트를 보여 줄 수 있을까?", then the 알리고 잔여포인트 정보 window as
the example). Decided in conversation: "어림값+건수", and the mockup (`.superpowers/mockups/aligo-balance-mockup.html`, not
committed) with "이대로 만들기". Calls marked *(my call)* were not discussed.

## Why

The 알림톡 and the 공정 일정 문자 stop when the Aligo 충전금 runs out. The 대표 wants to see it on the first screen instead
of logging in to Aligo.

## What Aligo gives (checked 2026-12-07)

- `POST https://kakaoapi.aligo.in/akv10/heartinfo/` with `apikey`, `userid` (public spec on
  https://smartsms.aligo.in/alimapi.html, '발송가능건수'): the counts that the remaining points can still send —
  `SMS_CNT`, `LMS_CNT`, `MMS_CNT`, `ALT_CNT` (알림톡), under `list`; `code` below 0 is a failure with `message`.
- No field gives the point balance itself, the 친구톡 counts or the 충전 가상계좌.

## What

- **Card:** a full-width card under the four 외부 채널 cards (`sm:col-span-2`), one row: '알리고 문자·알림톡' over
  '알림톡 n건 · 문자 n건 · HH:MM 조회' ('알림톡·안내 문자를 보내는 충전금' until the counts come), a one-line button
  '잔여 포인트 **약 N P**', and '충전 ↗'. *(Made one row on 2026-12-07: the first, taller card left a gap beside it.)*
  (https://smartsms.aligo.in/, new tab). Loading: '조회 중…'; a failure shows its reason and '다시 조회'.
- **잔여 포인트 (어림값):** Aligo's counts are whole messages, so the balance is the largest of count × 건당 단가 over the four
  types, with the 단가 read off the 대표's Aligo screen on 2026-12-07: 알림톡 6.5P, 단문 8.4P, 장문 25.9P, 그림 60P (that
  screen: 49,844.2P; this gives 49,842). Shown rounded down to 10 as `약 49,840P`. The window says how it is worked out and
  that the exact amount is on the Aligo site. If Aligo changes its 단가, the four numbers in `app/lib/aligo-balance.ts` change.
- **Window** (on clicking the points): 잔여포인트 (어림값) in red with that note, 발송 가능 건수 (단문:SMS, 장문:LMS,
  그림:MMS, 알림톡), the check time (Seoul), '다시 조회', '알리고에서 충전하기 ↗'. Closes with ×, Esc or a click outside.
- **When it asks Aligo:** when the dashboard opens and on '다시 조회' — never on the 30-second refresh. *(my call)*
- **Who:** the card is part of the dashboard's 외부 채널 panel, so the route needs the `dashboard` permission. *(my call)*

## How

- `app/lib/aligo-balance.ts` (pure): `parseAligoHeartInfo`, `estimateAligoPoints`, `approxPointsLabel`; tests in
  `tests/aligo-balance.test.mjs`.
- `app/api/manager/aligo-balance/route.ts`: `GET`, `requireManager(request, { anyOf: ['dashboard'] })`, `ALIGO_API_KEY` and
  `ALIGO_USER_ID` (the ones the alimtalk uses), `ALIGO_HEARTINFO_URL` to override the address, 15 s timeout, `no-store`.
  Missing settings → 503; an Aligo failure or an unreadable answer → 502 with the reason.
- `app/manager-weve-7519/aligo-balance-card.tsx`: the card and the window. `DashboardOverview` gets `authHeaders` to pass.
- `scripts/manuals/mock-data.mjs` answers the route so the local mock and the 설명서 show the card.
- `docs/WEVE_WORKING_RULES.md`: one bullet (what is shown, the 어림값 rule and 단가, when it asks, the permission).

## Approaches

- **Counts + 어림 포인트 (chosen):** what the 대표 asked for, with the estimate labelled 약 and explained.
- Counts only: exact, but not the 잔여포인트 the 대표 looks for.
- Scraping the Aligo site for the real balance: needs the 대표's Aligo password on the server; not done.
