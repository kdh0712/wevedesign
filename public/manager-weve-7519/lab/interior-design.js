// The interface of the interior design mock-up: drawer, '고른 것' panel, dragging, shortcuts, 안 and personal screen settings.
// The 3D side is interior-design-scene.js, the home and its rules interior-design-data.js. Nothing leaves this browser.
import { createScene, swatchOf } from './interior-design-scene.js';

const F = window.WEVE_FURNITURE, D = window.WEVE_DESIGN;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// '오크' + 을/를 by its last letter
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return `'${w}'${c >= 0 && c < 11172 && c % 28 === 0 ? b : a}`; };
const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const KEY = 'weve-lab-design-v1', UKEY = 'weve-lab-design-ui', MKEY = 'weve-lab-design-mats', SKEY = 'weve-lab-design-styles';
const read = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const readJson = (k, d) => { try { return JSON.parse(read(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };

const PATHS = {
  cab: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M12 4v16M9 11v2M15 11v2"/>', furn: '<path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 18v2M18 18v2"/>',
  fix: '<rect x="6" y="3" width="12" height="18" rx="1.5"/><path d="M6 10h12M9 6v2M9 13v3"/>', mat: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>', space: '<path d="M4 4h16v16H4zM4 12h7M11 4v5M11 15v5M15 12h5"/>',
  left: '<path d="m15 6-6 6 6 6"/>', right: '<path d="m9 6 6 6-6 6"/>', undo: '<path d="M9 7 4 12l5 5M4 12h11a5 5 0 0 1 0 10h-2"/>', redo: '<path d="m15 7 5 5-5 5M20 12H9a5 5 0 0 0 0 10h2"/>',
  star: '<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>', pin: '<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7"/>', more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', dims: '<path d="M3 7v10M21 7v10M3 12h18M6.5 9 3 12l3.5 3M17.5 9l3.5 3-3.5 3"/>', night: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
  turn: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3L20 9.4M20 4v5.4h-5.4"/>', flip: '<path d="M12 3v18M8 7 3 17h5zM16 7l5 10h-5z"/>', dup: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>', cmp: '<rect x="3" y="5" width="8" height="14" rx="1.5"/><rect x="13" y="5" width="8" height="14" rx="1.5"/>', keys: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', close: '<path d="M6 6l12 12M18 6 6 18"/>', reset: '<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5"/>',
};
const I = (k) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[k]}</svg>`;

// ---------- state ----------
let S = D.readState(read(KEY)), past = [], future = [];
let mine = readJson(MKEY, []).filter?.((m) => m && typeof m.id === 'string' && typeof m.photo === 'string') || [];
let sets = readJson(SKEY, []).filter?.((s) => s && s.id && s.n) || [];
const FIRST = { lw: 256, rw: 296, lf: false, rf: false, pins: ['fit', 'dims', 'night', 'turn', 'dup', 'del'], fav: [], all: true, dims: true };
let ui = { ...FIRST, ...readJson(UKEY, {}) };
for (const k of ['pins', 'fav']) if (!Array.isArray(ui[k])) ui[k] = [...FIRST[k]];
let tab = 'furn', group = 'all', cat = 'door', find = '', view = '3d', room = null, framed = null, side = 'top', sel = null, wall = null, night = false, drag = null, menu = false, adding = null, naming = false, G = null;
const pics = {};
const V = () => S.vars.find((v) => v.id === S.cur);
const items = () => V().items;
const item = () => items().find((it) => it.id === sel) || null;
const mats = () => [...D.MATS, ...mine];
const mat = (id) => mats().find((m) => m.id === id) || D.MATS[0];
const nameOf = (t) => F.infoOf(t).name;
const roomName = (id) => (id ? D.roomOf(id).n : '집 전체');
const SIDE = { top: '위쪽 벽', right: '오른쪽 벽', bottom: '아래쪽 벽', left: '왼쪽 벽' };
const inRoom = (id) => items().filter((it) => D.roomAt(it.x, it.y).id === id);
const CABS = ['counter', 'sink', 'cooktop', 'upper', 'tall', 'island'];
// What changes together with a piece: its kitchen's cabinets, or the same pieces in its room.
const kin = (it) => { const here = inRoom(D.roomAt(it.x, it.y).id); return CABS.includes(it.t) ? here.filter((o) => CABS.includes(o.t)) : here.filter((o) => o.t === it.t); };
const scope = (it) => (ui.all ? kin(it) : [it]);

let saving = 0;
function save() { clearTimeout(saving); saving = setTimeout(() => { const ok = write(KEY, JSON.stringify(S)); $('saved').textContent = ok ? '이 브라우저에 저장됨' : '저장 못 함: 브라우저 저장 공간이 없어요'; $('saved').className = ok ? 'saved' : 'saved bad'; }, 250); }
const saveUi = () => write(UKEY, JSON.stringify(ui));
function change(f) { const before = JSON.stringify(S); f(); settle(before); }
function settle(before) { if (JSON.stringify(S) !== before) { past.push(before); if (past.length > 120) past.shift(); future = []; save(); } draw(); }
function jump(from, to) { if (!from.length) return; to.push(JSON.stringify(S)); S = JSON.parse(from.pop()); if (!item()) sel = null; save(); draw(); }

// ---------- changes ----------
const say = (text) => { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(say.t); say.t = setTimeout(() => { $('toast').hidden = true; }, 2600); };
const others = (it) => D.plainKinds(items().filter((o) => o.id !== it.id));
function select(id, w) { sel = id; wall = w || null; if (id) room = D.roomAt(item().x, item().y).id; if (w) room = w.room; $('pop').hidden = true; draw(); }
function add(t, near) {
  const it = D.piece(t), twin = items().find((o) => o.t === t || D.familyOf(o.t)?.kinds.includes(t) || (CABS.includes(t) && CABS.includes(o.t)));
  if (twin) it.mats = D.matsFor(t, twin.mats);
  let ok = true;
  change(() => { ok = F.findPlace(it, D.spaceOf(near || room || guessRoom(t)), others(it)); items().push(it); sel = it.id; wall = null; });
  room = D.roomAt(it.x, it.y).id;
  if (!ok) say('빈자리가 없어서 방 가운데에 놓았어요. 끌어서 옮겨 주세요.');
  if (view === 'elev') setView('3d'); else draw();
}
const guessRoom = (t) => ({ living: 'liv', bed: 'bed', kitchen: 'kit', bath: 'bath', etc: 'hall' })[F.infoOf(t).group];
function swapTo(t) {
  const it = item();
  change(() => { for (const o of CABS.includes(it.t) ? [it] : scope(it)) Object.assign(o, D.swap(o, t, D.plainKinds(items()))); });
}
function stepModel(d) { const it = item(), f = it && D.familyOf(it.t); if (!f) return it && say('이 종류는 아직 모델이 하나예요.'); swapTo(f.kinds[(f.kinds.indexOf(it.t) + d + f.kinds.length) % f.kinds.length]); }
function setMat(slot, id) {
  const it = item(), c = D.slotsOf(it.t).find((s) => s.id === slot).cat;
  change(() => { for (const o of scope(it)) for (const s of D.slotsOf(o.t)) if (s.id === slot && s.cat === c) o.mats[slot] = id; });
}
function setHouse(what, id) { // what: 'floor' | 'wall' (the whole room) | a side
  change(() => { const r = V().rooms[room]; if (what === 'floor') r.floor = id; else if (what === 'wall') { r.wall = id; r.walls = {}; } else r.walls[what] = id; });
}
const wallMat = (id, sd) => V().rooms[id].walls[sd] || V().rooms[id].wall;
function stepMat(d) {
  const it = item(), near = (id, c) => { const l = mats().filter((m) => m.cat === c); return l[(l.findIndex((m) => m.id === id) + d + l.length) % l.length].id; };
  if (it) { const s = D.slotsOf(it.t)[0]; if (s) setMat(s.id, near(it.mats[s.id], s.cat)); else say('이 물건은 재질을 바꿀 수 없어요.'); } else if (wall) setHouse(wall.sd, near(wallMat(wall.room, wall.sd), 'wall')); else if (room) setHouse('floor', near(V().rooms[room].floor, 'floor'));
}
// A material picked in the drawer or dropped somewhere goes on what it is made for.
function putMat(id, at) {
  const m = mat(id), it = at ? items().find((o) => o.id === at.item) : item();
  if (it) {
    const s = D.slotsOf(it.t).find((q) => q.id === at?.slot && q.cat === m.cat) || D.slotsOf(it.t).find((q) => q.cat === m.cat);
    if (s) { sel = it.id; wall = null; return setMat(s.id, id); }
  }
  if (m.cat === 'floor' && (at ? at.floor : room)) { if (at) room = at.room; return setHouse('floor', id); }
  if (m.cat === 'wall' && (at ? at.wall : wall || room)) { if (at) { room = at.room; sel = null; wall = { room, sd: at.wall }; } return setHouse(wall ? wall.sd : 'wall', id); }
  const want = { door: '장', top: '상판이 있는 장이나 식탁', wall: '벽', floor: '바닥', fabric: '소파·의자·침대', wood: '나무 가구' }[m.cat];
  say(`${josa(m.n, '은', '는')} ${want}에 입히는 재질이에요. ${at ? '그 위에 놓아 주세요.' : '바꿀 것을 먼저 눌러 고르세요.'}`);
}
function useStyle(s) {
  change(() => {
    const v = V(); v.style = s.id;
    for (const r of D.HOME.rooms) if (r.id !== 'bath') Object.assign(v.rooms[r.id], { floor: s.floor, wall: s.wall, walls: {} });
    for (const it of v.items) for (const q of D.slotsOf(it.t)) if (q.cat === 'door' || q.cat === 'top') it.mats[q.id] = s[q.cat];
  });
  say(`${josa(s.n, '을', '를')} 집 전체에 입혔어요. 마음에 안 들면 Ctrl+Z`);
}
function styleNow() {
  const k = inRoom('kit').find((it) => it.t === 'counter' || it.t === 'sink'), r = V().rooms[room && room !== 'bath' ? room : 'liv'];
  return { door: k?.mats.main || 'd-white', top: k?.mats.top || 't-snow', wall: r.wall, floor: r.floor };
}
const copyOf = (it) => ({ ...JSON.parse(JSON.stringify(it)), id: D.uid() });
const RUNS = {
  undo: () => jump(past, future), redo: () => jump(future, past),
  // the whole home, or the room one works in
  fit: () => { if (view === 'plan' || view === '3d') { framed = framed ? null : item() ? D.roomAt(item().x, item().y).id : room || 'liv'; room = framed; } setView(view); },
  dims: () => { ui.dims = !ui.dims; saveUi(); draw(); },
  night: () => { night = !night; draw(); },
  turn: () => change(() => { const it = item(); it.rot = (Math.round(it.rot / 90) * 90 + 90) % 360; F.settle(it, D.spaceOf(D.roomAt(it.x, it.y).id)); }),
  flip: () => change(() => { const it = item(); it.flip = !it.flip; }),
  dup: () => { const it = item(), c = copyOf(it); let ok; change(() => { ok = F.findPlace(c, D.spaceOf(D.roomAt(it.x, it.y).id), others(c)); c.rot = ok ? c.rot : it.rot; items().push(c); sel = c.id; }); if (!ok) say('빈자리가 없어서 방 가운데에 놓았어요.'); },
  del: () => change(() => { V().items = items().filter((o) => o.id !== sel); sel = null; }),
  compare: openCompare, keys: openKeys,
  show: () => showing(true),
};
const TOOLS = [
  ['fit', '집 전체 / 방', 'fit', '0'], ['dims', '치수', 'dims', 'M'], ['night', '저녁 조명', 'night', 'L'], ['turn', '90° 돌리기', 'turn', 'R', 1], ['flip', '좌우 바꾸기', 'flip', 'F', 1], ['dup', '하나 더', 'dup', 'Ctrl+D', 1], ['del', '빼기', 'del', 'Delete', 1], ['compare', '안 비교', 'cmp', 'V'],
];

// ---------- looking ----------
function setView(v, keep) {
  const fresh = view !== v;
  view = v;
  if ((v === 'eye' || v === 'elev') && !room) room = 'liv';
  // straight on: the picked wall, the wall behind the picked piece, or the one with the most on it
  if (v === 'elev' && wall) side = wall.sd;
  else if (v === 'elev' && fresh) { const near = (s) => inRoom(room).filter((o) => o.rot === D.TURN[s]).length * 10 + D.opsOn(D.roomOf(room), s).length, it = item(); side = (it && D.SIDES.find((s) => D.TURN[s] === it.rot)) || [...D.SIDES].sort((a, b) => near(b) - near(a))[0]; }
  if (!keep) G.look(v, v === 'plan' || v === '3d' ? framed : room, side);
  draw();
}
function goRoom(id) { room = framed = id; sel = null; wall = null; const v = view; if (v === 'elev') view = ''; setView(v); }
function turnWall(d) { side = D.SIDES[(D.SIDES.indexOf(side) + d + 4) % 4]; wall = null; sel = null; setView('elev'); }

// ---------- what lies over the view ----------
const line = (a, b, c) => `<line class="${c}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`;
const tag = (x, y, text, edit) => { const w = text.length * 7.4 + 16; return `<g ${edit ? `class="edit" data-gap="${edit}"` : ''}><rect class="tagbox" x="${x - w / 2}" y="${y - 11}" width="${w}" height="22" rx="6"/><text x="${x}" y="${y + 0.5}">${text}</text></g>`; };
const cornersOf = (it) => { const a = (it.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const x = (i * it.w) / 2, z = (j * it.d) / 2; return [it.x + x * c - z * s, it.y + x * s + z * c]; }); };
function hull(p) {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (l) => { const h = []; for (const q of l) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); return h; };
  return [...half(s), ...half(s.reverse())];
}
// The way to the next wall or piece on each side: [side, from, to] along that direction, in mm.
function gapsOf(it) {
  const r = D.roomAt(it.x, it.y), b = F.boxOf(it), me = F.infoOf(it.t), lim = { left: r.x, right: r.x + r.w, top: r.y, bottom: r.y + r.h };
  for (const o of inRoom(r.id)) {
    if (o.id === it.id || F.infoOf(o.t).soft || F.infoOf(o.t).y >= me.y + it.h || me.y >= F.infoOf(o.t).y + o.h) continue;
    const q = F.boxOf(o);
    if (q[1] < b[3] - 5 && q[3] > b[1] + 5) { if (q[2] <= b[0] + 2) lim.left = Math.max(lim.left, q[2]); if (q[0] >= b[2] - 2) lim.right = Math.min(lim.right, q[0]); }
    if (q[0] < b[2] - 5 && q[2] > b[0] + 5) { if (q[3] <= b[1] + 2) lim.top = Math.max(lim.top, q[3]); if (q[1] >= b[3] - 2) lim.bottom = Math.min(lim.bottom, q[1]); }
  }
  return [['left', lim.left, b[0]], ['right', b[2], lim.right], ['top', lim.top, b[1]], ['bottom', b[3], lim.bottom]].filter(([, p, q]) => q - p > 15);
}
function guidesOf(it) {
  const r = D.roomAt(it.x, it.y), b = F.boxOf(it), out = [], same = (p, q) => Math.abs(p - q) < 1.5;
  for (const o of inRoom(r.id)) {
    if (o.id === it.id || F.infoOf(o.t).soft) continue;
    const q = F.boxOf(o);
    for (const v of [b[0], b[2]]) if (same(v, q[0]) || same(v, q[2])) out.push([[v, Math.min(b[1], q[1])], [v, Math.max(b[3], q[3])]]);
    for (const v of [b[1], b[3]]) if (same(v, q[1]) || same(v, q[3])) out.push([[Math.min(b[0], q[0]), v], [Math.max(b[2], q[2]), v]]);
    if (same(it.x, o.x)) out.push([[it.x, Math.min(b[1], q[1])], [it.x, Math.max(b[3], q[3])]]);
    if (same(it.y, o.y)) out.push([[Math.min(b[0], q[0]), it.y], [Math.max(b[2], q[2]), it.y]]);
  }
  return out.slice(0, 6);
}
function overlay() {
  if (!G) return;
  const P = (x, h, y) => G.project(x, h, y), it = item(), out = [], Hc = D.HOME.ceil, plan = view === 'plan';
  if (plan) {
    for (const o of items()) if (F.infoOf(o.t).y > 0 && o.id !== sel) out.push(`<polygon class="hung" points="${cornersOf(o).map(([x, y]) => P(x, 0, y).slice(0, 2).join()).join(' ')}"/>`);
    for (const r of D.HOME.rooms) {
      if (framed && r.id !== framed) continue;
      const a = P(r.x, 0, r.y), b = P(r.x + r.w, 0, r.y + r.h);
      if (b[0] - a[0] < 90) continue;
      out.push(`<g class="room"><rect class="tagbox" x="${a[0] + 8}" y="${b[1] - 32}" width="${r.n.length * 13 + 16}" height="24" rx="6"/><text x="${a[0] + 16}" y="${b[1] - 19.5}">${r.n}</text></g>`);
      if (ui.dims && r.id === room) { const y = a[1] - 26, x = a[0] - 30; out.push(line([a[0], y], [b[0], y], 'size'), line([x, a[1]], [x, b[1]], 'size'), tag((a[0] + b[0]) / 2, y, fmt(r.w)), tag(x, (a[1] + b[1]) / 2, fmt(r.h))); }
    }
  }
  if (view === 'elev' && ui.dims) {
    const s = D.sideOf(D.roomOf(room), side), at = (v, h) => (side === 'top' || side === 'bottom' ? P(v, h, s.c) : P(s.c, h, v)), a = at(s.a0, 0), b = at(s.a1, 0), c = at(s.a0, Hc), x = Math.min(a[0], b[0]) - 26;
    out.push(line([x, a[1]], [x, c[1]], 'size'), tag(x, (a[1] + c[1]) / 2, fmt(Hc)), line([a[0], a[1] + 22], [b[0], a[1] + 22], 'size'));
    const near = inRoom(room).filter((o) => o.rot === D.TURN[side] && !F.infoOf(o.t).soft && !F.infoOf(o.t).free);
    if (!near.length) out.push(tag((a[0] + b[0]) / 2, a[1] + 22, fmt(s.a1 - s.a0)));
    for (const [low, y] of [[true, a[1] + 22], [false, c[1] - 18]]) for (const o of near) if ((F.infoOf(o.t).y === 0) === low) { const q = F.boxOf(o), [m, n] = side === 'top' || side === 'bottom' ? [q[0], q[2]] : [q[1], q[3]], u = at(m, 0)[0], v = at(n, 0)[0]; out.push(line([u, y - 5], [u, y + 5], 'size'), line([v, y - 5], [v, y + 5], 'size')); if (Math.abs(v - u) > 44) out.push(tag((u + v) / 2, y, fmt(n - m))); }
  }
  if (wall && view !== 'eye') {
    const s = D.sideOf(D.roomOf(wall.room), wall.sd), h = wall.sd === 'top' || wall.sd === 'bottom', pts = [[s.a0, 0], [s.a1, 0], [s.a1, Hc], [s.a0, Hc]].map(([a, y]) => (h ? P(a, y, s.c) : P(s.c, y, a)));
    if (pts.every((p) => p[2])) { const d = `<polygon class="@" points="${pts.map((p) => `${p[0]},${p[1]}`).join(' ')}"/>`; out.push(d.replace('@', 'case'), d.replace('@', 'hull')); }
  }
  if (it) {
    const y0 = F.infoOf(it.t).y || 0, c = cornersOf(it), all = c.flatMap(([x, y]) => [P(x, y0, y), P(x, y0 + it.h, y)]);
    if (all.every((p) => p[2])) {
      const d = `<polygon class="@" points="${hull(all.map((p) => [p[0], p[1]])).map((p) => p.join()).join(' ')}"/>`;
      if (drag?.moved && !drag.turn) for (const [a, b] of guidesOf(it)) out.push(line(P(a[0], 10, a[1]), P(b[0], 10, b[1]), 'guide'));
      if (ui.dims && view !== 'eye' && view !== 'elev' && y0 === 0 && !(drag && drag.turn)) {
        const b = F.boxOf(it), my = (b[1] + b[3]) / 2, mx = (b[0] + b[2]) / 2;
        for (const [sd, p, q] of gapsOf(it)) { const across = sd === 'left' || sd === 'right', a = across ? P(p, 5, my) : P(mx, 5, p), z = across ? P(q, 5, my) : P(mx, 5, q); if (!a[2] || !z[2]) continue; out.push(line(a, z, 'gap')); if (Math.hypot(a[0] - z[0], a[1] - z[1]) > 30) out.push(tag((a[0] + z[0]) / 2, (a[1] + z[1]) / 2, fmt(q - p), sd)); }
      }
      out.push(d.replace('@', 'case'), d.replace('@', 'hull'));
      if (view !== 'elev' && y0 === 0) {
        const a = (it.rot * Math.PI) / 180, far = it.d / 2 + (plan ? 260 : 330), e = P(it.x - Math.sin(a) * far, 5, it.y + Math.cos(a) * far), s = P(it.x - Math.sin(a) * (it.d / 2), 5, it.y + Math.cos(a) * (it.d / 2));
        if (e[2]) out.push(line(s, e, 'arm'), `<circle class="turn" data-turn cx="${e[0]}" cy="${e[1]}" r="9"/>`, drag?.turn ? tag(e[0], e[1] - 26, `${Math.round(it.rot)}°`) : '');
      }
    }
  }
  $('ov').innerHTML = out.join('');
}

