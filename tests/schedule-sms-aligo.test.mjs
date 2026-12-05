import test from 'node:test';
import assert from 'node:assert/strict';
import { readAligoSmsConfig, sendAligoSms } from '../app/api/manager/_aligo-sms.ts';
import { sendScheduleSmsBatch } from '../app/api/manager/_schedule-sms-send.ts';

// 공정 일정 문자 보내기 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md): the Aligo SMS call and the
// per-vendor send.

const env = { ALIGO_API_KEY: ' api ', ALIGO_USER_ID: 'user', ALIGO_SENDER_PHONE: '031-381-0489' };

function stubFetch(t, reply = { result_code: 1, message: 'success', msg_id: 123456789, success_cnt: 1, error_cnt: 0, msg_type: 'LMS' }) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url: String(url), body: new URLSearchParams(String(init.body)) });
    return new Response(JSON.stringify(typeof reply === 'function' ? reply(calls.length) : reply), { status: 200 });
  });
  return calls;
}

test('readAligoSmsConfig needs the key, the user and the sender number', () => {
  assert.deepEqual(readAligoSmsConfig(env), { apiKey: 'api', userId: 'user', sender: '0313810489', testMode: false, url: 'https://apis.aligo.in/send/' });
  assert.equal(readAligoSmsConfig({ ...env, ALIGO_SENDER_PHONE: '' }), null);
  assert.equal(readAligoSmsConfig({ ...env, ALIGO_API_KEY: '  ' }), null);
  assert.equal(readAligoSmsConfig({ ...env, ALIGO_TEST_MODE: 'Y' }).testMode, true);
  assert.equal(readAligoSmsConfig({ ...env, ALIGO_SMS_API_URL: 'https://example.test/send/' }).url, 'https://example.test/send/');
});

test('an LMS is sent with its type and title, and test mode only when it is on', async (t) => {
  const calls = stubFetch(t);
  const result = await sendAligoSms({ receiver: '010-1234-5678', message: '본문', msgType: 'LMS', title: '공정 일정 안내' }, env);
  assert.deepEqual(result, { ok: true, msgId: '123456789', msgType: 'LMS', testMode: false });
  assert.equal(calls[0].url, 'https://apis.aligo.in/send/');
  const body = calls[0].body;
  assert.equal(body.get('key'), 'api');
  assert.equal(body.get('user_id'), 'user');
  assert.equal(body.get('sender'), '0313810489');
  assert.equal(body.get('receiver'), '01012345678');
  assert.equal(body.get('msg'), '본문');
  assert.equal(body.get('msg_type'), 'LMS');
  assert.equal(body.get('title'), '공정 일정 안내');
  assert.equal(body.has('testmode_yn'), false);

  await sendAligoSms({ receiver: '01012345678', message: '짧은 문자', msgType: 'SMS', title: '무시됨' }, { ...env, ALIGO_TEST_MODE: 'Y' });
  assert.equal(calls[1].body.has('title'), false);
  assert.equal(calls[1].body.get('msg_type'), 'SMS');
  assert.equal(calls[1].body.get('testmode_yn'), 'Y');
});

test('a negative result code is a failure with Aligo’s message', async (t) => {
  stubFetch(t, { result_code: -101, message: '인증오류입니다.-IP' });
  assert.deepEqual(await sendAligoSms({ receiver: '01012345678', message: '본문', msgType: 'SMS' }, env), { ok: false, error: '인증오류입니다.-IP' });
});

test('an accepted request with a failed receiver is a failure', async (t) => {
  stubFetch(t, { result_code: 1, message: '', msg_id: 1, success_cnt: 0, error_cnt: 1, msg_type: 'SMS' });
  assert.equal((await sendAligoSms({ receiver: '01012345678', message: '본문', msgType: 'SMS' }, env)).ok, false);
});

test('nothing is sent without the settings', async (t) => {
  const calls = stubFetch(t);
  const result = await sendAligoSms({ receiver: '01012345678', message: '본문', msgType: 'SMS' }, {});
  assert.equal(result.ok, false);
  assert.match(result.error, /ALIGO_SENDER_PHONE/);
  assert.equal(calls.length, 0);
});

const storedVendors = {
  v1: { name: '한결목공', manager: '김반장', phone: '010-1234-5678' },
  v2: { name: '바른전기', phone: '02-511-4560' },
  v3: { name: '지운업체', phone: '010-9999-0000', deletedAt: '2026-12-01T00:00:00.000Z' },
};
const request = (recipients) => ({ siteId: 's1', sitePassword: '1234*', entranceEnabled: false, entrancePassword: '', commonMemo: '', recipients });
const recipient = (vendorId, extra = {}) => ({ vendorId, memo: '', tasks: [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }], ...extra });

