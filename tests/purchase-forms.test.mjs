import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDoorCalc,
  bathArrivalText,
  isBlankDefaultPurchaseOrder,
  purchaseDocumentTitle,
  bathSpans,
  defaultBathForm,
  defaultDoorForm,
  defaultFinishRows,
  doorCalcResult,
  doorFloorOffset,
  doorFloorOptions,
  finishAddRow,
  finishRemoveRow,
  finishSpans,
  bathAddRow,
  bathRemoveRow,
  normalizePurchaseForm,
  purchaseFormTitle,
} from '../app/lib/purchase-forms.ts';

// 발주서 탭의 세 양식 (도어발주.xlsx, 마감재.xlsx, 욕실발주서.xlsx): the yellow cells are filled per site.

let next = 0;
const makeId = () => `id-${(next += 1)}`;

test('purchaseFormTitle: the title a new order of each form gets', () => {
  assert.equal(purchaseFormTitle('door'), '도어 발주서');
  assert.equal(purchaseFormTitle('finish'), '마감 발주서');
  assert.equal(purchaseFormTitle('bath'), '욕실 설비 발주서');
});

test('doorFloorOptions: 식무 takes 마루 or 장판, 식유 the X(-65) of the Excel list', () => {
  assert.deepEqual(doorFloorOptions('식무'), ['마루(-40)', '장판(-35)']);
  assert.deepEqual(doorFloorOptions('식유'), ['X(-65)']);
});

test('doorFloorOffset: the number in brackets, 0 without one', () => {
  assert.equal(doorFloorOffset('마루(-40)'), -40);
  assert.equal(doorFloorOffset('장판(-35)'), -35);
  assert.equal(doorFloorOffset('X(-65)'), -65);
  assert.equal(doorFloorOffset(''), 0);
});

test('doorCalcResult: 프레임 = 두께*폭*높이, 도어 = (폭-67)*(높이+바닥), as the Excel formulas', () => {
  const calc = { thickness: '155', width: '665', height: '2100', sill: '식무', floor: '마루(-40)', hole: '실린더타공', sets: '2SET' };
  assert.deepEqual(doorCalcResult(calc), { frame: '155*665*2100', door: '598*2060' });
  assert.deepEqual(doorCalcResult({ ...calc, sill: '식유', floor: 'X(-65)' }), { frame: '155*665*2100', door: '598*2035' });
  assert.deepEqual(doorCalcResult({ ...calc, floor: '장판(-35)' }), { frame: '155*665*2100', door: '598*2065' });
  // A floor that does not belong to the 식무/식유 picked counts as none.
  assert.deepEqual(doorCalcResult({ ...calc, sill: '식유', floor: '마루(-40)' }), { frame: '155*665*2100', door: '598*2100' });
  // All three sizes are needed.
  assert.equal(doorCalcResult({ ...calc, height: '' }), null);
  assert.equal(doorCalcResult({ ...calc, width: 'abc' }), null);
});

test('applyDoorCalc: [적용하기] fills pair No. (a new pair after the last), or replaces that pair', () => {
  const calc = { thickness: '155', width: '665', height: '2100', sill: '식무', floor: '마루(-40)', hole: '실린더타공', sets: '2SET' };
  const one = applyDoorCalc([], calc, 1, makeId);
  assert.equal(one.length, 1);
  assert.deepEqual({ ...one[0], id: '' }, { id: '', frame: '155*665*2100', frameOption: '식무', sets: '2SET', door: '598*2060', doorOption: '실린더타공' });
  const two = applyDoorCalc(one, { ...calc, width: '765', sets: '1SET' }, 2, makeId);
  assert.deepEqual(two.map((pair) => pair.frame), ['155*665*2100', '155*765*2100']);
  // No. 1 again: that pair is replaced and keeps its place.
  const replaced = applyDoorCalc(two, { ...calc, width: '700' }, 1, makeId);
  assert.deepEqual(replaced.map((pair) => pair.door), ['633*2060', '698*2060']);
  assert.equal(replaced[0].id, two[0].id);
  // A No. past the end is the next pair; without sizes nothing changes.
  assert.equal(applyDoorCalc(two, calc, 9, makeId).length, 3);
  assert.equal(applyDoorCalc(two, { ...calc, height: '' }, 3, makeId), two);
});

test('defaultDoorForm: no pairs yet, 평판 40*12 and 걸레받이 40 as on the form, two blank rows', () => {
  const form = defaultDoorForm(makeId);
  assert.equal(form.modelName, '');
  assert.equal(form.film, '');
  assert.deepEqual(form.pairs, []);
  assert.deepEqual(form.rows.map((row) => [row.label, row.spec, row.option, row.qty]), [
    ['평판', '40*12', '', ''],
    ['걸레받이', '40', '', ''],
    ['', '', '', ''],
    ['', '', '', ''],
  ]);
  assert.equal(form.calc.sill, '식무');
  assert.equal(form.calc.floor, '마루(-40)');
  assert.equal(form.calc.hole, '실린더타공');
});

