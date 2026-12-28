// 홈페이지 공사 안내문: which sites staff turned on and which progress photos they ticked, one record per site. Server
// service account only, like the progress records; the browser never reads or writes this collection itself.
import { LIVE_SITE_MAX_PHOTOS, readGroupBy, readPhotoPicks, type LiveSiteChoice } from '../../lib/live-sites';
import { deleteFirestoreDocument, getFirestoreDocument, queryFirestoreCollectionByField, saveFirestoreDocument } from './firestore';

const LIVE_SITES_COLLECTION = 'homepageLiveSites';

type ChoiceRecord = { _id: string; state?: unknown; groupBy?: unknown; photos?: unknown };

// state is text ('on' / 'off') because the equality query reads text fields.
const toChoice = (record: ChoiceRecord | null): LiveSiteChoice => ({ on: record?.state === 'on', groupBy: readGroupBy(record?.groupBy), photos: readPhotoPicks(record?.photos) });

/** A site nobody touched is off, with no photos. */
export async function readLiveSiteChoice(siteId: string): Promise<LiveSiteChoice> {
  return toChoice(await getFirestoreDocument<ChoiceRecord>(LIVE_SITES_COLLECTION, siteId));
}

/** Only the sites that are on, so a visit never reads the ones turned off long ago. */
export async function listLiveSiteChoices(): Promise<Map<string, LiveSiteChoice>> {
  const rows = await queryFirestoreCollectionByField<ChoiceRecord>(LIVE_SITES_COLLECTION, 'state', 'on');
  return new Map(rows.map((row) => [row._id, toChoice(row)]));
}

/** Turning a site off keeps its ticked photos, so turning it on again brings them back. */
export async function saveLiveSiteChoice(siteId: string, choice: LiveSiteChoice, updatedBy: string): Promise<void> {
  await saveFirestoreDocument(
    LIVE_SITES_COLLECTION,
    { state: choice.on ? 'on' : 'off', groupBy: choice.groupBy, photos: choice.photos.slice(0, LIVE_SITE_MAX_PHOTOS), updatedAt: new Date().toISOString(), updatedBy },
    undefined,
    siteId,
  );
}

export async function deleteLiveSiteChoice(siteId: string): Promise<void> {
  await deleteFirestoreDocument(LIVE_SITES_COLLECTION, siteId);
}
