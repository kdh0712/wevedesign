// 알리고 문자 API (https://smartsms.aligo.in/admin/api/spec.html, checked 2026-12-05): POST /send/ with key, user_id, sender,
// receiver, msg, msg_type (SMS/LMS), title (LMS only, 1–44 bytes) and testmode_yn. result_code 1 means Aligo accepted it;
// below 0 is a failure whose reason is in `message`. The key and user id are the same ones the alimtalk uses (one API
// registration), and the sender must be a number registered in Aligo. Aligo only accepts calls from registered server IPs.

const DEFAULT_SMS_API_URL = 'https://apis.aligo.in/send/';
const ALIGO_SMS_TIMEOUT_MS = 15_000;

type Env = Record<string, string | undefined>;

export type AligoSmsConfig = { apiKey: string; userId: string; sender: string; testMode: boolean; url: string };
// sender: this text's 발신번호 (a 담당자's number from the server's list); without it the configured number is used.
export type AligoSmsInput = { receiver: string; message: string; msgType: 'SMS' | 'LMS'; title?: string; sender?: string };
// uncertain: no clear answer from Aligo (timeout, network error, an error page instead of its JSON), so the text may
// have gone out and must not be offered for a plain resend.
export type AligoSmsResult = { ok: true; msgId: string; msgType: string; testMode: boolean } | { ok: false; error: string; uncertain?: true };

// The schedule texts may go out from their own number (ALIGO_SCHEDULE_SENDER_PHONE, e.g. the owner's mobile, so vendors'
// replies reach a phone); it must be registered as a 발신번호 in Aligo too. Without it the shared ALIGO_SENDER_PHONE is used.
export function readAligoSmsConfig(env: Env = process.env): AligoSmsConfig | null {
  const apiKey = env.ALIGO_API_KEY?.trim() || '';
  const userId = env.ALIGO_USER_ID?.trim() || '';
  const sender = (env.ALIGO_SCHEDULE_SENDER_PHONE?.trim() || env.ALIGO_SENDER_PHONE || '').replace(/\D/g, '');
  if (!apiKey || !userId || !sender) return null;
  return { apiKey, userId, sender, testMode: env.ALIGO_TEST_MODE === 'Y', url: env.ALIGO_SMS_API_URL?.trim() || DEFAULT_SMS_API_URL };
}

type AligoSmsResponse = { result_code?: number | string; message?: string; msg_id?: number | string; error_cnt?: number | string; msg_type?: string };

export async function sendAligoSms(input: AligoSmsInput, env: Env = process.env): Promise<AligoSmsResult> {
  const config = readAligoSmsConfig(env);
  if (!config) return { ok: false, error: '문자 발송 설정이 부족합니다: ALIGO_API_KEY, ALIGO_USER_ID, ALIGO_SCHEDULE_SENDER_PHONE 또는 ALIGO_SENDER_PHONE' };
  const receiver = input.receiver.replace(/\D/g, '');
  if (!receiver) return { ok: false, error: '받는 사람 번호가 없습니다.' };

  const form = new URLSearchParams();
  form.set('key', config.apiKey);
  form.set('user_id', config.userId);
  form.set('sender', input.sender?.replace(/\D/g, '') || config.sender);
  form.set('receiver', receiver);
  form.set('msg', input.message);
  form.set('msg_type', input.msgType);
  if (input.msgType === 'LMS' && input.title) form.set('title', input.title);
  if (config.testMode) form.set('testmode_yn', 'Y');

  try {
    const response = await fetch(config.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: form,
      signal: AbortSignal.timeout(ALIGO_SMS_TIMEOUT_MS),
    });
    const raw = await response.text();
    let payload: AligoSmsResponse | null = null;
    try {
      payload = raw ? (JSON.parse(raw) as AligoSmsResponse) : null;
    } catch {
      payload = null;
    }
    // Only a JSON answer with a result code is a clear answer; anything else may hide an accepted send.
    if (!payload || payload.result_code === undefined) {
      console.error('공정 일정 문자 발송 결과 불명', { status: response.status });
      return { ok: false, error: `알리고가 결과를 알려 주지 않았습니다(HTTP ${response.status}). 알리고 전송결과조회에서 확인해 주세요.`, uncertain: true };
    }
    const accepted = response.ok && Number(payload.result_code) === 1 && !(Number(payload.error_cnt) > 0);
    if (!accepted) {
      // The receiver's number stays out of the log.
      console.error('공정 일정 문자 발송 실패', { status: response.status, resultCode: payload.result_code, message: payload.message });
      return { ok: false, error: payload.message || `알리고 문자 발송 실패: HTTP ${response.status}` };
    }
    const msgId = payload.msg_id === undefined ? '' : String(payload.msg_id);
    console.info('공정 일정 문자 접수', { msgId, testMode: config.testMode });
    return { ok: true, msgId, msgType: payload.msg_type || input.msgType, testMode: config.testMode };
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      return { ok: false, error: '알리고 응답이 늦어 갔는지 확인하지 못했습니다. 알리고 전송결과조회에서 확인해 주세요.', uncertain: true };
    }
    console.error('공정 일정 문자 발송 오류', error instanceof Error ? error.message : error);
    return { ok: false, error: '알리고와 연결이 끊겨 갔는지 확인하지 못했습니다. 알리고 전송결과조회에서 확인해 주세요.', uncertain: true };
  }
}
