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
// What the form shows, the saved copy and the copy held aside.
const view = (state) => ({ draft: state.draft, baseline: state.baseline, pending: state.pending });
const edited = (state, patch) => editSettings(state, { ...state.draft, ...patch });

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
  const dirty = edited(startSettingsDraft(loaded), { heroTitle: '새 문구' });
  assert.equal(isSettingsDirty(dirty), true);
  assert.equal(isSettingsDirty(editSettings(dirty, { ...loaded })), false);
});

test('a reload while clean shows the server copy', () => {
  const server = { ...loaded, heroTitle: '다른 직원이 바꾼 문구' };
  assert.deepEqual(view(receiveServerSettings(startSettingsDraft(loaded), server)), { draft: server, baseline: server, pending: null });
});

test('a reload while dirty keeps the edits and holds the server copy aside', () => {
  const server = { ...loaded, popupEnabled: 'true' };
  const next = receiveServerSettings(edited(startSettingsDraft(loaded), { heroTitle: '새 문구' }), server);
  assert.deepEqual(view(next), { draft: { ...loaded, heroTitle: '새 문구' }, baseline: loaded, pending: server });
  assert.equal(isSettingsDirty(next), true);
});

test('the first login fills the form for that account', () => {
  const server = { ...loaded, heroTitle: '서버 문구' };
  const next = receiveServerSettings(startSettingsDraft(loaded), server, { account: 'user-1' });
  assert.deepEqual(view(next), { draft: server, baseline: server, pending: null });
  assert.equal(next.account, 'user-1');
});

test('logging in again as the same account (after the session expired) keeps the unsaved edits', () => {
  const mine = receiveServerSettings(startSettingsDraft(loaded), loaded, { account: 'user-1' });
  const server = { ...loaded, popupEnabled: 'true' };
  const next = receiveServerSettings(edited(mine, { heroTitle: '새 문구' }), server, { account: 'user-1' });
  assert.deepEqual(view(next), { draft: { ...loaded, heroTitle: '새 문구' }, baseline: loaded, pending: server });
});

test('a login as another account replaces even a dirty form', () => {
  const mine = receiveServerSettings(startSettingsDraft(loaded), loaded, { account: 'user-1' });
  const server = { ...loaded, heroTitle: '서버 문구' };
  const next = receiveServerSettings(edited(mine, { heroTitle: '새 문구' }), server, { account: 'user-2' });
  assert.deepEqual(view(next), { draft: server, baseline: server, pending: null });
  assert.equal(next.account, 'user-2');
});

test('a login as the same account with a clean form shows the server copy as before', () => {
  const mine = receiveServerSettings(startSettingsDraft(loaded), loaded, { account: 'user-1' });
  const server = { ...loaded, heroTitle: '서버 문구' };
  assert.deepEqual(view(receiveServerSettings(mine, server, { account: 'user-1' })), { draft: server, baseline: server, pending: null });
});

test('a successful save makes what was sent the saved copy and clears the marker', () => {
  const sent = { ...loaded, heroTitle: '새 문구' };
  const dirty = receiveServerSettings(editSettings(startSettingsDraft(loaded), sent), { ...loaded, popupEnabled: 'true' });
  const saved = settingsSaved(dirty, sent, 1);
  assert.equal(isSettingsDirty(saved), false);
  assert.deepEqual(saved.baseline, sent);
  // The save sent every field, so the copy held aside is older than what the server now has.
  assert.equal(saved.pending, null);
});

test('a copy whose read started before the last save finished is ignored', () => {
  const sent = { ...loaded, heroTitle: '새 문구' };
  const saved = settingsSaved(editSettings(startSettingsDraft(loaded), sent), sent, 5);
  // Read 4 started before the save finished (5) and may hold the old text.
  assert.equal(receiveServerSettings(saved, loaded, { readSeq: 4 }), saved);
  const newer = { ...sent, popupEnabled: 'true' };
  assert.deepEqual(view(receiveServerSettings(saved, newer, { readSeq: 6 })), { draft: newer, baseline: newer, pending: null });
});

test('a later save keeps the newest save point', () => {
  const sent = { ...loaded, heroTitle: '새 문구' };
  const saved = settingsSaved(editSettings(startSettingsDraft(loaded), sent), sent, 5);
  const patched = applyServerPatch(saved, { heroImage: 'https://cdn.example/hero.jpg' }, 7);
  assert.equal(receiveServerSettings(patched, loaded, { readSeq: 6 }), patched);
});

test('an edit typed while the save was running stays dirty after it', () => {
  const sent = { ...loaded, heroTitle: '새 문구' };
  const typedDuringSave = editSettings(editSettings(startSettingsDraft(loaded), sent), { ...sent, heroTitle: '새 문구 2' });
  const saved = settingsSaved(typedDuringSave, sent, 1);
  assert.equal(isSettingsDirty(saved), true);
  assert.equal(saved.draft.heroTitle, '새 문구 2');
});

test('edits typed back to the saved copy show the newer server copy held aside', () => {
  const server = { ...loaded, popupEnabled: 'true' };
  const held = receiveServerSettings(edited(startSettingsDraft(loaded), { heroTitle: '새 문구' }), server);
  const next = editSettings(held, { ...loaded });
  assert.deepEqual(view(next), { draft: server, baseline: server, pending: null });
  assert.equal(isSettingsDirty(next), false);
});

test('discarding goes back to the server copy held aside, or else to the last saved copy', () => {
  const server = { ...loaded, popupEnabled: 'true' };
  const dirty = edited(startSettingsDraft(loaded), { heroTitle: '새 문구' });
  assert.deepEqual(view(discardSettings(receiveServerSettings(dirty, server))), { draft: server, baseline: server, pending: null });
  assert.deepEqual(view(discardSettings(dirty)), { draft: loaded, baseline: loaded, pending: null });
});

test('an image the server already saved changes the form and the saved copy alike', () => {
  const dirty = receiveServerSettings(edited(startSettingsDraft(loaded), { heroTitle: '새 문구' }), { ...loaded, popupEnabled: 'true' });
  const next = applyServerPatch(dirty, { heroImage: 'https://cdn.example/hero.jpg' }, 1);
  assert.equal(next.draft.heroImage, 'https://cdn.example/hero.jpg');
  assert.equal(next.baseline.heroImage, 'https://cdn.example/hero.jpg');
  assert.equal(next.pending.heroImage, 'https://cdn.example/hero.jpg');
  assert.equal(next.draft.heroTitle, '새 문구');
  const clean = applyServerPatch(startSettingsDraft(loaded), { heroImage: 'https://cdn.example/hero.jpg' }, 1);
  assert.equal(isSettingsDirty(clean), false);
  assert.equal(clean.pending, null);
});

test('the discard question', () => {
  assert.equal(SETTINGS_DISCARD_CONFIRM, '저장하지 않은 변경 사항을 버릴까요?');
});
