import { maskPhone } from '../../../lib/alert-phones';
import { koreaToday, parseScheduleSmsRequest } from '../../../lib/schedule-sms';
import { maskSmsSender } from '../../../lib/sms-senders';
import { requireManager } from '../_session';
import { readAligoSmsConfig, sendAligoSms } from '../_aligo-sms';
import { sendScheduleSmsBatch } from '../_schedule-sms-send';
import { readSmsSenders } from '../_sms-senders-store';
import {
  isScheduleSmsStoreReady,
  readScheduleSmsLog,
  readScheduleSmsSite,
  readScheduleSmsVendor,
  writeScheduleSmsLog,
} from '../_schedule-sms-store';

export const runtime = 'nodejs';
// Up to 50 vendors, five at a time, each Aligo call with a 15 s timeout. No send starts after SEND_WINDOW_MS, so the last
// ones finish (15 s) and are recorded well inside the limit; the vendors left over come back as not attempted.
export const maxDuration = 60;
const SEND_WINDOW_MS = 35_000;

// 견적 작업 → 공정 일정 → 일정 문자 보내기 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md).
// GET ?siteId=  → whether sending is set up, the saved passwords, each vendor's last send and the 담당자 list (masked).
// POST          → one Aligo text per vendor, from the number of the vendor's 담당자; receivers, 담당자 numbers and the
//                 address are read from the stored records.

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status: number) => json({ error }, status);
const STORE_MISSING = '문자 보내기는 Firestore 설정이 필요합니다.';

export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['estimates'] });
  if (access.error) return access.error;

  const config = readAligoSmsConfig();
  // The number vendors see and reply to, shown masked in the popup.
  const status = { configured: Boolean(config), testMode: Boolean(config?.testMode), sender: config ? maskPhone(config.sender) : '' };
  if (!isScheduleSmsStoreReady()) return json({ ...status, storeReady: false, settings: null, vendors: {}, error: STORE_MISSING });

  const siteId = (new URL(request.url).searchParams.get('siteId') || '').trim();
  if (!siteId) return fail('현장을 먼저 선택해 주세요.', 400);
  try {
    const [log, senders] = await Promise.all([readScheduleSmsLog(siteId), readSmsSenders()]);
    // Each vendor's 담당자 is shown by name and masked number.
    return json({ ...status, storeReady: true, senders: senders.map(maskSmsSender), ...log });
  } catch (error) {
    console.error('공정 일정 문자 기록 읽기 실패', error instanceof Error ? error.message : error);
    return fail('문자 발송 기록을 불러오지 못했습니다.', 500);
  }
}

export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['estimates'] });
  if (access.error) return access.error;
  if (!isScheduleSmsStoreReady()) return fail(STORE_MISSING, 503);

  const parsed = parseScheduleSmsRequest(await request.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, 400);
  if (!readAligoSmsConfig()) return fail('문자 발송 설정이 부족합니다: ALIGO_API_KEY, ALIGO_USER_ID, ALIGO_SCHEDULE_SENDER_PHONE 또는 ALIGO_SENDER_PHONE', 503);

  const body = parsed.value;
  const by = access.session.name || access.session.loginId;
  const deadline = Date.now() + SEND_WINDOW_MS;
  try {
    const site = await readScheduleSmsSite(body.siteId);
    if (!site) return fail('현장을 찾을 수 없습니다.', 404);
    // The 담당자 numbers come only from the server's list, never from the request.
    const [previous, senders] = await Promise.all([readScheduleSmsLog(body.siteId), readSmsSenders()]);

    // The passwords and switch prefill the popup next time; a failed write never stops the send.
    let settingsSaved = true;
    try {
      await writeScheduleSmsLog(body.siteId, {
        settings: { sitePassword: body.sitePassword, entrancePassword: body.entrancePassword, entranceEnabled: body.entranceEnabled, updatedBy: by },
        vendors: {},
      });
    } catch (error) {
      settingsSaved = false;
      console.error('공정 일정 문자 설정 저장 실패', error instanceof Error ? error.message : error);
    }

    // Each vendor's record is written as soon as its send finishes.
    const { results, vendorLogs, recordFailed } = await sendScheduleSmsBatch(body, site.address, by, previous.vendors, {
      readVendor: readScheduleSmsVendor,
      sendSms: (input) => sendAligoSms(input),
      senders,
      now: () => new Date().toISOString(),
      today: koreaToday(),
      recordVendor: (vendorId, log) => writeScheduleSmsLog(body.siteId, { vendors: { [vendorId]: log } }),
      deadline,
    });

    const trackingWarning = recordFailed ? '문자는 처리됐지만 일부 발송 기록을 저장하지 못했습니다.' : settingsSaved ? '' : '비밀번호를 다음에 쓰도록 저장하지 못했습니다.';
    return json({ results, vendors: { ...previous.vendors, ...vendorLogs }, ...(trackingWarning ? { trackingWarning } : {}) });
  } catch (error) {
    console.error('공정 일정 문자 발송 오류', error instanceof Error ? error.message : error);
    return fail('문자 발송 중 오류가 발생했습니다.', 500);
  }
}
