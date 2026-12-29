// The 원격 지원 requests in Firestore, read and written with the server's service account. Short-lived: the 총괄 관리자's
// list clears the old ones away. This collection is not tracked by the office change markers.
import { FirestoreConflictError } from './_firestore-rest';
import { deleteFirestoreDocument, getFirestoreDocument, getFirestoreDocumentWithVersion, listFirestoreCollection, patchFirestoreFields } from './firestore';
import { accountDocumentId, toRemoteRequest, type RemoteRequestStore } from './_remote-support-core';
import type { RemoteSetupDone, RemoteSetupStore } from './_remote-setup-core';

const COLLECTION = 'managerRemoteRequests';
const SETUP_COLLECTION = 'managerRemoteSetups';

// The last PC number a setup file reported, one document per account.
export const remoteSetupStore: RemoteSetupStore = {
  get: (userId) => getFirestoreDocument<RemoteSetupDone>(SETUP_COLLECTION, accountDocumentId(userId)),
  put: async (done) => void (await patchFirestoreFields(SETUP_COLLECTION, accountDocumentId(done.userId), { ...done })),
};

export const remoteRequestStore: RemoteRequestStore = {
  list: async () => (await listFirestoreCollection<Record<string, unknown>>(COLLECTION)).flatMap((record) => toRemoteRequest(record) ?? []),
  get: async (id) => {
    const record = await getFirestoreDocument<Record<string, unknown>>(COLLECTION, id);
    return record && toRemoteRequest(record);
  },
  // Every field is written every time, so this replaces the document.
  put: async (request) => void (await patchFirestoreFields(COLLECTION, request.id, { ...request })),
  touch: async (id, fields) => {
    try {
      await patchFirestoreFields(COLLECTION, id, { ...fields }, { precondition: { exists: true } });
      return true;
    } catch (error) {
      if (error instanceof FirestoreConflictError) return false;
      throw error;
    }
  },
  remove: (id) => deleteFirestoreDocument(COLLECTION, id),
  // Deletes only the version just read; losing to a newer request (FirestoreConflictError) is what the caller wants.
  removeUntouched: async (id, touchedAt) => {
    const stored = await getFirestoreDocumentWithVersion<Record<string, unknown>>(COLLECTION, id);
    if (stored?.record.touchedAt === touchedAt) await deleteFirestoreDocument(COLLECTION, id, undefined, { precondition: { updateTime: stored.updateTime } });
  },
};
