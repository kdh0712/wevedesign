import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyServiceItem, normalizeServiceItems } from '../app/lib/estimate-service-items.ts';

// 서류 출력 → 세부내역서's 참고 사항, saved as 서비스 항목 (spec docs/superpowers/specs/2026-12-16-detail-service-items-design.md).

test('a new 참고 사항 starts blank, 식 · 1, and reads 서비스', () => {
  assert.deepEqual(emptyServiceItem('s1'), { id: 's1', name: '', spec: '', unit: '식', quantity: 1, note: '서비스' });
});

test('normalizeServiceItems keeps items with a 품명, trimmed, and drops the rest', () => {
  assert.deepEqual(
    normalizeServiceItems([
      { id: 'a', name: ' 현관 중문 손잡이 ', spec: ' 블랙 ', unit: ' 개 ', quantity: 1, note: ' 무상 ' },
      { id: 'b', name: '   ', spec: '빈 품명', unit: '개', quantity: 2, note: '서비스' },
      { id: 'c', name: '입주 청소', spec: '', unit: '', quantity: 0, note: '' },
      'junk',
      null,
    ]),
    [
      { id: 'a', name: '현관 중문 손잡이', spec: '블랙', unit: '개', quantity: 1, note: '무상' },
      { id: 'c', name: '입주 청소', spec: '', unit: '', quantity: 0, note: '' },
    ],
  );
});

test('normalizeServiceItems reads a saved JSON string, and nothing usable as none', () => {
  assert.deepEqual(normalizeServiceItems('[{"id":"a","name":"수건걸이","spec":"","unit":"개","quantity":2}]'), [
    { id: 'a', name: '수건걸이', spec: '', unit: '개', quantity: 2, note: '서비스' },
  ]);
  assert.deepEqual(normalizeServiceItems(undefined), []);
  assert.deepEqual(normalizeServiceItems('not json'), []);
  assert.deepEqual(normalizeServiceItems({ name: 'x' }), []);
});

test('normalizeServiceItems fills a missing id and quantity, and caps the list and the text', () => {
  const [item] = normalizeServiceItems([{ name: '조명', quantity: 'abc' }]);
  assert.equal(item.id, 'service-1');
  assert.equal(item.quantity, 1);
  assert.equal(normalizeServiceItems([{ name: '조명', quantity: -2 }])[0].quantity, 1);
  assert.equal(normalizeServiceItems([{ name: 'x'.repeat(300) }])[0].name.length, 100);
  assert.equal(normalizeServiceItems(Array.from({ length: 80 }, (_, i) => ({ name: `항목 ${i}` }))).length, 50);
});

test('normalizeServiceItems reads 서비스 where an item saved before the 표시 문구 has none, and keeps a cleared one blank', () => {
  assert.equal(normalizeServiceItems([{ id: 'a', name: '조명', quantity: 1 }])[0].note, '서비스');
  assert.equal(normalizeServiceItems([{ id: 'a', name: '조명', quantity: 1, note: null }])[0].note, '서비스');
  assert.equal(normalizeServiceItems([{ id: 'a', name: '조명', quantity: 1, note: '   ' }])[0].note, '');
  assert.equal(normalizeServiceItems([{ id: 'a', name: '조명', note: '별'.repeat(300) }])[0].note.length, 100);
});
