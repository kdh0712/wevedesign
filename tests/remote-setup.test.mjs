import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSetupFile, remoteServerSettings, rustdeskSettingsText, toCp949 } from '../app/api/manager/_remote-setup-file.ts';
import { remoteSetupGet, remoteSetupReady, remoteSetupStart, setupKey } from '../app/api/manager/_remote-setup-core.ts';
import { resolveSessionKey, signSessionToken } from '../app/api/manager/_token.ts';
import { REMOTE_SETUP_MINUTES } from '../app/lib/remote-support.ts';

const MIN = 60_000;
const T0 = Date.parse('2026-12-29T05:00:00.000Z');
// Made up: the real address and key are only in the server's settings, this repository is public.
const HOST = '203.0.113.7';
const KEY = `${'Ab+/'.repeat(10)}Abc=`;
const env = { REMOTE_SUPPORT_HOST: HOST, REMOTE_SUPPORT_KEY: KEY };
const settings = { host: HOST, key: KEY };
const session = resolveSessionKey({ MANAGER_SESSION_SECRET: 'a-test-secret-that-is-long-enough-1234' });
const key = setupKey(session);
const staff = { sub: 'staff-1', name: '김하늘', loginId: 'haneul', role: 'staff' };
const other = { sub: 'staff-2', name: '박바다', loginId: 'bada', role: 'staff' };
const origin = 'https://www.example.com';

const memory = () => {
  const docs = new Map();
  return { docs, get: async (userId) => docs.get(userId) ?? null, put: async (record) => void docs.set(record.userId, structuredClone(record)) };
};
const start = (who = staff, now = T0) => remoteSetupStart(who, { key, settings, origin }, now);
const fileText = (body) => new TextDecoder('euc-kr').decode(Buffer.from(body.file, 'base64'));
const tokenIn = (body) => /token=([\w.-]+)/.exec(fileText(body))[1];

test('the server settings are used only when both look right', () => {
  assert.deepEqual(remoteServerSettings(env), settings);
  assert.deepEqual(remoteServerSettings({ REMOTE_SUPPORT_HOST: ` ${HOST} `, REMOTE_SUPPORT_KEY: `${KEY}\n` }), settings);
  assert.equal(remoteServerSettings({}), null);
  assert.equal(remoteServerSettings({ ...env, REMOTE_SUPPORT_KEY: '' }), null);
  assert.equal(remoteServerSettings({ ...env, REMOTE_SUPPORT_KEY: 'short' }), null);
  // Both end up in a file that runs as administrator: nothing that means something to Windows' command window.
  for (const host of ['1.2.3.4 & calc', '1.2.3.4"', 'a%b', 'https://1.2.3.4', '-x']) assert.equal(remoteServerSettings({ ...env, REMOTE_SUPPORT_HOST: host }), null, host);
});

test('the settings text is what RustDesk reads back', () => {
  const text = rustdeskSettingsText(settings);
  assert.match(text, /^[\w-]+$/);
  assert.deepEqual(JSON.parse(Buffer.from([...text].reverse().join(''), 'base64url').toString('utf8')), { host: HOST, relay: '', api: '', key: KEY });
});

test('Korean is written the way the command window reads it, and a letter it cannot show is an error', () => {
  assert.deepEqual([...toCp949('원A→')], [191, 248, 65, 161, 230]);
  assert.throws(() => toCp949('😀'), /cannot be written/);
});

test('the file installs, sets and reports, in that order, with Windows line ends', () => {
  const bytes = buildSetupFile({ settings, origin, token: 'abc.def' });
  const text = new TextDecoder('euc-kr').decode(bytes);
  assert.ok(!text.includes('\uFFFD'));
  assert.equal(text.split('\n').length, text.split('\r\n').length);
  const at = (part) => { const i = text.indexOf(part); assert.ok(i > 0, part); return i; };
  assert.ok(at('--silent-install') < at('--config '));
  assert.ok(at('--config ') < at('--get-id'));
  assert.ok(at('--get-id') < at(`${origin}/api/manager/remote-support/ready`));
  assert.ok(at('SHA256') < at('--silent-install'));
  assert.ok(text.includes(rustdeskSettingsText(settings)));
  assert.ok(text.includes('token=abc.def'));
});

