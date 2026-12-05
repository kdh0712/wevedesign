import { normalizeKoreanMobile } from '../../lib/alert-phones.ts';
import {
  SCHEDULE_SMS_LIMITS,
  SCHEDULE_SMS_TITLE,
  buildScheduleSmsText,
  smsByteLength,
  smsMessageType,
  type ScheduleSmsRecipient,
  type ScheduleSmsRequest,
  type ScheduleSmsVendorLog,
} from '../../lib/schedule-sms.ts';
import { resolveSmsSender, type SmsSender } from '../../lib/sms-senders.ts';
import type { AligoSmsInput, AligoSmsResult } from './_aligo-sms.ts';

// One text per vendor (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md). The receiver is the phone
// stored on the vendor record, never a number from the browser; a vendor in the 휴지통, a missing one and a non-mobile
// number are refused. Each vendor succeeds or fails on its own, a few at a time, and is recorded as soon as it finishes,
// so a function cut off by its time limit still leaves a record of what went out. No new send starts after the deadline.

export type StoredScheduleVendor = { name?: string; manager?: string; phone?: string; smsSenderId?: string; deletedAt?: unknown };
export type ScheduleSmsSendDeps = {
  readVendor: (vendorId: string) => Promise<StoredScheduleVendor | null>;
  sendSms: (input: AligoSmsInput) => Promise<AligoSmsResult>;
  // The 담당자 list (app/lib/sms-senders.ts): a vendor's text goes out from the number of the 담당자 saved on the vendor,
  // only when that 담당자 is still on the list; otherwise from the default number.
  senders?: SmsSender[];
  now: () => string;
  // YYYY-MM-DD in Korea, for the year shown in the dates.
  today: string;
  // Saves one vendor's log right after its send; a failure is reported as recordFailed and never hides the send.
  recordVendor?: (vendorId: string, log: ScheduleSmsVendorLog) => Promise<void>;
  // Epoch ms after which no new send starts (the rest come back as notAttempted), measured by clock.
  deadline?: number;
  clock?: () => number;
};
export type ScheduleSmsSendResult =
  | { vendorId: string; ok: true; sentAt: string; testMode: boolean }
  | { vendorId: string; ok: false; error: string; uncertain?: true; notAttempted?: true };

const CONCURRENCY = 5;
const NOT_ATTEMPTED = '시간 안에 차례가 오지 않아 이 업체에는 보내지 않았습니다. 다시 보내 주세요.';

export async function sendScheduleSmsBatch(
  request: ScheduleSmsRequest,
  address: string,
  by: string,
  previous: Record<string, ScheduleSmsVendorLog>,
  deps: ScheduleSmsSendDeps,
): Promise<{ results: ScheduleSmsSendResult[]; vendorLogs: Record<string, ScheduleSmsVendorLog>; recordFailed: boolean }> {
  const shared = { address, sitePassword: request.sitePassword, entranceEnabled: request.entranceEnabled, entrancePassword: request.entrancePassword, commonMemo: request.commonMemo };
  const results: ScheduleSmsSendResult[] = new Array(request.recipients.length);
  const vendorLogs: Record<string, ScheduleSmsVendorLog> = {};
  const clock = deps.clock ?? Date.now;
  let recordFailed = false;

  const sendOne = async (recipient: ScheduleSmsRecipient): Promise<ScheduleSmsSendResult> => {
    const vendor = await deps.readVendor(recipient.vendorId);
    if (!vendor || vendor.deletedAt) return { vendorId: recipient.vendorId, ok: false, error: '협력업체 목록에서 찾을 수 없는 업체입니다.' };
    const receiver = normalizeKoreanMobile(String(vendor.phone || ''));
    if (!receiver) return { vendorId: recipient.vendorId, ok: false, error: '협력업체에 등록된 휴대폰 번호가 없습니다.' };
    const message = buildScheduleSmsText(shared, recipient.tasks, recipient.memo, deps.today);
    if (smsByteLength(message) > SCHEDULE_SMS_LIMITS.messageBytes) {
      return { vendorId: recipient.vendorId, ok: false, error: '문자가 2,000바이트를 넘습니다. 메모나 일정을 줄여 주세요.' };
    }
    const msgType = smsMessageType(message);
    const sender = resolveSmsSender(vendor.smsSenderId, deps.senders || []);
    const sent = await deps.sendSms({ receiver, message, msgType, title: msgType === 'LMS' ? SCHEDULE_SMS_TITLE : undefined, sender: sender?.phone });
    if (!sent.ok) return { vendorId: recipient.vendorId, ok: false, error: sent.error, ...(sent.uncertain ? { uncertain: true as const } : {}) };
    const at = deps.now();
    const record = { at, by, tasks: recipient.tasks, testMode: sent.testMode, msgType: sent.msgType, msgId: sent.msgId, from: sender?.label || '기본 번호' };
    // A test send never replaces the last real send; a success clears the last error.
    const before = previous[recipient.vendorId];
    vendorLogs[recipient.vendorId] = sent.testMode ? { ...(before?.lastSent ? { lastSent: before.lastSent } : {}), lastTest: record } : { lastSent: record };
    return { vendorId: recipient.vendorId, ok: true, sentAt: at, testMode: sent.testMode };
  };

  let next = 0;
  const worker = async () => {
    while (next < request.recipients.length) {
      const index = next++;
      const recipient = request.recipients[index];
      if (deps.deadline !== undefined && clock() > deps.deadline) {
        results[index] = { vendorId: recipient.vendorId, ok: false, error: NOT_ATTEMPTED, notAttempted: true };
        continue;
      }
      let result: ScheduleSmsSendResult;
      try {
        result = await sendOne(recipient);
      } catch (error) {
        result = { vendorId: recipient.vendorId, ok: false, error: error instanceof Error ? error.message : '문자 발송 오류' };
      }
      if (!result.ok) {
        vendorLogs[recipient.vendorId] = {
          ...previous[recipient.vendorId],
          lastError: { at: deps.now(), by, error: result.error, ...(result.uncertain ? { uncertain: true } : {}) },
        };
      }
      results[index] = result;
      if (deps.recordVendor) {
        try {
          await deps.recordVendor(recipient.vendorId, vendorLogs[recipient.vendorId]);
        } catch (error) {
          recordFailed = true;
          console.error('공정 일정 문자 기록 저장 실패', error instanceof Error ? error.message : error);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, request.recipients.length) }, worker));
  return { results, vendorLogs, recordFailed };
}