test('defaultFinishRows: the 마감 리스트 rows of the Excel file, 도배 rooms as 벽체/천정 pairs', () => {
  const rows = defaultFinishRows(makeId);
  assert.equal(rows.length, 41);
  assert.deepEqual([rows[0].group, rows[0].item], ['현관중문', '스윙도어,초슬림3중도어']);
  assert.deepEqual(rows.filter((row) => row.group === '목공사').map((row) => row.item), ['방문(ABS)', '폴딩도어', '몰딩', '걸레받이']);
  const papers = rows.filter((row) => row.group === '도배');
  assert.deepEqual(papers.map((row) => `${row.item}/${row.part}`), ['거실/벽체', '거실/천정', '안방/벽체', '안방/천정', '입구방좌/벽체', '입구방좌/천정', '입구방우/벽체', '입구방우/천정', '주방옆방/벽체', '주방옆방/천정']);
  assert.ok(rows.every((row) => row.color === '' && row.model === '' && row.vendor === '' && row.order === ''));
});

test('finishAddRow / finishRemoveRow: a row at the end of its 분류; a 도배 room comes and goes as a pair', () => {
  const rows = defaultFinishRows(makeId);
  const added = finishAddRow(rows, '도장', makeId);
  assert.equal(added.length, 42);
  const paint = added.filter((row) => row.group === '도장');
  assert.deepEqual(paint.map((row) => row.item), ['탄성코트', '']);
  // Right after the 도장 rows, before 인테리어 필름.
  const at = added.findIndex((row) => row.id === paint[1].id);
  assert.equal(added[at + 1].group, '인테리어  필름');

  const withRoom = finishAddRow(rows, '도배', makeId);
  assert.deepEqual(withRoom.slice(-2).map((row) => `${row.group}/${row.item}/${row.part}`), ['도배//벽체', '도배//천정']);

  // Removing either half of a room removes the room.
  const ceiling = rows.find((row) => row.item === '안방' && row.part === '천정');
  const without = finishRemoveRow(rows, ceiling.id);
  assert.equal(without.length, 39);
  assert.ok(!without.some((row) => row.item === '안방'));
  const molding = rows.find((row) => row.item === '몰딩');
  assert.equal(finishRemoveRow(rows, molding.id).length, 40);
});

test('finishSpans: 분류 spans its rows, a 도배 room its two rows', () => {
  const rows = defaultFinishRows(makeId);
  const spans = finishSpans(rows);
  assert.equal(spans[0].group, 2); // 현관중문
  assert.equal(spans[1].group, 0);
  assert.equal(spans[2].group, 4); // 목공사
  const room = rows.findIndex((row) => row.item === '거실' && row.part === '벽체');
  assert.equal(spans[room].group, 10);
  assert.equal(spans[room].item, 2);
  assert.equal(spans[room + 1].item, 0);
  assert.equal(spans[0].item, 1);
});

test('defaultBathForm: the 욕실 설비 rows; 거실 화장실 벽·바닥타일 share one 수량, 시멘트 four kinds', () => {
  const form = defaultBathForm(makeId);
  assert.equal(form.siteLine, null);
  assert.equal(form.arrival, null);
  assert.equal(form.rows.length, 34);
  const living = form.rows.filter((row) => row.group === '거실 화장실');
  assert.deepEqual(living.map((row) => row.item), ['벽타일', '바닥타일', '욕조/파티션', '세면기', '양변기', '욕실장/거울', '샤워수전', '세면수전']);
  assert.equal(living[1].shareQty, true);
  assert.equal(form.rows.filter((row) => row.shareQty).length, 1);
  const cement = form.rows.filter((row) => row.item === '시멘트');
  assert.deepEqual(cement.map((row) => `${row.kind}/${row.unit}`), ['백시멘트/포', '압착시멘트/포', '떠붙임몰탈/포', '석재용엑폭시/SET']);
  assert.ok(cement.every((row) => row.fixedKind));
});

test('bathSpans: 구분 by group, 시멘트 over its kinds, the shared 수량 over two rows', () => {
  const form = defaultBathForm(makeId);
  const spans = bathSpans(form.rows);
  assert.equal(spans[0].group, 8);
  assert.equal(spans[0].qty, 2);
  assert.equal(spans[1].qty, 0);
  assert.equal(spans[2].qty, 1);
  const cement = form.rows.findIndex((row) => row.item === '시멘트');
  assert.equal(spans[cement].item, 4);
  assert.equal(spans[cement + 1].item, 0);
  assert.equal(spans[0].item, 1);
});

