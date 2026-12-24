// 홈페이지 연혁 벽 (시안 I): one horizontal line, each year hangs above or below it on a thin line, with its site
// names and an optional photo. The manager places every year by dragging it on the same wall (app/lib/history-wall.tsx).

export type HistorySide = 'up' | 'down';

export type HistoryItem = {
  key: string;
  year: string;
  /** One site name per entry, shown one per line. */
  sites: string[];
  /** Left edge of the year's block, in % of the wall's width. */
  x: number;
  side: HistorySide;
  /** Length of the thin line between the main line and the block, in px. */
  len: number;
  /** Photo URL (a Sanity asset uploaded from the manager), or ''. */
  photo: string;
};

/** A block is 180px on a 1280px wall (about 14%), so its left edge stops here to keep it on the wall. */
export const HISTORY_X_MAX = 86;
export const HISTORY_LEN_MIN = 16;
export const HISTORY_LEN_MAX = 280;
export const HISTORY_MAX_ITEMS = 30;
export const HISTORY_MAX_SITES = 12;
const YEAR_MAX_LENGTH = 12;
const SITE_MAX_LENGTH = 60;

const UP_LENS = [140, 56, 30, 116, 190];
const DOWN_LENS = [40, 124, 56, 150, 84];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');
const cleanKey = (value: unknown) => text(value).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);

function readSites(value: unknown): string[] {
  const lines = Array.isArray(value) ? value.map(text) : text(value).split(/\r?\n/);
  return lines
    .map((line) => line.trim().slice(0, SITE_MAX_LENGTH))
    .filter(Boolean)
    .slice(0, HISTORY_MAX_SITES);
}

function readPhoto(value: unknown): string {
  const url = text(value);
  return /^https:\/\/cdn\.sanity\.io\//.test(url) ? url : '';
}

/**
 * Turns whatever was saved or sent (Sanity rows with `_key` and `sites` as text, or the manager's drafts with `key`
 * and `sites` as a list) into clean items: numbers kept on the wall, empty years dropped, at most 30.
 */
export function readHistoryItems(raw: unknown): HistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const items: HistoryItem[] = [];
  const seen = new Set<string>();

  raw.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const row = entry as Record<string, unknown>;
    const year = text(row.year).slice(0, YEAR_MAX_LENGTH);
    const sites = readSites(row.sites);
    if (!year && sites.length === 0) return;

    let key = cleanKey(row.key ?? row._key) || `history-${index}`;
    while (seen.has(key)) key = `${key}-${index}`;
    seen.add(key);

    const x = Number(row.x);
    const len = Number(row.len);
    items.push({
      key,
      year,
      sites,
      x: Number.isFinite(x) ? Math.round(clamp(x, 0, HISTORY_X_MAX) * 10) / 10 : 0,
      side: row.side === 'down' ? 'down' : row.side === 'up' ? 'up' : index % 2 === 0 ? 'up' : 'down',
      len: Number.isFinite(len) ? Math.round(clamp(len, HISTORY_LEN_MIN, HISTORY_LEN_MAX)) : UP_LENS[0],
      photo: readPhoto(row.photo),
    });
  });

  return items.slice(0, HISTORY_MAX_ITEMS);
}

/** The rows written to Sanity (siteSettings.historyItems). */
export function toStoredHistoryItems(items: HistoryItem[]) {
  return items.map((item) => ({
    _type: 'object',
    _key: item.key,
    year: item.year,
    sites: item.sites.join('\n'),
    x: item.x,
    side: item.side,
    len: item.len,
    photo: item.photo,
  }));
}

/** Left to right on the wall is past to present; phones read the same order top to bottom. */
export function historyInReadingOrder(items: HistoryItem[]): HistoryItem[] {
  return [...items].sort((a, b) => a.x - b.x || a.year.localeCompare(b.year));
}

/** Spreads years evenly from left to right, alternating above and below with uneven line lengths. */
export function layoutHistoryItems(entries: Array<{ key?: string; year: string; sites: string[]; photo?: string }>): HistoryItem[] {
  const count = entries.length;
  const first = 3;
  const last = Math.min(80, HISTORY_X_MAX);
  return entries.slice(0, HISTORY_MAX_ITEMS).map((entry, index) => {
    const side: HistorySide = index % 2 === 0 ? 'up' : 'down';
    const lens = side === 'up' ? UP_LENS : DOWN_LENS;
    return {
      key: entry.key || `history-${index}`,
      year: entry.year,
      sites: entry.sites,
      x: count <= 1 ? first : Math.round((first + ((last - first) * index) / (count - 1)) * 10) / 10,
      side,
      len: lens[Math.floor(index / 2) % lens.length],
      photo: entry.photo || '',
    };
  });
}

