import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REMOTE_FAILURES,
  REMOTE_REQUEST_MINUTES,
  RUSTDESK_DOWNLOAD_URL,
  RUSTDESK_OPEN_URL,
  agoText,
  formatPcNumber,
  isRemoteRequestLive,
  parsePcNumber,
  remoteConnectUrl,
  remotePollMs,
  sentFromText,
} from '../app/lib/remote-support.ts';

test('a PC number is read the way RustDesk shows it, however it was typed or pasted', () => {
  for (const typed of ['123456789', '123 456 789', ' 123-456-789 ', '１２３ ４５６ ７８９', '123\u00a0456\u00a0789', '\ufeff123456789']) {
    assert.deepEqual(parsePcNumber(typed), { ok: true, pc: '123456789' });
  }
  // RustDesk makes 10-digit numbers when the first one is taken, and short ones on some PCs.
  assert.deepEqual(parsePcNumber('1 234 567 890'), { ok: true, pc: '1234567890' });
  assert.deepEqual(parsePcNumber('98 765 432'), { ok: true, pc: '98765432' });
});

test('a wrong PC number is refused with a reason before anything is saved', () => {
  assert.match(parsePcNumber('').error, /번호를 넣어/);
  assert.match(parsePcNumber('   ').error, /번호를 넣어/);
  assert.match(parsePcNumber('abc 456 789').error, /숫자만/);
  // The one-time password under the number is the usual mix-up: letters and digits together.
  assert.match(parsePcNumber('k7m2xq').error, /숫자만/);
  assert.match(parsePcNumber('12345').error, /자리/);
  assert.match(parsePcNumber('123456789012').error, /자리/);
  assert.match(parsePcNumber('0123456789').error, /다시 확인/);
  for (const odd of [undefined, null, 123456789, {}, ['123456789']]) assert.equal(parsePcNumber(odd).ok, false);
});

test('the number is shown in threes, like RustDesk', () => {
  assert.equal(formatPcNumber('123456789'), '123 456 789');
  assert.equal(formatPcNumber('1234567890'), '1 234 567 890');
  assert.equal(formatPcNumber('98765432'), '98 765 432');
});

test('connecting opens RustDesk on that PC and asks for approval, never for a password', () => {
  assert.equal(remoteConnectUrl('123456789'), 'rustdesk://123456789?request-approval=true');
  assert.equal(RUSTDESK_OPEN_URL, 'rustdesk://');
  assert.match(RUSTDESK_DOWNLOAD_URL, /^https:\/\/github\.com\/rustdesk\/rustdesk\/releases\//);
});

test('a request lives ten minutes after it was last touched', () => {
  const at = Date.parse('2026-12-29T02:00:00.000Z');
  const request = { touchedAt: '2026-12-29T02:00:00.000Z' };
  assert.equal(REMOTE_REQUEST_MINUTES, 10);
  assert.equal(isRemoteRequestLive(request, at), true);
  assert.equal(isRemoteRequestLive(request, at + 10 * 60_000 - 1), true);
  assert.equal(isRemoteRequestLive(request, at + 10 * 60_000), false);
  assert.equal(isRemoteRequestLive({ touchedAt: 'not a time' }, at), false);
});

test('an open panel asks every 3 seconds, long enough to install RustDesk meanwhile, then slows down', () => {
  assert.equal(remotePollMs(0), 3000);
  assert.equal(remotePollMs(30 * 60_000 - 1), 3000);
  assert.equal(remotePollMs(30 * 60_000), 15000);
});

test('the list says when and where a request was sent', () => {
  assert.equal(agoText(0), '방금 요청');
  assert.equal(agoText(3), '3분 전 요청');
  assert.equal(sentFromText('estimate'), '견적 화면에서 보냄');
  assert.equal(sentFromText('office'), '관리 화면에서 보냄');
});

test('every failure RustDesk can show has a way out, in the words it shows', () => {
  const seen = REMOTE_FAILURES.map((failure) => failure.shows).join(' / ');
  for (const words of [/안 열림/, /오프라인/, /ID가 존재하지 않습니다/, /로그인/, /기다리는/, /수동으로 닫았습니다/, /비밀번호/, /시간 초과/, /연결에 실패/]) assert.match(seen, words);
  for (const failure of REMOTE_FAILURES) assert.ok(failure.fix.length > 8, failure.shows);
  // A mistyped number that belongs to someone else's switched-off PC also says 오프라인.
  assert.match(REMOTE_FAILURES.find((failure) => /오프라인/.test(failure.shows)).fix, /PC 번호가 맞는지/);
});

const rowFor = (message) => {
  const rows = REMOTE_FAILURES.filter((failure) => failure.shows.split(' · ').some((words) => message.includes(words)));
  assert.equal(rows.length, 1, message);
  return rows[0];
};

// RustDesk's public server answers in English whatever the program's language (the first real trial, 2026-12-29).
test('what the public server said in the first real trial is on the list, each once, with its way out', () => {
  const offline = rowFor('Failed to connect: the target device is offline or does not exist.: 나중에 시도해 주세요');
  assert.match(offline.fix, /준비 완료/);
  assert.match(offline.fix, /PC 번호가 맞는지/);
  const login = rowFor('The connection is not allowed.\n\nDue to ongoing scamming and botnet abuse, this public server currently requires users to log in before connecting.');
  // Only the public server asks for a login: this PC has not been pointed at our own server yet.
  assert.match(login.fix, /설치 파일/);
  assert.match(login.fix, /로그인은 하지 않아도/);
});

test('what our own server refuses is on the list too, and names the PC the setup file has to run on', () => {
  assert.match(rowFor('ID가 존재하지 않습니다').fix, /직원 PC에서 설치 파일/);
  assert.match(rowFor('키가 일치하지 않습니다').fix, /이 PC에서 설치 파일/);
  assert.match(rowFor('원격 데스크탑이 오프라인입니다').fix, /준비 완료/);
});
