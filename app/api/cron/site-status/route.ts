import { NextResponse } from 'next/server';
import { isCronAuthorized } from '../../../lib/push-rules';
import { canUseFirestoreOnServer } from '../../manager/firestore';
import { runSiteStatusCheck } from '../../manager/_site-status-run';

export const runtime = 'nodejs';
export const maxDuration = 60;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// Scheduled 현장 상태 check (GitHub Actions, every 10 minutes: .github/workflows/site-status.yml; spec
// docs/superpowers/specs/2026-12-15-site-status-notifications-design.md), so a 공사 시작일 is acted on even when no console is
// open. Only with Authorization: Bearer <CRON_SECRET>; with no secret configured the route is closed to everyone.
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return json({ error: 'CRON_SECRET이 설정되지 않았습니다.' }, 503);
  if (!isCronAuthorized(request.headers.get('authorization'), secret)) return json({ error: '권한이 없습니다.' }, 401);
  if (!canUseFirestoreOnServer()) return json({ skipped: 'Firestore 설정 없음' });

  try {
    return json(await runSiteStatusCheck());
  } catch (error) {
    console.error('Scheduled site status check failed:', error instanceof Error ? error.message : error);
    return json({ error: '현장 상태를 확인하지 못했습니다.' }, 500);
  }
}
