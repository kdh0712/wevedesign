import { NextResponse, after } from 'next/server';
import {
  ALL_ROOM,
  ALL_ROOM_TITLE,
  isChatMessageId,
  isChatRoomId,
  parseChatAction,
  type ChatMessage,
  type ChatMessageView,
} from '../../../lib/site-chat';
import { MOBILE_STORE_MISSING } from '../_mobile-devices';
import { deleteChatPhotos, isProgressPhotoStoreConfigured, signChatPhotos, uploadChatPhoto } from '../_progress-photo-storage';
import { PHOTO_STORE_MISSING_MESSAGE, PHOTO_STORE_PERMISSION_MESSAGE, isStoragePermissionError, storageErrorSummary } from '../_progress-photos';
import { checkPhotoUpload, parsePhotoSize } from '../_progress-request';
import { isProgressStoreReady } from '../_progress-store';
import { notifyChatMessage, notifyTodoAssigned } from '../_push';
import { requireManager } from '../_session';
import { chatStore, chatViewer } from '../_site-chat';
import { ChatError, ROOM_CLOSED } from '../_site-chat-core';
import { newSiteNoteId } from '../_site-notes';
import { getFirestoreDocument, officeFirestoreCollections } from '../firestore';

export const runtime = 'nodejs';

// 현장 대화방 (spec docs/superpowers/specs/2026-12-23-site-chat-design.md). Staff only: anyone with the sites permission is in
// every room. Who writes and who reads always comes from the signed session. Message text is never logged.
const LOAD_FAILED = '대화를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
const SAVE_FAILED = '보내지 못했어요. 다시 시도해 주세요.';
const CHANGE_FAILED = '저장하지 못했어요. 다시 시도해 주세요.';
const PHOTO_SAVE_FAILED = '사진을 보내지 못했어요. 다시 시도해 주세요.';
const ROOM_NOT_FOUND = '현장을 찾을 수 없어요. 휴지통에 있거나 삭제된 현장이에요.';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (error: string, status: number) => json({ error }, status);
const str = (value: unknown) => (typeof value === 'string' ? value : '');

// null: 전체 방, which belongs to no site. undefined: there is no such site.
async function siteOf(room: string): Promise<{ title: string; trashed: boolean } | null | undefined> {
  if (room === ALL_ROOM) return null;
  const site = await getFirestoreDocument<Record<string, unknown>>(officeFirestoreCollections.site, room);
  return site ? { title: str(site.title).trim() || '이름 없는 현장', trashed: Boolean(site.deletedAt) } : undefined;
}

// Photos signed in one go. A signing failure is logged; every photo keeps its place with an empty url.
async function withPhotos(messages: ChatMessage[]): Promise<ChatMessageView[]> {
  const photos = messages.flatMap((message) => message.photos);
  const signed = await signChatPhotos(photos).catch((error) => {
    console.error('Chat photo URLs not signed:', storageErrorSummary(error));
    return null;
  });
  let index = 0;
  return messages.map((message) => ({
    ...message,
    photos: message.photos.map((photo) => (signed ? signed[index++] : { id: photo.id, url: '', width: photo.width, height: photo.height })),
  }));
}

export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['sites'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return fail(MOBILE_STORE_MISSING, 503);
  const viewer = chatViewer(access.session);
  const params = new URL(request.url).searchParams;

  try {
    if (params.get('summary') === '1') return json(await chatStore.summary(viewer));

    const room = params.get('room');
    if (!isChatRoomId(room)) return fail('대화방을 골라 주세요.', 400);

    // One message again: its photo addresses last an hour or two.
    if (params.has('message')) {
      const id = params.get('message');
      const message = isChatMessageId(id) ? await chatStore.message(room, id) : null;
      return message ? json({ message: (await withPhotos([message]))[0] }) : fail('메시지를 찾을 수 없어요.', 404);
    }
    if (params.has('before')) {
      const before = Number(params.get('before'));
      if (!Number.isInteger(before) || before < 1) return fail('알 수 없는 요청입니다.', 400);
      const older = await chatStore.olderMessages(room, before);
      return json({ ...older, messages: await withPhotos(older.messages) });
    }

    const site = await siteOf(room);
    if (site === undefined) return fail(ROOM_NOT_FOUND, 404);
    const opened = await chatStore.openRoom(viewer, room, site);
    if (site?.trashed) return fail(ROOM_NOT_FOUND, 404);
    return json({ ...opened, title: site?.title ?? ALL_ROOM_TITLE, messages: await withPhotos(opened.messages) });
  } catch (error) {
    console.error('Site chat load failed:', error instanceof Error ? error.message : error);
    return fail(LOAD_FAILED, 500);
  }
}

