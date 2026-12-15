# 알림 아이콘과 공정표에 따른 현장 상태 자동 변경 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bell in the manager header with the office's shared notifications, and a 10-minute check that moves 계약 sites to 시공중 on their 공사 시작일 and asks whether 시공중 sites are finished after their last day.

**Architecture:** The decisions are pure functions in `app/lib/site-status-alerts.ts` (sites + dates + stored notifications + today → writes; a notification + action → result). A cron route applies them to Firestore (`officeSites`, new `managerNotifications`), called every 10 minutes by a GitHub Actions workflow. `/api/manager/notifications` lists and handles notifications for the `NotificationBell` component in the header.

**Tech Stack:** Next.js app router (TypeScript), Firestore REST helpers in `app/api/manager/firestore.ts`, Node test runner (`tests/*.test.mjs` importing `.ts` directly), lucide-react, Tailwind v4.

**Spec:** `docs/superpowers/specs/2026-12-15-site-status-notifications-design.md`

## Global Constraints

- Statuses are the strings '계약', '시공중', '완료' exactly (`SITE_STATUSES` in `office-ui.tsx`).
- Dates are `YYYY-MM-DD`; today is `todayInSeoul()`; 공사 시작일/마지막 날 are `schedule.startDate`/`schedule.endDate` of `buildMobileSites`.
- Notification ids: `site-start-<siteId>-<startDate>`, `site-finish-<siteId>-<endDate>`. Collection `managerNotifications`.
- '아직이에요' asks again after 3 days; handled notifications are kept 30 days.
- Permission for the bell and its API: `sites`. Firestore only (`canUseFirestoreOnServer()`); without it the bell shows nothing and the check does nothing.
- Copy (exact): start "공정표 시작일(M/D)이 되어 '계약' → '시공중'으로 바꿨어요." · finish "공정표 마지막 날(M/D)이 지났어요. 공사가 끝났나요?" · empty '새 알림이 없습니다.' · heading '알림', '처리 안 한 알림 N개', '처리한 알림 · 최근 30일' · buttons '확인', '완료로 변경', '아직이에요', '현장 보기'.
- Keep each existing file's line endings (`page.tsx` is mixed: edit with a CR-aware script; CRLF files with the Edit tool only for one-line edits). Minimal diffs. Never commit `.claude/` or `.superpowers/`.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. The check runs again the same day (every 10 minutes) → no second status write, no duplicate notification (Task 1 test `planSiteStatusAlerts is idempotent`).
2. A 계약 site whose start and last day are both past when this ships → moved to 시공중 and asked in the same run (Task 1 test `start and finish in one run`).
3. Staff set an auto-started site back to 계약 → it stays 계약 (Task 1 test `a site set back by hand is not moved again`).
4. '완료로 변경' pressed after someone already changed the site → no status write, closed with '이미 <status>' (Task 1 test `complete on a site that is no longer 시공중`).
5. A site form opened before the change and saved after → the stored status stays (Task 5 test `statusToSave keeps the stored status when unchanged`).

---

### Task 1: The rules (`site-status-alerts.ts`)

**Files:**
- Create: `app/lib/site-status-alerts.ts`
- Test: `tests/site-status-alerts.test.mjs`

