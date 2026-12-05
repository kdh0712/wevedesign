# 공정 일정 문자 보내기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From 견적 작업 → 공정 일정, send each 협력업체 on the 공정표 one Aligo SMS/LMS with the site address, its dates and the door codes, and show who has been told and which tasks have no vendor.

**Architecture:** A pure rules module (`app/lib/schedule-sms.ts`) builds the groups, the message and the statuses for both the popup preview and the server. A Firestore-only manager API (`/api/manager/schedule-sms`) resolves receivers from 협력업체, sends one Aligo `/send/` call per vendor and keeps a per-site send log. The popup is a new component file used by the estimate page.

**Tech Stack:** Next.js 16 route handlers, React client component, Firestore REST helpers in `app/api/manager/firestore.ts`, `node --test` with TypeScript type stripping (imports inside tested files use `.ts` extensions).

**Spec:** `docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md`

## Global Constraints

- Every manager route calls `requireManager(request, { anyOf: ['estimates'] })`; the browser sends `Authorization: Bearer` via the page's `authHeaders`.
- Receivers come from the stored vendor (`officeFirestoreCollections.vendor`), never from the request; only `normalizeKoreanMobile` numbers.
- Aligo env reused: `ALIGO_API_KEY`, `ALIGO_USER_ID`, `ALIGO_SENDER_PHONE`, `ALIGO_TEST_MODE=Y` → `testmode_yn=Y`; URL `ALIGO_SMS_API_URL` or `https://apis.aligo.in/send/`.
- Message first line `[위브디자인] 공정 일정 안내`; LMS title `공정 일정 안내`; blank site password → `비밀번호 없음`.
- Limits: site/entrance password 40 chars, common memo 300, vendor memo 200, 50 vendors per send, 30 tasks per vendor; LMS body ≤ 2,000 EUC-KR bytes.
- Cost line: LMS 25.9원 × N (VAT 별도).
- Files with mixed CRLF/LF (`app/manager-weve-7519/estimate/page.tsx` is LF-checked-out; keep each file's existing line endings). Commit messages in English.

## Review Focus

- A vendor assigned to two tasks (e.g. 목공 twice) gets one message with both dates, sorted by start date.
- A task with a vendor but no start date, or no name (the empty placeholder task), is never sent and never counted as 담당자 미정.
- A vendor whose phone is a landline or blank cannot be selected in the popup, and the server refuses it even if sent.
- Editing a task's dates after a send shows '보낸 뒤 일정 바뀜' for that vendor only.
- Typed emoji are stripped in both preview and sent text, so they are identical.

---

### Task 1: Rules module

**Files:**
- Create: `app/lib/schedule-sms.ts`
- Test: `tests/schedule-sms.test.mjs`

**Interfaces:**
- Produces:
  - `type ScheduleSmsTask = { name: string; startDate: string; endDate: string }`
  - `type ScheduleSmsSourceTask = ScheduleSmsTask & { id: string; vendorId: string; vendorName: string; vendorPhone: string }`
  - `type ScheduleSmsVendorInfo = { _id?: string; name?: string; manager?: string; phone?: string }`
  - `type ScheduleSmsVendorGroup = { vendorId: string; label: string; phone: string; mobile: string | null; tasks: (ScheduleSmsTask & { id: string })[] }`
  - `groupScheduleByVendor(tasks: ScheduleSmsSourceTask[], vendors: ScheduleSmsVendorInfo[]): { groups: ScheduleSmsVendorGroup[]; unassigned: (ScheduleSmsTask & { id: string })[] }` — counts only tasks with a trimmed name and an ISO start date; end date falls back to start; groups in order of first start date, label `name · manager` from the current vendor list (fallback task.vendorName).
  - `formatSmsDate(date: string, today: string): string` → `12월 8일(월)`, with `2027년 ` prefix when the year differs from `today`'s.
  - `formatSmsTaskLine(task: ScheduleSmsTask, today: string): string` → `12월 8일(월) ~ 12월 10일(수) 목공` / `12월 15일(월) 목공 마감`.
  - `type ScheduleSmsShared = { address: string; sitePassword: string; entranceEnabled: boolean; entrancePassword: string; commonMemo: string }`
  - `buildScheduleSmsText(shared: ScheduleSmsShared, tasks: ScheduleSmsTask[], vendorMemo: string, today: string): string`
  - `stripSmsUnsupported(text: string): string` (removes astral-plane chars, U+FE0F, U+200D, U+2600–U+27BF)
  - `smsByteLength(text: string): number` (ASCII 1, else 2), `smsMessageType(text: string): 'SMS' | 'LMS'` (≤ 90 → SMS)
  - `SCHEDULE_SMS_LIMITS`, `SCHEDULE_SMS_LMS_PRICE = 25.9`
  - `type ScheduleSmsLastSent = { at: string; by: string; tasks: ScheduleSmsTask[]; testMode?: boolean; msgType?: string; msgId?: string }`, `type ScheduleSmsLastError = { at: string; by: string; error: string }`, `type ScheduleSmsVendorLog = { lastSent?: ScheduleSmsLastSent; lastError?: ScheduleSmsLastError }`
  - `vendorShareStatus(tasks: ScheduleSmsTask[], log: ScheduleSmsVendorLog | undefined): 'none' | 'sent' | 'changed' | 'failed'` — failed when lastError is newer than lastSent; changed when the sorted (name,start,end) list differs.
  - `type ScheduleSmsRequest = ScheduleSmsShared-without-address & { siteId: string; recipients: { vendorId: string; memo: string; tasks: ScheduleSmsTask[] }[] }`
  - `parseScheduleSmsRequest(body: unknown): { ok: true; value: ScheduleSmsRequest } | { ok: false; error: string }` — trims, enforces limits, refuses empty/duplicate vendorIds, invalid dates, end before start.

- [ ] **Step 1:** Write tests: grouping (two tasks one vendor sorted; placeholder/no-date tasks ignored; unassigned list; landline → `mobile: null`), `formatSmsDate('2026-12-08','2026-12-05') === '12월 8일(화)'` (check real weekday), other-year prefix, one-day line, message for one task with all lines and exact text, message with switch off and blank password (`현장 비밀번호: 비밀번호 없음`, no 공동현관 line, no 안내/추가 lines), multi-task `일정:` block with `- ` lines, emoji stripped, byte length/SMS-LMS threshold at 90, status none/sent/changed/failed, request validation errors.
- [ ] **Step 2:** Run `node --test tests/schedule-sms.test.mjs` → fails (module missing).
- [ ] **Step 3:** Implement the module.
- [ ] **Step 4:** Run the test → passes; run `npm test` → all pass.
- [ ] **Step 5:** Commit `Add schedule SMS rules`.

### Task 2: Aligo SMS sender, send log store and API route

**Files:**
- Create: `app/api/manager/_aligo-sms.ts`, `app/api/manager/_schedule-sms-store.ts`, `app/api/manager/schedule-sms/route.ts`
- Test: `tests/schedule-sms-aligo.test.mjs`
- Modify: `tests/manager-api-matrix.mjs` (new rows), `docs/KAKAO_BIZFORM_SETUP.md`, `docs/WEVE_WORKING_RULES.md`

**Interfaces:**
- Consumes: Task 1 `parseScheduleSmsRequest`, `buildScheduleSmsText`, `smsMessageType`, types.
- Produces:
  - `readAligoSmsConfig(env?): { apiKey; userId; sender; testMode: boolean; url } | null`
  - `sendAligoSms(input: { receiver: string; message: string; msgType: 'SMS' | 'LMS'; title?: string }, env?): Promise<{ ok: true; msgId: string; msgType: string; testMode: boolean } | { ok: false; error: string }>` — form fields `key,user_id,sender,receiver,msg,msg_type,title(LMS only),testmode_yn`; success only when `Number(result_code) === 1` and `error_cnt` is not > 0.
  - Store: `SCHEDULE_SMS_COLLECTION = 'scheduleSmsLogs'`, `readScheduleSmsLog(siteId): Promise<{ settings: {...} | null; vendors: Record<string, ScheduleSmsVendorLog> }>`, `writeScheduleSmsLog(siteId, fields: { settings?; vendors: Record<string, ScheduleSmsVendorLog> })` via `patchFirestoreFields` with keys `settings`, `updatedAt`, `vendor:<id>`.
  - Route: `GET ?siteId=` → `{ configured, testMode, storeReady, settings, vendors }`; `POST` → `{ results: { vendorId, ok, error?, sentAt?, testMode? }[], vendors }`. Order: auth → store ready (503) → parse (400) → Aligo config (503) → site (404) → per vendor (5 at a time).

- [ ] **Step 1:** Write `tests/schedule-sms-aligo.test.mjs` with a stubbed `fetch`: form fields sent (LMS includes title, SMS has none, `testmode_yn=Y` only with `ALIGO_TEST_MODE=Y`), `result_code: -101` → `{ ok: false, error: '인증오류입니다.' }`, missing config → `null`.
- [ ] **Step 2:** Run it → fails.
- [ ] **Step 3:** Implement sender, store and route (`export const maxDuration = 60`).
- [ ] **Step 4:** Run tests → pass. Add matrix rows: GET/POST as `missing` 401; as `sites`, `consult`, `sales` 403; as `estimates` and `admin` not auth-blocked (POST body `{ siteId: 'none', recipients: [] }`).
- [ ] **Step 5:** Docs: SMS env + fixed-IP caveat in `KAKAO_BIZFORM_SETUP.md`; rules in `WEVE_WORKING_RULES.md` (Schedule Calendar + External Services).
- [ ] **Step 6:** Commit `Add schedule SMS API`.

### Task 3: Popup in 공정 일정

**Files:**
- Create: `app/manager-weve-7519/estimate/schedule-sms-dialog.tsx`
- Modify: `app/manager-weve-7519/estimate/page.tsx` (button beside '달력 출력', state, render, 미정 click → `setScheduleEditor(task)`)

**Interfaces:**
- Consumes: Task 1 functions; Task 2 GET/POST shapes.
- Produces: `ScheduleSmsDialog({ siteId, siteAddress, tasks: ScheduleSmsSourceTask[], vendors, authHeaders: () => HeadersInit, hasUnsavedChanges: boolean, onEditTask: (taskId: string) => void, onClose })`.

- [ ] **Step 1:** Build the dialog per the spec's What section (shared inputs, switch, vendor rows with checkbox/status/memo/preview, 담당자 미정 list, cost line, confirm step, unsaved-changes block, GET on open, POST on confirm then refresh statuses from the response).
- [ ] **Step 2:** Wire the page; tasks passed with `endDate: adjustedTaskEndDate(task, holidaySet)`.
- [ ] **Step 3:** `npm run build` passes; local browser: open the popup with test data, check toggles, preview, 미정 list, disabled send without Firestore/Aligo (no real send).
- [ ] **Step 4:** Commit `Add schedule SMS popup to the schedule tab`.

### Task 4: Verify and hand over

- [ ] `npm test`, `node tests/manager-api-matrix.mjs` against `npm run dev` with test `.env.local`, `npm run build`.
- [ ] Push `claude/schedule-sms-share`; write the Korean PR title/body to the shared notes folder.
