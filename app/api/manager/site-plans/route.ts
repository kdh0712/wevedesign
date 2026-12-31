import { NextResponse, after } from 'next/server';
import { isOfficeRecordId } from '../../../lib/mobile-overview';
import { siteAcceptsNotes } from '../../../lib/site-notes';
import { cleanPlanName, isPlanId, parsePlanDelete, toSitePlan, type SitePlan, type SitePlanView } from '../../../lib/site-plans';
import { MOBILE_STORE_MISSING } from '../_mobile-devices';
import { deletePlanPhotos, isProgressPhotoStoreConfigured, signPlanPhotos, uploadPlanPhoto } from '../_progress-photo-storage';
import { PHOTO_STORE_MISSING_MESSAGE, PHOTO_STORE_PERMISSION_MESSAGE, isStoragePermissionError, storageErrorSummary } from '../_progress-photos';
import { checkPhotoUpload, parsePhotoSize } from '../_progress-request';
import { isProgressStoreReady } from '../_progress-store';
import { requireManager } from '../_session';
import { createPlanRecord, deletePlanRecord, getPlanRecord, listPlanRecordsOfSite } from '../_site-plans';
import { addSitePlan, removeSitePlan } from '../_site-plans-core';
import { getFirestoreDocument, isFirestoreConflictError, officeFirestoreCollections } from '../firestore';

export const runtime = 'nodejs';

// 도면 그림 (spec docs/superpowers/specs/2026-12-31-site-floor-plans-design.md): the floor plans staff found and kept with a
// site. Anyone who works with sites or estimates sees, adds and deletes them; the writer comes from the signed session.
// They never reach a customer page.
const LOAD_FAILED = '도면을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
const SAVE_FAILED = '도면을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.';
const DELETE_FAILED = '도면을 지우지 못했어요. 잠시 후 다시 시도해 주세요.';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (error: string, status: number) => json({ error }, status);

// Signed in one go. When signing fails it is logged and every plan keeps its place with an empty url.
async function signPlans(plans: SitePlan[]): Promise<SitePlanView[]> {
  let signed: Awaited<ReturnType<typeof signPlanPhotos>> | null = null;
  try {
    signed = await signPlanPhotos(plans.map((plan) => plan.photo));
  } catch (error) {
    console.error('Site plan URLs not signed:', storageErrorSummary(error));
  }
  return plans.map((plan, index) => ({
    ...plan,
    photo: signed ? signed[index] : { id: plan.photo.id, url: '', width: plan.photo.width, height: plan.photo.height },
  }));
}

export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['sites', 'estimates'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return fail(MOBILE_STORE_MISSING, 503);

  const siteId = new URL(request.url).searchParams.get('siteId');
  if (!isOfficeRecordId(siteId)) return fail('현장을 골라 주세요.', 400);
  try {
    const records = await listPlanRecordsOfSite(siteId);
    const plans = records
      .flatMap((record) => toSitePlan(record) ?? [])
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return json({ plans: await signPlans(plans) });
  } catch (error) {
    console.error('Site plans load failed:', error);
    return fail(LOAD_FAILED, 500);
  }
}

export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['sites', 'estimates'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return fail(MOBILE_STORE_MISSING, 503);
  const { loginId, name } = access.session;

  // A new plan is one multipart request with its picture; a delete is JSON.
  if ((request.headers.get('content-type') || '').includes('multipart/form-data')) return addPlan(request, { loginId, name });

  const parsed = parsePlanDelete(await request.json().catch(() => null));
  if (!parsed.ok) return fail(parsed.error, 400);
  try {
    const { pathnames } = await removeSitePlan(parsed.id, { getRecord: getPlanRecord, deleteRecord: deletePlanRecord });
    if (pathnames.length) after(() => deletePlanPhotos(pathnames));
    return json({ ok: true });
  } catch (error) {
    console.error('Site plan delete failed:', error);
    return fail(DELETE_FAILED, 500);
  }
}

async function addPlan(request: Request, author: { loginId: string; name: string }) {
  // Before the body is read: without a store the picture has nowhere to go.
  if (!isProgressPhotoStoreConfigured()) return fail(PHOTO_STORE_MISSING_MESSAGE, 503);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail('요청 형식이 올바르지 않습니다.', 400);
  }
  if (form.get('action') !== 'add') return fail('알 수 없는 요청입니다.', 400);
  const id = form.get('id');
  const siteId = form.get('siteId');
  const file = form.get('file');
  if (!isPlanId(id)) return fail('요청 형식이 올바르지 않습니다.', 400);
  if (!isOfficeRecordId(siteId)) return fail('현장을 골라 주세요.', 400);
  if (!(file instanceof File)) return fail('도면 그림이 없어요.', 400);
  const check = checkPhotoUpload(file.type, file.size);
  if (!check.ok) return fail(check.error, check.status);
  // The browser measured the picture when it shrank it; the server does not read images.
  const size = parsePhotoSize(form.get('width'), form.get('height'));
  if (!size) return fail('그림 크기 정보가 올바르지 않아요. 다시 넣어 주세요.', 400);

  try {
    const result = await addSitePlan(
      { id, siteId, name: cleanPlanName(form.get('name')), ...size },
      {
        isLiveSite: async (site) => siteAcceptsNotes(await getFirestoreDocument<Record<string, unknown>>(officeFirestoreCollections.site, site)),
        countPlans: async (site) => (await listPlanRecordsOfSite(site)).length,
        getRecord: getPlanRecord,
        upload: async () => uploadPlanPhoto(Buffer.from(await file.arrayBuffer()), file.type),
        createRecord: (input) => createPlanRecord(input, author, new Date().toISOString()),
        deleteRecord: deletePlanRecord,
        deletePhoto: (pathname) => deletePlanPhotos([pathname]),
        isConflict: isFirestoreConflictError,
      },
    );
    if (!result.ok) return fail(result.error, result.status);
    return json({ plan: (await signPlans([result.plan]))[0] });
  } catch (error) {
    // Only a summary: a Storage error object can carry the service account's access token.
    console.error('Site plan save failed:', storageErrorSummary(error));
    return isStoragePermissionError(error) ? fail(PHOTO_STORE_PERMISSION_MESSAGE, 500) : fail(SAVE_FAILED, 500);
  }
}