**Interfaces:**
- Consumes: `buildMobileSites` (`app/lib/mobile-overview.ts`), `addDays` (`app/lib/schedule-calendar.ts`).
- Produces:
  ```ts
  export const ASK_AGAIN_DAYS = 3;
  export const KEEP_HANDLED_DAYS = 30;
  export type SiteNotificationKind = 'start' | 'finish';
  export type SiteNotificationState = 'open' | 'done' | 'later';
  export type SiteNotificationAction = 'ack' | 'complete' | 'later';
  export type SiteNotification = {
    id: string; kind: SiteNotificationKind; siteId: string; siteTitle: string; date: string; createdAt: string;
    state: SiteNotificationState; asked: number; askAgainOn?: string;
    doneAt?: string; doneBy?: string; doneAction?: SiteNotificationAction | 'auto'; note?: string;
  };
  export type StatusSite = { id: string; title: string; status: string; deleted: boolean; autoStartedFor: string; startDate: string; endDate: string };
  export type StatusPlan = {
    startSites: Array<{ siteId: string; startDate: string }>;
    create: SiteNotification[];
    reopen: Array<{ id: string; asked: number }>;
    autoClose: Array<{ id: string; note: string }>;
    prune: string[];
  };
  export function siteNotificationId(kind: SiteNotificationKind, siteId: string, date: string): string;
  export function statusSitesFrom(sites: Array<Record<string, unknown>>, estimates: Array<Record<string, unknown>>, today: string): StatusSite[];
  export function planSiteStatusAlerts(input: { sites: StatusSite[]; notifications: SiteNotification[]; today: string; nowIso: string }): StatusPlan;
  export function toSiteNotification(record: Record<string, unknown>): SiteNotification | null;
  export function splitNotifications(list: SiteNotification[], today: string): { open: SiteNotification[]; handled: SiteNotification[] };
  export function notificationText(notification: Pick<SiteNotification, 'kind' | 'date'>): string;
  export function parseNotificationAction(body: unknown): { ok: true; id: string; action: SiteNotificationAction } | { ok: false; error: string };
  export function decideNotificationAction(input: { notification: SiteNotification; action: SiteNotificationAction; siteStatus: string | null; today: string; nowIso: string; by: string }):
    | { ok: true; fields: Partial<SiteNotification>; completeSite: boolean }
    | { ok: false; error: string };
  ```

Rules the tests pin (spec §Rules):
- `statusSitesFrom`: one `StatusSite` per raw site (deleted ones too, `deleted: Boolean(deletedAt)`); `startDate`/`endDate` from `buildMobileSites({ sites, estimates, today, showVendors: false })` by id, '' when the site has no dated task or is not listed (완료·보류·deleted); `autoStartedFor` from the raw field, else ''.
- start: `status === '계약' && !deleted && startDate && startDate <= today && autoStartedFor !== startDate` → `startSites` + a new open start notification (unless that id exists). Such a site counts as 시공중 for the finish rule in the same run.
- finish: effective status '시공중', not deleted, `endDate && endDate < today` → new open finish notification `asked: 1` unless the id exists; an existing 'later' one with `askAgainOn <= today` → `reopen` with `asked + 1`.
- autoClose (finish notifications in 'open' or 'later' only): site missing or deleted → note '현장이 휴지통에 있음'; effective status not '시공중' → `이미 ${status}`; `site.endDate !== notification.date` → '공정표가 바뀜'. Start notifications are never auto-closed.
- prune: state 'done' with `doneAt` date older than `today - 30` days.
- `splitNotifications`: open = state 'open', newest `createdAt` first; handled = 'done' or 'later' with `doneAt` within 30 days, newest `doneAt` first.
- `notificationText`: M/D without leading zeros (2026-12-05 → 12/5).
- `decideNotificationAction`: not open → error '이미 처리된 알림입니다.'; 'ack' only for start, 'complete'/'later' only for finish, else error '이 알림에서는 할 수 없는 동작입니다.'; 'complete' with `siteStatus !== '시공중'` → ok, `completeSite: false`, fields `{ state: 'done', doneAt: nowIso, doneBy: by, doneAction: 'auto', note: `이미 ${siteStatus || '없는 현장'}` }`; 'complete' on 시공중 → `completeSite: true`, fields `{ state: 'done', doneAt: nowIso, doneBy: by, doneAction: 'complete' }`; 'later' → `{ state: 'later', askAgainOn: today + 3, doneAt, doneBy, doneAction: 'later' }`; 'ack' → `{ state: 'done', doneAt, doneBy, doneAction: 'ack' }`.

