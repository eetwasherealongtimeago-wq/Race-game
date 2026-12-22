// The city around the expressway: buildings with lit windows, street lamps and the light they
// throw on the road, overhead direction signs and lane markings.
import * as THREE from 'three';
import { GeoBuilder, Tiles } from './geom.js';
import { ribbonSamples } from './terrain.js';
import { canvasTexture, lineMaterial, solid } from './materials.js';
import { mulberry32, fbm, valueNoise, smoothstep } from '../world/noise.js';
import { hasKanji, JFONT } from './expressway.js';

// ------------------------------------------------------------------ buildings
const CELL = { w: 3.2, h: 3.4 }; // one window bay, one storey, in metres
const COLS = 8, ROWS = 8;
// one repeat is eight bays by eight storeys; the second canvas holds the lit windows
function facade(style, rnd) {
  const px = 32, W = COLS * px, H = ROWS * px, lit = [];
  const shape = (x, y) => style.band ? [x * px, y * px + 7, px, 17] : [x * px + style.gap, y * px + 6, px - style.gap * 2, 20];
  for (let y = 0; y < ROWS; y++) { const busy = 0.18 + rnd() * 0.55; for (let x = 0; x < COLS; x++) lit.push(rnd() < busy ? 0.35 + rnd() * 0.65 : 0); }
  const map = canvasTexture(W, H, g => {
    g.fillStyle = style.wall; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,.10)'; for (let y = 0; y < ROWS; y++) g.fillRect(0, y * px + 30, W, 2);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) { const r = shape(x, y), k = 26 + rnd() * 16; g.fillStyle = `rgb(${k},${k + 7},${k + 14})`; g.fillRect(...r); g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(r[0], r[1], r[2], 5); }
  });
  const glow = canvasTexture(W, H, g => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const l = lit[y * COLS + x]; if (!l) continue;
      const r = shape(x, y), warm = rnd() < 0.6;
      g.fillStyle = warm ? `rgb(${255 * l | 0},${206 * l | 0},${138 * l | 0})` : `rgb(${205 * l | 0},${226 * l | 0},${255 * l | 0})`;
      g.fillRect(...r);
    }
  });
  return new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0, roughness: style.rough, metalness: 0, vertexColors: true });
}
const STYLES = [
  { wall: '#c9c6bf', gap: 7, rough: 0.85 }, { wall: '#9aa1a8', gap: 4, rough: 0.6 }, { wall: '#5d6872', band: true, rough: 0.35 }, { wall: '#b3a493', gap: 9, rough: 0.9 },
];

