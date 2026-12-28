import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MEASURE_FLOORS,
  buildMeasureDxf,
  emptyMeasurePlan,
  isMeasureSiteId,
  measureFileName,
  measureRecord,
  parseMeasurePlan,
  parseMeasureSave,
  summarizeMeasure,
  toSiteMeasureView,
} from '../app/lib/site-measure.ts';

const room = (id, name, x, y, top, right, bottom = top, left = right, extra = {}) => ({
  id, name, x, y, top, right, bottom, left, ceil: 2300, sep: false, walls: [], ...extra,
});
const op = (id, roomId, side, t, off, w, h, sill = 0, extra = {}) => ({ id, room: roomId, side, t, off, w, h, sill, ...extra });

// 거실 with 안방 to its right (one 120 wall between them) and 주방 below.
const house = () => ({
  rooms: [
    room('lv', '거실', 0, 0, 4200, 3600),
    room('bd', '안방', 4320, 0, 3300, 3000, 3285, 3000, { walls: [{ x1: 2400, y1: 0, x2: 2400, y2: 1100, h: 1200 }] }),
    room('kt', '주방', 0, 3720, 2700, 2400),
  ],
  ops: [
    op('o1', 'lv', 'top', 'win', 900, 2400, 1200, 900),
    op('o2', 'lv', 'right', 'door', 1900, 900, 2100, 0, { out: true, hinge: 'b' }),
    op('o3', 'lv', 'bottom', 'pass', 750, 1200, 2100),
  ],
  lock: false,
});
const author = { loginId: 'staff1', name: '김직원' };
const now = '2026-12-14T01:00:00.000Z';

test('a real plan is accepted as a clean copy', () => {
  const input = { ...house(), extra: 'dropped' };
  input.rooms[0].junk = 1;
  const parsed = parseMeasurePlan(input);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.plan.rooms.length, 3);
  assert.equal('extra' in parsed.plan, false);
  assert.equal('junk' in parsed.plan.rooms[0], false);
  assert.equal(parsed.plan.rooms[1].sep, true, 'sides measured differently are marked as separate');
  assert.deepEqual(parsed.plan.rooms[1].walls, [{ x1: 2400, y1: 0, x2: 2400, y2: 1100, h: 1200 }]);
  assert.equal(parsed.plan.ops[1].out, true);
  assert.equal(parsed.plan.ops[1].hinge, 'b');
});

test('sizes no site can have are refused, not corrected', () => {
  const bad = (change) => {
    const plan = house();
    change(plan);
    return parseMeasurePlan(plan);
  };
  assert.equal(bad((p) => { p.rooms[0].top = 0; }).ok, false);
  assert.equal(bad((p) => { p.rooms[0].top = '4200'; }).ok, false);
  assert.equal(bad((p) => { p.rooms[0].ceil = 100; }).ok, false);
  assert.equal(bad((p) => { p.rooms[0].x = Number.NaN; }).ok, false);
  assert.equal(bad((p) => { p.rooms[1].id = p.rooms[0].id; }).ok, false, 'two spaces with one id');
  assert.equal(bad((p) => { p.ops[0].room = 'gone'; }).ok, false, 'an opening of a missing space');
  assert.equal(bad((p) => { p.ops[0].t = 'hole'; }).ok, false);
  assert.equal(bad((p) => { p.ops[0].w = -5; }).ok, false);
  assert.equal(bad((p) => { p.rooms[0].walls = [{ x1: 0, y1: 0, x2: 'a', y2: 0 }]; }).ok, false);
  assert.equal(bad((p) => { p.rooms = Array.from({ length: 81 }, (_, i) => room(`r${i}`, '', i * 5000, 0, 3000, 3000)); p.ops = []; }).ok, false);
  assert.equal(parseMeasurePlan(null).ok, false);
  assert.equal(parseMeasurePlan({ rooms: [] }).ok, false);
});

test('an empty plan is a valid plan', () => {
  assert.deepEqual(parseMeasurePlan(emptyMeasurePlan()), { ok: true, plan: { rooms: [], ops: [], lock: false } });
});

test('the summary counts spaces, openings and floor area', () => {
  const summary = summarizeMeasure(parseMeasurePlan(house()).plan);
  // 15.12 + 3.2925×3.0 + 6.48 = 31.4775
  assert.deepEqual(summary, { rooms: 3, openings: 3, areaM2: 31.48 });
});

test('a saved record reads back as the same plan, with its version', () => {
  const plan = parseMeasurePlan(house()).plan;
  const record = measureRecord('site-1', plan, author, now);
  assert.equal(record.updatedByName, '김직원');
  assert.equal(record.rooms, 3);
  const view = toSiteMeasureView(record, '2026-12-14T01:00:00.123456Z');
  assert.deepEqual(view.plan, plan);
  assert.equal(view.version, '2026-12-14T01:00:00.123456Z');
  assert.equal(view.updatedAt, now);
  assert.equal(toSiteMeasureView({ ...record, planJson: '{broken' }, 'v'), null);
  assert.equal(toSiteMeasureView(null, 'v'), null);
});

