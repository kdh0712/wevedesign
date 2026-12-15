// The office's shared 알림 (spec docs/superpowers/specs/2026-12-15-site-status-notifications-design.md): one Firestore
// document per notification, its id fixed by kind, site and date, so making one twice is harmless. Firestore only, read and
// written with the server's service account; this collection is not tracked by the office change markers.
import { FirestoreConflictError } from './_firestore-rest';
import { deleteFirestoreDocument, getFirestoreDocument, listFirestoreCollection, patchFirestoreFields, queryFirestoreCollectionByField } from './firestore';
import { toSiteNotification, type SiteNotification } from '../../lib/site-status-alerts';

export const NOTIFICATIONS_COLLECTION = 'managerNotifications';

// A field set to null is cleared (a reopened question drops its 아직이에요 answer).
export type SiteNotificationFields = { [K in keyof SiteNotification]?: SiteNotification[K] | null };

export async function listSiteNotifications(): Promise<SiteNotification[]> {
  const rows = await listFirestoreCollection<Record<string, unknown>>(NOTIFICATIONS_COLLECTION);
  return rows.map(toSiteNotification).filter((item): item is SiteNotification => item !== null);
}

// Only the ones nobody has handled (the bell's 30-second check): a query reads just those, not the 30 days of handled ones.
export async function listOpenSiteNotifications(): Promise<SiteNotification[]> {
  const rows = await queryFirestoreCollectionByField<Record<string, unknown>>(NOTIFICATIONS_COLLECTION, 'state', 'open');
  return rows.map(toSiteNotification).filter((item): item is SiteNotification => item !== null);
}

export async function getSiteNotification(id: string): Promise<SiteNotification | null> {
  const record = await getFirestoreDocument<Record<string, unknown>>(NOTIFICATIONS_COLLECTION, id);
  return record ? toSiteNotification(record) : null;
}

// False when it already existed: the run that made it first wins, and nothing is overwritten.
export async function createSiteNotification(notification: SiteNotification): Promise<boolean> {
  const { id, ...fields } = notification;
  try {
    await patchFirestoreFields(NOTIFICATIONS_COLLECTION, id, fields, { precondition: { exists: false } });
    return true;
  } catch (error) {
    if (error instanceof FirestoreConflictError) return false;
    throw error;
  }
}

export async function updateSiteNotification(id: string, fields: SiteNotificationFields): Promise<void> {
  await patchFirestoreFields(NOTIFICATIONS_COLLECTION, id, fields, { precondition: { exists: true } });
}

export async function deleteSiteNotification(id: string): Promise<void> {
  await deleteFirestoreDocument(NOTIFICATIONS_COLLECTION, id);
}
