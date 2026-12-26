import test from 'node:test';
import assert from 'node:assert/strict';
import { bathSpans, defaultBathForm, defaultDoorForm, defaultFinishRows, finishSpans, normalizePurchaseForm } from '../app/lib/purchase-forms.ts';
import {
  BATH_ROW_RULES,
  DOOR_ROW_RULES,
  FINISH_ROW_RULES,
  MERGED_CATEGORY_RULES,
  PLAIN_ROW_RULES,
  gatherPurchaseItems,
  moveRowTo,
  rowDrop,
  rowStepTarget,
  stepRow,
} from '../app/lib/purchase-row-order.ts';

// 발주서 줄 순서 바꾸기: a row moves among the rows of its 구분, merged cells move as one, and a row at the edge of its 구분
// takes the whole 구분 past the next one.

let next = 0;
const makeId = () => `id-${(next += 1)}`;
const plain = (names) => names.split('').map((id) => ({ id }));
const ids = (rows) => rows.map((row) => row.id).join('');

test('on a plain list a row moves on its own: one step, or straight to where it is dropped', () => {
  const rows = plain('abcd');
  assert.equal(ids(stepRow(rows, 1, -1, PLAIN_ROW_RULES)), 'bacd');
  assert.equal(ids(stepRow(rows, 1, 1, PLAIN_ROW_RULES)), 'acbd');
  assert.equal(ids(moveRowTo(rows, 0, 3, PLAIN_ROW_RULES)), 'bcda', 'dropped lower: after the row under the pointer');
  assert.equal(ids(moveRowTo(rows, 3, 0, PLAIN_ROW_RULES)), 'dabc', 'dropped higher: before it');
});

test('the first row does not go up, the last does not go down, and an unmoved list is the same list', () => {
  const rows = plain('abc');
  assert.equal(rowStepTarget(rows, 0, -1, PLAIN_ROW_RULES), null);
  assert.equal(rowStepTarget(rows, 2, 1, PLAIN_ROW_RULES), null);
  assert.equal(stepRow(rows, 0, -1, PLAIN_ROW_RULES), rows);
  assert.equal(moveRowTo(rows, 1, 1, PLAIN_ROW_RULES), rows);
  assert.equal(moveRowTo(rows, 1, 9, PLAIN_ROW_RULES), rows);
  assert.equal(moveRowTo(rows, -1, 0, PLAIN_ROW_RULES), rows);
});

const item = (id, category) => ({ id, category });

test('기타 발주서 with merged 구분: rows are gathered by 구분 as the table shows them', () => {
  const items = [item('a', '타일'), item('b', '조명'), item('c', ' 타일 '), item('d', ''), item('e', '조명')];
  assert.equal(ids(gatherPurchaseItems(items)), 'acbed');
  const gathered = [item('a', '타일'), item('b', '타일')];
  assert.equal(ids(gatherPurchaseItems(gathered)), 'ab');
});

test('기타 발주서 with merged 구분: inside its 구분 a row moves alone, at the edge the whole 구분 moves', () => {
  const rows = [item('a', '타일'), item('b', '타일'), item('c', '조명'), item('d', '조명'), item('e', '')];
  assert.equal(ids(stepRow(rows, 1, -1, MERGED_CATEGORY_RULES)), 'bacde');
  assert.equal(ids(stepRow(rows, 1, 1, MERGED_CATEGORY_RULES)), 'cdabe');
  assert.equal(ids(stepRow(rows, 2, -1, MERGED_CATEGORY_RULES)), 'cdabe');
  assert.equal(ids(moveRowTo(rows, 0, 3, MERGED_CATEGORY_RULES)), 'cdabe', 'dropped on another 구분: the 구분 moves past it');
  assert.equal(ids(moveRowTo(rows, 4, 0, MERGED_CATEGORY_RULES)), 'eabcd');
});

const label = (row) => `${row.group}/${row.item}${row.part ? `/${row.part}` : ''}`;
const at = (rows, name) => {
  const index = rows.findIndex((row) => label(row) === name);
  assert.notEqual(index, -1, name);
  return index;
};
const sameRows = (before, after) => assert.deepEqual([...after].map((row) => row.id).sort(), [...before].map((row) => row.id).sort());

