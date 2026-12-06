// 공정 일정 문자 보내기 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md): the vendors on the 공정표,
// the message each one gets and whether it has been sent. Shared by the popup (preview) and the server (the sent text),
// so what staff see is exactly what goes out.
import { normalizeKoreanMobile } from './alert-phones.ts';
import { addDays, isWeekendDate } from './schedule-calendar.ts';

// skipWeekends: the task does not work on Saturday or Sunday (spec 2026-12-06-schedule-weekends-vendor-fields).
export type ScheduleSmsTask = { name: string; startDate: string; endDate: string; skipWeekends?: boolean };
export type ScheduleSmsListedTask = ScheduleSmsTask & { id: string };
export type ScheduleSmsSourceTask = ScheduleSmsListedTask & { vendorId: string; vendorName: string; vendorPhone: string };
// smsSenderId: our 담당자 whose number texts this vendor (app/lib/sms-senders.ts); '' = the default number.
export type ScheduleSmsVendorInfo = { _id?: string; name?: string; manager?: string; phone?: string; smsSenderId?: string };

export type ScheduleSmsVendorGroup = {
  vendorId: string;
  label: string;
  phone: string;
  // The phone as a mobile number, or null when it cannot receive a text (landline, blank, vendor gone).
  mobile: string | null;
  senderId: string;
  tasks: ScheduleSmsListedTask[];
};

export type ScheduleSmsShared = {
  address: string;
  sitePassword: string;
  entranceEnabled: boolean;
  entrancePassword: string;
  commonMemo: string;
};

// from: whose number it went out from (the 담당자's name, or '기본 번호').
export type ScheduleSmsLastSent = { at: string; by: string; tasks: ScheduleSmsTask[]; testMode?: boolean; msgType?: string; msgId?: string; from?: string };
// uncertain: Aligo gave no clear answer (timeout, error page), so the text may have gone out.
export type ScheduleSmsLastError = { at: string; by: string; error: string; uncertain?: boolean };
// lastSent is the last real send; a test-mode send (ALIGO_TEST_MODE) goes to lastTest, so it never counts as told.
export type ScheduleSmsVendorLog = { lastSent?: ScheduleSmsLastSent; lastTest?: ScheduleSmsLastSent; lastError?: ScheduleSmsLastError };
export type ScheduleSmsStatus = 'none' | 'sent' | 'changed' | 'failed' | 'unknown' | 'test';

// Checked when the popup opens: everyone not told these dates yet. Already told (sent) and maybe told (unknown) are not,
// so a click never repeats a paid text by accident.
export const isScheduleSmsPreselected = (status: ScheduleSmsStatus) => status !== 'sent' && status !== 'unknown';

// The confirm button ignores clicks this soon after the send button opened it, so a double-click cannot confirm.
export const SCHEDULE_SMS_CONFIRM_GUARD_MS = 700;
export const scheduleSmsConfirmReady = (openedAt: number, now: number) => openedAt > 0 && now - openedAt >= SCHEDULE_SMS_CONFIRM_GUARD_MS;

export type ScheduleSmsRecipient = { vendorId: string; memo: string; tasks: ScheduleSmsTask[] };
export type ScheduleSmsRequest = Omit<ScheduleSmsShared, 'address'> & { siteId: string; recipients: ScheduleSmsRecipient[] };

export const SCHEDULE_SMS_LIMITS = {
  password: 40,
  commonMemo: 300,
  vendorMemo: 200,
  taskName: 60,
  recipients: 50,
  tasksPerVendor: 30,
  // Aligo's limit for one LMS body, in EUC-KR bytes.
  messageBytes: 2000,
} as const;

// Aligo FAQ (posted 2023-04), won per message, VAT extra.
export const SCHEDULE_SMS_SMS_PRICE = 8.4;
export const SCHEDULE_SMS_LMS_PRICE = 25.9;

export function estimateScheduleSmsCost(types: ('SMS' | 'LMS')[]): { sms: number; lms: number; won: number } {
  const sms = types.filter((type) => type === 'SMS').length;
  const lms = types.length - sms;
  return { sms, lms, won: Math.round((sms * SCHEDULE_SMS_SMS_PRICE + lms * SCHEDULE_SMS_LMS_PRICE) * 10) / 10 };
}

