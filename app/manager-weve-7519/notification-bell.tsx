'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, CheckCircle2, ExternalLink, Hammer } from 'lucide-react';
import { monthDay, notificationText, type SiteNotification, type SiteNotificationAction } from '../lib/site-status-alerts';

// The header bell (spec docs/superpowers/specs/2026-12-15-site-status-notifications-design.md §The screen): the office's
// shared 알림, with the count of the ones nobody has handled yet. Shown only to staff with 고객·현장 permission.

type Lists = { open: SiteNotification[]; handled: SiteNotification[] };

type Props = {
  authHeaders: () => Record<string, string>;
  refreshSeconds: number;
  // The site's current name, when the console has it; the notification keeps the name it was made with otherwise.
  siteTitle: (siteId: string) => string | undefined;
  onOpenSite: (siteId: string) => void;
  // After 완료로 변경, so the console shows the new status at once.
  onSiteChanged: () => void;
  onError: (message: string) => void;
  // The 대화 unread total comes with the bell's own check, so it needs no request of its own.
  onChatTotals?: (totals: { total: number; version: number }) => void;
};

const KIND: Record<SiteNotification['kind'], { label: string; icon: ReactNode; tone: string }> = {
  start: { label: '공사 시작', icon: <Hammer size={15} />, tone: 'bg-[#efeafa] text-[#6341a3]' },
  finish: { label: '완료 확인', icon: <CheckCircle2 size={15} />, tone: 'bg-[#e8f5ed] text-[#277a46]' },
};

const timeFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' });
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });

// '오늘 오전 12:10', or '12/13 오전 12:10' on another day.
function whenText(iso: string, now: Date) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const day = dayFormat.format(at);
  return `${day === dayFormat.format(now) ? '오늘' : monthDay(day)} ${timeFormat.format(at)}`;
}

function handledText(item: SiteNotification) {
  const day = item.doneAt ? monthDay(dayFormat.format(new Date(item.doneAt))) : '';
  if (item.doneAction === 'auto') return `자동으로 닫힘 · ${item.note || ''}`;
  if (item.doneAction === 'complete') return `${item.doneBy || ''} 완료로 변경 · ${day}`;
  if (item.doneAction === 'later') return `${item.doneBy || ''} 아직이에요 · ${day} (${item.askAgainOn ? monthDay(item.askAgainOn) : ''}에 다시 물어봄)`;
  return `${item.doneBy || ''} 확인 · ${day}`;
}

