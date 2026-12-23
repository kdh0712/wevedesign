import {
  DELETED_LINE,
  chatTotal,
  mergeMessages,
  newestLine,
  pollDelay,
  type ChatMessageView,
  type ChatPerson,
  type ChatPin,
  type ChatRoomView,
} from '../../lib/site-chat.ts';
import type { SiteNoteKind } from '../../lib/site-notes.ts';
import type { StoredProgressPhoto } from '../../lib/site-progress.ts';

// 현장 대화방 in the browser, without React (spec docs/superpowers/specs/2026-12-23-site-chat-design.md, 'Sending' and 'Getting
// new messages'): what is on screen, what is still being sent, and when the server is asked. One client per page; it keeps
// every room opened so far, so unsent text and failed messages survive leaving a room.

export type PickedPhoto = { key: string; file: File; previewUrl: string };

export type OpenedRoom = {
  me: string;
  title: string;
  muted: boolean;
  rev: number;
  pin: ChatPin | null;
  people: ChatPerson[];
  messages: ChatMessageView[];
  more: boolean;
};
export type SyncAnswer = { changed: boolean; rev: number; messages: ChatMessageView[]; people: ChatPerson[]; pin?: ChatPin | null; gone?: boolean; reset?: boolean };
export type SummaryAnswer = { me: string; total: number; version: number; rooms: ChatRoomView[] };

// A message as a 할 일 or 현장 기록 of its site. assignee: '' for nobody.
export type KeepInput = { kind: SiteNoteKind; text: string; assignee: string };

export type ChatApi = {
  summary(): Promise<SummaryAnswer>;
  open(room: string): Promise<OpenedRoom>;
  older(room: string, before: number): Promise<{ messages: ChatMessageView[]; more: boolean }>;
  message(room: string, id: string): Promise<ChatMessageView>;
  sync(room: string, rev: number, read: number): Promise<SyncAnswer>;
  send(room: string, input: { id: string; text: string; photos: StoredProgressPhoto[] }): Promise<ChatMessageView>;
  remove(room: string, id: string): Promise<void>;
  mute(room: string, muted: boolean): Promise<void>;
  keep(room: string, id: string, input: KeepInput): Promise<ChatMessageView>;
  pin(room: string, id: string): Promise<ChatPin | null>;
  unpin(room: string, id: string): Promise<ChatPin | null>;
  uploadPhoto(room: string, photo: PickedPhoto): Promise<StoredProgressPhoto>;
};

export type OutgoingMessage = { id: string; text: string; photos: PickedPhoto[]; failed: boolean; error: string };

export type RoomState = {
  status: 'loading' | 'ready' | 'error';
  error: string;
  // The last request got no answer; it is tried again by itself.
  offline: boolean;
  // The site is in the 휴지통 or deleted: what was read stays on screen, nothing can be sent.
  closed: boolean;
  title: string;
  me: string;
  muted: boolean;
  pin: ChatPin | null;
  people: ChatPerson[];
  messages: ChatMessageView[];
  more: boolean;
  loadingOlder: boolean;
  // The number unread messages start at, as of when the room was opened; 0 when everything had been read.
  firstUnread: number;
  outbox: OutgoingMessage[];
};

export type ClientState = { total: number; version: number; me: string; rooms: ChatRoomView[] | null; error: string };

export type ChatEnv = {
  now(): number;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(timer: unknown): void;
  newId(): string;
  releasePhoto(photo: PickedPhoto): void;
};

const errorMessage = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
const SEND_FAILED = '보내지 못했어요.';
const PHOTO_REFRESH_MS = 60_000;

function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    set: (change: Partial<T>) => {
      state = { ...state, ...change };
      for (const listener of [...listeners]) listener();
    },
  };
}

