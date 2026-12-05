import { randomBytes } from 'node:crypto';
import { maskPhone } from '../../../lib/alert-phones';
import { maskSmsSender, parseSmsSenderList } from '../../../lib/sms-senders';
import { requireManager } from '../_session';
import { readAligoSmsConfig } from '../_aligo-sms';
import { isSmsSenderStoreReady, readSmsSenders, saveSmsSenders } from '../_sms-senders-store';

export const runtime = 'nodejs';

// 문자 보내는 담당자 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md, "Sender per vendor").
// GET: staff who edit 협력업체 or send schedule texts get each 담당자's name and masked number to choose from; the 총괄
// 관리자 also gets the full numbers to edit. PUT: the 총괄 관리자 saves the whole list.

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const STORE_MISSING = '담당자 번호를 저장하려면 Firebase 서비스 계정 설정이 필요합니다.';

async function currentState(isAdmin: boolean) {
  const senders = await readSmsSenders();
  const config = readAligoSmsConfig();
  return {
    senders: senders.map((sender) => ({ ...maskSmsSender(sender), ...(isAdmin ? { phone: sender.phone } : {}) })),
    defaultMasked: config ? maskPhone(config.sender) : '',
    storeReady: isSmsSenderStoreReady(),
  };
}

export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['vendors', 'estimates'] });
  if (access.error) return access.error;
  try {
    return json(await currentState(access.session.role === 'admin'));
  } catch (error) {
    console.error('문자 담당자 목록 읽기 실패', error instanceof Error ? error.message : error);
    return json({ error: '담당자 번호를 불러오지 못했습니다.' }, 500);
  }
}

export async function PUT(request: Request) {
  const access = requireManager(request, { admin: true });
  if (access.error) return access.error;
  if (!isSmsSenderStoreReady()) return json({ error: STORE_MISSING }, 503);

  try {
    const body = (await request.json().catch(() => null)) as { senders?: unknown } | null;
    const parsed = parseSmsSenderList(body?.senders, () => randomBytes(8).toString('hex'));
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    await saveSmsSenders(parsed.senders, access.session.loginId);
    return json(await currentState(true));
  } catch (error) {
    console.error('문자 담당자 목록 저장 실패', error instanceof Error ? error.message : error);
    return json({ error: '담당자 번호를 저장하지 못했습니다.' }, 500);
  }
}
