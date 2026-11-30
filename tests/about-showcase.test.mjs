import test from 'node:test';
import assert from 'node:assert/strict';
import { ABOUT_CARD_TITLES, ABOUT_ROTATE_MS, aboutSlots, nextAboutIndex, readClearAboutImages } from '../app/lib/about-showcase-rules.ts';

// 홈페이지 ABOUT WEVE 카드 자동 전환 (spec docs/superpowers/specs/2026-11-30-about-showcase-design.md).

test('cards move on every 6 seconds', () => {
  assert.equal(ABOUT_ROTATE_MS, 6000);
});

test('the three cards keep their titles and order', () => {
  assert.deepEqual([...ABOUT_CARD_TITLES], ['현장을 직접 보는 관리', '사진으로 확인하는 완성도', '생활 동선을 먼저 고려']);
});

test('nextAboutIndex goes 0 → 1 → 2 → 0 and starts over from anything odd', () => {
  assert.equal(nextAboutIndex(0), 1);
  assert.equal(nextAboutIndex(1), 2);
  assert.equal(nextAboutIndex(2), 0);
  assert.equal(nextAboutIndex(-1), 0);
  assert.equal(nextAboutIndex(Number.NaN), 0);
  assert.equal(nextAboutIndex(7), 0);
  assert.equal(nextAboutIndex(1.5), 0);
});

test('aboutSlots: no photos → the three scenes with their captions', () => {
  assert.deepEqual(aboutSlots({}), [
    { kind: 'scene', scene: 0, caption: '실제 시공 · 수원상가주택 주방' },
    { kind: 'scene', scene: 1, caption: '고객 진행 현황 화면 예시' },
    { kind: 'scene', scene: 2, caption: '평면 예시 · 34평' },
  ]);
});

test('aboutSlots: an uploaded photo replaces its scene, with its own trimmed caption (or none)', () => {
  const slots = aboutSlots({
    aboutImage2: 'https://cdn.sanity.io/images/p/d/a.jpg',
    aboutImage2Caption: '  인덕삼성 거실 ',
    aboutImage3: 'https://cdn.sanity.io/images/p/d/b.jpg',
  });
  assert.deepEqual(slots[1], { kind: 'photo', src: 'https://cdn.sanity.io/images/p/d/a.jpg', caption: '인덕삼성 거실' });
  assert.deepEqual(slots[2], { kind: 'photo', src: 'https://cdn.sanity.io/images/p/d/b.jpg', caption: '' });
  assert.equal(slots[0].kind, 'scene');
});

test('aboutSlots: a caption without a photo, or a blank photo, keeps the scene and its caption', () => {
  const slots = aboutSlots({ aboutImage1: '   ', aboutImage1Caption: '다른 설명', aboutImage3Caption: '사진 없음', aboutImage2: null });
  assert.deepEqual(slots[0], { kind: 'scene', scene: 0, caption: '실제 시공 · 수원상가주택 주방' });
  assert.deepEqual(slots[1], { kind: 'scene', scene: 1, caption: '고객 진행 현황 화면 예시' });
  assert.deepEqual(slots[2], { kind: 'scene', scene: 2, caption: '평면 예시 · 34평' });
});

test('readClearAboutImages keeps only about photo fields, once each', () => {
  assert.deepEqual(readClearAboutImages(['aboutImage1', 'heroImage', 'aboutImage1', 5, 'aboutImage3']), ['aboutImage1', 'aboutImage3']);
  assert.deepEqual(readClearAboutImages(['aboutImage1Caption', 'popupImage']), []);
  assert.deepEqual(readClearAboutImages('aboutImage1'), []);
  assert.deepEqual(readClearAboutImages(undefined), []);
});
