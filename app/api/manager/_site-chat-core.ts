import { createHash } from 'node:crypto';
import {
  ALL_ROOM,
  ALL_ROOM_KEEPS_NOTHING,
  CHAT_PAGE,
  DELETED_LINE,
  activePeople,
  canDeleteMessage,
  chatRooms,
  chatTotal,
  isChatPhotoPathname,
  newPersonReads,
  newestLine,
  toChatMessage,
  toChatPin,
  type ChatMessage,
  type ChatPerson,
  type ChatPin,
  type ChatRoomView,
} from '../../lib/site-chat.ts';
import {
  SITE_NOTES_COLLECTION,
  newSiteNoteRecord,
  toSiteNoteView,
  type SiteNote,
  type SiteNoteAuthor,
  type SiteNoteKind,
  type SiteNotePerson,
} from '../../lib/site-notes.ts';
import type { StoredProgressPhoto } from '../../lib/site-progress.ts';
import { isFirestoreConflictError, retryOnContention, type FirestoreDocumentWrite, type FirestoreOrderedQuery } from './_firestore-rest.ts';

// 현장 대화방 storage (spec docs/superpowers/specs/2026-12-23-site-chat-design.md, 'Data'), written against a small database
// interface so the Node tests run it on an in-memory one. The real one is in _site-chat.ts.
//
//   siteChatIndex/rooms                rooms.<room>: { no, title, hidden, lastAt, lastText, lastByName }, version
//   siteChatRooms/<room>               no (last message), rev (every change), hidden, pin
//   siteChatRooms/<room>/messages/<id> no, rev, text, photos, createdAt, createdBy, createdByName, deletedAt, deletedBy,
//                                      todoId, noteId (the siteNotes documents made from it)
//   siteChatPeople/<person>            name, lastSeenAt, reads.<room>, muted.<room>

type Row = Record<string, unknown>;
type Get = (paths: string[][]) => Promise<Array<Row | null>>;

export type ChatDb = {
  get: Get;
  list(path: string[]): Promise<Row[]>;
  query(path: string[], query: FirestoreOrderedQuery): Promise<Row[]>;
  commit(writes: FirestoreDocumentWrite[]): Promise<void>;
  // Tried again on contention. With no writes nothing is saved.
  transaction<T>(work: (get: Get) => Promise<{ writes: FirestoreDocumentWrite[]; result: T }>): Promise<T>;
};

export type ChatViewer = { person: string; name: string; role: string };
export type ChatTotals = { total: number; version: number };
export type ChatSummary = ChatTotals & { me: string; rooms: ChatRoomView[] };

// A refusal the person should read, with its HTTP status.
export class ChatError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ChatError';
    this.status = status;
  }
}

export const ROOM_CLOSED = '휴지통에 있거나 삭제된 현장이라 메시지를 보낼 수 없어요.';
const SITE_CLOSED = '휴지통에 있거나 삭제된 현장이에요.';
const MESSAGE_NOT_FOUND = '메시지를 찾을 수 없어요.';

const SYNC_LIMIT = 100;
const DELETE_BATCH = 200;
const SEEN_WRITE_MS = 86400000;

const INDEX = ['siteChatIndex', 'rooms'];
const PEOPLE = ['siteChatPeople'];
const personPath = (person: string) => [...PEOPLE, person];
const roomPath = (room: string) => ['siteChatRooms', room];
const messagesPath = (room: string) => [...roomPath(room), 'messages'];
const messagePath = (room: string, id: string) => [...messagesPath(room), id];

// The same account number can exist in two login kinds, so the kind is part of the person.
export const personId = (src: string, sub: string) => `p${createHash('sha256').update(`${src}:${sub}`).digest('hex').slice(0, 24)}`;

const count = (value: unknown) => (typeof value === 'number' && value > 0 ? Math.floor(value) : 0);
const entryOf = (index: Row | null, room: string) => ((index?.rooms as Record<string, Row> | undefined) || {})[room] as Row | undefined;
const views = (rows: Row[]) => rows.flatMap((row) => toChatMessage(row) ?? []);
const byNo = (a: ChatMessage, b: ChatMessage) => a.no - b.no;

// null when the answer takes longer than ms.
export async function answerWithin<T>(ms: number, answer: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([answer, new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), ms)))]);
  } finally {
    clearTimeout(timer);
  }
}

