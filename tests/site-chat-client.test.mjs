import test from 'node:test';
import assert from 'node:assert/strict';
import { createChatClient } from '../app/manager-weve-7519/chat/chat-client.ts';

const flush = async () => {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

// A server with one busy room, and a clock the test moves by hand.
function setup({ messages = 3, myRead = 3 } = {}) {
  let nowMs = 0;
  let nextTimer = 1;
  const timers = new Map();
  const env = {
    now: () => nowMs,
    setTimer: (run, ms) => {
      timers.set(nextTimer, { run, at: nowMs + ms });
      return nextTimer++;
    },
    clearTimer: (id) => timers.delete(id),
    newId: (() => {
      let n = 0;
      return () => `cm-${String((n += 1)).padStart(24, 'a')}`;
    })(),
    releasePhoto: (photo) => server.released.push(photo.key),
  };
  const advance = async (ms) => {
    const end = nowMs + ms;
    for (;;) {
      const next = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      nowMs = next[1].at;
      timers.delete(next[0]);
      next[1].run();
      await flush();
    }
    nowMs = end;
  };
  const message = (no, by = 'pOther', extra = {}) => ({ id: `cm-${String(no).padStart(24, '0')}`, no, text: `글 ${no}`, photos: [], createdAt: '', by, byName: by, deleted: false, ...extra });
  const server = {
    rev: messages,
    messages: Array.from({ length: messages }, (_, index) => ({ rev: index + 1, message: message(index + 1) })),
    reads: { pMe: myRead, pOther: messages },
    calls: [],
    released: [],
    fail: null,
    loseAnswer: false,
    gone: false,
    pin: null,
    reset: false,
    version: 1,
  };
  const people = () => Object.entries(server.reads).map(([id, read]) => ({ id, name: id, read }));
  const newest = () => server.messages.length;
  const land = (by, extra = {}) => {
    server.rev += 1;
    server.version += 1;
    const landed = message(newest() + 1, by, extra);
    server.messages.push({ rev: server.rev, message: landed });
    return landed;
  };
  const guard = () => {
    if (server.fail) throw server.fail;
  };
  const api = {
    summary: async () => {
      server.calls.push('summary');
      guard();
      const unread = newest() - server.reads.pMe;
      return { me: 'pMe', total: unread, version: server.version, rooms: [{ id: 'all', title: '전체 방', no: 0, unread: 0, muted: false, lastAt: '', lastLine: '' }, { id: 's1', title: '평촌', no: newest(), unread, muted: false, lastAt: '', lastLine: '' }] };
    },
    open: async (room) => {
      server.calls.push(`open:${room}`);
      guard();
      return { me: 'pMe', room, title: '평촌', muted: false, rev: server.rev, people: people(), pin: server.pin, messages: server.messages.map((item) => item.message).slice(-50), more: newest() > 50 };
    },
    older: async (room, before) => {
      server.calls.push(`older:${before}`);
      guard();
      const older = server.messages.map((item) => item.message).filter((item) => item.no < before).slice(-50);
      return { messages: older, more: older.length > 0 && older[0].no > 1 };
    },
    message: async (room, id) => {
      server.calls.push('message');
      return { ...server.messages.find((item) => item.message.id === id).message, text: '다시 읽음' };
    },
    sync: async (room, rev, read) => {
      server.calls.push(`sync:${read}`);
      guard();
      if (server.gone) return { gone: true, changed: false, rev: server.rev, messages: [], people: [] };
      if (server.reset) {
        server.reset = false;
        return { reset: true, changed: true, rev: server.rev, messages: [], people: people() };
      }
      if (read) server.reads.pMe = Math.max(server.reads.pMe, read);
      return { changed: server.rev !== rev || read > 0, rev: server.rev, messages: server.messages.filter((item) => item.rev > rev).map((item) => item.message), people: people(), pin: server.pin };
    },
    send: async (room, input) => {
      server.calls.push(`send:${input.text}`);
      guard();
      const known = server.messages.find((item) => item.message.id === input.id);
      const saved = known?.message ?? land('pMe', { id: input.id, text: input.text, photos: input.photos });
      server.reads.pMe = newest();
      if (server.loseAnswer) {
        server.loseAnswer = false;
        throw new Error('연결이 불안정합니다.');
      }
      return saved;
    },
    remove: async (room, id) => {
      server.calls.push('remove');
      guard();
      const item = server.messages.find((entry) => entry.message.id === id);
      server.rev += 1;
      Object.assign(item, { rev: server.rev, message: { ...item.message, text: '', deleted: true } });
    },
    mute: async (room, muted) => {
      server.calls.push(`mute:${muted}`);
      guard();
    },
    keep: async (room, id, input) => {
      server.calls.push(`keep:${input.kind}:${input.text}:${input.assignee}`);
      guard();
      const item = server.messages.find((entry) => entry.message.id === id);
      server.rev += 1;
      Object.assign(item, { rev: server.rev, message: { ...item.message, [input.kind]: true } });
      return item.message;
    },
    pin: async (room, id) => {
      server.calls.push('pin');
      guard();
      server.rev += 1;
      return (server.pin = { id, text: '글', photos: 0, byName: 'pOther', pinnedByName: 'pMe' });
    },
    unpin: async () => {
      guard();
      server.rev += 1;
      return (server.pin = null);
    },
    uploadPhoto: async (room, photo) => {
      server.calls.push(`upload:${photo.key}`);
      guard();
      return { id: photo.key, pathname: `chat/${photo.key}.jpg`, width: 1, height: 1 };
    },
  };
  const client = createChatClient(api, env);
  return { client, server, advance, land, setNow: (ms) => (nowMs = ms) };
}
const texts = (room) => room.getState().messages.map((message) => message.text);
const syncs = (server) => server.calls.filter((call) => call.startsWith('sync')).length;

test('an opened room asks every 5 seconds, then every 20, then only when the totals change', async () => {
  const { client, server, advance, land } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  assert.deepEqual([room.getState().status, room.getState().title, texts(room)], ['ready', '평촌', ['글 1', '글 2', '글 3']]);
  await advance(60_000);
  const busy = syncs(server);
  assert.ok(busy >= 11 && busy <= 13, `${busy} in the first minute`);
  await advance(5 * 60_000);
  const quiet = syncs(server) - busy;
  assert.ok(quiet >= 14 && quiet <= 16, `${quiet} in the next five minutes`);
  await advance(30_000);
  const before = syncs(server);
  await advance(30 * 60_000);
  assert.equal(syncs(server), before, 'left alone');
  land('pOther');
  client.applyTotals({ total: 1, version: server.version });
  await flush();
  assert.equal(syncs(server), before + 1);
  assert.equal(room.getState().messages.length, 4);
  await advance(10_000);
  assert.equal(syncs(server), before + 3, 'a message makes the room busy again');
});

test('nothing is asked while the page is hidden or after leaving; coming back asks at once', async () => {
  const { client, server, advance } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  client.setVisible(false);
  await advance(60_000);
  assert.equal(syncs(server), 0);
  client.setVisible(true);
  await flush();
  assert.equal(syncs(server), 1);
  room.leave();
  await advance(60_000);
  assert.equal(syncs(server), 1);
  room.enter();
  await flush();
  assert.deepEqual([syncs(server), server.calls.filter((call) => call === 'open:s1').length], [2, 1]);
});

test('reading is told once, and the count on the list and the badge fall with it', async () => {
  const { client, server, advance } = setup({ messages: 5, myRead: 2 });
  await client.loadRooms();
  assert.equal(client.getState().total, 3);
  const room = client.room('s1');
  room.enter();
  await flush();
  assert.equal(room.getState().firstUnread, 3);
  room.seen(5);
  await flush();
  assert.equal(server.reads.pMe, 5);
  assert.deepEqual([client.getState().total, client.getState().rooms[1].unread], [0, 0]);
  room.seen(5);
  room.seen(4);
  await advance(11_000);
  assert.deepEqual(server.calls.filter((call) => call.startsWith('sync')), ['sync:5', 'sync:0', 'sync:0']);
});

test('coming back to a room marks where the new messages start', async () => {
  const { client, server, advance, land } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  assert.equal(room.getState().firstUnread, 0);
  room.leave();
  land('pOther');
  land('pOther');
  room.enter();
  await flush();
  assert.equal(room.getState().firstUnread, 4);
  room.seen(5);
  await flush();
  land('pOther');
  await advance(5000);
  assert.deepEqual([server.messages.length, room.getState().messages.length, room.getState().firstUnread], [6, 6, 4]);
});

test('what was left unread is still marked on coming back, and what was read is not', async () => {
  const { client } = setup({ messages: 5, myRead: 1 });
  const room = client.room('s1');
  room.enter();
  await flush();
  assert.equal(room.getState().firstUnread, 2);
  room.leave();
  assert.equal(room.getState().firstUnread, 2, 'left without reading to the end');
  room.enter();
  await flush();
  assert.equal(room.getState().firstUnread, 2);
  room.seen(5);
  room.leave();
  assert.equal(room.getState().firstUnread, 0, 'read, although the server has not answered yet');
});

test('coming back to the page marks where the messages missed meanwhile start', async () => {
  const { client, land } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  client.setVisible(false);
  land('pOther');
  land('pOther');
  client.setVisible(true);
  await flush();
  assert.equal(room.getState().firstUnread, 4);
});

test('a read mark that failed goes again with the next request', async () => {
  const { client, server, advance } = setup({ messages: 5, myRead: 2 });
  const room = client.room('s1');
  room.enter();
  await flush();
  server.fail = new Error('연결이 불안정합니다.');
  room.seen(5);
  await flush();
  assert.equal(room.getState().offline, true);
  server.fail = null;
  await advance(5000);
  assert.deepEqual([server.reads.pMe, room.getState().offline], [5, false]);
});

test('a message shows at once, then takes its place in the room', async () => {
  const { client } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  room.send('안녕하세요', []);
  assert.deepEqual(room.getState().outbox.map((item) => [item.text, item.failed]), [['안녕하세요', false]]);
  await flush();
  assert.deepEqual([room.getState().outbox, texts(room).at(-1)], [[], '안녕하세요']);
});

test('messages sent quickly one after another keep their order', async () => {
  const { client } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  for (const text of ['하나', '둘', '셋']) room.send(text, []);
  await flush();
  assert.deepEqual(texts(room).slice(-3), ['하나', '둘', '셋']);
});

test('a failed message stays with its reason; sending it again uses the same id', async () => {
  const { client, server } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  server.loseAnswer = true;
  room.send('한 번만', []);
  await flush();
  const [failed] = room.getState().outbox;
  assert.deepEqual([failed.failed, failed.error], [true, '연결이 불안정합니다.']);
  room.retry(failed.id);
  await flush();
  assert.deepEqual([room.getState().outbox.length, texts(room).filter((text) => text === '한 번만').length, server.messages.length], [0, 1, 4]);
});

test('a message that was saved although its answer was lost stops being shown as failed', async () => {
  const { client, server, advance } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  server.loseAnswer = true;
  room.send('사실은 갔음', []);
  await flush();
  assert.equal(room.getState().outbox.length, 1);
  await advance(5000);
  assert.deepEqual([room.getState().outbox.length, texts(room).filter((text) => text === '사실은 갔음').length], [0, 1]);
});

test('photos that went up are not sent up again by a retry', async () => {
  const { client, server } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  const { uploadPhoto } = client.api;
  client.api.uploadPhoto = async (roomId, photo) => {
    if (photo.key === 'b' && !server.second) {
      server.second = true;
      throw new Error('사진을 보내지 못했어요.');
    }
    return uploadPhoto(roomId, photo);
  };
  room.send('', [{ key: 'a', previewUrl: '' }, { key: 'b', previewUrl: '' }]);
  await flush();
  assert.equal(room.getState().outbox[0].failed, true);
  room.retry(room.getState().outbox[0].id);
  await flush();
  assert.deepEqual(server.calls.filter((call) => call.startsWith('upload')), ['upload:a', 'upload:b']);
  assert.deepEqual(room.getState().messages.at(-1).photos.map((photo) => photo.id), ['a', 'b']);
  assert.deepEqual(server.released, ['a', 'b']);
});

test('a failed message can be thrown away', async () => {
  const { client, server } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  server.fail = new Error('x');
  room.send('버릴 글', [{ key: 'a', previewUrl: '' }]);
  await flush();
  assert.equal(client.hasUnsent(), true);
  room.discard(room.getState().outbox[0].id);
  assert.deepEqual([room.getState().outbox, server.released, client.hasUnsent()], [[], ['a'], false]);
});

test('what is written but not sent yet counts as unsent: text or photos, not spaces', async () => {
  const { client } = setup();
  const room = client.room('s1');
  assert.equal(client.hasUnsent(), false);
  room.draft = '쓰다 만 글';
  assert.equal(client.hasUnsent(), true);
  room.draft = '  \n';
  assert.equal(client.hasUnsent(), false);
  room.draftPhotos = [{ key: 'a', previewUrl: '' }];
  assert.equal(client.hasUnsent(), true);
});

test('a deleted message is replaced in place, in the open room and after coming back', async () => {
  const { client, server } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  await room.remove(room.getState().messages[1].id);
  assert.deepEqual(room.getState().messages.map((message) => message.deleted), [false, true, false]);
  room.leave();
  await client.api.remove('s1', server.messages[0].message.id);
  room.enter();
  await flush();
  assert.deepEqual(room.getState().messages.map((message) => message.deleted), [true, true, false]);
});

test('older messages are added in front, one request at a time', async () => {
  const { client, server } = setup({ messages: 120, myRead: 120 });
  const room = client.room('s1');
  room.enter();
  await flush();
  assert.equal(room.getState().messages[0].no, 71);
  void room.loadOlder();
  void room.loadOlder();
  await flush();
  assert.deepEqual([room.getState().messages[0].no, server.calls.filter((call) => call.startsWith('older')).length], [21, 1]);
  await room.loadOlder();
  assert.deepEqual([room.getState().messages.length, room.getState().more], [120, false]);
});

test('after missing too much the room is opened again instead of showing a gap', async () => {
  const { client, server, land } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  for (let i = 0; i < 100; i += 1) land('pOther');
  server.reset = true;
  await room.refresh();
  await flush();
  assert.deepEqual([room.getState().messages[0].no, room.getState().messages.at(-1).no], [54, 103]);
});

test('a room whose site went to the 휴지통 says so and keeps what was not sent', async () => {
  const { client, server, advance } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  room.draft = '쓰던 글';
  server.gone = true;
  await room.refresh();
  assert.deepEqual([room.getState().closed, room.draft, room.getState().messages.length], [true, '쓰던 글', 3]);
  const calls = syncs(server);
  await advance(60_000);
  assert.equal(syncs(server), calls);
});

test('a room that cannot be opened shows the reason and can be tried again', async () => {
  const { client, server } = setup();
  server.fail = new Error('대화를 불러오지 못했어요.');
  const room = client.room('s1');
  room.enter();
  await flush();
  assert.deepEqual([room.getState().status, room.getState().error], ['error', '대화를 불러오지 못했어요.']);
  server.fail = null;
  room.reopen();
  await flush();
  assert.equal(room.getState().status, 'ready');
});

test('muting shows at once and goes back when it could not be saved', async () => {
  const { client, server } = setup({ messages: 5, myRead: 2 });
  await client.loadRooms();
  const room = client.room('s1');
  room.enter();
  await flush();
  await room.setMuted(true);
  assert.deepEqual([room.getState().muted, client.getState().rooms[1].muted, client.getState().total], [true, true, 0]);
  server.fail = new Error('x');
  await assert.rejects(room.setMuted(false));
  assert.deepEqual([room.getState().muted, client.getState().total], [true, 0]);
});

test('a photo whose address ran out is asked for once, not again and again', async () => {
  const { client, server } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  const { id } = room.getState().messages[0];
  await room.refreshPhotos(id);
  await room.refreshPhotos(id);
  assert.deepEqual([server.calls.filter((call) => call === 'message').length, texts(room)[0]], [1, '다시 읽음']);
});

test('the list is read again only when something changed', async () => {
  const { client, server } = setup();
  await client.loadRooms();
  client.showList(true);
  await flush();
  const before = server.calls.filter((call) => call === 'summary').length;
  client.applyTotals({ total: 0, version: server.version });
  await flush();
  assert.equal(server.calls.filter((call) => call === 'summary').length, before);
  client.applyTotals({ total: 1, version: server.version + 1 });
  await flush();
  assert.equal(server.calls.filter((call) => call === 'summary').length, before + 1);
});

test('the list follows the open room at once, and a first message puts its room on the list', async () => {
  const { client, server } = setup();
  await client.loadRooms();
  const room = client.room('s1');
  room.enter();
  await flush();
  const before = server.calls.filter((call) => call === 'summary').length;
  room.send('방금 쓴 글', []);
  await flush();
  assert.deepEqual([client.getState().rooms[1].lastLine, client.getState().rooms[1].unread, client.getState().total], ['pMe: 방금 쓴 글', 0, 0]);
  assert.equal(server.calls.filter((call) => call === 'summary').length, before);
  const fresh = client.room('s2');
  fresh.enter();
  await flush();
  assert.equal(server.calls.filter((call) => call === 'summary').length, before + 1);
});

test('deleting the last message takes its text off the list at once', async () => {
  const { client } = setup();
  await client.loadRooms();
  const room = client.room('s1');
  room.enter();
  await flush();
  room.send('잘못 쓴 글', []);
  await flush();
  assert.equal(client.getState().rooms[1].lastLine, 'pMe: 잘못 쓴 글');
  await room.remove(room.getState().messages[0].id);
  assert.equal(client.getState().rooms[1].lastLine, 'pMe: 잘못 쓴 글', 'an earlier message is not the line');
  await room.remove(room.getState().messages.at(-1).id);
  assert.equal(client.getState().rooms[1].lastLine, '지운 메시지입니다');
});

test('a logout lets go of the pictures that were not sent', async () => {
  const { client, server } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  server.fail = new Error('x');
  room.send('실패', [{ key: 'a', previewUrl: '' }]);
  await flush();
  room.draftPhotos = [{ key: 'b', previewUrl: '' }];
  client.end();
  assert.deepEqual(server.released.sort(), ['a', 'b']);
});

test('a phone alert while the app is hidden asks for nothing', async () => {
  const { client, server } = setup();
  await client.loadRooms();
  client.setVisible(false);
  server.calls.length = 0;
  client.alertArrived('s1');
  await flush();
  assert.deepEqual(server.calls, []);
});

test('after a logout nothing more is sent', async () => {
  const { client, server } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  room.send('앞사람의 글', []);
  client.end();
  await flush();
  assert.deepEqual(server.calls.filter((call) => call.startsWith('send')), []);
});

test('a phone alert makes the open room read at once, and never opens a room by itself', async () => {
  const { client, server, land, advance } = setup();
  await client.loadRooms();
  const room = client.room('s1');
  room.enter();
  await flush();
  await advance(1000);
  land('pOther');
  client.alertArrived('s1');
  await flush();
  assert.equal(room.getState().messages.at(-1).no, 4, 'without waiting for the next 5 seconds');
  room.leave();
  server.calls.length = 0;
  land('pOther');
  client.alertArrived('s1');
  client.alertArrived('s2');
  await flush();
  assert.deepEqual([...new Set(server.calls)], ['summary']);
});

test('a change to an old message not loaded yet leaves no gap in the talk', async () => {
  const { client, server, advance } = setup({ messages: 120, myRead: 120 });
  const room = client.room('s1');
  room.enter();
  await flush();
  const mark = (no) => {
    server.rev += 1;
    server.messages[no - 1] = { rev: server.rev, message: { ...server.messages[no - 1].message, todo: true } };
  };
  mark(10);
  mark(100);
  await advance(5000);
  assert.deepEqual([room.getState().messages[0].no, room.getState().messages.find((message) => message.no === 100).todo], [71, true]);
  await room.loadOlder();
  await room.loadOlder();
  assert.deepEqual(room.getState().messages.map((message) => message.no), Array.from({ length: 120 }, (_, index) => index + 1));
  assert.equal(room.getState().messages[9].todo, true);
  mark(1);
  await advance(5000);
  assert.equal(room.getState().messages[0].todo, true);
});

test('a message sent to 할 일 carries its mark at once; a refusal reaches the caller', async () => {
  const { client, server } = setup();
  const room = client.room('s1');
  room.enter();
  await flush();
  const { id } = room.getState().messages[1];
  await room.keep(id, { kind: 'todo', text: '타일 주문', assignee: 'pOther' });
  assert.deepEqual(room.getState().messages.map((message) => Boolean(message.todo)), [false, true, false]);
  assert.ok(server.calls.includes('keep:todo:타일 주문:pOther'));
  server.fail = new Error('이미 할 일로 보낸 메시지예요.');
  await assert.rejects(room.keep(id, { kind: 'todo', text: '타일', assignee: '' }), /이미/);
});

test('the pinned message: on opening, on pinning here, and when someone else changes it', async () => {
  const { client, server, advance } = setup();
  server.pin = { id: 'x', text: '먼저', photos: 0, byName: 'a', pinnedByName: 'b' };
  const room = client.room('s1');
  room.enter();
  await flush();
  assert.equal(room.getState().pin.text, '먼저');
  await room.pin(room.getState().messages[0].id);
  assert.equal(room.getState().pin.text, '글');
  server.pin = null;
  server.rev += 1;
  await advance(5000);
  assert.equal(room.getState().pin, null);
  await room.pin(room.getState().messages[0].id);
  await room.unpin();
  assert.equal(room.getState().pin, null);
});
