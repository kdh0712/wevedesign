import { MAX_PLANS_PER_SITE, isPlanPhotoPathname, toSitePlan, type SitePlan } from '../../lib/site-plans.ts';
import type { StoredProgressPhoto } from '../../lib/site-progress.ts';

// 도면 그림: the order of the steps, with Firestore and Storage passed in so tests run on fakes. The route wires the real ones.

type Row = Record<string, unknown>;
type Refused = { ok: false; status: 404 | 409; error: string };

export async function addSitePlan(
  input: { siteId: string; name: string; width: number; height: number },
  deps: {
    isLiveSite: (siteId: string) => Promise<boolean>;
    countPlans: (siteId: string) => Promise<number>;
    upload: () => Promise<{ id: string; pathname: string }>;
    createRecord: (input: { id: string; siteId: string; name: string; photo: StoredProgressPhoto }) => Promise<Row>;
    deleteRecord: (id: string) => Promise<void>;
    deletePhoto: (pathname: string) => Promise<void>;
    newId: () => string;
  },
): Promise<{ ok: true; plan: SitePlan } | Refused> {
  // Both looked up before the upload, so a refused plan leaves no picture behind.
  if (!(await deps.isLiveSite(input.siteId))) return { ok: false, status: 404, error: '현장을 찾을 수 없어요.' };
  if ((await deps.countPlans(input.siteId)) >= MAX_PLANS_PER_SITE) {
    return { ok: false, status: 409, error: `도면은 한 현장에 ${MAX_PLANS_PER_SITE}장까지 넣을 수 있어요. 안 쓰는 도면을 지우고 다시 넣어 주세요.` };
  }

  const stored = await deps.upload();
  const id = deps.newId();
  try {
    const record = await deps.createRecord({
      id,
      siteId: input.siteId,
      name: input.name,
      photo: { id: stored.id, pathname: stored.pathname, width: input.width, height: input.height },
    });
    const plan = toSitePlan(record);
    if (!plan) throw new Error('Saved site plan could not be read back.');
    return { ok: true, plan };
  } catch (error) {
    // The write may have landed although its answer was lost. Only once the record is surely gone may its picture go.
    const recordGone = await deps.deleteRecord(id).then(() => true, () => false);
    if (recordGone) await deps.deletePhoto(stored.pathname);
    throw error;
  }
}

// The record goes first; the caller removes the picture after the answer. A plan already gone counts as deleted.
export async function removeSitePlan(
  id: string,
  deps: { getRecord: (id: string) => Promise<Row | null>; deleteRecord: (id: string) => Promise<void> },
): Promise<{ ok: true; pathnames: string[] }> {
  const record = await deps.getRecord(id);
  if (!record) return { ok: true, pathnames: [] };
  await deps.deleteRecord(id);
  return { ok: true, pathnames: planPhotoPathnames(record) };
}

export function planPhotoPathnames(record: Row): string[] {
  const pathname = typeof record.photo === 'object' && record.photo !== null ? (record.photo as Row).pathname : '';
  return isPlanPhotoPathname(pathname) ? [pathname] : [];
}
