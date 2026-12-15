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
