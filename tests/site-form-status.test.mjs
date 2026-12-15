import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusToSave } from '../app/lib/site-form-status.ts';

test('a new site always saves the status picked', () => {
  assert.equal(statusToSave('new', '', '상담중'), '상담중');
  assert.equal(statusToSave('new', '상담중', '상담중'), '상담중');
});

test('statusToSave keeps the stored status when unchanged', () => {
  // The form opened on 계약, the check moved the site to 시공중 meanwhile, and the person only edited the memo.
  assert.equal(statusToSave('edit', '계약', '계약'), undefined);
});

test('an edit sends the status only when the person changed it', () => {
  assert.equal(statusToSave('edit', '계약', '보류'), '보류');
  assert.equal(statusToSave('edit', '시공중', '계약'), '계약');
});

import { followStoredStatus } from '../app/lib/site-form-status.ts';

test('an open form follows a status the check changed, unless the person already picked one', () => {
  // Untouched: the select moves with the stored status, so picking 계약 again is a real change.
  assert.deepEqual(followStoredStatus('계약', '계약', '시공중'), { opened: '시공중', chosen: '시공중' });
  assert.equal(statusToSave('edit', '시공중', '계약'), '계약');
  // Already picked 보류: that choice stays and is still sent.
  assert.deepEqual(followStoredStatus('계약', '보류', '시공중'), { opened: '시공중', chosen: '보류' });
  // Nothing changed underneath.
  assert.equal(followStoredStatus('시공중', '보류', '시공중'), null);
});
