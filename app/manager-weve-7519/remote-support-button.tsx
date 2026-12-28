'use client';

import { useEffect, useRef, useState } from 'react';
import { ScreenShare } from 'lucide-react';
import { MANAGER_SESSION_STORAGE_KEY, parseStoredSession } from '../lib/manager-session-storage';
import { REMOTE_SUPPORT_URL, remoteSupportGuide } from '../lib/remote-support';

const PANEL_WIDTH = 400;
const FRAME = 'remote-support-opener';

// '원격 지원' next to '사용 설명서' in the manager and estimate headers: opens Windows' 빠른 지원 and says what to press while
// the two people talk on the phone. Hidden on phone widths: it is for one PC helping another.
export function RemoteSupportButton() {
  // The signed-in role, read when the panel opens (null while closed): each side sees its own steps.
  const [role, setRole] = useState<string | null>(null);
  const open = role !== null;
  // Under the button, but always inside the window (12px margin).
  const [place, setPlace] = useState({ left: 0, width: PANEL_WIDTH });
  const boxRef = useRef<HTMLSpanElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const box = boxRef.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(PANEL_WIDTH, window.innerWidth - 24);
      setPlace({ left: Math.max(12, Math.min(box.left, window.innerWidth - width - 12)) - box.left, width });
    };
    measure();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setRole(null);
      buttonRef.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setRole(null);
    };
    window.addEventListener('resize', measure);
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('resize', measure);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const guide = remoteSupportGuide(role || undefined);

  return (
    <span ref={boxRef} className="relative hidden md:inline-flex">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        onClick={() => setRole(open ? null : parseStoredSession(window.sessionStorage.getItem(MANAGER_SESSION_STORAGE_KEY), Date.now())?.user.role || '')}
        className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-semibold transition ${
          open ? 'border-[#38a9bd] bg-[#edf8fb] text-[#1d6d7b]' : 'border-[#d5dde2] bg-white text-[#171512] hover:bg-[#f7fafb]'
        }`}
      >
        <ScreenShare size={15} />
        원격 지원
      </button>
      {open && (
        <div style={place} className="absolute top-full z-40 mt-2 overflow-hidden rounded-lg border border-[#d5dde2] bg-white text-left text-[#171512] shadow-xl">
          <div className="flex items-center justify-between border-b border-[#edf2f5] px-4 py-3">
            <p className="text-base font-bold">원격 지원</p>
            <span className="text-xs font-semibold text-[#60717d]">{guide.side}</span>
          </div>
          <div className="grid gap-3 p-4">
            {/* The link opens in the hidden frame, so this page is never left and unsaved input is not asked about. */}
            <a
              href={REMOTE_SUPPORT_URL}
              target={FRAME}
              className="block rounded-md bg-[#f1c76a] px-4 py-3 text-center text-base font-semibold hover:bg-[#ebbd57]"
            >
              빠른 지원 열기
            </a>
            <iframe name={FRAME} title="빠른 지원 여는 틀" tabIndex={-1} aria-hidden="true" className="hidden" />
            <p className="break-keep text-xs leading-5 text-[#4d5d66]">
              브라우저가 열지 물으면 허락해 주세요. 열리지 않으면 <b>Ctrl + 윈도우 키 + Q</b>를 함께 누르세요.
            </p>
            <ol className="grid gap-2.5">
              {guide.steps.map((step, index) => (
                <li key={step} className="grid grid-cols-[24px_1fr] gap-2.5 text-sm leading-6">
                  <span aria-hidden="true" className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#edf8fb] text-xs font-bold text-[#1d6d7b]">
                    {index + 1}
                  </span>
                  <span className="break-keep">{step.split('*').map((part, at) => (at % 2 ? <b key={at}>{part}</b> : part))}</span>
                </li>
              ))}
            </ol>
            <p className="break-keep rounded-md bg-[#fff8e1] px-3 py-2 text-xs font-medium leading-5 text-[#7a5613]">{guide.note}</p>
          </div>
        </div>
      )}
    </span>
  );
}