test('a save names its site and the version it was opened at', () => {
  const plan = house();
  assert.equal(parseMeasureSave({ siteId: 'site-1', version: '', plan }).ok, true);
  assert.equal(parseMeasureSave({ siteId: 'site-1', plan }).ok, false, 'version is required, even when empty');
  assert.equal(parseMeasureSave({ siteId: '../x', version: '', plan }).ok, false);
  assert.equal(parseMeasureSave({ siteId: 'site-1', version: '', plan: { rooms: 1 } }).ok, false);
  assert.equal(isMeasureSiteId('a.b_c-1'), true);
  assert.equal(isMeasureSiteId(''), false);
});

test('the DXF is an R12 drawing with the layers, walls, doors and text CAD needs', () => {
  const dxf = buildMeasureDxf(parseMeasurePlan(house()).plan, { title: '101동 1203호', dateText: '2026. 12. 14.' });
  const lines = dxf.split('\r\n');
  assert.equal(lines[0], '0');
  assert.equal(lines[1], 'SECTION');
  assert.ok(dxf.includes('$ACADVER\r\n1\r\nAC1009'));
  assert.ok(dxf.includes('$INSUNITS\r\n70\r\n4'), 'millimetres');
  for (const layer of ['WALL', 'PARTITION', 'DOOR', 'WINDOW', 'DIM', 'TEXT']) assert.ok(dxf.includes(`LAYER\r\n2\r\n${layer}\r\n`), layer);
  assert.ok(dxf.endsWith('0\r\nEOF\r\n'));
  assert.match(dxf, /\r\n0\r\nARC\r\n8\r\nDOOR\r\n/, 'a door has its swing arc');
  assert.equal(/[^\x00-\x7f]/.test(dxf), false, 'R12 text stays ASCII');
  // 거실 as \U+ escapes, the title, and the schedule row of the shared door.
  assert.ok(dxf.includes('\\U+AC70\\U+C2E4'));
  assert.ok(dxf.includes('101\\U+B3D9 1203\\U+D638'));
  assert.ok(dxf.includes('D1  \\U+BB38  900\\U+00D72,100'));
  // Group codes and values come in pairs.
  const entities = lines.slice(lines.indexOf('ENTITIES') + 1, lines.lastIndexOf('ENDSEC') + 1);
  assert.equal(entities.length % 2, 0);
});

test('an empty plan still makes a drawing with its title', () => {
  const dxf = buildMeasureDxf(emptyMeasurePlan(), { title: '', dateText: '2026. 12. 14.' });
  assert.ok(dxf.includes('EOF'));
  assert.ok(dxf.includes('\\U+C2E4\\U+CE21 \\U+D3C9\\U+BA74'), '실측 평면');
});

test('the file name is safe for Windows', () => {
  assert.equal(measureFileName('101동 1203호', '2026-12-14T03:00:00Z'), '101동 1203호 실측 2026-12-14.dxf');
  assert.equal(measureFileName('a/b:c*?', '2026-12-14'), 'a_b_c__ 실측 2026-12-14.dxf');
  assert.equal(measureFileName('  ', '2026-12-14'), '현장 실측 2026-12-14.dxf');
});

// A filled area: 복도 is two rectangles that touch with no wall between, an L of 3000×2000 over 1000×1500.
const lHall = () => ({
  rooms: [
    room('a', '복도', 0, 0, 3000, 2000, 3000, 2000, { grp: 'g1' }),
    room('b', '복도', 0, 2000, 1000, 1500, 1000, 1500, { grp: 'g1' }),
  ],
  ops: [],
  lock: false,
  lines: [{ x1: 5000, y1: 0, x2: 5000, y2: 900 }],
});
const wallLines = (dxf) => {
  const v = dxf.split('\r\n');
  const out = [];
  for (let i = 0; i < v.length - 1; i += 1) {
    if (v[i] !== '0' || v[i + 1] !== 'LINE') continue;
    const at = (code) => Number(v[v.indexOf(String(code), i + 2) + 1]);
    if (v[i + 3] === 'WALL') out.push({ x1: at(10), y1: -at(20), x2: at(11), y2: -at(21) });
  }
  return out;
};

