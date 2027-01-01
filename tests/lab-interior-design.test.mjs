import assert from 'node:assert/strict';
import test from 'node:test';

// The 실험실 mock-up of the interior design screen: its example home, models, materials and placing rules.
await import('../public/manager-weve-7519/m/measure-furniture.js');
await import('../public/manager-weve-7519/lab/interior-design-data.js');
const F = globalThis.WEVE_FURNITURE;
const D = globalThis.WEVE_DESIGN;

const room = (id) => D.HOME.rooms.find((r) => r.id === id);
const inRoom = (it, r) => { const [a, b, c, d] = F.boxOf(it); return a >= r.x - 1 && b >= r.y - 1 && c <= r.x + r.w + 1 && d <= r.y + r.h + 1; };
const anyRoom = (it) => D.HOME.rooms.some((r) => inRoom(it, r));
// A chair pushed in under its table is where it belongs.
const tucked = (a, b) => [[a, b], [b, a]].some(([p, q]) => (F.infoOf(p.t).seat || []).includes(D.baseOf(q.t)));
const clashes = (items) => items.flatMap((a, i) => items.slice(i + 1).filter((b) => F.clash(a, b) && !tucked(a, b)).map((b) => `${a.id}:${a.t} / ${b.id}:${b.t}`));

test('every opening lies on a wall of one or two rooms', () => {
  for (const o of D.HOME.ops) {
    const on = D.HOME.rooms.filter((r) => D.spaceOf(r.id).ops.some((p) => p.src === o));
    assert.ok(on.length === 1 || on.length === 2, `${o.t} at ${o.c}: ${on.length} rooms`);
  }
});

test('the catalogue, the model families and the sample use pieces that exist', () => {
  for (const c of D.CATALOG) assert.ok(F.infoOf(c.t), c.t);
  for (const f of D.FAMILIES) {
    assert.ok(f.kinds.length > 1, f.id);
    for (const t of f.kinds) { assert.ok(F.infoOf(t), t); assert.equal(D.familyOf(t), f); }
  }
  for (const v of D.sample().vars) for (const it of v.items) assert.ok(F.infoOf(it.t), it.t);
});

test('a model of its own makes parts of its own and keeps the manners of its kind', () => {
  const own = Object.keys(F.KINDS).filter((t) => t.includes('~'));
  assert.ok(own.length >= 8);
  for (const t of own) {
    assert.ok(F.partsOf(F.make(t)).length > 1, t);
    assert.equal(F.infoOf(t).free, F.infoOf(D.baseOf(t)).free, t);
  }
});

test('every material slot has materials to choose from', () => {
  for (const cat of ['door', 'top', 'wall', 'floor', 'fabric', 'wood']) assert.ok(D.MATS.filter((m) => m.cat === cat).length >= 5, cat);
  assert.equal(new Set(D.MATS.map((m) => m.id)).size, D.MATS.length);
  const ids = (t) => D.slotsOf(t).map((s) => `${s.id}:${s.cat}`);
  assert.deepEqual(ids('sofa3'), ['main:fabric']);
  assert.deepEqual(ids('sink'), ['main:door', 'top:top']);
  assert.deepEqual(ids('toilet'), []);
  for (const s of D.STYLES) for (const cat of ['door', 'top', 'wall', 'floor']) assert.equal(D.MATS.find((m) => m.id === s[cat])?.cat, cat, `${s.id} ${cat}`);
});

test('each piece of the sample stands in a room and in nobody else’s way', () => {
  for (const v of D.sample().vars) {
    for (const it of v.items) assert.ok(anyRoom(it), `${v.id} ${it.id} ${it.t} at ${it.x},${it.y}`);
    assert.deepEqual(clashes(v.items), []);
    for (const it of v.items.filter((i) => F.infoOf(i.t).seat)) assert.ok(v.items.some((o) => tucked(it, o) && F.clash(it, o)), `${v.id} ${it.t} at ${it.x},${it.y} is at no table`);
  }
});

