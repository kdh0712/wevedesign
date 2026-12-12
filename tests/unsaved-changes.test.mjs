import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEAVE_UNSAVED_CONFIRM,
  UNLOAD_SKIP_MS,
  forgetUnsaved,
  hasUnsaved,
  markUnsaved,
  unloadPromptNeeded,
  unsavedLeaveDecision,
} from '../app/lib/unsaved-changes.ts';

// 저장하지 않은 변경 (brief F8): forms with unsaved input register here; a manager tab change or closing the page asks first.

test('the tab-change question', () => {
  assert.equal(LEAVE_UNSAVED_CONFIRM, '저장하지 않은 변경 사항이 있습니다. 이동하면 사라집니다. 이동할까요?');
});

test('nothing registered: nothing is unsaved', () => {
  assert.equal(hasUnsaved({}, 'tab'), false);
  assert.equal(hasUnsaved({}, 'page'), false);
});

test('a dirty form is registered with its scope; a clean one is not kept', () => {
  const registry = markUnsaved({}, 'site-form', true, 'tab');
  assert.deepEqual(registry, { 'site-form': 'tab' });
  assert.deepEqual(markUnsaved(registry, 'site-form', false, 'tab'), {});
});

test('marking without a change returns the same registry', () => {
  const registry = markUnsaved({}, 'site-form', true, 'tab');
  assert.equal(markUnsaved(registry, 'site-form', true, 'tab'), registry);
  const empty = {};
  assert.equal(markUnsaved(empty, 'site-form', false, 'tab'), empty);
});

test('forgetUnsaved unregisters a form (it closed)', () => {
  const registry = markUnsaved(markUnsaved({}, 'site-form', true, 'tab'), 'daily-report', true, 'page');
  assert.deepEqual(forgetUnsaved(registry, 'site-form'), { 'daily-report': 'page' });
  assert.equal(forgetUnsaved(registry, 'missing'), registry);
});

test('a form inside a tab counts for a tab change and for closing the page', () => {
  const registry = markUnsaved({}, 'site-form', true, 'tab');
  assert.equal(hasUnsaved(registry, 'tab'), true);
  assert.equal(hasUnsaved(registry, 'page'), true);
});

test('a page-level form (kept across tabs) counts only for closing the page', () => {
  const registry = markUnsaved({}, 'homepage-settings', true, 'page');
  assert.equal(hasUnsaved(registry, 'tab'), false);
  assert.equal(hasUnsaved(registry, 'page'), true);
});

test('any dirty form among several counts', () => {
  let registry = markUnsaved({}, 'homepage-settings', true, 'page');
  registry = markUnsaved(registry, 'project-form', true, 'tab');
  registry = markUnsaved(registry, 'project-form', false, 'tab');
  assert.equal(hasUnsaved(registry, 'tab'), false);
  assert.equal(hasUnsaved(registry, 'page'), true);
});

test('unsavedLeaveDecision: the same tab stays without asking; otherwise ask only when something would be lost', () => {
  const dirty = markUnsaved({}, 'site-form', true, 'tab');
  assert.equal(unsavedLeaveDecision(dirty, 'sites', 'sites'), 'stay');
  assert.equal(unsavedLeaveDecision(dirty, 'sites', 'sales'), 'confirm');
  assert.equal(unsavedLeaveDecision({}, 'sites', 'sales'), 'go');
  assert.equal(unsavedLeaveDecision(markUnsaved({}, 'homepage-settings', true, 'page'), 'portfolio', 'sites'), 'go');
});

test('closing the page asks while anything is unsaved', () => {
  assert.equal(unloadPromptNeeded({}, 0, 1000), false);
  assert.equal(unloadPromptNeeded(markUnsaved({}, 'homepage-settings', true, 'page'), 0, 1000), true);
});

test('a move the page has just asked about skips the browser prompt once, for a short time only', () => {
  const registry = markUnsaved({}, 'site-form', true, 'tab');
  assert.equal(UNLOAD_SKIP_MS, 2000);
  // Asked at 1000: skip until 3000.
  assert.equal(unloadPromptNeeded(registry, 1000 + UNLOAD_SKIP_MS, 1500), false);
  // The navigation never happened: later, closing the page asks again (the form is still registered).
  assert.equal(unloadPromptNeeded(registry, 1000 + UNLOAD_SKIP_MS, 5000), true);
});
