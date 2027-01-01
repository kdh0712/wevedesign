// 실험실 mock-up of the interior design screen (interior-design.html): its example home, models, materials and placing rules.
// Throwaway: it is here to try the interface. The real screen reads the site's own 실측 도면 and the company's own lists.
// Shapes and wall snapping come from ../m/measure-furniture.js (globalThis.WEVE_FURNITURE), which loads first.
(function (root) {
  'use strict';
  const F = root.WEVE_FURNITURE, KINDS = F.KINDS, T = 120;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const flat = (sd) => sd === 'top' || sd === 'bottom';
  const TURN = { top: 0, right: 90, bottom: 180, left: 270 };

  // ---------- the example home, in mm: spaces are their inner faces, with 120 mm walls between ----------
  const HOME = {
    ceil: 2300,
    rooms: [
      { id: 'kit', n: '주방', x: 0, y: 0, w: 4200, h: 3300, kitchen: true },
      { id: 'liv', n: '거실', x: 0, y: 3420, w: 5000, h: 4200 },
      { id: 'bed', n: '안방', x: 5120, y: 3420, w: 4120, h: 4200 },
      { id: 'room2', n: '작은방', x: 6240, y: 0, w: 3000, h: 3300 },
      { id: 'bath', n: '욕실', x: 4320, y: 0, w: 1800, h: 2200 },
      { id: 'hall', n: '복도', x: 4320, y: 2320, w: 1800, h: 980 },
    ],
    // c: middle of the wall it is in, a0..a1 its stretch along that wall
    ops: [
      { o: 'h', c: -60, a0: 1300, a1: 2800, t: 'win', sill: 1050, h: 1000 },
      { o: 'h', c: 3360, a0: 500, a1: 3700, t: 'pass', sill: 0, h: 2200 },
      { o: 'v', c: 4260, a0: 2360, a1: 3260, t: 'pass', sill: 0, h: 2200 },
      { o: 'h', c: 2260, a0: 4800, a1: 5550, t: 'door', sill: 0, h: 2100 },
      { o: 'v', c: 6180, a0: 2400, a1: 3250, t: 'door', sill: 0, h: 2100 },
      { o: 'h', c: 3360, a0: 5200, a1: 6050, t: 'door', sill: 0, h: 2100 },
      { o: 'h', c: -60, a0: 7000, a1: 8500, t: 'win', sill: 900, h: 1200 },
      { o: 'h', c: 7680, a0: 700, a1: 4300, t: 'win', sill: 0, h: 2200 },
      { o: 'h', c: 7680, a0: 6000, a1: 8400, t: 'win', sill: 600, h: 1500 },
      { o: 'v', c: -60, a0: 3620, a1: 4570, t: 'door', sill: 0, h: 2100 },
    ],
  };
  const roomOf = (id) => HOME.rooms.find((r) => r.id === id);
  const sideOf = (r, sd) => ({ sd, a0: flat(sd) ? r.x : r.y, a1: flat(sd) ? r.x + r.w : r.y + r.h, c: { top: r.y, bottom: r.y + r.h, left: r.x, right: r.x + r.w }[sd] });
  const opsOn = (r, sd) => {
    const s = sideOf(r, sd), mid = s.c + (sd === 'top' || sd === 'left' ? -T / 2 : T / 2);
    return HOME.ops.filter((o) => (o.o === 'h') === flat(sd) && Math.abs(o.c - mid) < 1 && o.a1 > s.a0 && o.a0 < s.a1)
      .map((o) => ({ sd, a0: Math.max(o.a0, s.a0), a1: Math.min(o.a1, s.a1), c: s.c, t: o.t, sill: o.sill, h: o.h, src: o }));
  };
  // What is left of [a0, a1] when the holes are taken out
  const minus = (a0, a1, holes) => {
    const out = [];
    let at = a0;
    for (const [p, q] of holes.filter(([p, q]) => q > a0 && p < a1).sort((m, n) => m[0] - n[0])) { if (p > at) out.push([at, p]); at = Math.max(at, q); }
    if (at < a1) out.push([at, a1]);
    return out;
  };
  const SIDES = ['top', 'right', 'bottom', 'left'];
  // The space as measure-furniture.js takes it. A passage is no wall to stand against.
  function spaceOf(id) {
    const r = roomOf(id), ops = SIDES.flatMap((sd) => opsOn(r, sd));
    const walls = SIDES.flatMap((sd) => { const s = sideOf(r, sd); return minus(s.a0, s.a1, ops.filter((o) => o.sd === sd && o.t === 'pass').map((o) => [o.a0, o.a1])).map(([a0, a1]) => ({ sd, a0, a1, c: s.c })); });
    return { id, ceil: HOME.ceil, rects: [[r.x, r.y, r.x + r.w, r.y + r.h]], walls, ops };
  }
  const roomAt = (x, y) => HOME.rooms.map((r) => [Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)), r]).sort((a, b) => a[0] - b[0])[0][1];

  // ---------- more models: '<kind>~<letter>' is another look of that kind ----------
  const P = (x, z, w, d, y, h, c, r, b, m) => ({ x, z, w, d, y, h, c, r: r || 0, b: b || 0, m });
  const tone = (c, k) => '#' + [1, 3, 5].map((i) => { const n = parseInt(c.slice(i, i + 2), 16); return Math.round(clamp(k > 0 ? n + (255 - n) * k : n * (1 + k), 0, 255)).toString(16).padStart(2, '0'); }).join('');
  const DARK = '#3a332b', STEEL = '#b9bec1', WOOD = '#a98760', STONE = '#dcd8d0';
  const posts = (w, d, h, c, s, i) => [[i, i], [w - i - s, i], [i, d - i - s], [w - i - s, d - i - s]].map(([x, z]) => P(x, z, s, s, 0, h, c, s / 2));
  const row = (n, f) => Array.from({ length: n }, (_, i) => f(i)).flat();
  const model = (t, n, size, parts, more) => {
    const base = F.infoOf(t.split('~')[0]), keep = {};
    for (const k of ['free', 'corner', 'soft', 'over', 'front', 'beside', 'seat', 'wall', 'y']) if (base[k]) keep[k] = base[k];
    KINDS[t] = [n, base.group, size, base.color, parts, { ...keep, ...more }];
  };
  const mattress = (w, d, c, y) => [P(20, 60, w - 40, d - 90, y, 210, '#f5f2ec', 70, 50), P(0, d * 0.34, w, d * 0.64, y + 30, 215, c, 90, 70), P(0, d * 0.29, w, 260, y + 60, 200, tone(c, 0.45), 80, 60),
    ...[w / 4, (w * 3) / 4].map((x) => P(x - w * 0.2, 110, w * 0.4, 420, y + 200, 150, '#fdfcf9', 110, 70))];
  model('sofa3~b', '낮은 모듈 소파', [2700, 1020, 660], (w, d, h, c) => {
    const arm = 230, cw = (w - arm) / 3, light = tone(c, 0.1);
    return [P(15, 15, w - 30, d - 30, 0, 70, DARK, 30), P(0, 0, w, d, 60, 170, c, 45, 25), P(0, 0, arm, d, 60, h * 0.72 - 60, c, 60, 45), P(0, 0, w, 250, 60, h - 130, c, 60, 45),
      ...row(3, (i) => [P(arm + i * cw + 4, 225, cw - 8, d - 235, 210, 190, light, 60, 55), P(arm + i * cw + 16, 60, cw - 32, 250, 380, h - 380, light, 80, 75)])];
  });
  model('sofa3~c', '원목 프레임 소파', [1950, 820, 790], (w, d, h, c) => {
    const cw = (w - 150) / 3, light = tone(c, 0.1);
    return [...posts(w, d, 600, WOOD, 52, 0), P(0, 20, 52, d - 40, 560, 42, WOOD, 20, 12), P(w - 52, 20, 52, d - 40, 560, 42, WOOD, 20, 12), P(40, 30, w - 80, 40, 210, 70, WOOD), P(40, d - 80, w - 80, 40, 210, 70, WOOD), P(40, 20, w - 80, 34, 640, 60, WOOD, 14, 10),
      ...row(3, (i) => [P(75 + i * cw + 3, 130, cw - 6, d - 180, 270, 160, light, 50, 45), P(75 + i * cw + 8, 50, cw - 16, 170, 410, h - 410, light, 60, 55)])];
  });
  model('armchair~b', '원목 라운지 의자', [700, 780, 780], (w, d, h, c) => [...posts(w, d, 540, WOOD, 42, 10), P(5, 20, 50, d - 60, 520, 34, WOOD, 20, 12), P(w - 55, 20, 50, d - 60, 520, 34, WOOD, 20, 12), P(50, 60, w - 100, d - 130, 250, 60, WOOD), P(62, 120, w - 124, d - 170, 300, 130, c, 60, 50), P(66, 40, w - 132, 150, 400, h - 400, tone(c, 0.08), 60, 55)]);
  model('coffee~b', '유리 탁자', [1200, 650, 360], (w, d, h) => [P(0, 0, w, d, h - 14, 14, '#dfe9ea', 60, 0, 'glass'), ...posts(w, d, h - 14, STEEL, 26, 70), P(90, 90, w - 180, d - 180, 110, 18, WOOD, 30, 6)]);
  model('tvstand~b', '띄운 TV장', [2400, 360, 260], (w, d, h, c) => [P(0, 0, w, d - 20, 0, h, c, 6), ...row(4, (i) => [P((i * w) / 4 + 3, d - 20, w / 4 - 6, 18, 4, h - 8, tone(c, 0.12), 2)])], { y: 260 });
  model('rug~b', '둥근 러그', [1900, 1900, 12], (w, d, h, c) => [P(0, 0, w, d, 2, h, c, w / 2), P(90, 90, w - 180, d - 180, 3, h, tone(c, 0.2), w / 2), P(150, 150, w - 300, d - 300, 4, h, c, w / 2)]);
  model('lamp~b', '둥근 조명', [360, 360, 1450], (w, d, h, c) => [P(w * 0.15, d * 0.15, w * 0.7, d * 0.7, 0, 22, DARK, w * 0.35, 6), P(w / 2 - 9, d / 2 - 9, 18, 18, 20, h - 340, DARK, 9), P(0, 0, w, d, h - w, w, c, w / 2, w / 2)]);
  model('bedqueen~b', '낮은 평상 침대', [1900, 2300, 760], (w, d, h, c) => [P(80, 120, w - 160, d - 220, 0, 110, DARK), P(0, 0, w, d, 110, 90, WOOD, 20, 8), P(0, 0, w, 50, 110, h - 110, WOOD, 10, 8), ...mattress(w - 300, d - 200, c, 200).map((p) => ({ ...p, x: p.x + 150, z: p.z + 50 }))]);
  model('bedqueen~c', '쿠션 헤드 침대', [1660, 2160, 1150], (w, d, h, c) => [...posts(w, d, 90, DARK, 50, 40), P(0, 40, w, d - 40, 80, 220, tone(c, -0.12), 50, 30), ...row(3, (i) => [P((i * w) / 3 + 3, 0, w / 3 - 6, 130, 90, h - 90, tone(c, -0.05), 50, 45)]), ...mattress(w, d - 60, c, 280).map((p) => ({ ...p, z: p.z + 50 }))]);
  model('dining4~b', '세라믹 식탁', [1600, 850, 740], (w, d, h) => [P(0, 0, w, d, h - 22, 22, STONE, 18, 6), P(60, 60, w - 120, d - 120, h - 62, 40, DARK), ...posts(w, d, h - 60, DARK, 48, 60)]);
  model('dining4~c', '타원 식탁', [1700, 920, 740], (w, d, h, c) => [P(0, 0, w, d, h - 34, 34, c, d / 2, 14), ...[0.26, 0.74].map((k) => P(w * k - 110, d / 2 - 180, 220, 360, 0, h - 34, tone(c, -0.08), 110, 10))]);
  model('chair~b', '둥근 등 의자', [520, 540, 780], (w, d, h, c) => [...posts(w, d, h * 0.55, DARK, 24, 50), P(20, 30, w - 40, d - 40, h * 0.54, 85, c, 200, 40), P(10, 0, w - 20, 110, h * 0.62, h * 0.38, c, 55, 50)]);
  model('chair~c', '원목 의자', [470, 500, 800], (w, d, h) => [...posts(w, d, h * 0.56, WOOD, 32, 15), P(5, 20, w - 10, d - 25, h * 0.55, 34, WOOD, 50, 14), P(15, 8, 32, 30, h * 0.5, h * 0.5, WOOD, 14), P(w - 47, 8, 32, 30, h * 0.5, h * 0.5, WOOD, 14), P(15, 4, w - 30, 30, h * 0.84, h * 0.16, WOOD, 14, 12)]);
  model('fridge~b', '빌트인 냉장고', [910, 700, 1850], (w, d, h, c) => [P(0, 0, w, d - 30, 0, h, '#5d6063'), ...[[40, h * 0.42 - 44], [h * 0.42, h * 0.58 - 4]].flatMap(([y, hh]) => [P(3, d - 30, w / 2 - 5, 28, y, hh, c, 4, 2), P(w / 2 + 2, d - 30, w / 2 - 5, 28, y, hh, c, 4, 2)])]);
  model('fridge~c', '1도어 두 대', [1200, 700, 1850], (w, d, h, c) => [P(0, 0, w, d - 30, 0, h, '#5d6063'), ...row(2, (i) => [P((i * w) / 2 + 3, d - 30, w / 2 - 6, 28, 40, h - 44, c, 4, 2)])]);
  const baseOf = (t) => t.split('~')[0];

  // Pieces that can stand in for each other at the same place: ◀ ▶ goes through these.
  const FAMILIES = [
    { id: 'sofa', n: '소파', kinds: ['sofa3', 'sofa3~b', 'sofa3~c', 'sofa2', 'couch'] },
    { id: 'armchair', n: '1인 의자', kinds: ['armchair', 'armchair~b'] },
    { id: 'coffee', n: '거실 탁자', kinds: ['coffee', 'coffee~b', 'coffeeround'] },
    { id: 'tvstand', n: 'TV장', kinds: ['tvstand', 'tvstand~b'] },
    { id: 'rug', n: '러그', kinds: ['rug', 'rug~b'] },
    { id: 'lamp', n: '조명', kinds: ['lamp', 'lamp~b'] },
    { id: 'bed', n: '침대', kinds: ['bedqueen', 'bedqueen~b', 'bedqueen~c', 'bedking', 'bedsingle'] },
    { id: 'dining', n: '식탁', kinds: ['dining4', 'dining4~b', 'dining4~c', 'dining6', 'dininground'] },
    { id: 'chair', n: '의자', kinds: ['chair', 'chair~b', 'chair~c'] },
    { id: 'fridge', n: '냉장고', kinds: ['fridge', 'fridge~b', 'fridge~c'] },
    { id: 'chest', n: '수납', kinds: ['storage', 'dresser'] },
    { id: 'wash', n: '세탁기', kinds: ['washer', 'washtower'] },
    { id: 'tub', n: '욕조·샤워', kinds: ['bathtub', 'shower'] },
  ];
  const familyOf = (t) => FAMILIES.find((f) => f.kinds.includes(t));

  const CAB = ['counter', 'sink', 'cooktop', 'upper', 'tall', 'island', 'closet', 'shoes', 'storage', 'dresser'];
  const FIX = ['fridge', 'washer', 'washtower', 'aircon', 'tv', 'toilet', 'basin', 'bathcab', 'bathtub', 'shower'];
  const CATALOG = Object.keys(KINDS).map((t) => ({ tab: CAB.includes(baseOf(t)) ? 'cab' : FIX.includes(baseOf(t)) ? 'fix' : 'furn', t, group: KINDS[t][1] }))
    .sort((a, b) => order(a.t) - order(b.t));
  function order(t) { const keys = Object.keys(KINDS).filter((k) => !k.includes('~')); return keys.indexOf(baseOf(t)) + (t.includes('~') ? t.charCodeAt(t.length - 1) / 1000 : 0); }

  // ---------- materials: mm is what one picture covers in the real world ----------
  const MATS = [
    { id: 'd-white', n: '무광 화이트', cat: 'door', c: '#f3f1ec', rough: 0.6 }, { id: 'd-gloss', n: '하이글로시', cat: 'door', c: '#f7f6f3', rough: 0.1 }, { id: 'd-ivory', n: '아이보리', cat: 'door', c: '#ebe2d0', rough: 0.6 },
    { id: 'd-greige', n: '그레이지', cat: 'door', c: '#c9c1b3', rough: 0.6 }, { id: 'd-gray', n: '진그레이', cat: 'door', c: '#5d6063', rough: 0.55 }, { id: 'd-navy', n: '네이비', cat: 'door', c: '#2e3a51', rough: 0.55 },
    { id: 'd-sage', n: '세이지', cat: 'door', c: '#9fad97', rough: 0.6 }, { id: 'd-oak', n: '오크', cat: 'door', c: '#d3b285', wood: ['#d3b285', '#a9824f'], mm: 900, rough: 0.6 }, { id: 'd-walnut', n: '월넛', cat: 'door', c: '#7a553c', wood: ['#7a553c', '#4f3424'], mm: 900, rough: 0.6 },
    { id: 't-snow', n: '스노우 화이트', cat: 'top', c: '#f4f3f0', speck: '#cfcac2', mm: 600, rough: 0.3 }, { id: 't-calacatta', n: '칼라카타', cat: 'top', c: '#f3f1ec', marble: ['#f3f1ec', '#9f968a'], mm: 1400, rough: 0.2 },
    { id: 't-stone', n: '그레이 스톤', cat: 'top', c: '#aeaaa3', marble: ['#aeaaa3', '#78746d'], mm: 1400, rough: 0.3 }, { id: 't-concrete', n: '콘크리트', cat: 'top', c: '#b5b1aa', speck: '#8a867f', mm: 700, rough: 0.75 },
    { id: 't-black', n: '블랙 마블', cat: 'top', c: '#2c2b2a', marble: ['#2c2b2a', '#77736d'], mm: 1400, rough: 0.18 }, { id: 't-wood', n: '원목 상판', cat: 'top', c: '#d3b285', wood: ['#d3b285', '#a9824f'], mm: 900, rough: 0.5 },
    { id: 'w-white', n: '벽지 화이트', cat: 'wall', c: '#f3f1ed', grain: 0.03, mm: 900, rough: 0.95 }, { id: 'w-ivory', n: '벽지 아이보리', cat: 'wall', c: '#efe8da', grain: 0.04, mm: 900, rough: 0.95 }, { id: 'w-gray', n: '벽지 그레이', cat: 'wall', c: '#d9d9d6', grain: 0.04, mm: 900, rough: 0.95 },
    { id: 'w-beige', n: '벽지 베이지', cat: 'wall', c: '#dfd0ba', grain: 0.04, mm: 900, rough: 0.95 }, { id: 'w-sage', n: '페인트 세이지', cat: 'wall', c: '#b9c3b0', rough: 0.9 }, { id: 'w-navy', n: '페인트 네이비', cat: 'wall', c: '#3b475c', rough: 0.9 },
    { id: 'w-marble', n: '대리석 벽', cat: 'wall', c: '#f2f0eb', marble: ['#f2f0eb', '#b4ada3'], mm: 1400, rough: 0.25 }, { id: 'w-subway', n: '화이트 타일', cat: 'wall', c: '#f5f4f0', subway: ['#f5f4f0', '#cfcac2'], mm: 600, rough: 0.18 },
    { id: 'w-tile', n: '그레이 타일', cat: 'wall', c: '#cbc8c2', tile: ['#cbc8c2', '#a29e98'], mm: 1200, rough: 0.4 }, { id: 'w-wood', n: '우드 패널', cat: 'wall', c: '#b98f62', plank: ['#b98f62', '#8a6540'], mm: 1000, rough: 0.6 },
    { id: 'f-oak', n: '강마루 오크', cat: 'floor', c: '#c9a77a', plank: ['#c9a77a', '#98744a'], mm: 1200, rough: 0.5 }, { id: 'f-grey', n: '강마루 그레이', cat: 'floor', c: '#bdb8ae', plank: ['#bdb8ae', '#8c877e'], mm: 1200, rough: 0.5 },
    { id: 'f-walnut', n: '강마루 월넛', cat: 'floor', c: '#8a654a', plank: ['#8a654a', '#5a3d2b'], mm: 1200, rough: 0.5 }, { id: 'f-marble', n: '대리석 타일', cat: 'floor', c: '#eeede9', tile: ['#eeede9', '#aaa49b'], mm: 1200, rough: 0.2 },
    { id: 'f-porcelain', n: '포세린 타일', cat: 'floor', c: '#cdcac4', tile: ['#cdcac4', '#9a978f'], mm: 1200, rough: 0.45 }, { id: 'f-terrazzo', n: '테라조', cat: 'floor', c: '#e6e2da', speck: '#8f7f6c', mm: 500, rough: 0.35 },
    { id: 'b-gray', n: '회색 천', cat: 'fabric', c: '#a3a4a4', fabric: true, mm: 260, rough: 1 }, { id: 'b-ivory', n: '아이보리 천', cat: 'fabric', c: '#e6ddcc', fabric: true, mm: 260, rough: 1 }, { id: 'b-beige', n: '베이지 천', cat: 'fabric', c: '#c6ae8d', fabric: true, mm: 260, rough: 1 },
    { id: 'b-blue', n: '블루그레이 천', cat: 'fabric', c: '#7e93a0', fabric: true, mm: 260, rough: 1 }, { id: 'b-green', n: '올리브 천', cat: 'fabric', c: '#7d8566', fabric: true, mm: 260, rough: 1 }, { id: 'b-terra', n: '테라코타 천', cat: 'fabric', c: '#b56e4f', fabric: true, mm: 260, rough: 1 },
    { id: 'b-brown', n: '브라운 가죽', cat: 'fabric', c: '#7c4f35', leather: true, mm: 500, rough: 0.42 }, { id: 'b-black', n: '블랙 가죽', cat: 'fabric', c: '#2c2a29', leather: true, mm: 500, rough: 0.38 },
    { id: 'o-oak', n: '오크 원목', cat: 'wood', c: '#c9a470', wood: ['#c9a470', '#9c7646'], mm: 800, rough: 0.5 }, { id: 'o-walnut', n: '월넛 원목', cat: 'wood', c: '#76523a', wood: ['#76523a', '#4a3122'], mm: 800, rough: 0.5 }, { id: 'o-ash', n: '애쉬 원목', cat: 'wood', c: '#e0cca8', wood: ['#e0cca8', '#bfa67c'], mm: 800, rough: 0.5 },
    { id: 'o-cherry', n: '체리 원목', cat: 'wood', c: '#a8623d', wood: ['#a8623d', '#763e24'], mm: 800, rough: 0.5 }, { id: 'o-white', n: '화이트 도장', cat: 'wood', c: '#f1efea', rough: 0.5 }, { id: 'o-black', n: '블랙 도장', cat: 'wood', c: '#2b2a29', rough: 0.5 },
  ];
  const CATS = [['door', '문짝'], ['top', '상판'], ['wall', '벽'], ['floor', '바닥'], ['fabric', '천·가죽'], ['wood', '나무']];
  const STYLES = [
    { id: 's-modern', n: '모던 화이트', door: 'd-white', top: 't-calacatta', wall: 'w-white', floor: 'f-marble' },
    { id: 's-natural', n: '내추럴 오크', door: 'd-oak', top: 't-snow', wall: 'w-ivory', floor: 'f-oak' },
    { id: 's-calm', n: '차분한 그레이', door: 'd-greige', top: 't-stone', wall: 'w-gray', floor: 'f-grey' },
    { id: 's-classic', n: '클래식 월넛', door: 'd-walnut', top: 't-black', wall: 'w-beige', floor: 'f-walnut' },
  ];

  const WOODS = [WOOD, '#b98d5e', '#8a6a48'], FABRIC = ['sofa3', 'sofa2', 'couch', 'armchair', 'chair', 'stool', 'bedking', 'bedqueen', 'bedsingle', 'rug', 'curtain'];
  const WOODEN = ['coffee', 'coffeeround', 'dining4', 'dining6', 'dininground', 'desk', 'bookshelf', 'nightstand'], FIXED = ['plant', 'lamp', 'aircon'];
  const SLOT = { fabric: '천', door: '문짝', wood: '나무', top: '상판' };
  // Which slot each part of a piece takes its material from: main follows the piece's own colour, top is a stone top, wood a wooden frame.
  function partSlots(t, w, d, h) {
    const b = baseOf(t), size = [w, d, h].every(Boolean) ? [w, d, h] : KINDS[t][2], [p, q] = ['#ff00ff', '#00ff00'].map((c) => KINDS[t][4](...size, c));
    const paint = !F.infoOf(t).plain && !FIXED.includes(b);
    return p.map((part, i) => (part.c !== q[i].c ? (paint ? 'main' : 'own') : part.c === STONE ? 'top' : WOODS.includes(part.c) ? 'wood' : 'own'));
  }
  const slotCache = new Map();
  function slotsOf(t) {
    if (!slotCache.has(t)) {
      const has = new Set(partSlots(t)), cat = FABRIC.includes(baseOf(t)) ? 'fabric' : WOODEN.includes(baseOf(t)) ? 'wood' : 'door';
      slotCache.set(t, [has.has('main') && { id: 'main', n: SLOT[cat], cat }, has.has('top') && { id: 'top', n: '상판', cat: 'top' }, has.has('wood') && { id: 'wood', n: cat === 'wood' ? '다리' : '나무', cat: 'wood' }].filter(Boolean));
    }
    return slotCache.get(t);
  }
  const PLAIN = { fabric: 'b-gray', door: 'd-white', top: 't-snow', wood: 'o-oak' };
  const matsFor = (t, want = {}) => Object.fromEntries(slotsOf(t).map((s) => [s.id, want[s.id] || PLAIN[s.cat]]));

  // ---------- placing ----------
  let made = 0;
  const uid = () => `i${Date.now().toString(36)}${(made++).toString(36)}`;
  const piece = (t, mats) => ({ id: uid(), ...F.make(t), mats: matsFor(t, mats) });
  const plainKinds = (items) => items.map((o) => ({ ...o, t: baseOf(o.t) }));
  const against = (it, sd, c, at) => { it.rot = TURN[sd]; const p = c + (sd === 'top' || sd === 'left' ? 1 : -1) * it.d / 2; if (flat(sd)) { it.x = at; it.y = p; } else { it.x = p; it.y = at; } return it; };

  // Another model at the same place: its back stays where the old one's was.
  function swap(item, t, others) {
    const [w, d, h] = KINDS[t][2], old = item.mats || {}, cats = Object.fromEntries(slotsOf(item.t).map((s) => [s.id, s.cat]));
    const keep = Object.fromEntries(slotsOf(t).filter((s) => cats[s.id] === s.cat && old[s.id]).map((s) => [s.id, old[s.id]]));
    const next = { ...item, t, w, d, h, mats: matsFor(t, keep) }, a = (item.rot * Math.PI) / 180, by = F.infoOf(t).free ? 0 : (d - item.d) / 2;
    const x = item.x - Math.sin(a) * by, y = item.y + Math.cos(a) * by;
    return F.moveTo(next, x, y, spaceOf(roomAt(item.x, item.y).id), others.filter((o) => o.id !== item.id), 0);
  }

  // A kitchen along the chosen walls: sink under the window, cooktop a step away, refrigerator at a free end, wall cabinets between the windows.
  const RUN = ['counter', 'sink', 'cooktop', 'upper', 'tall', 'fridge'];
  function cabinetRun(roomId, sides, mats) {
    const r = roomOf(roomId), D0 = KINDS.counter[2][1], U0 = KINDS.upper[2][1], out = [];
    const ends = (sd) => (flat(sd) ? ['left', 'right'] : ['top', 'bottom']);
    const segs = [], ups = [];
    sides.forEach((sd, k) => {
      const s = sideOf(r, sd), before = sides.slice(0, k), ops = opsOn(r, sd), [lo, hi] = ends(sd);
      const trim = (end, depth) => {
        if (before.includes(end)) return depth;
        // a doorway round the corner keeps its way through
        return opsOn(r, end).some((o) => o.t !== 'win' && (sd === 'top' || sd === 'left' ? o.a0 - sideOf(r, end).a0 : sideOf(r, end).a1 - o.a1) < depth + 20) ? 900 : 0;
      };
      const holes = ops.filter((o) => o.t !== 'win').map((o) => [o.a0 - 60, o.a1 + 60]), wins = ops.filter((o) => o.t === 'win').map((o) => [o.a0, o.a1]);
      const a0 = s.a0 + trim(lo, D0), a1 = s.a1 - trim(hi, D0);
      for (const [p, q] of minus(a0, a1, holes)) if (q - p >= 300) segs.push({ sd, c: s.c, a0: p, a1: q, wins: wins.filter(([m, n]) => n > p && m < q), corner: [sides.includes(lo) && p === a0, sides.includes(hi) && q === a1], put: [] });
      ups.push({ sd, c: s.c, a0: s.a0 + trim(lo, U0), a1: s.a1 - trim(hi, U0), holes: [...holes, ...wins] });
    });
    const len = (g) => g.a1 - g.a0, free = (g) => minus(g.a0, g.a1, g.put.map((p) => [p.a, p.a + p.w]));
    const put = (g, t, a, w) => g.put.push({ t, a: Math.round(a), w });
    const wet = segs.filter((g) => len(g) >= 900).sort((a, b) => (b.wins.length > 0) - (a.wins.length > 0) || len(b) - len(a))[0];
    if (wet) { const mid = wet.wins[0] ? (wet.wins[0][0] + wet.wins[0][1]) / 2 : (wet.a0 + wet.a1) / 2; put(wet, 'sink', clamp(mid - 450, wet.a0, wet.a1 - 900), 900); }
    const gaps = segs.flatMap((g) => free(g).filter(([p, q]) => q - p >= 600).map(([p, q]) => ({ g, p, q, same: g === wet }))).sort((a, b) => b.q - b.p - (a.q - a.p));
    const gap = gaps.find((v) => v.same && v.q - v.p >= 1200) || gaps[0];
    if (gap) { const from = gap.same ? (gap.p > gap.g.a0 ? gap.p + Math.min(600, gap.q - gap.p - 600) : gap.q - 600 - Math.min(600, gap.q - gap.p - 600)) : (gap.p + gap.q) / 2 - 300; put(gap.g, 'cooktop', from, 600); }
    const FW = KINDS.fridge[2][0];
    cold: for (const g of [...segs].reverse()) for (const end of [1, 0]) {
      if (g.corner[end]) continue;
      const a = end ? g.a1 - FW : g.a0;
      if (len(g) < FW || g.put.some((p) => p.a < a + FW && p.a + p.w > a) || g.wins.some(([m, n]) => m < a + FW && n > a)) continue;
      put(g, 'fridge', a, FW);
      break cold;
    }
    const add = (t, sd, c, a, w) => { const it = piece(t, mats); it.w = Math.round(w); out.push(against(it, sd, c, a + it.w / 2)); };
    for (const g of segs) {
      for (const [p, q] of free(g)) { const n = Math.ceil((q - p) / 900), w = Math.floor((q - p) / n); if (w >= 150) for (let i = 0; i < n; i++) put(g, 'counter', p + i * w, w); }
      for (const p of g.put) add(p.t, g.sd, g.c, p.a, p.w);
    }
    for (const u of ups) {
      const mine = segs.filter((g) => g.sd === u.sd), cold = mine.flatMap((g) => g.put.filter((p) => p.t === 'fridge').map((p) => [p.a, p.a + p.w]));
      // only above base cabinets, and on into the corner they leave
      const over = mine.map((g) => [Math.max(u.a0, g.a0 - (g.corner[0] ? D0 - U0 : 0)), Math.min(u.a1, g.a1 + (g.corner[1] ? D0 - U0 : 0))]);
      for (const [p, q] of over.flatMap(([m, n]) => minus(m, n, [...u.holes, ...cold]))) { const n = Math.ceil((q - p) / 900), w = Math.floor((q - p) / n); if (w >= 300) for (let i = 0; i < n; i++) add('upper', u.sd, u.c, p + i * w, w); }
    }
    return out;
  }

  // ---------- the two example designs ----------
  const styleRooms = (s) => Object.fromEntries(HOME.rooms.map((r) => [r.id, r.id === 'bath' ? { floor: 'f-porcelain', wall: 'w-tile', walls: {} } : { floor: s.floor, wall: s.wall, walls: {} }]));
  function design(id, n, s, kitchen, wants) {
    const items = kitchen(), put = (t, room, mats, x, y, rot) => {
      const it = piece(t, mats);
      if (x === undefined) F.findPlace(it, spaceOf(room), plainKinds(items)); else Object.assign(it, { x, y, rot: rot || 0 });
      items.push(it);
      return it;
    };
    wants(put);
    return { id, n, style: s.id, items, rooms: styleRooms(s) };
  }
  function sample() {
    const [, natural, , classic] = STYLES, L = roomOf('liv'), B = roomOf('bed');
    const rest = (put, m) => {
      const q = put(m.bed, 'bed', { main: m.cloth, wood: m.wood }, 0, 0);
      against(q, 'right', B.x + B.w, B.y + 2250);
      for (let i = 0; i < 2; i++) put('nightstand', 'bed', { main: m.wood });
      put('closet', 'bed', { main: m.door }); put('curtain', 'bed', { main: 'b-ivory' });
      put('bedsingle', 'room2', { main: 'b-blue', wood: m.wood }); put('desk', 'room2', { main: m.wood }); put('chair', 'room2', { main: m.seat, wood: m.wood }); put('bookshelf', 'room2', { main: m.wood });
      put('toilet', 'bath'); put('basin', 'bath', { main: m.door }); put('bathcab', 'bath'); put('shower', 'bath');
    };
    const a = design('A', 'A안', natural, () => cabinetRun('kit', ['top', 'left'], { main: 'd-white', top: 't-calacatta' }), (put) => {
      put('dining4', 'kit', { main: 'o-oak' }, 2700, 1900); for (let i = 0; i < 4; i++) put('chair', 'kit', { main: 'b-beige', wood: 'o-oak' });
      against(put('sofa3', 'liv', { main: 'b-gray' }, 0, 0), 'left', L.x, L.y + 2650);
      against(put('tvstand', 'liv', { main: 'd-oak' }, 0, 0), 'right', L.x + L.w, L.y + 2650);
      put('tv', 'liv'); put('rug', 'liv', { main: 'b-ivory' }, 2050, L.y + 2650, 90); put('coffee', 'liv', { main: 'o-oak' }, 1800, L.y + 2650, 90);
      put('curtain', 'liv', { main: 'b-ivory' }); put('plant', 'liv'); put('lamp', 'liv');
      rest(put, { bed: 'bedqueen', cloth: 'b-blue', wood: 'o-oak', door: 'd-white', seat: 'b-green' });
    });
    a.rooms.kit.walls.top = a.rooms.kit.walls.left = 'w-marble';
    const b = design('B', 'B안', classic, () => cabinetRun('kit', ['top'], { main: 'd-walnut', top: 't-black' }), (put) => {
      put('island', 'kit', { main: 'd-walnut', top: 't-calacatta' }, 2050, 1850); for (const x of [1700, 2400]) put('stool', 'kit', { main: 'b-brown', wood: 'o-walnut' }, x, 2375, 180);
      against(put('couch', 'liv', { main: 'b-beige' }, 0, 0), 'left', L.x, L.y + 2750);
      against(put('tvstand~b', 'liv', { main: 'd-walnut' }, 0, 0), 'right', L.x + L.w, L.y + 2650);
      put('tv', 'liv'); put('rug~b', 'liv', { main: 'b-gray' }, 2800, L.y + 2700, 0); put('coffeeround', 'liv', { main: 'o-walnut' }, 2750, L.y + 2700);
      put('curtain', 'liv', { main: 'b-beige' }); put('plant', 'liv');
      rest(put, { bed: 'bedqueen~c', cloth: 'b-terra', wood: 'o-walnut', door: 'd-walnut', seat: 'b-brown' });
    });
    b.rooms.kit.walls.top = 'w-subway';
    return { v: 1, cur: 'A', vars: [a, b] };
  }

  // What was stored, with everything this page cannot show left out; the sample when nothing usable is left.
  function readState(text) {
    let s;
    try { s = JSON.parse(text); } catch { return sample(); }
    if (!s || s.v !== 1 || !Array.isArray(s.vars)) return sample();
    const num = (v) => typeof v === 'number' && Number.isFinite(v), str = (v) => typeof v === 'string' && v;
    const vars = s.vars.filter((v) => v && str(v.id) && Array.isArray(v.items)).map((v) => {
      const first = styleRooms(STYLES.find((q) => q.id === v.style) || STYLES[0]), rooms = {};
      for (const r of HOME.rooms) { const q = v.rooms && v.rooms[r.id]; rooms[r.id] = q && str(q.floor) && str(q.wall) ? { floor: q.floor, wall: q.wall, walls: { ...(q.walls || {}) } } : first[r.id]; }
      const items = v.items.filter((it) => it && str(it.id) && Object.hasOwn(KINDS, it.t) && ['x', 'y', 'rot', 'w', 'd', 'h'].every((k) => num(it[k])) && it.w > 0 && it.d > 0 && it.h > 0).map((it) => ({ ...it, mats: matsFor(it.t, it.mats || {}) }));
      return { id: v.id, n: str(v.n) || v.id, style: v.style, items, rooms };
    });
    if (!vars.length) return sample();
    return { v: 1, cur: vars.some((v) => v.id === s.cur) ? s.cur : vars[0].id, vars };
  }

  root.WEVE_DESIGN = { HOME, T, SIDES, TURN, sideOf, opsOn, spaceOf, roomOf, roomAt, minus, FAMILIES, familyOf, baseOf, CATALOG, MATS, CATS, STYLES, partSlots, slotsOf, matsFor, uid, piece, plainKinds, swap, RUN, cabinetRun, sample, readState };
})(typeof window === 'undefined' ? globalThis : window);
