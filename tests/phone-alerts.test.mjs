import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhoneAlerts } from '../app/manager-weve-7519/m/phone-alerts.ts';

// Logging out may happen without a connection: then the server still takes this phone for logged in and goes on sending, and a
// 대화 alert shows the message text. So the browser's own subscription has to go too.
test('logging out by hand ends the browser subscription, whatever the server knows', async () => {
  let subscription = { unsubscribe: async () => ((subscription = null), true) };
  const registration = { pushManager: { getSubscription: async () => subscription } };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: { getRegistration: async () => registration } } });
  const kept = new Map([['weve-staff-push-memory-v1', JSON.stringify({ userId: 'u1', deviceId: 'd1', topics: ['chat'] })]]);
  const alerts = createPhoneAlerts({
    request: async () => {
      throw new Error('연결이 불안정합니다.');
    },
    credentials: () => null,
    userId: 'u1',
    storage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) },
  });
  await alerts.forget();
  assert.deepEqual([subscription, kept.size], [null, 0]);
});

test('a browser without push can still log out', async () => {
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  const alerts = createPhoneAlerts({ request: async () => ({}), credentials: () => null, userId: 'u1', storage: { getItem: () => null, setItem() {}, removeItem() {} } });
  await alerts.forget();
});
