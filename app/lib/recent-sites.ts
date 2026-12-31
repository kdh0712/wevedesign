// 최근에 연 현장 of 빠른 찾기: site ids and when each was opened, newest first. Names are looked up in the loaded sites, so none
// are kept in the browser. Pure; app/manager-weve-7519/recent-sites.ts reads and writes the browser's storage.
export type RecentSite = { id: string; at: number };

const MAX_RECENT = 8;
const MINUTE = 60_000;
const SEOUL_OFFSET = 9 * 60 * MINUTE;

export function parseRecentSites(raw: string | null): RecentSite[] {
  try {
    const list: unknown = JSON.parse(raw || '[]');
    if (!Array.isArray(list)) return [];
    return list.filter((item): item is RecentSite => typeof item?.id === 'string' && typeof item?.at === 'number').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function withRecentSite(list: readonly RecentSite[], siteId: string, now: number): RecentSite[] {
  if (!siteId) return [...list];
  return [{ id: siteId, at: now }, ...list.filter((item) => item.id !== siteId)].slice(0, MAX_RECENT);
}

// Korea has no daylight saving time, so its day is a fixed offset away.
const seoulDay = (at: number) => new Date(at + SEOUL_OFFSET).toISOString().slice(0, 10);

export function recentLabel(at: number, now: number): string {
  const minutes = Math.floor((now - at) / MINUTE);
  if (minutes < 1) return '방금';
  if (minutes < 60) return `${minutes}분 전`;
  const day = seoulDay(at);
  if (day === seoulDay(now)) return `${Math.floor(minutes / 60)}시간 전`;
  if (day === seoulDay(now - 24 * 60 * MINUTE)) return '어제';
  return `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일`;
}
