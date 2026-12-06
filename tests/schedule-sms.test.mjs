import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEDULE_SMS_CONFIRM_GUARD_MS,
  SCHEDULE_SMS_LIMITS,
  isScheduleSmsPreselected,
  scheduleSmsConfirmReady,
  buildScheduleSmsText,
  estimateScheduleSmsCost,
  formatSmsDate,
  koreaToday,
  formatSmsTaskLine,
  groupScheduleByVendor,
  parseScheduleSmsRequest,
  scheduleSmsLogFromRecord,
  scheduleSmsVendorField,
  smsByteLength,
  smsMessageType,
  stripSmsUnsupported,
  vendorShareStatus,
} from '../app/lib/schedule-sms.ts';

// 공정 일정 문자 보내기 (spec docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md).

const TODAY = '2026-12-05';
const task = (extra = {}) => ({
  id: 't1', name: '목공', startDate: '2026-12-08', endDate: '2026-12-10', vendorId: 'v1', vendorName: '한결목공 · 김반장', vendorPhone: '010-1234-5678', ...extra,
});
const vendors = [
  { _id: 'v1', name: '한결목공', manager: '김반장', phone: '010-1234-5678' },
  { _id: 'v2', name: '바른전기', manager: '', phone: '02-511-4560' },
];
const shared = (extra = {}) => ({
  address: '서울 성동구 아차산로 12, 101동 1203호', sitePassword: '1234*', entranceEnabled: true, entrancePassword: '#5678', commonMemo: '', ...extra,
});

test('groupScheduleByVendor puts every task of one vendor together, sorted by start date', () => {
  const { groups, unassigned } = groupScheduleByVendor(
    [
      task({ id: 'b', name: '목공 마감', startDate: '2026-12-15', endDate: '2026-12-15' }),
      task({ id: 'c', name: '전기', startDate: '2026-12-09', endDate: '2026-12-09', vendorId: 'v2', vendorName: '바른전기', vendorPhone: '02-511-4560' }),
      task({ id: 'a' }),
    ],
    vendors,
  );
  assert.deepEqual(groups.map((group) => group.vendorId), ['v1', 'v2']);
  assert.deepEqual(groups[0].tasks.map((item) => item.id), ['a', 'b']);
  assert.equal(groups[0].label, '한결목공 · 김반장');
  assert.equal(groups[0].mobile, '01012345678');
  assert.deepEqual(unassigned, []);
});

test('a vendor with a landline or no phone has no mobile', () => {
  const { groups } = groupScheduleByVendor([task({ vendorId: 'v2' }), task({ id: 't2', vendorId: 'v9', vendorName: '없는업체', vendorPhone: '' })], vendors);
  assert.equal(groups.find((group) => group.vendorId === 'v2').mobile, null);
  const gone = groups.find((group) => group.vendorId === 'v9');
  assert.equal(gone.mobile, null);
  assert.equal(gone.label, '없는업체');
});

test('each vendor group carries the 담당자 saved on the vendor', () => {
  const { groups } = groupScheduleByVendor([task(), task({ id: 't2', vendorId: 'v2' })], [{ ...vendors[0], smsSenderId: 'b' }, vendors[1]]);
  assert.deepEqual(groups.map((group) => group.senderId), ['b', '']);
});

test('the current vendor list wins over the name and phone copied into the task', () => {
  const { groups } = groupScheduleByVendor([task({ vendorName: '옛이름', vendorPhone: '010-0000-0000' })], vendors);
  assert.equal(groups[0].label, '한결목공 · 김반장');
  assert.equal(groups[0].phone, '010-1234-5678');
});

test('tasks without a name or a start date are neither sent nor listed as 담당자 미정', () => {
  const { groups, unassigned } = groupScheduleByVendor(
    [
      task({ id: 'blank', name: '', vendorId: '', vendorName: '', vendorPhone: '' }),
      task({ id: 'nodate', startDate: '', endDate: '' }),
      task({ id: 'nodate2', name: '철거', startDate: '', endDate: '', vendorId: '' }),
      task({ id: 'free', name: '도배', startDate: '2026-12-20', endDate: '', vendorId: '', vendorName: '', vendorPhone: '' }),
    ],
    vendors,
  );
  assert.deepEqual(groups, []);
  assert.deepEqual(unassigned, [{ id: 'free', name: '도배', startDate: '2026-12-20', endDate: '2026-12-20' }]);
});

