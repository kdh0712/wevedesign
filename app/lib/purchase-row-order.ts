// 발주서 줄 순서 바꾸기 (spec docs/superpowers/specs/2026-12-26-site-vat-and-purchase-row-order-design.md): ⋮⋮ drag and ↑ ↓
// on every 발주서 form. A row moves among its neighbours, and a row at the edge of its 구분 takes the whole 구분 past the next
// one, so a 구분 (a room, a shared 수량) is never split. Pure, so the tests load it directly.
import type { BathRow, DoorRow, FinishRow } from './purchase-forms.ts';

// Whether two neighbouring rows (upper, lower) belong together.
type Together<T> = (upper: T, lower: T) => boolean;

// merged: rows that move as one row. runs: the wider runs a row sits in, the tightest first; each one holds the ones before
// it. A row changes places inside the tightest run it has a neighbour in. shared: the run is one cell of the table, whose value
// stays where it is while the rows beside it change places (keep: the moved row with the place's share of that cell).
export type RowRules<T> = { merged?: Together<T>; runs: ReadonlyArray<Together<T>>; shared?: { run: Together<T>; keep: (row: T, place: T) => T } };

type Block = { start: number; end: number };

const holds = (block: Block, index: number) => index >= block.start && index <= block.end;

function runAt<T>(rows: readonly T[], index: number, together: Together<T>): Block {
  let start = index;
  let end = index;
  while (start > 0 && together(rows[start - 1], rows[start])) start -= 1;
  while (end + 1 < rows.length && together(rows[end], rows[end + 1])) end += 1;
  return { start, end };
}

// What a row can move as, from the least (the row, or the rows merged with it) out to the whole list.
function blocksOf<T>(rows: readonly T[], index: number, rules: RowRules<T>): Block[] {
  return [
    rules.merged ? runAt(rows, index, rules.merged) : { start: index, end: index },
    ...rules.runs.map((together) => runAt(rows, index, together)),
    { start: 0, end: rows.length - 1 },
  ];
}

export type RowDrop = { moving: Block; target: Block; before: boolean };

// Row `from` dropped on row `to`: the widest block of each that does not hold the other row; `moving` lands before `target`
// when dropped higher and after it when dropped lower. null when nothing would move.
export function rowDrop<T>(rows: readonly T[], from: number, to: number, rules: RowRules<T>): RowDrop | null {
  if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return null;
  const moving = blocksOf(rows, from, rules).filter((block) => !holds(block, to)).pop();
  const target = blocksOf(rows, to, rules).filter((block) => !holds(block, from)).pop();
  return moving && target ? { moving, target, before: to < from } : null;
}

// The rows after that drop; the same list when nothing moves.
export function moveRowTo<T>(rows: T[], from: number, to: number, rules: RowRules<T>): T[] {
  const drop = rowDrop(rows, from, to, rules);
  if (!drop) return rows;
  const { moving, target, before } = drop;
  const taken = rows.slice(moving.start, moving.end + 1);
  const moved = before
    ? [...rows.slice(0, target.start), ...taken, ...rows.slice(target.start, moving.start), ...rows.slice(moving.end + 1)]
    : [...rows.slice(0, moving.start), ...rows.slice(moving.end + 1, target.end + 1), ...taken, ...rows.slice(target.end + 1)];
  const { shared } = rules;
  const cell = shared && runAt(rows, from, shared.run);
  return cell && holds(cell, to) ? moved.map((row, index) => (holds(cell, index) ? shared.keep(row, rows[index]) : row)) : moved;
}

// The row ↑ (-1) or ↓ (1) moves past, null at the very top or bottom.
export function rowStepTarget<T>(rows: readonly T[], index: number, delta: -1 | 1, rules: RowRules<T>): number | null {
  if (index < 0 || index >= rows.length) return null;
  const blocks = blocksOf(rows, index, rules);
  for (let at = 0; at + 1 < blocks.length; at += 1) {
    const next = delta < 0 ? blocks[at].start - 1 : blocks[at].end + 1;
    if (holds(blocks[at + 1], next)) return next;
  }
  return null;
}

export function stepRow<T>(rows: T[], index: number, delta: -1 | 1, rules: RowRules<T>): T[] {
  const target = rowStepTarget(rows, index, delta, rules);
  return target === null ? rows : moveRowTo(rows, index, target, rules);
}

// A plain list (기타 발주서, the 도어 발주서's 후램·도어 pairs).
export const PLAIN_ROW_RULES: { runs: [] } = { runs: [] };

// 마감 리스트: a 도배 room is two rows, 벽체 and 천정; then the 분류.
const sameRoom: Together<FinishRow> = (upper, lower) => upper.part === '벽체' && lower.part === '천정';
export const FINISH_ROW_RULES: RowRules<FinishRow> = {
  merged: sameRoom,
  runs: [(upper, lower) => sameRoom(upper, lower) || upper.group === lower.group],
};

// Rows sharing one 수량 cell: the first holds the 수량, the others are marked shareQty.
type QtyRow = { qty: string; shareQty: boolean };
const sharedQty: Together<QtyRow> = (_upper, lower) => lower.shareQty;
const keepQty = <T extends QtyRow>(row: T, place: T): T => ({ ...row, qty: place.qty, shareQty: place.shareQty });

// 도어 발주서: the rows under the pairs (평판, 걸레받이 and two that share a 수량).
export const DOOR_ROW_RULES: RowRules<DoorRow> = { runs: [sharedQty], shared: { run: sharedQty, keep: keepQty } };

// 욕실 발주서: rows sharing a 수량, then the rows under one 소구분 (시멘트), then the 구분.
export const BATH_ROW_RULES: RowRules<BathRow> = {
  shared: { run: sharedQty, keep: keepQty },
  runs: [
    sharedQty,
    (upper, lower) => sharedQty(upper, lower) || (upper.group === lower.group && Boolean(upper.item) && upper.item === lower.item),
    (upper, lower) => sharedQty(upper, lower) || upper.group === lower.group,
  ],
};

// 기타 발주서 with '같은 구분 합치기': the table gathers the rows by 구분 (in the order each 구분 first appears), so they are
// gathered the same way before one moves.
type CategoryItem = { category?: string };
const categoryKey = (item: CategoryItem) => ((item.category || '').trim() || '미분류').toLocaleLowerCase('ko-KR');

export function gatherPurchaseItems<T extends CategoryItem>(items: readonly T[]): T[] {
  const groups = new Map<string, T[]>();
  items.forEach((item) => {
    const key = categoryKey(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  });
  return [...groups.values()].flat();
}

export const MERGED_CATEGORY_RULES: { runs: ReadonlyArray<Together<CategoryItem>> } = { runs: [(upper, lower) => categoryKey(upper) === categoryKey(lower)] };
