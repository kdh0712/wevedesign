import test from 'node:test';
import assert from 'node:assert/strict';
import { clampPhotoIndex, swipeDirection, wrapPhotoIndex } from '../app/lib/photo-lightbox-rules.ts';

// 사례 상세의 사진 크게 보기: 처음과 끝이 이어지는 넘기기, 좌우로 밀기.

test('next and previous wrap around the ends', () => {
  assert.equal(wrapPhotoIndex(0, 1, 12), 1);
  assert.equal(wrapPhotoIndex(11, 1, 12), 0, 'next after the last is the first');
  assert.equal(wrapPhotoIndex(0, -1, 12), 11, 'previous before the first is the last');
  assert.equal(wrapPhotoIndex(5, -1, 12), 4);
});

test('a single photo or none stays put', () => {
  assert.equal(wrapPhotoIndex(0, 1, 1), 0);
  assert.equal(wrapPhotoIndex(0, -1, 1), 0);
  assert.equal(wrapPhotoIndex(0, 1, 0), 0);
  assert.equal(wrapPhotoIndex(3, 1, 0), 0);
});

test('an index out of range is brought back in', () => {
  assert.equal(wrapPhotoIndex(15, 0, 12), 3);
  assert.equal(wrapPhotoIndex(-1, 0, 12), 11);
});

test('a swipe to the left shows the next photo, to the right the previous one', () => {
  assert.equal(swipeDirection({ dx: -120, dy: 10 }), 'next');
  assert.equal(swipeDirection({ dx: 120, dy: -10 }), 'previous');
});

test('short or mostly vertical moves are not swipes', () => {
  assert.equal(swipeDirection({ dx: -20, dy: 0 }), null, 'too short: a tap');
  assert.equal(swipeDirection({ dx: -60, dy: 90 }), null, 'mostly vertical');
  assert.equal(swipeDirection({ dx: 60, dy: 60 }), null, 'diagonal is not clearly sideways');
  assert.equal(swipeDirection({ dx: -50, dy: 5 }, 40), 'next', 'past the minimum distance');
});

test('pinching or panning a zoomed photo never changes the photo', () => {
  assert.equal(swipeDirection({ dx: -200, dy: 0, fingers: 2 }), null, 'two fingers: a pinch');
  assert.equal(swipeDirection({ dx: -200, dy: 0, zoomed: true }), null, 'zoomed in: the finger pans the photo');
  assert.equal(swipeDirection({ dx: -200, dy: 0, fingers: 1, zoomed: false }), 'next');
});

test('when the photos change, the viewer stays on a photo that exists', () => {
  assert.equal(clampPhotoIndex(4, 21), 4);
  assert.equal(clampPhotoIndex(20, 10), 9, 'a shorter list keeps the last photo');
  assert.equal(clampPhotoIndex(-3, 10), 0);
  assert.equal(clampPhotoIndex(2.7, 10), 2);
});

test('with no photos there is nothing to show', () => {
  assert.equal(clampPhotoIndex(0, 0), null);
  assert.equal(clampPhotoIndex(3, 0), null);
});