// Today's date in Korea (UTC+9, no daylight saving), for the year shown in the dates.
export const koreaToday = (now: number = Date.now()) => new Date(now + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
export const SCHEDULE_SMS_TITLE = '공정 일정 안내';
const HEADLINE = `[위브디자인] ${SCHEDULE_SMS_TITLE}`;
const NO_PASSWORD = '비밀번호 없음';
const SMS_MAX_BYTES = 90;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

const isIsoDate = (value: string) => {
  if (!ISO_DATE.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
};

// The carriers' text systems use EUC-KR, and texts need no emoji: every emoji would arrive as '?'. Dropped: anything outside
// the basic plane, emoji joiners, variation selectors and keycaps, and every emoji-capable (Extended_Pictographic)
// character except the 16 that EUC-KR (KS X 1001) can show. The rule is a fixed list, so the browser preview and the
// server's text are always the same.
const EUC_KR_PICTOGRAPHS = new Set('™↔↕↖↗↘↙▶◀☎♀♂♠♣♥♨');
const EMOJI_MARKS = new Set([0x200d, 0x20e3, 0xfe0e, 0xfe0f]);
const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

export function stripSmsUnsupported(text: string): string {
  return Array.from(String(text ?? ''))
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      if (code > 0xffff || EMOJI_MARKS.has(code)) return false;
      return !PICTOGRAPHIC.test(character) || EUC_KR_PICTOGRAPHS.has(character);
    })
    .join('');
}

const clean = (value: unknown) => stripSmsUnsupported(typeof value === 'string' ? value : '').trim();

// EUC-KR size as Aligo counts it: ASCII is one byte, Korean and other characters two.
export function smsByteLength(text: string): number {
  let bytes = 0;
  for (const character of String(text ?? '')) bytes += (character.codePointAt(0) ?? 0) <= 0x7f ? 1 : 2;
  return bytes;
}

export function smsMessageType(text: string): 'SMS' | 'LMS' {
  return smsByteLength(text) <= SMS_MAX_BYTES ? 'SMS' : 'LMS';
}

export function formatSmsDate(date: string, today: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  const label = `${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일(${WEEKDAYS[day.getUTCDay()]})`;
  return date.slice(0, 4) === today.slice(0, 4) ? label : `${date.slice(0, 4)}년 ${label}`;
}

// A weekend-skipping task whose range has a Saturday or Sunday in it, so the vendor does not read the range as every day.
function spansWeekend(task: ScheduleSmsTask): boolean {
  if (task.skipWeekends !== true || !task.endDate) return false;
  for (let day = task.startDate; day && day <= task.endDate; day = addDays(day, 1)) if (isWeekendDate(day)) return true;
  return false;
}

export function formatSmsTaskLine(task: ScheduleSmsTask, today: string): string {
  const name = clean(task.name);
  const start = formatSmsDate(task.startDate, today);
  const end = task.endDate && task.endDate !== task.startDate ? ` ~ ${formatSmsDate(task.endDate, today)}` : '';
  return `${start}${end} ${name}${spansWeekend(task) ? ' (주말 제외)' : ''}`;
}

const byStart = (a: ScheduleSmsTask, b: ScheduleSmsTask) =>
  a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate) || a.name.localeCompare(b.name);

