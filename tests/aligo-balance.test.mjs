import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALIGO_UNIT_POINTS,
  approxPointsLabel,
  estimateAligoPoints,
  isLowAligoBalance,
  parseAligoHeartInfo,
} from '../app/lib/aligo-balance.ts';

// The counts on the 대표's Aligo screen on 2026-12-07 (잔여포인트 49,844.2P).
const screenCounts = { sms: 5933, lms: 1924, mms: 830, alt: 7668 };

test('unit points are the ones read off the Aligo screen', () => {
  assert.deepEqual(ALIGO_UNIT_POINTS, { alt: 6.5, sms: 8.4, lms: 25.9, mms: 60 });
});

test('parses the heartinfo answer under list', () => {
  const parsed = parseAligoHeartInfo({ code: 1, message: '', list: { SMS_CNT: 5933, LMS_CNT: 1924, MMS_CNT: 830, ALT_CNT: 7668 } });
  assert.deepEqual(parsed, { ok: true, counts: screenCounts });
});

test('reads counts sent as strings, and at the top level', () => {
  const parsed = parseAligoHeartInfo({ code: '0', SMS_CNT: '5933', LMS_CNT: '1,924', MMS_CNT: 830, ALT_CNT: '7668' });
  assert.deepEqual(parsed, { ok: true, counts: screenCounts });
});

test('a negative code is an error with Aligo’s message', () => {
  assert.deepEqual(parseAligoHeartInfo({ code: -99, message: '인증오류입니다.' }), { ok: false, error: '인증오류입니다.' });
  assert.deepEqual(parseAligoHeartInfo({ result_code: '-101', message: '' }), { ok: false, error: '알리고 조회 실패 (코드 -101)' });
});

test('a missing count is null; no count at all is an error', () => {
  const parsed = parseAligoHeartInfo({ code: 1, list: { SMS_CNT: 10, ALT_CNT: 'x' } });
  assert.deepEqual(parsed, { ok: true, counts: { sms: 10, lms: null, mms: null, alt: null } });
  assert.equal(parseAligoHeartInfo({ code: 1, list: {} }).ok, false);
  assert.equal(parseAligoHeartInfo(null).ok, false);
  assert.equal(parseAligoHeartInfo('<html>').ok, false);
});

test('the estimate is the largest count × unit point', () => {
  assert.equal(estimateAligoPoints(screenCounts), 49842);
  assert.equal(estimateAligoPoints({ sms: 10, lms: null, mms: null, alt: null }), 84);
  assert.equal(estimateAligoPoints({ sms: 0, lms: 0, mms: 0, alt: 0 }), 0);
  assert.equal(estimateAligoPoints({ sms: null, lms: null, mms: null, alt: null }), null);
});

test('label is rounded down to 10 with 약', () => {
  assert.equal(approxPointsLabel(49842), '약 49,840P');
  assert.equal(approxPointsLabel(84), '약 80P');
  assert.equal(approxPointsLabel(0), '약 0P');
  assert.equal(approxPointsLabel(null), '-');
});

test('low balance below 5,000P', () => {
  assert.equal(isLowAligoBalance(49842), false);
  assert.equal(isLowAligoBalance(4999), true);
  assert.equal(isLowAligoBalance(0), true);
  assert.equal(isLowAligoBalance(null), false);
});
