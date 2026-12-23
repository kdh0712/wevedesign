import { NextResponse } from 'next/server';
import { hasAnyPermission } from '../../../lib/manager-permissions';
import { parsePushAction, PUSH_TOPIC_PERMISSION, testPushMessage } from '../../../lib/push-rules';
import { deviceRefreshDecision } from '../_mobile-device-rules';
import { getMobileDevice, MOBILE_STORE_MISSING } from '../_mobile-devices';
import { isProgressStoreReady } from '../_progress-store';
import { sendPushToDevice, webPushConfig } from '../_push';
import { getPushTopics, removePushTopic, savePushSubscription } from '../_push-subscriptions';
import { requireManager } from '../_session';
import { resolveSessionKey } from '../_token';

export const runtime = 'nodejs';

// 새 상담 and 대화 알림 on a phone (specs 2026-10-21 staff push §2–3, 2026-12-23 site chat 'Alerts'). Each kind needs its own
// permission (PUSH_TOPIC_PERMISSION), and every change names the phone login it belongs to: the server checks that device and that it is this person's.
const NOT_CONFIGURED = '알림 기능이 아직 설정되지 않았어요.';
const DEVICE_REFUSED = '이 휴대폰 로그인을 확인하지 못했어요. 다시 로그인해 주세요.';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['consultations', 'sites'] });
  if (access.error) return access.error;
  const config = webPushConfig();
  return json({ configured: Boolean(config), publicKey: config?.publicKey || '' });
}

export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['consultations', 'sites'] });
  if (access.error) return access.error;
  if (!isProgressStoreReady()) return json({ error: MOBILE_STORE_MISSING }, 503);
  const key = resolveSessionKey();
  if (!key) return json({ error: DEVICE_REFUSED }, 500);

  const parsed = parsePushAction(await request.json().catch(() => null));
  if (!parsed.ok) return json({ error: parsed.error }, 400);
  if (!hasAnyPermission(access.session, [PUSH_TOPIC_PERMISSION[parsed.topic]])) return json({ error: '이 알림을 받을 권한이 없어요.' }, 403);

  try {
    const device = await getMobileDevice(parsed.deviceId);
    if (!device || !deviceRefreshDecision(device, parsed.deviceToken, Date.now(), key).ok || device.userId !== access.session.sub) {
      return json({ error: DEVICE_REFUSED }, 403);
    }

    // subscribed: the kind asked about. topics: both, so the phone keeps its browser subscription while one is still on.
    if (parsed.action === 'status') {
      const topics = await getPushTopics(device._id);
      return json({ subscribed: topics[parsed.topic], topics });
    }
    if (parsed.action === 'unsubscribe') return json({ ok: true, topics: await removePushTopic(device._id, parsed.topic) });
    if (!webPushConfig()) return json({ error: NOT_CONFIGURED }, 503);
    if (parsed.action === 'subscribe') {
      await savePushSubscription(device, parsed.subscription, parsed.topic, new Date().toISOString());
      return json({ ok: true });
    }
    return json({ result: await sendPushToDevice(device._id, testPushMessage(parsed.topic)) });
  } catch (error) {
    console.error(`Push ${parsed.action} failed:`, error instanceof Error ? error.message : error);
    return json({ error: '알림 설정을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.' }, 500);
  }
}
