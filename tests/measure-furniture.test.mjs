import assert from 'node:assert/strict';
import test from 'node:test';

await import('../public/manager-weve-7519/m/measure-furniture.js'); // a plain script for the editor page: it sets globalThis.WEVE_FURNITURE
const F = globalThis.WEVE_FURNITURE;

// A room of 4.2 m x 3.6 m with its top left corner at 1000,2000: a door at the left of the bottom wall, a window in the top wall.
const X0 = 1000, Y0 = 2000, X1 = 5200, Y1 = 5600;
const space = () => ({
  id: 'r', ceil: 2300, rects: [[X0, Y0, X1, Y1]],
  walls: [{ sd: 'top', a0: X0, a1: X1, c: Y0 }, { sd: 'right', a0: Y0, a1: Y1, c: X1 }, { sd: 'bottom', a0: X0, a1: X1, c: Y1 }, { sd: 'left', a0: Y0, a1: Y1, c: X0 }],
  ops: [{ sd: 'bottom', a0: 1200, a1: 2100, c: Y1, t: 'door', sill: 0, h: 2100 }, { sd: 'top', a0: 2000, a1: 4000, c: Y0, t: 'win', sill: 900, h: 1200 }],
});
const put = (t, others = [], room = space()) => { const it = { id: 'i' + others.length, ...F.make(t) }; F.findPlace(it, room, others); others.push(it); return it; };
const inRoom = (it) => { const [a, b, c, d] = F.boxOf(it); return a >= X0 - 1 && b >= Y0 - 1 && c <= X1 + 1 && d <= Y1 + 1; };
const near = (a, b, by = 1) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('a new piece finds a place inside the room, clear of the door', () => {
  for (const t of Object.keys(F.KINDS)) {
    const it = put(t);
    assert.ok(inRoom(it), `${t} stands outside`);
    assert.ok([it.x, it.y, it.rot, it.w, it.d, it.h].every(Number.isInteger), t);
    if (F.infoOf(t).soft) continue;
    const [a, , c, d] = F.boxOf(it);
    assert.ok(c <= 1200 + 5 || a >= 2100 - 5 || d <= Y1 - 600 + 5, `${t} stands in the doorway`);
  }
});

test('a tall piece does not go in front of the window, a low one may', () => {
  const closet = put('closet');
  const [a, b, c] = F.boxOf(closet);
  assert.ok(b > Y0 + 1 || c <= 2000 + 5 || a >= 4000 - 5);
});

// A small room of w x d with its top left corner at 0,0.
const small = (w, d, ops = []) => ({ ceil: 2300, rects: [[0, 0, w, d]], walls: [{ sd: 'top', a0: 0, a1: w, c: 0 }, { sd: 'right', a0: 0, a1: d, c: w }, { sd: 'bottom', a0: 0, a1: w, c: d }, { sd: 'left', a0: 0, a1: d, c: 0 }], ops });

test('a cupboard wider than every wall is made to fit; a bed keeps its size', () => {
  const room = small(1650, 1180), closet = put('closet', [], room), [a, b, c, d] = F.boxOf(closet);
  assert.equal(closet.w, 1650);
  assert.ok(a >= 0 && b >= 0 && c <= 1650 && d <= 1180, 'it stays in its room');
  assert.equal(put('bedking', [], room).w, F.infoOf('bedking').size[0]);
});

test('in a hall with doors on both sides the shoe cupboard still stands at a wall, not before a door', () => {
  const room = small(1550, 2000, [{ sd: 'left', a0: 300, a1: 1700, c: 0, t: 'open', sill: 0, h: 2100 }, { sd: 'right', a0: 500, a1: 1450, c: 1550, t: 'door', sill: 0, h: 2100 }]);
  const it = put('shoes', [], room), [, b, , d] = F.boxOf(it);
  assert.ok(Math.abs(b) <= 1 || Math.abs(d - 2000) <= 1, `at ${F.boxOf(it)}`);
});

test('pieces do not land on top of each other', () => {
  const all = [];
  for (const t of ['sofa3', 'tvstand', 'coffee', 'plant', 'lamp', 'bookshelf']) put(t, all);
  for (const p of all) for (const q of all) if (p !== q) assert.equal(F.clash(p, q), false, `${p.t} and ${q.t}`);
});