// ---------- panels ----------
const btn = (act, icon, label, more = '') => `<button data-act="${act}" ${more}>${I(icon)}${label ? `<span>${label}</span>` : ''}</button>`;
const press = (on) => `aria-pressed="${!!on}"`;
function drawTop() {
  $('vars').innerHTML = S.vars.map((v) => `<button data-act="var" data-v="${esc(v.id)}" ${press(v.id === S.cur)}>${esc(v.n)}</button>`).join('') + `<button data-act="newvar" title="지금 안을 복사해서 새 안 만들기" aria-label="새 안 만들기" style="padding:0 7px">${I('plus')}</button>`;
  $('cmp').innerHTML = `${I('cmp')}<span>비교</span>`; $('cmp').disabled = S.vars.length < 2;
  $('views').innerHTML = [['plan', '평면'], ['3d', '3D'], ['eye', '눈높이'], ['elev', '입면']].map(([k, n], i) => `<button data-act="view" data-v="${k}" ${press(view === k)} title="${n} (${i + 1})">${n}</button>`).join('');
  $('undo').innerHTML = I('undo'); $('undo').disabled = !past.length; $('redo').innerHTML = I('redo'); $('redo').disabled = !future.length;
}
const TABS = [['cab', '장'], ['furn', '가구'], ['fix', '기구'], ['mat', '재질'], ['space', '공간']];
function drawRail() {
  $('rail').innerHTML = TABS.map(([k, n]) => `<button role="tab" data-act="tab" data-v="${k}" aria-selected="${tab === k && !ui.lf}">${I(k)}${n}</button>`).join('') + `<button class="fold" data-act="foldl" title="서랍 ${ui.lf ? '펴기' : '접기'} (\\)" aria-label="서랍 ${ui.lf ? '펴기' : '접기'}">${I(ui.lf ? 'right' : 'left')}</button>`;
}
const star = (k) => `<button class="star" data-act="fav" data-v="${esc(k)}" ${press(ui.fav.includes(k))} aria-label="즐겨찾기" title="즐겨찾기">${I('star')}</button>`;
const pieceCard = (t) => `<div class="card" role="button" tabindex="0" data-piece="${t}" title="끌어다 놓거나, 누르면 알아서 놓여요"><span class="pic"><img alt="" data-pic="${t}" ${pics[t] ? `src="${pics[t]}"` : 'hidden'}></span><b>${nameOf(t)}</b><small>${F.infoOf(t).size.slice(0, 2).join('×')}</small>${star(t)}</div>`;
const matCard = (m) => `<div class="card" role="button" tabindex="0" data-mat="${esc(m.id)}" title="${esc(m.n)}: 끌어다 입히거나, 고른 것에 바로 입히기"><span class="pic" style="${esc(swatchOf(m))}"></span><b>${esc(m.n)}</b>${star(m.id)}</div>`;
const four = (s) => `<span class="four">${['wall', 'floor', 'door', 'top'].map((k) => `<i style="${esc(swatchOf(mat(s[k])))}"></i>`).join('')}</span>`;
function drawFind() {
  const mt = tab === 'mat', hide = tab === 'space';
  $('find').hidden = hide;
  if (hide) return;
  const chips = mt ? D.CATS.map(([k, n]) => `<button data-act="cat" data-v="${k}" ${press(cat === k)}>${n}</button>`) : [['all', '전체'], ['living', '거실'], ['bed', '침실'], ['kitchen', '주방'], ['bath', '욕실'], ['etc', '기타']].filter(([k]) => k === 'all' || D.CATALOG.some((c) => c.tab === tab && c.group === k)).map(([k, n]) => `<button data-act="group" data-v="${k}" ${press(group === k)}>${n}</button>`);
  $('find').innerHTML = `<input type="search" id="q" value="${esc(find)}" placeholder="${mt ? '재질' : { cab: '장', furn: '가구', fix: '기구' }[tab]} 찾기" aria-label="찾기"><div class="chips">${chips.join('')}</div>`;
}
function drawList() {
  const q = find.trim().replace(/\s/g, ''), has = (n) => !q || n.replace(/\s/g, '').includes(q);
  let html = '';
  if (tab === 'space') {
    html = `<h2>방을 누르면 그 방으로 가요</h2><svg class="mini" viewBox="-200 -200 9640 8020" role="group" aria-label="집 도면">${D.HOME.rooms.map((r) => `<g role="button" tabindex="0" data-act="room" data-v="${r.id}" ${press(room === r.id)}><rect x="${r.x - 60}" y="${r.y - 60}" width="${r.w + 120}" height="${r.h + 120}"/><text x="${r.x + r.w / 2}" y="${r.y + r.h / 2}">${r.n}</text></g>`).join('')}</svg>
      <button class="line" style="width:100%" data-act="room" data-v="">집 전체 보기</button><p class="note">벽·문·창은 실측 도면에서만 고쳐요. 지금은 예시 집이에요.</p>`;
  } else if (tab === 'mat') {
    const fav = mats().filter((m) => ui.fav.includes(m.id) && m.cat === cat && has(m.n)), list = mats().filter((m) => m.cat === cat && has(m.n) && !fav.includes(m));
    html = (q ? '' : `<h2>한 번에 입히기</h2><div class="sets">${[...D.STYLES, ...sets].map((s) => `<div class="row"><button class="set" data-act="style" data-v="${esc(s.id)}">${four(s)}<span>${esc(s.n)}</span></button>${sets.includes(s) ? `<button data-act="unset" data-v="${esc(s.id)}" aria-label="${esc(s.n)} 지우기" style="width:32px;padding:0">${I('close')}</button>` : ''}</div>`).join('')}</div>
      ${naming ? '<form class="form" data-form="set"><label>묶음 이름<input name="n" maxlength="20" required placeholder="예: 우리 회사 기본"></label><div class="row"><button class="main grow">저장</button><button type="button" data-act="unname">취소</button></div></form>' : `<button data-act="name" style="margin-top:4px">${I('plus')}지금 모습을 묶음으로 저장</button>`}<h2>${D.CATS.find((c) => c[0] === cat)[1]}</h2>`)
      + `<div class="grid sw">${[...fav, ...list].map(matCard).join('')}</div>${fav.length + list.length ? '' : '<p class="note">찾는 재질이 없어요. 아래에서 사진으로 더할 수 있어요.</p>'}`
      + (adding ? matForm() : `<button class="line" data-act="addmat" style="width:100%;margin-top:14px">${I('plus')}재질 더하기</button>`);
  } else {
    const all = D.CATALOG.filter((c) => (q || c.tab === tab) && (group === 'all' || q || c.group === group) && has(nameOf(c.t))).map((c) => c.t), fav = q ? [] : ui.fav.filter((t) => D.CATALOG.some((c) => c.t === t && c.tab === tab));
    html = (fav.length ? `<h2>즐겨찾기</h2><div class="grid">${fav.map(pieceCard).join('')}</div><h2>전체</h2>` : '') + `<div class="grid">${all.map(pieceCard).join('')}</div>` + (all.length ? `<p class="note">모양은 예시예요. 실제 제품처럼 생긴 모델과 [모델 올리기]는 다음 단계에서 들어가요.</p>` : '<p class="note">찾는 것이 없어요. 다른 말로 찾아 보세요.</p>');
  }
  const top = $('list').scrollTop;
  $('list').innerHTML = html;
  $('list').scrollTop = top;
}
const matForm = () => `<form class="form" data-form="mat"><label class="drop" ${adding.photo ? `style="background-image:url(${adding.photo});min-height:130px"` : ''}>${adding.photo ? '' : '사진을 여기에 놓거나<br>눌러서 고르세요 (Ctrl+V도 돼요)'}<input type="file" accept="image/*" hidden></label>
  <label>이름<input name="n" maxlength="24" required value="${esc(adding.n || '')}" placeholder="예: 포세린 베이지"></label><label>어디에 쓰나요<select name="cat">${D.CATS.map(([k, n]) => `<option value="${k}" ${k === cat ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  <div class="two"><label>실제 폭 (mm)<input name="mm" type="number" min="50" max="5000" value="600" required></label><label>광택<select name="rough"><option value="0.9">무광</option><option value="0.45" selected>반광</option><option value="0.12">유광</option></select></label></div>
  <div class="row"><button class="main grow">더하기</button><button type="button" data-act="unadd">취소</button></div></form>`;

const stepper = (act, mid, n, big) => `<div class="step ${big ? 'big' : ''}"><button data-act="${act}" data-d="-1" aria-label="이전" ${n > 1 ? '' : 'disabled'}>${I('left')}</button><div class="mid">${mid}</div><button data-act="${act}" data-d="1" aria-label="다음" ${n > 1 ? '' : 'disabled'}>${I('right')}</button></div>`;
function matRow(label, id, c, slot) {
  const l = mats().filter((m) => m.cat === c), m = mat(id);
  return `<h3>${label}</h3>${stepper(`mat:${slot}`, `<span class="dot" style="${esc(swatchOf(m))}"></span><span style="min-width:0"><b>${esc(m.n)}</b><small>${l.indexOf(m) + 1} / ${l.length}</small></span>`, l.length)}<div class="sws">${l.map((o) => `<button data-act="pickmat" data-slot="${slot}" data-v="${esc(o.id)}" ${press(o === m)} title="${esc(o.n)}" aria-label="${esc(o.n)}" style="${esc(swatchOf(o))}"></button>`).join('')}</div>`;
}
const FREE = (it) => D.CATALOG.find((c) => c.t === it.t)?.tab === 'cab' || ['rug', 'curtain', 'block'].includes(D.baseOf(it.t));
const nums = (it) => `<div class="nums">${[['w', '폭'], ['d', '깊이'], ['h', '높이']].map(([k, n]) => `<label>${n}<input type="number" id="n-${k}" data-num="${k}" min="50" max="6000" step="10" value="${Math.round(it[k])}"></label>`).join('')}</div>${FREE(it) ? '' : '<p class="note">완제품은 폭을 바꾸면 비율대로 같이 커져요.</p>'}`;
const both = (text) => `<label class="chk"><input type="checkbox" data-act="all" ${ui.all ? 'checked' : ''}>${text}</label>`;
function drawPanel() {
  const it = item(), focus = document.activeElement?.id;
  let html;
  if (it) {
    const f = D.familyOf(it.t), k = kin(it).length, slots = D.slotsOf(it.t), cabs = CABS.includes(it.t);
    html = `<h2>${nameOf(it.t)}</h2><p class="sub">${roomName(D.roomAt(it.x, it.y).id)}</p>
      <div style="margin-top:12px">${stepper('model', `<img alt="" data-pic="${it.t}" src="${pics[it.t] || ''}">${f ? `<small>${f.n} ${f.kinds.indexOf(it.t) + 1} / ${f.kinds.length}</small>` : '<small>모델 1개</small>'}`, f ? f.kinds.length : 1, true)}</div>
      ${k > 1 ? both(cabs ? `싱크대 장 ${k}개 재질을 함께 바꾸기` : `같은 것 ${k}개 함께 바꾸기`) : ''}
      ${slots.map((s) => matRow(s.n, it.mats[s.id], s.cat, s.id)).join('')}<h3>크기 (mm)</h3>${nums(it)}
      <div class="acts">${btn('dup', 'dup', '하나 더', 'class="line"')}${btn('del', 'del', '빼기', 'class="line"')}</div>`;
  } else if (wall) {
    html = `<h2>${roomName(wall.room)} ${SIDE[wall.sd]}</h2><p class="sub">${fmt(D.sideOf(D.roomOf(wall.room), wall.sd).a1 - D.sideOf(D.roomOf(wall.room), wall.sd).a0)} × ${fmt(D.HOME.ceil)}</p>${matRow('이 벽', wallMat(wall.room, wall.sd), 'wall', 'wall')}
      <div class="acts"><button class="line" data-act="allwalls">방 전체에 입히기</button><button class="line" data-act="front">정면으로 보기</button></div>`;
  } else if (room) {
    const r = D.roomOf(room), look = V().rooms[room], used = new Set(r.kitchen ? inRoom(room).filter((o) => ['counter', 'sink', 'cooktop'].includes(o.t)).map((o) => D.SIDES.find((s) => D.TURN[s] === o.rot)) : []);
    html = `<h2>${r.n}</h2><p class="sub">${fmt(r.w)} × ${fmt(r.h)} · ${((r.w * r.h) / 1e6).toFixed(1)}㎡</p>
      ${r.kitchen ? `<h3>싱크대 놓을 벽</h3><div class="walls">${['left', 'top', 'right', 'bottom'].map((s) => `<button class="line" data-act="run" data-v="${s}" ${press(used.has(s))}>${SIDE[s]}</button>`).join('')}</div><p class="note">벽을 고르면 개수대·가열대·냉장고 자리를 알아서 잡아요.</p>` : ''}
      ${matRow('바닥', look.floor, 'floor', 'floor')}${matRow('벽', look.wall, 'wall', 'room')}<p class="note">벽 하나만 바꾸려면 그 벽을 누르세요.</p>`;
  } else {
    html = `<h2>집 전체</h2><p class="sub">방 ${D.HOME.rooms.length}곳 · 놓인 것 ${items().length}개</p><h3>한 번에 입히기</h3><div class="sets">${[...D.STYLES, ...sets].map((s) => `<button class="set" data-act="style" data-v="${esc(s.id)}">${four(s)}<span>${esc(s.n)}</span></button>`).join('')}</div>
      <h3>하나씩 바꾸기</h3><p class="sub">가구·벽·바닥을 누르면 바꿀 수 있는 것이 여기에 나와요.</p>`;
  }
  $('panel').innerHTML = html;
  if (focus && /^n-/.test(focus)) $(focus)?.focus();
}
function drawTools() {
  const on = (k) => (k === 'dims' ? ui.dims : k === 'night' ? night : null), pin = TOOLS.filter((t) => ui.pins.includes(t[0])), one = ([k, n, ic, key]) => `<button data-act="${k}" title="${n} (${key})" aria-label="${n}" ${on(k) === null ? '' : press(on(k))}>${I(ic)}</button>`;
  const house = pin.filter((t) => !t[4]), mineTools = item() ? pin.filter((t) => t[4]) : [];
  $('tools').innerHTML = `${house.map(one).join('')}${mineTools.length ? '<hr>' + mineTools.map(one).join('') : ''}<hr><button data-act="menu" title="모든 도구" aria-label="모든 도구" aria-expanded="${menu}">${I('more')}</button>
    ${menu ? `<div class="menu"><p>${I('pin').replace('class="i"', 'class="i" style="width:14px;height:14px;vertical-align:-2px"')} 누르면 작업줄에 늘 보여요</p>${TOOLS.map(([k, n, ic, key, needs]) => `<div class="row"><button data-act="${k}" ${needs && !item() ? 'disabled' : ''}>${I(ic)}${n}<kbd>${key}</kbd></button><button class="pin" data-act="pin" data-v="${k}" ${press(ui.pins.includes(k))} aria-label="${n} 작업줄에 고정">${I('pin')}</button></div>`).join('')}<div class="end"><div class="row"><button data-act="keys">${I('keys')}단축키 보기<kbd>?</kbd></button></div><div class="row"><button data-act="resetui">${I('reset')}화면 구성을 처음대로</button></div><div class="row"><button data-act="resetall">${I('del')}예시 디자인을 처음부터</button></div></div></div>` : ''}`;
  $('turner').hidden = view !== 'elev';
  $('turner').innerHTML = `<button data-act="wallturn" data-d="-1" aria-label="이전 벽">${I('left')}</button><span>${roomName(room)} ${SIDE[side]}</span><button data-act="wallturn" data-d="1" aria-label="다음 벽">${I('right')}</button>`;
  $('foldr').hidden = false; $('foldr').innerHTML = I(ui.rf ? 'left' : 'right'); $('foldr').title = `'고른 것' 칸 ${ui.rf ? '펴기' : '접기'} (\\)`; $('foldr').setAttribute('aria-label', $('foldr').title);
}
function drawStat() {
  const it = item(), h = it
    ? [`<b>${nameOf(it.t)}</b>`, '끌기 옮기기', '<span><kbd>[</kbd> <kbd>]</kbd> 다른 모델</span>', '<span><kbd>,</kbd> <kbd>.</kbd> 다른 재질</span>', '두 번 누르기 크기', '<span><kbd>Delete</kbd> 빼기</span>']
    : view === 'eye' ? ['<b>눈높이</b>', '끌기 둘러보기', '<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 걷기</span>', '휠 앞뒤로'] : wall ? [`<b>${roomName(wall.room)} ${SIDE[wall.sd]}</b>`, '<span><kbd>,</kbd> <kbd>.</kbd> 다른 재질</span>', '재질을 끌어다 입혀도 돼요'] : [`<b>${roomName(room)}</b>`, '서랍의 그림을 끌어다 놓으세요', view === '3d' ? '빈 곳 끌기 돌려 보기' : '빈 곳 끌기 옮겨 보기', '휠 확대', '가구·벽·바닥 누르기 고르기'];
  $('stat').innerHTML = h.map((x) => `<span>${x}</span>`).join('') + '<button data-act="keys">단축키 <kbd>?</kbd></button>';
}
function drawShow() {
  $('showbar').innerHTML = D.HOME.rooms.filter((r) => r.id !== 'hall').map((r) => `<button data-act="room" data-v="${r.id}" ${press(room === r.id)}>${r.n}</button>`).join('') + `<button data-act="room" data-v="" ${press(!room)}>집 전체</button><hr>${S.vars.map((v) => `<button data-act="var" data-v="${esc(v.id)}" ${press(v.id === S.cur)}>${esc(v.n)}</button>`).join('')}<hr><button data-act="view" data-v="${view === 'eye' ? '3d' : 'eye'}">${view === 'eye' ? '위에서' : '눈높이'}</button><button data-act="night" ${press(night)}>저녁</button><button data-act="endshow">끝내기 <kbd>Esc</kbd></button>`;
}
function layout() {
  document.body.style.setProperty('--lw', `${ui.lw}px`); document.body.style.setProperty('--rw', `${ui.rw}px`);
  document.body.classList.toggle('fold-l', ui.lf); document.body.classList.toggle('fold-r', ui.rf);
}
function scene3d() { if (G) { G.select(sel); G.sync(V(), night); G.draw(); } }
function draw() { layout(); scene3d(); drawTop(); drawPanel(); drawTools(); drawStat(); if (document.body.classList.contains('show')) drawShow(); if (tab === 'space') drawList(); }
function drawDrawer() { drawRail(); drawFind(); drawList(); }

// ---------- windows over the page ----------
function openDialog(html) { $('dlg').innerHTML = html; if (!$('dlg').open) $('dlg').showModal(); }
function openCompare() {
  if (S.vars.length < 2) return say('안이 하나뿐이에요. 위의 + 로 새 안을 만들어 보세요.');
  const cur = S.cur, two = [V(), ...S.vars.filter((v) => v.id !== cur)].slice(0, 2).sort((a, b) => S.vars.indexOf(a) - S.vars.indexOf(b)), pics2 = two.map((v) => G.snapshot(v, night));
  scene3d();
  openDialog(`<header><h2>안 비교</h2><span class="sub">같은 자리에서 본 모습이에요</span><button data-act="closedlg" aria-label="닫기">${I('close')}</button></header><div class="pair">${two.map((v, i) => `<figure><img alt="${esc(v.n)} 모습" src="${pics2[i]}"><figcaption><b>${esc(v.n)}</b><button class="${v.id === cur ? 'line' : 'main'}" data-act="openvar" data-v="${esc(v.id)}">${v.id === cur ? '이 안 계속 고치기' : '이 안 열기'}</button></figcaption></figure>`).join('')}</div>`);
}
const KEYS = [['1 2 3 4', '평면 · 3D · 눈높이 · 입면'], ['0', '집 전체 / 방'], ['[ ]', '다른 모델'], [', .', '다른 재질'], ['R', '90° 돌리기'], ['F', '좌우 바꾸기'], ['방향키', '10mm씩 옮기기 (Shift 100mm)'], ['Ctrl+D', '하나 더'], ['Delete', '빼기'], ['Ctrl+Z / Ctrl+Y', '되돌리기 / 다시 하기'], ['Alt+끌기', '벽·가구에 안 붙이기'], ['W A S D', '눈높이에서 걷기'], ['M', '치수'], ['L', '저녁 조명'], ['V', '안 비교'], ['P', '보여 주기'], ['\\', '양쪽 칸 접기 / 펴기'], ['Esc', '고르기 풀기']];
function openKeys() { openDialog(`<header><h2>단축키</h2><button data-act="closedlg" aria-label="닫기">${I('close')}</button></header><dl class="keys">${KEYS.map(([k, n]) => `<div><dt>${n}</dt><dd><kbd>${k}</kbd></dd></div>`).join('')}</dl>`); }
function openSize(x, y) {
  const it = item();
  $('pop').innerHTML = `<h2>${nameOf(it.t)} 크기 (mm)</h2>${nums(it).replaceAll('id="n-', 'id="p-')}${CABS.includes(it.t) ? '<p class="note">실제 화면에서는 여기서 싱크대 장 설계의 3D 장 창이 열려 문·서랍도 고쳐요.</p>' : ''}`;
  $('pop').hidden = false;
  $('pop').style.left = `${clamp(x + 16, 8, $('view').clientWidth - 244)}px`; $('pop').style.top = `${clamp(y - 40, 8, $('view').clientHeight - 210)}px`;
  $('p-w').focus(); $('p-w').select();
}
function openGap(sd, x, y) {
  const it = item(), g = gapsOf(it).find((q) => q[0] === sd);
  if (!g) return;
  $('pop').innerHTML = `<h2>${{ left: '왼쪽', right: '오른쪽', top: '위쪽', bottom: '아래쪽' }[sd]} 간격 (mm)</h2><input type="number" id="p-gap" data-gapto="${sd}" min="0" max="9000" step="10" value="${Math.round(g[2] - g[1])}">`;
  $('pop').hidden = false;
  $('pop').style.left = `${clamp(x - 60, 8, $('view').clientWidth - 244)}px`; $('pop').style.top = `${clamp(y + 16, 8, $('view').clientHeight - 120)}px`;
  $('p-gap').focus(); $('p-gap').select();
}
function setSize(k, v) {
  const it = item();
  if (!it || !Number.isFinite(v)) return draw();
  const n = clamp(Math.round(v), 50, 6000), by = n / it[k];
  change(() => {
    const was = { ...it }, a = (it.rot * Math.PI) / 180;
    if (FREE(it)) it[k] = n; else for (const q of ['w', 'd', 'h']) it[q] = clamp(Math.round(was[q] * by), 50, 6000);
    if (!F.infoOf(it.t).free) { const d = (it.d - was.d) / 2; it.x -= Math.sin(a) * d; it.y += Math.cos(a) * d; }
    F.settle(it, D.spaceOf(D.roomAt(was.x, was.y).id)); it.x = Math.round(it.x); it.y = Math.round(it.y);
  });
}
function setGap(sd, v) {
  const it = item(), g = it && gapsOf(it).find((q) => q[0] === sd);
  if (!g || !Number.isFinite(v)) return;
  change(() => { const sp = D.spaceOf(D.roomAt(it.x, it.y).id), by = Math.max(0, v) - (g[2] - g[1]), d = sd === 'left' || sd === 'top' ? by : -by; if (sd === 'left' || sd === 'right') it.x += d; else it.y += d; F.settle(it, sp); it.x = Math.round(it.x); it.y = Math.round(it.y); });
}
function showing(on) {
  document.body.classList.toggle('show', on);
  if (on) { sel = null; wall = null; document.documentElement.requestFullscreen?.().catch(() => {}); if (view === 'plan' || view === 'elev') { framed = room; setView('3d'); } } else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  draw(); requestAnimationFrame(() => G.size());
}

// ---------- the pointer in the view ----------
const at = (e) => { const r = $('view').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const inside = (e) => { const [x, y] = at(e); return x >= 0 && y >= 0 && x < $('view').clientWidth && y < $('view').clientHeight && document.elementFromPoint(e.clientX, e.clientY)?.closest('#view'); };
// On the plan a wall cabinet lies over its base cabinet: a second click on the same spot takes the other one.
function pickItem(px, py) {
  if (view !== 'plan') return G.pick(px, py, 'all');
  const p = G.level(px, py, 0), on = items().filter((it) => { const a = (-it.rot * Math.PI) / 180, x = p[0] - it.x, y = p[1] - it.y; return Math.abs(x * Math.cos(a) - y * Math.sin(a)) <= it.w / 2 && Math.abs(x * Math.sin(a) + y * Math.cos(a)) <= it.d / 2; })
    .sort((a, b) => rank(a) - rank(b) || a.w * a.d - b.w * b.d);
  if (!on.length) return G.pick(px, py, 'house');
  const i = on.findIndex((it) => it.id === sel);
  return { item: on[(i + 1) % on.length].id, same: i >= 0, x: p[0], y: p[1], h: 0 };
}
const rank = (it) => (F.infoOf(it.t).soft ? 2 : F.infoOf(it.t).y > 0 ? 1 : 0);
function startMove(it, px, py, h) {
  drag = { id: it.id, before: JSON.stringify(S), h, hung: F.infoOf(it.t).y > 0 || D.baseOf(it.t) === 'curtain', moved: false, px, py };
  const p = view === 'elev' ? G.upright(px, py, it.x, it.y) : G.level(px, py, h);
  drag.off = p && !(drag.hung && view !== 'plan' && view !== 'elev') ? [it.x - p[0], it.y - p[1]] : [0, 0];
}
function moveDrag(e) {
  const it = items().find((o) => o.id === drag.id), [px, py] = at(e);
  if (!it) return;
  if (!drag.moved && Math.hypot(px - drag.px, py - drag.py) < 4) return;
  drag.moved = true; $('pop').hidden = true;
  let p;
  if (view === 'elev') p = G.upright(px, py, it.x, it.y);
  else if (drag.hung && view !== 'plan') { const w = G.pick(px, py, 'house'); p = w && [w.x, w.y]; } else p = G.level(px, py, drag.h);
  if (!p) return;
  const x = p[0] + drag.off[0], y = p[1] + drag.off[1], r = view === 'elev' ? D.roomOf(room) : D.roomAt(x, y), sp = D.spaceOf(r.id);
  if (e.altKey) { it.x = clamp(x, r.x + 1, r.x + r.w - 1); it.y = clamp(y, r.y + 1, r.y + r.h - 1); F.settle(it, sp); it.x = Math.round(it.x); it.y = Math.round(it.y); } else F.moveTo(it, x, y, sp, others(it), 60);
  room = room && r.id; scene3d();
}
function turnDrag(e) {
  const it = item(), p = G.level(...at(e), 5);
  if (!p) return;
  const a = (Math.atan2(-(p[0] - it.x), p[1] - it.y) * 180) / Math.PI;
  it.rot = ((e.shiftKey ? Math.round(a) : Math.round(a / 15) * 15) % 360 + 360) % 360;
  drag.moved = true; scene3d();
}
$('view').addEventListener('pointerdown', (e) => {
  if (!G || e.target.closest('button,.pop,.menu,.tools,.showbar')) return;
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  const [px, py] = at(e), turn = e.target.closest('[data-turn]'), gap = e.target.closest('[data-gap]');
  if (menu) { menu = false; drawTools(); }
  if (e.button === 0 && turn) { drag = { id: sel, turn: true, before: JSON.stringify(S) }; G.hold(true); e.stopPropagation(); $('view').setPointerCapture(e.pointerId); return; }
  if (e.button === 0 && gap) { e.stopPropagation(); $('pop').hidden = true; press0 = { px, py, gap: gap.dataset.gap }; return; }
  $('pop').hidden = true;
  if (e.button !== 0) return;
  const hit = pickItem(px, py), show = document.body.classList.contains('show');
  press0 = { px, py, hit, look: view === 'eye', lx: e.clientX, ly: e.clientY };
  // In 3D only what is already picked moves, so looking around never shifts the furniture. On the plan and straight on, any piece can be dragged at once.
  const grab = !show && hit?.item && (view === 'plan' || view === 'elev' ? (hit.same ? item() : items().find((o) => o.id === hit.item)) : hit.item === sel ? item() : null);
  if (grab) { G.hold(true); press0.grab = true; if (grab.id !== sel) { press0.fresh = true; sel = grab.id; wall = null; draw(); } startMove(grab, px, py, hit.h); }
  if (grab || view === 'eye') $('view').setPointerCapture(e.pointerId);
}, true);
let press0 = null;
addEventListener('pointermove', (e) => {
  if (drag?.turn) return turnDrag(e);
  if (carry) return carryMove(e);
  if (drag) return moveDrag(e);
  if (press0?.look) { G.turn(e.clientX - press0.lx, e.clientY - press0.ly); press0.lx = e.clientX; press0.ly = e.clientY; }
});
addEventListener('pointerup', (e) => {
  if (carry) return carryEnd(e);
  const d = drag, p = press0;
  drag = null; press0 = null;
  if (!d && !p) return;
  G.hold(false);
  if (d?.moved) { room = room && D.roomAt(item().x, item().y).id; settle(d.before); return; }
  if (!p) return draw();
  const [px, py] = at(e);
  if (Math.hypot(px - p.px, py - p.py) > 4 || document.body.classList.contains('show')) return;
  // opened on release: a press would take the cursor out of the box again
  if (p.gap) return openGap(p.gap, px, py);
  const h = p.hit;
  if (h?.item) { if (!p.fresh && !(view !== 'plan' && h.item === sel)) select(h.item); } else if (h?.wall) select(null, { room: h.room, sd: h.wall }); else { sel = null; wall = null; if (h?.floor) room = h.room; draw(); }
});
addEventListener('pointercancel', () => { const b = (carry || drag)?.before; if (b) S = JSON.parse(b); if (!item()) sel = null; drag = null; press0 = null; dropCarry(); G?.hold(false); draw(); });
$('view').addEventListener('dblclick', (e) => {
  if (e.target.closest('button,.pop,.tools,.showbar') || document.body.classList.contains('show')) return;
  const [px, py] = at(e), h = G.pick(px, py, 'all');
  if (item() && (view === 'plan' || h?.item === sel)) openSize(px, py);
});
$('view').addEventListener('wheel', (e) => { if (view === 'eye' && G) { e.preventDefault(); G.zoom(-Math.sign(e.deltaY)); } }, { passive: false });
$('view').addEventListener('contextmenu', (e) => e.preventDefault());

// ---------- carrying something out of the drawer ----------
let carry = null;
function dropCarry() { carry?.ghost?.remove(); carry = null; }
$('list').addEventListener('pointerdown', (e) => {
  const c = e.target.closest('.card');
  if (!c || e.button !== 0 || e.target.closest('.star')) return;
  carry = { t: c.dataset.piece, m: c.dataset.mat, x: e.clientX, y: e.clientY, before: JSON.stringify(S), was: [sel, wall, room] };
});
function carryMove(e) {
  if (!carry.ghost) {
    if (Math.hypot(e.clientX - carry.x, e.clientY - carry.y) < 5) return;
    const g = document.createElement('div');
    g.className = `ghost ${carry.m ? 'sw' : ''}`;
    g.innerHTML = carry.m ? `<span class="pic" style="${esc(swatchOf(mat(carry.m)))}"></span>` : `<img alt="" src="${pics[carry.t] || ''}">`;
    document.body.append(g); carry.ghost = g;
  }
  carry.ghost.style.left = `${e.clientX}px`; carry.ghost.style.top = `${e.clientY}px`;
  const over = inside(e);
  if (carry.t) {
    carry.ghost.hidden = !!over;
    if (over && !drag) {
      const it = D.piece(carry.t), [px, py] = at(e), r = room ? D.roomOf(room) : D.HOME.rooms[1], twin = items().find((o) => D.familyOf(o.t)?.kinds.includes(carry.t) || (CABS.includes(carry.t) && CABS.includes(o.t)));
      if (twin) it.mats = D.matsFor(it.t, twin.mats);
      it.x = r.x + r.w / 2; it.y = r.y + r.h / 2; items().push(it); sel = it.id; wall = null;
      drag = { id: it.id, h: 0, hung: F.infoOf(it.t).y > 0 || D.baseOf(it.t) === 'curtain', moved: true, off: [0, 0], px, py };
      if (view === 'elev') { const s = D.sideOf(r, side), fl = side === 'top' || side === 'bottom'; it.rot = D.TURN[side]; if (fl) it.y = s.c + (side === 'top' ? 1 : -1) * it.d / 2; else it.x = s.c + (side === 'left' ? 1 : -1) * it.d / 2; }
    }
    if (over) moveDrag(e); else if (drag) { S = JSON.parse(carry.before); drag = null; sel = null; scene3d(); }
  }
}
function carryEnd(e) {
  const c = carry, moved = !!c.ghost, over = inside(e);
  dropCarry();
  if (!moved) { drag = null; if (c.t) add(c.t); else putMat(c.m); return; }
  if (c.t) { drag = null; if (over) { const it = item(); if (it) room = room && D.roomAt(it.x, it.y).id; settle(c.before); } else { S = JSON.parse(c.before); [sel, wall, room] = c.was; draw(); } } else if (over) { const h = G.pick(...at(e), 'all'); if (h) putMat(c.m, h); }
}

// ---------- buttons, boxes, keys ----------
const ACTS = {
  ...RUNS,
  view: (b) => setView(b.dataset.v), room: (b) => goRoom(b.dataset.v || null), wallturn: (b) => turnWall(+b.dataset.d), front: () => { side = wall.sd; setView('elev'); }, allwalls: () => { setHouse('wall', wallMat(wall.room, wall.sd)); say(`${roomName(wall.room)}의 벽 네 면에 모두 입혔어요.`); },
  var: (b) => { S.cur = b.dataset.v; if (!item()) sel = null; save(); draw(); },
  newvar: () => change(() => { const id = 'ABCDEFGH'.split('').find((c) => !S.vars.some((v) => v.id === c)); if (!id) return say('안은 8개까지예요.'); const v = JSON.parse(JSON.stringify(V())); Object.assign(v, { id, n: `${id}안`, items: v.items.map(copyOf) }); S.vars.push(v); S.cur = id; sel = null; say(`지금 안을 복사해서 ${id}안을 만들었어요.`); }),
  openvar: (b) => { S.cur = b.dataset.v; sel = null; $('dlg').close(); save(); draw(); }, closedlg: () => $('dlg').close(), endshow: () => showing(false),
  tab: (b) => { const same = tab === b.dataset.v; if (same || ui.lf) { ui.lf = same && !ui.lf; saveUi(); } tab = b.dataset.v; group = 'all'; find = ''; adding = null; naming = false; drawDrawer(); layout(); },
  group: (b) => { group = b.dataset.v; drawFind(); drawList(); $('list').scrollTop = 0; }, cat: (b) => { cat = b.dataset.v; drawFind(); drawList(); },
  foldl: () => { ui.lf = !ui.lf; saveUi(); layout(); drawRail(); }, foldr: () => { ui.rf = !ui.rf; saveUi(); draw(); },
  fav: (b) => { const k = b.dataset.v; ui.fav = ui.fav.includes(k) ? ui.fav.filter((v) => v !== k) : [k, ...ui.fav]; saveUi(); drawList(); },
  pin: (b) => { const k = b.dataset.v; ui.pins = ui.pins.includes(k) ? ui.pins.filter((v) => v !== k) : [...ui.pins, k]; saveUi(); drawTools(); },
  menu: () => { menu = !menu; drawTools(); },
  resetui: () => { ui = { ...FIRST, pins: [...FIRST.pins], fav: [] }; menu = false; saveUi(); drawDrawer(); draw(); say('화면 구성을 처음대로 돌렸어요.'); },
  resetall: () => { menu = false; change(() => { S = D.sample(); sel = null; wall = null; }); say('예시 디자인을 처음부터 시작해요. 되돌리려면 Ctrl+Z'); },
  model: (b) => stepModel(+b.dataset.d), pickmat: (b) => slotMat(b.dataset.slot, b.dataset.v), all: () => { ui.all = !ui.all; saveUi(); drawPanel(); },
  run: (b) => {
    const now = inRoom('kit').filter((o) => ['counter', 'sink', 'cooktop'].includes(o.t)), used = D.SIDES.filter((s) => now.some((o) => o.rot === D.TURN[s])), v = b.dataset.v, next = used.includes(v) ? used.filter((s) => s !== v) : [...used, v], look = styleNow();
    change(() => { const gone = new Set(inRoom('kit').filter((o) => D.RUN.includes(D.baseOf(o.t))).map((o) => o.id)), made = next.length ? D.cabinetRun('kit', next.sort((p, q) => ['top', 'left', 'right', 'bottom'].indexOf(p) - ['top', 'left', 'right', 'bottom'].indexOf(q)), { main: look.door, top: look.top }) : []; V().items = [...items().filter((o) => !gone.has(o.id)), ...made]; sel = null; });
    const hit = items().some((a) => D.RUN.includes(a.t) && inRoom('kit').some((o) => !D.RUN.includes(D.baseOf(o.t)) && F.clash(a, o)));
    if (hit) say('싱크대와 겹친 가구가 있어요. 끌어서 옮겨 주세요.');
  },
  style: (b) => useStyle([...D.STYLES, ...sets].find((s) => s.id === b.dataset.v)), name: () => { naming = true; drawList(); $('list').querySelector('[name=n]').focus(); }, unname: () => { naming = false; drawList(); },
  unset: (b) => { sets = sets.filter((s) => s.id !== b.dataset.v); write(SKEY, JSON.stringify(sets)); drawList(); drawPanel(); },
  addmat: () => { adding = {}; drawList(); $('list').scrollTop = 1e6; }, unadd: () => { adding = null; drawList(); },
};
function slotMat(slot, id) { if (slot === 'floor') setHouse('floor', id); else if (slot === 'room') setHouse('wall', id); else if (slot === 'wall') setHouse(wall.sd, id); else setMat(slot, id); }
function stepSlot(slot, d) {
  const it = item(), c = slot === 'floor' ? 'floor' : slot === 'room' || slot === 'wall' ? 'wall' : D.slotsOf(it.t).find((s) => s.id === slot).cat, cur = slot === 'floor' ? V().rooms[room].floor : slot === 'room' ? V().rooms[room].wall : slot === 'wall' ? wallMat(wall.room, wall.sd) : it.mats[slot];
  const l = mats().filter((m) => m.cat === c); slotMat(slot, l[(l.findIndex((m) => m.id === cur) + d + l.length) % l.length].id);
}
addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const a = b.dataset.act;
  if (a.startsWith('mat:')) return stepSlot(a.slice(4), +b.dataset.d);
  ACTS[a]?.(b);
  if (menu && b.closest('.menu') && !['pin', 'menu'].includes(a)) { menu = false; drawTools(); }
});
document.addEventListener('input', (e) => { if (e.target.id === 'q') { find = e.target.value; drawList(); } });
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.num) { setSize(t.dataset.num, parseFloat(t.value)); if (!$('pop').hidden && item()) for (const k of ['w', 'd', 'h']) if ($(`p-${k}`)) $(`p-${k}`).value = Math.round(item()[k]); }
  if (t.dataset.gapto) { setGap(t.dataset.gapto, parseFloat(t.value)); $('pop').hidden = true; }
  if (t.type === 'file' && t.files[0]) photo(t.files[0]);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target), n = String(f.get('n')).trim();
  if (!n) return;
  if (e.target.dataset.form === 'set') { sets.push({ id: `my${Date.now().toString(36)}`, n, ...styleNow() }); naming = false; write(SKEY, JSON.stringify(sets)); say(`'${n}' 묶음을 저장했어요.`); drawList(); drawPanel(); return; }
  if (!adding.photo) return say('재질 사진을 먼저 넣어 주세요.');
  const m = { id: `u${Date.now().toString(36)}`, n, cat: f.get('cat'), c: adding.c, photo: adding.photo, mm: clamp(+f.get('mm') || 600, 50, 5000), rough: +f.get('rough') };
  mine.push(m); cat = m.cat; adding = null;
  say(write(MKEY, JSON.stringify(mine)) ? `${josa(n, '을', '를')} 재질에 더했어요. 끌어다 입혀 보세요.` : '이 브라우저에 저장할 자리가 없어서, 창을 닫으면 사라져요.');
  drawFind(); drawList(); drawPanel();
});
function photo(file) {
  if (!file || !/^image\//.test(file.type)) return say('사진 파일만 넣을 수 있어요.');
  const url = URL.createObjectURL(file), im = new Image();
  im.onerror = () => { URL.revokeObjectURL(url); say('이 사진은 열 수 없어요. 다른 사진으로 해 주세요.'); };
  im.onload = () => {
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), s = Math.min(im.width, im.height), one = document.createElement('canvas');
    cv.width = cv.height = 512; g.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 512, 512); URL.revokeObjectURL(url);
    one.width = one.height = 1; const o = one.getContext('2d'); o.drawImage(cv, 0, 0, 1, 1); const p = o.getImageData(0, 0, 1, 1).data;
    adding = { ...adding, n: $('list').querySelector('[name=n]')?.value || file.name.replace(/\.[^.]+$/, '').slice(0, 24), photo: cv.toDataURL('image/jpeg', 0.82), c: `#${[p[0], p[1], p[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}` };
    drawList(); $('list').scrollTop = 1e6;
  };
  im.src = url;
}
for (const t of ['dragover', 'drop']) addEventListener(t, (e) => { e.preventDefault(); if (t === 'drop' && adding && e.dataTransfer.files[0]) photo(e.dataTransfer.files[0]); });
addEventListener('paste', (e) => { const f = adding && [...e.clipboardData.files][0]; if (f) photo(f); });