export function createChatStore(db: ChatDb, options: { nowMs?: () => number } = {}) {
  const nowMs = options.nowMs ?? Date.now;
  const nowIso = () => new Date(nowMs()).toISOString();

  // The person's own document: made the first time they are seen (everything so far counts as read), then touched once a day.
  async function ensurePerson(viewer: ChatViewer, index: Row | null, person: Row | null): Promise<Row> {
    if (!person) {
      const created = { name: viewer.name, lastSeenAt: nowIso(), reads: newPersonReads(index) };
      try {
        await db.commit([{ path: personPath(viewer.person), set: Object.entries(created).map(([key, value]) => [[key], value]), exists: false }]);
        return { _id: viewer.person, ...created };
      } catch (error) {
        // Another request of the same person made it first.
        const [stored] = isFirestoreConflictError(error) ? await db.get([personPath(viewer.person)]) : [null];
        if (!stored) throw error;
        return stored;
      }
    }
    if (person.name === viewer.name && nowMs() - Date.parse(String(person.lastSeenAt || '')) < SEEN_WRITE_MS) return person;
    const seen = { name: viewer.name, lastSeenAt: nowIso() };
    await db.commit([{ path: personPath(viewer.person), set: [[['name'], seen.name], [['lastSeenAt'], seen.lastSeenAt]] }]);
    return { ...person, ...seen };
  }

  async function summary(viewer: ChatViewer): Promise<ChatSummary> {
    const [index, stored] = await db.get([INDEX, personPath(viewer.person)]);
    const rooms = chatRooms(index, await ensurePerson(viewer, index, stored));
    return { total: chatTotal(rooms), version: count(index?.version), me: viewer.person, rooms };
  }

  async function totals(viewer: ChatViewer): Promise<ChatTotals> {
    const { total, version } = await summary(viewer);
    return { total, version };
  }

  const peopleOf = async (room: string): Promise<ChatPerson[]> => activePeople(await db.list(PEOPLE), room, nowMs());

  // Who a 할 일 can be given to.
  const people = async (): Promise<SiteNotePerson[]> =>
    (await peopleOf(ALL_ROOM)).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const named = (person: string, stored: Row | null): SiteNotePerson | null => (stored ? { id: person, name: String(stored.name || '직원') } : null);
  const personNamed = async (person: string) => named(person, (await db.get([personPath(person)]))[0]);

  async function olderMessages(room: string, before: number): Promise<{ messages: ChatMessage[]; more: boolean }> {
    const messages = views(await db.query(messagesPath(room), { orderBy: 'no', below: before, desc: true, limit: CHAT_PAGE })).sort(byNo);
    return { messages, more: messages.length > 0 && messages[0].no > 1 };
  }

  // site: the stored site as it is now; null for 전체 방. The room document is read before the messages, so what lands in
  // between has a higher rev than the one answered and comes again with the next sync.
  async function openRoom(viewer: ChatViewer, room: string, site: { title: string; trashed: boolean } | null) {
    const [index, person, stored] = await db.get([INDEX, personPath(viewer.person), roomPath(room)]);
    if (site && stored) await setSiteState(room, { title: site.title, hidden: site.trashed }, [index, stored]);
    const me = await ensurePerson(viewer, index, person);
    const [newest, people] = await Promise.all([olderMessages(room, Number.MAX_SAFE_INTEGER), peopleOf(room)]);
    return {
      me: viewer.person,
      room,
      muted: (me.muted as Row | undefined)?.[room] === true,
      rev: count(stored?.rev),
      pin: toChatPin(stored?.pin),
      people,
      ...newest,
    };
  }

  async function message(room: string, id: string): Promise<ChatMessage | null> {
    const [stored] = await db.get([messagePath(room, id)]);
    return stored ? toChatMessage(stored) : null;
  }

  // What changed since rev, and what this person has read (0: nothing new). With nothing changed it reads one document. The rev
  // answered is the one read first: someone else's change may share the number a read of ours was given.
  async function sync(viewer: ChatViewer, room: string, rev: number, read: number) {
    const [stored] = await db.get([roomPath(room)]);
    const current = count(stored?.rev);
    if (stored?.hidden === true || (!stored && rev > 0)) return { gone: true, changed: false, rev: current, messages: [], people: [] };
    const upTo = Math.min(read, count(stored?.no));
    if (upTo > 0) await markRead(viewer, room, upTo);
    if (current === rev && upTo === 0) return { changed: false, rev, messages: [], people: [] };
    const [rows, people] = await Promise.all([db.query(messagesPath(room), { orderBy: 'rev', above: rev, limit: SYNC_LIMIT }), peopleOf(room)]);
    return { changed: true, rev: current, messages: views(rows).sort(byNo), people, pin: toChatPin(stored?.pin), ...(rows.length >= SYNC_LIMIT ? { reset: true } : {}) };
  }

  async function markRead(viewer: ChatViewer, room: string, upTo: number) {
    const writes: FirestoreDocumentWrite[] = [
      { path: personPath(viewer.person), set: [[['lastSeenAt'], nowIso()]], maximum: [[['reads', room], upTo]], exists: true },
      { path: roomPath(room), set: [[['room'], room]], increment: [[['rev'], 1]], exists: true },
    ];
    try {
      await retryOnContention(() => db.commit(writes));
    } catch (error) {
      if (!isFirestoreConflictError(error) || error.firestoreStatus === 'ABORTED') throw error;
      // The person's document is gone (cleaned up by hand): made again, with everything so far read.
      const [index, person] = await db.get([INDEX, personPath(viewer.person)]);
      await ensurePerson(viewer, index, person);
    }
  }

  async function send(
    viewer: ChatViewer,
    room: string,
    input: { id: string; text: string; photos: StoredProgressPhoto[] },
    title: string,
  ): Promise<{ message: ChatMessage; already: boolean }> {
    // Whether this very call wrote the message.
    let writing = false;
    const saving = db.transaction<{ message: ChatMessage; already: boolean }>(async (get) => {
      writing = false;
      const [existing, stored, index, person] = await get([messagePath(room, input.id), roomPath(room), INDEX, personPath(viewer.person)]);
      if (existing) {
        const sent = toChatMessage(existing);
        if (!sent || sent.by !== viewer.person) throw new ChatError('메시지를 보내지 못했어요. 다시 써 주세요.', 409);
        return { writes: [], result: { message: sent, already: true } };
      }
      if (stored?.hidden === true) throw new ChatError(ROOM_CLOSED, 409);

      const no = count(stored?.no) + 1;
      const rev = count(stored?.rev) + 1;
      const createdAt = nowIso();
      const record = { no, rev, text: input.text, photos: input.photos, createdAt, createdBy: viewer.person, createdByName: viewer.name };
      const line = { no, title, hidden: false, lastAt: createdAt, lastText: newestLine(input.text, input.photos.length), lastByName: viewer.name };
      const seen: Array<[string[], unknown]> = [[['name'], viewer.name], [['lastSeenAt'], createdAt]];
      const reads: Array<[string[], unknown]> = person ? [[['reads', room], no]] : [[['reads'], { ...newPersonReads(index), [room]: no }]];
      writing = true;
      return {
        writes: [
          { path: messagePath(room, input.id), set: Object.entries(record).map(([key, value]) => [[key], value]), exists: false },
          { path: roomPath(room), set: [[['no'], no], [['rev'], rev], [['hidden'], false]] },
          { path: INDEX, set: [[['rooms', room], line], [['version'], count(index?.version) + 1]] },
          { path: personPath(viewer.person), set: [...seen, ...reads] },
        ],
        result: { message: toChatMessage({ _id: input.id, ...record }) as ChatMessage, already: false },
      };
    });
    return saving.catch(async (error) => {
      if (!writing || error instanceof ChatError || isFirestoreConflictError(error)) throw error;
      // The store may have saved it and only its answer got lost. Told as an error, the retry would find it there already and
      // nobody would ever be alerted.
      const saved = await message(room, input.id).catch(() => null);
      if (saved?.by !== viewer.person) throw error;
      return { message: saved, already: false };
    });
  }

  // The message keeps its place and number; its text and photos are erased. Returns the photos to delete from the storage.
  async function remove(viewer: ChatViewer, room: string, id: string): Promise<{ photos: string[] }> {
    return db.transaction(async (get) => {
      const [stored, roomRow, index] = await get([messagePath(room, id), roomPath(room), INDEX]);
      const current = stored ? toChatMessage(stored) : null;
      if (!current) throw new ChatError(MESSAGE_NOT_FOUND, 404);
      if (!canDeleteMessage(current, viewer)) throw new ChatError('쓴 사람과 관리자만 지울 수 있어요.', 403);
      if (current.deleted) return { writes: [], result: { photos: [] } };

      const rev = count(roomRow?.rev) + 1;
      const entry = entryOf(index, room);
      const isLast = Boolean(entry) && count(entry?.no) === current.no;
      return {
        writes: [
          {
            path: messagePath(room, id),
            set: [[['text'], ''], [['photos'], []], [['deletedAt'], nowIso()], [['deletedBy'], viewer.name], [['rev'], rev]],
            exists: true,
          },
          { path: roomPath(room), set: [[['rev'], rev], ...(toChatPin(roomRow?.pin)?.id === id ? ([[['pin'], undefined]] as Array<[string[], unknown]>) : [])] },
          {
            path: INDEX,
            set: [
              ...(isLast ? ([[['rooms', room, 'lastText'], DELETED_LINE], [['rooms', room, 'lastByName'], '']] as Array<[string[], unknown]>) : []),
              [['version'], count(index?.version) + 1],
            ],
          },
        ],
        result: { photos: current.photos.map((photo) => photo.pathname) },
      };
    });
  }

  // Shown to everyone in the room, also where it has been left alone for a while.
  const changedRoom = (room: string, [roomRow, index]: Array<Row | null>, set: Array<[string[], unknown]> = []): FirestoreDocumentWrite[] => [
    { path: roomPath(room), set: [[['rev'], count(roomRow?.rev) + 1], ...set], exists: true },
    { path: INDEX, set: [[['version'], count(index?.version) + 1]] },
  ];

  // A copy of the message as a 할 일 or 기록 of the site, and the mark on the message, saved together: two people sending it at once
  // leave one.
  async function keep(
    viewer: ChatViewer,
    room: string,
    input: { id: string; noteId: string; kind: SiteNoteKind; text: string; assignee: string; author: SiteNoteAuthor },
  ): Promise<{ message: ChatMessage; note: SiteNote }> {
    if (room === ALL_ROOM) throw new ChatError(ALL_ROOM_KEEPS_NOTHING, 400);
    const { id, noteId, kind, text, author } = input;
    const mark = kind === 'todo' ? 'todoId' : 'noteId';
    // Set when this very call wrote it.
    let written: { message: ChatMessage; note: SiteNote } | null = null;
    const saving = db.transaction<{ message: ChatMessage; note: SiteNote }>(async (get) => {
      written = null;
      const [stored, roomRow, index, person] = await get([messagePath(room, id), roomPath(room), INDEX, personPath(input.assignee || viewer.person)]);
      const current = stored ? toChatMessage(stored) : null;
      if (!stored || !current || current.deleted) throw new ChatError(MESSAGE_NOT_FOUND, 404);
      if (roomRow?.hidden === true) throw new ChatError(SITE_CLOSED, 409);
      if (stored[mark]) throw new ChatError(kind === 'todo' ? '이미 할 일로 보낸 메시지예요.' : '이미 현장 기록에 남긴 메시지예요.', 409);
      const assignee = input.assignee ? named(input.assignee, person) : null;
      if (input.assignee && !assignee) throw new ChatError('담당자를 찾지 못했어요. 다시 골라 주세요.', 400);

      const { _id, ...record } = newSiteNoteRecord({ id: noteId, siteId: room, kind, text, assignee, fromName: current.byName }, author, nowIso());
      const result = { message: toChatMessage({ ...stored, [mark]: noteId }) as ChatMessage, note: toSiteNoteView({ _id, ...record }) as SiteNote };
      written = result;
      return {
        writes: [
          { path: [SITE_NOTES_COLLECTION, noteId], set: Object.entries(record).map(([key, value]) => [[key], value]), exists: false },
          { path: messagePath(room, id), set: [[[mark], noteId], [['rev'], count(roomRow?.rev) + 1]], exists: true },
          ...changedRoom(room, [roomRow, index]),
        ],
        result,
      };
    });
    return saving.catch(async (error) => {
      if (!written || error instanceof ChatError || isFirestoreConflictError(error)) throw error;
      // As in send: saved, and only the answer got lost. Its 담당자 would never hear of it.
      const [stored] = await db.get([messagePath(room, id)]).catch(() => [null]);
      if (stored?.[mark] !== noteId) throw error;
      return written;
    });
  }

  async function pin(viewer: ChatViewer, room: string, id: string): Promise<ChatPin> {
    return db.transaction(async (get) => {
      const [stored, roomRow, index] = await get([messagePath(room, id), roomPath(room), INDEX]);
      const current = stored ? toChatMessage(stored) : null;
      if (!current || current.deleted) throw new ChatError(MESSAGE_NOT_FOUND, 404);
      if (roomRow?.hidden === true) throw new ChatError(SITE_CLOSED, 409);
      const pinned: ChatPin = { id, text: current.text, photos: current.photos.length, byName: current.byName, pinnedByName: viewer.name };
      return { writes: changedRoom(room, [roomRow, index], [[['pin'], pinned]]), result: pinned };
    });
  }

  // Answers what is pinned now: another message may have taken its place, and that one stays.
  async function unpin(room: string, id: string): Promise<ChatPin | null> {
    return db.transaction<ChatPin | null>(async (get) => {
      const [roomRow, index] = await get([roomPath(room), INDEX]);
      const pinned = toChatPin(roomRow?.pin);
      return pinned?.id === id ? { writes: changedRoom(room, [roomRow, index], [[['pin'], undefined]]), result: null } : { writes: [], result: pinned };
    });
  }

  async function mute(viewer: ChatViewer, room: string, muted: boolean) {
    const [index, person] = await db.get([INDEX, personPath(viewer.person)]);
    await ensurePerson(viewer, index, person);
    await db.commit([{ path: personPath(viewer.person), set: [[['muted', room], muted ? true : undefined]], exists: true }]);
  }

  // The site was renamed, moved to the 휴지통 or brought back. A site nobody has written about has no room to change.
  async function setSiteState(room: string, state: { title?: string; hidden?: boolean }, known?: [Row | null, Row | null]) {
    const [index, stored] = known ?? (await db.get([INDEX, roomPath(room)]));
    const entry = entryOf(index, room);
    if (!entry || !stored) return;
    const title = state.title !== undefined && state.title !== entry.title ? state.title : undefined;
    const hidden = state.hidden !== undefined && (state.hidden !== (entry.hidden === true) || state.hidden !== (stored.hidden === true)) ? state.hidden : undefined;
    if (title === undefined && hidden === undefined) return;
    await db.commit([
      {
        path: INDEX,
        set: [
          ...(title !== undefined ? ([[['rooms', room, 'title'], title]] as Array<[string[], unknown]>) : []),
          ...(hidden !== undefined ? ([[['rooms', room, 'hidden'], hidden]] as Array<[string[], unknown]>) : []),
        ],
        increment: [[['version'], 1]],
        exists: true,
      },
      ...(hidden !== undefined ? [{ path: roomPath(room), set: [[['hidden'], hidden]] as Array<[string[], unknown]>, increment: [[['rev'], 1]] as Array<[string[], number]>, exists: true }] : []),
    ]);
  }

  // The site was deleted for good. The room document goes last, so a run that stopped part way can be finished by another. The
  // photos are handed over before the messages that name them are gone, so such a run leaves none behind unnamed.
  async function deleteRoom(room: string, photosGone: (pathnames: string[]) => void): Promise<void> {
    if (room === ALL_ROOM) return;
    const [index, stored] = await db.get([INDEX, roomPath(room)]);
    if (stored) {
      for (;;) {
        const rows = await db.query(messagesPath(room), { orderBy: 'no', limit: DELETE_BATCH });
        if (rows.length === 0) break;
        const photos = rows.flatMap((row) => ((row.photos as Row[] | undefined) || []).map((photo) => photo.pathname)).filter(isChatPhotoPathname);
        if (photos.length) photosGone(photos);
        await db.commit(rows.map((row) => ({ path: messagePath(room, String(row._id)), delete: true as const })));
      }
    }
    if (entryOf(index, room)) await db.commit([{ path: INDEX, set: [[['rooms', room], undefined]], increment: [[['version'], 1]], exists: true }]);
    if (stored) await db.commit([{ path: roomPath(room), delete: true }]);
  }

  // Who turned this room's alerts off, for the push alerts.
  async function mutedPeople(room: string): Promise<Set<string>> {
    const people = await db.list(PEOPLE);
    return new Set(people.filter((person) => (person.muted as Row | undefined)?.[room] === true).map((person) => String(person._id)));
  }

  return { totals, summary, openRoom, olderMessages, message, sync, send, remove, keep, pin, unpin, mute, people, personNamed, setSiteState, deleteRoom, mutedPeople };
}
