// 현장 대화방 (spec docs/superpowers/specs/2026-12-23-site-chat-design.md): one staff room per site and one 전체 방. Pure rules
// shared by /api/manager/site-chat, the staff app, the PC console and Node tests; relative .ts imports only. Staff only: no
// customer page or customer API ever shows any of it.
import { isOfficeRecordId } from './mobile-overview.ts';
import { parseSiteNoteAction, type SiteNoteKind } from './site-notes.ts';
import type { ProgressPhotoView, StoredProgressPhoto } from './site-progress.ts';

export const ALL_ROOM = 'all';
export const ALL_ROOM_TITLE = '전체 방';
export const CHAT_TEXT_MAX = 2000;
export const CHAT_MAX_PHOTOS = 5;
export const CHAT_PAGE = 50;
export const DELETED_LINE = '지운 메시지입니다';
const LAST_LINE_MAX = 100;
const PEOPLE_DAYS = 30;
const DAY_MS = 86400000;

const MESSAGE_ID = /^cm-[0-9a-f]{24}$/;
const PHOTO_ID = /^[0-9a-f]{16}$/;
const PHOTO_PATHNAME = /^chat\/[0-9a-f]{24}\.(jpg|png|webp)$/;
const PHOTO_EXTENSIONS = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);
const MAX_PHOTO_EDGE = 20000;

export const isChatRoomId = (value: unknown): value is string => value === ALL_ROOM || isOfficeRecordId(value);
export const isChatMessageId = (value: unknown): value is string => typeof value === 'string' && MESSAGE_ID.test(value);
export const isChatPhotoPathname = (value: unknown): value is string => typeof value === 'string' && PHOTO_PATHNAME.test(value);

export function chatPhotoPathname(contentType: string, randomHex: string): string {
  const extension = PHOTO_EXTENSIONS.get(contentType);
  if (!extension) throw new Error(`No chat photo extension for ${contentType}`);
  if (!/^[0-9a-f]{24}$/.test(randomHex)) throw new Error('A chat photo pathname needs 24 random hex characters.');
  return `chat/${randomHex}.${extension}`;
}

const str = (value: unknown) => (typeof value === 'string' ? value : '');
const count = (value: unknown) => (typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : 0);
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const record = (value: unknown) => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const isEdge = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_PHOTO_EDGE;

// ---- Requests ----

export type ChatAction =
  | { ok: true; action: 'send'; room: string; id: string; text: string; photos: StoredProgressPhoto[] }
  | { ok: true; action: 'sync'; room: string; rev: number; read: number }
  | { ok: true; action: 'delete'; room: string; id: string }
  | { ok: true; action: 'mute'; room: string; muted: boolean }
  | { ok: true; action: 'pin'; room: string; id: string }
  | { ok: true; action: 'unpin'; room: string; id: string }
  | { ok: true; action: 'keep'; room: string; id: string; kind: SiteNoteKind; text: string; assignee: string }
  | { ok: false; error: string };

// Rebuilt from the known fields. One with a url (a signed URL it was shown) or from another folder was not uploaded here.
function parsePhoto(value: unknown): StoredProgressPhoto | null {
  const item = record(value);
  if ('url' in item || typeof item.id !== 'string' || !PHOTO_ID.test(item.id) || !isChatPhotoPathname(item.pathname)) return null;
  if (!isEdge(item.width) || !isEdge(item.height)) return null;
  return { id: item.id, pathname: item.pathname, width: item.width, height: item.height };
}

const CHAT_ACTIONS = ['send', 'sync', 'delete', 'mute', 'pin', 'unpin', 'keep'] as const;
export const ALL_ROOM_KEEPS_NOTHING = '전체 방의 메시지는 현장이 정해져 있지 않아 할 일이나 기록으로 보낼 수 없어요.';

