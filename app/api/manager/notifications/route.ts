import { FirestoreConflictError } from '../_firestore-rest';
import { canUseFirestoreOnServer, getFirestoreDocumentWithVersion, officeFirestoreCollections, patchFirestoreFields } from '../firestore';
import { getSiteNotification, listOpenSiteNotifications, listSiteNotifications, updateSiteNotification } from '../_notifications-store';
import { shouldCloseLinkOnSave } from '../_progress-link-rules';
import { saveSiteProgressFields } from '../_progress-store';
import { chatTotalsFor } from '../_site-chat';
import { requireManager } from '../_session';
import { decideNotificationAction, parseNotificationAction, splitNotifications } from '../../../lib/site-status-alerts';
import { todayInSeoul } from '../../../lib/site-progress';

export const runtime = 'nodejs';

// The header bell's 알림 (spec docs/superpowers/specs/2026-12-15-site-status-notifications-design.md): one list the whole
// office shares, so whoever handles a notification handles it for everyone. 고객·현장 permission only, Firestore only.

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

// ?open=1 (the bell's 30-second check): only the open ones, read by a query, as { open, chat }. chat is the 현장 대화방 unread
// total, sent along so the console does not need a request of its own for it; it is left out when it cannot be read.
// Otherwise { open, handled }.
export async function GET(request: Request) {
  const access = requireManager(request, { anyOf: ['sites'] });
  if (access.error) return access.error;
  const openOnly = new URL(request.url).searchParams.get('open') === '1';
  if (!canUseFirestoreOnServer()) return json(openOnly ? { open: [] } : { open: [], handled: [] });
  try {
    if (openOnly) {
      const [open, chat] = await Promise.all([listOpenSiteNotifications(), chatTotalsFor(access.session)]);
      return json({ open: splitNotifications(open, todayInSeoul()).open, ...(chat ? { chat } : {}) });
    }
    return json(splitNotifications(await listSiteNotifications(), todayInSeoul()));
  } catch (error) {
    console.error('Notifications read failed:', error instanceof Error ? error.message : error);
    return json({ error: '알림을 불러오지 못했습니다.' }, 500);
  }
}

// { id, action }: 확인 (ack) on a 공사 시작 notification; 완료로 변경 (complete) or 아직이에요 (later) on a 완료 확인 question.
export async function POST(request: Request) {
  const access = requireManager(request, { anyOf: ['sites'] });
  if (access.error) return access.error;
  if (!canUseFirestoreOnServer()) return json({ error: '알림은 Firestore를 쓸 때만 사용할 수 있습니다.' }, 503);

  const parsed = parseNotificationAction(await request.json().catch(() => null));
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  try {
    const notification = await getSiteNotification(parsed.id);
    if (!notification) return json({ error: '알림을 찾지 못했습니다.' }, 404);

    const siteCollection = officeFirestoreCollections.site;
    const stored = parsed.action === 'complete' ? await getFirestoreDocumentWithVersion<Record<string, unknown>>(siteCollection, notification.siteId) : null;
    // A site in the 휴지통 is not completed from here: it counts as gone.
    const siteStatus = stored && !stored.record.deletedAt && typeof stored.record.status === 'string' ? stored.record.status : null;
    const nowIso = new Date().toISOString();
    const by = (access.session.name || access.session.loginId).slice(0, 80);
    const decision = decideNotificationAction({ notification, action: parsed.action, siteStatus, today: todayInSeoul(), nowIso, by });
    if (!decision.ok) return json({ error: decision.error }, 409);

    if (decision.completeSite && stored) {
      // Only on the version just read, so a save that landed in between is never overwritten.
      await patchFirestoreFields(siteCollection, notification.siteId, { status: '완료', updatedAt: nowIso }, { precondition: { updateTime: stored.updateTime } });
      const wasEnabled = typeof stored.record.progressEnabled === 'boolean' ? stored.record.progressEnabled : undefined;
      // Moving into 완료 closes the customer progress link, as an office save does. The site is already saved, so a
      // failure here is logged and not turned into an error.
      if (shouldCloseLinkOnSave('시공중', '완료', wasEnabled)) {
        try {
          await saveSiteProgressFields(notification.siteId, { progressEnabled: false });
        } catch (error) {
          console.error('Progress link close failed after 완료로 변경:', error);
        }
      }
    }

    await updateSiteNotification(notification.id, decision.fields);
    return json({ notification: { ...notification, ...decision.fields }, ...(decision.completeSite ? { siteStatus: '완료' } : {}) });
  } catch (error) {
    if (error instanceof FirestoreConflictError) return json({ error: error.message }, 409);
    console.error('Notification action failed:', error instanceof Error ? error.message : error);
    return json({ error: '알림을 처리하지 못했습니다.' }, 500);
  }
}
