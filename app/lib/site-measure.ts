// 실측 도면 (site measurement plan): rules shared by the phone app, the estimate page and the API.
// A plan is rectangular spaces placed on one sheet (mm, y down) plus doors, windows and passages cut into their sides.
// The drawing editor itself is public/manager-weve-7519/m/measure-editor.html; it keeps the same plan shape.

export const SITE_MEASURES_COLLECTION = 'siteMeasures';
// One plan per site: the Firestore document id is the site id.

export const MEASURE_WALL = 120; // wall thickness between spaces, mm
export const MEASURE_PARTITION = 100; // thickness of a wall drawn by hand inside a space, mm
export const MEASURE_MAX_ROOMS = 80;
export const MEASURE_MAX_OPENINGS = 300;
export const MEASURE_MAX_WALLS = 50; // hand-drawn walls per space
export const MEASURE_MAX_JSON = 300_000; // characters of a stored plan
export const MEASURE_MAX_LINES = 200; // guide lines drawn on the plan to close off an area
export const MEASURE_MAX_ITEMS = 200; // pieces of furniture

export const MEASURE_SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type MeasureSide = (typeof MEASURE_SIDES)[number];
export type MeasureOpeningType = 'door' | 'win' | 'pass';

// Floor finishes the editor draws ('none' = no pattern). The editor page keeps the same keys (FLOORS there).
export const MEASURE_FLOORS = ['oak', 'wood', 'porcelain', 'bath', 'balcony', 'none'] as const;
export type MeasureFloor = (typeof MEASURE_FLOORS)[number];

export type MeasureWall = { x1: number; y1: number; x2: number; y2: number; h?: number };
export type MeasureRoom = {
  id: string;
  name: string;
  x: number;
  y: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
  ceil: number;
  sep: boolean; // the four sides were measured separately
  walls: MeasureWall[];
  growL?: boolean; // grows to the left when resized (it was added on the left of a wall)
  growT?: boolean;
  grp?: string; // one of the rectangles of a space filled from a closed-off area; they touch with no wall between
  todo?: (MeasureSide | 'ceil')[]; // sides (and the ceiling) of a new space still holding their first value
  // How the space should look, for showing the plan and the 3D view. None of it changes sizes, areas or the CAD file.
  floor?: MeasureFloor; // chosen by hand; without it the editor goes by the space's name
  paint?: string; // wall colour, '#rrggbb'; white without it
  accent?: Partial<Record<MeasureSide, string>>; // walls painted another colour than the rest of the space
};
const OPENING_TODO = ['off', 'w', 'h', 'sill'] as const;
export type MeasureOpeningTodo = (typeof OPENING_TODO)[number];
export type MeasureOpening = {
  id: string;
  room: string;
  side: MeasureSide;
  t: MeasureOpeningType;
  off: number; // from the start of the side (left end of top/bottom, top end of left/right), mm
  w: number;
  h: number;
  sill: number;
  out?: boolean; // a door that swings to the far side of its wall
  hinge?: 'b'; // hinged at the far end
  todo?: MeasureOpeningTodo[]; // numbers still holding the value the opening was placed with
};
export type MeasureLine = { x1: number; y1: number; x2: number; y2: number };
// Furniture the editor can put on the plan. Names, usual sizes and shapes are in the editor's measure-furniture.js (same keys).
export const MEASURE_ITEM_KINDS = [
  'sofa3', 'sofa2', 'couch', 'armchair', 'coffee', 'coffeeround', 'tvstand', 'tv', 'rug', 'aircon', 'bookshelf', 'plant', 'lamp', 'curtain',
  'bedking', 'bedqueen', 'bedsingle', 'nightstand', 'closet', 'dresser', 'vanity', 'desk', 'chair',
  'counter', 'sink', 'cooktop', 'upper', 'tall', 'island', 'fridge', 'dining4', 'dining6', 'dininground', 'stool',
  'toilet', 'basin', 'bathcab', 'bathtub', 'shower',
  'shoes', 'washer', 'washtower', 'storage', 'block',
] as const;
export type MeasureItemKind = (typeof MEASURE_ITEM_KINDS)[number];
// One piece: x, y is its middle on the plan and rot turns it clockwise in degrees (0: its back to the top). Like the finishes it
// is only for showing: it changes no size, area or CAD file.
export type MeasureItem = { id: string; t: MeasureItemKind; x: number; y: number; rot: number; w: number; d: number; h: number; c?: string; flip?: boolean };
export type MeasurePlan = { rooms: MeasureRoom[]; ops: MeasureOpening[]; lock: boolean; lines?: MeasureLine[]; items?: MeasureItem[] };

