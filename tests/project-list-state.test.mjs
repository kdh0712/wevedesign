import test from 'node:test';
import assert from 'node:assert/strict';
import { projectListState } from '../app/lib/home-design-rules.ts';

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