export function NotificationBell({ authHeaders, refreshSeconds, siteTitle, onOpenSite, onSiteChanged, onError, onChatTotals }: Props) {
  const [lists, setLists] = useState<Lists>({ open: [], handled: [] });
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState('');
  // Where the panel sits under the bell: right-aligned to it, but always inside the window (12px margin).
  const [place, setPlace] = useState({ left: 0, width: 400 });
  const boxRef = useRef<HTMLSpanElement | null>(null);
  // The page passes new functions every render; the latest ones are read from here so the timer is not reset.
  const latest = useRef({ authHeaders, onError, onSiteChanged, onChatTotals });
  latest.current = { authHeaders, onError, onSiteChanged, onChatTotals };

  // The whole list (open and 30 days of handled) when the panel opens and after an action; only the open ones for the count,
  // so the 30-second check reads just those from Firestore. A failed read keeps the last list; the next one tries again.
  const loadAll = useCallback(async () => {
    try {
      const response = await fetch('/api/manager/notifications', { headers: latest.current.authHeaders(), cache: 'no-store' });
      const data = (await response.json().catch(() => null)) as (Lists & { error?: string }) | null;
      if (response.ok && data && Array.isArray(data.open) && Array.isArray(data.handled)) setLists({ open: data.open, handled: data.handled });
    } catch {
      // Kept as it was.
    }
  }, []);
  const loadOpen = useCallback(async () => {
    try {
      const response = await fetch('/api/manager/notifications?open=1', { headers: latest.current.authHeaders(), cache: 'no-store' });
      const data = (await response.json().catch(() => null)) as { open?: SiteNotification[]; chat?: { total: number; version: number } } | null;
      const open = data?.open;
      if (response.ok && Array.isArray(open)) setLists((current) => ({ ...current, open }));
      if (response.ok && data?.chat) latest.current.onChatTotals?.(data.chat);
    } catch {
      // Kept as it was.
    }
  }, []);

  useEffect(() => {
    const loadVisible = () => {
      if (!document.hidden) void loadOpen();
    };
    void loadOpen();
    const timer = window.setInterval(loadVisible, Math.max(10, refreshSeconds) * 1000);
    // Coming back to the page shows what is new at once.
    document.addEventListener('visibilitychange', loadVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', loadVisible);
    };
  }, [loadOpen, refreshSeconds]);

  useEffect(() => {
    if (!open) return;
    const measure = () => {
      const box = boxRef.current?.getBoundingClientRect();
      if (!box) return;
      const width = Math.min(400, window.innerWidth - 24);
      const left = Math.max(12, Math.min(box.right - width, window.innerWidth - width - 12));
      setPlace({ left: left - box.left, width });
    };
    measure();
    window.addEventListener('resize', measure);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('resize', measure);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const act = async (item: SiteNotification, action: SiteNotificationAction) => {
    setBusyId(item.id);
    try {
      const response = await fetch('/api/manager/notifications', {
        method: 'POST',
        headers: { ...latest.current.authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id, action }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string; siteStatus?: string } | null;
      if (!response.ok) latest.current.onError(data?.error || '알림을 처리하지 못했습니다.');
      else if (data?.siteStatus) latest.current.onSiteChanged();
    } catch {
      latest.current.onError('알림을 처리하지 못했습니다. 네트워크를 확인해 주세요.');
    } finally {
      setBusyId('');
      await loadAll();
    }
  };

  const count = lists.open.length;
  const now = new Date();

  const row = (item: SiteNotification, handled: boolean) => {
    const kind = KIND[item.kind];
    const busy = busyId === item.id;
    return (
      <li key={item.id} className={`flex gap-3 border-b border-[#edf2f5] px-4 py-3 ${handled ? 'opacity-60' : ''}`}>
        <span className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${kind.tone}`}>{kind.icon}</span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#60717d]">
            <span>
              {kind.label}
              {!handled && item.kind === 'finish' && item.asked > 1 ? ' · 다시 물어봄' : ''}
            </span>
            <span className="shrink-0 font-semibold text-[#87949c]">{whenText(item.createdAt, now)}</span>
          </p>
          <p className="mt-0.5 break-keep text-sm font-semibold text-[#171512]">{siteTitle(item.siteId) || item.siteTitle}</p>
          <p className="mt-0.5 text-xs leading-5 text-[#4d5d66]">{notificationText(item)}</p>
          {handled ? (
            <p className="mt-1 text-[11px] font-semibold text-[#87949c]">{handledText(item)}</p>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-bold">
              {item.kind === 'finish' ? (
                <>
                  <button type="button" disabled={busy} onClick={() => void act(item, 'complete')} className="rounded-md bg-[#273541] px-3 py-1.5 text-white disabled:opacity-50">
                    완료로 변경
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void act(item, 'later')}
                    className="rounded-md border border-[#d5dde2] bg-white px-3 py-1.5 text-[#4d5d66] disabled:opacity-50"
                  >
                    아직이에요
                  </button>
                </>
              ) : (
                <button type="button" disabled={busy} onClick={() => void act(item, 'ack')} className="rounded-md bg-[#273541] px-3 py-1.5 text-white disabled:opacity-50">
                  확인
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenSite(item.siteId);
                }}
                className="inline-flex items-center gap-1 px-1 font-semibold text-[#267d8c] hover:underline"
              >
                현장 보기 <ExternalLink size={12} />
              </button>
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <span ref={boxRef} className="relative mx-1 inline-flex">
      <button
        type="button"
        aria-label={`알림 ${count}개`}
        aria-expanded={open}
        onClick={() => {
          setOpen((current) => !current);
          if (!open) void loadAll();
        }}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-md border text-[#273541] ${
          open ? 'border-[#38a9bd] bg-[#edf8fb]' : 'border-[#d5dde2] bg-white hover:bg-[#f7fafb]'
        }`}
      >
        <Bell size={18} />
        {count > 0 && (
          <span className="absolute -right-2 -top-2 min-w-5 rounded-full bg-[#e5484d] px-1.5 text-center text-[11px] font-bold leading-5 text-white ring-2 ring-white">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {open && (
        <div style={place} className="absolute top-full z-40 mt-2 overflow-hidden rounded-lg border border-[#d5dde2] bg-white text-left shadow-xl">
          <div className="flex items-center justify-between border-b border-[#edf2f5] px-4 py-3">
            <p className="text-base font-bold text-[#171512]">알림</p>
            <span className="text-xs font-semibold text-[#60717d]">처리 안 한 알림 {count}개</span>
          </div>
          <div className="max-h-[70vh] overflow-y-auto overscroll-contain">
            {count ? <ul>{lists.open.map((item) => row(item, false))}</ul> : <p className="px-4 py-6 text-center text-sm text-[#87949c]">새 알림이 없습니다.</p>}
            {lists.handled.length > 0 && (
              <>
                <p className="bg-[#f7fafb] px-4 py-2 text-[11px] font-bold text-[#87949c]">처리한 알림 · 최근 30일</p>
                <ul>{lists.handled.map((item) => row(item, true))}</ul>
              </>
            )}
          </div>
        </div>
      )}
    </span>
  );
}
