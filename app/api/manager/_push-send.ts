import { subscriptionTopics } from '../../lib/push-rules.ts';
import type { PushTopic } from '../../lib/push-topics.ts';

// Who gets one alert, apart from the stores and the push service, so Node tests cover it. All phones at once: a chat alert
// should not wait for the phones before it. A phone that cannot be checked now is left alone and gets the next one.
export async function sendToSubscribers<Subscription extends { deviceId: string; topics?: unknown }, Device>(
  topic: PushTopic,
  steps: {
    subscriptions: () => Promise<Subscription[]>;
    device: (deviceId: string) => Promise<Device | null>;
    decide: (device: Device | null, subscription: Subscription) => Promise<'send' | 'skip' | 'drop'>;
    // Not this alert, although the phone may get others (the writer, a muted room).
    skip?: (device: Device) => boolean;
    deliver: (subscription: Subscription) => Promise<void>;
    drop: (subscription: Subscription) => Promise<void>;
  },
): Promise<void> {
  const subscriptions = (await steps.subscriptions()).filter((subscription) => subscriptionTopics(subscription)[topic]);
  await Promise.allSettled(
    subscriptions.map(async (subscription) => {
      const device = await steps.device(subscription.deviceId);
      const decision = await steps.decide(device, subscription);
      if (decision === 'drop') await steps.drop(subscription);
      if (decision === 'send' && !(device && steps.skip?.(device))) await steps.deliver(subscription);
    }),
  );
}
