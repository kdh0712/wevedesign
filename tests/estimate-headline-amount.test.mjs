import test from 'node:test';
import assert from 'node:assert/strict';
import { headlineAmount } from '../app/lib/estimate-headline-amount.ts';

// The 견적 금액 at the head of the 견적 표지 and the 갑지 (일금 … 원정, ₩…) drops everything below 1,000원.
test('headlineAmount cuts everything below 1,000원', () => {
  assert.equal(headlineAmount(21040536), 21040000);
  assert.equal(headlineAmount(23144589), 23144000);
  assert.equal(headlineAmount(25000000), 25000000);
  assert.equal(headlineAmount(1000), 1000);
  assert.equal(headlineAmount(999), 0);
});

test('headlineAmount takes a fractional total at the won it shows as', () => {
  assert.equal(headlineAmount(1999.6), 2000);
  assert.equal(headlineAmount(1999.4), 1000);
});

test('headlineAmount of nothing is 0', () => {
  assert.ok(Object.is(headlineAmount(0), 0));
  assert.ok(Object.is(headlineAmount(Number.NaN), 0));
});
