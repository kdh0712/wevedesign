import { scheduleSmsLogFromRecord, scheduleSmsVendorField, type ScheduleSmsLog, type ScheduleSmsSettings, type ScheduleSmsVendorLog } from '../../lib/schedule-sms';
import { canUseFirestoreOnServer, getFirestoreDocument, officeFirestoreCollections, patchFirestoreFields, shouldUseFirestoreErp } from './firestore';
import type { StoredScheduleVendor } from './_schedule-sms-send';

// 공정 일정 문자 send log: Firestore `scheduleSmsLogs`, one document per site (_id = siteId), read and written by the server
// service account only. Sites and vendors are read the same way, so the browser never supplies a receiver or an address.
export const SCHEDULE_SMS_COLLECTION = 'scheduleSmsLogs';

// The office records live in Firestore only in Firestore mode; the Sanity data source has nothing to read here.
export const isScheduleSmsStoreReady = () => canUseFirestoreOnServer() && shouldUseFirestoreErp();

export async function readScheduleSmsLog(siteId: string): Promise<ScheduleSmsLog> {
  return scheduleSmsLogFromRecord(await getFirestoreDocument<Record<string, unknown>>(SCHEDULE_SMS_COLLECTION, siteId));
}

// A masked write of only this send's fields (the settings and the vendors it sent to); the document is created when missing.
export async function writeScheduleSmsLog(
  siteId: string,
  update: { settings?: ScheduleSmsSettings & { updatedBy: string }; vendors: Record<string, ScheduleSmsVendorLog> },
) {
  const updatedAt = new Date().toISOString();
  const fields: Record<string, unknown> = { _id: siteId, siteId, updatedAt };
  if (update.settings) fields.settings = { ...update.settings, updatedAt };
  for (const [vendorId, log] of Object.entries(update.vendors)) fields[scheduleSmsVendorField(vendorId)] = log;
  await patchFirestoreFields(SCHEDULE_SMS_COLLECTION, siteId, fields);
}

// A site in the 휴지통 counts as missing.
export async function readScheduleSmsSite(siteId: string): Promise<{ address: string; title: string } | null> {
  const site = await getFirestoreDocument<{ address?: unknown; title?: unknown; deletedAt?: unknown }>(officeFirestoreCollections.site, siteId);
  if (!site || site.deletedAt) return null;
  return { address: typeof site.address === 'string' ? site.address : '', title: typeof site.title === 'string' ? site.title : '' };
}

export async function readScheduleSmsVendor(vendorId: string): Promise<StoredScheduleVendor | null> {
  return getFirestoreDocument<StoredScheduleVendor & Record<string, unknown>>(officeFirestoreCollections.vendor, vendorId);
}
