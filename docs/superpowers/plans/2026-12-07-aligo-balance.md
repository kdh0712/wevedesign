# 알리고 잔여 포인트 카드 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show Aligo's 발송 가능 건수 and an estimated 잔여 포인트 in the dashboard's 외부 채널 panel, with a 잔여포인트 정보 window.

**Architecture:** A pure module parses Aligo's `heartinfo` answer and estimates the points; a `GET /api/manager/aligo-balance`
route calls Aligo with the server's key; a client card in the 외부 채널 panel fetches it once and on '다시 조회'.

**Tech Stack:** Next.js app router (TS), Tailwind, node:test.

**Spec:** `docs/superpowers/specs/2026-12-07-aligo-balance-design.md`

## Global Constraints

- Unit points: 알림톡 6.5, 단문 8.4, 장문 25.9, 그림 60. Label `약 49,840P` (rounded down to 10).
- Route: `requireManager(request, { anyOf: ['dashboard'] })`, `Cache-Control: private, no-store`, env `ALIGO_API_KEY`,
  `ALIGO_USER_ID`, optional `ALIGO_HEARTINFO_URL` (default `https://kakaoapi.aligo.in/akv10/heartinfo/`), 15 s timeout.
- Never log the key; never send the user id or key to the browser.
- `app/manager-weve-7519/page.tsx` keeps its line endings; only the import, one prop and one render change.

## Review Focus

- Aligo answers with an error code (IP not registered, wrong key): the card shows Aligo's message, not `약 0P`.
- Aligo answers with a count missing or as a string (`"7668"`): strings are read as numbers; a missing count shows `-`.
- All counts 0: `약 0P` in red (충전 필요), not an error.
- Aligo is slow or down: the card says so after 15 s and '다시 조회' works.
- The window opens with no data yet (still loading / failed): it shows the state, not blank numbers.

---

### Task 1: Pure module

**Files:** Create `app/lib/aligo-balance.ts`; Test `tests/aligo-balance.test.mjs`.

**Produces:**
- `ALIGO_UNIT_POINTS: { alt: 6.5; sms: 8.4; lms: 25.9; mms: 60 }`
- `type AligoCounts = { sms: number | null; lms: number | null; mms: number | null; alt: number | null }`
- `parseAligoHeartInfo(payload: unknown): { ok: true; counts: AligoCounts } | { ok: false; error: string }`
- `estimateAligoPoints(counts: AligoCounts): number | null` (null when no count is known)
- `approxPointsLabel(points: number | null): string` (`'약 49,840P'`; `'-'` for null)

- [ ] Tests: the screenshot counts (SMS 5,933 / LMS 1,924 / MMS 830 / ALT 7,668) → 49842 → `약 49,840P`; `code: -99` with
  `message` → error with that message; counts as strings parse; a missing count → null and ignored by the estimate; all
  null → `-`; a non-object payload → error.
- [ ] Run `node --test tests/aligo-balance.test.mjs` (fails), implement, run again (passes).

### Task 2: Route

**Files:** Create `app/api/manager/aligo-balance/route.ts`; Modify `tests/manager-api-matrix.mjs` (401 without a session,
403 without `dashboard`, 200/502/503 with it).

- [ ] `GET` → `{ counts, points, checkedAt }` (200), `{ error }` 503 without settings, 502 on Aligo failure/timeout/bad answer.

### Task 3: Card and window

**Files:** Create `app/manager-weve-7519/aligo-balance-card.tsx`; Modify `app/manager-weve-7519/page.tsx` (import,
`authHeaders` prop on `DashboardOverview`, render after the external cards).

- [ ] Card and window per the spec's What; Esc/outside click/× close; '다시 조회' refetches.

### Task 4: Mock, rules, verify

**Files:** Modify `scripts/manuals/mock-data.mjs` (route answer with the screenshot counts), `docs/WEVE_WORKING_RULES.md`
(one bullet).

- [ ] Check the card and window in the browser with the mock; `npm test`, `npx tsc --noEmit -p .`, `npm run build` pass.
