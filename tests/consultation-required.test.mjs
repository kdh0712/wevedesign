import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONSULTATION_FIELD_LIMITS,
  consultationComplete,
  consultationContactComplete,
  consultationFieldError,
} from '../app/lib/consultation-guard.ts';

// 상담 신청: 상세 주소(동·호수)는 선택, 우편번호 검색으로 찾은 기본 주소는 필수.

const contact = {
  name: '홍길동',
  phone: '010-1234-5678',
  address: '경기도 의왕시 오리나무1길 12',
  detailAddress: '',
  privacyAgreed: true,
};

const full = {
  ...contact,
  propertyType: '아파트',
  areaRange: '30평대',
  homeStatus: '현재 공실',
  reason: '기타',
  budget: '아직 미정이에요',
  timeline: '3개월 이내',
  postcode: '16000',
  message: '',
};

test('the last step of the form is complete without a detailed address', () => {
  assert.equal(consultationContactComplete(contact), true);
  assert.equal(consultationContactComplete({ ...contact, detailAddress: '101동 1001호' }), true);
  assert.equal(consultationContactComplete({ ...contact, detailAddress: undefined }), true);
});

test('the last step still needs the name, phone, base address and consent', () => {
  assert.equal(consultationContactComplete({ ...contact, address: '' }), false, 'base address');
  assert.equal(consultationContactComplete({ ...contact, address: '   ' }), false, 'blank base address');
  assert.equal(consultationContactComplete({ ...contact, name: ' ' }), false, 'name');
  assert.equal(consultationContactComplete({ ...contact, phone: '' }), false, 'phone');
  assert.equal(consultationContactComplete({ ...contact, privacyAgreed: false }), false, 'consent');
  assert.equal(consultationContactComplete({ ...contact, privacyAgreed: 'true' }), false, 'consent must be a real true');
});

test('a whole submission is accepted without a detailed address', () => {
  assert.equal(consultationComplete(full), true);
  assert.equal(consultationComplete({ ...full, detailAddress: '101동 1001호' }), true);
});

test('a whole submission needs every survey answer and the base address', () => {
  for (const key of ['name', 'phone', 'propertyType', 'areaRange', 'homeStatus', 'reason', 'budget', 'timeline', 'address']) {
    assert.equal(consultationComplete({ ...full, [key]: '' }), false, key);
  }
  assert.equal(consultationComplete({ ...full, privacyAgreed: false }), false, 'consent');
  assert.equal(consultationComplete({ ...full, message: '', postcode: '' }), true, 'message and postcode stay optional');
});

test('the detailed address keeps its length limit', () => {
  assert.equal(CONSULTATION_FIELD_LIMITS.detailAddress, 120);
  assert.equal(consultationFieldError({ ...full, detailAddress: '가'.repeat(120) }), '');
  assert.match(consultationFieldError({ ...full, detailAddress: '가'.repeat(121) }), /상세 주소은\(는\) 120자/);
});

test('contact problems name each field the customer still has to fill, in screen order', async () => {
  const { consultationContactProblems } = await import('../app/lib/consultation-guard.ts');
  assert.deepEqual(consultationContactProblems(contact), []);
  assert.deepEqual(
    consultationContactProblems({ name: ' ', phone: '', address: '', privacyAgreed: false }).map((problem) => problem.field),
    ['name', 'phone', 'address', 'privacyAgreed'],
  );
  assert.deepEqual(consultationContactProblems({ ...contact, phone: '010-12' }), [
    { field: 'phone', message: '휴대폰번호를 정확히 입력해 주세요. (예: 010-1234-5678)' },
  ]);
  assert.deepEqual(consultationContactProblems({ ...contact, name: '' }), [{ field: 'name', message: '이름을 입력해 주세요.' }]);
  assert.deepEqual(consultationContactProblems({ ...contact, address: '' }), [
    { field: 'address', message: '주소 검색으로 시공 주소를 찾아 주세요.' },
  ]);
  assert.deepEqual(consultationContactProblems({ ...contact, privacyAgreed: false }), [
    { field: 'privacyAgreed', message: '개인정보 수집·이용에 동의해 주세요.' },
  ]);
});
