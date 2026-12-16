import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSiteArea, siteAreaLabel } from '../app/lib/site-area.ts';

// 현장 평수: written in the 현장 등록·수정 칸 and the 현장 정보 수정 창, printed on the 갑지 as '평형: 32평'.

test('normalizeSiteArea keeps the number staff typed, with or without 평', () => {
  assert.deepEqual(normalizeSiteArea('32'), { value: '32' });
  assert.deepEqual(normalizeSiteArea(' 32평 '), { value: '32' });
  assert.deepEqual(normalizeSiteArea('32 평'), { value: '32' });
  assert.deepEqual(normalizeSiteArea('32.5'), { value: '32.5' });
  assert.deepEqual(normalizeSiteArea('32.50'), { value: '32.5' });
  assert.deepEqual(normalizeSiteArea('1,200'), { value: '1200' });
});

test('normalizeSiteArea leaves a blank 평수 blank', () => {
  assert.deepEqual(normalizeSiteArea(''), { value: '' });
  assert.deepEqual(normalizeSiteArea('   '), { value: '' });
});

test('normalizeSiteArea refuses what is not a 평수', () => {
  for (const input of ['삼십이', '30평대', '32-34', '0', '-5', '32.', '.5평x']) {
    assert.ok('error' in normalizeSiteArea(input), input);
  }
  assert.equal(normalizeSiteArea('삼십이').error, '평수는 숫자로 넣어 주세요. 예: 32');
});

test('siteAreaLabel prints the 갑지 line, and nothing for a site without a 평수', () => {
  assert.equal(siteAreaLabel('32'), '평형: 32평');
  assert.equal(siteAreaLabel(' 32.5 '), '평형: 32.5평');
  assert.equal(siteAreaLabel(''), '');
  assert.equal(siteAreaLabel(undefined), '');
  assert.equal(siteAreaLabel(null), '');
});
