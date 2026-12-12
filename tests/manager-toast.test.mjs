import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOAST_ERROR_LIMIT,
  TOAST_MS_PER_CHAR,
  TOAST_SUCCESS_MAX_MS,
  TOAST_SUCCESS_MS,
  addToast,
  clearToasts,
  latestToastText,
  removeToast,
  removeToastText,
  setToastText,
  toastHideAfter,
} from '../app/lib/manager-toast.ts';

// 관리자 화면 메시지 (brief F1): one fixed toast region instead of the message box at the bottom of the page.

test('a success hides by itself after 4 seconds plus time to read it; an error stays until closed', () => {
  assert.equal(TOAST_SUCCESS_MS, 4000);
  assert.equal(TOAST_MS_PER_CHAR, 60);
  assert.equal(TOAST_SUCCESS_MAX_MS, 10000);
  assert.equal(toastHideAfter('success', ''), 4000);
  assert.equal(toastHideAfter('success', '저장했습니다.'), 4000 + 7 * 60);
  assert.equal(toastHideAfter('error', '저장에 실패했습니다.'), null);
});

test('a long success stays longer, but not past about 10 seconds', () => {
  const long = '연혁 사진을 올렸습니다. [홈페이지 설정 저장]을 눌러야 홈페이지에 반영됩니다.';
  assert.equal(toastHideAfter('success', long), Math.min(10000, 4000 + Array.from(long).length * 60));
  assert.ok(toastHideAfter('success', long) > 6000);
  assert.equal(toastHideAfter('success', '가'.repeat(500)), 10000);
});

test('addToast shows a message with its tone and id', () => {
  assert.deepEqual(addToast([], 'success', '저장했습니다.', 1), [{ id: 1, tone: 'success', text: '저장했습니다.' }]);
  assert.deepEqual(addToast([], 'error', '저장에 실패했습니다.', 2), [{ id: 2, tone: 'error', text: '저장에 실패했습니다.' }]);
});

test('an empty message adds nothing', () => {
  const shown = [{ id: 1, tone: 'error', text: '저장에 실패했습니다.' }];
  assert.equal(addToast(shown, 'success', '', 2), shown);
  assert.equal(addToast(shown, 'error', '   ', 3), shown);
});

test('a new success replaces the shown one, as the single status line did', () => {
  const first = addToast([], 'success', '업무 데이터를 불러왔습니다.', 1);
  const next = addToast(first, 'success', '저장했습니다.', 2);
  assert.deepEqual(next, [{ id: 2, tone: 'success', text: '저장했습니다.' }]);
});

test('the same success again shows afresh (its timer starts over with the new id)', () => {
  const first = addToast([], 'success', '저장했습니다.', 1);
  assert.deepEqual(addToast(first, 'success', '저장했습니다.', 2), [{ id: 2, tone: 'success', text: '저장했습니다.' }]);
});

test('a success does not remove a shown error, and an error does not remove a success', () => {
  const withError = addToast([], 'error', '알림톡 발송 기록을 남기지 못했습니다.', 1);
  const both = addToast(withError, 'success', '알림톡을 발송했습니다.', 2);
  assert.deepEqual(both.map((toast) => toast.id), [1, 2]);
  const three = addToast(both, 'error', '업무 데이터를 갱신하지 못했습니다.', 3);
  assert.deepEqual(three.map((toast) => toast.id), [1, 2, 3]);
});

test('an error already shown is not shown twice (the 30-second refresh repeats its error)', () => {
  const shown = addToast([], 'error', '업무 데이터를 갱신하지 못했습니다.', 1);
  assert.equal(addToast(shown, 'error', '업무 데이터를 갱신하지 못했습니다.', 2), shown);
});

test('at most three errors show; the oldest goes first', () => {
  assert.equal(TOAST_ERROR_LIMIT, 3);
  let toasts = [];
  ['가', '나', '다', '라'].forEach((text, index) => {
    toasts = addToast(toasts, 'error', text, index + 1);
  });
  assert.deepEqual(toasts.map((toast) => toast.text), ['나', '다', '라']);
});

test('the error limit keeps a shown success', () => {
  let toasts = addToast([], 'success', '저장했습니다.', 1);
  ['가', '나', '다', '라'].forEach((text, index) => {
    toasts = addToast(toasts, 'error', text, index + 2);
  });
  assert.deepEqual(toasts.map((toast) => toast.text), ['저장했습니다.', '나', '다', '라']);
});

test('removeToast closes one message', () => {
  const toasts = addToast(addToast([], 'error', '가', 1), 'error', '나', 2);
  assert.deepEqual(removeToast(toasts, 1), [{ id: 2, tone: 'error', text: '나' }]);
  assert.equal(removeToast(toasts, 9), toasts);
});

test('clearToasts clears one tone (an action starting clears the last result)', () => {
  const toasts = addToast(addToast([], 'error', '가', 1), 'success', '나', 2);
  assert.deepEqual(clearToasts(toasts, 'error'), [{ id: 2, tone: 'success', text: '나' }]);
  assert.deepEqual(clearToasts(toasts, 'success'), [{ id: 1, tone: 'error', text: '가' }]);
  const none = clearToasts([], 'error');
  assert.deepEqual(none, []);
  const onlySuccess = [{ id: 2, tone: 'success', text: '나' }];
  assert.equal(clearToasts(onlySuccess, 'error'), onlySuccess);
});

test('setToastText shows a message, or clears the tone when the text is empty', () => {
  const toasts = addToast([], 'error', '가', 1);
  assert.deepEqual(setToastText(toasts, 'error', '', 2), []);
  assert.deepEqual(setToastText(toasts, 'success', '저장했습니다.', 3), [...toasts, { id: 3, tone: 'success', text: '저장했습니다.' }]);
});

test('latestToastText reads the newest message of a tone (the login form shows the latest error)', () => {
  const toasts = addToast(addToast(addToast([], 'error', '가', 1), 'success', '나', 2), 'error', '다', 3);
  assert.equal(latestToastText(toasts, 'error'), '다');
  assert.equal(latestToastText(toasts, 'success'), '나');
  assert.equal(latestToastText([], 'error'), '');
});

test('removeToastText closes the message with exactly that text (a later refresh succeeded)', () => {
  const toasts = addToast(addToast(addToast([], 'error', '업무 데이터를 갱신하지 못했습니다.', 1), 'error', '저장에 실패했습니다.', 2), 'success', '업무 데이터를 갱신하지 못했습니다.', 3);
  assert.deepEqual(removeToastText(toasts, 'error', '업무 데이터를 갱신하지 못했습니다.').map((toast) => toast.id), [2, 3]);
  assert.equal(removeToastText(toasts, 'error', '없는 문구'), toasts);
});
