// The sites on the homepage's 공사 안내문, read from the office records with the server service account and cut down to what
// app/lib/live-sites.ts allows out. Server only.
import { revalidateTag, unstable_cache } from 'next/cache';
import { buildLiveSite, chosenPhotos, sortLiveSites, type ChosenPhoto, type LiveSite } from '../../lib/live-sites';
import { activeEstimates } from '../../lib/site-estimate-trash';
import { todayInSeoul } from '../../lib/site-progress';
import { listLiveSiteChoices } from '../manager/_live-sites-store';
import { getProgressUpdatesByIds, isProgressStoreReady } from '../manager/_progress-store';
import { getFirestoreDocuments, officeFirestoreCollections, queryFirestoreCollectionByField } from '../manager/firestore';

const CACHE_TAG = 'live-sites';
// The office records are read again at most this often (and at once after a save in the manager, and when the day changes),
// however many people visit: every read of them is counted by Firestore.
const CACHE_SECONDS = 600;
const ESTIMATE_FIELDS = ['siteId', 'versionType', 'updatedAt', 'createdAt', 'scheduleJson', 'holidaysJson', 'deletedAt'];

/** With the photos' pathnames in the private bucket: never sent to a browser. */
type LiveSiteOnServer = Omit<LiveSite, 'photos'> & { photos: ChosenPhoto[] };

export async function readSiteSchedules(siteId: string): Promise<Array<Record<string, unknown>>> {
  return activeEstimates(await queryFirestoreCollectionByField<Record<string, unknown>>('siteEstimates', 'siteId', siteId, undefined, ESTIMATE_FIELDS));
}

async function readLiveSites(today: string): Promise<LiveSiteOnServer[]> {
  const choices = [...(await listLiveSiteChoices())];
  if (!choices.length) return [];
  const sites = await getFirestoreDocuments(choices.map(([siteId]) => [officeFirestoreCollections.site, siteId]));
  const shown = await Promise.all(
    choices.map(async ([siteId, choice], index) => {
      // Skips the other reads for a site that cannot be shown (trashed, another status, no 시·군 in its address).
      if (!buildLiveSite(sites[index], [], today)) return null;
      const [estimates, updates] = await Promise.all([
        readSiteSchedules(siteId),
        getProgressUpdatesByIds([...new Set(choice.photos.map((photo) => photo.updateId))]),
      ]);
      const live = buildLiveSite(sites[index], estimates, today);
      return live && { ...live, photos: chosenPhotos(siteId, choice, updates) };
    }),
  );
  // key is only the place in the row: the site's own id stays on the server.
  return sortLiveSites(shown.filter((site) => site !== null)).map((site, index) => ({ ...site, key: `live-${index + 1}` }));
}

const cachedLiveSites = unstable_cache(readLiveSites, ['live-sites'], { revalidate: CACHE_SECONDS, tags: [CACHE_TAG] });

// Never throws: when the office records cannot be read the homepage simply shows no 공사 안내문.
async function liveSitesOnServer(): Promise<LiveSiteOnServer[]> {
  if (!isProgressStoreReady()) return [];
  try {
    return await cachedLiveSites(todayInSeoul());
  } catch (error) {
    console.error('Could not load the live sites for the homepage:', error instanceof Error ? error.message : error);
    return [];
  }
}

/** What the public pages and /api/portfolio send. */
export async function getLiveSites(): Promise<LiveSite[]> {
  return (await liveSitesOnServer()).map((site) => ({
    ...site,
    photos: site.photos.map(({ id, date, width, height, group }) => ({ id, date, width, height, group })),
  }));
}

/** A photo that is on the homepage right now, or null: any other id finds nothing, even that of a real progress photo. */
export async function findLiveSitePhoto(id: string): Promise<ChosenPhoto | null> {
  return (await liveSitesOnServer()).flatMap((site) => site.photos).find((photo) => photo.id === id) || null;
}

/** After a save in the manager: the next visit reads the records again. */
export function refreshLiveSites() {
  revalidateTag(CACHE_TAG, { expire: 0 });
}
