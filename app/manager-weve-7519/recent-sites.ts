// The signed-in account and the sites it opened lately in this browser, for 빠른 찾기 (rules in ../lib/recent-sites.ts).
import { MANAGER_SESSION_STORAGE_KEY, parseStoredSession, type StoredManagerUser } from '../lib/manager-session-storage';
import { parseRecentSites, withRecentSite, type RecentSite } from '../lib/recent-sites';

const recentKey = (userId: string) => `weve-recent-sites:${userId}`;

export function storedManagerUser(): StoredManagerUser | null {
  try {
    return parseStoredSession(window.sessionStorage.getItem(MANAGER_SESSION_STORAGE_KEY), Date.now())?.user ?? null;
  } catch {
    return null;
  }
}

export function readRecentSites(): RecentSite[] {
  const user = storedManagerUser();
  if (!user) return [];
  try {
    return parseRecentSites(window.localStorage.getItem(recentKey(user.id)));
  } catch {
    return [];
  }
}

export function rememberSite(siteId: string) {
  const user = storedManagerUser();
  if (!user || !siteId) return;
  try {
    window.localStorage.setItem(recentKey(user.id), JSON.stringify(withRecentSite(readRecentSites(), siteId, Date.now())));
  } catch {
    // Storage may be blocked; 최근에 연 현장 just stays empty.
  }
}