export const OPENING_LABEL: Record<MeasureOpeningType, string> = { door: '문', win: '창', pass: '통로' };
const OPENING_PREFIX: Record<MeasureOpeningType, string> = { door: 'D', win: 'W', pass: 'P' };
const OPPOSITE: Record<MeasureSide, MeasureSide> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

export const emptyMeasurePlan = (): MeasurePlan => ({ rooms: [], ops: [], lock: false });

// ---------- checking a plan that came from a browser ----------

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const within = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const COORD = 1_000_000; // a sheet of 1 km is far more than any site
const colour = (value: unknown) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '');

type Parsed = { ok: true; plan: MeasurePlan } | { ok: false; error: string };
const refuse = (error: string): { ok: false; error: string } => ({ ok: false, error });

function parseWall(value: unknown): MeasureWall | null {
  if (!isRecord(value)) return null;
  const { x1, y1, x2, y2, h } = value;
  if (!within(x1, -COORD, COORD) || !within(y1, -COORD, COORD) || !within(x2, -COORD, COORD) || !within(y2, -COORD, COORD)) return null;
  const wall: MeasureWall = { x1, y1, x2, y2 };
  if (within(h, 1, 20_000)) wall.h = h;
  return wall;
}

// Takes what the editor sends and returns a clean copy, or why it cannot be saved. Sizes outside what a real site can
// have are refused rather than corrected, so a broken editor never stores a quietly different drawing.
export function parseMeasurePlan(input: unknown): Parsed {
  if (!isRecord(input) || !Array.isArray(input.rooms) || !Array.isArray(input.ops)) return refuse('도면 형식이 올바르지 않아요.');
  if (input.rooms.length > MEASURE_MAX_ROOMS) return refuse(`공간은 ${MEASURE_MAX_ROOMS}개까지 넣을 수 있어요.`);
  if (input.ops.length > MEASURE_MAX_OPENINGS) return refuse(`문·창은 ${MEASURE_MAX_OPENINGS}개까지 넣을 수 있어요.`);

  const rooms: MeasureRoom[] = [];
  const ids = new Set<string>();
  for (const value of input.rooms) {
    if (!isRecord(value) || typeof value.id !== 'string' || !ID.test(value.id) || ids.has(value.id)) return refuse('공간 정보가 올바르지 않아요.');
    const { x, y, top, right, bottom, left, ceil } = value;
    if (!within(x, -COORD, COORD) || !within(y, -COORD, COORD)) return refuse('공간 위치가 올바르지 않아요.');
    if (!within(top, 100, 100_000) || !within(right, 100, 100_000) || !within(bottom, 100, 100_000) || !within(left, 100, 100_000)) {
      return refuse('공간 길이는 100~100,000mm 사이여야 해요.');
    }
    if (!within(ceil, 500, 20_000)) return refuse('천장고는 500~20,000mm 사이여야 해요.');
    const rawWalls = Array.isArray(value.walls) ? value.walls : [];
    if (rawWalls.length > MEASURE_MAX_WALLS) return refuse(`한 공간에 그린 벽은 ${MEASURE_MAX_WALLS}개까지예요.`);
    const walls: MeasureWall[] = [];
    for (const raw of rawWalls) {
      const wall = parseWall(raw);
      if (!wall) return refuse('그린 벽 정보가 올바르지 않아요.');
      walls.push(wall);
    }
    const room: MeasureRoom = {
      id: value.id,
      name: typeof value.name === 'string' ? value.name.trim().slice(0, 30) : '',
      x,
      y,
      top,
      right,
      bottom,
      left,
      ceil,
      sep: value.sep === true || top !== bottom || left !== right,
      walls,
    };
    if (value.growL === true) room.growL = true;
    if (value.growT === true) room.growT = true;
    if (typeof value.grp === 'string' && ID.test(value.grp)) room.grp = value.grp;
    if (Array.isArray(value.todo) && !room.grp) {
      const todo = [...MEASURE_SIDES, 'ceil' as const].filter((sd) => (value.todo as unknown[]).includes(sd));
      if (todo.length) room.todo = todo;
    }
    // Looks only: one that is not ours is dropped, and the measured plan is still saved.
    const floor = MEASURE_FLOORS.find((key) => key === value.floor);
    if (floor) room.floor = floor;
    const paint = colour(value.paint);
    if (paint) room.paint = paint;
    if (isRecord(value.accent)) {
      const accent: Partial<Record<MeasureSide, string>> = {};
      for (const side of MEASURE_SIDES) {
        const own = colour(value.accent[side]);
        if (own) accent[side] = own;
      }
      if (Object.keys(accent).length) room.accent = accent;
    }
    ids.add(room.id);
    rooms.push(room);
  }

  const ops: MeasureOpening[] = [];
  const opIds = new Set<string>();
  for (const value of input.ops) {
    if (!isRecord(value) || typeof value.id !== 'string' || !ID.test(value.id) || opIds.has(value.id)) return refuse('문·창 정보가 올바르지 않아요.');
    const { room, side, t, off, w, h, sill } = value;
    if (typeof room !== 'string' || !ids.has(room)) return refuse('문·창이 없는 공간을 가리켜요.');
    if (!MEASURE_SIDES.includes(side as MeasureSide) || (t !== 'door' && t !== 'win' && t !== 'pass')) return refuse('문·창 정보가 올바르지 않아요.');
    if (!within(off, -100_000, 100_000) || !within(w, 50, 100_000) || !within(h, 50, 20_000) || !within(sill, 0, 20_000)) {
      return refuse('문·창 크기가 올바르지 않아요.');
    }
    const op: MeasureOpening = { id: value.id, room, side: side as MeasureSide, t, off, w, h, sill };
    if (value.out === true) op.out = true;
    if (value.hinge === 'b') op.hinge = 'b';
    if (Array.isArray(value.todo)) {
      const todo = OPENING_TODO.filter((k) => (value.todo as unknown[]).includes(k));
      if (todo.length) op.todo = todo;
    }
    opIds.add(op.id);
    ops.push(op);
  }

  const rawLines = Array.isArray(input.lines) ? input.lines : [];
  if (rawLines.length > MEASURE_MAX_LINES) return refuse(`선은 ${MEASURE_MAX_LINES}개까지 그릴 수 있어요.`);
  const lines: MeasureLine[] = [];
  for (const raw of rawLines) {
    const wall = parseWall(raw);
    if (!wall) return refuse('선 정보가 올바르지 않아요.');
    lines.push({ x1: wall.x1, y1: wall.y1, x2: wall.x2, y2: wall.y2 });
  }

  // Furniture is only for showing: a piece that is not ours is left out, never a reason to refuse the measured plan.
  const items: MeasureItem[] = [];
  const itemIds = new Set<string>();
  for (const value of Array.isArray(input.items) ? input.items : []) {
    if (items.length >= MEASURE_MAX_ITEMS) break;
    const t = isRecord(value) ? MEASURE_ITEM_KINDS.find((key) => key === value.t) : undefined;
    if (!t || typeof value.id !== 'string' || !ID.test(value.id) || itemIds.has(value.id)) continue;
    const { id, x, y, rot, w, d, h } = value;
    if (!within(x, -COORD, COORD) || !within(y, -COORD, COORD) || !within(rot, -36_000, 36_000)) continue;
    if (!within(w, 10, 20_000) || !within(d, 10, 20_000) || !within(h, 5, 5_000)) continue;
    const item: MeasureItem = { id, t, x: Math.round(x), y: Math.round(y), rot: ((Math.round(rot) % 360) + 360) % 360, w: Math.round(w), d: Math.round(d), h: Math.round(h) };
    const c = colour(value.c);
    if (c) item.c = c;
    if (value.flip === true) item.flip = true;
    itemIds.add(id);
    items.push(item);
  }

  const plan: MeasurePlan = { rooms, ops, lock: input.lock === true };
  if (lines.length) plan.lines = lines;
  if (items.length) plan.items = items;
  if (JSON.stringify(plan).length > MEASURE_MAX_JSON) return refuse('도면이 너무 커서 저장할 수 없어요.');
  return { ok: true, plan };
}

