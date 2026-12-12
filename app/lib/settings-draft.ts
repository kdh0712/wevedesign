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

export function startSettingsDraft<T>(value: T): SettingsDraftState<T> {
  return { draft: value, baseline: value, pending: null };
}

export function isSettingsDirty<T>(state: SettingsDraftState<T>) {
  return !sameDraftValue(state.draft, state.baseline);
}

export function editSettings<T>(state: SettingsDraftState<T>, draft: T): SettingsDraftState<T> {
  return { ...state, draft };
}

// A copy from the server. A clean form shows it; a dirty one keeps the edits and holds it aside. replace: a new login,
// whose copy always wins.
export function receiveServerSettings<T>(state: SettingsDraftState<T>, server: T, options: { replace?: boolean } = {}): SettingsDraftState<T> {
  if (options.replace || !isSettingsDirty(state)) return startSettingsDraft(server);
  return { ...state, pending: server };
}

// The save sent every field, so the server now holds what was sent: that is the saved copy, and a copy held aside from
// before the save is out of date. Edits typed while the save ran stay unsaved.
export function settingsSaved<T>(state: SettingsDraftState<T>, sent: T): SettingsDraftState<T> {
  return { draft: state.draft, baseline: sent, pending: null };
}

// Drops the edits: the form shows the newest server copy known.
export function discardSettings<T>(state: SettingsDraftState<T>): SettingsDraftState<T> {
  return startSettingsDraft(state.pending ?? state.baseline);
}

// A change the server has already saved by itself (an uploaded or removed homepage image): it goes into the form and
// into the saved copy alike, so it neither marks the form dirty nor is lost by a discard.
export function applyServerPatch<T>(state: SettingsDraftState<T>, patch: Partial<T>): SettingsDraftState<T> {
  return {
    draft: { ...state.draft, ...patch },
    baseline: { ...state.baseline, ...patch },
    pending: state.pending ? { ...state.pending, ...patch } : null,
  };
}
