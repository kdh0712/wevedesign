// The kinds of phone alert a person can turn on (push-rules.ts, _push.ts, and the staff app's alert panels).
export type PushTopic = 'consultations' | 'chat';
export const PUSH_TOPICS: readonly PushTopic[] = ['consultations', 'chat'];