test('some pieces know where they belong', () => {
  const living = [];
  const stand = put('tvstand', living), tv = put('tv', living);
  assert.equal(tv.rot, 90, 'on a wall without a window or door'); assert.equal(tv.rot, stand.rot); near(tv.y, stand.y); near(F.boxOf(tv)[2], X1); near(F.boxOf(stand)[2], X1);
  const kitchen = [];
  const plain = { ...space(), ops: [] };
  const sink = put('sink', kitchen, plain), cook = put('cooktop', kitchen, plain), upper = put('upper', kitchen, plain);
  assert.equal(cook.rot, sink.rot);
  const [s, c] = [F.boxOf(sink), F.boxOf(cook)];
  assert.ok([s[0] - c[2], c[0] - s[2], s[1] - c[3], c[1] - s[3]].some((gap) => Math.abs(gap) <= 1), 'the cooktop stands right next to the sink');
  assert.ok([sink, cook].some((q) => upper.x === q.x && upper.rot === q.rot));
  assert.equal(F.clash(put('upper', [sink]), sink), false);
  const [ux, , uX] = F.boxOf(put('upper', [sink]));
  assert.ok(uX <= 2000 + 5 || ux >= 4000 - 5, 'a wall cabinet does not cover the window');
  const bed = [];
  const queen = put('bedqueen', bed), side = put('nightstand', bed);
  assert.equal(side.rot, queen.rot);
  const curtain = put('curtain');
  assert.equal(curtain.rot, 0); near(curtain.x, 3000); assert.equal(curtain.w, 2400);
});

test('chairs are set around the table, facing it', () => {
  const all = [], table = put('dining4', all);
  const chairs = [1, 2, 3, 4].map(() => put('chair', all));
  assert.deepEqual(chairs.map((c) => c.rot).sort((a, b) => a - b), [0, 0, 180, 180]);
  for (const c of chairs) {
    assert.equal(c.rot === 0 ? c.y < table.y : c.y > table.y, true);
    for (const o of chairs) if (o !== c) assert.equal(F.clash(c, o), false);
  }
});

test('dragged to a wall, a sofa turns its back to it; a table only comes to rest against it', () => {
  const sofa = { id: 'a', ...F.make('sofa3') };
  F.moveTo(sofa, X1 - 500, 4000, space(), [], 100);
  assert.equal(sofa.rot, 90); near(F.boxOf(sofa)[2], X1); assert.equal(sofa.y, 4000);
  F.moveTo(sofa, 3000, 3800, space(), [], 100);
  assert.deepEqual([sofa.x, sofa.y, sofa.rot], [3000, 3800, 90], 'left alone in the middle of the room');
  const table = { id: 'b', ...F.make('dining4') };
  F.moveTo(table, X1 - 760, 4000, space(), [], 100);
  assert.equal(table.rot, 0); near(F.boxOf(table)[2], X1);
  F.moveTo(table, X1 + 100, Y1 + 60, space(), [], 100);
  assert.ok(inRoom(table), 'never through a wall');
});

test('a piece turned by hand keeps its angle at a wall and stays inside', () => {
  const sofa = { id: 'a', ...F.make('sofa3'), rot: 30 };
  F.moveTo(sofa, X1 - 300, 4000, space(), [], 100);
  assert.equal(sofa.rot, 30); assert.ok(inRoom(sofa));
});

test('dragged close to another piece, it lines up with it', () => {
  const sink = { id: 'a', ...F.make('sink') }, counter = { id: 'b', ...F.make('counter') };
  F.moveTo(sink, 2000, Y0 + 300, space(), [], 100);
  F.moveTo(counter, 3240, Y0 + 330, space(), [sink], 100);
  near(F.boxOf(counter)[0], F.boxOf(sink)[2]); near(F.boxOf(counter)[1], Y0);
});

test('furniture goes along when its room is moved or measured again', () => {
  const sofa = { id: 'a', ...F.make('sofa3'), x: X1 - 460, y: 4000, rot: 90 }, plant = { id: 'b', ...F.make('plant'), x: X0 + 400, y: Y0 + 400 }, away = { id: 'c', ...F.make('plant'), x: 90000, y: 90000 };
  const before = [{ id: 'r', x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0 }], items = [sofa, plant, away];
  assert.equal(F.follow(items, before, structuredClone(before)), items, 'nothing moved: the same list');
  const moved = F.follow(items, before, [{ ...before[0], x: X0 + 700, y: Y0 - 300 }]);
  assert.deepEqual(moved.map((i) => [i.x, i.y]), [[sofa.x + 700, sofa.y - 300], [plant.x + 700, plant.y - 300], [away.x, away.y]]);
  const wider = F.follow(items, before, [{ ...before[0], w: before[0].w + 250 }]);
  assert.deepEqual(wider.map((i) => i.x), [sofa.x + 250, plant.x, away.x], 'the sofa stays at its wall');
  const smaller = F.follow([plant], before, [{ ...before[0], w: 500 }]);
  near(F.boxOf(smaller[0])[2], X0 + 500);
  assert.deepEqual(F.follow(items, before, []).map((i) => i.id), ['c'], 'a deleted room takes its furniture with it');
});

test('walking stops at furniture but not at a rug, a chair or a wall cabinet', () => {
  const closet = { id: 'a', ...F.make('closet'), x: 3000, y: 3000, rot: 90 };
  assert.equal(F.stops(closet, 3000, 4100, 180), true);
  assert.equal(F.stops(closet, 3000, 4400, 180), false);
  assert.equal(F.stops(closet, 3600, 3000, 180), false);
  for (const t of ['rug', 'curtain', 'chair', 'stool', 'upper', 'tv']) assert.equal(F.stops({ id: 'b', ...F.make(t), x: 0, y: 0 }, 0, 0, 180), false, t);
});
