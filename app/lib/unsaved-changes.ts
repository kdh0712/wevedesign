// 저장하지 않은 변경 (brief F8): the manager's forms with unsaved input register here (by a key of their own), so a tab
// change or closing the page can ask first. The React side is app/manager-weve-7519/unsaved-changes.tsx.

export const LEAVE_UNSAVED_CONFIRM = '저장하지 않은 변경 사항이 있습니다. 이동하면 사라집니다. 이동할까요?';

// 'tab': a form inside one manager tab, lost when the tab changes or the page closes.
// 'page': a form whose input the page keeps across tab changes (homepage settings, the daily report window), lost only
// when the page closes or reloads.
export type UnsavedScope = 'tab' | 'page';
export type UnsavedRegistry = Readonly<Record<string, UnsavedScope>>;

// Registers a dirty form, or removes a clean one. The same registry comes back when nothing changed.
export function markUnsaved(registry: UnsavedRegistry, key: string, dirty: boolean, scope: UnsavedScope): UnsavedRegistry {
  if (dirty) {
    if (registry[key] === scope) return registry;
    return { ...registry, [key]: scope };
  }
  return forgetUnsaved(registry, key);
}

export function forgetUnsaved(registry: UnsavedRegistry, key: string): UnsavedRegistry {
  if (!(key in registry)) return registry;
  const next = { ...registry };
  delete next[key];
  return next;
}

// leaving 'tab': a manager tab change, which loses only the forms inside the tab. 'page': closing or reloading the page.
export function hasUnsaved(registry: UnsavedRegistry, leaving: UnsavedScope) {
  return Object.values(registry).some((scope) => leaving === 'page' || scope === 'tab');
}

export function unsavedLeaveDecision(registry: UnsavedRegistry, fromTab: string, toTab: string): 'stay' | 'go' | 'confirm' {
  if (fromTab === toTab) return 'stay';
  return hasUnsaved(registry, 'tab') ? 'confirm' : 'go';
}

// A move the page has already asked about itself (the 고객·현장 tab's 견적 button) skips the browser's own prompt once,
// so it is not asked twice. The skip lasts only this long, so a navigation that never happens does not silence a later
// page close; the form stays registered throughout.
export const UNLOAD_SKIP_MS = 2000;

// skipUntil: the time the skip ends (0: none).
export function unloadPromptNeeded(registry: UnsavedRegistry, skipUntil: number, now: number) {
  return hasUnsaved(registry, 'page') && now >= skipUntil;
}