// ---------- geometry (the editor uses the same rules) ----------

export const roomWidth = (r: MeasureRoom) => (r.top + r.bottom) / 2;
export const roomHeight = (r: MeasureRoom) => (r.left + r.right) / 2;
const isHorizontal = (side: MeasureSide) => side === 'top' || side === 'bottom';
const sideLength = (r: MeasureRoom, side: MeasureSide) => (isHorizontal(side) ? roomWidth(r) : roomHeight(r));

type Range = [number, number];

// Room b touches room a's side across one wall thickness: the shared range along that side, in a's own coordinates.
function touch(a: MeasureRoom, side: MeasureSide, b: MeasureRoom): { lo: number; hi: number } | null {
  const aw = roomWidth(a);
  const ah = roomHeight(a);
  const bw = roomWidth(b);
  const bh = roomHeight(b);
  const T = MEASURE_WALL;
  let ok = false;
  let lo = 0;
  let hi = 0;
  if (side === 'right' || side === 'left') {
    ok = side === 'right' ? Math.abs(a.x + aw + T - b.x) < 2 : Math.abs(b.x + bw + T - a.x) < 2;
    lo = Math.max(a.y, b.y) - a.y;
    hi = Math.min(a.y + ah, b.y + bh) - a.y;
  } else {
    ok = side === 'bottom' ? Math.abs(a.y + ah + T - b.y) < 2 : Math.abs(b.y + bh + T - a.y) < 2;
    lo = Math.max(a.x, b.x) - a.x;
    hi = Math.min(a.x + aw, b.x + bw) - a.x;
  }
  return ok && hi - lo > 1 ? { lo, hi } : null;
}