export function createChatClient(api: ChatApi, env: ChatEnv) {
  const store = createStore<ClientState>({ total: 0, version: -1, me: '', rooms: null, error: '' });
  const rooms = new Map<string, ChatRoomClient>();
  let visible = true;
  let listShown = false;
  let ended = false;
  let loading: Promise<void> | null = null;

  function loadRooms(): Promise<void> {
    loading ??= api
      .summary()
      .then((answer) => {
        const changed = answer.version !== store.getState().version;
        store.set({ ...answer, error: '' });
        if (changed) for (const room of rooms.values()) room.somethingChanged();
      })
      .catch((error) => store.set({ error: errorMessage(error, '대화를 불러오지 못했어요.') }))
      .finally(() => {
        loading = null;
      });
    return loading;
  }

  // The totals that came with another request (the PC's 알림 bell).
  function applyTotals({ total, version }: { total: number; version: number }) {
    const changed = version !== store.getState().version;
    // The total alone changes when this person read something on another device.
    if (!changed && total === store.getState().total) return;
    store.set({ total, version });
    if (changed) for (const room of rooms.values()) room.somethingChanged();
    if (listShown) void loadRooms();
  }

  // Shown at once, before the next list arrives.
  function changeRoom(id: string, change: (room: ChatRoomView) => ChatRoomView) {
    const current = store.getState().rooms;
    if (!current?.some((room) => room.id === id)) return;
    const [all, ...sites] = current.map((room) => (room.id === id ? change(room) : room));
    const next = [all, ...sites.sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0))];
    store.set({ rooms: next, total: chatTotal(next) });
  }

  function room(id: string): ChatRoomClient {
    const known = rooms.get(id);
    if (known) return known;
    const created = createRoom(id);
    rooms.set(id, created);
    return created;
  }

  function createRoom(id: string) {
    const roomStore = createStore<RoomState>({
      status: 'loading',
      error: '',
      offline: false,
      closed: false,
      title: '',
      me: '',
      muted: false,
      pin: null,
      people: [],
      messages: [],
      more: false,
      loadingOlder: false,
      firstUnread: 0,
      outbox: [],
    });
    const { getState, set } = roomStore;
    const uploaded = new Map<string, StoredProgressPhoto>();
    const refreshed = new Map<string, number>();
    let active = false;
    let timer: unknown = null;
    let lastUse = 0;
    let rev = 0;
    let readTold = 0;
    let readWanted = 0;
    let opening: Promise<void> | null = null;
    let syncing: Promise<void> | null = null;
    let syncAgain = false;
    let cameBack = false;
    let sending: Promise<void> = Promise.resolve();

    const unreadStart = (messages: ChatMessageView[], me: string) => {
      const read = Math.max(readTold, readWanted);
      return messages.some((message) => message.no > read && message.by !== me) ? read + 1 : 0;
    };
    const listening = () => active && visible && getState().status === 'ready' && !getState().closed;

    function schedule() {
      if (timer !== null) env.clearTimer(timer);
      timer = null;
      const delay = pollDelay(env.now() - lastUse);
      if (listening() && delay !== null) timer = env.setTimer(() => void refresh(), delay);
    }

    // Saved messages also settle what the outbox still shows: a message can be saved although its answer was lost.
    function take(messages: ChatMessageView[]) {
      const arrived = new Set(messages.map((message) => message.id));
      const { outbox, messages: current } = getState();
      for (const item of outbox) if (arrived.has(item.id)) item.photos.forEach(env.releasePhoto);
      set({ messages: mergeMessages(current, messages), outbox: outbox.some((item) => arrived.has(item.id)) ? outbox.filter((item) => !arrived.has(item.id)) : outbox });
      showInList();
    }

    // The room's line in the list follows what is on screen here, without waiting for the next list.
    function showInList() {
      const last = getState().messages.at(-1);
      const listed = store.getState().rooms?.find((item) => item.id === id);
      if (!last || !store.getState().rooms) return;
      if (!listed) return void (last.deleted || loadRooms());
      // The same message again matters only when it was deleted: its text must not stay readable in the list.
      if (last.no < listed.no || (last.no === listed.no && !last.deleted)) return;
      changeRoom(id, (item) => ({
        ...item,
        no: last.no,
        lastAt: last.createdAt,
        lastLine: last.deleted ? DELETED_LINE : `${last.byName}: ${newestLine(last.text, last.photos.length)}`,
        unread: Math.max(0, last.no - Math.max(readTold, readWanted)),
      }));
    }

    function open(): Promise<void> {
      opening ??= api
        .open(id)
        .then((answer) => {
          rev = answer.rev;
          readTold = answer.people.find((person) => person.id === answer.me)?.read ?? 0;
          const { messages, ...rest } = answer;
          set({
            title: rest.title,
            me: rest.me,
            muted: rest.muted,
            pin: rest.pin,
            people: rest.people,
            more: rest.more,
            messages: [],
            status: 'ready',
            error: '',
            offline: false,
            closed: false,
            firstUnread: unreadStart(messages, answer.me),
          });
          take(messages);
        })
        .catch((error) => {
          // A room already on screen keeps what it shows.
          if (getState().status === 'ready') set({ offline: true });
          else set({ status: 'error', error: errorMessage(error, '대화를 불러오지 못했어요.') });
        })
        .finally(() => {
          opening = null;
          schedule();
        });
      return opening;
    }

    async function syncOnce() {
      const read = readWanted > readTold ? readWanted : 0;
      let answer: SyncAnswer;
      try {
        answer = await api.sync(id, rev, read);
      } catch {
        set({ offline: true });
        return;
      }
      if (answer.gone) {
        set({ closed: true, offline: false });
        return;
      }
      if (read) {
        readTold = Math.max(readTold, read);
        changeRoom(id, (item) => ({ ...item, unread: Math.max(0, item.no - readTold) }));
      }
      if (answer.reset) {
        await open();
        return;
      }
      rev = answer.rev;
      if (answer.messages.length > 0) {
        lastUse = env.now();
        // A change to a message above the loaded ones waits until the talk is loaded up to there: put in now, it would be the
        // oldest one here, and everything between would never be asked for.
        const { messages: shown, more } = getState();
        const oldest = more ? (shown[0]?.no ?? 0) : 0;
        take(answer.messages.filter((message) => message.no >= oldest));
      }
      // The line above what is new, for the messages that came while the room was closed.
      if (cameBack) set({ firstUnread: unreadStart(getState().messages, getState().me) });
      cameBack = false;
      if (answer.changed || getState().offline) set({ offline: false, ...(answer.changed ? { people: answer.people, pin: answer.pin ?? null } : {}) });
    }

    // One request at a time; a wish that comes meanwhile (a read mark) runs right after.
    function refresh(): Promise<void> {
      if (getState().status !== 'ready') return open();
      if (syncing) {
        syncAgain = true;
        return syncing;
      }
      syncing = (async () => {
        do {
          syncAgain = false;
          await syncOnce();
        } while (syncAgain && listening() && !getState().offline);
      })().finally(() => {
        syncing = null;
        schedule();
      });
      return syncing;
    }

    async function deliver(item: OutgoingMessage) {
      try {
        const photos: StoredProgressPhoto[] = [];
        for (const photo of item.photos) {
          if (ended) return;
          const stored = uploaded.get(photo.key) ?? (await api.uploadPhoto(id, photo));
          uploaded.set(photo.key, stored);
          photos.push(stored);
        }
        if (ended) return;
        const saved = await api.send(id, { id: item.id, text: item.text, photos });
        // The server marks the room as read for whoever writes in it.
        readTold = Math.max(readTold, saved.no);
        take([saved]);
      } catch (error) {
        markOutgoing(item.id, { failed: true, error: errorMessage(error, SEND_FAILED) });
      }
      lastUse = env.now();
      schedule();
    }

    const markOutgoing = (messageId: string, change: Partial<OutgoingMessage>) =>
      set({ outbox: getState().outbox.map((item) => (item.id === messageId ? { ...item, ...change } : item)) });

    // One after another, so messages written quickly keep their order.
    const queue = (item: OutgoingMessage) => {
      sending = sending.then(() => deliver(item));
    };

    return {
      id,
      // Kept while the page is open. Not part of the state: typing must not redraw the room.
      draft: '',
      draftPhotos: [] as PickedPhoto[],
      getState,
      subscribe: roomStore.subscribe,

      enter() {
        active = true;
        lastUse = env.now();
        if (getState().status !== 'ready' || getState().closed) {
          if (getState().status === 'error') set({ status: 'loading', error: '' });
          void open();
          return;
        }
        cameBack = true;
        void refresh();
      },
      leave() {
        active = false;
        // Where the next visit opens: at what is still unread, or at the end.
        if (getState().status === 'ready') set({ firstUnread: unreadStart(getState().messages, getState().me) });
        schedule();
      },
      reopen() {
        set({ status: 'loading', error: '' });
        void open();
      },
      refresh,
      // Typing, scrolling or tapping: the room is in use and asked for often again.
      used() {
        const wasIdle = timer === null && listening() && !syncing && !opening;
        lastUse = env.now();
        if (wasIdle) void refresh();
      },
      // The totals say something changed somewhere. A room in use finds out by itself.
      alerted() {
        if (listening()) void refresh();
      },
      somethingChanged() {
        if (listening() && timer === null && !syncing) void refresh();
      },
      visibleAgain() {
        if (!active) return;
        lastUse = env.now();
        cameBack = true;
        void refresh();
      },
      paused: schedule,

      // The newest message is on screen.
      seen(no: number) {
        if (no <= readTold || no <= readWanted) return;
        readWanted = no;
        void refresh();
      },

      send(text: string, photos: PickedPhoto[]) {
        const item: OutgoingMessage = { id: env.newId(), text, photos, failed: false, error: '' };
        lastUse = env.now();
        set({ outbox: [...getState().outbox, item] });
        queue(item);
      },
      retry(messageId: string) {
        const item = getState().outbox.find((waiting) => waiting.id === messageId && waiting.failed);
        if (!item) return;
        markOutgoing(messageId, { failed: false, error: '' });
        queue(item);
      },
      discard(messageId: string) {
        const item = getState().outbox.find((waiting) => waiting.id === messageId && waiting.failed);
        if (!item) return;
        item.photos.forEach(env.releasePhoto);
        set({ outbox: getState().outbox.filter((waiting) => waiting.id !== messageId) });
      },

      async remove(messageId: string) {
        await api.remove(id, messageId);
        set({ messages: getState().messages.map((message) => (message.id === messageId ? { ...message, text: '', photos: [], deleted: true } : message)) });
        showInList();
      },

      async keep(messageId: string, input: KeepInput) {
        take([await api.keep(id, messageId, input)]);
      },
      async pin(messageId: string) {
        set({ pin: await api.pin(id, messageId) });
      },
      async unpin() {
        const { pin } = getState();
        if (pin) set({ pin: await api.unpin(id, pin.id) });
      },

      async setMuted(muted: boolean) {
        const show = (value: boolean) => {
          set({ muted: value });
          changeRoom(id, (item) => ({ ...item, muted: value }));
        };
        const before = getState().muted;
        show(muted);
        try {
          await api.mute(id, muted);
        } catch (error) {
          show(before);
          throw error;
        }
      },

      async loadOlder() {
        const { messages, more, loadingOlder } = getState();
        if (!more || loadingOlder || messages.length === 0) return;
        set({ loadingOlder: true });
        try {
          const older = await api.older(id, messages[0].no);
          set({ messages: mergeMessages(getState().messages, older.messages), more: older.more, offline: false });
        } catch {
          set({ offline: true });
        } finally {
          set({ loadingOlder: false });
        }
      },

      // A photo did not load: its signed address has probably run out. Asked for once a minute at most.
      async refreshPhotos(messageId: string) {
        if (env.now() - (refreshed.get(messageId) ?? -Infinity) < PHOTO_REFRESH_MS) return;
        refreshed.set(messageId, env.now());
        try {
          take([await api.message(id, messageId)]);
        } catch {
          // The photo stays unshown; opening the room again tries once more.
        }
      },
    };
  }
  type ChatRoomClient = ReturnType<typeof createRoom>;

  return {
    api,
    getState: store.getState,
    subscribe: store.subscribe,
    room,
    loadRooms,
    applyTotals,
    // The list is on screen: it is read now, and again whenever the totals change.
    showList(shown: boolean) {
      listShown = shown;
      if (shown) void loadRooms();
    },
    setVisible(next: boolean) {
      if (visible === next) return;
      visible = next;
      for (const item of rooms.values()) {
        if (next) item.visibleAgain();
        else item.paused();
      }
    },
    // A phone alert about this room arrived while the app is open.
    alertArrived(id: string) {
      // Hidden, nothing is asked: coming back reads the list and the room anyway.
      if (!visible) return;
      void loadRooms();
      rooms.get(id)?.alerted();
    },
    // After an end(): React runs an effect's cleanup and the effect again on the same client while developing.
    start() {
      ended = false;
    },
    // Logged out: nothing written by one person may go out under the next one's name.
    end() {
      ended = true;
      for (const item of rooms.values()) {
        item.leave();
        for (const photo of [...item.draftPhotos, ...item.getState().outbox.flatMap((waiting) => waiting.photos)]) env.releasePhoto(photo);
      }
    },
    // Lost by logging out: messages that did not go out, and what is still in a room's text box.
    hasUnsent: () => [...rooms.values()].some((item) => item.getState().outbox.length > 0 || item.draft.trim() !== '' || item.draftPhotos.length > 0),
  };
}

export type ChatClient = ReturnType<typeof createChatClient>;
export type ChatRoomClient = ReturnType<ChatClient['room']>;
