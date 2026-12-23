import webpush from 'web-push';
import { hasAnyPermission } from '../../lib/manager-permissions';
import { PUSH_TOPIC_PERMISSION, chatPushMessage, consultationPushMessage, todoPushMessage, type PushMessage } from '../../lib/push-rules';
import type { PushTopic } from '../../lib/push-topics';
import { reloadManagerUser } from './_login';
import { deviceIsActive, pushRecipientDecision, type MobileDeviceRecord } from './_mobile-device-rules';
import { getMobileDevice } from './_mobile-devices';
import {
  deletePushSubscription,
  getPushSubscription,
  listPushSubscriptions,
  markPushSent,
  type PushSubscriptionRecord,
} from './_push-subscriptions';
import { sendToSubscribers } from './_push-send';
import { chatStore } from './_site-chat';
import { personId } from './_site-chat-core';
import { resolveSessionKey, type SessionSource } from './_token';

// Sends web push alerts (spec 2026-10-21 staff push §2). Nothing here may change the result of saving a consultation:
// callers run it after the answer (after()), and every failure is logged, never thrown. Push addresses are never logged.

type WebPushConfig = { publicKey: string; privateKey: string; subject: string };

export function webPushConfig(): WebPushConfig | null {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_SUBJECT?.trim();
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

type Delivery = 'sent' | 'gone' | 'failed';

async function deliver(subscription: PushSubscriptionRecord, message: PushMessage, config: WebPushConfig): Promise<Delivery> {
  try {
    await webpush.sendNotification(
      { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } },
      JSON.stringify(message),
      { vapidDetails: config, TTL: 86400, urgency: 'high' },
    );
    await markPushSent(subscription.deviceId, new Date().toISOString()).catch(() => undefined);
    return 'sent';
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;
    // The push service says this subscription no longer exists (app removed, alerts turned off in the phone settings).
    if (statusCode === 404 || statusCode === 410) {
      await deletePushSubscription(subscription.deviceId).catch(() => undefined);
      return 'gone';
    }
    console.error('Web push failed:', statusCode ?? (error instanceof Error ? error.name : 'unknown'));
    return 'failed';
  }
}

// The one phone's own test alert.
export async function sendPushToDevice(deviceId: string, message: PushMessage): Promise<Delivery | 'none'> {
  const config = webPushConfig();
  const subscription = config ? await getPushSubscription(deviceId) : null;
  if (!config || !subscription) return 'none';
  return deliver(subscription, message, config);
}

// Who acts on a phone is the person the 현장 대화방 knows them as.
const devicePerson = (device: MobileDeviceRecord) => personId(device.src, device.userId);

type AlertAccount = { credential: string | null; canGetAlerts: boolean } | null;

// null: the account is gone. Throws when it cannot be read now (an outage), so that send is skipped, never dropped.
const alertAccount = async (src: SessionSource, userId: string, topic: PushTopic): Promise<AlertAccount> => {
  const account = await reloadManagerUser(src, userId);
  if (!account) return null;
  const permissions = Array.isArray(account.user.permissions) ? (account.user.permissions as string[]) : [];
  return { credential: account.credential, canGetAlerts: hasAnyPermission({ role: account.user.role, permissions }, [PUSH_TOPIC_PERMISSION[topic]]) };
};

// Every subscriber is checked again at each send, as a session refresh would: the phone login must still be live and its
// password unchanged, and the account must still have the permission of that kind of alert (pushRecipientDecision). Accounts
// are read once per person per send.
async function alertEveryone(topic: PushTopic, message: PushMessage, skip?: (device: MobileDeviceRecord) => boolean): Promise<void> {
  const config = webPushConfig();
  const key = resolveSessionKey();
  if (!config || !key) return;
  const nowMs = Date.now();
  const accounts = new Map<string, Promise<AlertAccount>>();
  const accountOf = (device: MobileDeviceRecord) => {
    const person = `${device.src}:${device.userId}`;
    const known = accounts.get(person) ?? alertAccount(device.src, device.userId, topic);
    accounts.set(person, known);
    return known;
  };

  await sendToSubscribers(topic, {
    subscriptions: listPushSubscriptions,
    device: getMobileDevice,
    decide: async (device, subscription) => {
      const account = device && deviceIsActive(device, nowMs, key) ? await accountOf(device) : null;
      return pushRecipientDecision(device, subscription.userId, account, nowMs, key);
    },
    skip,
    deliver: async (subscription) => void (await deliver(subscription, message, config)),
    drop: (subscription) => deletePushSubscription(subscription.deviceId),
  });
}

export async function notifyNewConsultations(consultations: Array<Record<string, unknown>>): Promise<void> {
  try {
    const message = consultationPushMessage(consultations, Date.now());
    if (message) await alertEveryone('consultations', message);
  } catch (error) {
    console.error('New consultation alerts failed:', error instanceof Error ? error.message : error);
  }
}

// A new message in a 현장 대화방: to everyone with 대화 alerts on, except the writer and whoever turned that room off.
export async function notifyChatMessage(input: { roomId: string; roomTitle: string; by: string; byName: string; text: string; photoCount: number }): Promise<void> {
  try {
    if (!webPushConfig()) return;
    const muted = await chatStore.mutedPeople(input.roomId);
    await alertEveryone('chat', chatPushMessage(input), (device) => devicePerson(device) === input.by || muted.has(devicePerson(device)));
  } catch (error) {
    console.error('Chat alerts failed:', error instanceof Error ? error.message : error);
  }
}

// A 할 일 was given to someone: to their phones with 대화 alerts on, also with that room turned off. Nobody is told what they gave
// themselves.
export async function notifyTodoAssigned(input: { noteId: string; siteTitle: string; by: string; byName: string; assignee: string; text: string }): Promise<void> {
  if (!input.assignee || input.assignee === input.by) return;
  try {
    await alertEveryone('chat', todoPushMessage(input), (device) => devicePerson(device) !== input.assignee);
  } catch (error) {
    console.error('Todo alert failed:', error instanceof Error ? error.message : error);
  }
}
