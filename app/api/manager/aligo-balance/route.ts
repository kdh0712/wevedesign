import { aligoHeartInfoUrl, estimateAligoPoints, parseAligoHeartInfo } from '../../../lib/aligo-balance';
import { requireManager } from '../_session';

export const runtime = 'nodejs';

// 알리고 잔여 포인트 (spec docs/superpowers/specs/2026-12-07-aligo-balance-design.md): the dashboard's 외부 채널 panel asks
// Aligo's 발송가능건수 (heartinfo) with the key and user id the alimtalk uses. Aligo only answers registered server IPs, so
// the lookup goes the alimtalk's way (aligoHeartInfoUrl: ALIGO_API_URL, which may be a fixed-IP relay).
// The key and user id never leave the server and are never logged.

const ALIGO_TIMEOUT_MS = 15_000;

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['dashboard'] });
  if (access.error) return access.error;

  const apiKey = process.env.ALIGO_API_KEY?.trim() || '';
  const userId = process.env.ALIGO_USER_ID?.trim() || '';
  if (!apiKey || !userId) return json({ error: '알리고 설정(ALIGO_API_KEY, ALIGO_USER_ID)이 없어 조회할 수 없습니다.' }, 503);

  const form = new URLSearchParams();
  form.set('apikey', apiKey);
  form.set('userid', userId);
  try {
    const response = await fetch(aligoHeartInfoUrl({ ALIGO_HEARTINFO_URL: process.env.ALIGO_HEARTINFO_URL, ALIGO_API_URL: process.env.ALIGO_API_URL }), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: form,
      signal: AbortSignal.timeout(ALIGO_TIMEOUT_MS),
      cache: 'no-store',
    });
    const raw = await response.text();
    let payload: unknown = null;
    try {
      payload = raw ? JSON.parse(raw) : null;
    } catch {
      payload = null;
    }
    const parsed = response.ok ? parseAligoHeartInfo(payload) : { ok: false as const, error: `알리고 조회 실패: HTTP ${response.status}` };
    if (!parsed.ok) {
      console.error('알리고 잔여 포인트 조회 실패', { status: response.status, error: parsed.error });
      return json({ error: parsed.error }, 502);
    }
    return json({ counts: parsed.counts, points: estimateAligoPoints(parsed.counts), checkedAt: new Date().toISOString() });
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') return json({ error: '알리고 응답이 늦습니다. 잠시 뒤 다시 조회해 주세요.' }, 502);
    console.error('알리고 잔여 포인트 조회 오류', error instanceof Error ? error.message : error);
    return json({ error: '알리고와 연결하지 못했습니다.' }, 502);
  }
}
