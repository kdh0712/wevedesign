import { canUseFirestoreOnServer } from '../firestore';
import { remoteSupportGet, remoteSupportPost } from '../_remote-support-core';
import { remoteRequestStore } from '../_remote-support-store';
import { requireManager } from '../_session';

export const runtime = 'nodejs';

// 원격 지원: any signed-in account may ask for its own PC; only a 총괄 관리자 may see the list and connect. The rules and the
// permission checks per action are in _remote-support-core.ts, which the tests run directly.

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const unavailable = () => json({ error: '원격 요청은 Firestore를 쓸 때만 사용할 수 있습니다.' }, 503);

// ?pc=<number>: this account's own request for that PC. Without it: the 총괄 관리자's list.
export async function GET(request: Request) {
  const access = requireManager(request);
  if (access.error) return access.error;
  if (!canUseFirestoreOnServer()) return unavailable();
  try {
    const reply = await remoteSupportGet(remoteRequestStore, access.session, new URL(request.url).searchParams.get('pc'), Date.now());
    return json(reply.body, reply.status);
  } catch (error) {
    console.error('Remote support read failed:', error instanceof Error ? error.message : error);
    return json({ error: '원격 요청을 불러오지 못했습니다.' }, 500);
  }
}

export async function POST(request: Request) {
  const access = requireManager(request);
  if (access.error) return access.error;
  if (!canUseFirestoreOnServer()) return unavailable();
  try {
    const reply = await remoteSupportPost(remoteRequestStore, access.session, await request.json().catch(() => null), Date.now());
    return json(reply.body, reply.status);
  } catch (error) {
    console.error('Remote support request failed:', error instanceof Error ? error.message : error);
    return json({ error: '원격 요청을 처리하지 못했습니다. 잠시 뒤 다시 눌러 주세요.' }, 500);
  }
}
