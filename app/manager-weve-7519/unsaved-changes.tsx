'use client';

// 저장하지 않은 변경 (brief F8): one guard for the manager page. Forms register whether they hold unsaved input
// (useUnsavedChanges); a manager tab change asks first (confirmLeave('tab')), and closing or reloading the page gets the
// browser's own prompt while anything is unsaved. The bookkeeping is in app/lib/unsaved-changes.ts.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  LEAVE_UNSAVED_CONFIRM,
  UNLOAD_SKIP_MS,
  hasUnsaved,
  markUnsaved,
  unloadPromptNeeded,
  unsavedLeaveDecision,
  type UnsavedRegistry,
  type UnsavedScope,
} from '../lib/unsaved-changes';
import { editSettings, isSettingsDirty, startSettingsDraft } from '../lib/settings-draft';

export type UnsavedChangesStore = {
  mark: (key: string, dirty: boolean, scope: UnsavedScope) => void;
  has: (leaving: UnsavedScope) => boolean;
  // true when leaving may go ahead: nothing would be lost, or the user said yes.
  confirmLeave: (leaving: UnsavedScope) => boolean;
  // A manager tab change: true when the page may show toTab (already there, nothing lost, or the user said yes).
  confirmTabChange: (fromTab: string, toTab: string) => boolean;
  // For a move away that the page has just asked about itself: the browser's own prompt is skipped once, briefly.
  skipUnloadPrompt: () => void;
  // Whether closing or reloading now gets the browser's prompt. It uses up a skip.
  unloadPromptNeeded: () => boolean;
};

// Kept outside React state: registering re-renders nothing, and the answer is always current when asked.
export function createUnsavedChangesStore(): UnsavedChangesStore {
  let registry: UnsavedRegistry = {};
  let skipUntil = 0;
  return {
    mark: (key, dirty, scope) => {
      registry = markUnsaved(registry, key, dirty, scope);
    },
    has: (leaving) => hasUnsaved(registry, leaving),
    confirmLeave: (leaving) => !hasUnsaved(registry, leaving) || window.confirm(LEAVE_UNSAVED_CONFIRM),
    confirmTabChange: (fromTab, toTab) => unsavedLeaveDecision(registry, fromTab, toTab) !== 'confirm' || window.confirm(LEAVE_UNSAVED_CONFIRM),
    skipUnloadPrompt: () => {
      skipUntil = Date.now() + UNLOAD_SKIP_MS;
    },
    unloadPromptNeeded: () => {
      const needed = unloadPromptNeeded(registry, skipUntil, Date.now());
      skipUntil = 0;
      return needed;
    },
  };
}

const UnsavedChangesContext = createContext<UnsavedChangesStore | null>(null);

export function UnsavedChangesProvider({ store, children }: { store: UnsavedChangesStore; children: ReactNode }) {
  return <UnsavedChangesContext.Provider value={store}>{children}</UnsavedChangesContext.Provider>;
}

// The page's store, with the browser's leave prompt while anything is unsaved.
export function useUnsavedChangesStore() {
  const [store] = useState(createUnsavedChangesStore);
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!store.unloadPromptNeeded()) return;
      event.preventDefault();
      // Older browsers show the prompt only when returnValue is set.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [store]);
  return store;
}

// A form says whether it holds unsaved input; closing (unmounting) it unregisters it. store: for the page that owns
// the store itself. The returned function is for a move away the form has already asked about: the browser's own
// prompt is skipped once so it does not ask again, and the form stays registered in case the move does not happen.
export function useUnsavedChanges(key: string, dirty: boolean, options: { scope?: UnsavedScope; store?: UnsavedChangesStore } = {}) {
  const fromContext = useContext(UnsavedChangesContext);
  const store = options.store ?? fromContext;
  const scope = options.scope ?? 'tab';
  useEffect(() => {
    store?.mark(key, dirty, scope);
  }, [store, key, dirty, scope]);
  useEffect(() => () => store?.mark(key, false, scope), [store, key, scope]);
  return useCallback(() => store?.skipUnloadPrompt(), [store]);
}

// A form the page keeps across its tabs (매출, 재고, 협력업체, 계정), registered under key: [what it shows, set, start].
// set is typing. start shows a record or the empty form, which counts as saved; so leaving the page asks only while
// something was typed since.
export function useFormDraft<T>(key: string, initial: T, store: UnsavedChangesStore) {
  const [state, setState] = useState(() => startSettingsDraft(initial));
  useUnsavedChanges(key, isSettingsDirty(state), { scope: 'page', store });
  const set = useCallback(
    (next: T | ((current: T) => T)) => setState((current) => editSettings(current, typeof next === 'function' ? (next as (current: T) => T)(current.draft) : next)),
    [],
  );
  const start = useCallback((value: T) => setState(startSettingsDraft(value)), []);
  return [state.draft, set, start] as const;
}