- [ ] **Step 1: Write the failing tests** in `tests/site-status-alerts.test.mjs` (fixtures: `site({ ... })` → StatusSite with defaults `{ id: 's1', title: '산본 321동', status: '계약', deleted: false, autoStartedFor: '', startDate: '2026-12-15', endDate: '2026-12-28' }`, today '2026-12-15', nowIso '2026-12-15T00:10:00.000Z'):
  - `a 계약 site moves on its start day`: plan.startSites deepEqual `[{ siteId: 's1', startDate: '2026-12-15' }]`; create has one `{ id: 'site-start-s1-2026-12-15', kind: 'start', state: 'open', asked: 1, date: '2026-12-15', siteTitle: '산본 321동', createdAt: nowIso }`.
  - `not before the start day`: startDate '2026-12-16' → empty plan.
  - `planSiteStatusAlerts is idempotent`: autoStartedFor '2026-12-15' and the start notification stored → every list empty.
  - `a site set back by hand is not moved again`: status '계약', autoStartedFor '2026-12-15' → startSites empty.
  - `a moved start date moves it again`: autoStartedFor '2026-12-01', startDate '2026-12-15' → moved.
  - `start and finish in one run`: startDate '2026-12-01', endDate '2026-12-10' → startSites has s1 and create has both `site-start-s1-2026-12-01` and `site-finish-s1-2026-12-10`.
  - `finish waits for the day after the last day`: status '시공중', endDate '2026-12-15' → no finish; endDate '2026-12-14' → finish created.
  - `보류, 완료, deleted and undated sites are left alone`: each gives an empty plan.
  - `asks again after 아직이에요`: stored finish 'later' askAgainOn '2026-12-15', asked 1 → reopen `[{ id, asked: 2 }]`; askAgainOn '2026-12-16' → no reopen.
  - `stale questions close themselves`: open finish for s1 with site status '완료' → autoClose note '이미 완료'; site endDate moved to '2026-12-20' → note '공정표가 바뀜'; site deleted → '현장이 휴지통에 있음'.
  - `old handled notifications are pruned`: done, doneAt '2026-11-14T…' → prune; doneAt '2026-11-15T…' → kept.
  - `statusSitesFrom reads the schedule estimate`: a site with a 최종안 whose scheduleJson has tasks 12/15–12/16 and 12/17–12/20 → startDate '2026-12-15', endDate '2026-12-20'; a site without estimates → '' and ''.
  - `splitNotifications` order and 30-day window; `notificationText` exact copy for both kinds with '12/5'.
  - `decideNotificationAction`: each branch above, including `complete on a site that is no longer 시공중` (siteStatus '완료' → completeSite false, note '이미 완료').
  - `parseNotificationAction`: rejects a missing id, an unknown action, a non-object.
- [ ] **Step 2: Run** `node --test tests/site-status-alerts.test.mjs` → FAIL (module not found).
- [ ] **Step 3: Implement** the exports above in `app/lib/site-status-alerts.ts` (relative `.ts` imports like the other `app/lib` files so Node tests load it).
- [ ] **Step 4: Run** `node --test tests/site-status-alerts.test.mjs` → all pass.
- [ ] **Step 5: Commit** `app/lib/site-status-alerts.ts tests/site-status-alerts.test.mjs`.

### Task 2: Store, the check, the cron route and the workflow

**Files:**
- Create: `app/api/manager/_notifications-store.ts`, `app/api/manager/_site-status-run.ts`, `app/api/cron/site-status/route.ts`, `.github/workflows/site-status.yml`
- Modify: `app/api/manager/_site-fields.ts` (add `'autoStartedFor'` to `SERVER_WRITTEN_SITE_FIELDS`, with a comment line naming the cron), `tests/site-fields.test.mjs` (the `PROTECTED_SITE_FIELDS` list gains it)

**Interfaces:**
- Consumes: Task 1 (`statusSitesFrom`, `planSiteStatusAlerts`, `toSiteNotification`, types); `listFirestoreCollection`, `patchFirestoreFields`, `deleteFirestoreDocument`, `canUseFirestoreOnServer` (`firestore.ts`); `FirestoreConflictError` (`_firestore-rest.ts`); `isCronAuthorized` (`app/lib/push-rules.ts`); `todayInSeoul`.
- Produces:
  ```ts
  // _notifications-store.ts
  export const NOTIFICATIONS_COLLECTION = 'managerNotifications';
  export async function listSiteNotifications(): Promise<SiteNotification[]>;
  export async function getSiteNotification(id: string): Promise<SiteNotification | null>;
  export async function createSiteNotification(notification: SiteNotification): Promise<boolean>; // false when it already existed ({ exists: false } precondition, FirestoreConflictError)
  export async function updateSiteNotification(id: string, fields: Partial<SiteNotification>): Promise<void>; // { exists: true }
  export async function deleteSiteNotification(id: string): Promise<void>;
  // _site-status-run.ts
  export async function runSiteStatusCheck(nowMs?: number): Promise<{ started: number; created: number; reopened: number; closed: number; pruned: number }>;
  ```
