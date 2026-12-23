'use client';

import { BellOff, Building2, Plus, Search, Users } from 'lucide-react';
import { useState } from 'react';
import { ALL_ROOM, type ChatRoomView } from '../../lib/site-chat';
import { CHAT_STYLE, chatListTime, type ChatLook } from './chat-style';

export type ChatSite = { id: string; title: string; detail: string };

// The rooms that have a message, 전체 방 first. A room nobody wrote in yet is reached through 다른 현장에서 대화 시작.
export function ChatList({
  rooms,
  sites,
  look,
  selectedId = '',
  onOpen,
}: {
  rooms: ChatRoomView[];
  sites: ChatSite[];
  look: ChatLook;
  selectedId?: string;
  onOpen: (roomId: string) => void;
}) {
  const style = CHAT_STYLE[look];
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // The rooms above are left out until something is searched for.
  const found = sites.filter((site) => (words.length > 0 || !rooms.some((room) => room.id === site.id)) && words.every((word) => `${site.title} ${site.detail}`.toLowerCase().includes(word)));
  const row = `flex w-full items-center gap-3 border-b px-4 py-3 text-left ${style.line} ${style.row}`;

  return (
    <div>
      <ul>
        {rooms.map((room) => (
          <li key={room.id}>
            <button type="button" onClick={() => onOpen(room.id)} aria-current={room.id === selectedId ? 'true' : undefined} className={`${row} ${room.id === selectedId ? style.rowOn : ''}`}>
              {room.id === ALL_ROOM ? (
                <Users className={`h-5 w-5 shrink-0 ${style.soft}`} aria-hidden="true" />
              ) : (
                <Building2 className={`h-5 w-5 shrink-0 ${style.soft}`} aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className={`flex items-center gap-1.5 text-[15px] font-bold ${style.ink}`}>
                  <span className="truncate">{room.title}</span>
                  {room.muted && <BellOff className={`h-3.5 w-3.5 shrink-0 ${style.soft}`} aria-label="알림 꺼짐" />}
                </span>
                <span className={`block truncate text-[13px] ${style.soft}`}>{room.lastLine || '아직 대화가 없어요'}</span>
              </span>
              {room.unread > 0 ? (
                <span className={`min-w-[20px] shrink-0 rounded-full px-1.5 text-center text-[11px] font-bold leading-5 ${room.muted ? `border ${style.line} ${style.soft}` : style.badge}`} aria-label={`안 읽은 메시지 ${room.unread}개`}>
                  {room.unread > 99 ? '99+' : room.unread}
                </span>
              ) : (
                <span className={`shrink-0 text-xs ${style.soft}`}>{chatListTime(room.lastAt)}</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => setPicking((open) => !open)} aria-expanded={picking} className={`${row} text-sm! font-semibold! ${style.accent}`}>
        <Plus className="h-5 w-5 shrink-0" aria-hidden="true" /> 다른 현장에서 대화 시작
      </button>
      {picking && (
        <div>
          <label className={`mx-4 my-3 flex h-11 items-center gap-2 rounded-xl border px-3 ${style.field}`}>
            <Search className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">현장 검색</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="현장, 고객, 주소" className="min-w-0 flex-1 bg-transparent text-base! outline-none" />
          </label>
          <ul>
            {found.map((site) => (
              <li key={site.id}>
                <button
                  type="button"
                  onClick={() => {
                    setPicking(false);
                    setQuery('');
                    onOpen(site.id);
                  }}
                  className={row}
                >
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[15px] font-bold ${style.ink}`}>{site.title}</span>
                    <span className={`block truncate text-[13px] ${style.soft}`}>{site.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {found.length === 0 && <p className={`px-4 py-6 text-center text-sm ${style.soft}`}>찾는 현장이 없어요.</p>}
        </div>
      )}
    </div>
  );
}