export function parseChatAction(body: unknown): ChatAction {
  const fail = (error: string): ChatAction => ({ ok: false, error });
  const input = record(body);
  const { room, id } = input;
  const action = CHAT_ACTIONS.find((item) => item === input.action);
  if (!action) return fail('알 수 없는 요청입니다.');
  if (!isChatRoomId(room)) return fail('대화방을 골라 주세요.');

  if (action === 'sync') {
    const read = input.read ?? 0;
    if (!isCount(input.rev) || !isCount(read)) return fail('알 수 없는 요청입니다.');
    return { ok: true, action, room, rev: input.rev, read };
  }
  if (action === 'mute') {
    return typeof input.muted === 'boolean' ? { ok: true, action, room, muted: input.muted } : fail('알 수 없는 요청입니다.');
  }
  if (!isChatMessageId(id)) return fail('메시지를 골라 주세요.');
  if (action === 'delete' || action === 'pin' || action === 'unpin') return { ok: true, action, room, id };
  if (action === 'keep') {
    if (room === ALL_ROOM) return fail(ALL_ROOM_KEEPS_NOTHING);
    // The rules of a 할 일 written on the site screen.
    const note = parseSiteNoteAction({ action: 'add', siteId: room, kind: input.kind, text: input.text, assignee: input.assignee });
    if (!note.ok) return note;
    return note.action === 'add' ? { ok: true, action, room, id, kind: note.kind, text: note.text, assignee: note.assignee ?? '' } : fail('알 수 없는 요청입니다.');
  }

  const text = str(input.text).trim();
  if (text.length > CHAT_TEXT_MAX) return fail(`메시지는 ${CHAT_TEXT_MAX.toLocaleString('ko-KR')}자까지 쓸 수 있어요.`);
  const rawPhotos = Array.isArray(input.photos) ? input.photos : [];
  if (rawPhotos.length > CHAT_MAX_PHOTOS) return fail(`사진은 한 번에 ${CHAT_MAX_PHOTOS}장까지 보낼 수 있어요.`);
  const photos = rawPhotos.map(parsePhoto);
  if (photos.some((photo) => photo === null)) return fail('사진 정보가 올바르지 않아요. 사진을 다시 골라 주세요.');
  if (!text && photos.length === 0) return fail('메시지를 써 주세요.');
  return { ok: true, action, room, id, text, photos: photos as StoredProgressPhoto[] };
}

// ---- Messages ----

export type ChatMessage<Photo = StoredProgressPhoto> = {
  id: string;
  // 1, 2, 3 … in its room. Order, and what is unread, follow this number and never a clock.
  no: number;
  text: string;
  photos: Photo[];
  createdAt: string;
  by: string;
  byName: string;
  deleted: boolean;
  // Sent to the site's 할 일 or 현장 기록.
  todo?: true;
  note?: true;
};
export type ChatMessageView = ChatMessage<ProgressPhotoView>;

export function toChatMessage(stored: Record<string, unknown>): ChatMessage | null {
  if (!isChatMessageId(stored._id) || !count(stored.no)) return null;
  const deleted = Boolean(stored.deletedAt);
  return {
    id: stored._id,
    no: stored.no as number,
    text: deleted ? '' : str(stored.text),
    photos: deleted || !Array.isArray(stored.photos) ? [] : stored.photos.flatMap((photo) => parsePhoto(photo) ?? []),
    createdAt: str(stored.createdAt),
    by: str(stored.createdBy),
    byName: str(stored.createdByName) || '직원',
    deleted,
    ...(!deleted && stored.todoId ? { todo: true as const } : {}),
    ...(!deleted && stored.noteId ? { note: true as const } : {}),
  };
}

// The one message kept above a room's talk.
export type ChatPin = { id: string; text: string; photos: number; byName: string; pinnedByName: string };

export function toChatPin(stored: unknown): ChatPin | null {
  const { id, text, photos, byName, pinnedByName } = record(stored);
  return isChatMessageId(id) ? { id, text: str(text), photos: count(photos), byName: str(byName), pinnedByName: str(pinnedByName) } : null;
}

// A later answer about the same message (a deletion) replaces the earlier one.
export function mergeMessages<T extends { id: string; no: number }>(current: readonly T[], incoming: readonly T[]): T[] {
  if (incoming.length === 0) return current as T[];
  const byId = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.no - b.no);
}

