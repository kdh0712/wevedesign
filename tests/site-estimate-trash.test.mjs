import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import {
  SITE_DELETE_FOREVER_PARTIAL,
  SITE_RESTORE_PARTIAL,
  SITE_TRASH_FAILED,
  SITE_TRASH_PARTIAL,
  TRASHED_SITE_ESTIMATE_DELETE_REFUSED,
  TRASHED_SITE_ESTIMATE_SAVE_REFUSED,
  activeEstimates,
  deleteSiteForeverWithEstimates,
  estimateRestoreFields,
  estimateTrashFields,
  estimatesToDeleteWithSite,
  estimatesToRestoreWithSite,
  estimatesToTrashWithSite,
  isActiveEstimate,
  officeDeleteConfirmText,
  restoreSiteWithEstimates,
  sitesForTrashView,
  trashDeleteForeverConfirmText,
  trashSiteWithEstimates,
  trashedEstimatesNote,
} from '../app/lib/site-estimate-trash.ts';
import { buildMobileSites } from '../app/lib/mobile-overview.ts';
import { slimEstimateSchedules } from '../app/lib/dashboard-schedule.ts';
import { pickWorkLineTarget } from '../app/lib/estimate-work-lines.ts';
import { lockedReceiptIds } from '../app/lib/site-receipts.ts';
import { salesEstimateRefusal } from '../app/lib/sales-estimate.ts';
import { marginChartRows } from '../app/lib/dashboard-margins.ts';
import { estimateSaveConflict, estimateSaveConflictMessage } from '../app/lib/estimate-save-safety.ts';

// 현장 삭제 → 휴지통, 견적 버전과 함께 (critique F9). A site with estimate versions goes to the 휴지통 after one question and
// takes its live versions with it (deletedAt, deletedBy and trashedWithSite = the site); 복구 brings back exactly those, and
// 영구 삭제 removes them with the site.

const TRASHED_AT = '2026-12-12T03:00:00.000Z';
const live = (id, siteId, extra = {}) => ({ _id: id, siteId, ...extra });
const trashedWith = (id, siteId, withSite = siteId, extra = {}) => ({
  _id: id,
  siteId,
  deletedAt: TRASHED_AT,
  deletedBy: '김관리',
  trashedWithSite: withSite,
  ...extra,
});

test('an estimate is active until it carries a deletedAt; null and empty count as active', () => {
  assert.equal(isActiveEstimate({}), true);
  assert.equal(isActiveEstimate({ deletedAt: null }), true);
  assert.equal(isActiveEstimate({ deletedAt: '' }), true);
  assert.equal(isActiveEstimate({ deletedAt: TRASHED_AT }), false);
  assert.equal(isActiveEstimate(null), false);
  assert.equal(isActiveEstimate(undefined), false);
  assert.deepEqual(activeEstimates([live('a', 's1'), trashedWith('b', 's1'), live('c', 's2', { deletedAt: null })]).map((e) => e._id), ['a', 'c']);
});

test('moving a site to the 휴지통 takes only its own live versions', () => {
  const estimates = [live('a', 's1'), live('b', 's1'), trashedWith('c', 's1'), live('d', 's2'), live('', 's1')];
  assert.deepEqual(estimatesToTrashWithSite(estimates, 's1'), ['a', 'b']);
  assert.deepEqual(estimatesToTrashWithSite(estimates, 's3'), []);
  assert.deepEqual(estimatesToTrashWithSite(estimates, ''), []);
});

test('restoring a site brings back exactly the versions that went with it', () => {
  const estimates = [
    trashedWith('a', 's1'),
    trashedWith('b', 's1'),
    live('c', 's1'),
    trashedWith('d', 's2'),
    // Marked for another site (it cannot happen today, but it must not come back with s1).
    trashedWith('e', 's1', 's9'),
    // Trashed without the marker: not one that went with the site.
    { _id: 'f', siteId: 's1', deletedAt: TRASHED_AT },
  ];
  assert.deepEqual(estimatesToRestoreWithSite(estimates, 's1'), ['a', 'b']);
  assert.deepEqual(estimatesToRestoreWithSite(estimates, 's2'), ['d']);
  assert.deepEqual(estimatesToRestoreWithSite(estimates, ''), []);
});