test('formatSmsDate shows month, day and weekday, and the year only when it is not this year', () => {
  assert.equal(formatSmsDate('2026-12-08', TODAY), '12월 8일(화)');
  assert.equal(formatSmsDate('2027-01-04', TODAY), '2027년 1월 4일(월)');
});

test('formatSmsTaskLine shows a range, or one day', () => {
  assert.equal(formatSmsTaskLine({ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }, TODAY), '12월 8일(화) ~ 12월 10일(목) 목공');
  assert.equal(formatSmsTaskLine({ name: '목공 마감', startDate: '2026-12-15', endDate: '2026-12-15' }, TODAY), '12월 15일(화) 목공 마감');
});

test('a task that skips weekends says so when its days span a weekend (spec 2026-12-06)', () => {
  assert.equal(formatSmsTaskLine({ name: '목공', startDate: '2026-12-10', endDate: '2026-12-14', skipWeekends: true }, TODAY), '12월 10일(목) ~ 12월 14일(월) 목공 (주말 제외)');
  assert.equal(formatSmsTaskLine({ name: '목공', startDate: '2026-12-14', endDate: '2026-12-16', skipWeekends: true }, TODAY), '12월 14일(월) ~ 12월 16일(수) 목공');
  assert.equal(formatSmsTaskLine({ name: '목공', startDate: '2026-12-10', endDate: '2026-12-14' }, TODAY), '12월 10일(목) ~ 12월 14일(월) 목공');
  const { groups } = groupScheduleByVendor([task({ startDate: '2026-12-10', endDate: '2026-12-14', skipWeekends: true })], vendors);
  assert.equal(groups[0].tasks[0].skipWeekends, true);
  const parsed = parseScheduleSmsRequest(request({ recipients: [{ vendorId: 'v1', memo: '', tasks: [{ name: '목공', startDate: '2026-12-10', endDate: '2026-12-14', skipWeekends: true }] }] }));
  assert.equal(parsed.ok && parsed.value.recipients[0].tasks[0].skipWeekends, true);
});

test('buildScheduleSmsText writes the approved lines in order', () => {
  const text = buildScheduleSmsText(
    shared({ commonMemo: '주차는 지하 2층만 가능합니다.' }),
    [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }],
    '자재는 오전에 들어옵니다.',
    TODAY,
  );
  assert.equal(
    text,
    [
      '[위브디자인] 공정 일정 안내',
      '현장: 서울 성동구 아차산로 12, 101동 1203호',
      '일정: 12월 8일(화) ~ 12월 10일(목) 목공',
      '현장 비밀번호: 1234*',
      '공동현관 비밀번호: #5678',
      '안내: 주차는 지하 2층만 가능합니다.',
      '추가: 자재는 오전에 들어옵니다.',
    ].join('\n'),
  );
});

test('a blank site password says 비밀번호 없음, and the switch off leaves the 공동현관 line out', () => {
  const text = buildScheduleSmsText(
    shared({ sitePassword: '  ', entranceEnabled: false }),
    [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }],
    '',
    TODAY,
  );
  assert.equal(
    text,
    ['[위브디자인] 공정 일정 안내', '현장: 서울 성동구 아차산로 12, 101동 1203호', '일정: 12월 8일(화) ~ 12월 10일(목) 목공', '현장 비밀번호: 비밀번호 없음'].join('\n'),
  );
});

