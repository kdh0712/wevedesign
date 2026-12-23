import { NextResponse, type NextRequest } from 'next/server';
import {
  findSiteByProgressCode,
  isProgressStoreReady,
  listProgressUpdates,
  markProgressUpdateSeen,
  resolveCustomerPhone,
  saveSiteProgressFields,
  type ProgressSite,
} from '../../../api/manager/_progress-store';
import { resolveProgressKey } from '../../../api/progress/_access';
import { recordProgressSeen, type SeenStore } from '../../../api/progress/_seen';

export const runtime = 'nodejs';

// The customer page says what it is showing (app/lib/progress-seen.tsx). It lives under /progress (not /api) because the
// phone-check cookie is scoped to path /progress. The decision is in _seen.ts.
const store: SeenStore<ProgressSite> = {
  findSiteByCode: findSiteByProgressCode,
  resolvePhone: resolveCustomerPhone,
  listUpdates: listProgressUpdates,
  markSeen: markProgressUpdateSeen,
  writeLastVisit: (siteId, at) => saveSiteProgressFields(siteId, { progressLastVisitAt: at }),
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export async function POST(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const body = await request.json().catch(() => null);
  const result = await recordProgressSeen(isRecord(body) ? { ...body, code } : body, {
    store,
    storeReady: isProgressStoreReady(),
    key: resolveProgressKey(),
    readCookie: (name) => request.cookies.get(name)?.value,
    nowMs: Date.now(),
  });
  return NextResponse.json(result.body, { status: result.status, headers: result.headers });
}