// It runs as administrator: a folder named by someone's own WORK variable, or a curl.exe lying in Downloads, must never be used.
// And with Git's tools first in the PATH, 'find' is another program altogether (found in a rehearsal, 2026-12-29).
test('before anything else the file forgets an inherited work folder, leaves the folder it was opened in and uses only Windows tools', () => {
  const lines = new TextDecoder('euc-kr').decode(buildSetupFile({ settings, origin, token: 'abc.def' })).split('\r\n');
  const first = lines.findIndex((line) => /goto|fltmc|powershell|curl|find|sc |ping/.test(line));
  for (const needed of ['set "WORK="', 'set "PATH=%SystemRoot%\\System32;%SystemRoot%;%SystemRoot%\\System32\\Wbem;%SystemRoot%\\System32\\WindowsPowerShell\\v1.0"', 'cd /d "%SystemRoot%\\System32"']) {
    const at = lines.indexOf(needed);
    assert.ok(at > 0 && at < first, needed);
  }
  assert.ok(lines.includes('set "WORK=%PF%\\weve-remote-%RANDOM%%RANDOM%"'));
});

// RustDesk's own answer (--option) also comes from the signed-in user's settings while its service is still starting.
test('the settings count as put in only when they are in the file the RustDesk service reads', () => {
  const text = new TextDecoder('euc-kr').decode(buildSetupFile({ settings, origin, token: 'abc.def' }));
  assert.ok(text.includes('set "CONF=%SystemRoot%\\ServiceProfiles\\LocalService\\AppData\\Roaming\\RustDesk\\config\\RustDesk2.toml"'));
  for (const value of [HOST, KEY]) assert.ok(text.includes(`findstr /l /c:"${value}" "%CONF%"`), value);
});

test('every place the file jumps to exists once', () => {
  const text = new TextDecoder('euc-kr').decode(buildSetupFile({ settings, origin, token: 'abc.def' }));
  const labels = [...text.matchAll(/^:(\w+)/gm)].map((m) => m[1]);
  assert.equal(new Set(labels).size, labels.length);
  const jumps = [...text.matchAll(/goto (\w+)/g)].map((m) => m[1]);
  assert.ok(jumps.length > 5);
  for (const label of jumps) assert.ok(labels.includes(label), label);
});

test('an address or token that would mean something to the command window never gets into the file', () => {
  for (const bad of ['https://a.com/"&calc', 'https://a.com%PATH%', 'ftp://a.com', 'https://a.com/x', '']) assert.throws(() => buildSetupFile({ settings, origin: bad, token: 'abc.def' }), /address/, bad);
  for (const bad of ['a b', 'a"b', 'a&b', '%x%', '']) assert.throws(() => buildSetupFile({ settings, origin, token: bad }), /token/, bad);
});

test('the PC number arrives at the panel that asked for the file', async () => {
  const store = memory();
  const got = start();
  assert.equal(got.status, 200);
  assert.match(got.body.name, /\.bat$/);
  assert.deepEqual((await remoteSetupGet(store, staff, got.body.id, T0)).body, { pc: null });
  const ready = await remoteSetupReady(store, key, { token: tokenIn(got.body), pc: '123456789' }, T0 + 2 * MIN);
  assert.deepEqual(ready, { status: 200, body: { ok: true } });
  assert.deepEqual((await remoteSetupGet(store, staff, got.body.id, T0 + 2 * MIN)).body, { pc: '123456789' });
});

test('the file and the text to paste by hand carry the same settings', () => {
  assert.equal(start().body.settings, rustdeskSettingsText(settings));
});

test('nobody else sees the number, and an older file does not answer for a newer one', async () => {
  const store = memory();
  const first = start().body;
  const second = start().body;
  assert.notEqual(first.id, second.id);
  await remoteSetupReady(store, key, { token: tokenIn(first), pc: '123456789' }, T0);
  assert.deepEqual((await remoteSetupGet(store, other, first.id, T0)).body, { pc: null });
  assert.deepEqual((await remoteSetupGet(store, staff, second.id, T0)).body, { pc: null });
});