test('the switch on with a blank 공동현관 password also says 비밀번호 없음', () => {
  const text = buildScheduleSmsText(shared({ entrancePassword: '' }), [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-08' }], '', TODAY);
  assert.match(text, /\n공동현관 비밀번호: 비밀번호 없음$/);
});

test('several tasks go one per line under 일정', () => {
  const text = buildScheduleSmsText(
    shared({ entranceEnabled: false }),
    [
      { name: '목공 마감', startDate: '2026-12-15', endDate: '2026-12-15' },
      { name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' },
    ],
    '',
    TODAY,
  );
  assert.match(text, /\n일정:\n- 12월 8일\(화\) ~ 12월 10일\(목\) 목공\n- 12월 15일\(화\) 목공 마감\n현장 비밀번호/);
});

test('a site without an address says 주소 없음', () => {
  assert.match(buildScheduleSmsText(shared({ address: '' }), [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-08' }], '', TODAY), /\n현장: 주소 없음\n/);
});

test('emoji typed into a memo are left out of the message', () => {
  assert.equal(stripSmsUnsupported('주차 가능 🚗👍🏻 ☀️ 감사합니다'), '주차 가능   감사합니다');
  const text = buildScheduleSmsText(shared({ commonMemo: '🚗 주차 가능' }), [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-08' }], '', TODAY);
  assert.match(text, /\n안내: 주차 가능$/);
});

test('every emoji is left out, including the ones in the basic plane and keycaps', () => {
  assert.equal(stripSmsUnsupported('⭐⏰✅⌚☀️❤️©®〰'), '');
  assert.equal(stripSmsUnsupported('1️⃣층 #️⃣'), '1층 #');
});

test('symbols the phone network can show stay in the message', () => {
  const kept = '★☆☎♥♠※○●→·™↔▶◀①㈜℃㎡… 똠 쀍';
  assert.equal(stripSmsUnsupported(kept), kept);
});

test('smsByteLength counts Korean as two bytes, and over 90 bytes is an LMS', () => {
  assert.equal(smsByteLength('ab'), 2);
  assert.equal(smsByteLength('가나'), 4);
  assert.equal(smsByteLength('a\n가'), 4);
  assert.equal(smsMessageType('가'.repeat(45)), 'SMS');
  assert.equal(smsMessageType(`${'가'.repeat(45)}a`), 'LMS');
});

const sent = (tasks, at = '2026-12-05T05:00:00.000Z') => ({ at, by: '대표', tasks });

test('vendorShareStatus compares the dates on screen with the last send', () => {
  const tasks = [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }];
  assert.equal(vendorShareStatus(tasks, undefined), 'none');
  assert.equal(vendorShareStatus(tasks, { lastSent: sent(tasks) }), 'sent');
  assert.equal(vendorShareStatus(tasks, { lastSent: sent([{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-11' }]) }), 'changed');
  assert.equal(
    vendorShareStatus([...tasks, { name: '목공 마감', startDate: '2026-12-15', endDate: '2026-12-15' }].reverse(), {
      lastSent: sent([...tasks, { name: '목공 마감', startDate: '2026-12-15', endDate: '2026-12-15' }]),
    }),
    'sent',
  );
});

test('a failure after the last send shows as failed; an older failure does not', () => {
  const tasks = [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }];
  const lastError = { at: '2026-12-05T06:00:00.000Z', by: '대표', error: '인증오류입니다.' };
  assert.equal(vendorShareStatus(tasks, { lastError }), 'failed');
  assert.equal(vendorShareStatus(tasks, { lastSent: sent(tasks), lastError }), 'failed');
  assert.equal(vendorShareStatus(tasks, { lastSent: sent(tasks, '2026-12-05T07:00:00.000Z'), lastError }), 'sent');
});

test('a test-mode send is its own status and does not count as told', () => {
  const tasks = [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }];
  const lastTest = { ...sent(tasks), testMode: true };
  assert.equal(vendorShareStatus(tasks, { lastTest }), 'test');
  assert.equal(isScheduleSmsPreselected('test'), true);
  // A real send stays the answer even after a later test.
  assert.equal(vendorShareStatus(tasks, { lastSent: sent(tasks), lastTest: { ...lastTest, at: '2026-12-05T08:00:00.000Z' } }), 'sent');
});

test('an unclear result (no answer from Aligo) is 확인 필요 and is not preselected', () => {
  const tasks = [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }];
  const lastError = { at: '2026-12-05T06:00:00.000Z', by: '대표', error: '응답 없음', uncertain: true };
  assert.equal(vendorShareStatus(tasks, { lastError }), 'unknown');
  assert.equal(vendorShareStatus(tasks, { lastSent: sent(tasks), lastError }), 'unknown');
  assert.equal(isScheduleSmsPreselected('unknown'), false);
  assert.equal(isScheduleSmsPreselected('sent'), false);
  for (const status of ['none', 'changed', 'failed']) assert.equal(isScheduleSmsPreselected(status), true);
});

test('the confirm button ignores a click that follows the opening click too closely', () => {
  assert.equal(scheduleSmsConfirmReady(1000, 1000 + SCHEDULE_SMS_CONFIRM_GUARD_MS - 1), false);
  assert.equal(scheduleSmsConfirmReady(1000, 1000 + SCHEDULE_SMS_CONFIRM_GUARD_MS), true);
  assert.equal(scheduleSmsConfirmReady(0, 5000), false);
});

const request = (extra = {}) => ({
  siteId: ' s1 ',
  sitePassword: ' 1234* ',
  entranceEnabled: true,
  entrancePassword: '#5678',
  commonMemo: ' 주차 ',
  recipients: [{ vendorId: 'v1', memo: ' 오전 ', tasks: [{ name: ' 목공 ', startDate: '2026-12-08', endDate: '2026-12-10' }] }],
  ...extra,
});

test('parseScheduleSmsRequest trims the fields', () => {
  assert.deepEqual(parseScheduleSmsRequest(request()), {
    ok: true,
    value: {
      siteId: 's1',
      sitePassword: '1234*',
      entranceEnabled: true,
      entrancePassword: '#5678',
      commonMemo: '주차',
      recipients: [{ vendorId: 'v1', memo: '오전', tasks: [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }] }],
    },
  });
});

test('parseScheduleSmsRequest refuses what cannot be sent', () => {
  const refused = (body) => assert.equal(parseScheduleSmsRequest(body).ok, false, JSON.stringify(body));
  refused(null);
  refused(request({ siteId: '' }));
  refused(request({ recipients: [] }));
  refused(request({ recipients: [{ vendorId: '', memo: '', tasks: [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-08' }] }] }));
  refused(request({ recipients: [{ vendorId: 'v1', memo: '', tasks: [] }] }));
  refused(request({ recipients: [{ vendorId: 'v1', memo: '', tasks: [{ name: '목공', startDate: '12/8', endDate: '' }] }] }));
  refused(request({ recipients: [{ vendorId: 'v1', memo: '', tasks: [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-07' }] }] }));
  refused(request({ recipients: [{ vendorId: 'v1', memo: '', tasks: [{ name: '', startDate: '2026-12-08', endDate: '2026-12-08' }] }] }));
  const one = request().recipients[0];
  refused(request({ recipients: [one, one] }));
  refused(request({ recipients: Array.from({ length: SCHEDULE_SMS_LIMITS.recipients + 1 }, (_, index) => ({ ...one, vendorId: `v${index}` })) }));
  refused(request({ sitePassword: 'x'.repeat(SCHEDULE_SMS_LIMITS.password + 1) }));
  refused(request({ commonMemo: '가'.repeat(SCHEDULE_SMS_LIMITS.commonMemo + 1) }));
  refused(request({ recipients: [{ ...one, memo: '가'.repeat(SCHEDULE_SMS_LIMITS.vendorMemo + 1) }] }));
});

test('scheduleSmsLogFromRecord reads the settings and one field per vendor', () => {
  assert.equal(scheduleSmsVendorField('v1'), 'vendor:v1');
  const lastSent = { at: '2026-12-05T05:00:00.000Z', by: '대표', tasks: [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-10' }], msgType: 'LMS' };
  assert.deepEqual(
    scheduleSmsLogFromRecord({
      _id: 's1',
      updatedAt: '2026-12-05T05:00:00.000Z',
      settings: { sitePassword: '1234*', entrancePassword: '#5678', entranceEnabled: true, updatedAt: 'x', updatedBy: '대표' },
      'vendor:v1': { lastSent },
      'vendor:v2': 'broken',
    }),
    {
      settings: { sitePassword: '1234*', entrancePassword: '#5678', entranceEnabled: true },
      vendors: { v1: { lastSent } },
    },
  );
  assert.deepEqual(scheduleSmsLogFromRecord(null), { settings: null, vendors: {} });
});

test('koreaToday is the date in Korea, nine hours ahead of UTC', () => {
  assert.equal(koreaToday(Date.parse('2026-12-05T14:59:00Z')), '2026-12-05');
  assert.equal(koreaToday(Date.parse('2026-12-05T15:00:00Z')), '2026-12-06');
});

test('estimateScheduleSmsCost counts SMS and LMS at their own price', () => {
  assert.deepEqual(estimateScheduleSmsCost(['SMS', 'LMS', 'LMS']), { sms: 1, lms: 2, won: 60.2 });
  assert.deepEqual(estimateScheduleSmsCost([]), { sms: 0, lms: 0, won: 0 });
});

test('a missing end date in a request is the start date', () => {
  const parsed = parseScheduleSmsRequest(request({ recipients: [{ vendorId: 'v1', memo: '', tasks: [{ name: '목공', startDate: '2026-12-08' }] }] }));
  assert.deepEqual(parsed.ok && parsed.value.recipients[0].tasks, [{ name: '목공', startDate: '2026-12-08', endDate: '2026-12-08' }]);
});
