import test from 'node:test';
import assert from 'node:assert/strict';
import { vatAmount, vatModeLabel, vatTotal } from '../app/lib/estimate-vat.ts';

// 세액 on the 부가세 포함 documents: 10% of the amount, cut below one won (원 미만 절사).
test('vatAmount is 10% of the amount, cut below one won', () => {
  assert.equal(vatAmount(1850000), 185000);
  assert.equal(vatAmount(667800), 66780);
  assert.equal(vatAmount(12345), 1234);
  assert.equal(vatAmount(9), 0);
});

test('vatAmount of a discount line is negative and the same size, never a won more', () => {
  assert.equal(vatAmount(-12345), -1234);
  assert.equal(vatAmount(-500000), -50000);
  // -1.5 × 333 = -499.5 rounds away from zero like 499.5 does, so it is -50 as 499.5 is 50.
  assert.equal(vatAmount(-1.5 * 333), -50);
});

test('vatAmount takes a fractional amount at the won it shows as', () => {
  // 수량 1.5 × 단가 333 = 499.5, shown as 500 → 50.
  assert.equal(vatAmount(1.5 * 333), 50);
  assert.equal(vatAmount(3 * 0.1 * 1000), 30);
});

test('vatAmount of nothing is 0, never -0 or NaN', () => {
  assert.ok(Object.is(vatAmount(0), 0));
  assert.ok(Object.is(vatAmount(-3), 0));
  assert.ok(Object.is(vatAmount(Number.NaN), 0));
});

test('vatTotal adds the total own 10% when 부가세 포함, and leaves it as is when 별도', () => {
  assert.equal(vatTotal(22927800, 'included'), 25220580);
  assert.equal(vatTotal(22927800, 'excluded'), 22927800);
  assert.equal(vatTotal(12345, 'included'), 13579);
});

test('vatModeLabel names the version', () => {
  assert.equal(vatModeLabel('excluded'), '(부가세 별도)');
  assert.equal(vatModeLabel('included'), '(부가세 포함)');
});
