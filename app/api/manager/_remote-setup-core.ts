// 원격 지원 → 설치 파일 받기: hands out the file (_remote-setup-file.ts) and takes the PC number it reports. The file cannot
// log in, so it carries a token that is good for this one thing, for an hour. Without Firestore, so the Node tests run it.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { REMOTE_SETUP_MINUTES, parsePcNumber } from '../../lib/remote-support.ts';
import { SETUP_FILE_NAME, buildSetupFile, rustdeskSettingsText, type RemoteServerSettings } from './_remote-setup-file.ts';

// The newest reports of one account, which may set up several PCs. One document each, so there is never anything to clear away.
export type RemoteSetupRecord = { userId: string; reports: { setupId: string; pc: string; at: string }[] };
export type RemoteSetupStore = { get: (userId: string) => Promise<RemoteSetupRecord | null>; put: (record: RemoteSetupRecord) => Promise<void> };
const KEPT_REPORTS = 10;

type Reply = { status: number; body: Record<string, unknown> };

const refuse = (status: number, error: string): Reply => ({ status, body: { error } });
const SETUP_ID = /^[\w-]{16,64}$/;

// A key of its own: a login token never passes as a file's token, nor the other way round.
export const setupKey = (sessionKey: Buffer | null) => sessionKey && createHmac('sha256', sessionKey).update('weve-remote-setup-v1').digest();

const sign = (body: string, key: Buffer) => createHmac('sha256', key).update(body).digest('base64url');

function readToken(token: unknown, key: Buffer, nowMs: number): { sub: string; id: string } | null {
  if (typeof token !== 'string' || token.length > 2000) return null;
  const [body, signature, ...rest] = token.split('.');
  if (!body || !signature || rest.length) return null;
  const expected = Buffer.from(sign(body, key));
  const provided = Buffer.from(signature);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null;
  const { sub, id, exp } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { sub: string; id: string; exp: number };
  return nowMs < exp ? { sub, id } : null;
}

export function remoteSetupStart(
  who: { sub: string },
  { key, settings, origin, id: earlier }: { key: Buffer | null; settings: RemoteServerSettings | null; origin: string; id?: unknown },
  nowMs: number,
): Reply {
  if (!settings) return refuse(503, '원격 지원 서버 주소가 아직 설정되지 않았어요. 총괄 관리자에게 알려 주세요.');
  if (!key) return refuse(503, '설치 파일을 만들지 못했어요. 총괄 관리자에게 알려 주세요.');
  // A browser still waiting for its first file keeps that id: whichever copy is opened answers.
  const id = typeof earlier === 'string' && SETUP_ID.test(earlier) ? earlier : randomBytes(18).toString('base64url');
  const body = Buffer.from(JSON.stringify({ sub: who.sub, id, exp: nowMs + REMOTE_SETUP_MINUTES * 60_000 }), 'utf8').toString('base64url');
  const file = buildSetupFile({ settings, origin, token: `${body}.${sign(body, key)}` });
  return { status: 200, body: { id, name: SETUP_FILE_NAME, file: Buffer.from(file).toString('base64'), settings: rustdeskSettingsText(settings) } };
}

// Called by the file itself, without a login.
export async function remoteSetupReady(store: RemoteSetupStore, key: Buffer | null, input: { token?: unknown; pc?: unknown }, nowMs: number): Promise<Reply> {
  const setup = key && readToken(input.token, key, nowMs);
  if (!setup) return refuse(403, '받은 지 1시간이 지났거나 올바르지 않은 파일입니다.');
  const parsed = parsePcNumber(input.pc);
  if (!parsed.ok) return refuse(400, parsed.error);
  const earlier = ((await store.get(setup.sub))?.reports ?? []).filter((report) => report.setupId !== setup.id);
  const reports = [{ setupId: setup.id, pc: parsed.pc, at: new Date(nowMs).toISOString() }, ...earlier].slice(0, KEPT_REPORTS);
  await store.put({ userId: setup.sub, reports });
  return { status: 200, body: { ok: true } };
}

// The number reported by the file with this id, for the account that downloaded it; null until then.
export async function remoteSetupGet(store: RemoteSetupStore, who: { sub: string }, setupId: string, nowMs: number): Promise<Reply> {
  if (!SETUP_ID.test(setupId)) return refuse(400, '요청 형식이 올바르지 않습니다.');
  const report = (await store.get(who.sub))?.reports.find((item) => item.setupId === setupId);
  const fresh = report && nowMs - Date.parse(report.at) < 2 * REMOTE_SETUP_MINUTES * 60_000;
  return { status: 200, body: { pc: fresh ? report.pc : null } };
}
