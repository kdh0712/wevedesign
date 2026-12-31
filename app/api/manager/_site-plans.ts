import { randomBytes } from 'node:crypto';
import { SITE_PLANS_COLLECTION, newPlanRecord } from '../../lib/site-plans';
import type { StoredProgressPhoto } from '../../lib/site-progress';
import { deleteFirestoreDocument, getFirestoreDocument, patchFirestoreFields, queryFirestoreCollectionByField } from './firestore';
import { planPhotoPathnames } from './_site-plans-core';

// 도면 그림 in Firestore (rules in app/lib/site-plans.ts): one document per picture, read and written with the server service
// account only; the Firestore security rules keep every browser out of this collection, as with siteReceipts.

type Row = Record<string, unknown>;

export const newPlanId = () => `pl-${randomBytes(12).toString('hex')}`;

export async function createPlanRecord(
  input: { id: string; siteId: string; name: string; photo: StoredProgressPhoto },
  author: { loginId: string; name: string },
  nowIso: string,
): Promise<Row> {
  return patchFirestoreFields<Row>(SITE_PLANS_COLLECTION, input.id, newPlanRecord(input, author, nowIso), { precondition: { exists: false } });
}

export const getPlanRecord = (id: string): Promise<Row | null> => getFirestoreDocument<Row>(SITE_PLANS_COLLECTION, id);

export async function deletePlanRecord(id: string): Promise<void> {
  await deleteFirestoreDocument(SITE_PLANS_COLLECTION, id);
}

export const listPlanRecordsOfSite = (siteId: string): Promise<Row[]> => queryFirestoreCollectionByField<Row>(SITE_PLANS_COLLECTION, 'siteId', siteId);

// A permanently deleted site takes its plans with it. Returns their pathnames for the caller to remove.
export async function deletePlansOfSite(siteId: string): Promise<string[]> {
  const records = await listPlanRecordsOfSite(siteId);
  for (const record of records) await deletePlanRecord(String(record._id));
  return records.flatMap(planPhotoPathnames);
}
