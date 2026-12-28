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

// ---- each rule where nothing else would give the same answer ----
const overlap = (it, [a, b, c, d]) => { const p = F.boxOf(it); return p[0] < c - 5 && p[2] > a + 5 && p[1] < d - 5 && p[3] > b + 5; };

test('the space in front of a door stays free even when it is the only free wall', () => {
  // three walls are window from end to end, the fourth has a door in its middle: only its two ends are left
  const w = 4200, d = 3000, wide = (sd, len, c) => ({ sd, a0: 0, a1: len, c, t: 'win', sill: 300, h: 1900 });
  const room = small(w, d, [wide('top', w, 0), wide('left', d, 0), wide('right', d, w), { sd: 'bottom', a0: 1700, a1: 2600, c: d, t: 'door', sill: 0, h: 2100 }]);
  for (const t of ['sofa3', 'closet', 'bookshelf', 'dresser', 'desk', 'dining4', 'plant', 'armchair']) assert.equal(overlap(put(t, [], room), [1700, d - 600, 2600, d]), false, t);
});

test('hung over, in front of and beside: at the piece it belongs to, wherever that stands', () => {
  const room = small(6000, 6000), at = (t, x, y, rot) => ({ id: t, ...F.make(t), x, y, rot });
  const stand = at('tvstand', 1300, 200, 0), tv = put('tv', [stand], room);
  assert.deepEqual([tv.x, tv.y, tv.rot], [1300, tv.d / 2, 0]);
  const basin = at('basin', 5700, 4100, 90); basin.x = Math.round(6000 - basin.d / 2);
  const mirror = put('bathcab', [basin], room);
  assert.deepEqual([mirror.y, mirror.rot], [4100, 90]); near(F.boxOf(mirror)[2], 6000);
  const sink = at('sink', 4000, 6000 - F.infoOf('sink').size[1] / 2, 180), upper = put('upper', [sink], room);
  assert.deepEqual([upper.x, upper.rot], [4000, 180]);
  const sofa = at('sofa3', 460, 1500, 270);
  for (const t of ['coffee', 'rug']) { const it = put(t, [sofa], room); assert.equal(it.y, 1500, t); assert.ok(it.x > 460 && it.x < 460 + 460 + 350 + 1500, t); }
  const bed = at('bedqueen', 2500, F.infoOf('bedqueen').size[1] / 2, 0), side = put('nightstand', [bed], room);
  near(Math.abs(side.x - 2500), (bed.w + side.w) / 2); near(F.boxOf(side)[1], 0);
});

test('a mirror cabinet wider than the basin in the corner still hangs over it, up to the corner', () => {
  const room = small(1600, 2100), basin = { id: 'b', ...F.make('basin') };
  basin.x = basin.w / 2; basin.y = basin.d / 2;
  const it = put('bathcab', [basin], room);
  assert.ok(it.w > basin.w);
  assert.deepEqual([F.boxOf(it)[0], F.boxOf(it)[1], it.rot], [0, 0, 0]);
});

test('a sofa and a bed stand in the middle of the longest wall, a cupboard starts in its corner', () => {
  const room = small(5000, 3000);
  for (const t of ['sofa3', 'bedqueen']) { const it = put(t, [], room); near(it.x, 2500); near(it.rot % 180, 0); }
  const it = put('bookshelf', [], room); assert.ok(F.boxOf(it)[0] <= 1 || F.boxOf(it)[2] >= 4999);
});

test('a tall piece is made to fit under a low ceiling', () => {
  const room = { ...small(4000, 4000), ceil: 1900 };
  for (const t of ['closet', 'fridge', 'tall', 'upper', 'curtain']) { const it = put(t, [], room); assert.ok(F.infoOf(t).y + it.h <= 1900, t); }
});

test('a full room says so, and the piece still belongs to it', () => {
  const room = small(1200, 1000), box = { id: 'b', ...F.make('block'), x: 600, y: 500, w: 1190, d: 990, h: 2200 };
  const it = { id: 'a', ...F.make('armchair') };
  assert.equal(F.findPlace(it, room, [box]), false);
  assert.equal(F.findPlace({ id: 'a', ...F.make('plant') }, small(3000, 3000), []), true);
  for (const t of ['couch', 'bedking', 'dining6']) {
    const big = { id: 'a', ...F.make(t) };
    assert.equal(F.findPlace(big, room, []), false, t);
    assert.ok(big.x > 0 && big.x < 1200 && big.y > 0 && big.y < 1000, `${t} is in another room`);
  }
});