export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['sites'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return fail(MOBILE_STORE_MISSING, 503);
  // Photos come one per multipart request (Vercel caps a request near 4.5MB); everything else is JSON.
  if ((request.headers.get('content-type') || '').includes('multipart/form-data')) return uploadPhoto(request);

  const parsed = parseChatAction(await request.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, 400);
  const viewer = chatViewer(access.session);

  try {
    if (parsed.action === 'sync') {
      const answer = await chatStore.sync(viewer, parsed.room, parsed.rev, parsed.read);
      return json({ ...answer, messages: await withPhotos(answer.messages) });
    }
    if (parsed.action === 'mute') {
      await chatStore.mute(viewer, parsed.room, parsed.muted);
      return json({ ok: true });
    }
    if (parsed.action === 'pin') return json({ pin: await chatStore.pin(viewer, parsed.room, parsed.id) });
    if (parsed.action === 'unpin') return json({ pin: await chatStore.unpin(parsed.room, parsed.id) });
    if (parsed.action === 'keep') {
      const site = await siteOf(parsed.room);
      if (!site || site.trashed) return fail(ROOM_NOT_FOUND, 409);
      const { id, kind, text, assignee } = parsed;
      const { loginId, name, role } = access.session;
      const kept = await chatStore.keep(viewer, parsed.room, { id, noteId: newSiteNoteId(), kind, text, assignee, author: { loginId, name, role } });
      after(() => notifyTodoAssigned({ noteId: kept.note.id, siteTitle: site.title, by: viewer.person, byName: viewer.name, assignee, text }));
      return json({ message: (await withPhotos([kept.message]))[0] });
    }
    if (parsed.action === 'delete') {
      const { photos } = await chatStore.remove(viewer, parsed.room, parsed.id);
      // The message is erased first; a photo that cannot be deleted is only logged.
      if (photos.length) after(() => deleteChatPhotos(photos));
      return json({ ok: true });
    }

    const site = await siteOf(parsed.room);
    if (site === undefined || site?.trashed) return fail(ROOM_CLOSED, 409);
    const { id, text, photos } = parsed;
    const roomTitle = site?.title ?? ALL_ROOM_TITLE;
    const sent = await chatStore.send(viewer, parsed.room, { id, text, photos }, roomTitle);
    // After the answer, and once: a message sent again after a lost answer has already sounded.
    if (!sent.already) {
      after(() => notifyChatMessage({ roomId: parsed.room, roomTitle, by: viewer.person, byName: viewer.name, text, photoCount: photos.length }));
    }
    return json({ message: (await withPhotos([sent.message]))[0] });
  } catch (error) {
    if (error instanceof ChatError) return fail(error.message, error.status);
    console.error(`Site chat ${parsed.action} failed:`, error instanceof Error ? error.message : error);
    return fail(parsed.action === 'send' ? SAVE_FAILED : CHANGE_FAILED, 500);
  }
}

async function uploadPhoto(request: Request) {
  // Before the body is read: without a store the photo has nowhere to go.
  if (!isProgressPhotoStoreConfigured()) return fail(PHOTO_STORE_MISSING_MESSAGE, 503);
  const form = await request.formData().catch(() => null);
  if (!form) return fail('요청 형식이 올바르지 않습니다.', 400);
  if (form.get('action') !== 'uploadPhoto') return fail('알 수 없는 요청입니다.', 400);

  const room = form.get('room');
  const file = form.get('file');
  if (!isChatRoomId(room)) return fail('대화방을 골라 주세요.', 400);
  if (!(file instanceof File)) return fail('사진 파일이 없습니다.', 400);
  const check = checkPhotoUpload(file.type, file.size);
  if (!check.ok) return fail(check.error, check.status);
  // The browser measured the photo when it shrank it; the server does not read images.
  const size = parsePhotoSize(form.get('width'), form.get('height'));
  if (!size) return fail('사진 크기 정보가 올바르지 않습니다. 다시 골라 주세요.', 400);

  // Looked up before the upload, so a closed room never leaves a stray photo behind.
  try {
    const site = await siteOf(room);
    if (site === undefined || site?.trashed) return fail(ROOM_CLOSED, 409);
  } catch (error) {
    console.error('Chat photo site check failed:', error instanceof Error ? error.message : error);
    return fail(PHOTO_SAVE_FAILED, 500);
  }

  // Stored under a new random pathname: the file's own name may carry a customer's name and is never used.
  try {
    const stored = await uploadChatPhoto(Buffer.from(await file.arrayBuffer()), file.type);
    // The one answer that carries a pathname: the browser sends the photo back unchanged with its message.
    return json({ photo: { id: stored.id, pathname: stored.pathname, width: size.width, height: size.height } });
  } catch (error) {
    console.error('Chat photo upload to Firebase Storage failed:', storageErrorSummary(error));
    return isStoragePermissionError(error) ? fail(PHOTO_STORE_PERMISSION_MESSAGE, 500) : fail(PHOTO_SAVE_FAILED, 502);
  }
}
