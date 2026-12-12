import test from 'node:test';
import assert from 'node:assert/strict';
import { consultationSpaceForCategory, withInterestNote } from '../app/lib/home-design-rules.ts';

// 사례 상세의 '이 사례처럼 상담 신청': 공간 종류와 관심 사례를 상담 신청서에 미리 채웁니다.

const surveyOptions = ['아파트', '빌라', '단독주택', '오피스텔', '상가', '오피스'];

test('the four live categories map to a space only when the match is certain', () => {
  // Live Sanity categories (2026-12-12): slug '1' 아파트, slug '2' 주택, 상가, 사무실.
  assert.equal(consultationSpaceForCategory({ category: '1', categoryTitle: '아파트' }, surveyOptions), '아파트');
  assert.equal(consultationSpaceForCategory({ category: '상가', categoryTitle: '상가' }, surveyOptions), '상가');
  assert.equal(consultationSpaceForCategory({ category: '사무실', categoryTitle: '사무실' }, surveyOptions), '오피스');
  // 주택 could be 단독주택, 빌라 or a 상가주택: leave it unselected rather than guess.
  assert.equal(consultationSpaceForCategory({ category: '2', categoryTitle: '주택' }, surveyOptions), '');
});

test('opaque slugs alone never pick a space', () => {
  assert.equal(consultationSpaceForCategory({ category: '1' }, surveyOptions), '');
  assert.equal(consultationSpaceForCategory({ category: '2' }, surveyOptions), '');
  assert.equal(consultationSpaceForCategory({}, surveyOptions), '');
  assert.equal(consultationSpaceForCategory({ categoryTitle: '  ' }, surveyOptions), '');
});

test('a category named like a survey option picks that option', () => {
  assert.equal(consultationSpaceForCategory({ categoryTitle: '빌라' }, surveyOptions), '빌라');
  assert.equal(consultationSpaceForCategory({ categoryTitle: '단독 주택' }, surveyOptions), '단독주택');
  assert.equal(consultationSpaceForCategory({ categoryTitle: '오피스텔' }, surveyOptions), '오피스텔');
  assert.equal(consultationSpaceForCategory({ categoryTitle: '오피스' }, surveyOptions), '오피스');
  assert.equal(consultationSpaceForCategory({ categoryTitle: '주택' }, [...surveyOptions, '주택']), '주택', 'an option added in the manager');
});

test('the title wins over the slug, and the slug is used when it is a real word', () => {
  assert.equal(consultationSpaceForCategory({ category: '상가', categoryTitle: '주택' }, surveyOptions), '');
  assert.equal(consultationSpaceForCategory({ category: '상가' }, surveyOptions), '상가');
});

test('nothing is picked when the survey no longer offers that space', () => {
  const withoutOffice = ['아파트', '빌라', '단독주택', '상가'];
  assert.equal(consultationSpaceForCategory({ categoryTitle: '사무실' }, withoutOffice), '');
  assert.equal(consultationSpaceForCategory({ categoryTitle: '아파트' }, []), '');
});

test('the interest note goes on the first line of the request field', () => {
  assert.equal(withInterestNote('', '인덕삼성'), '관심 사례: 인덕삼성');
  assert.equal(withInterestNote('수납을 넉넉하게 원해요.', '인덕삼성'), '관심 사례: 인덕삼성\n수납을 넉넉하게 원해요.');
  assert.equal(withInterestNote('  ', '인덕삼성'), '관심 사례: 인덕삼성', 'blank text is replaced');
  assert.equal(withInterestNote('', '  우륵주공 7단지 [ 710동 ]  '), '관심 사례: 우륵주공 7단지 [ 710동 ]');
});

test('opening another project replaces the earlier note and keeps the customer text', () => {
  const first = withInterestNote('수납을 넉넉하게 원해요.', '인덕삼성');
  assert.equal(withInterestNote(first, '솔거아파트'), '관심 사례: 솔거아파트\n수납을 넉넉하게 원해요.');
  assert.equal(withInterestNote('주방 위주로요.\n관심 사례: 인덕삼성', '솔거아파트'), '주방 위주로요.\n관심 사례: 솔거아파트');
});

test('the note never pushes the request past its length limit or cuts the customer text', () => {
  const full = '가'.repeat(300);
  assert.equal(withInterestNote(full, '인덕삼성', 300), full);
  assert.equal(withInterestNote('', '가'.repeat(400), 300).length, 300);
  assert.equal(withInterestNote('메모', '', 300), '메모', 'no title, no note');
});
