import test from 'node:test';
import assert from 'node:assert/strict';
import { ESTIMATE_NOTE_SUGGESTIONS, REFERENCE_NOTE, documentNote, estimateLineAmount, isReferenceLine } from '../app/lib/estimate-reference.ts';

// A line whose 비고 says 참고사항 is shown for reference only: its 단가 is printed, but it adds nothing to any amount.

test('the 비고 list offers 참고사항', () => {
  assert.equal(REFERENCE_NOTE, '참고사항');
  assert.ok(ESTIMATE_NOTE_SUGGESTIONS.includes('참고사항'));
});

test('isReferenceLine: a 비고 that starts with 참고사항', () => {
  for (const note of ['참고사항', ' 참고사항 ', '참고사항 - 선택 시 추가', '참고사항(별도)']) assert.equal(isReferenceLine({ note }), true, note);
  for (const note of ['', '별도', '참고', '추가 참고사항', undefined, null, 3]) assert.equal(isReferenceLine({ note }), false, String(note));
});

test('estimateLineAmount: 수량 × 단가, and 0 for a 참고사항 line', () => {
  assert.equal(estimateLineAmount({ quantity: 3, note: '' }, 12_000), 36_000);
  assert.equal(estimateLineAmount({ quantity: 2.5, note: '별도' }, 1_000), 2_500);
  assert.equal(estimateLineAmount({ quantity: 3, note: '참고사항' }, 12_000), 0);
  assert.equal(estimateLineAmount({ quantity: '4', note: '' }, '500'), 2_000);
  assert.equal(estimateLineAmount({ quantity: undefined, note: '' }, 500), 0);
});

test('documentNote: a 참고사항 line shows only the rest of its 비고, since its 금액 cell already says 참고사항', () => {
  assert.equal(documentNote({ note: '참고사항' }), '');
  assert.equal(documentNote({ note: ' 참고사항 ' }), '');
  assert.equal(documentNote({ note: '참고사항 - 선택 시 추가' }), '선택 시 추가');
  assert.equal(documentNote({ note: '참고사항: 고객 선택' }), '고객 선택');
  assert.equal(documentNote({ note: '참고사항 · 별도 발주' }), '별도 발주');
  assert.equal(documentNote({ note: '참고사항(별도)' }), '별도');
  assert.equal(documentNote({ note: '참고사항 (LG 기준)' }), 'LG 기준');
  // Any other line keeps its 비고 as written.
  assert.equal(documentNote({ note: '고객 지급' }), '고객 지급');
  assert.equal(documentNote({ note: '추가 참고사항' }), '추가 참고사항');
  assert.equal(documentNote({ note: undefined }), '');
});
