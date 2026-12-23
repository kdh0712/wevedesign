import { PUSH_SUBSCRIPTIONS_COLLECTION, pushSubscriptionId, subscriptionTopics } from '../../lib/push-rules';
import type { PushTopic } from '../../lib/push-topics';
import type { MobileDeviceRecord } from './_mobile-device-rules';
import { deleteFirestoreDocument, getFirestoreDocument, listFirestoreCollection, patchFirestoreFields, queryFirestoreCollectionByField } from './firestore';

// Web push subscriptions, one per phone login (spec 2026-10-21 staff push §2). Server service account only; the Firestore
// security rules keep browsers out, as with managerDevices.

export type PushSubscriptionRecord = {
  _id: string;
  deviceId: string;
  userId: string;
  loginId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  // Which alerts this phone turned on (subscriptionTopics); absent on records from before 대화.
  topics?: Partial<Record<PushTopic, boolean>>;
  createdAt: string;
  updatedAt: string;
  lastSentAt?: string;
};

// Turns one kind of alert on; the other kind stays as it was.
export async function savePushSubscription(
  device: Pick<MobileDeviceRecord, '_id' | 'userId' | 'loginId'>,
  subscription: { endpoint: string; p256dh: string; auth: string },
  topic: PushTopic,
  nowIso: string,
): Promise<void> {
  const id = pushSubscriptionId(device._id);
  const existing = await getFirestoreDocument<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS_COLLECTION, id);
  await patchFirestoreFields(PUSH_SUBSCRIPTIONS_COLLECTION, id, {
    deviceId: device._id,
    userId: device.userId,
    loginId: device.loginId,
    endpoint: subscription.endpoint,
    p256dh: subscription.p256dh,
    auth: subscription.auth,
    topics: { ...(existing ? subscriptionTopics(existing) : { consultations: false, chat: false }), [topic]: true },
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  });
  // This browser belongs to its newest login. An earlier login's record would make one message sound twice here, or bring
  // another person's alerts.
  if (existing?.endpoint === subscription.endpoint) return;
  await queryFirestoreCollectionByField<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS_COLLECTION, 'endpoint', subscription.endpoint)
    .then((rows) => Promise.all(rows.filter((row) => row._id !== id).map((row) => deleteFirestoreDocument(PUSH_SUBSCRIPTIONS_COLLECTION, row._id))))
    .catch((error) => console.error('Earlier push subscriptions of this phone not removed:', error instanceof Error ? error.message : error));
}

export async function getPushTopics(deviceId: string): Promise<Record<PushTopic, boolean>> {
  const existing = await getPushSubscription(deviceId);
  return existing ? subscriptionTopics(existing) : { consultations: false, chat: false };
}

// Turns one kind off. The subscription itself goes with the last kind. Returns what is still on.
export async function removePushTopic(deviceId: string, topic: PushTopic): Promise<Record<PushTopic, boolean>> {
  const left = { ...(await getPushTopics(deviceId)), [topic]: false };
  if (!left.consultations && !left.chat) await deletePushSubscription(deviceId);
  else await patchFirestoreFields(PUSH_SUBSCRIPTIONS_COLLECTION, pushSubscriptionId(deviceId), { topics: left }, { precondition: { exists: true } });
  return left;
}

export async function getPushSubscription(deviceId: string): Promise<PushSubscriptionRecord | null> {
  return getFirestoreDocument<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS_COLLECTION, pushSubscriptionId(deviceId));
}

export async function listPushSubscriptions(): Promise<PushSubscriptionRecord[]> {
  return listFirestoreCollection<PushSubscriptionRecord>(PUSH_SUBSCRIPTIONS_COLLECTION);
}

// Succeeds when there is nothing to delete.
export async function deletePushSubscription(deviceId: string): Promise<void> {
  await deleteFirestoreDocument(PUSH_SUBSCRIPTIONS_COLLECTION, pushSubscriptionId(deviceId));
}

export async function markPushSent(deviceId: string, nowIso: string): Promise<void> {
  await patchFirestoreFields(PUSH_SUBSCRIPTIONS_COLLECTION, pushSubscriptionId(deviceId), { lastSentAt: nowIso }, { precondition: { exists: true } });
}
