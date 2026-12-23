'use client';

import { ArrowLeft, Bell, BellOff, ExternalLink, MessagesSquare, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ALL_ROOM, ALL_ROOM_TITLE } from '../../lib/site-chat';
import type { ChatClient } from './chat-client';
import { ChatList, type ChatSite } from './chat-list';
import { ChatPhotoViewer, type ViewedPhotos } from './chat-photo-viewer';
import { ChatRoom } from './chat-room';
import { useChatState, useRoomState } from './use-chat';

// 대화 in the PC console (spec docs/superpowers/specs/2026-12-23-site-chat-design.md): the header button with the unread total, and a
// panel on the right that stays open over any tab. room: the open one, '' for only the list, null when the panel is closed.

type Props = {
  client: ChatClient;
  role: string;
  sites: ChatSite[];
  room: string | null;
  onRoomChange: (room: string | null) => void;
  onOpenSite: (siteId: string) => void;
};

export function ConsoleChat(props: Props) {
  const { client, room, onRoomChange } = props;
  const { total } = useChatState(client);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    onRoomChange(null);
    buttonRef.current?.focus();
  }, [onRoomChange]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (room === null ? onRoomChange('') : close())}
        aria-expanded={room !== null}
        aria-label={total > 0 ? `대화, 안 읽은 메시지 ${total}개` : '대화'}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#d5dde2] bg-white px-3 py-1.5 text-sm! font-semibold! text-[#273541] hover:bg-[#f7fafb]"
      >
        <MessagesSquare size={16} aria-hidden="true" />
        대화
        {total > 0 && <span className="min-w-[20px] rounded-full bg-[#b42318] px-1.5 text-center text-[11px] font-bold leading-5 text-white">{total > 99 ? '99+' : total}</span>}
      </button>
      {room !== null && <Panel {...props} room={room} onClose={close} />}
    </>
  );
}

function Panel({ client, role, sites, room, onRoomChange, onOpenSite, onClose }: Omit<Props, 'room'> & { room: string; onClose: () => void }) {
  const { rooms, error } = useChatState(client);
  const [photos, setPhotos] = useState<ViewedPhotos | null>(null);
  const closePhotos = useCallback(() => setPhotos(null), []);

  useEffect(() => {
    client.showList(true);
    return () => client.showList(false);
  }, [client]);

  return (
    <aside
      aria-label="대화"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) onClose();
      }}
      className="fixed inset-y-0 right-0 z-[60] flex w-full max-w-[760px] flex-col border-l border-[#d5dde2] bg-white text-left shadow-2xl"
    >
      <header className="flex items-center gap-2 border-b border-[#d5dde2] px-4 py-3">
        <h2 className="flex-1 text-base font-bold text-[#171512]">대화</h2>
        <button type="button" onClick={onClose} aria-label="대화 닫기" className="flex h-9 w-9 items-center justify-center rounded-md text-[#4d5d66] hover:bg-[#edf2f5]">
          <X size={18} aria-hidden="true" />
        </button>
      </header>
      <div className="flex min-h-0 flex-1">
        <div className={`min-h-0 w-full overflow-y-auto border-[#d5dde2] sm:w-[260px] sm:shrink-0 sm:border-r ${room ? 'hidden sm:block' : ''}`}>
          {error && (
            <div className="px-4 py-3 text-sm text-[#8a1f17]" role="alert">
              <p>{error}</p>
              <button type="button" onClick={() => void client.loadRooms()} className="mt-2 rounded-md border border-current px-3 py-1 text-xs! font-semibold!">
                다시 시도
              </button>
            </div>
          )}
          {rooms ? (
            <ChatList rooms={rooms} sites={sites} look="pc" selectedId={room} onOpen={onRoomChange} />
          ) : (
            !error && <p className="py-10 text-center text-sm text-[#60717d]">불러오는 중…</p>
          )}
        </div>
        {room ? (
          <Room
            key={room}
            client={client}
            role={role}
            roomId={room}
            onBack={() => onRoomChange('')}
            onOpenSite={
              sites.some((site) => site.id === room)
                ? () => {
                    onOpenSite(room);
                    // In a narrow window the panel would hide the site it just opened.
                    if (window.innerWidth < 1024) onRoomChange(null);
                  }
                : undefined
            }
            onOpenPhotos={(list, index) => setPhotos({ photos: list, index })}
          />
        ) : (
          <p className="hidden flex-1 items-center justify-center px-6 text-center text-sm text-[#60717d] sm:flex">왼쪽에서 대화방을 골라 주세요.</p>
        )}
      </div>
      {photos && <ChatPhotoViewer viewed={photos} onClose={closePhotos} />}
    </aside>
  );
}

