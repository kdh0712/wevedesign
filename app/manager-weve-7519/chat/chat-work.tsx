'use client';

import { ChevronDown, ChevronUp, Pin } from 'lucide-react';
import { useState } from 'react';
import { newestLine, splitLinks, type ChatMessageView, type ChatPin } from '../../lib/site-chat';
import { SITE_NOTE_MAX, type SiteNoteKind } from '../../lib/site-notes';
import { tellSiteNotesChanged } from '../site-notes-api';
import type { ChatRoomClient } from './chat-client';
import { CHAT_STYLE, type ChatLook } from './chat-style';
import { useRoomState } from './use-chat';

// What a message of a 현장 대화방 can become (spec docs/superpowers/specs/2026-12-23-chat-to-work-design.md).

export function LinkedText({ text, look }: { text: string; look: ChatLook }) {
  return (
    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
      {splitLinks(text).map((part, index) =>
        part.href ? (
          <a key={index} href={part.href} target="_blank" rel="noreferrer noopener" className={`underline ${CHAT_STYLE[look].accent}`}>
            {part.text}
          </a>
        ) : (
          part.text
        ),
      )}
    </p>
  );
}

// The message as a 할 일 or 현장 기록: its text to change, and for a 할 일 who does it.
export function KeepForm({ room, message, kind, look, onClose }: { room: ChatRoomClient; message: ChatMessageView; kind: SiteNoteKind; look: ChatLook; onClose: () => void }) {
  const style = CHAT_STYLE[look];
  const { people, me } = useRoomState(room);
  const [text, setText] = useState(message.text);
  const [assignee, setAssignee] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const length = text.trim().length;
  const tooLong = length > SITE_NOTE_MAX;
  const label = kind === 'todo' ? '할 일' : '현장 기록';
  const choices = [
    { id: '', name: '안 정함' },
    ...people.filter((person) => person.id === me).map((person) => ({ id: person.id, name: `나 (${person.name})` })),
    ...people.filter((person) => person.id !== me),
  ];

  const save = async () => {
    if (saving || length === 0 || tooLong) return;
    setSaving(true);
    setError('');
    try {
      await room.keep(message.id, { kind, text: text.trim(), assignee });
      tellSiteNotesChanged(room.id);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '저장하지 못했어요. 다시 시도해 주세요.');
      setSaving(false);
    }
  };

  return (
    <form
      className="space-y-2"
      // Escape leaves this form only, not the whole 대화 panel around it.
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        if (!saving) onClose();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label className={`block font-semibold ${style.ink}`}>
        {label}
        <textarea
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            room.used();
          }}
          rows={3}
          placeholder={kind === 'todo' ? '할 일을 써 주세요' : '남길 내용을 써 주세요'}
          className={`mt-1 block w-full resize-none rounded-xl border px-3 py-2 text-base! font-normal! leading-snug! outline-none focus:border-current ${style.field}`}
        />
      </label>
      {tooLong && (
        <p className="text-[#8a1f17]" role="status">
          {SITE_NOTE_MAX.toLocaleString('ko-KR')}자까지 쓸 수 있어요. 지금 {length.toLocaleString('ko-KR')}자예요.
        </p>
      )}
      {message.photos.length > 0 && <p>사진은 함께 옮겨지지 않고 대화에 남아요.</p>}
      {kind === 'todo' && (
        <div role="group" aria-label="담당자">
          <p className={`font-semibold ${style.ink}`}>담당자</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {choices.map((person) => (
              <button
                key={person.id}
                type="button"
                aria-pressed={assignee === person.id}
                onClick={() => setAssignee(person.id)}
                className={`min-h-10 rounded-full border px-3 text-xs! font-semibold! ${assignee === person.id ? `border-transparent ${style.main}` : `${style.line} ${style.ink}`}`}
              >
                {person.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && (
        <p className="text-[#8a1f17]" role="alert">
          {error}
        </p>
      )}
      <div className="flex gap-2 pt-1">
        <button type="submit" disabled={saving || length === 0 || tooLong} className={`h-11 flex-1 rounded-xl px-3 text-sm! font-bold! disabled:opacity-40 ${style.main}`}>
          {saving ? '넣는 중…' : kind === 'todo' ? '할 일에 넣기' : '현장 기록에 남기기'}
        </button>
        <button type="button" onClick={onClose} className={`h-11 rounded-xl border px-4 text-sm! font-semibold! ${style.line} ${style.ink}`}>
          취소
        </button>
      </div>
    </form>
  );
}

// The pinned message, above the talk: one line, all of it on a tap.
export function PinBar({ pin, look, onUnpin }: { pin: ChatPin; look: ChatLook; onUnpin?: () => void }) {
  const style = CHAT_STYLE[look];
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <section aria-label="고정한 메시지" className={`border-b text-sm ${style.line} ${style.rowOn} ${style.ink}`}>
      <button type="button" onClick={() => setOpen((shown) => !shown)} aria-expanded={open} className="flex min-h-11 w-full items-center gap-2 px-4 text-left text-sm!">
        <Pin className={`h-4 w-4 shrink-0 ${style.accent}`} aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-semibold">{pin.byName}</span>
          {!open && ` ${newestLine(pin.text, pin.photos)}`}
        </span>
        <Chevron className={`h-4 w-4 shrink-0 ${style.soft}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="px-4 pb-2">
          <div className="max-h-40 overflow-y-auto leading-relaxed">
            {pin.text && <LinkedText text={pin.text} look={look} />}
            {pin.photos > 0 && <p className={style.soft}>사진 {pin.photos}장은 대화에서 볼 수 있어요.</p>}
          </div>
          <div className={`flex items-center justify-between gap-3 text-xs ${style.soft}`}>
            <span>{pin.pinnedByName} 님이 고정했어요</span>
            {onUnpin && (
              <button type="button" onClick={onUnpin} className={`min-h-10 px-1 text-xs! font-semibold! ${style.accent}`}>
                고정 풀기
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
