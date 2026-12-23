'use client';

import { ArrowLeft, Bell, BellOff, Info } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { ALL_ROOM, ALL_ROOM_TITLE } from '../../lib/site-chat';
import type { MobileSite } from '../../lib/mobile-overview';
import type { ChatClient } from '../chat/chat-client';
import { ChatList } from '../chat/chat-list';
import { ChatRoom, type OpenPhotos } from '../chat/chat-room';
import { useChatState, useRoomState } from '../chat/use-chat';
import { Notice } from './mobile-ui';

// 대화 in the staff app (spec docs/superpowers/specs/2026-12-23-site-chat-design.md): the rooms, and one room over the whole screen.

export function ChatTab({ client, sites, onOpen, alerts }: { client: ChatClient; sites: MobileSite[]; onOpen: (roomId: string) => void; alerts?: ReactNode }) {
  const { rooms, error } = useChatState(client);

  useEffect(() => {
    client.showList(true);
    return () => client.showList(false);
  }, [client]);

  return (
    <div className="space-y-3">
      <h1 className="text-[22px] font-bold text-[#171512]">대화</h1>
      {alerts}
      {error && <Notice onRetry={() => void client.loadRooms()}>{error}</Notice>}
      {rooms ? (
        <div className="overflow-hidden rounded-2xl border border-[#eadfcd] bg-white">
          <ChatList
            rooms={rooms}
            sites={sites.map((site) => ({ id: site.id, title: site.title, detail: [site.status, site.customerName, site.address].filter(Boolean).join(' · ') }))}
            look="phone"
            onOpen={onOpen}
          />
        </div>
      ) : (
        !error && <p className="py-10 text-center text-sm text-[#8b8276]">불러오는 중…</p>
      )}
    </div>
  );
}

// The part of the screen the keyboard leaves free. Phones shrink only the visual viewport for the keyboard, so a room drawn on
// the page's own height would have its text box behind it.
function useVisibleArea() {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const measure = () => setArea({ top: viewport.offsetTop, height: viewport.height });
    measure();
    viewport.addEventListener('resize', measure);
    viewport.addEventListener('scroll', measure);
    return () => {
      viewport.removeEventListener('resize', measure);
      viewport.removeEventListener('scroll', measure);
    };
  }, []);
  return area;
}

export function ChatRoomScreen({
  client,
  roomId,
  role,
  onBack,
  onOpenSite,
  onOpenPhotos,
}: {
  client: ChatClient;
  roomId: string;
  role: string;
  onBack: () => void;
  // Only when this phone has the site.
  onOpenSite?: () => void;
  onOpenPhotos: OpenPhotos;
}) {
  const room = client.room(roomId);
  const { title, muted, status } = useRoomState(room);
  const listed = useChatState(client).rooms?.find((item) => item.id === roomId);
  const [muteError, setMuteError] = useState('');
  const area = useVisibleArea();

  // The page behind must not scroll along.
  useEffect(() => {
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  const toggleMuted = async () => {
    setMuteError('');
    try {
      await room.setMuted(!muted);
    } catch {
      setMuteError('이 방의 알림을 바꾸지 못했어요. 다시 시도해 주세요.');
    }
  };

  const button = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#514c43] active:bg-[#faf6ef]';
  return (
    <section
      aria-label={`${listed?.title || title || '현장'} 대화`}
      className="fixed inset-x-0 top-0 z-30 flex flex-col bg-[#fffdf8]"
      style={area ? { top: area.top, height: area.height } : { height: '100dvh' }}
    >
      <header className="flex items-center gap-1 border-b border-[#f1ebe0] px-1" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <button type="button" onClick={onBack} aria-label="뒤로" className={button}>
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h1 className="min-w-0 flex-1 truncate py-3 text-base font-bold text-[#171512]">{listed?.title || title || (roomId === ALL_ROOM ? ALL_ROOM_TITLE : '대화')}</h1>
        {onOpenSite && (
          <button type="button" onClick={onOpenSite} aria-label="현장 정보" className={button}>
            <Info className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        {status === 'ready' && (
          <button type="button" onClick={() => void toggleMuted()} aria-pressed={!muted} aria-label={muted ? '이 방 알림 꺼짐' : '이 방 알림 켜짐'} className={button}>
            {muted ? <BellOff className="h-5 w-5" aria-hidden="true" /> : <Bell className="h-5 w-5" aria-hidden="true" />}
          </button>
        )}
      </header>
      {muteError && (
        <p className="border-b border-[#f1c0bd] bg-[#fdf1f0] px-4 py-2 text-xs text-[#8a1f17]" role="alert">
          {muteError}
        </p>
      )}
      <ChatRoom key={roomId} room={room} look="phone" role={role} onOpenPhotos={onOpenPhotos} />
      <div style={{ paddingBottom: 'env(safe-area-inset-bottom)' }} />
    </section>
  );
}