- `runSiteStatusCheck`: read `officeSites` (`_id, title, status, deletedAt, autoStartedFor`) and `siteEstimates` (`siteId, versionType, updatedAt, createdAt, scheduleJson, holidaysJson, deletedAt`) with the service account, then apply the plan in order: each start site → `patchFirestoreFields('officeSites', id, { status: '시공중', autoStartedFor, updatedAt: nowIso }, { precondition: { exists: true } })` (this bumps the office change marker); create; reopen (`{ state: 'open', asked, createdAt: nowIso }` and clear `askAgainOn`, `doneAt`, `doneBy`, `doneAction`); autoClose (`{ state: 'done', doneAt: nowIso, doneBy: '', doneAction: 'auto', note }`); prune. One failed write is logged and the rest go on.
- The route: `POST`, `runtime = 'nodejs'`, `maxDuration = 60`, same secret handling and messages shape as `/api/cron/kakao-bizform`; without `canUseFirestoreOnServer()` → `{ skipped: 'Firestore 설정 없음' }`.
- The workflow: copy of `kakao-bizform-sync.yml` with name 'Site status check', cron `'*/10 * * * *'`, step 'Check site status' posting to `${SITE_URL}/api/cron/site-status`, header comment naming the spec.

- [ ] **Step 1:** Update `tests/site-fields.test.mjs`'s expected `PROTECTED_SITE_FIELDS` with `'autoStartedFor'`; run `node --test tests/site-fields.test.mjs` → FAIL.
- [ ] **Step 2:** Add the field in `_site-fields.ts`; run it again → PASS.
- [ ] **Step 3:** Write the store, the run, the route and the workflow as above.
- [ ] **Step 4:** `npx tsc --noEmit -p .` → no errors; `npm test` → all pass.
- [ ] **Step 5: Commit** these files.

### Task 3: The notifications API

**Files:**
- Create: `app/api/manager/notifications/route.ts`

**Interfaces:**
- Consumes: Task 1 (`splitNotifications`, `parseNotificationAction`, `decideNotificationAction`), Task 2 store; `requireManager(request, { anyOf: ['sites'] })`; `getFirestoreDocument`, `patchFirestoreFields`; `shouldCloseLinkOnSave` (`_progress-link-rules.ts`), `saveSiteProgressFields` (`_progress-store.ts`).
- Produces: `GET` → `{ open: SiteNotification[]; handled: SiteNotification[] }` (no Firestore → `{ open: [], handled: [] }`); `POST { id, action }` → `{ notification: SiteNotification; siteStatus?: '완료' }`; errors `{ error }` with 400 (bad body), 404 ('알림을 찾지 못했습니다.'), 409 (decide error), 503 (no Firestore on POST). Responses `Cache-Control: no-store`.
- 'complete' with `completeSite: true`: patch `officeSites/<siteId>` `{ status: '완료', updatedAt: nowIso }` (`exists: true`), then if `shouldCloseLinkOnSave('시공중', '완료', site.progressEnabled === true)` call `saveSiteProgressFields(siteId, { progressEnabled: false })` inside try/catch (log only), then update the notification. `by` = `session.name`.

- [ ] **Step 1:** Write the route.
- [ ] **Step 2:** `npx tsc --noEmit -p .` → no errors.
- [ ] **Step 3: Commit.**

### Task 4: The bell and the header