test('permanently deleting a site deletes the versions that went with it, never a live one', () => {
  const estimates = [trashedWith('a', 's1'), live('b', 's1'), trashedWith('c', 's2'), trashedWith('d', 's1', 's9')];
  assert.deepEqual(estimatesToDeleteWithSite(estimates, 's1'), ['a']);
  assert.deepEqual(estimatesToDeleteWithSite(estimates, ''), []);
});

test('the trash fields copy the site trash and name the site; restore clears all three', () => {
  assert.deepEqual(estimateTrashFields({ deletedAt: TRASHED_AT, deletedBy: '김관리' }, 's1'), {
    deletedAt: TRASHED_AT,
    deletedBy: '김관리',
    trashedWithSite: 's1',
  });
  assert.deepEqual(estimateRestoreFields(), { deletedAt: null, deletedBy: null, trashedWithSite: null });
  assert.notEqual(estimateRestoreFields(), estimateRestoreFields(), 'a fresh object each time');
});

test('the delete question stays as it was without linked versions', () => {
  assert.equal(
    officeDeleteConfirmText({ target: "'성수 아파트' 현장을", isAdmin: true }),
    "'성수 아파트' 현장을 삭제할까요?\n삭제한 항목은 휴지통으로 옮겨지며 휴지통에서 복구할 수 있습니다.",
  );
  assert.equal(
    officeDeleteConfirmText({ target: "'성수 아파트' 현장을", isAdmin: false, estimateCount: 0 }),
    "'성수 아파트' 현장을 삭제할까요?\n삭제한 항목은 휴지통으로 옮겨지며 총괄 관리자가 휴지통에서 복구할 수 있습니다.",
  );
  for (const odd of [undefined, -1, Number.NaN, 0.4]) {
    assert.equal(
      officeDeleteConfirmText({ target: "'김고객' 상담을", isAdmin: true, estimateCount: odd }),
      "'김고객' 상담을 삭제할까요?\n삭제한 항목은 휴지통으로 옮겨지며 휴지통에서 복구할 수 있습니다.",
    );
  }
});

test('with linked versions the one question says they go to the 휴지통 and come back with the site', () => {
  assert.equal(
    officeDeleteConfirmText({ target: "'성수 아파트' 현장을", isAdmin: true, estimateCount: 3 }),
    "'성수 아파트' 현장을 삭제할까요?\n연결된 견적 버전 3개도 함께 휴지통으로 옮겨집니다.\n휴지통에서 복구할 수 있습니다. 현장을 복구하면 견적도 함께 복구됩니다.",
  );
  assert.equal(
    officeDeleteConfirmText({ target: '선택한 현장을', isAdmin: false, estimateCount: 1 }),
    '선택한 현장을 삭제할까요?\n연결된 견적 버전 1개도 함께 휴지통으로 옮겨집니다.\n총괄 관리자가 휴지통에서 복구할 수 있습니다. 현장을 복구하면 견적도 함께 복구됩니다.',
  );
});

test('the 영구 삭제 question names the versions that go too', () => {
  assert.equal(
    trashDeleteForeverConfirmText({ target: "'타일 구입' 매출을", isSite: false }),
    "'타일 구입' 매출을 영구 삭제할까요?\n영구 삭제한 항목은 휴지통에서도 사라지며 되돌릴 수 없습니다.",
  );
  assert.equal(
    trashDeleteForeverConfirmText({ target: "'성수 아파트' 현장을", isSite: true, estimateCount: 0 }),
    "'성수 아파트' 현장을 영구 삭제할까요?\n영구 삭제한 항목은 휴지통에서도 사라지며 되돌릴 수 없습니다.\n이 현장의 고객 진행 현황 기록과 사진도 함께 삭제됩니다.",
  );
  assert.equal(
    trashDeleteForeverConfirmText({ target: "'성수 아파트' 현장을", isSite: true, estimateCount: 2 }),
    "'성수 아파트' 현장을 영구 삭제할까요?\n영구 삭제한 항목은 휴지통에서도 사라지며 되돌릴 수 없습니다.\n이 현장의 고객 진행 현황 기록과 사진도 함께 삭제됩니다.\n연결된 견적 버전 2개도 함께 영구 삭제됩니다.",
  );
});

