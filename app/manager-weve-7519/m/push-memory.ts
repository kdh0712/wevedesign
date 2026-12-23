import { PUSH_TOPICS, type PushTopic } from '../../lib/push-topics.ts';
import type { KeyValueStorage } from './mobile-session.ts';

// Which alerts were on, and for whom, on this phone (spec 2026-12-23-site-chat, 'Alerts'). A phone login ends after 30 days and
// the next one is a new device to the server, so without this the alerts would stop once a month without a word. Logging out
// by hand forgets it.
const KEY = 'weve-staff-push-memory-v1';

export type PushOwner = { userId: string; deviceId: string };
export type PushMemory = PushOwner & { topics: PushTopic[] };

export function createPushMemory(storage: KeyValueStorage) {
  const read = (): PushMemory | null => {
    try {
      const kept = JSON.parse(storage.getItem(KEY) || 'null') as Partial<PushMemory> | null;
      if (!kept || typeof kept.userId !== 'string' || typeof kept.deviceId !== 'string' || !Array.isArray(kept.topics)) return null;
      return { userId: kept.userId, deviceId: kept.deviceId, topics: PUSH_TOPICS.filter((topic) => kept.topics?.includes(topic)) };
    } catch {
      return null;
    }
  };
  const write = (memory: PushMemory) => storage.setItem(KEY, JSON.stringify(memory));
  return {
    read,
    write,
    set(owner: PushOwner, topic: PushTopic, on: boolean) {
      const kept = read();
      const others = kept?.userId === owner.userId ? kept.topics.filter((item) => item !== topic) : [];
      write({ ...owner, topics: on ? [...others, topic] : others });
    },
    forget: () => storage.removeItem(KEY),
  };
}

export type PushMemoryStore = ReturnType<typeof createPushMemory>;

// What to turn back on after a new login. Never asks for the permission: that needs a tap.
export function pushToRestore(kept: PushMemory | null, now: PushOwner, permission: string, allowed: readonly PushTopic[]): PushTopic[] {
  if (!kept || permission !== 'granted' || kept.userId !== now.userId || kept.deviceId === now.deviceId) return [];
  return kept.topics.filter((topic) => allowed.includes(topic));
}

// On every app start. The memory moves to the new login only once the alerts are on, so a failure is tried again next time.
export async function keepAlertsOn(steps: {
  memory: PushMemoryStore;
  owner: PushOwner;
  permission: string;
  allowed: readonly PushTopic[];
  isOn: () => Promise<Record<PushTopic, boolean>>;
  turnOn: (topics: PushTopic[]) => Promise<void>;
}): Promise<void> {
  const { memory, owner, permission, allowed } = steps;
  if (permission !== 'granted' || allowed.length === 0) return;
  const kept = memory.read();
  if (!kept) {
    // Alerts turned on before the phone kept this.
    const on = await steps.isOn();
    memory.write({ ...owner, topics: PUSH_TOPICS.filter((topic) => on[topic]) });
    return;
  }
  const topics = pushToRestore(kept, owner, permission, allowed);
  if (topics.length === 0) return;
  await steps.turnOn(topics);
  memory.write({ ...kept, deviceId: owner.deviceId });
}
