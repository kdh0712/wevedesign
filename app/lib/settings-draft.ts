// 홈페이지 설정 (brief F7): the homepage settings form keeps the owner's unsaved edits when the settings are loaded
// again (after any office save, a restore or a refresh). Whether it has unsaved edits is a comparison with the last
// loaded or saved copy, not a flag. While it has, a fresh server copy waits in pending until a save or a discard.

export const SETTINGS_DISCARD_CONFIRM = '저장하지 않은 변경 사항을 버릴까요?';

export type SettingsDraftState<T> = {
  // What the form shows.
  draft: T;
  // The last copy loaded from or saved to the server.
  baseline: T;
  // A newer server copy that arrived while the form had unsaved edits.
  pending: T | null;
  // The account the form belongs to ('' before the first login). A login as another account replaces the form.
  account: string;
  // When the last save to the server finished, on the page's read/save counter. A copy whose read started before it
  // may hold the old values and is ignored.
  savedSeq: number;
};

// Plain data compared by value: strings, numbers, booleans, null, arrays and objects. A key set to undefined counts as
// missing.
export function sameDraftValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => sameDraftValue(item, b[index]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (!sameDraftValue(left[key], right[key])) return false;
  }
  return true;
}

export function startSettingsDraft<T>(value: T, account = ''): SettingsDraftState<T> {
  return { draft: value, baseline: value, pending: null, account, savedSeq: 0 };
}

// The form shows copy, which is also the saved copy.
function showCopy<T>(state: SettingsDraftState<T>, copy: T): SettingsDraftState<T> {
  return { ...state, draft: copy, baseline: copy, pending: null };
}

export function isSettingsDirty<T>(state: SettingsDraftState<T>) {
  return !sameDraftValue(state.draft, state.baseline);
}

// An edit. Typed back to the saved copy while a newer server copy waits, the form shows that copy.
export function editSettings<T>(state: SettingsDraftState<T>, draft: T): SettingsDraftState<T> {
  if (state.pending && sameDraftValue(draft, state.baseline)) return showCopy(state, state.pending);
  return { ...state, draft };
}

// A copy from the server. A clean form shows it; a dirty one keeps the edits and holds it aside.
// account: the login it came with; another account's login replaces the form even when it has edits.
// readSeq: when its read started; a read started before the last save finished is ignored.
export function receiveServerSettings<T>(
  state: SettingsDraftState<T>,
  server: T,
  options: { account?: string; readSeq?: number } = {},
): SettingsDraftState<T> {
  if (options.readSeq !== undefined && options.readSeq < state.savedSeq) return state;
  if (options.account !== undefined && options.account !== state.account) {
    return { ...startSettingsDraft(server, options.account), savedSeq: state.savedSeq };
  }
  if (!isSettingsDirty(state)) return showCopy(state, server);
  return { ...state, pending: server };
}

// The save sent every field, so the server now holds what was sent: that is the saved copy, and a copy held aside from
// before the save is out of date. Edits typed while the save ran stay unsaved. savedSeq: when the save finished.
export function settingsSaved<T>(state: SettingsDraftState<T>, sent: T, savedSeq: number): SettingsDraftState<T> {
  return { ...state, baseline: sent, pending: null, savedSeq: Math.max(state.savedSeq, savedSeq) };
}

// Drops the edits: the form shows the newest server copy known.
export function discardSettings<T>(state: SettingsDraftState<T>): SettingsDraftState<T> {
  return showCopy(state, state.pending ?? state.baseline);
}

// A change the server has already saved by itself (an uploaded or removed homepage image): it goes into the form and
// into the saved copy alike, so it neither marks the form dirty nor is lost by a discard. savedSeq: when it finished.
export function applyServerPatch<T>(state: SettingsDraftState<T>, patch: Partial<T>, savedSeq: number): SettingsDraftState<T> {
  return {
    ...state,
    draft: { ...state.draft, ...patch },
    baseline: { ...state.baseline, ...patch },
    pending: state.pending ? { ...state.pending, ...patch } : null,
    savedSeq: Math.max(state.savedSeq, savedSeq),
  };
}
