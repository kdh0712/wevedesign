import { answerWithin, createChatStore, personId, type ChatTotals, type ChatViewer } from './_site-chat-core';
import type { ManagerSession } from './_session';
import {
  commitFirestoreWrites,
  getFirestoreDocuments,
  listFirestoreCollection,
  queryFirestoreOrdered,
  runFirestoreTransaction,
} from './firestore';

// 현장 대화방 on the real Firestore (rules and shapes in _site-chat-core.ts). Read and written with the server service account
// only: no Firestore rule may let a browser reach siteChatIndex, siteChatRooms (with messages) or siteChatPeople.
export const chatStore = createChatStore({
  get: (paths) => getFirestoreDocuments(paths),
  list: ([collection]) => listFirestoreCollection(collection),
  query: queryFirestoreOrdered,
  commit: (writes) => commitFirestoreWrites(writes),
  transaction: runFirestoreTransaction,
});

// Who acts always comes from the signed session.
export const chatViewer = (session: Pick<ManagerSession, 'src' | 'sub' | 'name' | 'loginId' | 'role'>): ChatViewer => ({
  person: personId(session.src, session.sub),
  name: (session.name || session.loginId).slice(0, 80),
  role: session.role,
});

const logged = (what: string, error: unknown) => console.error(what, error instanceof Error ? error.message : error);

const TOTALS_WAIT_MS = 3000;

// The unread total for the header bell's request. null when it cannot be read in time: the 알림 list must still come.
export async function chatTotalsFor(session: ManagerSession): Promise<ChatTotals | null> {
  try {
    return await answerWithin(TOTALS_WAIT_MS, chatStore.totals(chatViewer(session)));
  } catch (error) {
    logged('Site chat totals failed:', error);
    return null;
  }
}

// After a site was renamed, moved to the 휴지통 or brought back. The site change is already saved, so a failure is only logged;
// opening the room puts it right.
export async function syncChatWithSite(siteId: string, state: { title?: string; hidden?: boolean }): Promise<void> {
  try {
    await chatStore.setSiteState(siteId, state);
  } catch (error) {
    logged('Site chat was not told about a site change:', error);
  }
}

// Part of deleting a site for good. It throws like the other parts, so the site stays in the 휴지통 and can be deleted again.
export const deleteChatOfSite = chatStore.deleteRoom;