test('마감 리스트: a row moves inside its 분류', () => {
  const rows = defaultFinishRows(makeId);
  const moved = stepRow(rows, at(rows, '씽크대/하부장'), -1, FINISH_ROW_RULES);
  assert.deepEqual(moved.filter((row) => row.group === '씽크대').map((row) => row.item).slice(0, 3), ['하부장', '상부장', '상판(옵션)']);
  sameRows(rows, moved);
});

test('마감 리스트: a 도배 room keeps its 벽체 and 천정 together, whichever half is moved', () => {
  const rows = defaultFinishRows(makeId);
  for (const half of ['벽체', '천정']) {
    const moved = stepRow(rows, at(rows, `도배/안방/${half}`), -1, FINISH_ROW_RULES);
    assert.deepEqual(moved.filter((row) => row.group === '도배').slice(0, 4).map(label), ['도배/안방/벽체', '도배/안방/천정', '도배/거실/벽체', '도배/거실/천정']);
  }
  const dropped = moveRowTo(rows, at(rows, '도배/거실/천정'), at(rows, '도배/입구방좌/벽체'), FINISH_ROW_RULES);
  assert.deepEqual(dropped.filter((row) => row.group === '도배' && row.part === '벽체').map((row) => row.item), ['안방', '입구방좌', '거실', '입구방우', '주방옆방']);
  assert.deepEqual(finishSpans(dropped).filter((span) => span.item === 0).length, 5, 'every room is still two rows under one name');
});

test('마감 리스트: the first row of a 분류 takes the 분류 up, so a 분류 is never split', () => {
  const rows = defaultFinishRows(makeId);
  const moved = stepRow(rows, at(rows, '가구/신발장'), -1, FINISH_ROW_RULES);
  const groups = moved.map((row) => row.group).filter((group, index, all) => group !== all[index - 1]);
  assert.deepEqual(groups, ['현관중문', '목공사', '도장', '인테리어  필름', '가구', '바닥재', '씽크대', '조명기구', '도배']);
  sameRows(rows, moved);
});

const bathLabel = (row) => row.kind || row.item;

test('욕실 발주서: rows sharing one 수량 cell move together and keep sharing it', () => {
  const rows = defaultBathForm(makeId).rows;
  const moved = stepRow(rows, 1, 1, BATH_ROW_RULES);
  assert.deepEqual(moved.slice(0, 4).map(bathLabel), ['욕조/파티션', '벽타일', '바닥타일', '세면기']);
  assert.deepEqual(moved.slice(0, 4).map((row) => row.shareQty), [false, false, true, false]);
  assert.deepEqual(bathSpans(moved).slice(0, 4).map((span) => span.qty), [1, 2, 0, 1]);
  const back = moveRowTo(moved, 1, 0, BATH_ROW_RULES);
  assert.deepEqual(back, rows);
});

test('욕실 발주서: rows sharing one 수량 cell change places inside it, and the 수량 stays in the cell', () => {
  const rows = defaultBathForm(makeId).rows.map((row, index) => (index === 0 ? { ...row, qty: '1' } : row));
  for (const moved of [stepRow(rows, 0, 1, BATH_ROW_RULES), stepRow(rows, 1, -1, BATH_ROW_RULES), moveRowTo(rows, 1, 0, BATH_ROW_RULES)]) {
    assert.deepEqual(moved.slice(0, 2).map((row) => [bathLabel(row), row.qty, row.shareQty]), [['바닥타일', '1', false], ['벽타일', '', true]]);
    assert.deepEqual(moved.slice(2), rows.slice(2));
  }
});

test('도어 발주서: the last two rows share one 수량 cell and take it along; the other 수량s stay with their rows', () => {
  const rows = defaultDoorForm(makeId).rows.map((row, index) => ({ ...row, label: ['평판', '걸레받이', '행거', '문선'][index], qty: ['9개', '18개', '2SET', ''][index] }));
  const seen = (list) => list.map((row) => `${row.label}:${row.shareQty ? '〃' : row.qty}`);
  assert.deepEqual(seen(rows), ['평판:9개', '걸레받이:18개', '행거:2SET', '문선:〃']);
  assert.deepEqual(seen(stepRow(rows, 0, 1, DOOR_ROW_RULES)), ['걸레받이:18개', '평판:9개', '행거:2SET', '문선:〃']);
  assert.deepEqual(seen(stepRow(rows, 2, -1, DOOR_ROW_RULES)), ['평판:9개', '행거:2SET', '문선:〃', '걸레받이:18개']);
  assert.deepEqual(seen(stepRow(rows, 3, -1, DOOR_ROW_RULES)), ['평판:9개', '걸레받이:18개', '문선:2SET', '행거:〃']);
});