function Room({
  client,
  role,
  roomId,
  onBack,
  onOpenSite,
  onOpenPhotos,
}: {
  client: ChatClient;
  role: string;
  roomId: string;
  onBack: () => void;
  onOpenSite?: () => void;
  onOpenPhotos: (photos: ViewedPhotos['photos'], index: number) => void;
}) {
  const room = client.room(roomId);
  const { title, muted, status } = useRoomState(room);
  const listed = useChatState(client).rooms?.find((item) => item.id === roomId);
  const [muteError, setMuteError] = useState('');

  const toggleMuted = async () => {
    setMuteError('');
    try {
      await room.setMuted(!muted);
    } catch {
      setMuteError('이 방의 알림을 바꾸지 못했어요. 다시 시도해 주세요.');
    }
  };

  const button = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[#4d5d66] hover:bg-[#edf2f5]';
  return (
    <section aria-label={`${listed?.title || title} 대화`} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-1 border-b border-[#d5dde2] px-3 py-2">
        <button type="button" onClick={onBack} aria-label="대화방 목록" className={`${button} sm:hidden`}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <h3 className="min-w-0 flex-1 truncate px-1 text-[15px] font-bold text-[#171512]">{listed?.title || title || (roomId === ALL_ROOM ? ALL_ROOM_TITLE : '대화')}</h3>
        {onOpenSite && (
          <button type="button" onClick={onOpenSite} aria-label="현장 열기" title="현장 열기" className={button}>
            <ExternalLink size={17} aria-hidden="true" />
          </button>
        )}
        {status === 'ready' && (
          <button
            type="button"
            onClick={() => void toggleMuted()}
            aria-pressed={!muted}
            aria-label={muted ? '이 방 알림 꺼짐' : '이 방 알림 켜짐'}
            title={muted ? '내 휴대폰으로 이 방 알림을 받지 않아요' : '내 휴대폰으로 이 방 알림을 받아요'}
            className={button}
          >
            {muted ? <BellOff size={17} aria-hidden="true" /> : <Bell size={17} aria-hidden="true" />}
          </button>
        )}
      </header>
      {muteError && (
        <p className="border-b border-[#f1c0bd] bg-[#fdf1f0] px-4 py-2 text-xs text-[#8a1f17]" role="alert">
          {muteError}
        </p>
      )}
      <ChatRoom room={room} look="pc" role={role} onOpenPhotos={onOpenPhotos} />
    </section>
  );
}

// In a site's panels: opens the panel on that site's room.
export function SiteChatButton({ onOpen }: { onOpen: () => void }) {
  return (
    <section aria-label="이 현장 대화" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#d5dde2] bg-white px-4 py-3">
      <div>
        <p className="text-sm font-bold text-[#171512]">이 현장 대화</p>
        <p className="mt-0.5 text-xs text-[#60717d]">직원끼리 주고받는 메시지와 사진이에요. 고객에게는 보이지 않아요.</p>
      </div>
      <button type="button" onClick={onOpen} className="inline-flex items-center gap-1.5 rounded-md bg-[#273541] px-3 py-2 text-sm! font-semibold! text-white">
        <MessagesSquare size={16} aria-hidden="true" />
        대화 열기
      </button>
    </section>
  );
}
