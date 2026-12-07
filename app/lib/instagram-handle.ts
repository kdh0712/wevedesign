// The Instagram account shown on the 현장소식 (daily report) image, read from the 홈페이지 설정's 인스타그램 링크 so a new
// account needs no code change. The 대표 confirmed instagram.com/weve._design as the current account on 2026-12-07.
export const DEFAULT_INSTAGRAM_HANDLE = 'weve._design';

// Instagram user names: letters, digits, '.' and '_', at most 30.
const HANDLE = /^[A-Za-z0-9._]{1,30}$/;
// First path parts that are Instagram pages, not accounts.
const NOT_ACCOUNTS = new Set(['p', 'reel', 'reels', 'tv', 'stories', 'explore', 'accounts', 'direct', 'about', 'developer', 'legal']);

export function instagramHandle(link?: string | null): string {
  const text = (link ?? '').trim();
  if (!text) return DEFAULT_INSTAGRAM_HANDLE;
  const bare = text.replace(/^@/, '');
  if (!text.includes('/') && !/instagram\.com/i.test(text) && HANDLE.test(bare)) return bare;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    const host = url.hostname.toLowerCase();
    if (host !== 'instagram.com' && !host.endsWith('.instagram.com')) return DEFAULT_INSTAGRAM_HANDLE;
    const first = url.pathname.split('/').filter(Boolean)[0] || '';
    return HANDLE.test(first) && !NOT_ACCOUNTS.has(first.toLowerCase()) ? first : DEFAULT_INSTAGRAM_HANDLE;
  } catch {
    return DEFAULT_INSTAGRAM_HANDLE;
  }
}

export function instagramProfileUrl(handle: string): string {
  return `https://instagram.com/${handle}`;
}