test('도어 발주서: a form saved before rows could move still shares the 수량 of its last two rows', () => {
  const { rows, ...form } = defaultDoorForm(makeId);
  const old = { ...form, rows: rows.map(({ shareQty: _shareQty, ...row }) => row) };
  assert.deepEqual(normalizePurchaseForm('door', old, makeId).rows.map((row) => row.shareQty), [false, false, false, true]);
  const moved = stepRow(rows, 2, -1, DOOR_ROW_RULES);
  assert.deepEqual(normalizePurchaseForm('door', JSON.parse(JSON.stringify({ ...form, rows: moved })), makeId).rows, moved);
  const three = normalizePurchaseForm('door', { ...old, rows: old.rows.slice(0, 3) }, makeId).rows;
  assert.deepEqual(three.map((row) => row.shareQty), [false, false, false]);
});

test('욕실 발주서: the 시멘트 kinds change places inside 시멘트, and other rows pass the four as one', () => {
  const rows = defaultBathForm(makeId).rows;
  const names = (list) => list.filter((row) => row.group === '부자재').map(bathLabel).slice(0, 5);
  const start = rows.findIndex((row) => row.kind === '백시멘트');
  assert.deepEqual(names(stepRow(rows, start, 1, BATH_ROW_RULES)), ['압착시멘트', '백시멘트', '떠붙임몰탈', '석재용엑폭시', '매지시멘트']);
  assert.deepEqual(names(stepRow(rows, start + 4, -1, BATH_ROW_RULES)), ['매지시멘트', '백시멘트', '압착시멘트', '떠붙임몰탈', '석재용엑폭시']);
  assert.deepEqual(names(stepRow(rows, start + 3, 1, BATH_ROW_RULES)), ['매지시멘트', '백시멘트', '압착시멘트', '떠붙임몰탈', '석재용엑폭시']);
});

test('욕실 발주서: no step ever splits a 구분, a 시멘트 run or a shared 수량', () => {
  const rows = defaultBathForm(makeId).rows;
  const groupsOf = (list) => bathSpans(list).filter((span) => span.group > 0).length;
  const itemsOf = (list) => bathSpans(list).filter((span) => span.item > 0).length;
  const qtysOf = (list) => bathSpans(list).filter((span) => span.qty > 0).length;
  for (let index = 0; index < rows.length; index += 1) {
    for (const delta of [-1, 1]) {
      const moved = stepRow(rows, index, delta, BATH_ROW_RULES);
      assert.deepEqual([groupsOf(moved), itemsOf(moved), qtysOf(moved)], [groupsOf(rows), itemsOf(rows), qtysOf(rows)], `${index} ${delta}`);
      sameRows(rows, moved);
    }
  }
});

test('a moved form is saved and read back in the new order', () => {
  const form = defaultBathForm(makeId);
  const rows = stepRow(form.rows, 3, 1, BATH_ROW_RULES);
  const saved = JSON.parse(JSON.stringify({ ...form, rows }));
  assert.deepEqual(normalizePurchaseForm('bath', saved, makeId).rows.map((row) => row.id), rows.map((row) => row.id));
});

test('rowDrop: the line drawn while dragging is where the rows land', () => {
  const rows = defaultFinishRows(makeId);
  const kitchen = at(rows, '씽크대/상부장');
  const drop = rowDrop(rows, at(rows, '가구/붙박이장'), kitchen + 2, FINISH_ROW_RULES);
  assert.deepEqual(drop, { moving: { start: kitchen - 3, end: kitchen - 1 }, target: { start: kitchen, end: kitchen + 6 }, before: false });
  assert.equal(rowDrop(rows, 3, 3, FINISH_ROW_RULES), null);
  const room = at(rows, '도배/거실/벽체');
  assert.equal(rowDrop(rows, room, room + 1, FINISH_ROW_RULES), null, 'the two halves of a room never change places');
});
