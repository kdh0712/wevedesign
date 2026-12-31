import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONSULTATION_FIELD_LIMITS,
  consultationComplete,
  consultationContactComplete,
  consultationContactProblems,
  consultationFieldError,
  consultationNotice,
  CONSULTATION_PRIVACY_TEXT,
  emailSuggestions,
  isOlderConsultationPage,
  isValidEmail,
} from '../app/lib/consultation-guard.ts';

// 상담 신청: 상세 주소(동·호수)는 선택, 우편번호 검색으로 찾은 기본 주소는 필수.

const contact = {
  name: '홍길동',
  phone: '010-1234-5678',
  email: 'hong@example.com',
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
  workScope: '부분 공사',
  workDetail: '',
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
  for (const key of ['name', 'phone', 'propertyType', 'areaRange', 'homeStatus', 'reason', 'workScope', 'budget', 'timeline', 'address', 'email']) {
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
    ['name', 'phone', 'email', 'address', 'privacyAgreed'],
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

test('the email: under the phone number, and a real address', () => {
  assert.equal(consultationContactComplete({ ...contact, email: '' }), false);
  const problem = (email) => consultationContactProblems({ ...contact, email }).map((item) => [item.field, item.message]);
  assert.deepEqual(problem('hong@example.com'), []);
  assert.deepEqual(problem(' '), [['email', '이메일을 입력해 주세요.']]);
  assert.deepEqual(problem('hong@'), [['email', '이메일을 정확히 입력해 주세요. (예: weve@example.com)']]);
  assert.deepEqual(consultationContactProblems({}).map((item) => item.field), ['name', 'phone', 'email', 'address', 'privacyAgreed']);
  for (const good of ['a@b.co', 'hong.gil-dong+1@mail.example.co.kr', ' hong@example.com ', "o'brien@example.com", 'kim&lee@example.com', 'hong@example.xn--3e0b707e']) assert.equal(isValidEmail(good), true, good);
  // ㅗㅐㅜㅎ is 'hong' typed on the Korean keyboard.
  for (const bad of ['', 'hong', 'hong@naver', 'hong@@naver.com', 'hong@naver..com', 'hong @naver.com', 'ㅗㅐㅜㅎ@naver.com', 'a@b.com, c@d.com', '@naver.com', 'hong@.com', 'hong@naver.con', 'hong@naver.comm', 'hong@gmail.cmo']) assert.equal(isValidEmail(bad), false, bad);
  assert.match(consultationFieldError({ ...full, email: 'hong' }), /이메일/);
  assert.match(consultationFieldError({ ...full, email: `${'a'.repeat(100)}@example.com` }), /이메일/);
  assert.equal(consultationFieldError(full), '');
});

test('one-tap endings for the email', () => {
  assert.deepEqual(emailSuggestions(''), []);
  assert.deepEqual(emailSuggestions('@'), []);
  assert.deepEqual(emailSuggestions('hong'), ['hong@naver.com', 'hong@gmail.com', 'hong@daum.net', 'hong@hanmail.net']);
  assert.deepEqual(emailSuggestions('hong@'), emailSuggestions('hong'));
  assert.deepEqual(emailSuggestions('hong@na'), ['hong@naver.com']);
  assert.deepEqual(emailSuggestions('hong@naver.com'), []);
  assert.deepEqual(emailSuggestions('hong@company.kr'), []);
  assert.deepEqual(emailSuggestions('ㅗㅐㅜㅎ'), [], 'not on top of a mistyped name');
});

test('a page opened before the two new questions still gets through', () => {
  const { email, workScope, workDetail, ...older } = full;
  assert.equal(isOlderConsultationPage(older), true);
  assert.equal(consultationComplete(older), false);
  assert.equal(consultationComplete(older, { olderPage: true }), true);
  assert.equal(consultationComplete({ ...older, phone: '' }, { olderPage: true }), false);
  assert.equal(consultationFieldError({ ...older, email: '', workScope: '', workDetail: '' }), '', 'an empty email is the completeness check, not a wrong address');
  // Today's page always sends both keys, so leaving one empty is not an older page.
  assert.equal(isOlderConsultationPage({ ...older, email: '', workScope: '전체 공사' }), false);
  assert.equal(isOlderConsultationPage({ ...older, email: '' }), false);
});

test('the consent notice names the email, also when an older one is saved', () => {
  assert.match(CONSULTATION_PRIVACY_TEXT, /수집 항목: 이름, 휴대폰번호, 이메일, .*원하는 공사/);
  assert.equal(consultationNotice(''), CONSULTATION_PRIVACY_TEXT);
  assert.equal(consultationNotice(undefined), CONSULTATION_PRIVACY_TEXT);
  assert.equal(consultationNotice(CONSULTATION_PRIVACY_TEXT), CONSULTATION_PRIVACY_TEXT);
  const saved = '수집 항목: 이름, 연락처, 시공 주소, 요청사항\n수집 목적: 상담';
  assert.equal(consultationNotice(saved), '수집 항목: 이름, 연락처, 이메일, 시공 주소, 요청사항\n수집 목적: 상담');
  assert.equal(consultationNotice(consultationNotice(saved)), consultationNotice(saved), 'added once');
  assert.equal(consultationNotice('수집 항목 : 성함, 주소'), '수집 항목 : 이메일, 성함, 주소');
  assert.equal(consultationNotice('- 수집 항목: 이름, 연락처\n문의 이메일: a@example.com'), '- 수집 항목: 이름, 연락처, 이메일\n문의 이메일: a@example.com');
  assert.equal(consultationNotice('1. 수집하는 개인정보 항목: 이름'), '1. 수집하는 개인정보 항목: 이메일, 이름');
  const listed = '수집 항목:\n- 이름\n- 연락처';
  assert.equal(consultationNotice(listed), `${listed}\n\n수집 항목 추가: 이메일`);
  assert.equal(consultationNotice(`${listed}\n- 이메일`), `${listed}\n- 이메일`);
  assert.equal(consultationNotice('직접 쓴 동의문입니다.'), '직접 쓴 동의문입니다.\n\n수집 항목 추가: 이메일');
});