export function buildCity(track, group, lights = []) {
  const rnd = mulberry32(4021), b = track.bounds, night = [];
  const mats = STYLES.map(s => facade(s, rnd)), tiles = mats.map(() => new Tiles(420, () => new GeoBuilder({ color: true })));
  const roofs = new Tiles(420, () => new GeoBuilder()), beacons = lights.slice(), adverts = [];
  const m = new THREE.Matrix4(), STEP = 38;
  const box = (B, x, y, z, w, h, d, yaw, uv0, col) => {
    // four walls with window-sized texture steps
    const c = Math.cos(yaw), s = Math.sin(yaw), P = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    let u = uv0[0] / COLS;
    for (let k = 0; k < 4; k++) {
      const [x0, z0] = P[k], [x1, z1] = P[(k + 1) % 4], len = Math.hypot(x1 - x0, z1 - z0), nx = (z1 - z0) / len, nz = -(x1 - x0) / len;
      const bays = Math.round(len / CELL.w) / COLS, v1 = uv0[1] / ROWS, v2 = v1 + Math.round(h / CELL.h) / ROWS, base = B.count;
      for (const [px, pz, uu] of [[x0, z0, u], [x1, z1, u + bays]]) for (const [py, vv] of [[y, v1], [y + h, v2]])
        B.vert(x + px * c + pz * s, py, z - px * s + pz * c, nx * c + nz * s, 0, -nx * s + nz * c, uu, vv, col);
      B.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      u += bays;
    }
  };
  let n = 0;
  const o = {};
  for (let gz = b.minz - 420; gz < b.maxz + 420; gz += STEP) for (let gx = b.minx - 420; gx < b.maxx + 420; gx += STEP) {
    const x = gx + (rnd() - 0.5) * 9, z = gz + (rnd() - 0.5) * 9, r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
    const dist = track.df.distAt(x, z);
    if (dist < 30 || dist > 430 || r1 < 0.1) continue;
    track.heightAt(x, z, null, o); if (o.h < 2.4) continue; // in the bay
    const port = z > 560; if (port && (z < 1010 || r2 < 0.45)) continue;
    const core = smoothstep(-0.05, 0.45, fbm(x / 620, z / 620, 3, 211)); // tall centre, low suburbs
    let h = port ? 7 + r3 * 9 : 10 + r2 * 16 + core * (18 + r3 * r3 * 120);
    if (dist < 48) h = Math.min(h, 34 + r3 * 12);
    const w = 15 + r3 * 15, d = 15 + r4 * 15;
    if (dist < Math.hypot(w, d) / 2 + 12) continue;
    const k = h > 60 ? (r4 < 0.6 ? 2 : 1) : Math.floor(r4 * 4);
    const H = Math.round(h / CELL.h) * CELL.h, yaw = Math.round(valueNoise(x / 400, z / 400, 5) * 3) * 0.26, t = 0.78 + r2 * 0.34, col = [t, t * (0.97 + r3 * 0.05), t * (0.94 + r1 * 0.1)];
    box(tiles[k].at(x, z), x, o.h - 2, z, w, H, d, yaw, [Math.floor(r1 * 97) % COLS, Math.floor(r2 * 89) % ROWS], col);
    const R = roofs.at(x, z), top = o.h - 2 + H;
    const slab = new THREE.BoxGeometry(w + 0.3, 0.8, d + 0.3); m.makeRotationY(yaw).setPosition(x, top + 0.2, z); R.add(slab, m);
    if (r1 > 0.35) { m.makeRotationY(yaw).setPosition(x + (r2 - 0.5) * w * 0.4, top + 2, z + (r3 - 0.5) * d * 0.4); R.add(new THREE.BoxGeometry(w * 0.3, 3.6, d * 0.28), m); }
    if (!port && H > 14 && H < 46 && dist < 95 && r2 > 0.35) adverts.push([x, top, z, w, H, d, yaw, r1]);
    if (H > 80) for (const [a, c] of [[-1, -1], [1, 1]]) beacons.push([x + a * w * 0.42, top + 1.2, z + c * d * 0.42]);
    n++;
  }
  tiles.forEach((t, i) => t.meshes(mats[i], { cast: false }).forEach(x => group.add(x)));
  roofs.meshes(solid(0x6b7076), { cast: false }).forEach(x => group.add(x));
  if (adverts.length) buildAdverts(track, group, adverts, night);
  if (beacons.length) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2414 }), im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.55, 6, 5), mat, beacons.length);
    beacons.forEach((p, i) => im.setMatrixAt(i, m.makeTranslation(...p))); im.computeBoundingSphere(); group.add(im);
    night.push(k => { im.visible = k > 0.25; });
  }
  night.push(k => mats.forEach(x => { x.emissiveIntensity = k * 1.15; }));
  return night;
}

