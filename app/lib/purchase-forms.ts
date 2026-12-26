// 발주서 탭의 세 양식, made from the company's Excel files with their yellow cells filled per site:
//   door   — 도어발주.xlsx: a calculator (두께·폭·높이, 식무/식유, 바닥) whose [적용하기] writes a numbered 후램/도어 pair,
//            as the file's macro buttons did, then 평판·걸레받이 and 기타.
//   finish — 마감재.xlsx: the 마감 리스트, 칼라·모델명·업체·발주 per 구분 (도배 by room, 벽체 and 천정).
//   bath   — 욕실발주서.xlsx: the 욕실 설비 발주서, 종류·수량 per 구분, the site and 입고 on top.
// Saved on the purchase order (formKind + form) with the estimate version. Pure, so the tests load it directly.

export type PurchaseFormKind = 'door' | 'finish' | 'bath';

export const PURCHASE_FORM_KINDS: PurchaseFormKind[] = ['door', 'finish', 'bath'];

export function purchaseFormTitle(kind: PurchaseFormKind): string {
  return kind === 'door' ? '도어 발주서' : kind === 'finish' ? '마감 발주서' : '욕실 설비 발주서';
}

type MakeId = () => string;

const text = (value: unknown, max = 120) => (typeof value === 'string' ? value.trim().slice(0, max) : typeof value === 'number' && Number.isFinite(value) ? String(value) : '');
const record = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object' && !Array.isArray(item)) : []) as Record<string, unknown>[];
const idOf = (value: unknown, makeId: MakeId) => text(value, 80) || makeId();

// ---------------------------------------------------------------- 도어 발주서

export type DoorSill = '식무' | '식유';

// The Excel lists: 식무 (no sill) on 마루 or 장판, 식유 (a sill) X; the bracket is added to the 높이 for the 도어.
const FLOOR_OPTIONS: Record<DoorSill, string[]> = { 식무: ['마루(-40)', '장판(-35)'], 식유: ['X(-65)'] };

// The 도어 is this much narrower than the 프레임 폭 (=L4-67 in the file).
export const DOOR_WIDTH_CUT = 67;

export function doorFloorOptions(sill: DoorSill): string[] {
  return FLOOR_OPTIONS[sill] ?? FLOOR_OPTIONS.식무;
}

export function doorFloorOffset(floor: string): number {
  const match = /\((-?\d+)\)/.exec(floor);
  return match ? Number(match[1]) : 0;
}

export type DoorCalc = { thickness: string; width: string; height: string; sill: DoorSill; floor: string; hole: string; sets: string };

const sizeOf = (value: string) => (/^\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : null);

// 조건 적용 후: 프레임 두께*폭*높이 and 도어 (폭-67)*(높이+바닥).
export function doorCalcResult(calc: DoorCalc): { frame: string; door: string } | null {
  const thickness = sizeOf(calc.thickness);
  const width = sizeOf(calc.width);
  const height = sizeOf(calc.height);
  if (thickness === null || width === null || height === null) return null;
  const floor = doorFloorOptions(calc.sill).includes(calc.floor) ? doorFloorOffset(calc.floor) : 0;
  return { frame: `${thickness}*${width}*${height}`, door: `${width - DOOR_WIDTH_CUT}*${height + floor}` };
}

// One 후램 row and its 도어 row: 프레임 규격, 식무/식유, 세트 수량; 도어 규격, 타공.
export type DoorPair = { id: string; frame: string; frameOption: string; sets: string; door: string; doorOption: string };

// [적용하기]: writes the calculator into pair No. (1-based); a No. past the last pair adds one after it.
export function applyDoorCalc(pairs: DoorPair[], calc: DoorCalc, no: number, makeId: MakeId): DoorPair[] {
  const result = doorCalcResult(calc);
  if (!result) return pairs;
  const index = Math.floor(no) - 1;
  const values = { frame: result.frame, frameOption: calc.sill, sets: calc.sets.trim(), door: result.door, doorOption: calc.hole.trim() };
  if (index >= 0 && index < pairs.length) return pairs.map((pair, at) => (at === index ? { ...pair, ...values } : pair));
  return [...pairs, { id: makeId(), ...values }];
}