test('one account sets up several PCs: none takes the place of another, and old ones go', async () => {
  const store = memory();
  const files = Array.from({ length: 12 }, () => start().body);
  for (const [index, file] of files.entries()) await remoteSetupReady(store, key, { token: tokenIn(file), pc: String(100000000 + index) }, T0 + index);
  assert.deepEqual((await remoteSetupGet(store, staff, files[2].id, T0 + MIN)).body, { pc: '100000002' });
  assert.deepEqual((await remoteSetupGet(store, staff, files[11].id, T0 + MIN)).body, { pc: '100000011' });
  assert.equal(store.docs.get('staff-1').reports.length, 10);
  // The same file run again counts once, with its newest number.
  await remoteSetupReady(store, key, { token: tokenIn(files[11]), pc: '222333444' }, T0 + MIN);
  assert.deepEqual((await remoteSetupGet(store, staff, files[11].id, T0 + MIN)).body, { pc: '222333444' });
  assert.equal(store.docs.get('staff-1').reports.length, 10);
});

test('a browser that downloads the file again keeps its id, so whichever copy is opened answers', async () => {
  const store = memory();
  const first = start().body;
  const again = remoteSetupStart(staff, { key, settings, origin, id: first.id }, T0 + MIN).body;
  assert.equal(again.id, first.id);
  await remoteSetupReady(store, key, { token: tokenIn(first), pc: '123456789' }, T0 + 2 * MIN);
  assert.deepEqual((await remoteSetupGet(store, staff, again.id, T0 + 2 * MIN)).body, { pc: '123456789' });
  for (const odd of ['', 'a/b', 7, null, 'x'.repeat(200)]) assert.match(remoteSetupStart(staff, { key, settings, origin, id: odd }, T0).body.id, /^[\w-]{24}$/);
});

test('the file reports for an hour, and not with a changed, foreign or login token', async () => {
  const store = memory();
  const token = tokenIn(start().body);
  assert.equal(REMOTE_SETUP_MINUTES, 60);
  const refused = async (input, now = T0) => {
    const reply = await remoteSetupReady(store, key, input, now);
    assert.equal(reply.status, 403, JSON.stringify(input));
    assert.equal(store.docs.size, 0);
  };
  await refused({ token, pc: '123456789' }, T0 + 60 * MIN);
  const [body, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), sub: 'admin' })).toString('base64url');
  await refused({ token: `${forged}.${signature}`, pc: '123456789' });
  await refused({ token: `${token}=`, pc: '123456789' });
  const { token: login } = signSessionToken({ sub: 'staff-1', name: '', loginId: '', role: 'staff', perms: [], src: 'account' }, session, T0);
  await refused({ token: login, pc: '123456789' });
  for (const odd of [undefined, null, 5, '', '.', 'a.b.c', {}]) await refused({ token: odd, pc: '123456789' });
  // Nor does the file's token open anything a login opens.
  const { verifySessionToken } = await import('../app/api/manager/_token.ts');
  assert.equal(verifySessionToken(token, session, T0), null);
});

test('a number that is not a PC number is refused', async () => {
  const store = memory();
  const token = tokenIn(start().body);
  for (const pc of ['', 'abc', '12', '0123456789', undefined]) assert.equal((await remoteSetupReady(store, key, { token, pc }, T0)).status, 400);
  assert.equal(store.docs.size, 0);
});

test('without the server settings or a signing key there is no file, and the reason is said', () => {
  const missing = remoteSetupStart(staff, { key, settings: null, origin }, T0);
  assert.equal(missing.status, 503);
  assert.match(missing.body.error, /서버 주소/);
  assert.equal(remoteSetupStart(staff, { key: null, settings, origin }, T0).status, 503);
});

test('an odd setup id is refused before anything is read', async () => {
  const store = { get: async () => assert.fail('read'), put: async () => {} };
  for (const id of ['', 'a/b', '../x', 'x'.repeat(200)]) assert.equal((await remoteSetupGet(store, staff, id, T0)).status, 400);
});
