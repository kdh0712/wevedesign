import { requireManager } from '../_session';
import { getSiteForProgress, isProgressStoreReady } from '../_progress-store';
import { patchOfficeRecordFields } from '../firestore';
import { isVatMode } from '../../../lib/estimate-vat';

export const runtime = 'nodejs';

// POST /api/manager/site-vat { siteId, vatMode } — sets whether the site's customer pays 부가세 on top of the 견적 금액
// ('included') or not ('excluded'); the 실행 내역서's 남은 받을 금액 counts on it (app/lib/estimate-vat.ts, siteVatMode).
// Only this route writes officeSites.vatMode (a protected site field), so a site form never overwrites it.

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (error: string, status: number) => json({ error }, status);

export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['estimates'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return fail('현장 부가세 설정은 Firestore 설정이 필요합니다.', 503);

  try {
    const body = (await request.json().catch(() => null)) as { siteId?: unknown; vatMode?: unknown } | null;
    const siteId = typeof body?.siteId === 'string' ? body.siteId.trim() : '';
    const vatMode = body?.vatMode;
    if (!siteId) return fail('현장 정보가 없습니다.', 400);
    if (!isVatMode(vatMode)) return fail('부가세 별도 또는 포함을 골라 주세요.', 400);

    const site = await getSiteForProgress(siteId);
    if (!site) return fail('현장을 찾을 수 없습니다.', 404);

    await patchOfficeRecordFields('site', siteId, { vatMode });
    return json({ ok: true, vatMode });
  } catch (caught) {
    console.error('현장 부가세 저장 오류', caught instanceof Error ? caught.message : caught);
    return fail('현장 부가세를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.', 500);
  }
}
