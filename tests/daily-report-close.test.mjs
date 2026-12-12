import test from 'node:test';
import assert from 'node:assert/strict';
import { REPORT_CLOSE_CONFIRM, reportCloseCheck, reportInputSnapshot, reportInputUnsaved } from '../app/lib/daily-report-close.ts';

// 일일 보고서 창 닫기 (brief F3): closing by the backdrop, 닫기 or Esc asks first while the report has unsaved input.

test('the close question', () => {
  assert.equal(REPORT_CLOSE_CONFIRM, '작성 중인 내용이 있습니다. 닫으면 사라집니다. 닫을까요?');
});

test('reportInputSnapshot reads the typed text and the attached photo ids', () => {
  assert.deepEqual(reportInputSnapshot('목공 진행', [{ id: 'p1' }, { id: 'p2' }]), { workDetail: '목공 진행', photoIds: ['p1', 'p2'] });
});

test('nothing typed and no photos is nothing to lose', () => {
  assert.equal(reportInputUnsaved(reportInputSnapshot('', []), null), false);
  assert.equal(reportInputUnsaved(reportInputSnapshot('   \n', []), null), false);
});

test('typed text or an attached photo is unsaved until the report is made', () => {
  assert.equal(reportInputUnsaved(reportInputSnapshot('목공 진행', []), null), true);
  assert.equal(reportInputUnsaved(reportInputSnapshot('', [{ id: 'p1' }]), null), true);
});

test('the input a report image was made from (or posted) is no longer unsaved', () => {
  const made = reportInputSnapshot('목공 진행', [{ id: 'p1' }]);
  assert.equal(reportInputUnsaved(reportInputSnapshot('목공 진행', [{ id: 'p1' }]), made), false);
});

test('changing the text or the photos after that makes it unsaved again', () => {
  const made = reportInputSnapshot('목공 진행', [{ id: 'p1' }]);
  assert.equal(reportInputUnsaved(reportInputSnapshot('목공 진행\n도장 진행', [{ id: 'p1' }]), made), true);
  assert.equal(reportInputUnsaved(reportInputSnapshot('목공 진행', [{ id: 'p1' }, { id: 'p2' }]), made), true);
  assert.equal(reportInputUnsaved(reportInputSnapshot('목공 진행', []), made), true);
});

test('reportCloseCheck: a running post asks its own question; otherwise unsaved input asks; else close', () => {
  assert.equal(reportCloseCheck({ busy: true, unsaved: true }), 'busy');
  assert.equal(reportCloseCheck({ busy: true, unsaved: false }), 'busy');
  assert.equal(reportCloseCheck({ busy: false, unsaved: true }), 'unsaved');
  assert.equal(reportCloseCheck({ busy: false, unsaved: false }), null);
});
