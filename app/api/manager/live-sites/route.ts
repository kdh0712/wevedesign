// 홈페이지 관리 > 공사 안내문. GET: the sites that can be on the homepage, with what each notice would say and its
// photos. POST (form): stores one photo. PUT: turns a site on or off and saves its photos; the ones taken out are deleted.
import { NextResponse, after } from 'next/server';
import { LIVE_SITE_MAX_PHOTOS, buildLiveSite, liveSiteProblem, readGroupBy, readLiveSiteUploads, type LiveSiteUpload } from '../../../lib/live-sites';
import { hasAnyPermission } from '../../../lib/manager-permissions';
import { todayInSeoul } from '../../../lib/site-progress';
import { readSiteSchedules, refreshLiveSites } from '../../live-sites/_data';
import { listLiveSiteChoices, readLiveSiteChoice, saveLiveSiteChoice } from '../_live-sites-store';
import { deleteLiveSitePhotos, isProgressPhotoStoreConfigured, signLiveSitePhotos, uploadLiveSitePhoto } from '../_progress-photo-storage';
import { PHOTO_STORE_MISSING_MESSAGE, PHOTO_STORE_PERMISSION_MESSAGE, isStoragePermissionError, storageErrorSummary } from '../_progress-photos';
import { checkPhotoUpload, parsePhotoSize } from '../_progress-request';
import { getSiteForProgress, isProgressStoreReady, type ProgressSite } from '../_progress-store';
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

// Each photo with a short-lived URL for the staff screen; '' when it cannot be signed, so the rest of the screen still opens.
async function withUrls(photos: LiveSiteUpload[]) {
  try {
    const signed = await signLiveSitePhotos(photos);
    return photos.map((photo, index) => ({ ...photo, url: signed[index].url }));
  } catch (error) {
    console.error('Live site photo URLs not signed:', storageErrorSummary(error));
    return photos.map((photo) => ({ ...photo, url: '' }));
  }
}

async function siteRow(site: ProgressSite, today: string) {
  const [estimates, choice] = await Promise.all([readSiteSchedules(site._id), readLiveSiteChoice(site._id)]);
  const photos = await withUrls(choice.photos);
  return { siteId: site._id, title: text(site.title) || '이름 없는 현장', status: text(site.status), choice: { ...choice, photos }, live: buildLiveSite(site, estimates, today), problem: liveSiteProblem(site) };
}

export async function GET(request: Request) {
  const access = managerAccess(request);
  if (access.error) return access.error;

  try {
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

export async function POST(request: Request) {
  const access = managerAccess(request);
  if (access.error) return access.error;
  // Before the body is read: without a store the photo has nowhere to go.
  if (!isProgressPhotoStoreConfigured()) return fail(PHOTO_STORE_MISSING_MESSAGE, 503);

  const form = await request.formData().catch(() => null);
  const siteId = text(form?.get('siteId'));
  const file = form?.get('file');
  if (!form || !siteId || !(file instanceof File)) return fail('요청 형식이 올바르지 않습니다.', 400);
  const check = checkPhotoUpload(file.type, file.size);
  if (!check.ok) return fail(check.error, check.status);
  // The browser measured the photo when it shrank it; the server does not read images.
  const size = parsePhotoSize(form.get('width'), form.get('height'));
  if (!size) return fail('사진 크기 정보가 올바르지 않습니다. 사진을 다시 올려 주세요.', 400);

  try {
    // Looked up before the upload, so a wrong site never leaves a stray photo behind.
    if (!(await getSiteForProgress(siteId))) return fail('현장을 찾을 수 없습니다.', 404);
    // Stored under a new random pathname: the file's own name may carry the customer's name and is never used.
    const stored = await uploadLiveSitePhoto(Buffer.from(await file.arrayBuffer()), file.type);
    // Not on the homepage yet: the staff screen sends the photo back with PUT.
    const [photo] = await withUrls([{ ...stored, ...size, room: '', work: '' }]);
    return json({ photo });
  } catch (error) {
    console.error('Live site photo upload failed:', storageErrorSummary(error));
    return isStoragePermissionError(error) ? fail(PHOTO_STORE_PERMISSION_MESSAGE, 500) : fail('사진을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 502);
  }
}

export async function PUT(request: Request) {
  const access = managerAccess(request);
  if (access.error) return access.error;

  try {
    const body = (await request.json().catch(() => null)) as { siteId?: unknown; on?: unknown; groupBy?: unknown; photos?: unknown } | null;
    const siteId = text(body?.siteId);
    if (!body || !siteId || typeof body.on !== 'boolean' || !Array.isArray(body.photos)) return fail('요청 형식이 올바르지 않습니다.', 400);
    if (body.photos.length > LIVE_SITE_MAX_PHOTOS) return fail(`사진은 ${LIVE_SITE_MAX_PHOTOS}장까지 올릴 수 있습니다.`, 400);
    // Refused, not cleaned: a photo missing from the saved list is deleted below.
    const photos = readLiveSiteUploads(body.photos);
    if (photos.length !== body.photos.length) return fail('사진 정보가 올바르지 않습니다. 화면을 새로고침한 뒤 다시 해 주세요.', 400);
    const site = await getSiteForProgress(siteId);
    if (!site) return fail('현장을 찾을 수 없습니다.', 404);
    const problem = body.on ? liveSiteProblem(site) : '';
    if (problem) return fail(problem, 400);

    const before = await readLiveSiteChoice(siteId);
    await saveLiveSiteChoice(siteId, { on: body.on, groupBy: readGroupBy(body.groupBy), photos }, access.session.name);
    refreshLiveSites();
    const removed = before.photos.map((photo) => photo.pathname).filter((pathname) => !photos.some((photo) => photo.pathname === pathname));
    if (removed.length) after(() => deleteLiveSitePhotos(removed));
    return json({ site: await siteRow(site, todayInSeoul()) });
  } catch (error) {
    console.error('Live site save failed:', error);
    return fail('저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 500);
  }
}