// Only tasks with a name and a start date count: the 공정표 keeps an empty placeholder task, and an undated task has no
// day to tell anyone. A dated task with no 담당자 is 담당자 미정. The current vendor list gives the name and phone; the
// copy saved in the task is the fallback for a vendor that is no longer listed.
export function groupScheduleByVendor(
  tasks: ScheduleSmsSourceTask[],
  vendors: ScheduleSmsVendorInfo[],
): { groups: ScheduleSmsVendorGroup[]; unassigned: ScheduleSmsListedTask[] } {
  const dated = tasks
    .map((task) => ({ ...task, name: String(task.name || '').trim(), startDate: String(task.startDate || '') }))
    .filter((task) => task.name && isIsoDate(task.startDate))
    .map((task) => ({ ...task, endDate: isIsoDate(String(task.endDate || '')) && task.endDate >= task.startDate ? task.endDate : task.startDate }))
    .sort(byStart);

  const groups = new Map<string, ScheduleSmsVendorGroup>();
  const unassigned: ScheduleSmsListedTask[] = [];
  for (const task of dated) {
    const listed = { id: task.id, name: task.name, startDate: task.startDate, endDate: task.endDate, ...(task.skipWeekends === true ? { skipWeekends: true } : {}) };
    const vendorId = String(task.vendorId || '').trim();
    if (!vendorId) {
      unassigned.push(listed);
      continue;
    }
    let group = groups.get(vendorId);
    if (!group) {
      const vendor = vendors.find((item) => item._id === vendorId);
      const label = vendor ? [vendor.name, vendor.manager].map((part) => String(part || '').trim()).filter(Boolean).join(' · ') : '';
      const phone = vendor ? String(vendor.phone || '').trim() : String(task.vendorPhone || '').trim();
      group = {
        vendorId,
        label: label || String(task.vendorName || '').trim() || '이름 없는 업체',
        phone,
        mobile: vendor ? normalizeKoreanMobile(phone) : null,
        senderId: String(vendor?.smsSenderId || '').trim(),
        tasks: [],
      };
      groups.set(vendorId, group);
    }
    group.tasks.push(listed);
  }
  return { groups: Array.from(groups.values()), unassigned };
}

export function buildScheduleSmsText(shared: ScheduleSmsShared, tasks: ScheduleSmsTask[], vendorMemo: string, today: string): string {
  const lines = [HEADLINE, `현장: ${clean(shared.address) || '주소 없음'}`];
  const taskLines = [...tasks].sort(byStart).map((task) => formatSmsTaskLine(task, today));
  if (taskLines.length === 1) lines.push(`일정: ${taskLines[0]}`);
  else lines.push('일정:', ...taskLines.map((line) => `- ${line}`));
  lines.push(`현장 비밀번호: ${clean(shared.sitePassword) || NO_PASSWORD}`);
  if (shared.entranceEnabled) lines.push(`공동현관 비밀번호: ${clean(shared.entrancePassword) || NO_PASSWORD}`);
  const commonMemo = clean(shared.commonMemo);
  if (commonMemo) lines.push(`안내: ${commonMemo}`);
  const memo = clean(vendorMemo);
  if (memo) lines.push(`추가: ${memo}`);
  return lines.join('\n');
}

const scheduleKey = (tasks: ScheduleSmsTask[]) =>
  JSON.stringify(
    [...tasks]
      .map((task) => ({ name: String(task.name || '').trim(), startDate: task.startDate, endDate: task.endDate || task.startDate }))
      .sort(byStart)
      .map((task) => [task.name, task.startDate, task.endDate]),
  );

export function vendorShareStatus(tasks: ScheduleSmsTask[], log: ScheduleSmsVendorLog | undefined): ScheduleSmsStatus {
  const lastSent = log?.lastSent;
  const lastTest = log?.lastTest;
  const lastError = log?.lastError;
  const lastSuccessAt = [lastSent?.at, lastTest?.at].filter(Boolean).sort().pop() || '';
  if (lastError && lastError.at > lastSuccessAt) return lastError.uncertain ? 'unknown' : 'failed';
  if (lastSent) return scheduleKey(lastSent.tasks || []) === scheduleKey(tasks) ? 'sent' : 'changed';
  return lastTest ? 'test' : 'none';
}

// The send log (Firestore scheduleSmsLogs, one document per site): `settings` and one top-level field per vendor, so a
// send writes only its own vendors' fields and two people sending to different vendors never overwrite each other.
export type ScheduleSmsSettings = { sitePassword: string; entrancePassword: string; entranceEnabled: boolean };
export type ScheduleSmsLog = { settings: ScheduleSmsSettings | null; vendors: Record<string, ScheduleSmsVendorLog> };