// The rows under the pairs: 평판, 걸레받이 and two blank ones (구분, 규격, 옵션, 수량). shareQty: the row has no 수량 cell of
// its own and is covered by the one above (F10:F11 in the file).
export type DoorRow = { id: string; label: string; spec: string; option: string; qty: string; shareQty: boolean };

export type DoorForm = {
  modelName: string;
  film: string;
  calc: DoorCalc;
  pairs: DoorPair[];
  rows: DoorRow[];
  // 기타: the line under it, then the four cells of the row below.
  note: string;
  noteCells: string[];
};

const defaultDoorCalc = (): DoorCalc => ({ thickness: '', width: '', height: '', sill: '식무', floor: '마루(-40)', hole: '실린더타공', sets: '1SET' });

export function defaultDoorForm(makeId: MakeId): DoorForm {
  return {
    modelName: '',
    film: '',
    calc: defaultDoorCalc(),
    pairs: [],
    rows: [
      { id: makeId(), label: '평판', spec: '40*12', option: '', qty: '', shareQty: false },
      { id: makeId(), label: '걸레받이', spec: '40', option: '', qty: '', shareQty: false },
      { id: makeId(), label: '', spec: '', option: '', qty: '', shareQty: false },
      { id: makeId(), label: '', spec: '', option: '', qty: '', shareQty: true },
    ],
    note: '',
    noteCells: ['', '', '', ''],
  };
}

function normalizeDoorForm(value: unknown, makeId: MakeId): DoorForm {
  const source = record(value);
  const base = defaultDoorForm(makeId);
  if (!Object.keys(source).length) return base;
  const calcSource = record(source.calc);
  const sill: DoorSill = calcSource.sill === '식유' ? '식유' : '식무';
  const calc: DoorCalc = {
    thickness: text(calcSource.thickness, 10),
    width: text(calcSource.width, 10),
    height: text(calcSource.height, 10),
    sill,
    floor: doorFloorOptions(sill).includes(text(calcSource.floor)) ? text(calcSource.floor) : doorFloorOptions(sill)[0],
    hole: 'hole' in calcSource ? text(calcSource.hole, 40) : base.calc.hole,
    sets: 'sets' in calcSource ? text(calcSource.sets, 20) : base.calc.sets,
  };
  const pairs = list(source.pairs).map((pair) => ({
    id: idOf(pair.id, makeId),
    frame: text(pair.frame, 40),
    frameOption: text(pair.frameOption, 40),
    sets: text(pair.sets, 20),
    door: text(pair.door, 40),
    doorOption: text(pair.doorOption, 40),
  }));
  const rows = Array.isArray(source.rows)
    ? list(source.rows).map((row, index, all) => ({
        id: idOf(row.id, makeId),
        label: text(row.label, 40),
        spec: text(row.spec, 40),
        option: text(row.option, 40),
        qty: text(row.qty, 20),
        // Saved before rows could be moved: the last of the four shared the 수량 above it.
        shareQty: index > 0 && ('shareQty' in row ? row.shareQty === true : index === 3 && all.length === 4),
      }))
    : base.rows;
  const cells = Array.isArray(source.noteCells) ? source.noteCells : [];
  return {
    modelName: text(source.modelName, 40),
    film: text(source.film, 40),
    calc,
    pairs,
    rows,
    note: text(source.note, 200),
    noteCells: [0, 1, 2, 3].map((index) => text(cells[index], 60)),
  };
}

// ---------------------------------------------------------------- 마감 리스트

// part: '' for most rows; a 도배 room is two rows, 벽체 then 천정, under one room name.
export type FinishRow = { id: string; group: string; item: string; part: '' | '벽체' | '천정'; color: string; model: string; vendor: string; order: string };