test('a swap to a bigger model keeps the back to the wall and the piece in the room', () => {
  const r = room('liv'), it = { id: 'a', ...F.make('sofa2') };
  F.moveTo(it, r.x + 400, r.y + 2600, D.spaceOf('liv'), [], 60);
  assert.equal(it.rot, 270);
  const next = D.swap(it, 'couch', []);
  assert.equal(next.t, 'couch');
  assert.equal(next.rot, 270);
  assert.ok(inRoom(next, r), String(F.boxOf(next)));
  assert.ok(Math.abs(F.boxOf(next)[0] - r.x) < 2);
});

test('a piece dragged out of the house stays in a room', () => {
  for (const [x, y] of [[-9000, -9000], [99000, 3000], [4260, 1000]]) {
    const r = D.roomAt(x, y), it = { id: 'a', ...F.make('dining4') };
    F.moveTo(it, x, y, D.spaceOf(r.id), [], 60);
    assert.ok(anyRoom(it), `${x},${y} -> ${F.boxOf(it)}`);
  }
});

test('a cabinet run has one sink and one cooktop and leaves doors and windows free', () => {
  for (const sides of [['top'], ['top', 'left'], ['left'], ['right', 'top', 'left']]) {
    const items = D.cabinetRun('kit', sides), of = (t) => items.filter((it) => it.t === t), name = sides.join('+');
    assert.equal(of('sink').length, 1, name);
    assert.equal(of('cooktop').length, 1, name);
    assert.ok(of('upper').length >= 1, name);
    assert.deepEqual(clashes(items), [], name);
    for (const u of of('upper')) assert.ok(items.some((it) => it.t !== 'upper' && it.rot === u.rot && Math.abs(it.x - u.x) < (it.w + u.w) / 2 + 340 && Math.abs(it.y - u.y) < (it.w + u.w) / 2 + 340), `${name} upper at ${u.x},${u.y} over nothing`);
    for (const it of items) {
      assert.ok(inRoom(it, room('kit')), `${name} ${it.t}`);
      const b = F.boxOf(it);
      for (const o of D.spaceOf('kit').ops) {
        const flat = o.sd === 'top' || o.sd === 'bottom', back = { top: b[1], bottom: b[3], left: b[0], right: b[2] }[o.sd];
        const across = Math.abs(back - o.c) < 2 && (flat ? b[0] : b[1]) < o.a1 - 1 && (flat ? b[2] : b[3]) > o.a0 + 1;
        if (o.t !== 'win') assert.ok(!across, `${name} ${it.t} in the doorway`);
        else if (it.t === 'upper' || it.t === 'tall' || it.t === 'fridge') assert.ok(!across, `${name} ${it.t} over the window`);
      }
    }
  }
});

test('a broken or old stored design gives one that can be shown', () => {
  const ok = (s) => s.v === 1 && s.vars.length > 0 && s.vars.some((v) => v.id === s.cur) && s.vars.every((v) => D.HOME.rooms.every((r) => v.rooms[r.id]));
  for (const text of ['{', 'null', '[]', '{"v":0}', '{"v":1,"vars":[]}', null, undefined]) assert.ok(ok(D.readState(text)), String(text));
  const mine = D.sample();
  mine.cur = 'nope';
  mine.vars[0].items.push({ id: 'x', t: 'spaceship', x: 0, y: 0, rot: 0, w: 1, d: 1, h: 1 }, { id: 'y', t: 'chair', x: 'left', y: 0, rot: 0, w: 1, d: 1, h: 1 });
  delete mine.vars[0].rooms.bed;
  const read = D.readState(JSON.stringify(mine));
  assert.ok(ok(read));
  assert.ok(read.vars[0].items.length > 3);
  assert.ok(read.vars[0].items.every((it) => it.id !== 'x' && it.id !== 'y'));
});

test('materials added from a photo are still on their pieces and walls after a reload', () => {
  const mine = D.sample(), v = mine.vars[0], sofa = v.items.find((it) => it.t === 'sofa3');
  sofa.mats.main = 'u-photo';
  v.rooms.liv.floor = 'u-tile';
  v.rooms.liv.walls.left = 'u-photo';
  const read = D.readState(JSON.stringify(mine)).vars[0];
  assert.equal(read.items.find((it) => it.id === sofa.id).mats.main, 'u-photo');
  assert.equal(read.rooms.liv.floor, 'u-tile');
  assert.equal(read.rooms.liv.walls.left, 'u-photo');
});
