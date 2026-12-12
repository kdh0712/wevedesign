'use client';

// 관리자 화면 메시지 (brief F1): one fixed region, visible at any scroll position and above every window (z-[200]).
// PC: top right, under the header. Phone: bottom centre, above the safe area. A success hides by itself after 4 to 10
// seconds, by its length, and waits while the pointer is on it or it has focus; an error stays until ✕. The queue
// and timing rules are in app/lib/manager-toast.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { latestToastText, removeToast, removeToastText, setToastText, toastHideAfter, type Toast, type ToastTone } from '../lib/manager-toast';

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const hideAfter = toastHideAfter(toast.tone, toast.text);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  // Time left before it hides; a pause keeps what was left and the timer starts again from there.
  const remainingRef = useRef(hideAfter);
  useEffect(() => {
    remainingRef.current = hideAfter;
  }, [hideAfter]);
  useEffect(() => {
    if (remainingRef.current === null || paused) return;
    const startedAt = Date.now();
    const timer = window.setTimeout(() => onDismiss(toast.id), remainingRef.current);
    return () => {
      window.clearTimeout(timer);
      if (remainingRef.current !== null) remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAt));
    };
  }, [hideAfter, paused, onDismiss, toast.id]);

  const isError = toast.tone === 'error';
  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
      className={`pointer-events-auto flex w-full items-start gap-1 rounded-lg border bg-white py-1 pl-4 pr-1 shadow-lg lg:w-96 ${
        isError ? 'border-red-200' : 'border-[#cde8d6]'
      }`}
    >
      <p className={`min-w-0 flex-1 whitespace-pre-line py-2.5 text-sm font-semibold leading-6 ${isError ? 'text-red-600' : 'text-[#2f7d45]'}`}>{toast.text}</p>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="닫기"
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[#60717d] hover:bg-[#f2f6f8] hover:text-[#171512] lg:h-9 lg:w-9"
      >
        <X size={18} />
      </button>
    </div>
  );
}

// Plain props: it can be rendered on its own. Errors are announced at once (role="alert"), successes politely.
export function ToastRegion({ toasts, onDismiss }: { toasts: readonly Toast[]; onDismiss: (id: number) => void }) {
  const errors = toasts.filter((toast) => toast.tone === 'error');
  const successes = toasts.filter((toast) => toast.tone === 'success');
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[200] flex flex-col items-center px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] lg:inset-x-auto lg:bottom-auto lg:right-6 lg:top-28 lg:items-end lg:px-0 lg:pb-0">
      <div role="alert" className="flex w-full max-w-md flex-col gap-2 lg:w-auto">
        {errors.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </div>
      <div role="status" aria-live="polite" className={`flex w-full max-w-md flex-col gap-2 lg:w-auto ${errors.length && successes.length ? 'mt-2' : ''}`}>
        {successes.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </div>
    </div>
  );
}

// The page's message state. setText keeps the old setStatus / setError shape: a text shows it, '' clears that tone,
// and an updater receives the newest text of the tone.
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const setText = useCallback((tone: ToastTone, next: string | ((current: string) => string)) => {
    const id = nextId.current;
    nextId.current += 1;
    setToasts((current) => setToastText(current, tone, typeof next === 'function' ? next(latestToastText(current, tone)) : next, id));
  }, []);
  const dismiss = useCallback((id: number) => setToasts((current) => removeToast(current, id)), []);
  // Closes the message of that tone with exactly this text, leaving every other message.
  const removeText = useCallback((tone: ToastTone, text: string) => setToasts((current) => removeToastText(current, tone, text)), []);
  return { toasts, setText, dismiss, removeText };
}
