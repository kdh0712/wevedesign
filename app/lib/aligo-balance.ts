// 알리고 잔여 포인트 (spec docs/superpowers/specs/2026-12-07-aligo-balance-design.md).
// Aligo's 발송가능건수 API (POST https://kakaoapi.aligo.in/akv10/heartinfo/, checked 2026-12-07) gives how many messages of
// each type the remaining points can still send — SMS_CNT, LMS_CNT, MMS_CNT, ALT_CNT (알림톡) — but not the points
// themselves. The balance is estimated as the largest count × 건당 단가 below.

// 건당 단가 read off the 대표's Aligo screen on 2026-12-07 (49,844.2P with SMS 5,933 / LMS 1,924 / MMS 830 / 알림톡 7,668).
// If Aligo changes its prices, change these four numbers.
export const ALIGO_UNIT_POINTS = { alt: 6.5, sms: 8.4, lms: 25.9, mms: 60 } as const;

// Below this (about 770 알림톡) the points show in red as a reminder to charge.
export const ALIGO_LOW_POINTS = 5000;

export const DEFAULT_ALIGO_HEARTINFO_URL = 'https://kakaoapi.aligo.in/akv10/heartinfo/';
const ALIMTALK_SEND_PATH = /alimtalk\/send\/?$/;

// Where to ask. Aligo answers only registered server IPs, and the alimtalk, which does get through from production, goes to
// ALIGO_API_URL (a secret in Vercel, so it may be a relay with a fixed IP). The lookup goes the same way: that address
// with its alimtalk/send/ turned into heartinfo/. ALIGO_HEARTINFO_URL, when set, wins; anything else asks Aligo itself.
export function aligoHeartInfoUrl(env: { ALIGO_HEARTINFO_URL?: string; ALIGO_API_URL?: string }): string {
  const own = env.ALIGO_HEARTINFO_URL?.trim();
  if (own) return own;
  const alimtalk = env.ALIGO_API_URL?.trim();
  if (!alimtalk) return DEFAULT_ALIGO_HEARTINFO_URL;
  try {
    const url = new URL(alimtalk);
    if (!ALIMTALK_SEND_PATH.test(url.pathname)) return DEFAULT_ALIGO_HEARTINFO_URL;
    url.pathname = url.pathname.replace(ALIMTALK_SEND_PATH, 'heartinfo/');
    return url.toString();
  } catch {
    return DEFAULT_ALIGO_HEARTINFO_URL;
  }
}

export type AligoCounts ={ sms: number | null; lms: number | null; mms: number | null; alt: number | null };
export type AligoHeartInfo = { ok: true; counts: AligoCounts } | { ok: false; error: string };

const COUNT_FIELDS = { sms: 'SMS_CNT', lms: 'LMS_CNT', mms: 'MMS_CNT', alt: 'ALT_CNT' } as const;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function readCount(value: unknown): number | null {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value.replace(/,/g, '').trim()) : NaN;
  return Number.isFinite(number) && number >= 0 ? Math.floor(number) : null;
}

export function parseAligoHeartInfo(payload: unknown): AligoHeartInfo {
  if (!isRecord(payload)) return { ok: false, error: '알리고 답을 읽지 못했습니다.' };
  const code = Number(payload.code ?? payload.result_code);
  if (Number.isFinite(code) && code < 0) {
    const message = typeof payload.message === 'string' ? payload.message.trim() : '';
    return { ok: false, error: message || `알리고 조회 실패 (코드 ${code})` };
  }
  const source = isRecord(payload.list) ? payload.list : payload;
  const counts: AligoCounts = {
    sms: readCount(source[COUNT_FIELDS.sms]),
    lms: readCount(source[COUNT_FIELDS.lms]),
    mms: readCount(source[COUNT_FIELDS.mms]),
    alt: readCount(source[COUNT_FIELDS.alt]),
  };
  if (Object.values(counts).every((count) => count === null)) return { ok: false, error: '알리고 답에 발송 가능 건수가 없습니다.' };
  return { ok: true, counts };
}

// One decimal, like Aligo's own balance; null when no count is known.
export function estimateAligoPoints(counts: AligoCounts): number | null {
  const values = (Object.keys(ALIGO_UNIT_POINTS) as (keyof AligoCounts)[])
    .map((type) => (counts[type] === null ? null : Math.round(counts[type] * ALIGO_UNIT_POINTS[type] * 10) / 10))
    .filter((value): value is number => value !== null);
  return values.length ? Math.max(...values) : null;
}

export function approxPointsLabel(points: number | null): string {
  if (points === null) return '-';
  return `약 ${(Math.floor(points / 10) * 10).toLocaleString('ko-KR')}P`;
}

export function isLowAligoBalance(points: number | null): boolean {
  return points !== null && points < ALIGO_LOW_POINTS;
}

// The session the dashboard card asks with: the signed manager token in its Authorization header, '' while logged out.
// The card asks again whenever this changes and does not ask at all while it is ''.
export function aligoBalanceSessionKey(headers: Record<string, string>): string {
  return (headers.Authorization || '').replace(/^Bearer\s*/i, '').trim();
}
