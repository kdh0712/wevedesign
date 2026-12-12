// 일일 보고서 기록 (brief F5): the daily report window's history, kept per site in this browser's IndexedDB under the
// key the localStorage records used (weve-daily-reports-<site id>). The rules (cap, merge, migrate, delete) are in
// app/lib/report-history.ts. The records stay in this browser only; they are not sent to the server.
import {
  addReportRecords,
  migrateLegacyReports,
  readLegacyReportRecords,
  readReportRecords,
  removeReportRecord,
  reportHistoryKey,
  retryIfConnectionClosed,
  type DailyReportRecord,
} from '../lib/report-history';

const DB_NAME = 'weve-manager';
const STORE = 'daily-reports';

let opening: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (opening) return opening;
  const next = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => {
      const database = request.result;
      // Once this connection is closed, the next request opens a fresh one.
      const forget = () => {
        if (opening === next) opening = null;
      };
      database.onversionchange = () => {
        database.close();
        forget();
      };
      // The browser closed it by itself (site data cleared, storage trouble).
      database.onclose = forget;
      resolve(database);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('IndexedDB is blocked by another window'));
  });
  opening = next;
  next.catch(() => {
    if (opening === next) opening = null;
  });
  return next;
}

type RecordsChange = (stored: DailyReportRecord[] | undefined) => DailyReportRecord[] | null;

// Reads the site's list and writes change's answer (null: write nothing) in one transaction, so two windows cannot
// overwrite each other's reports. Resolves with the list as stored once the transaction has finished; rejects on failure.
// A connection the browser has closed meanwhile is opened again and the transaction runs once more.
function updateRecords(key: string, change: RecordsChange): Promise<DailyReportRecord[]> {
  return retryIfConnectionClosed(
    () => runTransaction(key, change),
    () => {
      opening = null;
    },
  );
}

async function runTransaction(key: string, change: RecordsChange): Promise<DailyReportRecord[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    let result: DailyReportRecord[] = [];
    const read = store.get(key);
    read.onsuccess = () => {
      const stored = read.result === undefined ? undefined : readReportRecords(read.result);
      const next = change(stored);
      result = next ?? stored ?? [];
      if (next) store.put(next, key);
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = () => reject(transaction.error ?? new Error('report history transaction failed'));
    transaction.onabort = () => reject(transaction.error ?? new Error('report history transaction failed'));
  });
}

function readLegacy(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

// The site's reports. The first time, the records still in localStorage move into IndexedDB and the localStorage key is
// removed. Never rejects: if IndexedDB cannot be used, the localStorage records (if any) are shown as before.
export async function loadReportHistory(siteId: string): Promise<DailyReportRecord[]> {
  const key = reportHistoryKey(siteId);
  const legacyRaw = readLegacy(key);
  let removeLegacy = false;
  try {
    const records = await updateRecords(key, (stored) => {
      const migration = migrateLegacyReports(stored, legacyRaw);
      removeLegacy = migration.removeLegacy;
      return migration.write ? migration.records : null;
    });
    if (removeLegacy) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Moved already; the old copy is read again next time and merges without duplicates.
      }
    }
    return records;
  } catch {
    return readLegacyReportRecords(legacyRaw);
  }
}

// Adds new reports first (at most 60 kept). Rejects when they could not be stored.
export function addReportHistory(siteId: string, created: readonly DailyReportRecord[]) {
  return updateRecords(reportHistoryKey(siteId), (stored) => addReportRecords(stored ?? [], created));
}

// Deletes one report. Rejects when it could not be deleted.
export function removeReportHistory(siteId: string, id: string) {
  return updateRecords(reportHistoryKey(siteId), (stored) => removeReportRecord(stored ?? [], id));
}