test('bathAddRow / bathRemoveRow: a row at the end of its 구분; removing a row that shared its 수량 is clean', () => {
  const form = defaultBathForm(makeId);
  const added = bathAddRow(form.rows, '베란다', makeId);
  const veranda = added.filter((row) => row.group === '베란다');
  assert.deepEqual(veranda.map((row) => row.item), ['거실앞베란다', '안방앞베란다', '다용도실', '']);
  assert.equal(veranda[3].unit, '평');
  // The first row of a shared 수량 goes: the row that shared it stands alone.
  const removed = bathRemoveRow(form.rows, form.rows[0].id);
  assert.equal(removed[0].item, '바닥타일');
  assert.equal(removed[0].shareQty, false);
});

test('bathArrivalText: 입고 and the 입고 예정일, else blank', () => {
  assert.equal(bathArrivalText(null, '2026-12-16'), '입고 12월 16일');
  assert.equal(bathArrivalText('입고 12월 16일 오후', '2026-12-20'), '입고 12월 16일 오후');
  assert.equal(bathArrivalText(null, ''), '');
});

test('normalizePurchaseForm: keeps what was typed, fills what is missing, drops the rest', () => {
  assert.equal(normalizePurchaseForm(undefined, {}, makeId), null);
  assert.equal(normalizePurchaseForm('other', {}, makeId), null);

  const door = normalizePurchaseForm('door', { modelName: ' TA-04 ', pairs: [{ frame: '155*665*2100', sets: '2SET', extra: 1 }, 'x'], rows: [{ label: '평판', qty: '9개' }], note: ['x'] }, makeId);
  assert.equal(door.modelName, 'TA-04');
  assert.equal(door.pairs.length, 1);
  assert.deepEqual({ ...door.pairs[0], id: '' }, { id: '', frame: '155*665*2100', frameOption: '', sets: '2SET', door: '', doorOption: '' });
  assert.deepEqual(door.rows.map((row) => row.qty), ['9개']);
  assert.equal(door.note, '');
  assert.equal(door.calc.sill, '식무');
  // Nothing saved yet: the default form.
  assert.equal(normalizePurchaseForm('door', null, makeId).rows.length, 4);

  const finish = normalizePurchaseForm('finish', { rows: [{ group: '도장', item: '탄성코트', color: '크림실버', part: 'x' }] }, makeId);
  assert.deepEqual({ ...finish.rows[0], id: '' }, { id: '', group: '도장', item: '탄성코트', part: '', color: '크림실버', model: '', vendor: '', order: '' });
  assert.equal(normalizePurchaseForm('finish', {}, makeId).rows.length, 41);

  const bath = normalizePurchaseForm('bath', { siteLine: ' 호계 105동 ', arrival: '', rows: [{ group: '부자재', item: '유가', qty: 2, unit: 'EA', shareQty: 'yes' }] }, makeId);
  assert.equal(bath.siteLine, '호계 105동');
  assert.equal(bath.arrival, null);
  assert.deepEqual({ ...bath.rows[0], id: '' }, { id: '', group: '부자재', item: '유가', kind: '', qty: '2', unit: 'EA', shareQty: false, fixedKind: false });
});

test('purchaseDocumentTitle: title, else vendor, else 무제 (서류 출력 발주서 묶음)', () => {
  assert.equal(purchaseDocumentTitle({ title: ' 도어 발주서 ', vendorName: '영림' }), '도어 발주서');
  assert.equal(purchaseDocumentTitle({ title: '', vendorName: '영림' }), '영림');
  assert.equal(purchaseDocumentTitle({}), '무제');
});

test('isBlankDefaultPurchaseOrder: the untouched 새 발주서 the tab used to start with, nothing else', () => {
  const blank = { title: '새 발주서', vendorName: '', memo: '', deliveryDate: '', items: [] };
  assert.equal(isBlankDefaultPurchaseOrder(blank), true);
  assert.equal(isBlankDefaultPurchaseOrder({ ...blank, items: [{ category: '', modelName: '', spec: '', note: '', quantity: 0, unitPrice: 0 }] }), true);
  assert.equal(isBlankDefaultPurchaseOrder({ ...blank, title: '타일 발주' }), false);
  assert.equal(isBlankDefaultPurchaseOrder({ ...blank, vendorName: '대산' }), false);
  assert.equal(isBlankDefaultPurchaseOrder({ ...blank, memo: '오전 입고' }), false);
  assert.equal(isBlankDefaultPurchaseOrder({ ...blank, deliveryDate: '2026-12-16' }), false);
  assert.equal(isBlankDefaultPurchaseOrder({ ...blank, items: [{ modelName: 'TA-04' }] }), false);
  assert.equal(isBlankDefaultPurchaseOrder({ ...blank, items: [{ quantity: 2 }] }), false);
  assert.equal(isBlankDefaultPurchaseOrder({ ...blank, formKind: 'door' }), false);
});