// Parts of one filled area touch with no wall between: the stretch of a's side that opens onto part b, in a's coordinates.
function touchMate(a: MeasureRoom, side: MeasureSide, b: MeasureRoom): Range | null {
  const aw = roomWidth(a);
  const ah = roomHeight(a);
  const bw = roomWidth(b);
  const bh = roomHeight(b);
  let ok = false;
  let lo = 0;
  let hi = 0;
  if (side === 'right' || side === 'left') {
    ok = side === 'right' ? Math.abs(a.x + aw - b.x) < 2 : Math.abs(b.x + bw - a.x) < 2;
    lo = Math.max(a.y, b.y) - a.y;
    hi = Math.min(a.y + ah, b.y + bh) - a.y;
  } else {
    ok = side === 'bottom' ? Math.abs(a.y + ah - b.y) < 2 : Math.abs(b.y + bh - a.y) < 2;
    lo = Math.max(a.x, b.x) - a.x;
    hi = Math.min(a.x + aw, b.x + bw) - a.x;
  }
  return ok && hi - lo > 1 ? [lo, hi] : null;
}

const mates = (plan: MeasurePlan, r: MeasureRoom) => (r.grp ? plan.rooms.filter((q) => q !== r && q.grp === r.grp) : []);
const mateRanges = (plan: MeasurePlan, r: MeasureRoom, side: MeasureSide) =>
  mates(plan, r).flatMap((b) => {
    const t = touchMate(r, side, b);
    return t ? [t] : [];
  });
const insideMate = (plan: MeasurePlan, r: MeasureRoom, [x, y]: [number, number]) =>
  mates(plan, r).some((q) => x > q.x + 0.5 && x < q.x + roomWidth(q) - 0.5 && y > q.y + 0.5 && y < q.y + roomHeight(q) - 0.5);
// The rectangles of r's space (just r unless it is part of a filled area), and the one that carries the name.
const groupOf = (plan: MeasurePlan, r: MeasureRoom) => (r.grp ? plan.rooms.filter((q) => q.grp === r.grp) : [r]);
const isGroupMain = (plan: MeasurePlan, r: MeasureRoom) =>
  !r.grp || groupOf(plan, r).reduce((a, q) => (roomWidth(q) * roomHeight(q) > roomWidth(a) * roomHeight(a) ? q : a)) === r;

const neighbours = (plan: MeasurePlan, a: MeasureRoom, side: MeasureSide) =>
  plan.rooms.flatMap((b) => {
    const t = b === a ? null : touch(a, side, b);
    return t ? [{ b, t }] : [];
  });

// The space on the other side of an opening's wall, if a space is there.
function partner(plan: MeasurePlan, o: MeasureOpening): MeasureRoom | null {
  const a = plan.rooms.find((r) => r.id === o.room);
  if (!a) return null;
  return neighbours(plan, a, o.side).find((n) => o.off < n.t.hi - 1 && o.off + o.w > n.t.lo + 1)?.b ?? null;
}

