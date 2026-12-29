// The 원격 지원 requests (rules in app/lib/remote-support.ts), without Firestore, so the Node tests and the screen checks run
// the same code as the server. One document per account and PC, its id fixed by both: asking twice keeps one request.
import { isRemoteRequestLive, parsePcNumber, type RemoteRequestFrom, type RemoteRequestRow, type RemoteRequestState } from '../../lib/remote-support.ts';

export type RemoteRequest = {
  id: string;
  userId: string;
  name: string;
  pc: string;
  from: RemoteRequestFrom;
  state: RemoteRequestState;
  requestedAt: string;
  // The last 요청 or 연결하기; the request lives ten minutes from here.
  touchedAt: string;
};

export type RemoteRequestStore = {
  list: () => Promise<RemoteRequest[]>;
  get: (id: string) => Promise<RemoteRequest | null>;
  // Replaces the whole document.
  put: (request: RemoteRequest) => Promise<void>;
  // False when the document no longer exists: a cancelled request is never brought back.
  touch: (id: string, fields: Partial<RemoteRequest>) => Promise<boolean>;
  remove: (id: string) => Promise<void>;
  // Removes it only while touchedAt is still this one: a request sent again under the same id meanwhile is kept.
  removeUntouched: (id: string, touchedAt: string) => Promise<void>;
};

type Who = { sub: string; name: string; loginId: string; role: string };
type Reply = { status: number; body: Record<string, unknown> };

const CLEAR_AFTER_MS = 60 * 60_000;

const refuse = (status: number, error: string): Reply => ({ status, body: { error } });
const adminOnly = () => refuse(403, '총괄 관리자만 사용할 수 있습니다.');
const gone = () => refuse(404, '직원이 요청을 취소했거나 10분이 지났어요. 다시 요청해 달라고 해 주세요.');

// The account id with only safe characters, two different ids never becoming the same one.
export const accountDocumentId = (userId: string) => userId.replace(/[^A-Za-z0-9-]/g, (char) => `_${char.codePointAt(0)!.toString(16)}_`);
const requestId = (userId: string, pc: string) => `${accountDocumentId(userId)}.${pc}`;

// A stored document as a request, or null when anything in it is not what this code writes.
export function toRemoteRequest(record: Record<string, unknown>): RemoteRequest | null {
  const text = (key: string) => (typeof record[key] === 'string' ? (record[key] as string) : '');
  const parsed = parsePcNumber(record.pc);
  const id = text('id') || text('_id');
  if (!parsed.ok || !id || !Number.isFinite(Date.parse(text('requestedAt'))) || !Number.isFinite(Date.parse(text('touchedAt')))) return null;
  return {
    id,
    userId: text('userId'),
    name: text('name') || '이름 없음',
    pc: parsed.pc,
    from: record.from === 'estimate' ? 'estimate' : 'office',
    state: record.state === 'calling' ? 'calling' : 'waiting',
    requestedAt: text('requestedAt'),
    touchedAt: text('touchedAt'),
  };
}

// pc null: the 총괄 관리자's list. Otherwise this account's own request for that PC, or null when there is none (any more).
export async function remoteSupportGet(store: RemoteRequestStore, who: Who, pc: string | null, nowMs: number): Promise<Reply> {
  if (pc !== null) {
    const parsed = parsePcNumber(pc);
    if (!parsed.ok) return refuse(400, parsed.error);
    const mine = await store.get(requestId(who.sub, parsed.pc));
    return { status: 200, body: { request: mine && isRemoteRequestLive(mine, nowMs) ? { state: mine.state } : null } };
  }

  if (who.role !== 'admin') return adminOnly();
  const all = (await store.list()).flatMap((request) => toRemoteRequest(request) ?? []);
  await Promise.allSettled(all.filter((request) => nowMs - Date.parse(request.touchedAt) > CLEAR_AFTER_MS).map((request) => store.removeUntouched(request.id, request.touchedAt)));
  const requests: RemoteRequestRow[] = all
    .filter((request) => isRemoteRequestLive(request, nowMs))
    .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
    .map(({ id, name, pc: number, from, state, requestedAt }) => ({ id, name, pc: number, from, state, minutes: Math.max(0, Math.floor((nowMs - Date.parse(requestedAt)) / 60_000)) }));
  return { status: 200, body: { requests } };
}

// { action: 'ask', pc, from } and { action: 'cancel', pc } for one's own PC; { action: 'call', id } when a 총괄 관리자 connects.
export async function remoteSupportPost(store: RemoteRequestStore, who: Who, input: unknown, nowMs: number): Promise<Reply> {
  const body = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const nowIso = new Date(nowMs).toISOString();

  if (body.action === 'ask' || body.action === 'cancel') {
    const parsed = parsePcNumber(body.pc);
    if (!parsed.ok) return refuse(400, parsed.error);
    const id = requestId(who.sub, parsed.pc);
    if (body.action === 'cancel') {
      await store.remove(id);
      return { status: 200, body: { request: null } };
    }
    await store.put({
      id,
      userId: who.sub,
      name: (who.name || who.loginId).slice(0, 80),
      pc: parsed.pc,
      from: body.from === 'estimate' ? 'estimate' : 'office',
      state: 'waiting',
      requestedAt: nowIso,
      touchedAt: nowIso,
    });
    return { status: 200, body: { request: { state: 'waiting' } } };
  }

  if (body.action === 'call') {
    if (who.role !== 'admin') return adminOnly();
    const id = typeof body.id === 'string' && /^[\w.-]{3,300}$/.test(body.id) && !body.id.includes('..') ? body.id : '';
    if (!id) return refuse(400, '요청을 찾지 못했습니다.');
    const request = await store.get(id);
    if (!request || !isRemoteRequestLive(request, nowMs)) return gone();
    return (await store.touch(id, { state: 'calling', touchedAt: nowIso })) ? { status: 200, body: { ok: true } } : gone();
  }

  return refuse(400, '요청 형식이 올바르지 않습니다.');
}
