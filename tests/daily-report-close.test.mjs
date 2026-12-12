import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROGRESS_BUSY_CLOSE_CONFIRM,
  REPORT_CLOSE_CONFIRM,
  reportCloseQuestion,
  reportInputSnapshot,
  reportInputUnsaved,
} from '../app/lib/daily-report-close.ts';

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

test('the running-post question is unchanged', () => {
  assert.equal(
    PROGRESS_BUSY_CLOSE_CONFIRM,
    '고객 진행 현황에 보내는 중입니다.\n지금 닫아도 요청은 멈추지 않고 결과만 볼 수 없습니다. 다시 열면 기록 목록에서 결과를 먼저 확인해 주세요.\n창을 닫을까요?',
  );
});

test('reportCloseQuestion: nothing running and nothing typed closes without asking', () => {
  assert.equal(reportCloseQuestion({ busy: false, unsaved: false }), null);
});

test('reportCloseQuestion: unsaved input alone asks the input question', () => {
  assert.equal(reportCloseQuestion({ busy: false, unsaved: true }), REPORT_CLOSE_CONFIRM);
});

test('reportCloseQuestion: a running post alone asks the running-post question', () => {
  assert.equal(reportCloseQuestion({ busy: true, unsaved: false }), PROGRESS_BUSY_CLOSE_CONFIRM);
});

test('reportCloseQuestion: a running post with unsaved input asks once and says the input goes too', () => {
  assert.equal(
    reportCloseQuestion({ busy: true, unsaved: true }),
    '고객 진행 현황에 보내는 중입니다.\n지금 닫아도 요청은 멈추지 않고 결과만 볼 수 없습니다. 다시 열면 기록 목록에서 결과를 먼저 확인해 주세요.\n작성 중인 내용도 사라집니다.\n창을 닫을까요?',
  );
});