// Rooftop boards and vertical signs on the buildings nearest the road.
const SHOPS = [['ミナト電機', 'MINATO DENKI', '#c8162a', '#fff'], ['珈琲', 'COFFEE', '#2b1c12', '#f2d9a8'], ['ホテル', 'HOTEL', '#123c8a', '#fff'], ['薬', 'PHARMACY', '#0d8a4a', '#fff'], ['カメラ', 'CAMERA', '#f2c414', '#141414'], ['温泉', 'ONSEN', '#e8e4da', '#b3202c'], ['書店', 'BOOKS', '#0f6f8c', '#fff'], ['カラオケ', 'KARAOKE', '#7a1f8c', '#ffe34d']];
function buildAdverts(track, group, list, night) {
  const ja = hasKanji(), wide = [], tall = [];
  const mk = (s, up) => {
    const t = canvasTexture(up ? 96 : 512, up ? 512 : 192, (g, W, H) => {
      g.fillStyle = s[2]; g.fillRect(0, 0, W, H); g.fillStyle = s[3]; g.textAlign = 'center'; g.textBaseline = 'middle';
      const word = ja ? s[0] : s[1];
      if (up) { const z = Math.min(76, (H - 40) / word.length); g.font = `800 ${z}px ${JFONT}`; [...word].forEach((c, k) => g.fillText(c === 'ー' ? '|' : c, W / 2, H / 2 + (k - (word.length - 1) / 2) * z * 1.06)); }
      else { g.font = `800 ${ja ? 96 : 104}px ${JFONT}`; g.fillText(word, W / 2, ja ? 78 : H / 2, W - 40); if (ja) { g.font = '600 38px "Barlow Condensed","Arial Narrow",sans-serif'; g.fillText(s[1], W / 2, 158, W - 60); } }
    }, { repeat: false });
    return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5 });
  };
  SHOPS.forEach(s => { wide.push({ mat: mk(s, false), B: new GeoBuilder() }); tall.push({ mat: mk(s, true), B: new GeoBuilder() }); });
  const m = new THREE.Matrix4(), frames = new GeoBuilder(), L = {};
  list.forEach(([x, top, z, w, H, d, yaw, r], k) => {
    // turned to the road: towards the nearest point of the centreline
    const i = track.df.si[Math.round((z - track.df.z0) / track.df.res) * track.df.nx + Math.round((x - track.df.x0) / track.df.res)], to = Math.atan2(track.px[i] - x, track.pz[i] - z), q = Math.floor(r * 971) % SHOPS.length;
    if (k % 3) {
      // the wall that looks most towards the road
      let best = -2, f = null;
      for (const [nx, nz, half, wide_] of [[0, 1, d / 2, w], [0, -1, d / 2, w], [1, 0, w / 2, d], [-1, 0, w / 2, d]]) { const wx = nx * Math.cos(yaw) + nz * Math.sin(yaw), wz = -nx * Math.sin(yaw) + nz * Math.cos(yaw), c = wx * Math.sin(to) + wz * Math.cos(to); if (c > best) { best = c; f = [wx, wz, half, wide_]; } }
      const h = Math.min(14, H * 0.6), e = (r > 0.6 ? 1 : -1) * (f[3] / 2 - 1.6), a = Math.atan2(f[0], f[1]);
      m.makeRotationY(a).setPosition(x + f[0] * (f[2] + 0.35) + f[1] * e, top - h / 2 - 1.5, z + f[1] * (f[2] + 0.35) - f[0] * e);
      tall[q].B.add(new THREE.BoxGeometry(2.4, h, 0.5), m);
    } else {
      m.makeRotationY(to).setPosition(x, top + 4.4, z); wide[q].B.add(new THREE.BoxGeometry(13, 4.9, 0.4), m);
      for (const s of [-5, 0, 5]) { m.makeRotationY(to).setPosition(x + Math.cos(to) * s, top + 1.4, z - Math.sin(to) * s); frames.add(new THREE.BoxGeometry(0.3, 3, 1.6), m); }
    }
  });
  for (const { mat, B } of [...wide, ...tall]) { const g = B.build(); if (!g) continue; const o = new THREE.Mesh(g, mat); o.matrixAutoUpdate = false; group.add(o); }
  const g = frames.build(); if (g) { const o = new THREE.Mesh(g, solid(0x5a6064)); o.matrixAutoUpdate = false; group.add(o); }
  night.push(k => { for (const { mat } of [...wide, ...tall]) mat.emissiveIntensity = k * 0.95; });
}

