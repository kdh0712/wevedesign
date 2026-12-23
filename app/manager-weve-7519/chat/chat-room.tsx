'use client';

import { ArrowDown, Camera, CheckSquare, ImagePlus, Loader2, NotebookPen, SendHorizontal, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { ALL_ROOM, CHAT_MAX_PHOTOS, CHAT_TEXT_MAX, DELETED_LINE, canDeleteMessage, readState, type ChatMessageView, type ChatPerson } from '../../lib/site-chat';
import type { SiteNoteKind } from '../../lib/site-notes';
import type { ProgressPhotoView } from '../../lib/site-progress';
import { browserChatEnv, pickPhotos } from './chat-api';
import type { ChatRoomClient, OutgoingMessage, PickedPhoto } from './chat-client';
import { CHAT_STYLE, chatDay, chatDayKey, chatTime, type ChatLook } from './chat-style';
import { KeepForm, LinkedText, PinBar } from './chat-work';
import { useRoomState } from './use-chat';

// One 현장 대화방: its messages and the box to write in, shared by the staff app and the PC console. The page around it draws the
// header and the photo viewer.

const NEAR_BOTTOM_PX = 60;
const NEAR_TOP_PX = 200;
const SAME_GROUP_MS = 5 * 60000;
const DELETE_CONFIRM = '이 메시지를 지울까요? 모든 직원의 화면에서 사라지고 되돌릴 수 없어요.';
const CLOSED_NOTICE = '휴지통에 있거나 삭제된 현장이라 메시지를 보낼 수 없어요.';

export type OpenPhotos = (photos: ProgressPhotoView[], index: number) => void;

export function ChatRoom({ room, look, role, onOpenPhotos }: { room: ChatRoomClient; look: ChatLook; role: string; onOpenPhotos: OpenPhotos }) {
  const state = useRoomState(room);
  const style = CHAT_STYLE[look];
  const { messages, outbox, people, me, status, closed, more, firstUnread, pin } = state;

  const boxRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const [openId, setOpenId] = useState('');
  const [error, setError] = useState('');
  // What the box looked like at the last draw, to keep the same message in place when older ones are added above.
  const drawnRef = useRef({ first: 0, height: 0, placed: false, outgoing: 0, firstUnread: 0 });

  useEffect(() => {
    room.enter();
    return () => room.leave();
  }, [room]);

  const newest = messages.at(-1)?.no ?? 0;
  const markSeen = useCallback(() => {
    if (atBottomRef.current && drawnRef.current.placed && !document.hidden && newest > 0) room.seen(newest);
  }, [room, newest]);

  const noteBottom = useCallback(() => {
    const box = boxRef.current;
    if (!box) return;
    atBottomRef.current = box.scrollHeight - box.scrollTop - box.clientHeight <= NEAR_BOTTOM_PX;
    setAtBottom(atBottomRef.current);
  }, []);
  const toBottom = useCallback(() => {
    const box = boxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
    noteBottom();
  }, [noteBottom]);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box || status !== 'ready') return;
    const drawn = drawnRef.current;
    const first = messages[0]?.no ?? 0;
    const newUnread = firstUnread > 0 && firstUnread !== drawn.firstUnread;
    if (!drawn.placed || (newUnread && atBottomRef.current)) {
      // Opened, or came back to the room or the page: at the first unread message, or at the end when everything had been read.
      // Going to the end instead would count messages as read that were never on screen.
      drawn.placed = true;
      const divider = box.querySelector<HTMLElement>('[data-first-unread]');
      box.scrollTop = divider ? divider.offsetTop - 12 : box.scrollHeight;
      noteBottom();
    } else if (first < drawn.first) {
      box.scrollTop += box.scrollHeight - drawn.height;
    } else if (outbox.length > drawn.outgoing || (atBottomRef.current && !box.querySelector('form'))) {
      toBottom();
    } else if (atBottomRef.current) {
      // A message is being made a 할 일 or 기록: that form stays where it is, and what came waits below.
      noteBottom();
    }
    Object.assign(drawn, { first, height: box.scrollHeight, outgoing: outbox.length, firstUnread });
  }, [messages, outbox, status, firstUnread, noteBottom, toBottom]);

  useEffect(() => {
    markSeen();
    document.addEventListener('visibilitychange', markSeen);
    return () => document.removeEventListener('visibilitychange', markSeen);
  }, [markSeen, atBottom, messages]);

  // The keyboard and a growing text box take height away: whoever was at the end stays there.
  useEffect(() => {
    const box = boxRef.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const form = box.querySelector('form');
      if (form?.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: 'nearest' });
      else if (atBottomRef.current && !form) box.scrollTop = box.scrollHeight;
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const onScroll = () => {
    noteBottom();
    room.used();
    const box = boxRef.current;
    if (box && box.scrollTop < NEAR_TOP_PX && more) void room.loadOlder();
  };

  const remove = async (id: string) => {
    if (!window.confirm(DELETE_CONFIRM)) return;
    setError('');
    try {
      await room.remove(id);
      setOpenId('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '지우지 못했어요.');
    }
  };

  const changePin = async (id: string) => {
    setError('');
    try {
      if (pin?.id === id) await room.unpin();
      else await room.pin(id);
      setOpenId('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '고정하지 못했어요.');
    }
  };

  const lastOwn = useMemo(() => messages.findLast((message) => message.by === me && !message.deleted)?.id ?? '', [messages, me]);
  const dividerNo = firstUnread ? (messages.find((message) => message.no >= firstUnread)?.no ?? 0) : 0;
  const waiting = atBottom ? 0 : messages.filter((message) => message.no > (people.find((person) => person.id === me)?.read ?? 0) && message.by !== me).length;

  return (
    <div className={`relative flex min-h-0 flex-1 flex-col ${style.page}`}>
      {pin && status === 'ready' && <PinBar key={pin.id} pin={pin} look={look} onUnpin={closed ? undefined : () => void changePin(pin.id)} />}
      <div
        ref={boxRef}
        onScroll={onScroll}
        onPointerDown={room.used}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3"
        style={{ overflowAnchor: 'none' }}
        role="log"
        aria-label="대화 내용"
        tabIndex={0}
      >
        {status === 'loading' && <p className={`py-10 text-center text-sm ${style.soft}`}>불러오는 중…</p>}
        {status === 'error' && (
          <div className={`py-10 text-center text-sm ${style.ink}`} role="alert">
            <p>{state.error}</p>
            <button type="button" onClick={room.reopen} className={`mt-3 rounded-full border px-4 py-2 text-sm! font-semibold! ${style.line}`}>
              다시 시도
            </button>
          </div>
        )}
        {status === 'ready' && messages.length === 0 && outbox.length === 0 && (
          <p className={`py-10 text-center text-sm ${style.soft}`}>아직 대화가 없어요. 첫 메시지를 써 보세요.</p>
        )}
        {status === 'ready' && more && <p className={`pb-2 text-center text-xs ${style.soft}`}>지난 대화를 불러오는 중…</p>}

        {messages.map((message, index) => {
          const before = messages[index - 1];
          const newDay = !before || chatDayKey(before.createdAt) !== chatDayKey(message.createdAt);
          const divider = message.no === dividerNo;
          const grouped = !newDay && !divider && before.by === message.by && Date.parse(message.createdAt) - Date.parse(before.createdAt) < SAME_GROUP_MS;
          return (
            <div key={message.id}>
              {newDay && <p className={`pb-1 pt-4 text-center text-xs ${style.soft}`}>{chatDay(message.createdAt)}</p>}
              {divider && (
                <p data-first-unread className={`flex items-center gap-3 pb-1 pt-4 text-xs font-semibold ${style.accent}`}>
                  <span className={`h-px flex-1 border-t ${style.line}`} />
                  여기부터 새 메시지
                  <span className={`h-px flex-1 border-t ${style.line}`} />
                </p>
              )}
              <Message
                message={message}
                own={message.by === me}
                grouped={grouped}
                look={look}
                people={people}
                opened={openId === message.id}
                showUnread={message.id === lastOwn}
                room={room}
                canKeep={!closed && room.id !== ALL_ROOM}
                pinned={pin?.id === message.id}
                onPin={closed ? undefined : () => void changePin(message.id)}
                onToggle={() => {
                  // Who has read it may have changed since the room went quiet.
                  room.used();
                  setOpenId((current) => (current === message.id ? '' : message.id));
                }}
                onDelete={canDeleteMessage(message, { person: me, role }) ? () => void remove(message.id) : undefined}
                onOpenPhotos={onOpenPhotos}
                onPhotoError={() => void room.refreshPhotos(message.id)}
              />
            </div>
          );
        })}
        {outbox.map((item) => (
          <Outgoing key={item.id} item={item} look={look} onRetry={() => room.retry(item.id)} onDiscard={() => room.discard(item.id)} />
        ))}
      </div>

      {waiting > 0 && (
        <div className="pointer-events-none relative h-0">
          <button
            type="button"
            onClick={toBottom}
            className={`pointer-events-auto absolute bottom-3 left-1/2 flex h-10 -translate-x-1/2 items-center gap-1.5 rounded-full px-4 text-sm! font-semibold! shadow-lg ${style.main}`}
          >
            새 메시지 {waiting} <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {(error || (state.offline && status === 'ready')) && (
        <p className="border-t border-[#f1c0bd] bg-[#fdf1f0] px-4 py-2 text-xs text-[#8a1f17]" role="status">
          {error || '연결이 불안정해요. 새 메시지를 다시 확인하고 있어요.'}
        </p>
      )}
      {closed && (
        <p className="border-t border-[#f3c9a6] bg-[#fff4ea] px-4 py-2 text-xs text-[#7c2d12]" role="status">
          {CLOSED_NOTICE}
        </p>
      )}
      <Composer room={room} look={look} disabled={closed || status !== 'ready'} />
    </div>
  );
}

function Message({
  message,
  own,
  grouped,
  look,
  people,
  opened,
  showUnread,
  room,
  canKeep,
  pinned,
  onPin,
  onToggle,
  onDelete,
  onOpenPhotos,
  onPhotoError,
}: {
  message: ChatMessageView;
  own: boolean;
  grouped: boolean;
  look: ChatLook;
  people: ChatPerson[];
  opened: boolean;
  showUnread: boolean;
  room: ChatRoomClient;
  // 전체 방 belongs to no site, so it has no 할 일 or 현장 기록.
  canKeep: boolean;
  pinned: boolean;
  onPin?: () => void;
  onToggle: () => void;
  onDelete?: () => void;
  onOpenPhotos: OpenPhotos;
  onPhotoError: () => void;
}) {
  const style = CHAT_STYLE[look];
  const { read, unread } = readState(message, people);
  const others = read.length + unread.length;
  const unreadText = unread.length > 0 ? `${unread.length}명 안 읽음` : '모두 읽음';

  const [keeping, setKeeping] = useState<SiteNoteKind | null>(null);
  if (!opened && keeping) setKeeping(null);
  // Opened at the end of the talk, it would otherwise be below the edge.
  const detailRef = useRef<HTMLDivElement>(null);
  const shownRef = useRef(keeping);
  useEffect(() => {
    const changed = shownRef.current !== keeping;
    shownRef.current = keeping;
    if (!opened) return;
    // The button that opened or closed the form is gone: the keyboard goes on from here, not from the top of the page.
    if (changed && document.activeElement === document.body) detailRef.current?.focus({ preventScroll: true });
    detailRef.current?.scrollIntoView({ block: 'nearest' });
  }, [opened, keeping]);
  const action = `min-h-10 rounded-full border px-3 text-xs! font-semibold! ${style.line} ${style.ink}`;

  // A click on a link or a photo, or the end of selecting text, is not a wish to see who read it.
  const onClick = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest('a, button') || window.getSelection()?.toString()) return;
    onToggle();
  };

  return (
    <div className={`flex flex-col ${own ? 'items-end' : 'items-start'} ${grouped ? 'pt-1' : 'pt-3'}`}>
      {!grouped && (
        <p className={`mb-1 text-xs ${style.soft}`}>
          {!own && <span className={`font-semibold ${style.ink}`}>{message.byName} · </span>}
          {chatTime(message.createdAt)}
        </p>
      )}
      {message.deleted ? (
        <p className={`rounded-2xl border border-dashed px-3 py-2 text-sm ${style.line} ${style.soft}`}>{DELETED_LINE}</p>
      ) : (
        <div onClick={onClick} className={`max-w-[85%] cursor-pointer rounded-2xl px-3 py-2 text-[15px] leading-relaxed ${own ? style.own : style.other}`}>
          {message.photos.length > 0 && (
            <div className={`grid gap-1 py-1 ${message.photos.length > 1 ? 'grid-cols-2' : ''}`}>
              {message.photos.map((photo, index) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => (photo.url ? onOpenPhotos(message.photos, index) : onPhotoError())}
                  aria-label={photo.url ? `사진 ${index + 1} 크게 보기` : '사진 다시 불러오기'}
                  className="block overflow-hidden rounded-xl bg-black/5"
                  // Its place is known before it loads, so nothing jumps.
                  style={message.photos.length > 1 ? { width: 116, height: 116 } : photoSize(photo)}
                >
                  {photo.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo.url} alt="" loading="lazy" onError={onPhotoError} className="h-full w-full object-cover" />
                  ) : (
                    <span className={`text-xs ${style.soft}`}>사진 다시 불러오기</span>
                  )}
                </button>
              ))}
            </div>
          )}
          {message.text && (
            <LinkedText text={message.text} look={look} />
          )}
        </div>
      )}
      {(message.todo || message.note) && !message.deleted && (
        <p className={`mt-1 flex flex-wrap gap-x-3 text-xs font-semibold ${style.accent}`}>
          {message.todo && (
            <span className="flex items-center gap-1">
              <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" /> 할 일로 보냄
            </span>
          )}
          {message.note && (
            <span className="flex items-center gap-1">
              <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" /> 현장 기록에 남김
            </span>
          )}
        </p>
      )}
      {!message.deleted && (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={opened}
          className={`text-xs! ${showUnread && others > 0 ? `mt-0.5 px-1 py-1 ${style.accent}` : `sr-only ${style.accent} focus:not-sr-only`}`}
        >
          {others > 0 ? unreadText : '메시지 자세히'}
        </button>
      )}
      {opened && !message.deleted && (
        <div ref={detailRef} tabIndex={-1} className={`mt-1 outline-none rounded-xl border px-3 py-2 text-xs leading-relaxed ${keeping ? 'w-full max-w-md' : 'max-w-[85%]'} ${style.line} ${style.soft}`}>
          {others === 0 && <p>아직 다른 직원이 대화를 쓰지 않아요.</p>}
          {read.length > 0 && <p>읽음: {read.join(', ')}</p>}
          {unread.length > 0 && <p className={style.accent}>안 읽음: {unread.join(', ')}</p>}
          {keeping ? (
            <div className={`mt-2 border-t pt-2 ${style.line}`}>
              <KeepForm key={keeping} room={room} message={message} kind={keeping} look={look} onClose={() => setKeeping(null)} />
            </div>
          ) : (
            (canKeep || onPin) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {canKeep && !message.todo && (
                  <button type="button" onClick={() => setKeeping('todo')} className={action}>
                    할 일로 보내기
                  </button>
                )}
                {canKeep && !message.note && (
                  <button type="button" onClick={() => setKeeping('note')} className={action}>
                    현장 기록에 남기기
                  </button>
                )}
                {onPin && (
                  <button type="button" onClick={onPin} className={action}>
                    {pinned ? '고정 풀기' : '위에 고정'}
                  </button>
                )}
              </div>
            )
          )}
          {onDelete && !keeping && (
            <button type="button" onClick={onDelete} className="-mx-1 mt-1 px-1 py-1 text-xs! font-semibold! text-[#8a1f17]">
              메시지 지우기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// One photo: at most 220 × 260, never cut.
function photoSize({ width, height }: { width: number; height: number }) {
  const scale = Math.min(220 / width, 260 / height);
  return { width: Math.max(80, Math.round(width * scale)), height: Math.max(60, Math.round(height * scale)) };
}

function Outgoing({ item, look, onRetry, onDiscard }: { item: OutgoingMessage; look: ChatLook; onRetry: () => void; onDiscard: () => void }) {
  const style = CHAT_STYLE[look];
  return (
    <div className="flex flex-col items-end pt-3">
      <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[15px] leading-relaxed ${item.failed ? '' : 'opacity-60'} ${style.own}`}>
        {item.photos.length > 0 && (
          <div className="flex flex-wrap justify-end gap-1 py-1">
            {item.photos.map((photo) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={photo.key} src={photo.previewUrl} alt="" className="h-16 w-16 rounded-lg object-cover" />
            ))}
          </div>
        )}
        {item.text && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{item.text}</p>}
      </div>
      {item.failed ? (
        <div className="mt-1 flex max-w-[85%] flex-wrap items-center justify-end gap-x-3 text-xs text-[#8a1f17]" role="alert">
          <span>{item.error}</span>
          <button type="button" onClick={onRetry} className="py-1 text-xs! font-bold! underline">
            다시 보내기
          </button>
          <button type="button" onClick={onDiscard} className="py-1 text-xs! underline">
            지우기
          </button>
        </div>
      ) : (
        <p className={`mt-1 flex items-center gap-1 text-xs ${style.soft}`}>
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> 보내는 중
        </p>
      )}
    </div>
  );
}

function Composer({ room, look, disabled }: { room: ChatRoomClient; look: ChatLook; disabled: boolean }) {
  const style = CHAT_STYLE[look];
  const [text, setText] = useState(room.draft);
  const [photos, setPhotos] = useState<PickedPhoto[]>(room.draftPhotos);
  const [notice, setNotice] = useState('');
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const canSend = !disabled && (text.trim() !== '' || photos.length > 0);

  const changeText = (value: string) => {
    room.draft = value;
    setText(value);
    room.used();
  };
  const changePhotos = (value: PickedPhoto[]) => {
    room.draftPhotos = value;
    setPhotos(value);
    room.used();
  };

  // On a phone this would bring up the keyboard over what is to be read.
  useEffect(() => {
    if (look === 'pc') fieldRef.current?.focus({ preventScroll: true });
  }, [look]);

  // Grows with the text, up to about five lines.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight + 2, 132)}px`;
  }, [text]);

  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files || [])].filter((file) => file.type.startsWith('image/') || file.type === '');
    event.target.value = '';
    const space = CHAT_MAX_PHOTOS - photos.length;
    setNotice(files.length > space ? `사진은 한 번에 ${CHAT_MAX_PHOTOS}장까지 보낼 수 있어요. 나머지는 다음 메시지로 보내 주세요.` : '');
    if (space > 0) changePhotos([...photos, ...pickPhotos(files.slice(0, space))]);
  };

  const send = () => {
    if (!canSend) return;
    room.send(text.trim(), photos);
    // The photos now belong to the message on its way.
    changeText('');
    changePhotos([]);
    setNotice('');
    fieldRef.current?.focus();
  };

  // The PC sends with Enter. Enter that ends a Korean letter being composed belongs to the letter.
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (look !== 'pc' || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    send();
  };

  const picker = (label: string, icon: React.ReactNode, camera: boolean) => (
    <label className={`flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full ${style.soft} ${disabled ? 'opacity-40' : ''}`}>
      {icon}
      <span className="sr-only">{label}</span>
      <input type="file" accept="image/*" {...(camera ? { capture: 'environment' as const } : { multiple: true })} disabled={disabled} onChange={onPick} className="sr-only" />
    </label>
  );

  return (
    <div className={`border-t ${style.line} px-2 py-2`}>
      {notice && (
        <p className="px-2 pb-2 text-xs text-[#7c2d12]" role="status">
          {notice}
        </p>
      )}
      {photos.length > 0 && (
        <ul className="flex gap-2.5 overflow-x-auto px-2 pb-2 pt-2" aria-label="보낼 사진">
          {photos.map((photo, index) => (
            <li key={photo.key} className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.previewUrl} alt={`보낼 사진 ${index + 1}`} className="h-16 w-16 rounded-lg object-cover" />
              <button
                type="button"
                aria-label={`보낼 사진 ${index + 1} 빼기`}
                onClick={() => {
                  browserChatEnv.releasePhoto(photo);
                  changePhotos(photos.filter((item) => item.key !== photo.key));
                }}
                className="absolute -right-1.5 -top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#171512] text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-1">
        {look === 'phone' && picker('사진 찍기', <Camera className="h-5 w-5" aria-hidden="true" />, true)}
        {picker('사진 고르기', <ImagePlus className="h-5 w-5" aria-hidden="true" />, false)}
        <textarea
          ref={fieldRef}
          value={text}
          onChange={(event) => changeText(event.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          maxLength={CHAT_TEXT_MAX}
          aria-label="메시지"
          placeholder={look === 'pc' ? '메시지 쓰기 (Enter로 보내기)' : '메시지 쓰기'}
          className={`min-w-0 flex-1 resize-none rounded-2xl border px-3 py-2.5 text-base! leading-snug! outline-none ${style.field}`}
        />
        <button
          type="button"
          onClick={send}
          // Keeps the keyboard up on a phone.
          onPointerDown={(event) => event.preventDefault()}
          disabled={!canSend}
          aria-label="보내기"
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-30 ${style.main}`}
        >
          <SendHorizontal className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
