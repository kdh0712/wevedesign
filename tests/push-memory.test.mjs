import test from 'node:test';
import assert from 'node:assert/strict';
import { createPushMemory, keepAlertsOn, pushToRestore } from '../app/manager-weve-7519/m/push-memory.ts';

const storage = () => {
  const map = new Map();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key), map };
};
const kim = { userId: 'kim', deviceId: 'md-1' };
const all = ['consultations', 'chat'];

test('what was on is kept per person, topic by topic', () => {
  const memory = createPushMemory(storage());
  assert.equal(memory.read(), null);
  memory.set(kim, 'chat', true);
  memory.set(kim, 'consultations', true);
  memory.set(kim, 'chat', false);
  assert.deepEqual(memory.read(), { ...kim, topics: ['consultations'] });
  // Another person turning alerts on takes the phone's memory over.
  memory.set({ userId: 'park', deviceId: 'md-2' }, 'chat', true);
  assert.deepEqual(memory.read(), { userId: 'park', deviceId: 'md-2', topics: ['chat'] });
  memory.forget();
  assert.equal(memory.read(), null);
});

test('alerts are turned back on only for the same person, on a new login, with permission still given', () => {
  const kept = { ...kim, topics: all };
  const next = { userId: 'kim', deviceId: 'md-9' };
  assert.deepEqual(pushToRestore(kept, next, 'granted', all), all);
  assert.deepEqual(pushToRestore(kept, next, 'granted', ['chat']), ['chat'], 'only what the account may still see');
  assert.deepEqual(pushToRestore(kept, kim, 'granted', all), [], 'the same login still has them');
  assert.deepEqual(pushToRestore(kept, { userId: 'park', deviceId: 'md-9' }, 'granted', all), []);
  assert.deepEqual(pushToRestore(kept, next, 'default', all), []);
  assert.deepEqual(pushToRestore(kept, next, 'denied', all), []);
  assert.deepEqual(pushToRestore(null, next, 'granted', all), []);
});

test('damaged or blocked storage means nothing is remembered', () => {
  const broken = storage();
  broken.setItem('weve-staff-push-memory-v1', '{"userId":3');
  assert.equal(createPushMemory(broken).read(), null);
  broken.setItem('weve-staff-push-memory-v1', '{"userId":"kim","deviceId":"md-1","topics":["chat","spam"]}');
  assert.deepEqual(createPushMemory(broken).read().topics, ['chat']);
});

test('a new login turns the alerts back on, and tries again next time when it could not', async () => {
  const memory = createPushMemory(storage());
  memory.write({ ...kim, topics: all });
  const now = { userId: 'kim', deviceId: 'md-9' };
  const asked = [];
  const steps = (turnOn) => ({ memory, owner: now, permission: 'granted', allowed: all, isOn: async () => assert.fail('nothing to ask'), turnOn });
  await assert.rejects(keepAlertsOn(steps(async () => { throw new Error('offline'); })));
  assert.equal(memory.read().deviceId, 'md-1', 'still to be done');
  await keepAlertsOn(steps(async (topics) => void asked.push(topics)));
  assert.deepEqual(asked, [all]);
  assert.deepEqual(memory.read(), { ...now, topics: all });
  await keepAlertsOn(steps(async () => assert.fail('already done')));
});

test('alerts turned on before the phone remembered anything are picked up once', async () => {
  const memory = createPushMemory(storage());
  const steps = { memory, owner: kim, allowed: all, isOn: async () => ({ consultations: true, chat: false }), turnOn: async () => assert.fail('already on') };
  await keepAlertsOn({ ...steps, permission: 'default' });
  assert.equal(memory.read(), null);
  await keepAlertsOn({ ...steps, permission: 'granted' });
  assert.deepEqual(memory.read(), { ...kim, topics: ['consultations'] });
  await keepAlertsOn({ ...steps, permission: 'granted', isOn: async () => assert.fail('asked twice') });
});
