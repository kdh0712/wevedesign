'use client';

import { useEffect, useRef, useState } from 'react';
import { ScreenShare } from 'lucide-react';
import { MANAGER_SESSION_STORAGE_KEY, parseStoredSession } from '../lib/manager-session-storage';
import { REMOTE_SUPPORT_FRAME, RemoteHelpedPanel, RemoteHelperPanel } from './remote-support-panels';

const PANEL_WIDTH = 400;

// '원격 지원' next to '사용 설명서' in the manager and estimate headers: a staff member asks here and the 총괄 관리자 connects
// from the list, both through RustDesk. Hidden on phone widths: it is for one PC helping another.
export function RemoteSupportButton() {
  // The signed-in role, read when the panel opens (null while closed): each side has its own panel. '' shows the helped side.
  const [role, setRole] = useState<string | null>(null);
  const open = role !== null;
  // Under the button, but always inside the window (12px margin); a low window scrolls the panel.
  const [place, setPlace] = useState({ left: 0, width: PANEL_WIDTH, maxHeight: 700 });
  const boxRef = useRef<HTMLSpanElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const box = boxRef.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(PANEL_WIDTH, window.innerWidth - 24);
      setPlace({
        left: Math.max(12, Math.min(box.left, window.innerWidth - width - 12)) - box.left,
        width,
        maxHeight: Math.max(240, window.innerHeight - box.bottom - 20),
      });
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

  // The pressed button goes away with its panel, so the keyboard goes on from this one.
  const askForHelp = () => {
    setRole('');
    buttonRef.current?.focus();
  };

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
        <div
          style={place}
          className="absolute top-full z-40 mt-2 overflow-y-auto overscroll-contain rounded-lg border border-[#d5dde2] bg-white text-left text-[#171512] shadow-xl"
        >
          {role === 'admin' ? <RemoteHelperPanel onAskForHelp={askForHelp} /> : <RemoteHelpedPanel />}
          {/* The RustDesk links open in this hidden frame, so the page is never left and unsaved input is not asked about. */}
          <iframe name={REMOTE_SUPPORT_FRAME} title="RustDesk 여는 틀" tabIndex={-1} aria-hidden="true" className="hidden" />
        </div>
      )}
    </span>
  );
}
