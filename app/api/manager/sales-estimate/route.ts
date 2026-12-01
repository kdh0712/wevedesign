import { requireManager } from '../_session';
import { getSiteForProgress, isProgressStoreReady } from '../_progress-store';
import { getFirestoreDocument, patchOfficeRecordFields } from '../firestore';
import { salesEstimateRefusal } from '../../../lib/sales-estimate';

export const runtime = 'nodejs';

// POST /api/manager/sales-estimate { siteId, estimateId } — picks the site's 매출 기준 버전 (app/lib/sales-estimate.ts), the
// estimate version its sales and the dashboard use; an empty estimateId clears the pick (the version order applies again).
// Only this route writes officeSites.salesEstimateId (a protected site field), so a site form never overwrites it.

const SITE_ESTIMATES_COLLECTION = 'siteEstimates';

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status: number) => json({ error }, status);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['estimates', 'sales'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return fail('매출 기준 버전은 Firestore 설정이 필요합니다.', 503);

  try {
    const body = (await request.json().catch(() => null)) as { siteId?: unknown; estimateId?: unknown } | null;
    const siteId = text(body?.siteId);
    const estimateId = text(body?.estimateId);
    if (!siteId) return fail('현장 정보가 없습니다.', 400);

    const site = await getSiteForProgress(siteId);
    if (!site) return fail('현장을 찾을 수 없습니다.', 404);

    if (estimateId) {
      const estimate = await getFirestoreDocument<Record<string, unknown>>(SITE_ESTIMATES_COLLECTION, estimateId);
      const refusal = salesEstimateRefusal(siteId, estimate);
      if (refusal) return fail(refusal, estimate ? 400 : 404);
    }

    await patchOfficeRecordFields('site', siteId, { salesEstimateId: estimateId });
    return json({ ok: true, salesEstimateId: estimateId });
  } catch (caught) {
    console.error('매출 기준 버전 저장 오류', caught instanceof Error ? caught.message : caught);
    return fail('매출 기준 버전을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 500);
  }
}