// Openings that cut this side of room r, its own and its neighbours' shared ones, with their offset along this side.
function sideOpenings(plan: MeasurePlan, r: MeasureRoom, side: MeasureSide) {
  const own = plan.ops.filter((o) => o.room === r.id && o.side === side).map((o) => ({ o, off: o.off, own: true }));
  const shared = plan.ops.flatMap((o) => {
    if (o.room === r.id || o.side !== OPPOSITE[side]) return [];
    const q = plan.rooms.find((room) => room.id === o.room);
    if (!q || !neighbours(plan, q, o.side).some((n) => n.b === r && o.off < n.t.hi - 1 && o.off + o.w > n.t.lo + 1)) return [];
    return [{ o, off: (isHorizontal(side) ? q.x - r.x : q.y - r.y) + o.off, own: false }];
  });
  return [...own, ...shared].sort((a, b) => a.off - b.off);
}

// D1, W1, P1… in the order the openings were added.
function openingNumbers(plan: MeasurePlan) {
  const count: Record<MeasureOpeningType, number> = { door: 0, win: 0, pass: 0 };
  const numbers = new Map<MeasureOpening, string>();
  for (const o of plan.ops) {
    count[o.t] += 1;
    numbers.set(o, OPENING_PREFIX[o.t] + count[o.t]);
  }
  return numbers;
}

export type MeasureSummary = { rooms: number; openings: number; areaM2: number };

export function summarizeMeasure(plan: MeasurePlan): MeasureSummary {
  const area = plan.rooms.reduce((sum, r) => sum + (roomWidth(r) * roomHeight(r)) / 1e6, 0);
  const spaces = new Set(plan.rooms.map((r) => r.grp || r.id)).size;
  return { rooms: spaces, openings: plan.ops.length, areaM2: Math.round(area * 100) / 100 };
}

// ---------- Firestore record ----------

export type MeasureAuthor = { loginId: string; name: string };
export type SiteMeasureView = {
  siteId: string;
  plan: MeasurePlan;
  summary: MeasureSummary;
  updatedAt: string;
  updatedByName: string;
  // The stored document's updateTime. A save names the version it was opened at, so two people never overwrite each other.
  version: string;
};

export function measureRecord(siteId: string, plan: MeasurePlan, author: MeasureAuthor, nowIso: string): Record<string, unknown> {
  const summary = summarizeMeasure(plan);
  return {
    siteId,
    planJson: JSON.stringify(plan),
    rooms: summary.rooms,
    openings: summary.openings,
    areaM2: summary.areaM2,
    updatedAt: nowIso,
    updatedBy: author.loginId,
    updatedByName: author.name,
  };
}

export function toSiteMeasureView(record: Record<string, unknown> | null | undefined, version: string): SiteMeasureView | null {
  if (!record || typeof record.siteId !== 'string' || typeof record.planJson !== 'string') return null;
  let raw: unknown;
  try {
    raw = JSON.parse(record.planJson);
  } catch {
    return null;
  }
  const parsed = parseMeasurePlan(raw);
  if (!parsed.ok) return null;
  return {
    siteId: record.siteId,
    plan: parsed.plan,
    summary: summarizeMeasure(parsed.plan),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
    updatedByName: typeof record.updatedByName === 'string' ? record.updatedByName : '',
    version,
  };
}

// The same id rule as office records (app/lib/mobile-overview.ts), since a plan's id is its site's id.
const SITE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export const isMeasureSiteId = (value: unknown): value is string => typeof value === 'string' && SITE_ID.test(value);

// The save request: which site, the plan, and the version it was opened at ('' for a site with no plan yet).
export function parseMeasureSave(
  input: unknown,
): { ok: true; siteId: string; plan: MeasurePlan; version: string } | { ok: false; error: string } {
  if (!isRecord(input)) return refuse('요청 형식이 올바르지 않아요.');
  const { siteId, version } = input;
  if (!isMeasureSiteId(siteId)) return refuse('현장을 선택해 주세요.');
  if (typeof version !== 'string' || version.length > 64) return refuse('요청 형식이 올바르지 않아요.');
  const parsed = parseMeasurePlan(input.plan);
  if (!parsed.ok) return parsed;
  return { ok: true, siteId, plan: parsed.plan, version };
}

