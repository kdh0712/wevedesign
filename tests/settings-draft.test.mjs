import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SETTINGS_DISCARD_CONFIRM,
  applyServerPatch,
  discardSettings,
  editSettings,
  isSettingsDirty,
  receiveServerSettings,
  sameDraftValue,
  settingsSaved,
  startSettingsDraft,
} from '../app/lib/settings-draft.ts';

// 홈페이지 설정 (brief F7): the form is compared with the last loaded or saved copy; while it differs, a reload keeps the
// owner's edits and holds the fresh server copy aside.

const loaded = { heroTitle: '공간을 짓습니다', popupEnabled: 'false', historyItems: [{ _key: 'h1', year: '2020', text: '시작' }] };

test('sameDraftValue compares text, lists and nested objects by value', () => {
  assert.equal(sameDraftValue('a', 'a'), true);
  assert.equal(sameDraftValue('a', 'b'), false);
  assert.equal(sameDraftValue(loaded, structuredClone(loaded)), true);
  assert.equal(sameDraftValue(loaded, { ...loaded, historyItems: [{ _key: 'h1', year: '2021', text: '시작' }] }), false);
  assert.equal(sameDraftValue([1, 2], [2, 1]), false);
  assert.equal(sameDraftValue([1, 2], [1, 2, 3]), false);
  assert.equal(sameDraftValue({ a: [] }, { a: {} }), false);
  assert.equal(sameDraftValue(null, {}), false);
});

test('sameDraftValue treats a key set to undefined like a missing key', () => {
  assert.equal(sameDraftValue({ a: '1', b: undefined }, { a: '1' }), true);
  assert.equal(sameDraftValue({ a: '1' }, { a: '1', b: '' }), false);
});

test('a freshly loaded form is not dirty', () => {
  assert.equal(isSettingsDirty(startSettingsDraft(loaded)), false);
});

test('an edit makes it dirty; typing the old value back makes it clean again', () => {
  const edited = editSettings(startSettingsDraft(loaded), { ...loaded, heroTitle: '새 문구' });
  assert.equal(isSettingsDirty(edited), true);
  assert.equal(isSettingsDirty(editSettings(edited, { ...loaded })), false);
});

test('a reload while clean shows the server copy', () => {
  const server = { ...loaded, heroTitle: '다른 직원이 바꾼 문구' };
  const next = receiveServerSettings(startSettingsDraft(loaded), server);
  assert.deepEqual(next, { draft: server, baseline: server, pending: null });
});

test('a reload while dirty keeps the edits and holds the server copy aside', () => {
  const draft = { ...loaded, heroTitle: '새 문구' };
  const server = { ...loaded, popupEnabled: 'true' };
  const next = receiveServerSettings(editSettings(startSettingsDraft(loaded), draft), server);
  assert.deepEqual(next.draft, draft);
  assert.deepEqual(next.baseline, loaded);
  assert.deepEqual(next.pending, server);
  assert.equal(isSettingsDirty(next), true);
});

test('a new login replaces even a dirty form', () => {
  const server = { ...loaded, heroTitle: '서버 문구' };
  const next = receiveServerSettings(editSettings(startSettingsDraft(loaded), { ...loaded, heroTitle: '새 문구' }), server, { replace: true });
  assert.deepEqual(next, { draft: server, baseline: server, pending: null });
});

test('a successful save makes what was sent the saved copy and clears the marker', () => {
  const sent = { ...loaded, heroTitle: '새 문구' };
  const dirty = receiveServerSettings(editSettings(startSettingsDraft(loaded), sent), { ...loaded, popupEnabled: 'true' });
  const saved = settingsSaved(dirty, sent);
  assert.equal(isSettingsDirty(saved), false);
  assert.deepEqual(saved.baseline, sent);
  // The save sent every field, so the copy held aside is older than what the server now has.
  assert.equal(saved.pending, null);
});

test('an edit typed while the save was running stays dirty after it', () => {
  const sent = { ...loaded, heroTitle: '새 문구' };
  const typedDuringSave = editSettings(editSettings(startSettingsDraft(loaded), sent), { ...sent, heroTitle: '새 문구 2' });
  const saved = settingsSaved(typedDuringSave, sent);
  assert.equal(isSettingsDirty(saved), true);
  assert.equal(saved.draft.heroTitle, '새 문구 2');
});

test('discarding goes back to the server copy held aside, or else to the last saved copy', () => {
  const server = { ...loaded, popupEnabled: 'true' };
  const dirty = editSettings(startSettingsDraft(loaded), { ...loaded, heroTitle: '새 문구' });
  assert.deepEqual(discardSettings(receiveServerSettings(dirty, server)), { draft: server, baseline: server, pending: null });
  assert.deepEqual(discardSettings(dirty), { draft: loaded, baseline: loaded, pending: null });
});

test('an image the server already saved changes the form and the saved copy alike', () => {
  const dirty = receiveServerSettings(editSettings(startSettingsDraft(loaded), { ...loaded, heroTitle: '새 문구' }), { ...loaded, popupEnabled: 'true' });
  const next = applyServerPatch(dirty, { heroImage: 'https://cdn.example/hero.jpg' });
  assert.equal(next.draft.heroImage, 'https://cdn.example/hero.jpg');
  assert.equal(next.baseline.heroImage, 'https://cdn.example/hero.jpg');
  assert.equal(next.pending.heroImage, 'https://cdn.example/hero.jpg');
  assert.equal(next.draft.heroTitle, '새 문구');
  const clean = applyServerPatch(startSettingsDraft(loaded), { heroImage: 'https://cdn.example/hero.jpg' });
  assert.equal(isSettingsDirty(clean), false);
  assert.equal(clean.pending, null);
});

test('the discard question', () => {
  assert.equal(SETTINGS_DISCARD_CONFIRM, '저장하지 않은 변경 사항을 버릴까요?');
});
