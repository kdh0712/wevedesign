import { NextResponse } from 'next/server';
import { isMeasureSiteId, parseMeasureSave } from '../../../lib/site-measure';
import { siteAcceptsNotes } from '../../../lib/site-notes';
import { MOBILE_STORE_MISSING } from '../_mobile-devices';
import { isProgressStoreReady } from '../_progress-store';
import { requireManager } from '../_session';
import { getSiteMeasure, saveSiteMeasure } from '../_site-measure';
import { getFirestoreDocument, isFirestoreConflictError, officeFirestoreCollections } from '../firestore';

export const runtime = 'nodejs';

// 실측 도면: the phone site screen draws it, the estimate page shows and exports it. Anyone who works with sites or estimates
// reads and saves it; the writer always comes from the signed session. A save names the version it was opened at, and a
// save on top of someone else's newer one is refused (409) instead of overwriting it.
const SITE_NOT_FOUND = '현장을 찾을 수 없습니다.';
const CONFLICT = '다른 사람이 먼저 도면을 고쳤어요. 최신 도면을 다시 불러온 뒤 고쳐 주세요.';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['sites', 'estimates'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return json({ error: MOBILE_STORE_MISSING }, 503);

  const siteId = new URL(request.url).searchParams.get('siteId');
  if (!isMeasureSiteId(siteId)) return json({ error: '현장을 선택해 주세요.' }, 400);
  try {
    return json({ measure: await getSiteMeasure(siteId) });
  } catch (error) {
    console.error('Site measure load failed:', error);
    return json({ error: '실측 도면을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.' }, 500);
  }
}

export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['sites', 'estimates'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return json({ error: MOBILE_STORE_MISSING }, 503);

  const parsed = parseMeasureSave(await request.json().catch(() => null));
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  const { session } = access;
  try {
    const site = await getFirestoreDocument<Record<string, unknown>>(officeFirestoreCollections.site, parsed.siteId);
    if (!siteAcceptsNotes(site)) return json({ error: SITE_NOT_FOUND }, 404);
    const measure = await saveSiteMeasure(parsed.siteId, parsed.plan, parsed.version, { loginId: session.loginId, name: session.name }, new Date().toISOString());
    return json({ measure });
  } catch (error) {
    if (isFirestoreConflictError(error)) return json({ error: CONFLICT, conflict: true }, 409);
    console.error('Site measure save failed:', error);
    return json({ error: '실측 도면을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' }, 500);
  }
}
