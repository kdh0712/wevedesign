import { parseScheduleSmsRequest } from '../../../lib/schedule-sms';
import { requireManager } from '../_session';
import { readAligoSmsConfig, sendAligoSms } from '../_aligo-sms';
import { sendScheduleSmsBatch } from '../_schedule-sms-send';
import {
  isScheduleSmsStoreReady,
  readScheduleSmsLog,
  readScheduleSmsSite,
  readScheduleSmsVendor,
  writeScheduleSmsLog,
} from '../_schedule-sms-store';

export const runtime = 'nodejs';
// Up to 50 vendors, five at a time, each Aligo call with a 15 s timeout.
export const maxDuration = 60;

// 견적 작업 → 공정 일정 → 일정 문자 보내기 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md).
// GET ?siteId=  → whether sending is set up, the saved passwords and each vendor's last send.
// POST          → one Aligo text per vendor; receivers and the address are read from the stored records.

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status: number) => json({ error }, status);
const STORE_MISSING = '문자 보내기는 Firestore 설정이 필요합니다.';

// Today's date in Korea (UTC+9, no daylight saving), for the year shown in the dates.
const koreaToday = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['estimates'] });
  if (access.error) return access.error;

  const config = readAligoSmsConfig();
  const status = { configured: Boolean(config), testMode: Boolean(config?.testMode) };
  if (!isScheduleSmsStoreReady()) return json({ ...status, storeReady: false, settings: null, vendors: {}, error: STORE_MISSING });

  const siteId = (new URL(request.url).searchParams.get('siteId') || '').trim();
  if (!siteId) return fail('현장을 먼저 선택해 주세요.', 400);
  try {
    const log = await readScheduleSmsLog(siteId);
    return json({ ...status, storeReady: true, ...log });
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
  if (!readAligoSmsConfig()) return fail('문자 발송 설정이 부족합니다: ALIGO_API_KEY, ALIGO_USER_ID, ALIGO_SENDER_PHONE', 503);

  const body = parsed.value;
  const by = access.session.name || access.session.loginId;
  try {
    const site = await readScheduleSmsSite(body.siteId);
    if (!site) return fail('현장을 찾을 수 없습니다.', 404);
    const previous = await readScheduleSmsLog(body.siteId);

    const { results, vendorLogs } = await sendScheduleSmsBatch(body, site.address, by, previous.vendors, {
      readVendor: readScheduleSmsVendor,
      sendSms: (input) => sendAligoSms(input),
      now: () => new Date().toISOString(),
      today: koreaToday(),
    });

    // The texts went out; a failed record write never hides that.
    let trackingWarning = '';
    try {
      await writeScheduleSmsLog(body.siteId, {
        settings: { sitePassword: body.sitePassword, entrancePassword: body.entrancePassword, entranceEnabled: body.entranceEnabled, updatedBy: by },
        vendors: vendorLogs,
      });
    } catch (error) {
      console.error('공정 일정 문자 기록 저장 실패', error instanceof Error ? error.message : error);
      trackingWarning = '문자는 처리됐지만 발송 기록을 저장하지 못했습니다.';
    }

    return json({ results, vendors: { ...previous.vendors, ...vendorLogs }, ...(trackingWarning ? { trackingWarning } : {}) });
  } catch (error) {
    console.error('공정 일정 문자 발송 오류', error instanceof Error ? error.message : error);
    return fail('문자 발송 중 오류가 발생했습니다.', 500);
  }
}