const VENDOR_FIELD_PREFIX = 'vendor:';
export const scheduleSmsVendorField = (vendorId: string) => `${VENDOR_FIELD_PREFIX}${vendorId}`;

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function scheduleSmsLogFromRecord(record: Record<string, unknown> | null): ScheduleSmsLog {
  if (!record) return { settings: null, vendors: {} };
  const rawSettings = record.settings;
  const settings = isObject(rawSettings)
    ? {
        sitePassword: typeof rawSettings.sitePassword === 'string' ? rawSettings.sitePassword : '',
        entrancePassword: typeof rawSettings.entrancePassword === 'string' ? rawSettings.entrancePassword : '',
        entranceEnabled: rawSettings.entranceEnabled === true,
      }
    : null;
  const vendors: Record<string, ScheduleSmsVendorLog> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!key.startsWith(VENDOR_FIELD_PREFIX) || !isObject(value)) continue;
    vendors[key.slice(VENDOR_FIELD_PREFIX.length)] = value as ScheduleSmsVendorLog;
  }
  return { settings, vendors };
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export function parseScheduleSmsRequest(body: unknown): { ok: true; value: ScheduleSmsRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: '요청 형식이 올바르지 않습니다.' };
  const input = body as Record<string, unknown>;
  const siteId = text(input.siteId);
  if (!siteId) return { ok: false, error: '현장을 먼저 선택해 주세요.' };

  const sitePassword = text(input.sitePassword);
  const entrancePassword = text(input.entrancePassword);
  if (sitePassword.length > SCHEDULE_SMS_LIMITS.password || entrancePassword.length > SCHEDULE_SMS_LIMITS.password) {
    return { ok: false, error: `비밀번호는 ${SCHEDULE_SMS_LIMITS.password}자까지 쓸 수 있습니다.` };
  }
  const commonMemo = text(input.commonMemo);
  if (commonMemo.length > SCHEDULE_SMS_LIMITS.commonMemo) return { ok: false, error: `추가 안내는 ${SCHEDULE_SMS_LIMITS.commonMemo}자까지 쓸 수 있습니다.` };

  const rawRecipients = Array.isArray(input.recipients) ? input.recipients : [];
  if (rawRecipients.length === 0) return { ok: false, error: '문자를 보낼 업체를 골라 주세요.' };
  if (rawRecipients.length > SCHEDULE_SMS_LIMITS.recipients) return { ok: false, error: `한 번에 ${SCHEDULE_SMS_LIMITS.recipients}곳까지 보낼 수 있습니다.` };

  const recipients: ScheduleSmsRecipient[] = [];
  for (const raw of rawRecipients) {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const vendorId = text(item.vendorId);
    if (!vendorId) return { ok: false, error: '업체 정보가 없는 받는 사람이 있습니다.' };
    if (recipients.some((recipient) => recipient.vendorId === vendorId)) return { ok: false, error: '같은 업체가 두 번 들어 있습니다.' };
    const memo = text(item.memo);
    if (memo.length > SCHEDULE_SMS_LIMITS.vendorMemo) return { ok: false, error: `업체 메모는 ${SCHEDULE_SMS_LIMITS.vendorMemo}자까지 쓸 수 있습니다.` };
    const rawTasks = Array.isArray(item.tasks) ? item.tasks : [];
    if (rawTasks.length === 0 || rawTasks.length > SCHEDULE_SMS_LIMITS.tasksPerVendor) return { ok: false, error: '업체마다 보낼 일정이 1개 이상 있어야 합니다.' };
    const tasks: ScheduleSmsTask[] = [];
    for (const rawTask of rawTasks) {
      const taskInput = (rawTask && typeof rawTask === 'object' ? rawTask : {}) as Record<string, unknown>;
      const name = text(taskInput.name);
      const startDate = text(taskInput.startDate);
      const endDate = text(taskInput.endDate) || startDate;
      if (!name || name.length > SCHEDULE_SMS_LIMITS.taskName) return { ok: false, error: '공정명이 비었거나 너무 깁니다.' };
      if (!isIsoDate(startDate) || !isIsoDate(endDate) || endDate < startDate) return { ok: false, error: `'${name}' 일정의 날짜가 올바르지 않습니다.` };
      tasks.push({ name, startDate, endDate, ...(taskInput.skipWeekends === true ? { skipWeekends: true } : {}) });
    }
    recipients.push({ vendorId, memo, tasks });
  }

  return { ok: true, value: { siteId, sitePassword, entranceEnabled: input.entranceEnabled === true, entrancePassword, commonMemo, recipients } };
}
