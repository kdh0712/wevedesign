import test from 'node:test';
import assert from 'node:assert/strict';
import { REMOTE_SUPPORT_URL, remoteSupportGuide } from '../app/lib/remote-support.ts';

const text = (guide) => [...guide.steps, guide.note].join(' ');

test('the button opens Windows 빠른 지원 (Quick Assist)', () => {
  assert.equal(REMOTE_SUPPORT_URL, 'ms-quick-assist:');
});

test('총괄 관리자 makes the code and asks for control', () => {
  const guide = remoteSupportGuide('admin');
  assert.equal(guide.side, '도와주는 쪽');
  assert.match(guide.steps[0], /다른 사용자 지원/);
  assert.match(text(guide), /6자리 코드.*불러/);
  assert.match(text(guide), /제어권 요청/);
  // What the helper changes in our program is saved by the other PC's account.
  assert.match(guide.note, /직원 이름으로 저장/);
});

test('staff type the code, allow, and are warned about strangers and their own windows', () => {
  const guide = remoteSupportGuide('staff');
  assert.equal(guide.side, '도움받는 쪽');
  assert.match(guide.steps[0], /전화로 들은.*6자리 코드/);
  assert.match(text(guide), /\[허용\]/);
  assert.match(guide.note, /화면 전체가 보여요/);
  assert.match(guide.note, /모르는 사람이 부르는 코드는 절대/);
});

test('an unknown account gets the side with the warning, never the helper side', () => {
  for (const role of [undefined, '', 'manager']) assert.deepEqual(remoteSupportGuide(role), remoteSupportGuide('staff'));
});

test('every step marks its bold words in pairs', () => {
  for (const role of ['admin', 'staff']) for (const step of remoteSupportGuide(role).steps) assert.equal((step.match(/\*/g) || []).length % 2, 0);
});