**Files:**
- Create: `app/manager-weve-7519/notification-bell.tsx`
- Modify: `app/manager-weve-7519/page.tsx` (header only, plus the bell's props)

**Interfaces:**
- Consumes: Task 3 API; Task 1 `notificationText`, `SiteNotification`; `ManualDownloadButton`; `DASHBOARD_SITE_PANEL_ID`.
- Produces:
  ```ts
  export function NotificationBell(props: {
    authHeaders: () => Record<string, string>;
    refreshSeconds: number;
    siteTitle: (siteId: string) => string | undefined; // live title, else the stored one
    onOpenSite: (siteId: string) => void;
    onSiteChanged: () => void; // after 완료로 변경
    onError: (message: string) => void;
  }): JSX.Element;
  ```
- Looks and behaves as the spec's §The screen and the approved mockup: 36px bell (`Bell`, `aria-label="알림 N개"`), red badge `#e5484d` with white ring, '99+' over 99; panel `w-[min(400px,calc(100vw-24px))]`, right-aligned under the bell, open list max ~60vh scrolling, handled list at 60% opacity with '<doneBy> 확인 · M/D' ('완료로 변경'/'아직이에요' for those actions, '자동으로 닫힘 · <note>' for auto); icons `Hammer` on `#efeafa`/`#6341a3`, `CheckCircle2` on `#e8f5ed`/`#277a46`; kind line '공사 시작' / '완료 확인' (+ ' · 다시 물어봄' when `asked > 1`) and the created time; button row gets `text-xs font-bold` on the container. Loads on mount, every `refreshSeconds`, after each action; Esc, outside click and 현장 보기 close it; buttons disabled while their request runs; errors go to `onError`.
- page.tsx header: the h1 and `<ManualDownloadButton …/>` in `<div className="mt-1 flex flex-wrap items-center gap-3">` (h1 loses its `mt-1`); in the right group, where the manual button was, `{hasAnyPermission(currentUser, ['sites']) && <NotificationBell … />}` with `onOpenSite` = if the dashboard tab is visible: `switchTab('dashboard')`, `setSelectedDashboardSiteId(siteId)`, then scroll `#dashboard-site-panel` into view on the next frame; else `switchTab('sites')`. `onSiteChanged` = `refreshOfficeData()`. `onError` = `setError`. `siteTitle` from `officeData.sites`.

- [ ] **Step 1:** Write the component and the header edit.
- [ ] **Step 2:** `npx tsc --noEmit -p .` → no errors.
- [ ] **Step 3:** Check the screen in the scratchpad harness with the real component and a mocked `fetch` (open, handled, empty, 0 badge, 99+): bell where the manual button was, manual button beside the title, panel as the mockup. Screenshot.
- [ ] **Step 4: Commit.**

### Task 5: A site form opened before the change keeps the stored status

**Files:**
- Create: `app/lib/site-form-status.ts`
- Modify: `app/manager-weve-7519/customer-site-form.tsx`
- Test: `tests/site-form-status.test.mjs`

**Interfaces:**
- Produces: `export function statusToSave(mode: 'new' | 'edit', openedStatus: string, chosenStatus: string): string | undefined` — new → chosen; edit → chosen when it differs from opened, else `undefined`.
- The form keeps the status it opened with (state initialised once from `site?.status`, reset only when a different site opens) and builds `data` with `status` only when `statusToSave` returns a value.

- [ ] **Step 1: Write the failing tests**: `statusToSave('new', '', '상담중') === '상담중'`; `statusToSave('edit', '계약', '계약') === undefined` (named `statusToSave keeps the stored status when unchanged`); `statusToSave('edit', '계약', '보류') === '보류'`.
- [ ] **Step 2: Run** `node --test tests/site-form-status.test.mjs` → FAIL.
- [ ] **Step 3: Implement** and use it in the form.
- [ ] **Step 4: Run** the test → PASS; `npx tsc --noEmit -p .` → no errors.
- [ ] **Step 5: Commit.**

### Task 6: Rules doc, full check, PR

**Files:**
- Modify: `docs/WEVE_WORKING_RULES.md` (Manager UX: header and bell; Schedule Calendar: the automation, the cron, `autoStartedFor`, the form's status rule)

- [ ] **Step 1:** Add the bullets (CRLF file: CR-aware edit).
- [ ] **Step 2:** `npm test` → all pass; `npx tsc --noEmit -p .` → clean; `npm run build` → succeeds.
- [ ] **Step 3:** A fresh reviewer reads the whole branch against the spec; fix what it finds.
- [ ] **Step 4:** Commit, push `feat/site-status-notifications`, open the PR (body: what changed, what was checked, that the workflow needs the existing `CRON_SECRET`/`SITE_URL` secrets, which it shares with the Kakao sync), turn on Auto-fix.
