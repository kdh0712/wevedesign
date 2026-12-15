import test from 'node:test';
import assert from 'node:assert/strict';
import { headlineAmount } from '../app/lib/estimate-headline-amount.ts';

// The 견적 금액 at the head of the 견적 표지 and the 갑지 (일금 … 원정, ₩…) drops everything below 10,000원.
test('headlineAmount cuts everything below 10,000원', () => {
  assert.equal(headlineAmount(37_461_100), 37_460_000);
  assert.equal(headlineAmount(21_040_536), 21_040_000);
  assert.equal(headlineAmount(23_144_589), 23_140_000);
  assert.equal(headlineAmount(25_000_000), 25_000_000);
  assert.equal(headlineAmount(10_000), 10_000);
  assert.equal(headlineAmount(9_999), 0);
});

test('headlineAmount takes a fractional total at the won it shows as', () => {
  assert.equal(headlineAmount(19_999.6), 20_000);
  assert.equal(headlineAmount(19_999.4), 10_000);
});

test('headlineAmount of nothing is 0', () => {
  assert.ok(Object.is(headlineAmount(0), 0));
  assert.ok(Object.is(headlineAmount(Number.NaN), 0));
});
