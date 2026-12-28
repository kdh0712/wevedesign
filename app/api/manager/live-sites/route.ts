// 홈페이지 관리 > 공사 안내문. GET: the sites that can be on the homepage, with what each notice would say. GET ?siteId=:
// that site's progress photos to tick. PUT: turns a site on or off and saves its ticked photos.
import { NextResponse } from 'next/server';
import { LIVE_SITE_MAX_PHOTOS, buildLiveSite, liveSiteProblem, readGroupBy, readPhotoPicks } from '../../../lib/live-sites';
import { hasAnyPermission } from '../../../lib/manager-permissions';
import { todayInSeoul } from '../../../lib/site-progress';
import { readSiteSchedules, refreshLiveSites } from '../../live-sites/_data';
import { listLiveSiteChoices, readLiveSiteChoice, saveLiveSiteChoice } from '../_live-sites-store';
import { signProgressUpdatePhotos } from '../_progress-photo-storage';
import { getSiteForProgress, isProgressStoreReady, listProgressUpdates, type ProgressSite } from '../_progress-store';
import { requireManager } from '../_session';
import { getFirestoreDocuments, officeFirestoreCollections, queryFirestoreCollectionByField } from '../firestore';

export const runtime = 'nodejs';

const SITE_FIELDS = ['title', 'status', 'address', 'siteType', 'area', 'deletedAt'];
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status: number) => json({ error }, status);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

// The homepage permission alone would open every site's name and photos, so 현장 관리 is needed as well.
function managerAccess(request: Request) {
  const access = requireManager(request, { anyOf: ['portfolio'] });
  if (access.error) return access;
  if (!hasAnyPermission(access.session, ['sites'])) {
    return { session: null, error: fail('공사 안내문은 홈페이지 관리와 현장 관리 권한이 모두 필요합니다.', 403) };
  }
  if (!isProgressStoreReady()) return { session: null, error: fail('공사 안내문 기능은 Firestore 설정이 필요합니다.', 503) };
  return access;
}

async function siteRow(site: ProgressSite, today: string) {
  const [estimates, choice] = await Promise.all([readSiteSchedules(site._id), readLiveSiteChoice(site._id)]);
  return { siteId: site._id, title: text(site.title) || '이름 없는 현장', status: text(site.status), choice, live: buildLiveSite(site, estimates, today), problem: liveSiteProblem(site) };
}

export async function GET(request: Request) {
  const access = managerAccess(request);
  if (access.error) return access.error;

  try {
    const siteId = text(new URL(request.url).searchParams.get('siteId'));
    if (siteId) {
      if (!(await getSiteForProgress(siteId))) return fail('현장을 찾을 수 없습니다.', 404);
      const signed = await signProgressUpdatePhotos(await listProgressUpdates(siteId));
      return json({
        photosUnavailable: signed.photosUnavailable,
        photos: signed.updates.flatMap((update) =>
          update.photos.filter((photo) => photo.id).map((photo) => ({ updateId: update._id, photoId: photo.id, url: photo.url, date: update.reportDate, width: photo.width, height: photo.height })),
        ),
      });
    }

    const [working, contracted, choices] = await Promise.all([
      queryFirestoreCollectionByField<ProgressSite>(officeFirestoreCollections.site, 'status', '시공중', undefined, SITE_FIELDS),
      queryFirestoreCollectionByField<ProgressSite>(officeFirestoreCollections.site, 'status', '계약', undefined, SITE_FIELDS),
      listLiveSiteChoices(),
    ]);
    const listed = [...working, ...contracted];
    // A site that is on stays in the list after its status changed (완료), so it can be turned off.
    const others = [...choices.keys()].filter((id) => !listed.some((site) => site._id === id));
    const rest = others.length ? await getFirestoreDocuments(others.map((id) => [officeFirestoreCollections.site, id])) : [];
    const today = todayInSeoul();
    const sites = [...listed, ...(rest.filter(Boolean) as ProgressSite[])].filter((site) => !site.deletedAt);
    return json({ sites: await Promise.all(sites.map((site) => siteRow(site, today))) });
  } catch (error) {
    console.error('Live sites load failed:', error);
    return fail('현장 목록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.', 500);
  }
}

export async function PUT(request: Request) {
  const access = managerAccess(request);
  if (access.error) return access.error;

  try {
    const body = (await request.json().catch(() => null)) as { siteId?: unknown; on?: unknown; groupBy?: unknown; photos?: unknown } | null;
    const siteId = text(body?.siteId);
    if (!body || !siteId || typeof body.on !== 'boolean') return fail('요청 형식이 올바르지 않습니다.', 400);
    if (Array.isArray(body.photos) && body.photos.length > LIVE_SITE_MAX_PHOTOS) return fail(`사진은 ${LIVE_SITE_MAX_PHOTOS}장까지 고를 수 있습니다.`, 400);
    const site = await getSiteForProgress(siteId);
    if (!site) return fail('현장을 찾을 수 없습니다.', 404);
    const problem = body.on ? liveSiteProblem(site) : '';
    if (problem) return fail(problem, 400);

    await saveLiveSiteChoice(siteId, { on: body.on, groupBy: readGroupBy(body.groupBy), photos: readPhotoPicks(body.photos) }, access.session.name);
    refreshLiveSites();
    return json({ site: await siteRow(site, todayInSeoul()) });
  } catch (error) {
    console.error('Live site save failed:', error);
    return fail('저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 500);
  }
}
