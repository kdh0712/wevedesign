// The 3D side of the interior design mock-up: one scene of the home and its pieces, seen from above (평면), from outside (3D),
// standing in it (눈높이) or straight at one wall (입면). Everything outside this file is in mm on the plan (x right, y down, h up).
const F = window.WEVE_FURNITURE, D = window.WEVE_DESIGN, M = 1000, HALF = D.T / 2;
const flat = (sd) => sd === 'top' || sd === 'bottom';
const INWARD = { top: [0, 1], bottom: [0, -1], left: [1, 0], right: [-1, 0] };
const lumOf = (c) => { const n = parseInt(c.slice(1, 7), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

// ---------- pictures of the materials ----------
const shade = (hex, k) => { const n = parseInt(hex.slice(1, 7), 16), f = (c) => Math.max(0, Math.min(255, Math.round(c * (1 + k)))); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const pictures = new Map();
export function pictureOf(m, done) {
  if (pictures.has(m.id)) return pictures.get(m.id);
  if (!(m.wood || m.marble || m.speck || m.plank || m.tile || m.subway || m.fabric || m.leather || m.grain || m.photo)) { pictures.set(m.id, null); return null; }
  const N = 512, cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = cv.height = N;
  let s = [...m.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const veins = (b, n, x0, y0, w) => {
    g.strokeStyle = b;
    for (let i = 0; i < n; i++) {
      g.globalAlpha = 0.1 + r() * 0.34; g.lineWidth = 0.4 + r() * 2;
      let x = x0 + r() * w, y = y0 - 20;
      g.beginPath(); g.moveTo(x, y);
      while (y < y0 + w + 20) { const nx = x + (r() - 0.42) * w * 0.18, ny = y + w * (0.04 + r() * 0.1); g.quadraticCurveTo(x + (r() - 0.5) * w * 0.14, (y + ny) / 2, nx, ny); x = nx; y = ny; }
      g.stroke();
    }
    g.globalAlpha = 1;
  };
  const grain = (x0, w, b, n) => {
    g.strokeStyle = b;
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * w, amp = 2 + r() * 6, k = 1 + Math.floor(r() * 2), ph = r() * 6;
      g.globalAlpha = 0.05 + r() * 0.2; g.lineWidth = 0.5 + r() * 2; g.beginPath();
      for (let y = 0; y <= N; y += 8) { const q = (y / N) * Math.PI * 2, xx = x + Math.sin(q * k + ph) * amp + Math.sin(q * 4 + ph * 2) * amp * 0.25; if (y) g.lineTo(xx, y); else g.moveTo(xx, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
  };
  const dots = (c, n, size) => { g.fillStyle = c; for (let i = 0; i < n; i++) { g.globalAlpha = r() * 0.5; const d = size * (0.4 + r()); g.fillRect(r() * N, r() * N, d, d); } g.globalAlpha = 1; };
  const clip = (x, y, w, h, f) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); f(); g.restore(); };
  g.fillStyle = m.c; g.fillRect(0, 0, N, N);
  if (m.photo) { const im = new Image(); im.onload = () => { g.drawImage(im, 0, 0, N, N); done && done(m.id); }; im.src = m.photo; }
  else if (m.wood) { g.fillStyle = m.wood[0]; g.fillRect(0, 0, N, N); grain(0, N, m.wood[1], 110); }
  else if (m.marble) veins(m.marble[1], 7, 0, 0, N);
  else if (m.plank) {
    const w = N / 8;
    for (let i = 0; i < 8; i++) {
      g.fillStyle = shade(m.plank[0], (r() - 0.5) * 0.15); g.fillRect(i * w, 0, w, N);
      clip(i * w, 0, w, N, () => grain(i * w, w, m.plank[1], 14));
      g.fillStyle = 'rgba(40,25,10,.3)'; g.fillRect(i * w, r() * N, w, 1.5); g.fillRect(i * w, 0, 1.5, N);
    }
  } else if (m.tile) {
    const w = N / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { g.fillStyle = shade(m.tile[0], (r() - 0.5) * 0.05); g.fillRect(i * w, j * w, w, w); clip(i * w, j * w, w, w, () => veins(m.tile[1], 4, i * w, j * w, w)); }
    g.fillStyle = 'rgba(120,112,100,.5)';
    for (let k = 0; k <= 2; k++) { g.fillRect(k * w - 1, 0, 2, N); g.fillRect(0, k * w - 1, N, 2); }
  } else if (m.subway) {
    const h = N / 8, w = N / 4;
    for (let j = 0; j < 8; j++) for (let i = -1; i < 5; i++) { g.fillStyle = shade(m.subway[0], (r() - 0.5) * 0.05); g.fillRect(i * w + (j % 2 ? w / 2 : 0), j * h, w, h); }
    g.fillStyle = m.subway[1];
    for (let j = 0; j < 8; j++) { g.fillRect(0, j * h - 1.5, N, 3); for (let i = -1; i < 5; i++) g.fillRect(i * w + (j % 2 ? w / 2 : 0) - 1.5, j * h, 3, h); }
  } else if (m.fabric) {
    const p = 8;
    for (let y = 0; y < N; y += p) for (let x = 0; x < N; x += p) {
      const over = (x / p + y / p) % 2; g.fillStyle = shade(m.c, (over ? 0.05 : -0.1) + (r() - 0.5) * 0.14); g.fillRect(x, y, p, p);
      g.fillStyle = 'rgba(0,0,0,.10)'; if (over) g.fillRect(x, y + p - 1.5, p, 1.5); else g.fillRect(x + p - 1.5, y, 1.5, p);
    }
  } else if (m.leather) { dots(shade(m.c, -0.5), 5200, 3); dots(shade(m.c, 0.5), 4200, 2.4); }
  else if (m.grain) { dots('#000', 9000, 1.6); g.globalAlpha = 1 - m.grain * 6; g.fillStyle = m.c; g.fillRect(0, 0, N, N); g.globalAlpha = 1; }
  if (m.speck) dots(m.speck, 2600, 2);
  pictures.set(m.id, cv);
  return cv;
}
const swatches = new Map();
// The same picture as a CSS background; a photo is its own.
export function swatchOf(m) {
  if (m.photo) return `background-image:url(${m.photo})`;
  if (!swatches.has(m.id)) { const cv = pictureOf(m); swatches.set(m.id, cv ? `background-image:url(${cv.toDataURL('image/jpeg', 0.8)})` : `background-color:${m.c}`); }
  return swatches.get(m.id);
}

export async function createScene(host, opt) {
  const [THREE, oc, re, ec, rp, gt, op, ra] = await Promise.all([
    import('three'), import('three/addons/controls/OrbitControls.js'), import('three/addons/environments/RoomEnvironment.js'), import('three/addons/postprocessing/EffectComposer.js'),
    import('three/addons/postprocessing/RenderPass.js'), import('three/addons/postprocessing/GTAOPass.js'), import('three/addons/postprocessing/OutputPass.js'), import('three/addons/lights/RectAreaLightUniformsLib.js'),
  ]);
  ra.RectAreaLightUniformsLib.init();
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }), pr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pr);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.prepend(renderer.domElement);
  const scene = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
  scene.background = new THREE.Color('#e9e7e3');
  scene.environment = pm.fromScene(new re.RoomEnvironment(), 0.04).texture;
  const hemi = new THREE.HemisphereLight(0xffffff, 0xcdbda5, 0.36), sun = new THREE.DirectionalLight(0xfff8ef, 1.75);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0003;
  sun.shadow.normalBias = 0.025;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 40 });
  sun.target.position.set(4.6, 0, 3.8);
  const shell = new THREE.Group(), stuff = new THREE.Group(), lamps = new THREE.Group();
  scene.add(hemi, sun, sun.target, shell, stuff, lamps);

  const persp = new THREE.PerspectiveCamera(42, 1, 0.05, 80), ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 60);
  const orbit = new oc.OrbitControls(persp, renderer.domElement), slide = new oc.OrbitControls(ortho, renderer.domElement);
  orbit.maxPolarAngle = Math.PI * 0.49; orbit.minDistance = 1; orbit.maxDistance = 30;
  slide.enableRotate = false; slide.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
  slide.minZoom = 0.4; slide.maxZoom = 8;
  for (const c of [orbit, slide]) c.addEventListener('change', () => api.draw());

  const composer = new ec.EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
  composer.setPixelRatio(pr);
  const base = new rp.RenderPass(scene, persp), ao = new gt.GTAOPass(scene, persp, 1, 1);
  ao.blendIntensity = 0.85;
  ao.updateGtaoMaterial({ radius: 0.32, distanceExponent: 1.5, thickness: 1, scale: 1.1, samples: 16, distanceFallOff: 1 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
  composer.addPass(base); composer.addPass(ao); composer.addPass(new op.OutputPass());

  // ---------- materials ----------
  const cache = new Map(), keep = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  const plain = (c, rough = 0.8, metal = 0, more = {}) => keep(`p${c}${rough}${metal}${JSON.stringify(more)}`, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: rough, metalness: metal, ...more }));
  const loaded = (id) => { for (const [k, m] of cache) if (k.startsWith(`m${id}|`) && m.map) m.map.needsUpdate = true; api.draw(); };
  function matOf(id, tinted) {
    const m = opt.mat(id);
    return keep(`m${m.id}|${tinted ? 1 : 0}`, () => {
      const cv = pictureOf(m, loaded), o = { roughness: m.rough ?? 0.6, vertexColors: !!tinted };
      if (!cv) return new THREE.MeshStandardMaterial({ ...o, color: new THREE.Color(m.c) });
      const tx = new THREE.CanvasTexture(cv);
      tx.colorSpace = THREE.SRGBColorSpace; tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.setScalar(M / (m.mm || 600)); tx.anisotropy = 8;
      if (m.fabric || m.leather) Object.assign(o, { bumpMap: tx, bumpScale: m.fabric ? 1.6 : 0.8 });
      return new THREE.MeshStandardMaterial({ ...o, map: tx });
    });
  }
  const glass = plain('#dcebf2', 0.03, 0, { transparent: true, opacity: 0.2, depthWrite: false });
  const own = keep('own', () => new THREE.MeshStandardMaterial({ roughness: 0.62, vertexColors: true })), steel = plain('#c9cdd0', 0.28, 0.85), dark = plain('#17181a', 0.12);
  const core = new THREE.MeshStandardMaterial({ color: '#f1eee8', roughness: 0.95 });
  const frame = plain('#f4f3f0', 0.45), leafMat = plain('#e9e3d9', 0.5), trim = plain('#f5f3ef', 0.6), ceilMat = plain('#f8f7f4', 0.96);

  // ---------- the home ----------
  // A flat piece with its picture in real size: corner o, sides a and b in metres, facing n.
  function sheet(o, a, b, n, mat, u0 = 0, v0 = 0) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), O = new THREE.Vector3(...o), la = A.length(), lb = B.length();
    const pts = [O, O.clone().add(A), O.clone().add(A).add(B), O.clone().add(B)], uv = [[u0, v0], [u0 + la, v0], [u0 + la, v0 + lb], [u0, v0 + lb]];
    const g = new THREE.BufferGeometry(), idx = A.clone().cross(B).dot(new THREE.Vector3(...n)) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => p.toArray()), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([n, n, n, n].flat(), 3));
    g.setIndex(idx);
    const me = new THREE.Mesh(g, mat);
    me.receiveShadow = true;
    return me;
  }
  let sides = [], holes = [], ceilings = [], floors = [], looks = '';
  function buildHome(rooms, night) {
    const now = JSON.stringify([rooms, night]);
    if (now === looks) return;
    looks = now;
    shell.traverse((o) => o.geometry && o.geometry.dispose());
    shell.clear(); lamps.clear();
    sides = []; holes = []; ceilings = []; floors = [];
    const H = D.HOME.ceil;
    for (const r of D.HOME.rooms) {
      const look = rooms[r.id];
      const fl = sheet([(r.x - HALF) / M, 0, (r.y - HALF) / M], [(r.w + D.T) / M, 0, 0], [0, 0, (r.h + D.T) / M], [0, 1, 0], matOf(look.floor));
      fl.userData = { floor: true, room: r.id };
      floors.push(fl); shell.add(fl);
      const cl = new THREE.Mesh(new THREE.BoxGeometry((r.w + D.T) / M, 0.05, (r.h + D.T) / M), ceilMat);
      cl.position.set((r.x + r.w / 2) / M, H / M + 0.026, (r.y + r.h / 2) / M);
      cl.castShadow = true; cl.receiveShadow = true;
      ceilings.push(cl); shell.add(cl);
      // downlights, lit in the evening
      const nx = Math.max(1, Math.round(r.w / 1700)), ny = Math.max(1, Math.round(r.h / 1700)), lit = plain('#fff6e8', 0.5, 0, { emissive: new THREE.Color(night ? '#ffe6c2' : '#fff8ee'), emissiveIntensity: night ? 3 : 0.5 });
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const d = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.008, 20), lit);
        d.position.set((((i + 0.5) / nx - 0.5) * r.w) / M, -0.028, (((j + 0.5) / ny - 0.5) * r.h) / M);
        cl.add(d);
      }
      if (night) { const p = new THREE.PointLight('#ffe5c6', (r.w * r.h) / 1e6 * 0.62 + 1.6, 9, 1.7); p.position.set((r.x + r.w / 2) / M, 1.95, (r.y + r.h / 2) / M); lamps.add(p); }
      for (const sd of D.SIDES) {
        const s = D.sideOf(r, sd), ops = D.opsOn(r, sd), [nx0, nz0] = INWARD[sd], g = new THREE.Group(), fin = matOf(look.walls[sd] || look.wall);
        const near = D.HOME.rooms.some((q) => q !== r && q.x < (flat(sd) ? s.a1 : s.c + 200) && q.x + q.w > (flat(sd) ? s.a0 : s.c - 200) && q.y < (flat(sd) ? s.c + 200 : s.a1) && q.y + q.h > (flat(sd) ? s.c - 200 : s.a0));
        const th = near ? HALF : D.T, at = (a, off) => (flat(sd) ? [a, s.c - nz0 * off] : [s.c - nx0 * off, a]);
        const slab = (a0, a1, y0, y1, head) => {
          if (a1 - a0 < 1 || y1 - y0 < 1) return;
          const e0 = a0 === s.a0 ? a0 - D.T : a0, e1 = a1 === s.a1 ? a1 + D.T : a1, [cx, cz] = at((e0 + e1) / 2, th / 2), L = (e1 - e0) / M, W = th / M;
          const b = new THREE.Mesh(new THREE.BoxGeometry(flat(sd) ? L : W, (y1 - y0) / M, flat(sd) ? W : L), core);
          b.position.set(cx / M, (y0 + y1) / 2 / M, cz / M);
          b.castShadow = true; b.receiveShadow = true; b.userData = { head, core: true };
          const [fx, fz] = at(a0, -1), face = sheet([fx / M, y0 / M, fz / M], flat(sd) ? [(a1 - a0) / M, 0, 0] : [0, 0, (a1 - a0) / M], [0, (y1 - y0) / M, 0], [nx0, 0, nz0], fin, (a0 - s.a0) / M, y0 / M);
          face.userData = { wall: sd, room: r.id, head };
          g.add(b, face);
          if (!head && y0 === 0 && r.id !== 'bath') {
            const [bx, bz] = at((a0 + a1) / 2, -7), sk = new THREE.Mesh(new THREE.BoxGeometry(flat(sd) ? (a1 - a0) / M : 0.012, 0.07, flat(sd) ? 0.012 : (a1 - a0) / M), trim);
            sk.position.set(bx / M, 0.035, bz / M); sk.receiveShadow = true; g.add(sk);
          }
        };
        for (const [a, b] of D.minus(s.a0, s.a1, ops.map((o) => [o.a0, o.a1]))) slab(a, b, 0, H);
        for (const o of ops) { slab(o.a0, o.a1, 0, o.sill); slab(o.a0, o.a1, o.sill + o.h, H, true); }
        g.userData = { room: r.id, sd, c: s.c, n: [nx0, nz0], box: new THREE.Box3().setFromObject(g) };
        sides.push(g); shell.add(g);
      }
    }
    // windows, door frames and leaves: seen as long as one of their walls is
    for (const o of D.HOME.ops) {
      const g = new THREE.Group(), h = o.o === 'h', L = o.a1 - o.a0, mid = (o.a0 + o.a1) / 2;
      const bar = (a, y, la, ly, lt, mat, off = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry((h ? la : lt) / M, ly / M, (h ? lt : la) / M), mat); b.position.set((h ? a : o.c + off) / M, y / M, (h ? o.c + off : a) / M); b.receiveShadow = mat !== glass; b.castShadow = mat !== glass; g.add(b); return b; };
      const top = o.sill + o.h, t = o.t === 'win' ? 90 : D.T + 16, j = 45;
      if (o.t !== 'pass') {
        bar(o.a0 + j / 2, (o.sill + top) / 2, j, o.h, t, frame); bar(o.a1 - j / 2, (o.sill + top) / 2, j, o.h, t, frame); bar(mid, top - j / 2, L, j, t, frame).userData.head = true;
      }
      if (o.t === 'win') {
        bar(mid, o.sill + j / 2, L, j, t, frame);
        const n = Math.max(2, Math.round(L / 1300));
        for (let i = 1; i < n; i++) bar(o.a0 + (L * i) / n, (o.sill + top) / 2, 50, o.h - j, 60, frame);
        bar(mid, (o.sill + top) / 2, L - j, o.h - j, 8, glass);
        if (!night) { // the sky comes in
          const [nx0, nz0] = h ? [0, o.c < 3000 ? 1 : -1] : [o.c < 3000 ? 1 : -1, 0], l = new THREE.RectAreaLight('#eaf3ff', 2.6, L / M, o.h / M);
          l.position.set((h ? mid : o.c) / M + nx0 * 0.12, (o.sill + top) / 2 / M, (h ? o.c : mid) / M + nz0 * 0.12);
          l.lookAt(l.position.x + nx0, l.position.y, l.position.z + nz0);
          lamps.add(l);
        }
      }
      if (o.t === 'door') { bar(mid, (top - j) / 2, L - 2 * j, top - j, 40, leafMat); for (const k of [-1, 1]) bar(o.a1 - 110, 1000, 110, 18, 18, steel, k * 48); }
      g.userData.walls = sides.filter((s) => D.opsOn(D.roomOf(s.userData.room), s.userData.sd).some((p) => p.src === o));
      holes.push(g); shell.add(g);
    }
  }

  // ---------- the pieces ----------
  const shapes = new Map();
  const METAL = ['#b9bec1', '#7f878b'], SHINY = ['#191a1c', '#1c1d20', '#111214'];
  function shapeOf(it) {
    const key = [it.t, it.w, it.d, it.h, it.flip ? 1 : 0].join('|');
    if (shapes.has(key)) return shapes.get(key);
    const slots = D.partSlots(it.t, it.w, it.d, it.h), parts = F.partsOf({ ...it, c: undefined }), list = () => ({ p: [], n: [], c: [] }), solid = list(), clear = list(), marks = [], own0 = F.infoOf(it.t).color;
    F.mesh({ t: it.t, w: it.w, d: it.d, h: it.h, flip: it.flip, x: 0, y: 0, rot: 0 }, solid, clear, () => { marks.push([solid.p.length, clear.p.length]); return { r: 1, g: 1, b: 1 }; });
    marks.push([solid.p.length, clear.p.length]);
    const out = {}, tint = new THREE.Color();
    parts.forEach((p, i) => {
      for (const [k, src] of [[0, solid], [1, clear]]) {
        const from = marks[i][k], to = marks[i + 1][k];
        if (to <= from) continue;
        const slot = k ? 'glass' : slots[i] !== 'own' ? slots[i] : METAL.includes(p.c) ? 'steel' : SHINY.includes(p.c) ? 'dark' : 'own', o = (out[slot] = out[slot] || { p: [], n: [], c: [], uv: [] });
        if (slot === 'own') tint.set(p.c); else tint.setScalar(slot === 'main' ? Math.max(0.55, Math.min(1.5, lumOf(p.c) / Math.max(0.05, lumOf(own0)))) : 1);
        const lying = p.w > p.h * 2.5;
        for (let j = from; j < to; j += 3) {
          const [x, y, z] = [src.p[j], src.p[j + 1], src.p[j + 2]], [nx, ny, nz] = [src.n[j], src.n[j + 1], src.n[j + 2]], ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
          o.p.push(x, y, z); o.n.push(nx, ny, nz); o.c.push(tint.r, tint.g, tint.b);
          // the picture runs along the long way of a top and up a front, or along a rail
          if (ay >= ax && ay >= az) { if (p.w >= p.d) o.uv.push(z, x); else o.uv.push(x, z); } else if (ax > az) o.uv.push(z, y); else if (lying && slot === 'wood') o.uv.push(y, x); else o.uv.push(x, y);
        }
      }
    });
    const geo = Object.entries(out).map(([slot, o]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
      return [slot, g];
    });
    shapes.set(key, geo);
    if (shapes.size > 400) shapes.delete(shapes.keys().next().value);
    return geo;
  }
  const skin = (it, slot) => (slot === 'glass' ? glass : slot === 'steel' ? steel : slot === 'dark' ? dark : slot === 'own' ? own : matOf(it.mats[slot], true));
  function dress(g, it) {
    g.clear();
    for (const [slot, geo] of shapeOf(it)) {
      const me = new THREE.Mesh(geo, skin(it, slot));
      me.castShadow = slot !== 'glass'; me.receiveShadow = true; me.userData = { item: it.id, slot }; g.add(me);
      // straight on, light shows no joints: doors get their lines as in a wall drawing
      if (slot === 'main' && D.slotsOf(it.t).some((s) => s.cat === 'door')) { geo.userData.ink = geo.userData.ink || new THREE.EdgesGeometry(geo, 40); const l = new THREE.LineSegments(geo.userData.ink, ink); l.visible = false; l.userData = { ink: true }; l.raycast = () => {}; g.add(l); }
    }
  }
  const ink = new THREE.LineBasicMaterial({ color: '#4a3b2a', transparent: true, opacity: 0.55 });
  const groups = new Map();
  function sync(v, night) {
    buildHome(v.rooms, night);
    const live = new Set();
    for (const it of v.items) {
      live.add(it.id);
      let g = groups.get(it.id);
      if (!g) { g = new THREE.Group(); groups.set(it.id, g); stuff.add(g); }
      const sig = JSON.stringify([it.t, it.w, it.d, it.h, it.flip, it.mats]);
      if (g.userData.sig !== sig) { dress(g, it); g.userData.sig = sig; }
      g.position.set(it.x / M, 0, it.y / M);
      g.rotation.y = (-it.rot * Math.PI) / 180;
      g.userData.it = it;
    }
    for (const [id, g] of groups) if (!live.has(id)) { stuff.remove(g); groups.delete(id); }
    api.night = night;
    light();
  }

  // ---------- looking ----------
  let view = '3d', room = null, side = 'top', yaw = 0, pitch = 0, selected = null;
  const camera = () => (view === 'plan' || view === 'elev' ? ortho : persp);
  function light() {
    const n = api.night, eye = view === 'eye';
    sun.intensity = n ? 0 : eye ? 3 : view === 'plan' || view === 'elev' ? 1.15 : 1.6;
    sun.position.set(...(eye ? [1.2, 7.4, 15] : view === 'plan' ? [3, 14, 6] : view === 'elev' ? [4.6 - INWARD[side][0] * -4, 9, 3.8 - INWARD[side][1] * -8] : [0.5, 13, 9.5]));
    hemi.intensity = n ? 0.1 : eye ? 0.7 : view === '3d' ? 0.5 : 0.75;
    scene.environmentIntensity = n ? 0.1 : eye ? 0.62 : view === '3d' ? 0.44 : 0.5;
    renderer.toneMappingExposure = n ? 1.15 : eye ? 1 : 0.86;
    scene.background.set(n ? (view === 'plan' || view === 'elev' ? '#e9e7e3' : '#1b1c20') : eye ? '#dbe8f3' : view === 'elev' ? '#f4f1ea' : '#e9e7e3');
    core.color.set(view === 'plan' ? '#57504a' : '#f1eee8');
    for (const l of lamps.children) if (l.isRectAreaLight) l.visible = view !== 'plan';
  }
  const hits = (p, q, b) => {
    let t0 = 0, t1 = 1;
    for (const ax of ['x', 'y', 'z']) {
      const d = q[ax] - p[ax], lo = b.min[ax] + 0.003, hi = b.max[ax] - 0.003;
      if (Math.abs(d) < 1e-9) { if (p[ax] < lo || p[ax] > hi) return false; } else { let a = (lo - p[ax]) / d, c = (hi - p[ax]) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) return false; }
    }
    return true;
  };
  // Walls one looks at from behind, or that stand before the room one is working in, are left out, and what hangs on them too.
  function cull() {
    const c = camera().position, r = room && D.roomOf(room), eye = view === 'eye', plan = view === 'plan', elev = view === 'elev';
    const focus = r && view === '3d' ? [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88], [0.5, 0.5]].map(([a, b]) => new THREE.Vector3((r.x + r.w * a) / M, 0.5, (r.y + r.h * b) / M)) : [];
    for (const g of sides) {
      const { sd, n, c: line, room: of } = g.userData, before = flat(sd) ? (c.z * M - line) * n[1] : (c.x * M - line) * n[0];
      g.visible = plan || eye || (elev ? of === room && sd === side : before > 0 && !focus.some((p) => hits(c, p, g.userData.box)));
      for (const m of g.children) { if (m.userData.head) m.visible = !plan; if (m.userData.core) m.castShadow = eye; }
    }
    for (const g of holes) { g.visible = g.userData.walls.some((s) => s.visible); for (const m of g.children) if (m.userData.head) m.visible = !plan; }
    for (const m of ceilings) m.visible = eye;
    for (const f of floors) f.visible = !elev;
    for (const g of stuff.children) {
      const it = g.userData.it, me = F.infoOf(it.t), hung = me.y > 0;
      for (const l of g.children) if (l.userData.ink) l.visible = elev;
      if (plan) g.visible = !hung;
      else if (elev) { const s = D.sideOf(D.roomOf(room), side), b = F.boxOf(it), gap = side === 'top' ? b[1] - s.c : side === 'bottom' ? s.c - b[3] : side === 'left' ? b[0] - s.c : s.c - b[2]; g.visible = D.roomAt(it.x, it.y).id === room && gap < (F.infoOf(it.t).free ? 500 : 900) && gap > -50; }
      else if (eye || it.id === selected || !(hung || (me.corner && !me.free) || D.baseOf(it.t) === 'curtain')) g.visible = true;
      else { const b = F.boxOf(it), of = D.roomAt(it.x, it.y).id, sd = D.SIDES.find((q) => D.TURN[q] === ((it.rot % 360) + 360) % 360), w = sd && sides.find((s) => s.userData.room === of && s.userData.sd === sd); g.visible = !w || w.visible || Math.abs({ top: b[1], bottom: b[3], left: b[0], right: b[2] }[sd] - w.userData.c) > 60; }
    }
  }
  let asked = 0, slow = 0, last = 0, unseen = false;
  const api = {
    THREE, night: false, el: renderer.domElement, sync,
    onDraw: () => {},
    draw() { if (!asked) asked = requestAnimationFrame(() => { asked = 0; api.now(); }); },
    now() {
      const t = performance.now();
      // a PC that cannot keep up while the view moves goes without the corner shading until it rests
      if (t - last < 400) slow = slow * 0.8 + (t - last) * 0.2; else slow = 0;
      last = t;
      const cam = camera();
      base.camera = cam;
      ao.enabled = cam === persp && !(slow > 55);
      if (slow > 55) { clearTimeout(api.rest); api.rest = setTimeout(() => { slow = 0; api.draw(); }, 260); }
      cull();
      composer.render();
      api.onDraw();
    },
    size() {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h); composer.setSize(w, h);
      persp.aspect = w / h;
      const k = (ortho.top - ortho.bottom) / 2; ortho.left = (-k * w) / h; ortho.right = (k * w) / h;
      persp.updateProjectionMatrix(); ortho.updateProjectionMatrix(); composer.setSize(w, h);
      if (unseen) api.look(view, room, side);
      api.now();
    },
    select(id) { selected = id; },
    // view: 'plan' | '3d' | 'eye' | 'elev'. of: the room one works in, null for the whole home.
    look(v, of, sd) {
      view = v; room = of; side = sd || side;
      // opened in a hidden tab or frame: there is no shape to fit the picture to until it shows
      unseen = !host.clientWidth || !host.clientHeight;
      if (unseen) return;
      const r = of ? D.roomOf(of) : { x: -120, y: -120, w: 9480, h: 7860 }, cx = (r.x + r.w / 2) / M, cz = (r.y + r.h / 2) / M, asp = host.clientWidth / (host.clientHeight || 1);
      orbit.enabled = v === '3d'; slide.enabled = v === 'plan' || v === 'elev';
      if (v === 'plan' || v === 'elev') {
        const [nx, nz] = INWARD[side], W = v === 'plan' ? r.w : flat(side) ? r.w : r.h, H = v === 'plan' ? r.h : D.HOME.ceil, k = Math.max((H / M) * 0.5 + (v === 'plan' ? 0.75 : 0.45), ((W / M) * 0.5 + 0.55) / asp);
        ortho.zoom = 1; ortho.top = k; ortho.bottom = -k; ortho.left = -k * asp; ortho.right = k * asp;
        if (v === 'plan') { ortho.up.set(0, 0, -1); ortho.position.set(cx, 20, cz); slide.target.set(cx, 0, cz); ortho.far = 60; }
        else { const dep = (flat(side) ? r.h : r.w) / 2 / M - 0.005; ortho.up.set(0, 1, 0); ortho.position.set(cx + nx * dep, H / 2 / M, cz + nz * dep); slide.target.set(cx - nx * dep, H / 2 / M, cz - nz * dep); ortho.far = 60; }
        slide.screenSpacePanning = true;
        ortho.lookAt(slide.target); ortho.updateProjectionMatrix(); slide.update();
      } else if (v === '3d') {
        persp.fov = 42;
        // as near as it can be with every corner of the room in the picture
        const el = of ? 0.68 : 0.88, az = 0.3, back = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)), rt = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = back.clone().cross(rt);
        const ty = Math.tan((persp.fov * Math.PI) / 360) * 0.9, tx = ty * asp, mid = new THREE.Vector3(cx, 0.9, cz), top = of ? D.HOME.ceil / M : 1.6;
        const pts = [r.x, r.x + r.w].flatMap((x) => [r.y, r.y + r.h].flatMap((y) => [0, top].map((h) => new THREE.Vector3(x / M, h, y / M))));
        let dist = 1;
        for (let i = 0; i < 4; i++) {
          const q = pts.map((p) => p.clone().sub(mid)).map((p) => [p.dot(rt), p.dot(up), p.dot(back)]);
          dist = Math.max(...q.map(([x, y, z]) => Math.max(Math.abs(x) / tx, Math.abs(y) / ty) + z));
          const seen = (k) => q.map((p) => p[k] / (dist - p[2])), half = (l) => ((Math.max(...l) + Math.min(...l)) / 2) * dist;
          mid.addScaledVector(rt, half(seen(0))).addScaledVector(up, half(seen(1)));
        }
        orbit.target.copy(mid);
        persp.position.copy(mid).addScaledVector(back, dist);
        persp.updateProjectionMatrix(); orbit.update();
      } else {
        persp.fov = 66;
        // from a free spot far from the furniture, looking at it
        const q = of ? r : D.roomOf('liv'), items = [...groups.values()].map((g) => g.userData.it), here = items.filter((it) => D.roomAt(it.x, it.y).id === q.id && !F.infoOf(it.t).soft);
        const mx = here.length ? here.reduce((a, it) => a + it.x, 0) / here.length : q.x + q.w / 2, my = here.length ? here.reduce((a, it) => a + it.y, 0) / here.length : q.y + q.h / 2;
        let x = q.x + q.w / 2, y = q.y + q.h / 2, most = -1;
        for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
          const a = q.x + 300 + ((q.w - 600) * i) / 8, b = q.y + 300 + ((q.h - 600) * j) / 8, room = [900, 700, 500, 350, 220].find((k) => !items.some((it) => F.stops(it, a, b, k)));
          const good = room ? Math.hypot(a - mx, b - my) + room * 1.5 : 0;
          if (good > most) [x, y, most] = [a, b, good];
        }
        persp.position.set(x / M, 1.5, y / M);
        yaw = Math.atan2(mx - x, -(my - y)); pitch = -0.13;
        aim();
      }
      light();
      composer.setSize(host.clientWidth, host.clientHeight);
      api.draw();
    },
    turn(dx, dy) { yaw -= dx * 0.0042; pitch = Math.max(-1.1, Math.min(1, pitch + dy * 0.0042)); aim(); api.draw(); },
    // A step in mm, forward and to the right; through doorways, not through walls or furniture.
    walk(f, s) {
      const x = persp.position.x * M + Math.sin(yaw) * f + Math.cos(yaw) * s, y = persp.position.z * M - Math.cos(yaw) * f + Math.sin(yaw) * s;
      const items = [...groups.values()].map((g) => g.userData.it), [ox, oy] = [persp.position.x * M, persp.position.z * M], stuck = items.some((it) => F.stops(it, ox, oy, 150));
      const free = (a, b) => (D.HOME.rooms.some((r) => a > r.x + 180 && a < r.x + r.w - 180 && b > r.y + 180 && b < r.y + r.h - 180)
        || D.HOME.ops.some((o) => o.t !== 'win' && o.a0 + 130 < (o.o === 'h' ? a : b) && (o.o === 'h' ? a : b) < o.a1 - 130 && Math.abs((o.o === 'h' ? b : a) - o.c) < 260 && o.c > 0)) && (stuck || !items.some((it) => F.stops(it, a, b, 150)));
      const [a, b] = free(x, y) ? [x, y] : free(x, oy) ? [x, oy] : free(ox, y) ? [ox, y] : [ox, oy];
      persp.position.x = a / M; persp.position.z = b / M;
      aim(); api.draw();
      return D.roomAt(a, b).id;
    },
    zoom(k) { if (view === 'eye') api.walk(k * 260, 0); },
    hold(on) { orbit.enabled = !on && view === '3d'; slide.enabled = !on && (view === 'plan' || view === 'elev'); },
    // mm on the plan and up -> px in the view
    project(x, h, y) { const p = new THREE.Vector3(x / M, h / M, y / M).project(camera()); return [((p.x + 1) / 2) * host.clientWidth, ((1 - p.y) / 2) * host.clientHeight, p.z < 1]; },
    ray(px, py) { const c = new THREE.Raycaster(); camera().updateMatrixWorld(); c.setFromCamera(new THREE.Vector2((px / host.clientWidth) * 2 - 1, 1 - (py / host.clientHeight) * 2), camera()); return c; },
    // What is under the pointer: { item, slot } or { wall, room } or { floor, room }, with the point in mm.
    pick(px, py, what = 'all') {
      const list = [];
      if (what !== 'house') for (const g of stuff.children) if (g.visible) list.push(...g.children);
      if (what !== 'items') { for (const g of sides) if (g.visible) list.push(...g.children.filter((m) => m.userData.wall && m.visible)); list.push(...floors.filter((f) => f.visible)); }
      const h = api.ray(px, py).intersectObjects(list, false)[0];
      return h ? { ...h.object.userData, x: h.point.x * M, h: h.point.y * M, y: h.point.z * M } : null;
    },
    // Where the pointer meets the level plane at height h, or the upright plane through x, y facing the one who looks
    level(px, py, h) { const p = new THREE.Vector3(), r = api.ray(px, py).ray; return Math.abs(r.direction.y) < 0.03 ? null : r.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h / M), p) && p.distanceTo(r.origin) < 40 ? [p.x * M, p.z * M] : null; },
    upright(px, py, x, y) { const [nx, nz] = INWARD[side], p = new THREE.Vector3(), pl = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(nx, 0, nz), new THREE.Vector3(x / M, 0, y / M)); return api.ray(px, py).ray.intersectPlane(pl, p) ? [p.x * M, p.z * M] : null; },
    refresh(id) { for (const k of [...cache.keys()]) if (k.startsWith(`m${id}|`)) cache.delete(k); pictures.delete(id); looks = ''; for (const g of groups.values()) g.userData.sig = ''; },
    snapshot(v, night) { const was = selected; selected = null; sync(v, night); ao.enabled = true; slow = 0; last = 0; api.now(); const url = renderer.domElement.toDataURL('image/jpeg', 0.88); selected = was; return url; },
    // Small pictures of the pieces for the drawer, a few per frame; each is handed to done(key, url).
    thumbs(keys, done) {
      const r2 = new THREE.WebGLRenderer({ antialias: true, alpha: true }), sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 4 / 3, 0.1, 60), pm2 = new THREE.PMREMGenerator(r2), key = new THREE.DirectionalLight(0xfff4e6, 1.7);
      r2.setSize(240, 180); r2.toneMapping = THREE.NeutralToneMapping;
      sc.environment = pm2.fromScene(new re.RoomEnvironment(), 0.04).texture; sc.environmentIntensity = 0.5;
      key.position.set(3, 6, 5); sc.add(key, new THREE.HemisphereLight(0xffffff, 0xb9aa94, 0.35));
      const queue = [...keys];
      const step = () => {
        for (let i = 0; i < 3 && queue.length; i++) {
          const t = queue.shift(), g = new THREE.Group(), it = { ...D.piece(t), x: 0, y: 0 };
          dress(g, it); sc.add(g);
          for (const l of g.children) if (l.userData.ink) l.visible = true;
          const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), flatOne = s.y < 0.1, dir = new THREE.Vector3(flatOne ? 0.25 : 0.62, flatOne ? 1.5 : 0.5, 1).normalize(), R = s.length() / 2;
          cam.position.copy(c).addScaledVector(dir, (R / Math.sin((cam.fov * Math.PI) / 360)) * (s.y > s.x ? 1 : 0.9)); cam.lookAt(c);
          r2.render(sc, cam);
          done(t, r2.domElement.toDataURL('image/png'));
          sc.remove(g);
        }
        if (queue.length) requestAnimationFrame(step); else { pm2.dispose(); r2.dispose(); r2.forceContextLoss(); }
      };
      step();
    },
  };
  function aim() { persp.up.set(0, 1, 0); persp.lookAt(persp.position.x + Math.sin(yaw) * Math.cos(pitch), persp.position.y + Math.sin(pitch), persp.position.z - Math.cos(yaw) * Math.cos(pitch)); persp.updateProjectionMatrix(); }
  new ResizeObserver(() => api.size()).observe(host);
  return api;
}
