import type { ChatMessageView, ChatPin } from '../../lib/site-chat';
import { jpegFileName, resizeImageFile } from '../../lib/resize-image';
import type { StoredProgressPhoto } from '../../lib/site-progress';
import type { ChatApi, ChatEnv, OpenedRoom, PickedPhoto, SummaryAnswer, SyncAnswer } from './chat-client';

// Browser side of /api/manager/site-chat. Each caller brings its own request function, as with 현장 기록: the PC adds its session
// headers (fetchWithHeaders), the phone uses its authedFetch (refresh and one retry on 401).
export type ChatRequest = (url: string, init?: RequestInit) => Promise<Record<string, unknown>>;

const URL_BASE = '/api/manager/site-chat';

export function createChatApi(request: ChatRequest): ChatApi {
  const get = (query: Record<string, string>) => request(`${URL_BASE}?${new URLSearchParams(query)}`, { cache: 'no-store' });
  const post = (body: Record<string, unknown>) =>
    request(URL_BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  return {
    summary: async () => (await get({ summary: '1' })) as unknown as SummaryAnswer,
    open: async (room) => (await get({ room })) as unknown as OpenedRoom,
    older: async (room, before) => (await get({ room, before: String(before) })) as unknown as { messages: ChatMessageView[]; more: boolean },
    message: async (room, id) => (await get({ room, message: id })).message as ChatMessageView,
    sync: async (room, rev, read) => (await post({ action: 'sync', room, rev, read })) as unknown as SyncAnswer,
    send: async (room, input) => (await post({ action: 'send', room, ...input })).message as ChatMessageView,
    remove: async (room, id) => void (await post({ action: 'delete', room, id })),
    keep: async (room, id, input) => (await post({ action: 'keep', room, id, ...input })).message as ChatMessageView,
    pin: async (room, id) => (await post({ action: 'pin', room, id })).pin as ChatPin | null,
    unpin: async (room, id) => (await post({ action: 'unpin', room, id })).pin as ChatPin | null,
    mute: async (room, muted) => void (await post({ action: 'mute', room, muted })),
    // Shrunk just before it goes up: a phone photo is larger than one request may be.
    uploadPhoto: async (room, photo) => {
      const { blob, width, height } = await resizeImageFile(photo.file);
      const form = new FormData();
      form.set('action', 'uploadPhoto');
      form.set('room', room);
      form.set('width', String(width));
      form.set('height', String(height));
      form.set('file', blob, jpegFileName('photo'));
      return (await request(URL_BASE, { method: 'POST', body: form })).photo as StoredProgressPhoto;
    },
  };
}

const randomHex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export const browserChatEnv: ChatEnv = {
  now: () => Date.now(),
  setTimer: (run, ms) => window.setTimeout(run, ms),
  clearTimer: (timer) => window.clearTimeout(timer as number),
  newId: () => `cm-${randomHex(12)}`,
  releasePhoto: (photo) => URL.revokeObjectURL(photo.previewUrl),
};

export const pickPhotos = (files: File[]): PickedPhoto[] => files.map((file) => ({ key: randomHex(8), file, previewUrl: URL.createObjectURL(file) }));