// ---------- CAD export: DXF R12, millimetres, one layer per kind ----------

const fmt = (n: number) => Math.round(n).toLocaleString('ko-KR');
const fmtWidth = (r: MeasureRoom) => (Math.abs(r.top - r.bottom) >= 1 ? `${fmt(r.top)}/${fmt(r.bottom)}` : fmt(r.top));
const fmtHeight = (r: MeasureRoom) => (Math.abs(r.left - r.right) >= 1 ? `${fmt(r.left)}/${fmt(r.right)}` : fmt(r.left));

export const DXF_LAYERS: ReadonlyArray<readonly [string, number]> = [
  ['WALL', 7],
  ['PARTITION', 8],
  ['DOOR', 3],
  ['WINDOW', 5],
  ['OPENING', 30],
  ['DIM', 1],
  ['TEXT', 7],
];

// R12 text is ASCII; anything else (Korean, ×, ²) goes as \U+XXXX, which CAD programs read back as the character.
const dxfText = (value: string) =>
  value.replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

// [a, b] with the ranges in cuts taken out.
function cutRange(a: number, b: number, cuts: Range[]): Range[] {
  let out: Range[] = [[a, b]];
  for (const [c0, c1] of cuts) {
    out = out.flatMap(([u, v]): Range[] => {
      if (c1 <= u || c0 >= v) return [[u, v]];
      const pieces: Range[] = [[u, Math.min(v, c0)], [Math.max(u, c1), v]];
      return pieces.filter(([p, q]) => q - p > 0.5);
    });
  }
  return out;
}

type Point = [number, number];
type Entity = Array<string | number>;