// The rows of 마감재.xlsx (분류, 구분). '인테리어  필름' keeps the file's two spaces.
const FINISH_ROWS: Array<[string, string]> = [
  ['현관중문', '스윙도어,초슬림3중도어'],
  ['현관중문', '파티션'],
  ['목공사', '방문(ABS)'],
  ['목공사', '폴딩도어'],
  ['목공사', '몰딩'],
  ['목공사', '걸레받이'],
  ['도장', '탄성코트'],
  ['인테리어  필름', '현관문'],
  ['인테리어  필름', '도어(방문)'],
  ['인테리어  필름', '샷시'],
  ['바닥재', '강마루'],
  ['가구', '신발장'],
  ['가구', '붙박이장'],
  ['가구', '창고장'],
  ['씽크대', '상부장'],
  ['씽크대', '하부장'],
  ['씽크대', '상판(옵션)'],
  ['씽크대', '후드'],
  ['씽크대', '씽크볼'],
  ['씽크대', '쿡탑/인덕션'],
  ['씽크대', '보일러분배기'],
  ['조명기구', '거실/주방'],
  ['조명기구', '방등'],
  ['조명기구', '식탁등'],
  ['조명기구', '커튼박스'],
  ['조명기구', '등박스'],
  ['조명기구', '씽크대상부장'],
  ['조명기구', '신발장하부'],
  ['조명기구', '욕실장하부'],
  ['조명기구', '비디오폰'],
  ['조명기구', '디지털도어락'],
];
const FINISH_ROOMS = ['거실', '안방', '입구방좌', '입구방우', '주방옆방'];

// The 분류 the file writes top to bottom, one letter a line.
export const FINISH_VERTICAL_GROUPS = ['목공사', '가구', '씽크대', '조명기구', '도배'];

const finishRow = (makeId: MakeId, group: string, item: string, part: FinishRow['part'] = ''): FinishRow => ({ id: makeId(), group, item, part, color: '', model: '', vendor: '', order: '' });

export function defaultFinishRows(makeId: MakeId): FinishRow[] {
  return [
    ...FINISH_ROWS.map(([group, item]) => finishRow(makeId, group, item)),
    ...FINISH_ROOMS.flatMap((room) => [finishRow(makeId, '도배', room, '벽체'), finishRow(makeId, '도배', room, '천정')]),
  ];
}

const lastIndexOfGroup = <T extends { group: string }>(rows: T[], group: string) => rows.reduce((last, row, index) => (row.group === group ? index : last), -1);

// [+ 줄]: a blank row after the 분류's last row (a 도배 room: 벽체 and 천정).
export function finishAddRow(rows: FinishRow[], group: string, makeId: MakeId): FinishRow[] {
  const last = lastIndexOfGroup(rows, group);
  const isRooms = rows.some((row) => row.group === group && row.part);
  const added = isRooms ? [finishRow(makeId, group, '', '벽체'), finishRow(makeId, group, '', '천정')] : [finishRow(makeId, group, '')];
  if (last < 0) return [...rows, ...added];
  return [...rows.slice(0, last + 1), ...added, ...rows.slice(last + 1)];
}

// [×]: the row, or the whole room for either half of a 도배 room.
export function finishRemoveRow(rows: FinishRow[], id: string): FinishRow[] {
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return rows;
  const row = rows[index];
  const gone = new Set([id]);
  if (row.part === '벽체' && rows[index + 1]?.part === '천정') gone.add(rows[index + 1].id);
  if (row.part === '천정' && rows[index - 1]?.part === '벽체') gone.add(rows[index - 1].id);
  return rows.filter((item) => !gone.has(item.id));
}

// Row spans: 분류 over its rows, a room over its 벽체 and 천정 (0: covered by the row above).
export function finishSpans(rows: FinishRow[]): Array<{ group: number; item: number }> {
  return rows.map((row, index) => {
    const group = index > 0 && rows[index - 1].group === row.group ? 0 : countRun(rows, index, (other) => other.group === row.group);
    let item = 1;
    if (row.part === '벽체' && rows[index + 1]?.part === '천정') item = 2;
    if (row.part === '천정' && rows[index - 1]?.part === '벽체') item = 0;
    return { group, item };
  });
}

function countRun<T>(rows: T[], start: number, same: (row: T) => boolean): number {
  let end = start;
  while (end + 1 < rows.length && same(rows[end + 1])) end += 1;
  return end - start + 1;
}

function normalizeFinishRows(value: unknown, makeId: MakeId): FinishRow[] {
  const source = record(value);
  if (!Array.isArray(source.rows)) return defaultFinishRows(makeId);
  return list(source.rows).map((row) => ({
    id: idOf(row.id, makeId),
    group: text(row.group, 40),
    item: text(row.item, 60),
    part: row.part === '벽체' || row.part === '천정' ? row.part : '',
    color: text(row.color, 60),
    model: text(row.model, 60),
    vendor: text(row.vendor, 60),
    order: text(row.order, 40),
  }));
}