// The edges of the two side columns can be dragged.
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('[data-grip]');
  if (!g) return;
  const k = g.dataset.grip === 'l' ? 'lw' : 'rw', x = e.clientX, w = ui[k];
  g.setPointerCapture(e.pointerId); g.classList.add('on');
  const move = (ev) => { ui[k] = clamp(w + (k === 'lw' ? 1 : -1) * (ev.clientX - x), 208, 460); layout(); };
  const end = () => { g.removeEventListener('pointermove', move); g.classList.remove('on'); saveUi(); };
  g.addEventListener('pointermove', move); g.addEventListener('pointerup', end, { once: true }); g.addEventListener('pointercancel', end, { once: true });
});

const down = new Set();
let walking = 0;
function stroll(t) {
  if (view !== 'eye' || !down.size) { walking = 0; return; }
  const dt = Math.min(60, t - (stroll.t || t)); stroll.t = t;
  const v = dt * 2.2, go = (a, b) => (down.has(a) ? 1 : 0) - (down.has(b) ? 1 : 0), f = go('KeyW', 'KeyS'), s = go('KeyD', 'KeyA');
  if (f || s) { const r = G.walk(f * v, s * v); if (r !== room) { room = r; if (!item() && !wall) drawPanel(); drawStat(); } }
  walking = requestAnimationFrame(stroll);
}
addEventListener('keyup', (e) => down.delete(e.code));
addEventListener('blur', () => down.clear());
addEventListener('keydown', (e) => {
  const t = e.target, typing = t.closest?.('input,select,textarea'), ctrl = e.ctrlKey || e.metaKey, code = e.code;
  if (code === 'Escape') {
    if ($('dlg').open) return;
    if (carry || drag) { const b = (carry || drag).before; dropCarry(); drag = null; press0 = null; if (b) S = JSON.parse(b); if (!item()) sel = null; G.hold(false); return draw(); }
    if (!$('pop').hidden) { if (t.closest?.('.pop')) { t.value = t.defaultValue; t.blur(); } $('pop').hidden = true; return; }
    if (menu) { menu = false; return drawTools(); }
    if (document.body.classList.contains('show')) return showing(false);
    if (t.id === 'q') { t.value = find = ''; drawList(); }
    if (typing) return t.blur();
    return select(null);
  }
  if (typing) { if (code === 'Enter' && !$('pop').hidden && t.closest('.pop')) { t.blur(); $('pop').hidden = true; } return; }
  if ($('dlg').open || !G) return;
  const card = t.closest?.('.card');
  if (card && (code === 'Enter' || code === 'Space')) { e.preventDefault(); return card.dataset.piece ? add(card.dataset.piece) : putMat(card.dataset.mat); }
  if (t.closest?.('g[data-act]') && (code === 'Enter' || code === 'Space')) { e.preventDefault(); return ACTS[t.dataset.act](t); }
  const go = (f) => { e.preventDefault(); f(); }, it = item();
  if (ctrl) { if (code === 'KeyZ') return go(e.shiftKey ? RUNS.redo : RUNS.undo); if (code === 'KeyY') return go(RUNS.redo); if (code === 'KeyD') return go(() => it && RUNS.dup()); return; }
  if (e.altKey) return;
  if (view === 'eye' && /^Key[WASD]$/.test(code)) { down.add(code); if (!walking) { stroll.t = 0; walking = requestAnimationFrame(stroll); } return e.preventDefault(); }
  const views = { Digit1: 'plan', Digit2: '3d', Digit3: 'eye', Digit4: 'elev' }, arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (views[code]) return go(() => setView(views[code]));
  if (e.key === '?') return go(openKeys);
  const plain = { Digit0: RUNS.fit, KeyM: RUNS.dims, KeyL: RUNS.night, KeyV: RUNS.compare, KeyP: RUNS.show, BracketLeft: () => stepModel(-1), BracketRight: () => stepModel(1), Comma: () => stepMat(-1), Period: () => stepMat(1), Backslash: () => { const f = !(ui.lf && ui.rf); ui.lf = ui.rf = f; saveUi(); drawRail(); draw(); } }[code];
  if (plain) return go(plain);
  if (!it) return;
  if (arrows[code]) return go(() => change(() => { const [x, y] = arrows[code], n = e.shiftKey ? 100 : 10; it.x += x * n; it.y += y * n; F.settle(it, D.spaceOf(D.roomAt(it.x - x * n, it.y - y * n).id)); it.x = Math.round(it.x); it.y = Math.round(it.y); }));
  const one = { KeyR: RUNS.turn, KeyF: RUNS.flip, Delete: RUNS.del, Backspace: RUNS.del }[code];
  if (one) go(one);
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('show')) showing(false); });

// ---------- start ----------
layout(); drawDrawer(); draw();
$('saved').textContent = read(KEY) ? '이 브라우저에 저장됨' : '고치면 이 브라우저에 저장돼요';
try {
  G = await createScene($('view'), { mat });
  G.onDraw = overlay;
  G.sync(V(), night); G.size(); setView('3d');
  $('wait').remove();
  G.thumbs(D.CATALOG.map((c) => c.t), (t, url) => { pics[t] = url; for (const im of document.querySelectorAll(`img[data-pic="${t}"]`)) { im.src = url; im.hidden = false; } });
} catch (error) {
  console.error(error);
  $('wait').innerHTML = '3D 도구를 불러오지 못했어요.<br>인터넷 연결을 확인하고 새로고침해 주세요.';
}
