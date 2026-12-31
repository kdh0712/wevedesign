import { canWriteOffice } from '../../../lib/manager-permissions';
import { lookupBuildingArea, parseUnitRequest, type RegisterFailure } from '../_building-register';
import { requireManager } from '../_session';

export const runtime = 'nodejs';

// 평수 찾기 (spec docs/superpowers/specs/2026-12-31-site-address-search-design.md): GET says whether the 건축물대장 key is set,
// POST looks one home up. For accounts that may save a site. The key never leaves the server and is never logged; only the
// lot, 동 and 호 are sent out.

const REGISTER_TIMEOUT_MS = 15_000;

const FAILURES: Record<RegisterFailure, string> = {
  key: '평수 찾기 인증키가 아직 승인되지 않았거나 맞지 않아요. 평수를 직접 넣어 주세요.',
  limit: '오늘 평수를 찾을 수 있는 횟수를 다 썼어요. 평수를 직접 넣어 주세요.',
  down: '건축물대장이 답하지 않아요. 잠시 뒤 다시 누르거나 평수를 직접 넣어 주세요.',
};

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const registerKey = () => process.env.BUILDING_REGISTER_API_KEY?.trim() || '';

function requireSiteEditor(request: Request) {
  const access = requireManager(request);
  if (access.error) return access.error;
  return canWriteOffice(access.session, 'site') ? null : json({ error: '권한이 없습니다.' }, 403);
}

export async function GET(request: Request) {
  return requireSiteEditor(request) ?? json({ ready: Boolean(registerKey()) });
}

export async function POST(request: Request) {
  const refused = requireSiteEditor(request);
  if (refused) return refused;
  const key = registerKey();
  if (!key) return json({ error: '평수 찾기 인증키(BUILDING_REGISTER_API_KEY)가 없어요. 평수를 직접 넣어 주세요.' }, 503);

  const parsed = parseUnitRequest(await request.json().catch(() => null));
  if ('error' in parsed) return json({ error: parsed.error }, 400);

  const result = await lookupBuildingArea(key, parsed.request, fetch, AbortSignal.timeout(REGISTER_TIMEOUT_MS));
  if (!result.ok) {
    console.error('건축물대장 면적 조회 실패', { reason: result.reason, detail: result.detail });
    return json({ error: FAILURES[result.reason] }, 502);
  }
  return json(result);
}
