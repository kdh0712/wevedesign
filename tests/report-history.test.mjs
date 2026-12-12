import test from 'node:test';
import assert from 'node:assert/strict';
import {
  REPORT_DELETE_FAILED,
  REPORT_HISTORY_LIMIT,
  REPORT_SAVE_FAILED,
  addReportRecords,
  mergeReportRecords,
  migrateLegacyReports,
  readLegacyReportRecords,
  readReportRecords,
  removeReportRecord,
  reportHistoryKey,
  retryIfConnectionClosed,
} from '../app/lib/report-history.ts';

// 일일 보고서 기록 (brief F5): the report images made in the daily report window are kept per site in IndexedDB
// (app/manager-weve-7519/report-history-store.ts). These are its pure rules.

const record = (id, extra = {}) => ({
  id,
  reportDate: '2026-12-12',
  title: `2026-12-12 일일보고서 ${id}`,
  customerName: '홍길동',
  siteTitle: '평촌 어바인퍼스트',
  workDetail: '목공 진행',
  imageDataUrl: `data:image/jpeg;base64,${id}`,
  createdAt: '2026-12-12T01:00:00.000Z',
  ...extra,
});

test('the per-site key and the 60-record cap stay as they were', () => {
  assert.equal(reportHistoryKey('site-1'), 'weve-daily-reports-site-1');
  assert.equal(REPORT_HISTORY_LIMIT, 60);
});

test('the failure messages say the image itself was already downloaded', () => {
  assert.equal(REPORT_SAVE_FAILED, '보고서 이미지는 다운로드했지만 기록 저장에 실패했습니다.');
  assert.match(REPORT_DELETE_FAILED, /다운로드한 이미지/);
});

test('readReportRecords keeps well-formed records and drops the rest', () => {
  assert.deepEqual(readReportRecords(undefined), []);
  assert.deepEqual(readReportRecords({ id: 'a' }), []);
  assert.deepEqual(readReportRecords([record('a'), null, { id: 'b' }, { imageDataUrl: 'x' }, 'text']), [record('a')]);
});

test('readReportRecords fills missing text fields with empty strings', () => {
  assert.deepEqual(readReportRecords([{ id: 'a', imageDataUrl: 'data:x' }]), [
    { id: 'a', reportDate: '', title: '', customerName: '', siteTitle: '', workDetail: '', imageDataUrl: 'data:x', createdAt: '' },
  ]);
});

test('readLegacyReportRecords reads the old localStorage value; a broken one reads as none', () => {
  assert.deepEqual(readLegacyReportRecords(null), []);
  assert.deepEqual(readLegacyReportRecords('not json'), []);
  assert.deepEqual(readLegacyReportRecords(JSON.stringify([record('a'), record('b')])), [record('a'), record('b')]);
});

test('mergeReportRecords keeps order, drops repeated ids and caps at 60', () => {
  assert.deepEqual(mergeReportRecords([record('a'), record('b')], [record('b'), record('c')]).map((item) => item.id), ['a', 'b', 'c']);
  const many = Array.from({ length: 70 }, (_, index) => record(`r${index}`));
  const merged = mergeReportRecords(many.slice(0, 40), many.slice(40));
  assert.equal(merged.length, 60);
  assert.equal(merged[0].id, 'r0');
  assert.equal(merged[59].id, 'r59');
});

test('addReportRecords puts the new reports first and drops the oldest past 60', () => {
  const stored = Array.from({ length: 60 }, (_, index) => record(`old${index}`));
  const next = addReportRecords(stored, [record('new0'), record('new1')]);
  assert.equal(next.length, 60);
  assert.deepEqual(next.slice(0, 3).map((item) => item.id), ['new0', 'new1', 'old0']);
  assert.equal(next[59].id, 'old57');
});

test('removeReportRecord deletes one record by id', () => {
  const records = [record('a'), record('b'), record('c')];
  assert.deepEqual(removeReportRecord(records, 'b').map((item) => item.id), ['a', 'c']);
  assert.deepEqual(removeReportRecord(records, 'x').map((item) => item.id), ['a', 'b', 'c']);
});

test('migrateLegacyReports moves the old localStorage records once and says to remove the key', () => {
  const legacy = JSON.stringify([record('a'), record('b')]);
  assert.deepEqual(migrateLegacyReports(undefined, legacy), { records: [record('a'), record('b')], write: true, removeLegacy: true });
});

test('migrateLegacyReports with no old key leaves the store as it is', () => {
  assert.deepEqual(migrateLegacyReports([record('a')], null), { records: [record('a')], write: false, removeLegacy: false });
  assert.deepEqual(migrateLegacyReports(undefined, null), { records: [], write: false, removeLegacy: false });
});

test('migrateLegacyReports keeps what the store already has and adds only old records it lacks', () => {
  const result = migrateLegacyReports([record('n'), record('a')], JSON.stringify([record('a'), record('o')]));
  assert.deepEqual(result.records.map((item) => item.id), ['n', 'a', 'o']);
  assert.equal(result.write, true);
  assert.equal(result.removeLegacy, true);
});

test('migrateLegacyReports removes a broken old value without writing anything', () => {
  assert.deepEqual(migrateLegacyReports([record('a')], 'not json'), { records: [record('a')], write: false, removeLegacy: true });
});

test('migrateLegacyReports caps the merged list at 60', () => {
  const legacy = JSON.stringify(Array.from({ length: 50 }, (_, index) => record(`o${index}`)));
  const stored = Array.from({ length: 20 }, (_, index) => record(`n${index}`));
  const result = migrateLegacyReports(stored, legacy);
  assert.equal(result.records.length, 60);
  assert.equal(result.records[0].id, 'n0');
  assert.equal(result.records[59].id, 'o39');
});

// The browser can close the IndexedDB connection (storage cleared, another tab upgrading); the store then opens it again.
const closedError = () => Object.assign(new Error('The database connection is closing.'), { name: 'InvalidStateError' });

test('retryIfConnectionClosed tries once more, on a fresh connection, after a closed connection', async () => {
  let attempts = 0;
  let reopened = 0;
  const result = await retryIfConnectionClosed(
    async () => {
      attempts += 1;
      if (attempts === 1) throw closedError();
      return 'saved';
    },
    () => {
      reopened += 1;
    },
  );
  assert.equal(result, 'saved');
  assert.equal(attempts, 2);
  assert.equal(reopened, 1);
});

test('retryIfConnectionClosed gives up after the second closed connection', async () => {
  let attempts = 0;
  await assert.rejects(
    retryIfConnectionClosed(
      async () => {
        attempts += 1;
        throw closedError();
      },
      () => {},
    ),
    { name: 'InvalidStateError' },
  );
  assert.equal(attempts, 2);
});

test('retryIfConnectionClosed does not retry other failures (a full disk stays a failure)', async () => {
  let attempts = 0;
  await assert.rejects(
    retryIfConnectionClosed(
      async () => {
        attempts += 1;
        throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      },
      () => {},
    ),
    { name: 'QuotaExceededError' },
  );
  assert.equal(attempts, 1);
});
