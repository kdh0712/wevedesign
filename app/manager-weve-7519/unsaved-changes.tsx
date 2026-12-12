'use client';

// 저장하지 않은 변경 (brief F8): one guard for the manager page. Forms register whether they hold unsaved input
// (useUnsavedChanges); a manager tab change asks first (confirmLeave('tab')), and closing or reloading the page gets the
// browser's own prompt while anything is unsaved. The bookkeeping is in app/lib/unsaved-changes.ts.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  LEAVE_UNSAVED_CONFIRM,
  hasUnsaved,
  markUnsaved,
  unsavedLeaveDecision,
  type UnsavedRegistry,
  type UnsavedScope,
} from '../lib/unsaved-changes';

export type UnsavedChangesStore = {
  mark: (key: string, dirty: boolean, scope: UnsavedScope) => void;
  has: (leaving: UnsavedScope) => boolean;
  // true when leaving may go ahead: nothing would be lost, or the user said yes.
  confirmLeave: (leaving: UnsavedScope) => boolean;
  // A manager tab change: true when the page may show toTab (already there, nothing lost, or the user said yes).
  confirmTabChange: (fromTab: string, toTab: string) => boolean;
};

// Kept outside React state: registering re-renders nothing, and the answer is always current when asked.
export function createUnsavedChangesStore(): UnsavedChangesStore {
  let registry: UnsavedRegistry = {};
  return {
    mark: (key, dirty, scope) => {
      registry = markUnsaved(registry, key, dirty, scope);
    },
    has: (leaving) => hasUnsaved(registry, leaving),
    confirmLeave: (leaving) => !hasUnsaved(registry, leaving) || window.confirm(LEAVE_UNSAVED_CONFIRM),
    confirmTabChange: (fromTab, toTab) => unsavedLeaveDecision(registry, fromTab, toTab) !== 'confirm' || window.confirm(LEAVE_UNSAVED_CONFIRM),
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
      if (!store.has('page')) return;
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
// the store itself. The returned function marks it saved at once, for a move the form has already asked about.
export function useUnsavedChanges(key: string, dirty: boolean, options: { scope?: UnsavedScope; store?: UnsavedChangesStore } = {}) {
  const fromContext = useContext(UnsavedChangesContext);
  const store = options.store ?? fromContext;
  const scope = options.scope ?? 'tab';
  useEffect(() => {
    store?.mark(key, dirty, scope);
  }, [store, key, dirty, scope]);
  useEffect(() => () => store?.mark(key, false, scope), [store, key, scope]);
  return useCallback(() => store?.mark(key, false, scope), [store, key, scope]);
}