test('a trashed site row says how many versions went with it', () => {
  assert.equal(trashedEstimatesNote(0), '');
  assert.equal(trashedEstimatesNote(undefined), '');
  assert.equal(trashedEstimatesNote(4), '견적 4개 함께');
});

test('the 휴지통 lists trashed sites with their versions, and a live site whose versions are still in it', () => {
  const sites = [
    { _id: 's1', title: '성수', deletedAt: TRASHED_AT, deletedBy: '김관리' },
    { _id: 's2', title: '한남', deletedAt: '2026-12-01T00:00:00.000Z', deletedBy: '이직원' },
    // Restored, but one version failed to come back: it stays in the 휴지통 so 복구 can finish.
    { _id: 's3', title: '옥수', deletedAt: null },
    { _id: 's4', title: '금호' },
  ];
  const estimates = [
    trashedWith('a', 's1'),
    trashedWith('b', 's1'),
    live('c', 's1'),
    trashedWith('d', 's3', 's3', { deletedAt: '2026-12-10T00:00:00.000Z', deletedBy: '박관리' }),
    live('e', 's4'),
    trashedWith('f', 's9'),
  ];
  assert.deepEqual(sitesForTrashView(sites, estimates), [
    { _id: 's1', title: '성수', deletedAt: TRASHED_AT, deletedBy: '김관리', trashedEstimateCount: 2 },
    { _id: 's2', title: '한남', deletedAt: '2026-12-01T00:00:00.000Z', deletedBy: '이직원', trashedEstimateCount: 0 },
    { _id: 's3', title: '옥수', deletedAt: '2026-12-10T00:00:00.000Z', deletedBy: '박관리', trashedEstimateCount: 1 },
  ]);
});

// The write plans run with fake writes that record their order.
const recorder = (failOn = new Set()) => {
  const calls = [];
  const step = (name) => async () => {
    calls.push(name);
    if (failOn.has(name)) throw new Error(`${name} failed`);
  };
  const perId = (name) => async (id) => step(`${name}:${id}`)();
  return { calls, step, perId };
};

test('trash: the versions first, then the site', async () => {
  const { calls, step, perId } = recorder();
  const result = await trashSiteWithEstimates({
    estimateIds: ['a', 'b'],
    trashEstimate: perId('trash'),
    untrashEstimate: perId('untrash'),
    trashSite: step('site'),
  });
  assert.deepEqual(result, { ok: true, estimates: 2 });
  assert.deepEqual(calls, ['trash:a', 'trash:b', 'site']);
});

