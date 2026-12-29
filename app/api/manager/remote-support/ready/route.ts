import { canUseFirestoreOnServer } from '../../firestore';
import { remoteSetupReady, setupKey } from '../../_remote-setup-core';
import { remoteSetupStore } from '../../_remote-support-store';
import { resolveSessionKey } from '../../_token';

export const runtime = 'nodejs';

// The setup file (원격 지원 → 설치 파일 받기) reports the PC's number here. No login: the token inside the file is checked
// before anything is stored, and it is good for nothing else.
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

export async function POST(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > 4000) return json({ error: '요청 형식이 올바르지 않습니다.' }, 413);
  if (!canUseFirestoreOnServer()) return json({ error: '원격 지원은 Firestore를 쓸 때만 사용할 수 있습니다.' }, 503);
  try {
    const form = new URLSearchParams(await request.text());
    const reply = await remoteSetupReady(remoteSetupStore, setupKey(resolveSessionKey()), { token: form.get('token'), pc: form.get('pc') }, Date.now());
    return json(reply.body, reply.status);
  } catch (error) {
    console.error('Remote setup report failed:', error instanceof Error ? error.message : error);
    return json({ error: 'PC 번호를 등록하지 못했습니다.' }, 500);
  }
}