// ---------------------------------------------------------------- 욕실 설비 발주서

// shareQty: the 수량 cell is the row above's (거실 화장실 벽·바닥타일 in the file); fixedKind: the 종류 is part of the form
// (시멘트's four kinds), not a yellow blank.
export type BathRow = { id: string; group: string; item: string; kind: string; qty: string; unit: string; shareQty: boolean; fixedKind: boolean };

// siteLine and arrival: null follows the site name and the 입고 예정일.
export type BathForm = { siteLine: string | null; arrival: string | null; rows: BathRow[] };

type BathSeed = [group: string, item: string, unit: string, extra?: { kind?: string; shareQty?: boolean }];

const BATH_ROWS: BathSeed[] = [
  ['거실 화장실', '벽타일', '평'],
  ['거실 화장실', '바닥타일', '평', { shareQty: true }],
  ['거실 화장실', '욕조/파티션', 'EA'],
  ['거실 화장실', '세면기', 'EA'],
  ['거실 화장실', '양변기', 'EA'],
  ['거실 화장실', '욕실장/거울', 'EA'],
  ['거실 화장실', '샤워수전', 'EA'],
  ['거실 화장실', '세면수전', 'EA'],
  ['안방 화장실', '벽타일', '평'],
  ['안방 화장실', '바닥타일', '평'],
  ['안방 화장실', '욕조/파티션', 'EA'],
  ['안방 화장실', '세면기', 'EA'],
  ['안방 화장실', '양변기', 'EA'],
  ['안방 화장실', '수건장 /거울', 'EA'],
  ['안방 화장실', '세면수전', 'EA'],
  ['안방 화장실', '샤워수전', 'EA'],
  ['주방타일', '벽', '평'],
  ['현관타일', '벽타일', '평'],
  ['현관타일', '바닥타일', '평'],
  ['베란다', '거실앞베란다', '평'],
  ['베란다', '안방앞베란다', '평'],
  ['베란다', '다용도실', '평'],
  ['부자재', '시멘트', '포', { kind: '백시멘트' }],
  ['부자재', '시멘트', '포', { kind: '압착시멘트' }],
  ['부자재', '시멘트', '포', { kind: '떠붙임몰탈' }],
  ['부자재', '시멘트', 'SET', { kind: '석재용엑폭시' }],
  ['부자재', '매지시멘트', 'EA'],
  ['부자재', '코너비트', 'EA'],
  ['부자재', '실리콘', 'EA'],
  ['부자재', '유가', 'EA'],
  ['부자재', '수건/휴지걸이', 'EA'],
  ['부자재', '슬라이드바', 'EA'],
  ['부자재', '샴푸선반', 'EA'],
  ['부자재', '씽크수전', 'EA'],
];

const bathRow = (makeId: MakeId, group: string, item: string, unit: string, extra: { kind?: string; shareQty?: boolean } = {}): BathRow => ({
  id: makeId(),
  group,
  item,
  kind: extra.kind ?? '',
  qty: '',
  unit,
  shareQty: Boolean(extra.shareQty),
  fixedKind: Boolean(extra.kind),
});

export function defaultBathForm(makeId: MakeId): BathForm {
  return { siteLine: null, arrival: null, rows: BATH_ROWS.map(([group, item, unit, extra]) => bathRow(makeId, group, item, unit, extra)) };
}

// [+ 줄]: a blank row after the 구분's last row, in the unit of that row.
export function bathAddRow(rows: BathRow[], group: string, makeId: MakeId): BathRow[] {
  const last = lastIndexOfGroup(rows, group);
  const added = bathRow(makeId, group, '', last >= 0 ? rows[last].unit : 'EA');
  if (last < 0) return [...rows, added];
  return [...rows.slice(0, last + 1), added, ...rows.slice(last + 1)];
}

// [×]: the row; a row that shared its 수량 takes it over.
export function bathRemoveRow(rows: BathRow[], id: string): BathRow[] {
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return rows;
  const removed = rows[index];
  return rows
    .map((row, at) => (at === index + 1 && row.shareQty && !removed.shareQty ? { ...row, shareQty: false, qty: row.qty || removed.qty } : row))
    .filter((row) => row.id !== id);
}