export const canDeleteMessage = (message: { by: string }, viewer: { person: string; role: string }) => viewer.role === 'admin' || message.by === viewer.person;

export const newestLine = (text: string, photoCount: number) => (text ? text.replace(/\s+/g, ' ').trim().slice(0, LAST_LINE_MAX) : `사진 ${photoCount}장`);

// An address ends at a space, a bracket or quote, or the first Korean letter (a particle written against it: '…/x에서').
const LINK = /https?:\/\/[^\s<>"'()[\]{}\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]+/g;

export function splitLinks(text: string): Array<{ text: string; href?: string }> {
  const parts: Array<{ text: string; href?: string }> = [];
  let end = 0;
  for (const match of text.matchAll(LINK)) {
    const address = match[0].replace(/[.,!?;:]+$/, '');
    if (match.index > end) parts.push({ text: text.slice(end, match.index) });
    parts.push({ text: address, href: address });
    end = match.index + address.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });
  return parts;
}

// ---- Rooms and people ----

export type ChatRoomView = { id: string; title: string; no: number; unread: number; muted: boolean; lastAt: string; lastLine: string };
export type ChatPerson = { id: string; name: string; read: number };

type PersonRecord = Record<string, unknown> | null | undefined;

// The list from the one index document and the person's own document. 전체 방 is always there and always first.
export function chatRooms(index: Record<string, unknown> | null | undefined, person: PersonRecord): ChatRoomView[] {
  const reads = record(person?.reads);
  const muted = record(person?.muted);
  const view = (id: string, value: unknown): ChatRoomView => {
    const entry = record(value);
    const no = count(entry.no);
    const by = str(entry.lastByName);
    return {
      id,
      title: id === ALL_ROOM ? ALL_ROOM_TITLE : str(entry.title) || '이름 없는 현장',
      no,
      unread: Math.max(0, no - count(reads[id])),
      muted: muted[id] === true,
      lastAt: str(entry.lastAt),
      lastLine: [by, str(entry.lastText)].filter(Boolean).join(': '),
    };
  };
  const entries = record(index?.rooms);
  const sites = Object.entries(entries)
    .filter(([id, entry]) => id !== ALL_ROOM && record(entry).hidden !== true && count(record(entry).no) > 0)
    .map(([id, entry]) => view(id, entry))
    .sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0));
  return [view(ALL_ROOM, entries[ALL_ROOM]), ...sites];
}

// A muted room keeps its own count in the list, but everyone is in every room, so it stays out of the badge.
export const chatTotal = (rooms: readonly ChatRoomView[]) => rooms.reduce((sum, room) => sum + (room.muted ? 0 : room.unread), 0);

export const newPersonReads = (index: Record<string, unknown> | null | undefined): Record<string, number> =>
  Object.fromEntries(Object.entries(record(index?.rooms)).map(([id, entry]) => [id, count(record(entry).no)]));

export function activePeople(records: ReadonlyArray<Record<string, unknown>>, room: string, nowMs: number): ChatPerson[] {
  return records
    .filter((person) => nowMs - Date.parse(str(person.lastSeenAt)) <= PEOPLE_DAYS * DAY_MS)
    .map((person) => ({ id: str(person._id), name: str(person.name) || '직원', read: count(record(person.reads)[room]) }));
}

export function readState(message: { no: number; by: string }, people: readonly ChatPerson[]): { read: string[]; unread: string[] } {
  const others = people.filter((person) => person.id !== message.by);
  return {
    read: others.filter((person) => person.read >= message.no).map((person) => person.name),
    unread: others.filter((person) => person.read < message.no).map((person) => person.name),
  };
}

// ---- Asking for new messages (spec, 'Getting new messages') ----

const IN_USE_MS = 60_000;
const QUIET_MS = 6 * 60_000;

// null: left alone. The room is then asked for only when the totals say something changed.
export const pollDelay = (idleMs: number): 5000 | 20000 | null => (idleMs <= IN_USE_MS ? 5000 : idleMs <= QUIET_MS ? 20000 : null);
