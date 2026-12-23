import test from 'node:test';
import assert from 'node:assert/strict';
import { sendToSubscribers } from '../app/api/manager/_push-send.ts';

const phone = (deviceId, topics) => ({ _id: `ps-${deviceId}`, deviceId, userId: `u-${deviceId}`, ...(topics ? { topics } : {}) });
const chat = { consultations: false, chat: true };

function setup(subscriptions, { decisions = {}, unreadable = [], skip } = {}) {
  const log = { sent: [], dropped: [], accounts: 0 };
  const run = (topic) =>
    sendToSubscribers(topic, {
      subscriptions: async () => subscriptions,
      device: async (id) => {
        if (unreadable.includes(id)) throw new Error('outage');
        return { _id: id, src: 'firestore', userId: `u-${id}` };
      },
      decide: async (device, subscription) => decisions[subscription.deviceId] ?? 'send',
      skip,
      deliver: async (subscription) => void log.sent.push(subscription.deviceId),
      drop: async (subscription) => void log.dropped.push(subscription.deviceId),
    });
  return { log, run };
}

test('each kind of alert goes only to phones that turned that kind on', async () => {
  const subscriptions = [phone('old'), phone('talk', chat), phone('both', { consultations: true, chat: true })];
  const consultations = setup(subscriptions);
  await consultations.run('consultations');
  assert.deepEqual(consultations.log.sent.sort(), ['both', 'old']);
  const talk = setup(subscriptions);
  await talk.run('chat');
  assert.deepEqual(talk.log.sent.sort(), ['both', 'talk']);
});

test('the writer and people who muted the room get nothing, and keep their subscription', async () => {
  const { log, run } = setup([phone('writer', chat), phone('muted', chat), phone('other', chat)], { skip: (device) => ['writer', 'muted'].includes(device._id) });
  await run('chat');
  assert.deepEqual([log.sent, log.dropped], [['other'], []]);
});

test('a phone that may no longer get alerts is dropped; one that cannot be checked now is left alone', async () => {
  const { log, run } = setup([phone('gone', chat), phone('later', chat), phone('noPermission', chat), phone('ok', chat)], {
    decisions: { gone: 'drop', noPermission: 'skip' },
    unreadable: ['later'],
  });
  await run('chat');
  assert.deepEqual([log.sent, log.dropped], [['ok'], ['gone']]);
});