test('a filled area keeps its parts together and draws no wall between them', () => {
  const parsed = parseMeasurePlan(lHall());
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.plan.rooms.map((r) => r.grp), ['g1', 'g1']);
  assert.deepEqual(parsed.plan.lines, [{ x1: 5000, y1: 0, x2: 5000, y2: 900 }]);
  assert.equal('lines' in parseMeasurePlan(house()).plan, false, 'a plan without guide lines stays as it was');
  assert.equal(parseMeasurePlan({ ...lHall(), lines: [{ x1: 0, y1: 0, x2: 'a', y2: 0 }] }).ok, false);
  assert.deepEqual(summarizeMeasure(parsed.plan), { rooms: 1, openings: 0, areaM2: 7.5 });

  const dxf = buildMeasureDxf(parsed.plan, { title: '', dateText: '2026. 12. 17.' });
  const walls = wallLines(dxf);
  const horizontal = (y, x0, x1) => walls.some((l) => Math.abs(l.y1 - y) < 0.5 && Math.abs(l.y2 - y) < 0.5 && Math.min(l.x1, l.x2) <= x0 + 0.5 && Math.max(l.x1, l.x2) >= x1 - 0.5);
  assert.equal(walls.some((l) => Math.abs(l.y1 - 2000) < 0.5 && Math.abs(l.y2 - 2000) < 0.5 && Math.max(l.x1, l.x2) <= 1000.5), false, 'no wall where the two parts meet');
  assert.ok(horizontal(2000, 1000, 3000), 'the inner face of the wall under the wide part');
  assert.ok(horizontal(2120, 1120, 3120), 'its outer face turns in at the inside corner and out at the outside corner');
  assert.equal(dxf.split('\\U+BCF5\\U+B3C4').length - 1, 1, '복도 is written once');
  assert.ok(dxf.includes('3,000\\U+00D72,000 + 1,000\\U+00D71,500'));
});

test('sides still to be measured are kept, unknown ones dropped', () => {
  const plan = house();
  plan.rooms[2].todo = ['left', 'top', 'nope', 'top'];
  plan.rooms[0].todo = [];
  const parsed = parseMeasurePlan(plan);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.plan.rooms[2].todo, ['top', 'left']);
  assert.equal('todo' in parsed.plan.rooms[0], false, 'nothing left to measure leaves no list');
  assert.equal('todo' in parsed.plan.rooms[1], false);
});

test('a ceiling and opening numbers still to be measured are kept', () => {
  const plan = house();
  plan.rooms[2].todo = ['ceil', 'top', 'x'];
  plan.ops[0].todo = ['w', 'sill', 'bogus'];
  const parsed = parseMeasurePlan(plan);
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.plan.rooms[2].todo, ['top', 'ceil']);
  assert.deepEqual(parsed.plan.ops[0].todo, ['w', 'sill']);
  assert.equal('todo' in parsed.plan.ops[1], false);
});

test('floor finishes and wall colours are kept, and anything else is dropped without refusing the plan', () => {
  const plan = house();
  Object.assign(plan.rooms[0], { floor: 'oak', paint: '#A9BDAE', accent: { right: '#3D4C63', top: 'red', middle: '#ffffff' } });
  Object.assign(plan.rooms[1], { floor: 'marble', paint: 'url(#x)', accent: { left: '' } });
  Object.assign(plan.rooms[2], { floor: 'none', accent: ['#ffffff'] });
  const parsed = parseMeasurePlan(plan);
  assert.equal(parsed.ok, true);
  const [living, bed, kitchen] = parsed.plan.rooms;
  assert.equal(living.floor, 'oak');
  assert.equal(living.paint, '#a9bdae', 'stored in one form');
  assert.deepEqual(living.accent, { right: '#3d4c63' });
  for (const key of ['floor', 'paint', 'accent']) assert.equal(key in bed, false, `${key} that is not one of ours is dropped`);
  assert.equal(kitchen.floor, 'none', 'no pattern is a choice of its own: the name no longer decides');
  assert.equal('accent' in kitchen, false);
});

test('finishes change neither the summary nor the CAD file', () => {
  const plain = parseMeasurePlan(house()).plan;
  const dressed = house();
  for (const r of dressed.rooms) Object.assign(r, { floor: 'wood', paint: '#efe4cd', accent: { top: '#3d4c63' } });
  const plan = parseMeasurePlan(dressed).plan;
  const meta = { title: '집', dateText: '2026. 12. 28.' };
  assert.equal(plan.rooms[0].floor, 'wood');
  assert.deepEqual(summarizeMeasure(plan), summarizeMeasure(plain));
  assert.equal(buildMeasureDxf(plan, meta), buildMeasureDxf(plain, meta));
});

test('the editor page offers exactly the floor finishes a save accepts', () => {
  const page = readFileSync(new URL('../public/manager-weve-7519/m/measure-editor.html', import.meta.url), 'utf8');
  const block = page.slice(page.indexOf('const FLOORS={'), page.indexOf('// end of FLOORS'));
  const keys = [...block.matchAll(/^\s*([a-z]+):\['/gm)].map((m) => m[1]);
  assert.deepEqual([...keys, 'none'].sort(), [...MEASURE_FLOORS].sort());
});
