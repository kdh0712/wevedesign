import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyServiceItem, normalizeServiceItems } from '../app/lib/estimate-service-items.ts';

// 서류 출력 → 세부내역서's 서비스 항목 (spec docs/superpowers/specs/2026-12-16-detail-service-items-design.md).

test('a new 서비스 항목 starts blank, 식 · 1', () => {
  assert.deepEqual(emptyServiceItem('s1'), { id: 's1', name: '', spec: '', unit: '식', quantity: 1 });
});

test('normalizeServiceItems keeps items with a 품명, trimmed, and drops the rest', () => {
  assert.deepEqual(
    normalizeServiceItems([
      { id: 'a', name: ' 현관 중문 손잡이 ', spec: ' 블랙 ', unit: ' 개 ', quantity: 1 },
      { id: 'b', name: '   ', spec: '빈 품명', unit: '개', quantity: 2 },
      { id: 'c', name: '입주 청소', spec: '', unit: '', quantity: 0 },
      'junk',
      null,
    ]),
    [
      { id: 'a', name: '현관 중문 손잡이', spec: '블랙', unit: '개', quantity: 1 },
      { id: 'c', name: '입주 청소', spec: '', unit: '', quantity: 0 },
    ],
  );
});

test('normalizeServiceItems reads a saved JSON string, and nothing usable as none', () => {
  assert.deepEqual(normalizeServiceItems('[{"id":"a","name":"수건걸이","spec":"","unit":"개","quantity":2}]'), [
    { id: 'a', name: '수건걸이', spec: '', unit: '개', quantity: 2 },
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