// ------------------------------------------------------------------ street lamps
// Lamps on alternate sides. Their light is painted on the road as an additive strip, so a
// hundred lamps cost one draw call; `at` gives the lamp positions for the moving real lights.
export function buildLamps(track, group, { gap = 46, reach = 5.2, height = 9.5 } = {}) {
  const poles = new Tiles(500, () => new GeoBuilder()), heads = new GeoBuilder(), at = [];
  const up = new THREE.CylinderGeometry(0.09, 0.15, height, 7), arm = new THREE.CylinderGeometry(0.06, 0.07, 3.2, 6), lamp = new THREE.BoxGeometry(0.34, 0.12, 0.95);
  up.translate(0, height / 2, 0); arm.rotateX(Math.PI / 2 - 0.12).translate(0, height + 0.1, 1.5); lamp.translate(0, height + 0.24, 3);
  const m = new THREE.Matrix4(), total = Math.max(1, Math.round(track.length / gap)), step = track.length / total, bump = new Float32Array(track.n), shift = new Float32Array(track.n);
  for (let k = 0; k < total; k++) {
    const s = (k + 0.5) * step, i = track.idx(Math.round(s / track.ds)); if (track.struct?.[i] === 2 || track.struct?.[i] === 3) continue;
    const side = k % 2 ? 1 : -1, B = side > 0 ? track.barR[i] : track.barL[i];
    const d = side * ((isFinite(B) ? B : track.w[i] + 1.6) + 0.75), p = track.pointAt(s, d, {}), y = track.roadHeight(i, 0, d) - 0.1;
    m.makeRotationY(Math.atan2(p.tz * side, -p.tx * side)).setPosition(p.x, y, p.z); // the arm reaches over the road
    poles.at(p.x, p.z).add(up, m); poles.at(p.x, p.z).add(arm, m); heads.add(lamp, m);
    const l = track.pointAt(s, side * (track.w[i] - reach + 2.6), {}); at.push([l.x, y + height, l.z]);
    for (let j = -34; j <= 34; j++) { const q = track.idx(i + j); const g = Math.exp(-((j * track.ds) ** 2) / 170); if (g > bump[q]) { bump[q] = g; shift[q] = side * track.w[i] * 0.45; } }
  }
  poles.meshes(solid(0x868c92, { metalness: 0.5, roughness: 0.5 })).forEach(x => group.add(x));
  const hm = new THREE.MeshStandardMaterial({ color: 0xd8dadb, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
  const head = new THREE.Mesh(heads.build(), hm); head.matrixAutoUpdate = false; group.add(head);
  // painted light
  const idxs = ribbonSamples(track), pos = [], col = [], idx = [], C = [-1, -0.72, -0.44, -0.16, 0.16, 0.44, 0.72, 1];
  idxs.forEach((i, q) => {
    for (const f of C) {
      const d = f * (track.w[i] + 0.9), a = bump[i] * Math.exp(-((d - shift[i]) ** 2) / 34);
      pos.push(track.px[i] - track.tz[i] * d, track.roadHeight(i, 0, d) + 0.012, track.pz[i] + track.tx[i] * d); col.push(a, a * 0.8, a * 0.52);
    }
    if (q) for (let c = 0; c < C.length - 1; c++) { const a = (q - 1) * C.length + c, e = q * C.length + c; idx.push(a, a + 1, e, a + 1, e + 1, e); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  const pm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const pool = new THREE.Mesh(g, pm); pool.matrixAutoUpdate = false; pool.renderOrder = 2; group.add(pool);
  return { at, night: k => { hm.emissiveIntensity = k * 5; pool.visible = k > 0.02; pm.opacity = k * 0.3; } };
}

// ------------------------------------------------------------------ lane markings
// Dashes between lanes, or a solid centre line on a two-lane road.
export function buildLanes(track, group) {
  const b = new GeoBuilder(), two = track.lanes === 2, ds = track.ds;
  const strip = (from, to, f) => {
    let prev = -1;
    for (let i = from; i <= to; i += 2) {
      const q = track.idx(i), d0 = f * track.w[q], base = b.count;
      for (const e of [-0.075, 0.075]) { const d = d0 + e; b.vert(track.px[q] - track.tz[q] * d, track.roadHeight(q, 0, d) + 0.005, track.pz[q] + track.tx[q] * d, 0, 1, 0); }
      if (prev >= 0) b.idx.push(prev, prev + 1, base, prev + 1, base + 1, base);
      prev = base;
    }
  };
  if (two) for (let i = 0; i < track.n - 2; i += 40) strip(i, Math.min(track.n - 1, i + 40), 0);
  else for (let i = 0; i < track.n; i += Math.round(16 / ds)) for (let l = 1; l < track.lanes; l++) strip(i, i + Math.round(6 / ds), -1 + 2 * l / track.lanes);
  const mat = lineMaterial(); if (two) mat.color.setHex(0xe0b23a);
  const mesh = new THREE.Mesh(b.build(), mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; group.add(mesh);
}
