// Furniture for the 실측 도면 editor (measure-editor.html): what there is, its usual size, and how each piece is put together.
// A piece is a list of parts in mm inside its own box: x from its left, z from its back (the side that goes to the wall), y up
// from the floor. The same parts make the symbol on the plan (seen from above) and the 3D shape, so the two always agree.
// The keys of KINDS are MEASURE_ITEM_KINDS in app/lib/site-measure.ts; a test keeps the two equal.
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const hex = (v) => '#' + v.map((n) => Math.round(clamp(n, 0, 255)).toString(16).padStart(2, '0')).join('');
  // k > 0 towards white, k < 0 towards black
  const tone = (c, k) => hex(rgb(c).map((n) => (k > 0 ? n + (255 - n) * k : n * (1 + k))));
  // One part. r: corner radius seen from above, b: how far the top and bottom edges are rounded, m: 'glass' for see-through,
  // 'front' for one whose corners are rounded as seen from the front (a washing machine door).
  const P = (x, z, w, d, y, h, c, r, b, m) => ({ x, z, w, d, y, h, c, r: r || 0, b: b || 0, m });
  const legs = (w, d, h, c, s, inset) => [[inset, inset], [w - inset - s, inset], [inset, d - inset - s], [w - inset - s, d - inset - s]].map(([x, z]) => P(x, z, s, s, 0, h, c, s / 3));
  const DARK = '#3a332b', STEEL = '#b9bec1', WHITE = '#f7f6f2', STONE = '#dcd8d0', SCREEN = '#1c1d20';
  // Door fronts: n leaves on the front face, with a dark gap between them and a small handle.
  const doors = (x, w, z, y, h, n, c, handle) => Array.from({ length: n }, (_, i) => {
    const lw = w / n, a = x + i * lw;
    return [P(a + 3, z, lw - 6, 18, y + 3, h - 6, c, 2)].concat(handle === false ? [] : [P(i % 2 ? a + 26 : a + lw - 40, z + 18, 14, 16, handle === 'top' ? y + h - 190 : handle === 'low' ? y + 60 : y + h / 2 - 90, handle === 'top' || handle === 'low' ? 130 : 180, STEEL, 4)]);
  }).flat();
  const drawers = (x, w, z, y, h, n, c) => Array.from({ length: n }, (_, i) => {
    const dh = h / n, a = y + i * dh;
    return [P(x + 3, z, w - 6, 18, a + 3, dh - 6, c, 2), P(x + w / 2 - 60, z + 18, 120, 14, a + dh - 42, 12, STEEL, 4)];
  }).flat();
  const leaves = (w) => Math.max(1, Math.round(w / 500));

  const sofaSeats = (x, w, d, h, c, n, back) => {
    const cw = w / n, seat = h * 0.52, light = tone(c, 0.12);
    return Array.from({ length: n }, (_, i) => [P(x + i * cw + 4, back - 20, cw - 8, d - back + 12, seat - 150, 150, light, 45, 40), P(x + i * cw + 14, back - 60, cw - 28, 190, seat - 10, h * 0.5, light, 70, 60)]).flat();
  };
  const sofa = (n) => (w, d, h, c) => {
    const arm = clamp(w * 0.09, 110, 190), back = 210;
    return [...legs(w, d, 80, DARK, 50, 50), P(10, 10, w - 20, d - 30, 70, h * 0.3, tone(c, -0.1), 60, 20), P(arm - 40, 0, w - 2 * arm + 80, back, 70, h - 110, c, 70, 50),
      P(0, 0, arm, d - 10, 70, h * 0.7 - 70, c, 60, 45), P(w - arm, 0, arm, d - 10, 70, h * 0.7 - 70, c, 60, 45), ...sofaSeats(arm, w - 2 * arm, d, h, c, n, back),
      P(arm + 40, back + 80, 400, 130, h * 0.5, 380, tone('#c9a877', 0.05), 60, 55)];
  };
  const bed = (w, d, h, c) => {
    const pw = w > 1300 ? Math.min(680, w / 2 - 70) : Math.min(680, w - 260), two = w > 1300, wood = '#a98760', px = two ? [w / 4 - pw / 2 + 10, (w * 3) / 4 - pw / 2 - 10] : [(w - pw) / 2];
    return [P(0, 0, w, 90, 0, h, wood, 25, 20), P(15, 70, w - 30, d - 80, 70, 200, wood, 30, 10), P(35, 95, w - 70, d - 125, 260, 240, '#f5f2ec', 80, 50),
      P(12, d * 0.36, w - 24, d * 0.64 - 6, 285, 250, c, 90, 60), P(12, d * 0.3, w - 24, 300, 300, 245, tone(c, 0.45), 80, 60), ...px.map((x) => P(x, 130, pw, 420, 470, 150, '#fdfcf9', 110, 70))];
  };
  const chair = (w, d, h, c) => [...legs(w, d, h * 0.5, '#a98760', 38, 18), P(5, 25, w - 10, d - 30, h * 0.5 - 30, 75, c, 70, 32), P(20, 0, w - 40, 50, h * 0.55, h * 0.45, c, 24, 22), P(45, 12, 32, 26, h * 0.45, h * 0.2, '#a98760', 8), P(w - 77, 12, 32, 26, h * 0.45, h * 0.2, '#a98760', 8)];
  const table = (w, d, h, c) => [P(0, 0, w, d, h - 36, 36, c, 24, 8), ...legs(w, d, h - 36, tone(c, -0.12), clamp(w * 0.05, 40, 70), clamp(w * 0.05, 30, 70))];
  const base = (w, d, h, c) => [P(0, 40, w, d - 100, 0, 100, '#4a4640'), P(0, 0, w, d - 40, 100, h - 130, tone(c, -0.05)), P(0, 0, w, d, h - 30, 30, STONE, 6, 4), ...doors(0, w, d - 40, 100, h - 135, leaves(w), c, 'top')];
  const closet = (w, d, h, c) => [P(0, 0, w, d - 20, 0, h, tone(c, -0.06)), ...doors(0, w, d - 20, 40, h - 50, leaves(w), c)];
  const washer = (w, d, y, h) => { const o = Math.min(w * 0.32, h * 0.36), m = y + h * 0.42; return [P(0, 0, w, d - 20, y, h, '#f1f1ef', 24, 10), P(w / 2 - o, d - 30, o * 2, 22, m - o, o * 2, '#8d9296', o, 0, 'front'), P(w / 2 - o * 0.8, d - 16, o * 1.6, 14, m - o * 0.8, o * 1.6, '#2f3338', o * 0.8, 0, 'front'), P(30, d - 22, w - 60, 10, y + h * 0.86, h * 0.1, '#dfe1e1', 4)]; };

  // key: [name, group, [width, depth, height], colour, parts, {y: hung this high, flip: can be mirrored, plain: its colour does not change}]
  const KINDS = {
    sofa3: ['3인 소파', 'living', [2200, 920, 820], '#9a9ca0', sofa(3)],
    sofa2: ['2인 소파', 'living', [1600, 880, 820], '#8fa19a', sofa(2)],
    couch: ['카우치 소파', 'living', [2800, 1650, 820], '#a79f94', (w, d, h, c) => {
      const cw = clamp(w * 0.34, 700, 1000), md = Math.min(d, 940), arm = 170, back = 210, light = tone(c, 0.12);
      return [P(10, 10, w - 20, md - 30, 70, h * 0.3, tone(c, -0.1), 60, 20), P(w - cw, 10, cw - 10, d - 20, 70, h * 0.3, tone(c, -0.1), 60, 20), P(arm - 40, 0, w - arm + 40, back, 70, h - 110, c, 70, 50), P(0, 0, arm, md - 10, 70, h * 0.7 - 70, c, 60, 45),
        ...sofaSeats(arm, w - arm - cw, md, h, c, Math.max(1, Math.round((w - arm - cw) / 750)), back), P(w - cw + 4, back - 20, cw - 14, d - back + 10, h * 0.52 - 150, 150, light, 45, 40), P(w - cw + 14, back - 60, cw - 40, 190, h * 0.52 - 10, h * 0.5, light, 70, 60),
        P(arm + 40, back + 80, 400, 130, h * 0.5, 380, '#c9a877', 60, 55), ...legs(w, md, 80, DARK, 50, 50)];
    }, { flip: true }],
    armchair: ['1인 의자', 'living', [800, 820, 850], '#b98d5e', (w, d, h, c) => [...legs(w, d, 170, '#8a6a48', 45, 60), P(40, 60, w - 80, d - 70, 150, 170, tone(c, -0.08), 90, 40), P(60, 0, w - 120, 180, 170, h - 170, c, 90, 70), P(0, 60, 130, d - 110, 170, 400, c, 65, 55), P(w - 130, 60, 130, d - 110, 170, 400, c, 65, 55), P(120, 150, w - 240, d - 170, 290, 160, tone(c, 0.12), 70, 55)]],
    coffee: ['거실 탁자', 'living', [1100, 600, 380], '#b98d5e', table],
    coffeeround: ['둥근 탁자', 'living', [800, 800, 400], '#c9a877', (w, d, h, c) => [P(0, 0, w, d, h - 32, 32, c, w / 2, 8), P(w / 2 - 45, d / 2 - 45, 90, 90, 20, h - 50, DARK, 45), P(w * 0.22, d * 0.22, w * 0.56, d * 0.56, 0, 22, DARK, w * 0.28, 6)]],
    tvstand: ['TV장', 'living', [2000, 400, 400], '#e6ded0', (w, d, h, c) => [P(30, 40, w - 60, d - 90, 0, 60, DARK), P(0, 0, w, d - 20, 60, h - 60, c, 6), ...doors(0, w, d - 20, 70, h - 90, leaves(w), tone(c, 0.15), false)]],
    tv: ['벽걸이 TV', 'living', [1450, 70, 830], '#1c1d20', (w, d, h) => [P(w / 2 - 200, 0, 400, d - 30, h / 2 - 150, 300, '#333333'), P(0, d - 35, w, 30, 0, h, '#111214', 6), P(12, d - 6, w - 24, 6, 12, h - 24, SCREEN)], { y: 850, plain: true }],
    rug: ['러그', 'living', [2000, 1400, 12], '#d9d2c4', (w, d, h, c) => [P(0, 0, w, d, 2, h, c, 14), P(70, 70, w - 140, d - 140, 3, h, tone(c, 0.25), 10), P(110, 110, w - 220, d - 220, 4, h, c, 8)]],
    aircon: ['스탠드 에어컨', 'living', [380, 380, 1850], '#f1f0ec', (w, d, h, c) => [P(0, 0, w, d, 0, h, c, w * 0.3, 14), P(w * 0.18, d - 8, w * 0.64, 12, h * 0.6, h * 0.3, tone(c, -0.18), 4), P(w * 0.18, d - 8, w * 0.64, 12, h * 0.08, h * 0.4, tone(c, -0.07), 4)]],
    bookshelf: ['책장', 'living', [900, 300, 1900], '#caa577', (w, d, h, c) => {
      const n = Math.max(2, Math.round(h / 380)), step = (h - 30) / n, books = ['#5e7d78', '#b4553f', '#e0d3b8', '#37404a', '#c89b4a', '#8fa3ad'], out = [P(0, 0, 28, d, 0, h, c), P(w - 28, 0, 28, d, 0, h, c), P(0, 0, w, 12, 0, h, tone(c, -0.12))];
      for (let i = 0; i <= n; i++) out.push(P(0, 0, w, d, i * step, 28, c));
      for (let i = 0; i < n; i++) for (let k = 0, x = 50 + ((i * 170) % 260); k < 5 && x < w - 90; k++, x += 48) out.push(P(x, 40, 40, d - 90, i * step + 28, step * (0.62 + ((i * 3 + k) % 4) * 0.06), books[(i * 2 + k) % books.length], 2));
      return out;
    }],
    plant: ['화분', 'living', [500, 500, 1300], '#6b9362', (w, d, h, c) => {
      const at = (x, z, s, y, sh, k) => P(w * x - (w * s) / 2, d * z - (d * s) / 2, w * s, d * s, h * y, h * sh, tone(c, k), (w * s) / 2, (h * sh) / 2);
      return [P(w * 0.26, d * 0.26, w * 0.48, d * 0.48, 0, h * 0.27, '#e6dfd2', w * 0.24, 14), P(w / 2 - 16, d / 2 - 16, 32, 32, h * 0.25, h * 0.35, '#7a5b3a', 16), at(0.36, 0.42, 0.62, 0.42, 0.28, 0), at(0.64, 0.4, 0.62, 0.5, 0.27, 0.12), at(0.56, 0.66, 0.64, 0.4, 0.3, -0.12), at(0.42, 0.6, 0.56, 0.6, 0.26, 0.08), at(0.52, 0.5, 0.5, 0.74, 0.26, 0.2)];
    }],
    lamp: ['스탠드 조명', 'living', [380, 380, 1550], '#f0e2c0', (w, d, h, c) => [P(w * 0.15, d * 0.15, w * 0.7, d * 0.7, 0, 24, DARK, w * 0.35, 6), P(w / 2 - 11, d / 2 - 11, 22, 22, 20, h - 280, DARK, 11), P(0, 0, w, d, h - 290, 290, c, w / 2, 20)]],
    curtain: ['커튼', 'living', [2600, 120, 2200], '#e4ddd0', (w, d, h, c) => {
      const side = Math.min(w * 0.24, 620), n = Math.max(3, Math.round(side / 75)), fold = (x0) => Array.from({ length: n }, (_, i) => P(x0 + (i * side) / n, i % 2 ? d * 0.38 : 0, side / n + 14, d * 0.6, 20, h - 60, tone(c, i % 2 ? 0.12 : -0.05), 26));
      return [P(0, d / 2 - 15, w, 30, h - 40, 40, WHITE, 8), ...fold(0), ...fold(w - side - 14)];
    }],
    bedking: ['침대 (킹)', 'bed', [1700, 2150, 1000], '#8fa3ad', bed],
    bedqueen: ['침대 (퀸)', 'bed', [1580, 2100, 1000], '#a9b3a4', bed],
    bedsingle: ['침대 (싱글)', 'bed', [1080, 2080, 950], '#c9a27c', bed],
    nightstand: ['협탁', 'bed', [450, 400, 500], '#b98d5e', (w, d, h, c) => [...legs(w, d, 120, tone(c, -0.3), 35, 25), P(0, 0, w, d - 18, 110, h - 110, c, 10, 5), ...drawers(10, w - 20, d - 18, 125, h - 150, 2, tone(c, 0.1))]],
    closet: ['옷장', 'bed', [2400, 620, 2250], '#efe9df', closet],
    dresser: ['서랍장', 'bed', [1000, 450, 850], '#d9c6a5', (w, d, h, c) => [P(20, 30, w - 40, d - 70, 0, 60, DARK), P(0, 0, w, d - 18, 60, h - 60, c, 6), ...(w > 700 ? [...drawers(8, w / 2 - 10, d - 18, 75, h - 100, 4, tone(c, 0.14)), ...drawers(w / 2 + 2, w / 2 - 10, d - 18, 75, h - 100, 4, tone(c, 0.14))] : drawers(8, w - 16, d - 18, 75, h - 100, 4, tone(c, 0.14)))]],
    vanity: ['화장대', 'bed', [900, 450, 1400], '#efe6d6', (w, d, h, c) => [...legs(w, d, h * 0.42, '#b98d5e', 40, 25), P(0, 0, w, d - 18, h * 0.42, h * 0.11, c, 8), ...drawers(10, w - 20, d - 18, h * 0.43, h * 0.09, 1, tone(c, 0.2)), P(w / 2 - Math.min(260, w / 2), 10, Math.min(520, w), 26, h * 0.565, h * 0.435, '#b98d5e', 8), P(w / 2 - Math.min(240, w / 2 - 20), 34, Math.min(480, w - 40), 6, h * 0.58, h * 0.405, '#cfdde2', 4)]],
    desk: ['책상', 'bed', [1200, 600, 730], '#d5b98f', (w, d, h, c) => [P(0, 0, w, d, h - 30, 30, c, 10, 5), P(20, 20, 30, d - 40, 0, h - 30, WHITE), P(w - 50, 20, 30, d - 40, 0, h - 30, WHITE), P(50, 25, w - 100, 20, h - 330, 300, WHITE)]],
    chair: ['의자', 'bed', [460, 520, 850], '#5e7d78', chair],
    counter: ['하부장', 'kitchen', [1200, 620, 850], '#f2f0ea', base],
    sink: ['개수대', 'kitchen', [1200, 620, 850], '#f2f0ea', (w, d, h, c) => { const bw = Math.min(780, w - 120), x = (w - bw) / 2; return [...base(w, d, h, c), P(x, d * 0.15, bw, d * 0.71, h, 5, STEEL, 40), P(x + 25, d * 0.23, bw - 50, d * 0.59, h + 2, 5, '#7f878b', 40), P(w / 2 - 20, d * 0.09, 40, 40, h, 300, STEEL, 20, 6), P(w / 2 - 15, d * 0.1, 30, d * 0.34, h + 280, 28, STEEL, 14, 6)]; }],
    cooktop: ['가열대', 'kitchen', [900, 620, 850], '#f2f0ea', (w, d, h, c) => { const cw = Math.min(600, w - 60), x = (w - cw) / 2; return [...base(w, d, h, c), P(x, d * 0.11, cw, d * 0.8, h, 8, '#191a1c', 10), ...[[0.28, 0.3, 190], [0.72, 0.3, 160], [0.28, 0.72, 160], [0.72, 0.72, 210]].map(([a, b, s]) => P(x + cw * a - (s * cw) / 1200, d * (0.11 + 0.8 * b) - (s * cw) / 1200, (s * cw) / 600, (s * cw) / 600, h + 6, 4, '#4b4d52', s / 2))]; }],
    upper: ['상부장', 'kitchen', [1200, 340, 750], '#f2f0ea', (w, d, h, c) => [P(0, 0, w, d - 18, 0, h, tone(c, -0.05)), ...doors(0, w, d - 18, 0, h, leaves(w), c, false)], { y: 1450 }],
    tall: ['키큰장', 'kitchen', [600, 620, 2200], '#f2f0ea', closet],
    island: ['아일랜드', 'kitchen', [1600, 850, 880], '#c9c1b4', (w, d, h, c) => [P(60, 60, w - 120, d - 120, 0, 90, '#4a4640'), P(20, 20, w - 40, d - 40, 90, h - 125, c, 6), P(0, 0, w, d, h - 40, 40, STONE, 8, 5), ...doors(20, w - 40, d - 24, 100, h - 145, leaves(w), tone(c, 0.12), false)]],
    fridge: ['냉장고', 'kitchen', [910, 900, 1850], '#e4e5e4', (w, d, h, c) => [P(0, 0, w, d - 60, 20, h - 20, tone(c, -0.12), 12), ...[[0, h * 0.42, h * 0.58], [0, 20, h * 0.42 - 26]].flatMap(([, y, hh]) => [P(3, d - 60, w / 2 - 6, 56, y, hh, c, 12, 6), P(w / 2 + 3, d - 60, w / 2 - 6, 56, y, hh, c, 12, 6)])]],
    dining4: ['식탁 (4인)', 'kitchen', [1400, 800, 740], '#c39a69', table],
    dining6: ['식탁 (6인)', 'kitchen', [1800, 900, 740], '#c39a69', table],
    dininground: ['둥근 식탁', 'kitchen', [1100, 1100, 740], '#efece6', (w, d, h, c) => [P(0, 0, w, d, h - 34, 34, c, w / 2, 10), P(w / 2 - 55, d / 2 - 55, 110, 110, 20, h - 50, tone(c, -0.1), 55), P(w * 0.24, d * 0.24, w * 0.52, d * 0.52, 0, 26, tone(c, -0.1), w * 0.26, 8)]],
    stool: ['바 의자', 'kitchen', [420, 440, 950], '#3f4a4d', (w, d, h, c) => [...legs(w, d, h * 0.7, '#8a6a48', 32, 30), P(45, 50, w - 90, 26, h * 0.25, 24, '#8a6a48'), P(45, d - 72, w - 90, 26, h * 0.25, 24, '#8a6a48'), P(10, 20, w - 20, d - 30, h * 0.7 - 20, 70, c, 90, 30), P(30, 5, w - 60, 42, h * 0.76, h * 0.24, c, 20, 18)]],
    toilet: ['양변기', 'bath', [400, 700, 780], '#eeedea', (w, d, h, c) => [P(0, 0, w, 190, 370, h - 370, c, 40, 18), P(w * 0.14, 40, w * 0.72, d * 0.72, 0, 370, tone(c, -0.03), 120, 20), P(w * 0.03, 170, w * 0.94, d - 175, 300, 105, c, w * 0.45, 30), P(w * 0.05, 180, w * 0.9, d - 190, 400, 34, tone(c, -0.05), w * 0.43, 14)], { plain: true }],
    basin: ['세면대', 'bath', [650, 480, 850], '#d8c3a0', (w, d, h, c) => [P(20, 0, w - 40, d - 30, h - 450, 390, c, 8), ...doors(20, w - 40, d - 30, h - 448, 384, leaves(w), tone(c, 0.12), false), P(0, 0, w, d, h - 65, 65, '#eeedea', 24, 10), P(w * 0.16, d * 0.26, w * 0.68, d * 0.62, h - 3, 5, '#dde6e9', 90), P(w / 2 - 16, 30, 32, 32, h, 170, STEEL, 16, 4), P(w / 2 - 13, 34, 26, 140, h + 150, 24, STEEL, 13, 4)]],
    bathcab: ['거울장', 'bath', [800, 150, 700], '#cfdde2', (w, d, h, c) => [P(0, 0, w, d - 16, 0, h, '#e9e6e0'), ...doors(0, w, d - 16, 0, h, leaves(w), c, false)], { y: 1250, plain: true }],
    bathtub: ['욕조', 'bath', [1500, 720, 560], '#eeedea', (w, d, h, c) => { const t = 65; return [P(0, 0, w, t, 0, h, c, 20, 8), P(0, d - t, w, t, 0, h, c, 20, 8), P(0, 0, t, d, 0, h, c, 20, 8), P(w - t, 0, t, d, 0, h, c, 20, 8), P(30, 30, w - 60, d - 60, 0, h * 0.35, '#dfe5e7', 40), P(w - 40, d / 2 - 14, 28, 28, h, 130, STEEL, 14, 4)]; }, { plain: true }],
    shower: ['샤워 부스', 'bath', [900, 900, 2000], '#d3d8da', (w, d, h) => [P(0, 0, w, d, 0, 30, '#e7e9ea', 8), P(w / 2 - 50, d / 2 - 50, 100, 100, 28, 6, STEEL, 50), P(0, d - 12, w, 10, 30, h - 30, '#cfe6f2', 0, 0, 'glass'), P(w - 12, 0, 10, d - 12, 30, h - 30, '#cfe6f2', 0, 0, 'glass'), P(0, d - 18, w, 20, h - 24, 24, STEEL), P(w - 20, 0, 20, d, h - 24, 24, STEEL), P(w * 0.35, 25, 26, 26, 900, 1050, STEEL, 13), P(w * 0.35 - 90, 20, 206, 206, 1940, 18, STEEL, 103)], { flip: true, plain: true }],
    shoes: ['신발장', 'etc', [1200, 380, 2250], '#efe9df', closet],
    washer: ['세탁기', 'etc', [620, 680, 860], '#f1f1ef', (w, d, h) => washer(w, d, 0, h), { plain: true }],
    washtower: ['세탁기+건조기', 'etc', [620, 720, 1880], '#f1f1ef', (w, d, h) => [...washer(w, d, 0, h / 2 - 4), ...washer(w, d, h / 2 + 4, h / 2 - 4)], { plain: true }],
    storage: ['수납장', 'etc', [1200, 400, 850], '#d9c6a5', (w, d, h, c) => [P(20, 30, w - 40, d - 70, 0, 60, DARK), P(0, 0, w, d - 20, 60, h - 60, c, 6), ...doors(0, w, d - 20, 70, h - 85, leaves(w), tone(c, 0.12))]],
    block: ['상자 (직접)', 'etc', [600, 600, 700], '#c9c1b4', (w, d, h, c) => [P(0, 0, w, d, 0, h, c, 8, 4)]],
  };
  // What the pieces know about their place. free: does not turn its back to a wall. corner: starts from a corner of the room. soft: in nobody's way.
  // over, front, beside: hung over, put in front of or next to the first of these in the room. seat: a chair, set at one of these.
  // wall: rather not under a window.
  const SOFAS = ['couch', 'sofa3', 'sofa2'], BEDS = ['bedking', 'bedqueen', 'bedsingle'], UNITS = ['sink', 'cooktop', 'counter', 'fridge', 'tall'];
  const RULES = {
    armchair: { free: true, beside: SOFAS }, coffee: { free: true, front: SOFAS }, coffeeround: { free: true, front: SOFAS }, rug: { free: true, soft: true, front: SOFAS },
    tvstand: { wall: true }, tv: { over: ['tvstand', 'storage'] }, curtain: { soft: true }, plant: { free: true, corner: true, beside: ['tvstand'] }, lamp: { free: true, beside: SOFAS }, aircon: { corner: true }, bookshelf: { corner: true },
    nightstand: { beside: BEDS }, closet: { corner: true }, dresser: { corner: true }, desk: { corner: true },
    chair: { free: true, seat: ['dining4', 'dining6', 'dininground', 'desk', 'vanity'] }, stool: { free: true, seat: ['island'] },
    counter: { corner: true, beside: UNITS }, sink: { corner: true, beside: UNITS }, cooktop: { corner: true, beside: UNITS }, fridge: { corner: true, beside: UNITS }, tall: { corner: true, beside: UNITS },
    upper: { corner: true, over: ['sink', 'cooktop', 'counter'] }, island: { free: true }, dining4: { free: true }, dining6: { free: true }, dininground: { free: true },
    toilet: { corner: true }, basin: { corner: true, beside: ['toilet'] }, bathcab: { over: ['basin'] }, bathtub: { corner: true }, shower: { corner: true },
    shoes: { corner: true }, washer: { corner: true, beside: ['washer'] }, washtower: { corner: true }, block: { free: true },
  };
  const GROUPS = [['living', '거실'], ['bed', '침실'], ['kitchen', '주방'], ['bath', '욕실'], ['etc', '현관·기타']];
  const COLORS = ['#f2f0ea', '#e4ddd0', '#c9a877', '#a98760', '#6d5138', '#9a9ca0', '#5a5d62', '#26282b', '#8fa3ad', '#3d4c63', '#a9b3a4', '#5e7d78', '#c98d6b', '#b4553f'];

  const infoOf = (t) => { const k = Object.hasOwn(KINDS, t) && KINDS[t]; return k ? { name: k[0], group: k[1], size: k[2], color: k[3], y: 0, ...(k[5] || {}), ...RULES[t] } : undefined; };
  const make = (t) => { const [w, d, h] = KINDS[t][2]; return { t, x: 0, y: 0, rot: 0, w, d, h }; };
  const partsOf = (it) => KINDS[it.t][4](it.w, it.d, it.h, it.c || KINDS[it.t][3]);

  // Seen from above, in the piece's own box; the lower parts first. px: mm for one screen pixel, so lines stay thin.
  function symbol(it, px) {
    const hung = infoOf(it.t).y > 0;
    return partsOf(it).filter((p) => Math.min(p.w, p.d) > px * 1.5).sort((a, b) => a.y + a.h - b.y - b.h)
      .map((p) => `<rect x="${p.x}" y="${p.z}" width="${p.w}" height="${p.d}" rx="${p.m === 'front' ? 0 : Math.min(p.r, p.w / 2, p.d / 2)}" fill="${p.c}"${p.m === 'glass' ? ' fill-opacity=".5"' : ''} stroke="${tone(p.c, -0.42)}" stroke-width="${Math.min(px, 14)}"/>`).join('')
      + (hung ? `<rect width="${it.w}" height="${it.d}" fill="none" stroke="#3a332b" stroke-width="${Math.min(px * 1.5, 20)}" stroke-dasharray="${px * 4} ${px * 3}"/>` : '');
  }
  const place = (it) => `translate(${it.x} ${it.y}) rotate(${it.rot})${it.flip ? ' scale(-1 1)' : ''} translate(${-it.w / 2} ${-it.d / 2})`;
  // The upright box around a turned piece: [x0, y0, x1, y1] in mm on the plan.
  function boxOf(it) {
    const a = (it.rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), hw = (it.w * c + it.d * s) / 2, hd = (it.w * s + it.d * c) / 2;
    return [it.x - hw, it.y - hd, it.x + hw, it.y + hd];
  }

  // The 3D shape as triangles in metres. solid and glass: {p, n, c} lists; color(hex) gives {r, g, b}.
  function mesh(it, solid, glass, color) {
    const y0 = infoOf(it.t).y || 0, a = (it.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), f = it.flip ? -1 : 1;
    for (const q0 of partsOf(it)) {
      // A front part is built lying on its back (its height taken as depth) and then stood up.
      const up = q0.m === 'front', p = up ? { ...q0, z: 0, d: q0.h, y: q0.z, h: q0.d } : q0;
      const L = p.m === 'glass' ? glass : solid, col = color(p.c);
      const put = (x, y, z, nx, ny, nz) => {
        if (up) { [y, z] = [q0.y + q0.h - z, y]; [ny, nz] = [-nz, ny]; }
        const dx = (x - it.w / 2) * f, dz = z - it.d / 2, mx = nx * f;
        L.p.push((it.x + dx * ca - dz * sa) / 1000, (y0 + y) / 1000, (it.y + dx * sa + dz * ca) / 1000);
        L.n.push(mx * ca - nz * sa, ny, mx * sa + nz * ca);
        L.c.push(col.r, col.g, col.b);
      };
      // a mirrored piece turns its triangles inside out: they are put down the other way round
      const tri = (v1, v2, v3) => { put(...v1); if (f > 0) { put(...v2); put(...v3); } else { put(...v3); put(...v2); } };
      const b = Math.min(p.b, p.h / 2, p.w / 2, p.d / 2), r = Math.min(Math.max(p.r, b), p.w / 2, p.d / 2), seg = r < 5 ? 0 : r < 40 ? 2 : r < 120 ? 4 : 6;
      const pts = []; // around the outline: corner centre and direction
      for (const [cx, cz, q] of [[p.x + p.w - r, p.z + p.d - r, 0], [p.x + r, p.z + p.d - r, 1], [p.x + r, p.z + r, 2], [p.x + p.w - r, p.z + r, 3]]) {
        if (seg) for (let i = 0; i <= seg; i++) { const t = ((q + i / seg) * Math.PI) / 2; pts.push([cx, cz, Math.cos(t), Math.sin(t)]); }
        else { const t = (q * Math.PI) / 2; pts.push([cx, cz, Math.cos(t), Math.sin(t)], [cx, cz, Math.cos(t + Math.PI / 2), Math.sin(t + Math.PI / 2)]); }
      }
      const rr = seg ? r : 0;
      const corner = (q, i) => { // without rounding the outline is the plain rectangle
        if (seg) return [q[0], q[1]];
        const k = Math.floor(i / 2); return [k === 0 || k === 3 ? p.x + p.w : p.x, k < 2 ? p.z + p.d : p.z];
      };
      // rings from bottom to top: height, how far in, and how much the surface looks out / up
      const rings = [], bs = b > 25 ? 3 : b > 4 ? 1 : 0;
      if (bs) for (let i = 0; i <= bs; i++) { const t = (i / bs) * (Math.PI / 2); rings.push([p.y + b - b * Math.cos(t), b - b * Math.sin(t), Math.sin(t), -Math.cos(t)]); } else rings.push([p.y, 0, 1, 0]);
      if (bs) for (let i = 0; i <= bs; i++) { const t = (i / bs) * (Math.PI / 2); rings.push([p.y + p.h - b + b * Math.sin(t), b - b * Math.cos(t), Math.cos(t), Math.sin(t)]); } else rings.push([p.y + p.h, 0, 1, 0]);
      const at = (i, k) => { const q = pts[i], [h, inn, out, rise] = rings[k], [cx, cz] = corner(q, i); return [cx + q[2] * (rr - inn), h, cz + q[3] * (rr - inn), q[2] * out, rise, q[3] * out]; };
      const N = pts.length;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        for (let k = 0; k + 1 < rings.length; k++) { if (rings[k + 1][0] - rings[k][0] < 0.01) continue; const A = at(j, k), B = at(i, k), C = at(i, k + 1), D = at(j, k + 1); tri(A, B, C); tri(A, C, D); }
        if (i > 0 && i + 1 < N) { // caps as fans from the first point
          const top = rings.length - 1, flat = (v, ny) => [v[0], v[1], v[2], 0, ny, 0];
          tri(flat(at(0, top), 1), flat(at(i + 1, top), 1), flat(at(i, top), 1));
          if (!up && y0 + p.y > 60) tri(flat(at(0, 0), -1), flat(at(i, 0), -1), flat(at(i + 1, 0), -1));
        }
      }
    }
  }
  // ---------- where a piece goes ----------
  // A space as the editor hands it over, in mm on the plan: { ceil, rects: [[x0, y0, x1, y1]], walls: [{sd, a0, a1, c}], ops: [{sd, a0, a1, c, t, sill, h}] }.
  // sd is the side of the space the wall or opening is on, a0..a1 its stretch along that side and c the line of its inner face.
  const flat = (sd) => sd === 'top' || sd === 'bottom';
  const TURN = { top: 0, right: 90, bottom: 180, left: 270 }; // a piece with its back to that wall
  const spin = (it, x, z) => { const a = (it.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [it.x + x * c - z * s, it.y + x * s + z * c]; };
  const near = (a, b) => Math.abs(a - b) < 0.5;
  const round = (it) => { it.x = Math.round(it.x); it.y = Math.round(it.y); return it; };
  const inside = (space, x, y) => space.rects.some(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d);
  // Two pieces in each other's way: a rug or a curtain never is, nor is a wall cabinet above a counter.
  function clash(a, b) {
    const A = infoOf(a.t), B = infoOf(b.t);
    if (A.soft || B.soft || A.y >= B.y + b.h || B.y >= A.y + a.h) return false;
    const p = boxOf(a), q = boxOf(b);
    return p[0] < q[2] - 5 && p[2] > q[0] + 5 && p[1] < q[3] - 5 && p[3] > q[1] + 5;
  }
  function against(it, wall, at) {
    it.rot = TURN[wall.sd];
    const c = wall.c + (wall.sd === 'top' || wall.sd === 'left' ? 1 : -1) * it.d / 2;
    if (flat(wall.sd)) { it.x = at; it.y = c; } else { it.x = c; it.y = at; }
    return it;
  }
  // Out of the walls again, if it went into one. Too big for the space, it still keeps its middle there.
  function settle(it, space) {
    const { x, y } = it, was = inside(space, x, y);
    for (const sd of ['bottom', 'right', 'top', 'left']) for (const w of space.walls) {
      if (w.sd !== sd) continue;
      const b = boxOf(it), h = flat(sd);
      if ((h ? b[2] : b[3]) <= w.a0 + 1 || (h ? b[0] : b[1]) >= w.a1 - 1) continue;
      if (sd === 'top' && it.y > w.c && b[1] < w.c) it.y += w.c - b[1];
      if (sd === 'bottom' && it.y < w.c && b[3] > w.c) it.y -= b[3] - w.c;
      if (sd === 'left' && it.x > w.c && b[0] < w.c) it.x += w.c - b[0];
      if (sd === 'right' && it.x < w.c && b[2] > w.c) it.x -= b[2] - w.c;
    }
    if (was && !inside(space, it.x, it.y)) { it.x = x; it.y = y; }
    return it;
  }
  // Dragged to x, y. Close to a wall a piece with a back turns it to the wall; edges line up with walls and with other pieces within tol.
  function moveTo(it, x, y, space, others, tol) {
    it.x = x; it.y = y;
    if (!space) return round(it);
    if (!inside(space, x, y)) { // pulled into a wall or past it: still in this space
      const [q] = space.rects.map(([a, b, c, d]) => [clamp(x, a + 1, c - 1), clamp(y, b + 1, d - 1)]).sort((p, r) => Math.hypot(p[0] - x, p[1] - y) - Math.hypot(r[0] - x, r[1] - y));
      [x, y] = [it.x, it.y] = q;
    }
    if (!infoOf(it.t).free && it.rot % 90 === 0) {
      let best = null, low = Infinity;
      for (const w of space.walls) {
        const at = flat(w.sd) ? x : y, gap = (w.sd === 'top' ? y - w.c : w.sd === 'bottom' ? w.c - y : w.sd === 'left' ? x - w.c : w.c - x) - it.d / 2;
        if (at < w.a0 || at > w.a1 || gap < -it.d || gap > Math.max(150, tol)) continue;
        const score = gap - (TURN[w.sd] === it.rot ? 200 : 0); // it does not flip over near a corner
        if (score < low) { low = score; best = w; }
      }
      if (best) against(it, best, flat(best.sd) ? x : y);
    }
    settle(it, space);
    const b = boxOf(it), me = infoOf(it.t), xs = [], ys = [];
    for (const w of space.walls) if (flat(w.sd) ? b[2] > w.a0 && b[0] < w.a1 : b[3] > w.a0 && b[1] < w.a1) (flat(w.sd) ? ys : xs).push([w.c, w.c]);
    for (const o of others) {
      if (infoOf(o.t).soft || me.soft) continue;
      const q = boxOf(o);
      // lined up side by side, or centred over / under it
      if (b[3] > q[1] - 300 && b[1] < q[3] + 300) { xs.push([q[0], q[2]]); if (me.y !== infoOf(o.t).y) xs.push([o.x]); }
      if (b[2] > q[0] - 300 && b[0] < q[2] + 300) { ys.push([q[1], q[3]]); if (me.y !== infoOf(o.t).y) ys.push([o.y]); }
    }
    const pull = (lines, lo, hi, mid) => {
      let by = 0, d = tol + 0.01;
      for (const l of lines) for (const v of l.length === 1 ? [l[0] - mid] : [l[0] - lo, l[0] - hi, l[1] - lo, l[1] - hi]) if (Math.abs(v) < d) { d = Math.abs(v); by = v; }
      return by;
    };
    it.x += pull(xs, b[0], b[2], it.x); it.y += pull(ys, b[1], b[3], it.y);
    return round(settle(it, space));
  }

  // Seats around a table: x, z from its middle and the turn to add. One in front of a desk, two or three along each side of a dining table.
  function seatsOf(t, chair) {
    const n = Math.max(1, Math.round((t.w - 150) / 650)), tuck = 120, z = (t.d + chair.d) / 2 - tuck, x = (t.w + chair.d) / 2 - tuck, xs = Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * (t.w - 100));
    if (t.t === 'desk' || t.t === 'vanity') return [[0, z, 180]];
    if (t.t === 'dininground') return [[0, z, 180], [0, -z, 0], [x, 0, 90], [-x, 0, 270]];
    return [...xs.map((v) => [v, z, 180]), ...xs.map((v) => [v, -z, 0]), ...(t.t === 'island' ? [] : [[x, 0, 90], [-x, 0, 270]])];
  }
  // Give a new piece a sensible place in the space: where such a piece belongs, else along a wall, else in the open; never in a doorway.
  // False when there is no free place: it is then in the middle, to be moved by hand.
  function findPlace(it, space, others) {
    const me = infoOf(it.t), mine = others.filter((o) => inside(space, o.x, o.y)).reverse(), of = (keys) => mine.filter((o) => (keys || []).includes(o.t));
    if (me.y + it.h > space.ceil - 20) it.h = Math.max(200, space.ceil - 20 - me.y);
    // Cupboards are made to measure: never wider than the longest wall.
    if (me.corner && !me.free) it.w = Math.min(it.w, Math.max(300, Math.floor(Math.max(...space.walls.map((w) => w.a1 - w.a0)))));
    let room = 600; // kept free in front of a door
    const before = (o) => (o.sd === 'top' ? [o.a0, o.c, o.a1, o.c + room] : o.sd === 'bottom' ? [o.a0, o.c - room, o.a1, o.c] : o.sd === 'left' ? [o.c, o.a0, o.c + room, o.a1] : [o.c - room, o.a0, o.c, o.a1]);
    const doors = space.ops.filter((o) => o.t !== 'win');
    const fits = (p, skip) => {
      const b = boxOf(p), was = [p.x, p.y];
      settle(p, space);
      const moved = Math.hypot(p.x - was[0], p.y - was[1]); [p.x, p.y] = was;
      if (moved > 1 || !inside(space, p.x, p.y) || ![[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]].every(([x, y]) => inside(space, clamp(x, Math.min(x, p.x) + 2, Math.max(x, p.x) - 2), clamp(y, Math.min(y, p.y) + 2, Math.max(y, p.y) - 2)))) return false;
      if (!me.soft && doors.map(before).some((q) => b[0] < q[2] - 5 && b[2] > q[0] + 5 && b[1] < q[3] - 5 && b[3] > q[1] + 5)) return false;
      if (!me.soft && space.ops.some((o) => { // not in front of a window it would cover
        if (o.t !== 'win' || me.y + it.h <= o.sill + 50 || me.y >= o.sill + o.h) return false;
        const h = flat(o.sd), touch = near(o.sd === 'top' ? b[1] : o.sd === 'bottom' ? b[3] : o.sd === 'left' ? b[0] : b[2], o.c);
        return touch && (h ? b[0] : b[1]) < o.a1 - 5 && (h ? b[2] : b[3]) > o.a0 + 5;
      })) return false;
      return !mine.some((o) => o !== skip && clash(p, o));
    };
    const go = (x, y, rot, skip) => { const p = { ...it, x, y, rot: ((rot % 360) + 360) % 360 }; if (!fits(p, skip)) return false; Object.assign(it, p); round(it); return true; };
    const span = (w) => w.a1 - w.a0;
    if (it.t === 'curtain') { // as wide as the window and a little more
      const wins = space.ops.filter((o) => o.t === 'win').sort((a, b) => span(b) - span(a));
      const win = wins.find((o) => !mine.some((c) => c.t === 'curtain' && c.rot === TURN[o.sd] && Math.abs((flat(o.sd) ? c.x : c.y) - (o.a0 + o.a1) / 2) < 300)) || wins[0];
      if (win) { const wall = space.walls.find((w) => w.sd === win.sd && near(w.c, win.c) && w.a0 <= win.a0 + 1 && w.a1 >= win.a1 - 1) || win; it.w = Math.round(Math.min(span(win) + 400, span(wall))); against(it, win, clamp((win.a0 + win.a1) / 2, wall.a0 + it.w / 2, wall.a1 - it.w / 2)); round(it); return true; }
    }
    // over it in the middle, or with one end in line where a corner is in the way
    for (const o of of(me.over)) for (const k of [0, 1, -1]) { const [x, y] = spin(o, (k * (it.w - o.w)) / 2, (it.d - o.d) / 2); if (go(x, y, o.rot)) return true; }
    if (me.seat) for (const o of of(me.seat)) for (const [sx, sz, r] of seatsOf(o, it)) { const [x, y] = spin(o, sx, sz); if (go(x, y, o.rot + r, o)) return true; }
    for (const o of of(me.front)) for (const gap of [me.soft ? -250 : 350, 200]) { const [x, y] = spin(o, 0, (o.d + it.d) / 2 + gap); if (go(x, y, o.rot)) return true; }
    for (const o of of(me.beside)) for (const k of [1, -1]) { const [x, y] = spin(o, k * (o.w + it.w) / 2, (it.d - o.d) / 2); if (go(x, y, o.rot)) return true; }
    // Along a wall: first one without a window or door, then any, in a tight hall also close beside a door.
    if (!me.free) for (const [strict, depth] of [[true, 600], [false, 600], [false, 50]]) for (const w of [...space.walls].sort((a, b) => span(b) - span(a))) {
      room = depth;
      const lo = w.a0 + it.w / 2, hi = w.a1 - it.w / 2, spots = [];
      if (hi < lo) continue;
      for (let a = lo; a < hi; a += 100) spots.push(a);
      spots.push(hi);
      // cupboards and appliances start in a corner, a sofa or a bed in the middle of its wall
      if (!me.corner) spots.push((lo + hi) / 2);
      const mid = me.corner ? lo : (lo + hi) / 2;
      // a wall with a window comes second for a tall piece or a television, and one with a door too
      if (strict && !me.soft && space.ops.some((o) => o.sd === w.sd && near(o.c, w.c) && (o.t !== 'win' || me.wall || me.y + it.h > 1200))) continue;
      for (const a of spots.sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid))) { const p = against({ ...it }, w, a); if (go(p.x, p.y, p.rot)) return true; }
    }
    room = 600;
    const [a, b, c, d] = space.rects.reduce((p, q) => ((q[2] - q[0]) * (q[3] - q[1]) > (p[2] - p[0]) * (p[3] - p[1]) ? q : p)), cx = (a + c) / 2, cy = (b + d) / 2;
    for (const rot of [0, 90]) for (let r = 0; r <= 5000; r += 200) for (let k = 0; k < (r ? 16 : 1); k++) if (go(cx + r * Math.cos((k * Math.PI) / 8), cy + r * Math.sin((k * Math.PI) / 8), rot)) return true;
    it.x = cx; it.y = cy;
    round(settle(it, space));
    return false;
  }

  // Rooms moved, measured again or deleted between two looks at the plan ({id, x, y, w, h, growL, growT} each): their furniture goes along.
  // roomOf(it) is the id of the room a piece belongs to; without it that is the first one it stands in.
  function follow(items, before, after, roomOf) {
    const within = (r, it) => it.x >= r.x && it.x <= r.x + r.w && it.y >= r.y && it.y <= r.y + r.h;
    let changed = false;
    const out = [];
    for (const it of items) {
      const own = roomOf && roomOf(it), home = before.find((r) => (roomOf ? r.id === own : within(r, it))), now = home && after.find((r) => r.id === home.id);
      if (!home) { out.push(it); continue; }
      if (!now) { if (after.some((r) => within(r, it))) out.push(it); else changed = true; continue; }
      if (near(home.x, now.x) && near(home.y, now.y) && near(home.w, now.w) && near(home.h, now.h)) { out.push(it); continue; }
      const p = { ...it }, b = boxOf(it), side = it.rot % 180 === 0 ? 'x' : 'y';
      const axis = (k, lo, hi, h0, hw, n0, nw, grow) => {
        const start = n0 - h0, end = start + nw - hw, left = lo - h0, right = h0 + hw - hi;
        // Its two walls went the same way: along with them. Else only what stands at the wall that moved goes with it. Where a typed size
        // made the space grow to this side, its doors and windows went along (growL, growT), and so does the rest.
        let by = near(start, end) || (grow && !near(start, 0)) ? start : near(start, 0) || near(end, 0) ? 0 : start;
        if (!near(start, end) && !(it.t === 'curtain' && k === side)) { // a curtain stays at its window
          if (left <= right && left < 300) by = start; else if (right < left && right < 300) by = end;
        }
        // and a wall that would pass over it pushes it along
        if (left > -1 && right > -1 && hi - lo <= nw) by = Math.min(Math.max(by, n0 - lo), n0 + nw - hi);
        p[k] += by;
      };
      axis('x', b[0], b[2], home.x, home.w, now.x, now.w, now.growL); axis('y', b[1], b[3], home.y, home.h, now.y, now.h, now.growT);
      out.push(round(p)); changed = true;
    }
    return changed ? out : items;
  }
  // Walking through the house: is x, y closer than r to this piece? One steps over a rug and past a chair.
  function stops(it, x, y, r) {
    const me = infoOf(it.t);
    if (me.soft || me.seat || me.y > 0) return false;
    const a = (it.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = x - it.x, dy = y - it.y;
    return Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - it.w / 2), Math.max(0, Math.abs(-dx * s + dy * c) - it.d / 2)) < r;
  }

  root.WEVE_FURNITURE = { KINDS, GROUPS, COLORS, infoOf, make, partsOf, symbol, place, boxOf, mesh, clash, settle, moveTo, findPlace, follow, stops };
})(typeof window === 'undefined' ? globalThis : window);
