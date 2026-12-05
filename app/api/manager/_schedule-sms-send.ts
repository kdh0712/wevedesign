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
import type { AligoSmsInput, AligoSmsResult } from './_aligo-sms.ts';

// One text per vendor (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md). The receiver is the phone
// stored on the vendor record, never a number from the browser; a vendor in the 휴지통, a missing one and a non-mobile
// number are refused. Each vendor succeeds or fails on its own, a few at a time.

export type StoredScheduleVendor = { name?: string; manager?: string; phone?: string; deletedAt?: unknown };
export type ScheduleSmsSendDeps = {
  readVendor: (vendorId: string) => Promise<StoredScheduleVendor | null>;
  sendSms: (input: AligoSmsInput) => Promise<AligoSmsResult>;
  now: () => string;
  // YYYY-MM-DD in Korea, for the year shown in the dates.
  today: string;
};
export type ScheduleSmsSendResult = { vendorId: string; ok: true; sentAt: string; testMode: boolean } | { vendorId: string; ok: false; error: string };

const CONCURRENCY = 5;

export async function sendScheduleSmsBatch(
  request: ScheduleSmsRequest,
  address: string,
  by: string,
  previous: Record<string, ScheduleSmsVendorLog>,
  deps: ScheduleSmsSendDeps,
): Promise<{ results: ScheduleSmsSendResult[]; vendorLogs: Record<string, ScheduleSmsVendorLog> }> {
  const shared = { address, sitePassword: request.sitePassword, entranceEnabled: request.entranceEnabled, entrancePassword: request.entrancePassword, commonMemo: request.commonMemo };
  const results: ScheduleSmsSendResult[] = new Array(request.recipients.length);
  const vendorLogs: Record<string, ScheduleSmsVendorLog> = {};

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
    const sent = await deps.sendSms({ receiver, message, msgType, title: msgType === 'LMS' ? SCHEDULE_SMS_TITLE : undefined });
    if (!sent.ok) return { vendorId: recipient.vendorId, ok: false, error: sent.error };
    const at = deps.now();
    vendorLogs[recipient.vendorId] = { lastSent: { at, by, tasks: recipient.tasks, testMode: sent.testMode, msgType: sent.msgType, msgId: sent.msgId } };
    return { vendorId: recipient.vendorId, ok: true, sentAt: at, testMode: sent.testMode };
  };

  let next = 0;
  const worker = async () => {
    while (next < request.recipients.length) {
      const index = next++;
      const recipient = request.recipients[index];
      let result: ScheduleSmsSendResult;
      try {
        result = await sendOne(recipient);
      } catch (error) {
        result = { vendorId: recipient.vendorId, ok: false, error: error instanceof Error ? error.message : '문자 발송 오류' };
      }
      if (!result.ok) vendorLogs[recipient.vendorId] = { ...previous[recipient.vendorId], lastError: { at: deps.now(), by, error: result.error } };
      results[index] = result;
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, request.recipients.length) }, worker));
  return { results, vendorLogs };
}
