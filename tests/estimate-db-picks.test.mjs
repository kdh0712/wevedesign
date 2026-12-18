import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dbPickKey,
  dbPickSelectionState,
  groupDbPicks,
  makeDbPick,
  materialPickKey,
  orderedDbPicks,
  pickProcessLabel,
  refreshDbPickMaterial,
  refreshDbPicks,
  toggleDbPick,
  toggleDbPicks,
} from '../app/lib/estimate-db-picks.ts';

const demolition = (id, name) => ({ _id: id, category: '철거', process: '철거', name, unitPrice: 100000 });
const carpentry = (id, name) => ({ _id: id, category: '내부 공사', process: '목공', name, unitPrice: 18000 });

test('materialPickKey falls back to 분류-공종-품명-규격 without an _id', () => {
  assert.equal(materialPickKey({ category: '철거', process: '철거', name: '폐기물 처리', spec: '1톤' }), '철거-철거-폐기물 처리-1톤');
  assert.equal(materialPickKey({ _id: 'm1', name: 'x' }), 'm1');
});

test('a pick key ignores the DB the item was picked from', () => {
  const material = demolition('m1', '거실 바닥재 철거');
  const fromEstimate = makeDbPick(material, 'estimate');
  const fromFull = makeDbPick(material, 'full');
  assert.equal(fromEstimate.key, fromFull.key);
  assert.deepEqual(toggleDbPick([fromEstimate], fromFull), []);
});

test('common option keys differ from each other and from the 공통 item itself', () => {
  const common = { _id: 'c1', category: '철거', process: '철거', name: '공통', commonOptions: ['보양 작업', '엘리베이터 보양'] };
  const keys = [dbPickKey(common), dbPickKey(common, '보양 작업'), dbPickKey(common, '엘리베이터 보양')];
  assert.equal(new Set(keys).size, 3);
  assert.equal(makeDbPick(common, 'estimate', '보양 작업').commonOption, '보양 작업');
  assert.equal(makeDbPick(common, 'estimate').commonOption, '');
});

test('toggleDbPick adds a missing pick at the end and removes a picked one', () => {
  const a = makeDbPick(demolition('a', 'A'), 'estimate');
  const b = makeDbPick(demolition('b', 'B'), 'estimate');
  assert.deepEqual(toggleDbPick([], a), [a]);
  assert.deepEqual(toggleDbPick([a], a), []);
  assert.deepEqual(toggleDbPick([a], b), [a, b]);
});

test('toggleDbPicks adds the missing candidates, then takes only the candidates out again', () => {
  const x = makeDbPick(carpentry('x', 'X'), 'estimate');
  const a = makeDbPick(demolition('a', 'A'), 'estimate');
  const b = makeDbPick(demolition('b', 'B'), 'estimate');
  const added = toggleDbPicks([x, a], [a, b]);
  assert.deepEqual(added, [x, a, b]);
  assert.deepEqual(toggleDbPicks(added, [a, b]), [x]);
});

test('dbPickSelectionState tells whether all, some or none of the candidates are picked', () => {
  const a = makeDbPick(demolition('a', 'A'), 'estimate');
  const b = makeDbPick(demolition('b', 'B'), 'estimate');
  assert.equal(dbPickSelectionState([a], [a, b]), 'some');
  assert.equal(dbPickSelectionState([a, b], [a, b]), 'all');
  assert.equal(dbPickSelectionState([], [a, b]), 'none');
  assert.equal(dbPickSelectionState([a], []), 'none');
});

test('groupDbPicks groups by 공종 in the order each 공종 was first picked', () => {
  const pickA = makeDbPick(demolition('a', 'A'), 'estimate');
  const pickB = makeDbPick(carpentry('b', 'B'), 'estimate');
  const pickC = makeDbPick(demolition('c', 'C'), 'estimate');
  const pickD = makeDbPick({ _id: 'd', name: 'D' }, 'full');
  const groups = groupDbPicks([pickA, pickB, pickC, pickD]);
  assert.deepEqual(groups.map((group) => group.label), ['철거', '목공', '기타 공정']);
  assert.deepEqual(groups.map((group) => group.picks), [[pickA, pickC], [pickB], [pickD]]);
  assert.deepEqual(orderedDbPicks([pickA, pickB, pickC, pickD]), [pickA, pickC, pickB, pickD]);
  assert.equal(pickProcessLabel({ category: '전기' }), '전기');
});

test('refreshDbPickMaterial uses the item as the DB has it now, else as it was picked', () => {
  const picked = makeDbPick({ _id: 'm1', name: '몰딩 교체', unitPrice: 1000 }, 'estimate');
  assert.equal(refreshDbPickMaterial(picked, [{ _id: 'm1', name: '몰딩 교체', unitPrice: 1500 }]).unitPrice, 1500);
  assert.equal(refreshDbPickMaterial(picked, [{ _id: 'm2', unitPrice: 9 }]).unitPrice, 1000);
  const noId = makeDbPick({ category: '철거', process: '철거', name: '폐기물 처리', unitPrice: 250000 }, 'full');
  assert.equal(refreshDbPickMaterial(noId, [{ category: '철거', process: '철거', name: '폐기물 처리', unitPrice: 1 }]).unitPrice, 250000);
});

test('refreshDbPicks shows each pick as the DB has it now, keeping its key, DB and 공통 항목', () => {
  const picked = [makeDbPick({ _id: 'm1', process: '목공', name: '몰딩 교체', unitPrice: 18000 }, 'estimate'), makeDbPick({ _id: 'm2', process: '전기', name: '콘센트 교체', unitPrice: 15000 }, 'full', '거실')];
  const now = [{ _id: 'm1', process: '마감', name: '몰딩 교체', unitPrice: 20000 }];
  const refreshed = refreshDbPicks(picked, now);
  assert.equal(refreshed[0].material.unitPrice, 20000);
  assert.equal(groupDbPicks(refreshed)[0].label, '마감');
  assert.equal(refreshed[0].key, picked[0].key);
  assert.equal(refreshed[0].library, 'estimate');
  assert.equal(refreshed[1], picked[1]);
  assert.equal(refreshed[1].commonOption, '거실');
});
