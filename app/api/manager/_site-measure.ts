import {
  measureRecord,
  SITE_MEASURES_COLLECTION,
  toSiteMeasureView,
  type MeasureAuthor,
  type MeasurePlan,
  type SiteMeasureView,
} from '../../lib/site-measure';
import { deleteFirestoreDocument, getFirestoreDocumentWithVersion, patchFirestoreFieldsWithVersion } from './firestore';

// 실측 도면 in Firestore (rules in app/lib/site-measure.ts): one document per site, its id the site id. Read and written with
// the server service account only; the Firestore security rules keep every browser out, as with siteNotes.

export async function getSiteMeasure(siteId: string): Promise<SiteMeasureView | null> {
  const found = await getFirestoreDocumentWithVersion<Record<string, unknown>>(SITE_MEASURES_COLLECTION, siteId);
  return found ? toSiteMeasureView(found.record, found.updateTime) : null;
}

// version '' creates the plan and fails if someone created one first; otherwise the write lands only on that version.
// Either failure throws FirestoreConflictError and writes nothing.
export async function saveSiteMeasure(
  siteId: string,
  plan: MeasurePlan,
  version: string,
  author: MeasureAuthor,
  nowIso: string,
): Promise<SiteMeasureView> {
  const precondition = version ? { updateTime: version } : { exists: false };
  const saved = await patchFirestoreFieldsWithVersion<Record<string, unknown>>(
    SITE_MEASURES_COLLECTION,
    siteId,
    measureRecord(siteId, plan, author, nowIso),
    { precondition },
  );
  const view = toSiteMeasureView(saved.record, saved.updateTime);
  if (!view || !saved.updateTime) throw new Error('Saved site measure could not be read back.');
  return view;
}

// A permanently deleted site takes its plan with it.
export async function deleteSiteMeasure(siteId: string): Promise<void> {
  await deleteFirestoreDocument(SITE_MEASURES_COLLECTION, siteId);
}
