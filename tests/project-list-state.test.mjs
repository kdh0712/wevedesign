import test from 'node:test';
import assert from 'node:assert/strict';
import { detailPhotosView, projectListState } from '../app/lib/home-design-rules.ts';

// 시공 사례 목록: '준비 중인 시공 사례가 없습니다'는 목록을 정말 불러왔고 비어 있을 때만.

test('projects on hand show as cards, loaded or not', () => {
  assert.equal(projectListState({ loaded: true, count: 31 }), 'cards');
  assert.equal(projectListState({ loaded: false, count: 1 }), 'cards', 'a project page has its own project before the list arrives');
});

test('an empty list that is still loading shows the skeleton, not the empty text', () => {
  assert.equal(projectListState({ loaded: false, count: 0 }), 'loading');
});

test('the empty text shows only once the list has loaded and is empty', () => {
  assert.equal(projectListState({ loaded: true, count: 0 }), 'empty');
});

// 사례 상세의 상세 사진: 첫 HTML에는 상세 사진이 빠져 있어서, 브라우저가 불러오는 동안 자리에 안내를 둡니다.

test("a detail opened from the first HTML holds the photos' place while the browser loads them", () => {
  assert.equal(detailPhotosView({ photoCount: 0, photosLeftOut: true, listLoading: true }), 'loading');
});

test('once the photos arrive they show, and a project without any shows nothing', () => {
  assert.equal(detailPhotosView({ photoCount: 24, photosLeftOut: false, listLoading: false }), 'photos');
  assert.equal(detailPhotosView({ photoCount: 0, photosLeftOut: false, listLoading: false }), 'none');
});

test('a failed load shows nothing rather than a note that never ends', () => {
  assert.equal(detailPhotosView({ photoCount: 0, photosLeftOut: true, listLoading: false }), 'none');
});

test("a project page's own project, which has its photos, never shows the note", () => {
  assert.equal(detailPhotosView({ photoCount: 24, listLoading: true }), 'photos');
  assert.equal(detailPhotosView({ photoCount: 0, listLoading: true }), 'none', 'it really has no detail photos');
});
