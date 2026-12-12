// 일일 보고서 기록 (brief F5): the report images made in the daily report window, kept per site in this browser.
// Each record holds a full JPEG data URL, which filled localStorage (about 5MB) quickly, so they now live in IndexedDB
// (app/manager-weve-7519/report-history-store.ts). These are the pure rules: cap, merge, migrate and delete.

export type DailyReportRecord = {
  id: string;
  reportDate: string;
  title: string;
  customerName: string;
  siteTitle: string;
  workDetail: string;
  imageDataUrl: string;
  createdAt: string;
};

export const REPORT_HISTORY_LIMIT = 60;

export const REPORT_SAVE_FAILED = '보고서 이미지는 다운로드했지만 기록 저장에 실패했습니다.';
export const REPORT_DELETE_FAILED = '보고서 기록을 지우지 못했습니다. 다운로드한 이미지 파일은 그대로 있습니다.';

// The same key the localStorage records used, now the record's key in IndexedDB.
export function reportHistoryKey(siteId: string) {
  return `weve-daily-reports-${siteId}`;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

// Well-formed records only (an id and an image); missing text fields read as ''.
export function readReportRecords(value: unknown): DailyReportRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const raw = item as Record<string, unknown>;
    if (!text(raw.id) || !text(raw.imageDataUrl)) return [];
    return [
      {
        id: text(raw.id),
        reportDate: text(raw.reportDate),
        title: text(raw.title),
        customerName: text(raw.customerName),
        siteTitle: text(raw.siteTitle),
        workDetail: text(raw.workDetail),
        imageDataUrl: text(raw.imageDataUrl),
        createdAt: text(raw.createdAt),
      },
    ];
  });
}

// The old localStorage value (a JSON array). A broken one reads as no records.
export function readLegacyReportRecords(raw: string | null): DailyReportRecord[] {
  if (!raw) return [];
  try {
    return readReportRecords(JSON.parse(raw));
  } catch {
    return [];
  }
}

// first, then the records of second that first lacks; newest first, at most REPORT_HISTORY_LIMIT.
export function mergeReportRecords(first: readonly DailyReportRecord[], second: readonly DailyReportRecord[]): DailyReportRecord[] {
  const seen = new Set<string>();
  const merged: DailyReportRecord[] = [];
  for (const item of [...first, ...second]) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
    if (merged.length === REPORT_HISTORY_LIMIT) break;
  }
  return merged;
}

// New reports go first; past the cap the oldest drop off.
export function addReportRecords(stored: readonly DailyReportRecord[], created: readonly DailyReportRecord[]) {
  return mergeReportRecords(created, stored);
}

export function removeReportRecord(records: readonly DailyReportRecord[], id: string) {
  return records.filter((item) => item.id !== id);
}

// Once per site: the records still in localStorage join what IndexedDB holds (stored: undefined when it holds nothing).
// write: whether IndexedDB needs the merged list; removeLegacy: whether the localStorage key can go (after the write).
export function migrateLegacyReports(stored: readonly DailyReportRecord[] | undefined, legacyRaw: string | null) {
  const current = stored ? [...stored] : [];
  if (legacyRaw === null) return { records: current, write: false, removeLegacy: false };
  const legacy = readLegacyReportRecords(legacyRaw);
  if (!legacy.length) return { records: current, write: false, removeLegacy: true };
  return { records: mergeReportRecords(current, legacy), write: true, removeLegacy: true };
}

// The browser may close the IndexedDB connection under the page (site data cleared, another tab upgrading the
// database); a transaction on it then fails with InvalidStateError. reopen drops the cached connection, and the attempt
// runs once more on a fresh one. Any other failure (a full disk, say) is not retried.
export async function retryIfConnectionClosed<T>(attempt: () => Promise<T>, reopen: () => void): Promise<T> {
  try {
    return await attempt();
  } catch (error) {
    if ((error as { name?: string } | null)?.name !== 'InvalidStateError') throw error;
    reopen();
    return attempt();
  }
}