// Row spans: 구분 over its rows, a 소구분 over the rows repeating it (시멘트), a 수량 over the rows sharing it.
export function bathSpans(rows: BathRow[]): Array<{ group: number; item: number; qty: number }> {
  return rows.map((row, index) => {
    const prev = rows[index - 1];
    const group = prev && prev.group === row.group ? 0 : countRun(rows, index, (other) => other.group === row.group);
    const sameItem = (other: BathRow) => other.group === row.group && Boolean(row.item) && other.item === row.item;
    const item = prev && sameItem(prev) ? 0 : countRun(rows, index, sameItem);
    let qty = 0;
    if (!(row.shareQty && prev)) {
      qty = 1;
      while (rows[index + qty]?.shareQty) qty += 1;
    }
    return { group, item, qty };
  });
}

// The 입고 line: what was typed, else 입고 and the 입고 예정일 (2026-12-16 → 입고 12월 16일).
export function bathArrivalText(arrival: string | null, deliveryDate: string): string {
  if (arrival !== null) return arrival;
  const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(deliveryDate || '');
  return match ? `입고 ${Number(match[1])}월 ${Number(match[2])}일` : '';
}

function normalizeBathForm(value: unknown, makeId: MakeId): BathForm {
  const source = record(value);
  const base = defaultBathForm(makeId);
  const typed = (field: unknown) => (typeof field === 'string' && field.trim() ? field.trim().slice(0, 80) : null);
  return {
    siteLine: typed(source.siteLine),
    arrival: typed(source.arrival),
    rows: Array.isArray(source.rows)
      ? list(source.rows).map((row, index) => ({
          id: idOf(row.id, makeId),
          group: text(row.group, 40),
          item: text(row.item, 60),
          kind: text(row.kind, 60),
          qty: text(row.qty, 20),
          unit: text(row.unit, 10),
          shareQty: index > 0 && row.shareQty === true,
          fixedKind: row.fixedKind === true,
        }))
      : base.rows,
  };
}

// ---------------------------------------------------------------- saved form

export type PurchaseFormData = DoorForm | { rows: FinishRow[] } | BathForm;

export function isPurchaseFormKind(value: unknown): value is PurchaseFormKind {
  return typeof value === 'string' && (PURCHASE_FORM_KINDS as string[]).includes(value);
}

// The form saved on a purchase order, cleaned: null for an order that is not one of the three forms.
export function normalizePurchaseForm(kind: 'door', value: unknown, makeId: MakeId): DoorForm;
export function normalizePurchaseForm(kind: 'finish', value: unknown, makeId: MakeId): { rows: FinishRow[] };
export function normalizePurchaseForm(kind: 'bath', value: unknown, makeId: MakeId): BathForm;
export function normalizePurchaseForm(kind: unknown, value: unknown, makeId: MakeId): PurchaseFormData | null;
export function normalizePurchaseForm(kind: unknown, value: unknown, makeId: MakeId): PurchaseFormData | null {
  if (kind === 'door') return normalizeDoorForm(value, makeId);
  if (kind === 'finish') return { rows: normalizeFinishRows(value, makeId) };
  if (kind === 'bath') return normalizeBathForm(value, makeId);
  return null;
}

// The name an order goes by in 서류 출력 (the 발주서 group there, and the PDF file name).
export function purchaseDocumentTitle(order: { title?: string; vendorName?: string }): string {
  return (order.title || '').trim() || (order.vendorName || '').trim() || '무제';
}

// The empty '새 발주서' the 발주서 tab used to start every estimate with. The tab now starts empty (the form cards),
// so one left untouched in a saved estimate is dropped when it is opened or saved.
type PurchaseOrderLike = {
  title?: string;
  vendorName?: string;
  memo?: string;
  deliveryDate?: string;
  formKind?: unknown;
  items?: { category?: string; modelName?: string; spec?: string; note?: string; quantity?: number | string; unitPrice?: number | string }[];
};
export function isBlankDefaultPurchaseOrder(order: PurchaseOrderLike): boolean {
  if (order.formKind) return false;
  if (!['', '새 발주서'].includes((order.title || '').trim())) return false;
  if ([order.vendorName, order.memo, order.deliveryDate].some((value) => String(value || '').trim())) return false;
  return (order.items || []).every(
    (item) => !item.category && !item.modelName && !item.spec && !item.note && !Number(item.quantity || 0) && !Number(item.unitPrice || 0),
  );
}
