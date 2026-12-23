import type { PushTopic } from '../../lib/push-topics';
import type { KeyValueStorage } from './mobile-session';
import { createPushMemory, keepAlertsOn, type PushOwner } from './push-memory.ts';
import { isIosUserAgent, urlBase64ToBytes, type PushEnv } from './push-state.ts';

// The browser side of the phone alerts: the service worker, the one push subscription both kinds share, and the server's
// record of it (/api/manager/push). Errors are Korean lines ready to show; the browser's own (English) text never is.

export const SERVICE_WORKER_URL = '/manager-weve-7519/m/sw.js';
export const SERVICE_WORKER_SCOPE = '/manager-weve-7519/m';

type Request = (url: string, init?: RequestInit) => Promise<Record<string, unknown>>;
type Topics = Record<PushTopic, boolean>;

const step = async <T,>(task: () => Promise<T>, failure: string): Promise<T> => {
  try {
    return await task();
  } catch {
    throw new Error(failure);
  }
};

async function readyRegistration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: SERVICE_WORKER_SCOPE });
  // ready never settles if the worker cannot control this page, so it is given 10 seconds.
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 10000)),
  ]);
}

const currentSubscription = async () => (await (await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE))?.pushManager.getSubscription()) ?? null;

export async function clearChatAlert(roomId: string): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE);
    for (const alert of (await registration?.getNotifications({ tag: `chat-${roomId}` })) ?? []) alert.close();
  } catch {
    // Only tidying up: the alert stays until it is swiped away.
  }
}

export function createPhoneAlerts({
  request,
  credentials,
  userId,
  storage,
}: {
  request: Request;
  credentials: () => { deviceId: string; deviceToken: string } | null;
  userId: string;
  storage: KeyValueStorage;
}) {
  const memory = createPushMemory(storage);
  let restoring: Promise<void> | null = null;

  const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const permission = (): PushEnv['permission'] => (supported() ? Notification.permission : 'default');

  const device = () => {
    const found = credentials();
    if (!found) throw new Error('이 휴대폰 로그인을 확인하지 못했어요. 다시 로그인해 주세요.');
    return found;
  };
  const owner = (): PushOwner => ({ userId, deviceId: device().deviceId });

  const post = (body: Record<string, unknown> & { topic: PushTopic }) =>
    request('/api/manager/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, ...device() }) });

  const publicKey = async () => {
    const config = await request('/api/manager/push');
    return config.configured && typeof config.publicKey === 'string' ? config.publicKey : '';
  };

  async function subscribe(topics: PushTopic[]) {
    const key = await publicKey();
    const registration = await step(readyRegistration, '알림을 받을 준비를 하지 못했어요. 앱을 닫았다가 다시 열어 주세요.');
    const subscription = await step(
      async () =>
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(key) as BufferSource })),
      '이 휴대폰에서 알림을 등록하지 못했어요. 잠시 후 다시 시도해 주세요.',
    );
    // Server answers (and connection problems) already come as Korean messages. One after another: both change one record.
    for (const topic of topics) await post({ action: 'subscribe', topic, subscription: subscription.toJSON() });
  }

  return {
    ready: () => credentials() !== null,

    // Once per login. A failure is quiet here: the panel then says the alerts are off, with its button.
    keepOn(allowed: PushTopic[]): Promise<void> {
      restoring ??= (async () => {
        if (!supported() || !credentials()) return;
        await keepAlertsOn({
          memory,
          owner: owner(),
          permission: permission(),
          allowed,
          isOn: async () => (await post({ action: 'status', topic: allowed[0] })).topics as Topics,
          turnOn: subscribe,
        });
      })().catch(() => undefined);
      return restoring;
    },

    async check(topic: PushTopic): Promise<{ env: PushEnv; lost: boolean; error: string }> {
      await restoring;
      const env: PushEnv = {
        configured: true,
        supported: supported(),
        isIos: isIosUserAgent(navigator.userAgent),
        standalone: window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
        permission: permission(),
        subscribed: false,
      };
      try {
        env.configured = (await publicKey()) !== '';
        if (env.configured && env.supported && credentials()) {
          // Both sides must agree: the server has this phone, and the browser still has its subscription.
          const [status, subscription] = await Promise.all([post({ action: 'status', topic }), currentSubscription()]);
          env.subscribed = Boolean(status.subscribed) && subscription !== null;
        }
      } catch (error) {
        return { env, lost: false, error: error instanceof Error && error.message ? error.message : '알림 상태를 확인하지 못했어요.' };
      }
      const kept = memory.read();
      return { env, lost: !env.subscribed && kept?.userId === userId && kept.topics.includes(topic), error: '' };
    },

    askPermission: () => step(() => Notification.requestPermission(), '알림 허용을 물어보지 못했어요. 다시 눌러 주세요.'),

    async turnOn(topic: PushTopic) {
      await subscribe([topic]);
      memory.set(owner(), topic, true);
    },

    // The browser's subscription stays while the other kind of alert still uses it.
    async turnOff(topic: PushTopic) {
      const left = (await post({ action: 'unsubscribe', topic })).topics as Topics;
      memory.set(owner(), topic, false);
      if (!left.consultations && !left.chat) await (await currentSubscription())?.unsubscribe().catch(() => undefined);
    },

    sendTest: async (topic: PushTopic) => (await post({ action: 'test', topic })).result === 'sent',

    // Logging out by hand: the next login starts without alerts. The browser's subscription goes too, because without a
    // connection the server does not hear of the logout and would go on sending messages to this phone.
    async forget() {
      memory.forget();
      if ('serviceWorker' in navigator) await (await currentSubscription().catch(() => null))?.unsubscribe().catch(() => undefined);
    },
  };
}

export type PhoneAlerts = ReturnType<typeof createPhoneAlerts>;