// The whole plan as a DXF drawing: walls with their openings cut out, door swings, windows, side lengths, space names and
// sizes, a title and a door/window schedule. y is flipped (the plan is y down, CAD is y up).
export function buildMeasureDxf(plan: MeasurePlan, options: { title: string; dateText: string }): string {
  const T = MEASURE_WALL;
  const entities: Entity[] = [];
  const f = (n: number) => String(Math.round(n * 100) / 100);
  const numbers = openingNumbers(plan);
  const line = (layer: string, [ax, ay]: Point, [bx, by]: Point) => {
    if (Math.hypot(bx - ax, by - ay) < 0.5) return;
    entities.push(['LINE', 8, layer, 10, f(ax), 20, f(-ay), 30, 0, 11, f(bx), 21, f(-by), 31, 0]);
  };
  const arc = (layer: string, [cx, cy]: Point, radius: number, a0: number, a1: number) => {
    entities.push(['ARC', 8, layer, 10, f(cx), 20, f(-cy), 30, 0, 40, f(radius), 50, f(a0), 51, f(a1)]);
  };
  const text = (layer: string, [x, y]: Point, height: number, value: string, rotation = 0, align = 1) => {
    entities.push(['TEXT', 8, layer, 10, f(x), 20, f(-y), 30, 0, 40, f(height), 1, dxfText(value), 50, f(rotation), 7, 'WEVE', 72, align, 11, f(x), 21, f(-y), 31, 0, 73, 2]);
  };
  const angle = (p: Point, q: Point) => (Math.atan2(-(q[1] - p[1]), q[0] - p[0]) * 180) / Math.PI;

  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  for (const r of plan.rooms) {
    const w = roomWidth(r);
    const h = roomHeight(r);
    x0 = Math.min(x0, r.x - T - 800);
    y0 = Math.min(y0, r.y - T - 800);
    x1 = Math.max(x1, r.x + w + T + 800);
    for (const side of MEASURE_SIDES) {
      const horizontal = isHorizontal(side);
      const length = sideLength(r, side);
      const origin = horizontal ? r.x : r.y;
      const inner = side === 'top' ? r.y : side === 'bottom' ? r.y + h : side === 'left' ? r.x : r.x + w;
      const outward = side === 'top' || side === 'left' ? -1 : 1;
      // a: along the side from its start; d: outward from the space's inner face.
      const P = (a: number, d: number): Point => (horizontal ? [origin + a, inner + outward * d] : [inner + outward * d, origin + a]);
      const cutting = sideOpenings(plan, r, side);
      const cuts = cutting.map((x): Range => [x.off, x.off + x.o.w]);
      const touching = neighbours(plan, r, side);
      // Where a part of a filled area opens onto the next part there is no wall. The outer face reaches one wall
      // thickness past an outside corner and stops one short where the area turns inward.
      const pieces = cutRange(0, length, mateRanges(plan, r, side));
      const turn = (e: number, dir: number) => (insideMate(plan, r, P(e + (dir * T) / 2, T / 2)) ? -T : T);
      for (const [p0, p1] of pieces) {
        for (const [a0, a1] of cutRange(p0, p1, cuts)) line('WALL', P(a0, 0), P(a1, 0));
        for (const [u0, u1] of cutRange(p0 - turn(p0, -1), p1 + turn(p1, 1), touching.map((n): Range => [n.t.lo, n.t.hi]))) {
          for (const [a0, a1] of cutRange(u0, u1, cuts)) line('WALL', P(a0, T), P(a1, T));
        }
      }
      for (const x of cutting) {
        if (!x.own) continue;
        const o = x.o;
        const a0 = x.off;
        const a1 = x.off + o.w;
        line('WALL', P(a0, 0), P(a0, T));
        line('WALL', P(a1, 0), P(a1, T));
        if (o.t === 'win') for (const d of [0, T / 2, T]) line('WINDOW', P(a0, d), P(a1, d));
        if (o.t === 'door') {
          const face = o.out ? T : 0;
          const hinge = P(o.hinge === 'b' ? a1 : a0, face);
          const closed = P(o.hinge === 'b' ? a0 : a1, face);
          const leaf = P(o.hinge === 'b' ? a1 : a0, face + (o.out ? o.w : -o.w));
          line('DOOR', hinge, leaf);
          const g1 = angle(hinge, closed);
          const g2 = angle(hinge, leaf);
          const sweep = (((g2 - g1) % 360) + 360) % 360;
          if (Math.abs(sweep - 90) < 1) arc('DOOR', hinge, o.w, g1, g2);
          else arc('DOOR', hinge, o.w, g2, g1);
        }
        const label = `${numbers.get(o)} ${fmt(o.w)}×${fmt(o.h)}${o.t === 'win' ? ` (바닥 ${fmt(o.sill)})` : ''}`;
        text('TEXT', P((a0 + a1) / 2, o.t === 'door' && !o.out ? -o.w - 140 : -170), 110, label, horizontal ? 0 : 90);
      }
      // The measured length of this side: outside the building on an outside wall, just inside the space otherwise.
      // A part of a filled area gets one length for each stretch of wall it really has.
      const outside = touching.length === 0;
      const d = outside ? T + 450 : -380;
      const differs = !r.grp && Math.abs(r[side] - r[OPPOSITE[side]]) >= 1;
      for (const [s0, s1] of r.grp ? pieces.filter(([a, b]) => b - a >= 200) : [[0, length] as Range]) {
        const p0 = P(s0, d);
        const p1 = P(s1, d);
        line('DIM', p0, p1);
        for (const p of [p0, p1]) line('DIM', [p[0] - 55, p[1] + 55], [p[0] + 55, p[1] - 55]);
        if (outside) {
          line('DIM', P(s0, T + 80), P(s0, d + 80));
          line('DIM', P(s1, T + 80), P(s1, d + 80));
        }
        const value = r.grp ? s1 - s0 : r[side];
        text('DIM', P((s0 + s1) / 2, outside ? d + 130 : d - 130), 140, fmt(value) + (differs ? ' (≠)' : ''), horizontal ? 0 : 90);
      }
    }
    for (const wall of r.walls) {
      const a: Point = [r.x + wall.x1, r.y + wall.y1];
      const c: Point = [r.x + wall.x2, r.y + wall.y2];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 1) continue;
      const nx = (-(c[1] - a[1]) / len) * (MEASURE_PARTITION / 2);
      const ny = ((c[0] - a[0]) / len) * (MEASURE_PARTITION / 2);
      line('PARTITION', [a[0] + nx, a[1] + ny], [c[0] + nx, c[1] + ny]);
      line('PARTITION', [a[0] - nx, a[1] - ny], [c[0] - nx, c[1] - ny]);
      line('PARTITION', [a[0] + nx, a[1] + ny], [a[0] - nx, a[1] - ny]);
      line('PARTITION', [c[0] + nx, c[1] + ny], [c[0] - nx, c[1] - ny]);
      const label = fmt(len) + (wall.h ? ` · 높이 ${fmt(wall.h)}` : '');
      text('DIM', [(a[0] + c[0]) / 2 + nx * 5, (a[1] + c[1]) / 2 + ny * 5], 120, label, Math.abs(c[0] - a[0]) < 1 ? 90 : 0);
    }
    if (!isGroupMain(plan, r)) continue;
    const parts = groupOf(plan, r);
    const area = parts.reduce((sum, q) => sum + roomWidth(q) * roomHeight(q), 0);
    const size = r.grp ? parts.map((q) => `${fmt(roomWidth(q))}×${fmt(roomHeight(q))}`).join(' + ') : `${fmtWidth(r)}×${fmtHeight(r)}`;
    text('TEXT', [r.x + w / 2, r.y + h / 2 - 230], 240, r.name || '이름 없음');
    text('TEXT', [r.x + w / 2, r.y + h / 2 + 60], 125, size);
    text('TEXT', [r.x + w / 2, r.y + h / 2 + 250], 125, `${(area / 1e6).toFixed(2)}m² · 천장 ${fmt(r.ceil)}`);
  }
  if (!plan.rooms.length) {
    x0 = 0;
    y0 = 0;
    x1 = 1000;
  }
  text('TEXT', [x0, y0 - 900], 350, `${options.title || '이름 없는 현장'} 실측 평면`, 0, 0);
  text('TEXT', [x0, y0 - 450], 160, `단위 mm · 벽 두께 ${T} · ${options.dateText} · WEVE DESIGN 실측`, 0, 0);
  let sy = y0 + 200;
  text('TEXT', [x1 + 800, sy], 200, '문·창 일람표', 0, 0);
  sy += 400;
  for (const o of plan.ops) {
    const name = plan.rooms.find((room) => room.id === o.room)?.name ?? '';
    const other = partner(plan, o);
    const row = `${numbers.get(o)}  ${OPENING_LABEL[o.t]}  ${fmt(o.w)}×${fmt(o.h)}  바닥 ${fmt(o.sill)}  ${name}${other ? ' ↔ ' + other.name : ' 바깥'}`;
    text('TEXT', [x1 + 800, sy], 150, row, 0, 0);
    sy += 280;
  }

  const group = (...codes: Array<string | number>) => codes.join('\r\n');
  const entity = (e: Entity) => {
    const out: string[] = ['0', String(e[0])];
    for (let i = 1; i < e.length; i += 2) out.push(String(e[i]), String(e[i + 1]));
    return out.join('\r\n');
  };
  const header = group(
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$DWGCODEPAGE', '3', 'ANSI_949',
    '9', '$INSUNITS', '70', '4',
    '9', '$EXTMIN', '10', f(x0 - 1000), '20', f(-(sy + 500)), '30', '0',
    '9', '$EXTMAX', '10', f(x1 + 9000), '20', f(-(y0 - 1500)), '30', '0',
    '0', 'ENDSEC',
  );
  const tables = group(
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LTYPE', '70', '1', '0', 'LTYPE', '2', 'CONTINUOUS', '70', '0', '3', 'Solid line', '72', '65', '73', '0', '40', '0.0', '0', 'ENDTAB',
    '0', 'TABLE', '2', 'LAYER', '70', String(DXF_LAYERS.length),
    ...DXF_LAYERS.flatMap(([name, color]) => ['0', 'LAYER', '2', name, '70', '0', '62', String(color), '6', 'CONTINUOUS']),
    '0', 'ENDTAB',
    '0', 'TABLE', '2', 'STYLE', '70', '1', '0', 'STYLE', '2', 'WEVE', '70', '0', '40', '0', '41', '1', '50', '0', '71', '0', '42', '200', '3', 'malgun.ttf', '4', '', '0', 'ENDTAB',
    '0', 'ENDSEC',
  );
  return [header, tables, group('0', 'SECTION', '2', 'ENTITIES'), ...entities.map(entity), group('0', 'ENDSEC', '0', 'EOF'), ''].join('\r\n');
}

// "현장명 실측 2026-12-14.dxf", with the characters Windows refuses in file names replaced.
export function measureFileName(siteTitle: string, dateIso: string): string {
  const base = (siteTitle.trim() || '현장').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 60);
  return `${base} 실측 ${dateIso.slice(0, 10)}.dxf`;
}