test('trash: when the site cannot be written, every version moved is put back and the site stays live', async () => {
  const { calls, step, perId } = recorder(new Set(['site']));
  const result = await trashSiteWithEstimates({
    estimateIds: ['a', 'b'],
    trashEstimate: perId('trash'),
    untrashEstimate: perId('untrash'),
    trashSite: step('site'),
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, SITE_TRASH_FAILED);
  assert.deepEqual(result.stillHidden, []);
  assert.match(String(result.cause), /site failed/);
  assert.deepEqual(calls, ['trash:a', 'trash:b', 'site', 'untrash:b', 'untrash:a']);
});

test('trash: a version that cannot be moved stops it before the site, and the ones moved go back', async () => {
  const { calls, step, perId } = recorder(new Set(['trash:b']));
  const result = await trashSiteWithEstimates({
    estimateIds: ['a', 'b', 'c'],
    trashEstimate: perId('trash'),
    untrashEstimate: perId('untrash'),
    trashSite: step('site'),
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, SITE_TRASH_FAILED);
  assert.deepEqual(calls, ['trash:a', 'trash:b', 'untrash:a']);
});

test('trash: if a version cannot be put back either, the answer says so and names it', async () => {
  const { calls, step, perId } = recorder(new Set(['site', 'untrash:a']));
  const result = await trashSiteWithEstimates({
    estimateIds: ['a', 'b'],
    trashEstimate: perId('trash'),
    untrashEstimate: perId('untrash'),
    trashSite: step('site'),
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, SITE_TRASH_PARTIAL);
  assert.deepEqual(result.stillHidden, ['a']);
  assert.deepEqual(calls, ['trash:a', 'trash:b', 'site', 'untrash:b', 'untrash:a']);
});

test('trash: a site without versions is just trashed', async () => {
  const { calls, step, perId } = recorder();
  assert.deepEqual(
    await trashSiteWithEstimates({ estimateIds: [], trashEstimate: perId('trash'), untrashEstimate: perId('untrash'), trashSite: step('site') }),
    { ok: true, estimates: 0 },
  );
  assert.deepEqual(calls, ['site']);
});

test('restore: the site first, then its versions', async () => {
  const { calls, step, perId } = recorder();
  const result = await restoreSiteWithEstimates({ siteTrashed: true, estimateIds: ['a', 'b'], restoreSite: step('site'), restoreEstimate: perId('restore') });
  assert.deepEqual(result, { ok: true, estimates: 2 });
  assert.deepEqual(calls, ['site', 'restore:a', 'restore:b']);
});

test('restore: a site that cannot be restored leaves its versions alone and throws', async () => {
  const { calls, step, perId } = recorder(new Set(['site']));
  await assert.rejects(
    restoreSiteWithEstimates({ siteTrashed: true, estimateIds: ['a'], restoreSite: step('site'), restoreEstimate: perId('restore') }),
    /site failed/,
  );
  assert.deepEqual(calls, ['site']);
});

test('restore: a version that fails does not stop the others, and the answer asks for another click', async () => {
  const { calls, step, perId } = recorder(new Set(['restore:a']));
  const result = await restoreSiteWithEstimates({ siteTrashed: true, estimateIds: ['a', 'b'], restoreSite: step('site'), restoreEstimate: perId('restore') });
  assert.equal(result.ok, false);
  assert.equal(result.error, SITE_RESTORE_PARTIAL);
  assert.equal(result.error, '현장은 복구했지만 견적 일부를 복구하지 못했습니다. 다시 복구를 눌러 주세요.');
  assert.deepEqual(result.failed, ['a']);
  assert.deepEqual(calls, ['site', 'restore:a', 'restore:b']);
});

test('restore is idempotent: a site already live is not written again, its versions still in the 휴지통 are', async () => {
  const { calls, step, perId } = recorder();
  const result = await restoreSiteWithEstimates({ siteTrashed: false, estimateIds: ['a'], restoreSite: step('site'), restoreEstimate: perId('restore') });
  assert.deepEqual(result, { ok: true, estimates: 1 });
  assert.deepEqual(calls, ['restore:a']);
});

test('영구 삭제: the versions first; one that fails keeps the site in the 휴지통 for another try', async () => {
  const ok = recorder();
  assert.deepEqual(
    await deleteSiteForeverWithEstimates({ estimateIds: ['a', 'b'], deleteEstimate: ok.perId('delete'), deleteSiteAndRecords: ok.step('site') }),
    { ok: true, estimates: 2 },
  );
  assert.deepEqual(ok.calls, ['delete:a', 'delete:b', 'site']);

  const failing = recorder(new Set(['delete:a']));
  const result = await deleteSiteForeverWithEstimates({
    estimateIds: ['a', 'b'],
    deleteEstimate: failing.perId('delete'),
    deleteSiteAndRecords: failing.step('site'),
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, SITE_DELETE_FOREVER_PARTIAL);
  assert.deepEqual(failing.calls, ['delete:a']);
});

test('a version that went to the 휴지통 is read-only: saving or deleting it is refused with a clear message', () => {
  const base = '2026-12-01T00:00:00.000Z';
  const stored = { updatedAt: base, deletedAt: TRASHED_AT, trashedWithSite: 's1' };
  assert.equal(estimateSaveConflict(stored, { existingId: 'e1', baseUpdatedAt: base }), 'trashed');
  assert.equal(estimateSaveConflict(stored, { existingId: 'e1' }), 'trashed');
  assert.equal(estimateSaveConflict({ updatedAt: base, deletedAt: null }, { existingId: 'e1', baseUpdatedAt: base }), '');
  assert.equal(estimateSaveConflictMessage('trashed'), TRASHED_SITE_ESTIMATE_SAVE_REFUSED);
  assert.match(TRASHED_SITE_ESTIMATE_SAVE_REFUSED, /휴지통/);
  assert.equal(TRASHED_SITE_ESTIMATE_DELETE_REFUSED, '휴지통에 있는 현장의 견적이라 삭제하지 않았습니다. 휴지통에서 현장을 복구한 뒤 다시 시도해 주세요.');
});

// Every pure reader of estimate versions skips the ones in the 휴지통.
test('the readers skip trashed versions: phone schedule, dashboard calendar, work line target, receipts, sales, margins', () => {
  const schedule = JSON.stringify([{ id: 't1', name: '철거', startDate: '2026-12-10', endDate: '2026-12-12', durationDays: 3 }]);
  const trashed = trashedWith('old', 's1', 's1', { versionType: 'final', updatedAt: '2026-12-11T00:00:00.000Z', scheduleJson: schedule, workLinesJson: JSON.stringify([{ receiptId: 'rc-aaaaaaaaaaaaaaaaaaaaaaaa' }]) });
  const kept = live('new', 's1', { versionType: 'draft', updatedAt: '2026-12-01T00:00:00.000Z', scheduleJson: '[]', customerEstimateTotal: 1000 });

  const [site] = buildMobileSites({ sites: [{ _id: 's1', title: '성수', status: '시공중' }], estimates: [trashed, kept], today: '2026-12-11', showVendors: false });
  assert.equal(site.schedule, null, 'the phone does not show the trashed schedule');

  const slim = slimEstimateSchedules([trashed, kept], { showVendors: false });
  assert.equal('scheduleJson' in slim[0], false, 'the dashboard calendar does not use the trashed schedule');

  assert.equal(pickWorkLineTarget([trashed, kept])?._id, 'new');
  assert.equal(lockedReceiptIds([trashed], 's1').size, 0);
  assert.match(salesEstimateRefusal('s1', trashed) || '', /삭제된 견적 버전/);
  const rows = marginChartRows([{ _id: 's1', title: '성수', status: '시공중' }], [trashed, kept]);
  assert.equal(rows[0]?.estimateId, 'new');
});

// Route-level readers: the Sanity queries filter in GROQ, the Firestore reads with the shared helper.
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the Sanity estimate queries leave trashed versions out', () => {
  const office = source('app/api/manager/office/route.ts');
  assert.match(office, /"estimates": \*\[_type == "siteEstimate" && !defined\(deletedAt\)\]/);
  const estimate = source('app/api/manager/estimate/route.ts');
  assert.match(estimate, /const allEstimatesGroq = `\*\[_type == "siteEstimate" && !defined\(deletedAt\)\]/);
  assert.match(estimate, /const siteEstimatesGroq = `\*\[_type == "siteEstimate" && siteId == \$siteId && !defined\(deletedAt\)\]/);
});

// Any file that reads the estimate collection must use the shared rule; the exceptions say why.
const NOT_READERS = new Map([
  ['app/lib/office-changes.ts', 'names the collection for the change marker only'],
  ['app/api/manager/migrate-firestore/route.ts', 'copies Sanity into Firestore and carries the trash fields over'],
]);
const FILTER_MARKERS = [/isActiveEstimate/, /activeEstimates\(/, /!defined\(deletedAt\)/, /pickWorkLineTarget/, /lockedReceiptIds/, /buildMobileSites/, /salesEstimateRefusal/];

const walk = (dir) =>
  readdirSync(new URL(`../${dir}`, import.meta.url)).flatMap((name) => {
    const path = `${dir}/${name}`;
    return statSync(new URL(`../${path}`, import.meta.url)).isDirectory() ? walk(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

test('every file that reads estimate versions applies the active-estimate rule', () => {
  const readers = walk('app').filter((path) => /['"]siteEstimates?['"]|_type == "siteEstimate"/.test(source(path)));
  assert.ok(readers.length >= 8, `found ${readers.length} readers`);
  for (const path of readers) {
    if (NOT_READERS.has(path)) continue;
    assert.ok(
      FILTER_MARKERS.some((marker) => marker.test(source(path))),
      `${path} reads estimate versions without skipping the ones in the 휴지통`,
    );
  }
  assert.match(source('app/api/manager/migrate-firestore/route.ts'), /defined\(deletedAt\) => \{ deletedAt, deletedBy, trashedWithSite \}/);
});