/** [시공 사례에서 불러오기]: one year per distinct project year (4 digits), oldest first, its project titles as sites. */
export function historyFromProjects(projects: Array<{ title?: string; year?: string }>): HistoryItem[] {
  const byYear = new Map<string, string[]>();
  for (const project of projects) {
    const year = (text(project.year).match(/\d{4}/) || [''])[0];
    const title = text(project.title);
    if (!year || !title) continue;
    byYear.set(year, [...(byYear.get(year) || []), title]);
  }
  const entries = [...byYear.keys()]
    .sort()
    .map((year) => ({ key: `history-${year}`, year, sites: (byYear.get(year) || []).slice(0, HISTORY_MAX_SITES) }));
  return layoutHistoryItems(entries);
}

/** The newest year written on the wall (for the big year at the right end), or the fallback. */
export function historyLatestYear(items: HistoryItem[], fallback: string): string {
  const years = items.map((item) => Number((item.year.match(/\d{4}/) || [''])[0])).filter((year) => year > 0);
  return years.length ? String(Math.max(...years)) : fallback;
}

/** A year's block as drawn on the wide wall, in px: `left` is its thin line, `width` reaches the end of its text. */
export type MeasuredBlock = { side: HistorySide; left: number; width: number; len: number; height: number };

/** Gap between the main line and the big years at both ends (.hw-end in globals.css). */
export const HISTORY_END_GAP = 18;

/**
 * The big year at the right end hangs below the line, unless years placed there run into it: then it goes to the side
 * where they cover it less. Years are placed by hand in the manager, so either side can be the crowded one.
 */
export function historyEndSide(blocks: MeasuredBlock[], wallWidth: number, end: { width: number; height: number }): HistorySide {
  const clear = 12;
  const endLeft = wallWidth - end.width - clear;
  const endReach = HISTORY_END_GAP + end.height + clear;
  const covered = { up: 0, down: 0 };
  for (const block of blocks) {
    const across = Math.min(block.left + block.width, wallWidth) - Math.max(block.left, endLeft);
    // Left of the end year only the text can touch it; a thin line inside its area always crosses it.
    const from = block.left >= endLeft ? 0 : block.len;
    const along = Math.min(block.len + block.height, endReach) - from;
    if (across > 0 && along > 0) covered[block.side] += across * along;
  }
  return covered.down > covered.up ? 'up' : 'down';
}

/**
 * 'OUR HISTORY | 우리의 발자취' is one title said twice. On a phone it breaks right before the bar, so only `main` shows
 * there and `lead` joins it from tablets up.
 */
export function splitBarTitle(title: string): { lead: string; main: string } {
  const at = title.lastIndexOf('|');
  const main = title.slice(at + 1).trim();
  if (at <= 0 || !main) return { lead: '', main: title };
  return { lead: `${title.slice(0, at).trim()} | `, main };
}

/** [+ 연도 추가]: a new empty year in the widest gap on the wall, on the side that has fewer years. */
export function newHistoryItem(items: HistoryItem[], key: string): HistoryItem {
  const xs = [0, ...historyInReadingOrder(items).map((item) => item.x), HISTORY_X_MAX].sort((a, b) => a - b);
  let x = HISTORY_X_MAX / 2;
  let widest = -1;
  for (let i = 1; i < xs.length; i += 1) {
    if (xs[i] - xs[i - 1] > widest) {
      widest = xs[i] - xs[i - 1];
      x = (xs[i] + xs[i - 1]) / 2;
    }
  }
  const ups = items.filter((item) => item.side === 'up').length;
  const side: HistorySide = ups <= items.length - ups ? 'up' : 'down';
  return { key, year: '', sites: [], x: Math.round(clamp(x, 0, HISTORY_X_MAX) * 10) / 10, side, len: side === 'up' ? 90 : 60, photo: '' };
}

/**
 * Dragging a block on the wall (all in px, measured from the wall's top-left corner): the block's left edge sets x,
 * and whether its middle is above or below the main line sets the side; the gap to the line is the line length.
 */
export function placeDraggedBlock(input: { blockLeft: number; blockTop: number; blockHeight: number; wallWidth: number; axisY: number }) {
  const { blockLeft, blockTop, blockHeight, wallWidth, axisY } = input;
  const x = wallWidth > 0 ? clamp((blockLeft / wallWidth) * 100, 0, HISTORY_X_MAX) : 0;
  const side: HistorySide = blockTop + blockHeight / 2 < axisY ? 'up' : 'down';
  const gap = side === 'up' ? axisY - (blockTop + blockHeight) : blockTop - axisY;
  return {
    x: Math.round(x * 10) / 10,
    side,
    len: Math.round(clamp(gap, HISTORY_LEN_MIN, HISTORY_LEN_MAX)),
  };
}
