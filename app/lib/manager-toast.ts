// 관리자 화면 메시지 (brief F1): the manager's status and error messages show in one fixed toast region
// (app/manager-weve-7519/toast.tsx) instead of a box at the bottom of the long page. These are the queue rules.

export type ToastTone = 'success' | 'error';
export type Toast = { id: number; tone: ToastTone; text: string };

// A success hides by itself after 4 seconds plus about 60ms a character (so a long one can be read), at most 10 seconds,
// and not while the pointer is on it or it has focus. An error stays until it is closed with ✕.
export const TOAST_SUCCESS_MS = 4000;
export const TOAST_MS_PER_CHAR = 60;
export const TOAST_SUCCESS_MAX_MS = 10000;
// More errors than this push the oldest out.
export const TOAST_ERROR_LIMIT = 3;

export function toastHideAfter(tone: ToastTone, text: string): number | null {
  if (tone !== 'success') return null;
  return Math.min(TOAST_SUCCESS_MAX_MS, TOAST_SUCCESS_MS + Array.from(text).length * TOAST_MS_PER_CHAR);
}

// A new success replaces the shown one (the page had a single status line). An error already shown is not shown twice,
// and at most TOAST_ERROR_LIMIT errors show at once. An empty text adds nothing.
export function addToast(toasts: readonly Toast[], tone: ToastTone, text: string, id: number): Toast[] {
  if (!text.trim()) return toasts as Toast[];
  if (tone === 'success') return [...toasts.filter((toast) => toast.tone !== 'success'), { id, tone, text }];
  if (toasts.some((toast) => toast.tone === 'error' && toast.text === text)) return toasts as Toast[];
  const next = [...toasts, { id, tone, text }];
  const errors = next.filter((toast) => toast.tone === 'error');
  if (errors.length <= TOAST_ERROR_LIMIT) return next;
  const dropped = new Set(errors.slice(0, errors.length - TOAST_ERROR_LIMIT).map((toast) => toast.id));
  return next.filter((toast) => !dropped.has(toast.id));
}

export function removeToast(toasts: readonly Toast[], id: number): Toast[] {
  return toasts.some((toast) => toast.id === id) ? toasts.filter((toast) => toast.id !== id) : (toasts as Toast[]);
}

// Closes the message of that tone with exactly this text (an error that a later success made out of date).
export function removeToastText(toasts: readonly Toast[], tone: ToastTone, text: string): Toast[] {
  return toasts.some((toast) => toast.tone === tone && toast.text === text)
    ? toasts.filter((toast) => !(toast.tone === tone && toast.text === text))
    : (toasts as Toast[]);
}

// An action starting clears the last result of that tone, as setStatus('') and setError('') cleared the old box.
export function clearToasts(toasts: readonly Toast[], tone: ToastTone): Toast[] {
  return toasts.some((toast) => toast.tone === tone) ? toasts.filter((toast) => toast.tone !== tone) : (toasts as Toast[]);
}

// What the page's setStatus(text) and setError(text) do: show the text, or clear the tone when it is empty.
export function setToastText(toasts: readonly Toast[], tone: ToastTone, text: string, id: number): Toast[] {
  return text ? addToast(toasts, tone, text, id) : clearToasts(toasts, tone);
}

// The newest text of a tone ('' when none): the login form still shows the latest error under its button.
export function latestToastText(toasts: readonly Toast[], tone: ToastTone): string {
  for (let index = toasts.length - 1; index >= 0; index -= 1) {
    if (toasts[index].tone === tone) return toasts[index].text;
  }
  return '';
}