test('turned or made too big for its room, a piece stays in it', () => {
  const it = { id: 'a', ...F.make('couch'), x: 600, y: 500, rot: 90 };
  F.settle(it, small(1200, 1000));
  assert.ok(it.x > 0 && it.x < 1200 && it.y > 0 && it.y < 1000);
});

test('following: only what stands at the wall that moved goes with it, on every side', () => {
  const home = { id: 'r', x: 0, y: 0, w: 4000, h: 4000 }, at = (id, x, y) => ({ id, ...F.make('block'), w: 400, d: 400, x, y });
  const items = [at('left', 200, 2000), at('right', 3800, 2000), at('top', 2000, 200), at('bottom', 2000, 3800), at('mid', 2000, 2000)];
  const go = (to) => Object.fromEntries(F.follow(items, [home], [{ ...home, ...to }]).map((i, k) => [i.id, [i.x - items[k].x, i.y - items[k].y]]));
  assert.deepEqual(go({ x: -1000, w: 5000 }), { left: [-1000, 0], right: [0, 0], top: [0, 0], bottom: [0, 0], mid: [0, 0] });
  assert.deepEqual(go({ w: 5000 }), { left: [0, 0], right: [1000, 0], top: [0, 0], bottom: [0, 0], mid: [0, 0] });
  assert.deepEqual(go({ y: -1000, h: 5000 }), { left: [0, 0], right: [0, 0], top: [0, -1000], bottom: [0, 0], mid: [0, 0] });
  assert.deepEqual(go({ h: 5000 }), { left: [0, 0], right: [0, 0], top: [0, 0], bottom: [0, 1000], mid: [0, 0] });
  // a size typed in for a space that grows to the left: its doors and windows go along, so everything does but what stands at the other wall
  assert.deepEqual(go({ x: -1000, w: 5000, growL: true }), { left: [-1000, 0], right: [0, 0], top: [-1000, 0], bottom: [-1000, 0], mid: [-1000, 0] });
  // a wall pushed past a piece takes it along
  assert.deepEqual(go({ x: 2300, w: 1700 }).mid, [500, 0]);
  assert.deepEqual(go({ h: 1700 }).mid, [0, -500]);
});

test('following: a curtain stays at its window when the side wall moves', () => {
  const home = { id: 'r', x: 0, y: 0, w: 4000, h: 4000 }, it = { id: 'c', ...F.make('curtain'), w: 1900, x: 3000, y: 60, rot: 0 };
  assert.equal(F.follow([it], [home], [{ ...home, w: 5000 }])[0].x, 3000);
  assert.equal(F.follow([it], [home], [{ ...home, y: -500, h: 4500 }])[0].y, -440);
});

test('following: furniture belongs to its own room, also where another room lies over it', () => {
  const a = { id: 'a', x: 0, y: 0, w: 3000, h: 3000 }, b = { id: 'b', x: 1000, y: 1000, w: 3000, h: 3000 };
  const it = { id: 'i', ...F.make('desk'), x: 2000, y: 2000 }, of = () => 'b';
  assert.equal(F.follow([it], [a, b], [{ ...a, x: -500 }, b], of)[0].x, 2000);
  assert.equal(F.follow([it], [a, b], [a, { ...b, x: 1500 }], of)[0].x, 2500);
  assert.equal(F.follow([it], [a, b], [b], of).length, 1);
});

test('glass is see-through in 3D, and a mirrored piece is mirrored on the plan', () => {
  const list = () => ({ p: [], n: [], c: [] }), colour = () => ({ r: 1, g: 1, b: 1 });
  const solid = list(), glass = list();
  F.mesh({ id: 'a', ...F.make('shower') }, solid, glass, colour);
  assert.ok(glass.p.length > 0 && solid.p.length > 0);
  const couch = { id: 'a', ...F.make('couch') };
  const seen = (it) => F.place(it) + F.symbol(it, 10);
  assert.notEqual(seen({ ...couch, flip: true }), seen(couch));
});