function deps(overrides = {}) {
  const sent = [];
  return {
    sent,
    deps: {
      readVendor: async (id) => storedVendors[id] ?? null,
      sendSms: async (input) => {
        sent.push(input);
        return { ok: true, msgId: `m${sent.length}`, msgType: input.msgType, testMode: false };
      },
      now: () => '2026-12-05T05:00:00.000Z',
      today: '2026-12-05',
      ...overrides,
    },
  };
}

test('each vendor gets its own message at the phone stored in 협력업체', async () => {
  const { sent, deps: d } = deps();
  const { results, vendorLogs } = await sendScheduleSmsBatch(request([recipient('v1', { memo: '오전 반입' })]), '서울 성동구 아차산로 12', '대표', {}, d);
  assert.deepEqual(results, [{ vendorId: 'v1', ok: true, sentAt: '2026-12-05T05:00:00.000Z', testMode: false }]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].receiver, '01012345678');
  assert.equal(sent[0].msgType, 'LMS');
  assert.equal(sent[0].title, '공정 일정 안내');
  assert.equal(
    sent[0].message,
    '[위브디자인] 공정 일정 안내\n현장: 서울 성동구 아차산로 12\n일정: 12월 8일(화) ~ 12월 10일(목) 목공\n현장 비밀번호: 1234*\n추가: 오전 반입',
  );
  assert.deepEqual(vendorLogs.v1, {
    lastSent: { at: '2026-12-05T05:00:00.000Z', by: '대표', tasks: [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }], testMode: false, msgType: 'LMS', msgId: 'm1' },
  });
});

test('a landline, a vendor in the 휴지통 and a missing vendor are refused without sending', async () => {
  const { sent, deps: d } = deps();
  const previous = { v2: { lastSent: { at: '2026-12-01T00:00:00.000Z', by: '대표', tasks: [] } } };
  const { results, vendorLogs } = await sendScheduleSmsBatch(request([recipient('v2'), recipient('v3'), recipient('v9')]), '주소', '대표', previous, d);
  assert.equal(sent.length, 0);
  assert.deepEqual(results.map((result) => [result.vendorId, result.ok]), [['v2', false], ['v3', false], ['v9', false]]);
  assert.match(results[0].error, /휴대폰/);
  assert.match(results[1].error, /찾을 수 없/);
  // A failure keeps the earlier send and adds the error.
  assert.equal(vendorLogs.v2.lastSent.at, '2026-12-01T00:00:00.000Z');
  assert.deepEqual(vendorLogs.v2.lastError, { at: '2026-12-05T05:00:00.000Z', by: '대표', error: results[0].error });
});

test('an Aligo failure is recorded per vendor and the others still go out', async () => {
  const { deps: d } = deps({
    sendSms: async (input) => (input.receiver === '01012345678' ? { ok: false, error: '잔액 부족' } : { ok: true, msgId: 'm', msgType: 'LMS', testMode: true }),
    readVendor: async (id) => ({ v1: storedVendors.v1, v4: { name: '도배', phone: '010-2222-3333' } })[id] ?? null,
  });
  const { results, vendorLogs } = await sendScheduleSmsBatch(request([recipient('v1'), recipient('v4')]), '주소', '대표', {}, d);
  assert.deepEqual(results, [
    { vendorId: 'v1', ok: false, error: '잔액 부족' },
    { vendorId: 'v4', ok: true, sentAt: '2026-12-05T05:00:00.000Z', testMode: true },
  ]);
  assert.equal(vendorLogs.v1.lastError.error, '잔액 부족');
  assert.equal(vendorLogs.v4.lastSent.testMode, true);
});

test('a message over 2,000 bytes is refused', async () => {
  const { sent, deps: d } = deps();
  const tasks = Array.from({ length: 30 }, (_, index) => ({ name: `공정이름이 꽤 긴 작업 ${index}`, startDate: '2026-12-08', endDate: '2026-12-10' }));
  const { results } = await sendScheduleSmsBatch(request([recipient('v1', { tasks, memo: '가'.repeat(200) })]), '주'.repeat(300), '대표', {}, d);
  assert.equal(sent.length, 0);
  assert.match(results[0].error, /2,000바이트/);
});

test('a vendor that throws while being read fails alone', async () => {
  const { deps: d } = deps({
    readVendor: async (id) => {
      if (id === 'v1') throw new Error('Firestore down');
      return { name: '도배', phone: '010-2222-3333' };
    },
  });
  const { results } = await sendScheduleSmsBatch(request([recipient('v1'), recipient('v4')]), '주소', '대표', {}, d);
  assert.deepEqual(results.map((result) => result.ok), [false, true]);
});
