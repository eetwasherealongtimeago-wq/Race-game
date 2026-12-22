// The expressway's structures: raised decks on piers, retaining walls, the tunnel under the bay,
// the cable-stayed bridge, sound walls, guide signs, the water and the container port.
// Track.struct says what the road is at each sample: 1 deck, 2 cutting, 3 tunnel, 4 bridge.
import * as THREE from 'three';
import { GeoBuilder, Tiles } from './geom.js';
import { canvasTexture, solid } from './materials.js';
import { mulberry32, valueNoise, clamp, smoothstep, lerp } from '../world/noise.js';

export const DECK = 1, CUTTING = 2, TUNNEL = 3, BRIDGE = 4;
const LAND = 2.5, ROOF = 5.7; // street level, clear height of the tunnel
const AMBER = 0xffb35c;

// ------------------------------------------------------------------ helpers
// stretches of road of the given kinds as [from, to] sample numbers (to may run past the end)
export function structRuns(track, kinds) {
  const S = track.struct, n = track.n, is = i => kinds.includes(S[track.idx(i)]);
  let s0 = 0; while (s0 < n && is(s0)) s0++;
  if (s0 === n) return [[0, n]];
  const out = []; let a = -1;
  for (let k = 0; k <= n; k++) { const on = k < n && is(s0 + k); if (on && a < 0) a = s0 + k; if (!on && a >= 0) { out.push([a, s0 + k]); a = -1; } }
  return out;
}
const HH = (track, i, d) => track.py[i] + d * track.bank[i];

// Sweeps one line of a cross-section along the road. at(i) returns [d0, y0, d1, y1]; the surface
// faces up when d1 > d0, to the left when y1 > y0.
function sweep(tiles, track, [a, b], at, { step = 4, uScale = 0.5, v = [0, 1], col = null } = {}) {
  let prev = null;
  for (let q = a; ; q = Math.min(b, q + (Math.abs(track.curv[track.idx(q)]) > 1 / 180 ? Math.max(2, step >> 1) : step))) {
    const i = track.idx(q), [d0, y0, d1, y1] = at(i), l = Math.hypot(d1 - d0, y1 - y0) || 1, nr = -(y1 - y0) / l, nu = (d1 - d0) / l, rx = -track.tz[i], rz = track.tx[i];
    const cur = { x0: track.px[i] + rx * d0, y0, z0: track.pz[i] + rz * d0, x1: track.px[i] + rx * d1, y1, z1: track.pz[i] + rz * d1, nx: rx * nr, ny: nu, nz: rz * nr, u: q * track.ds * uScale };
    if (prev) {
      const B = tiles.at(prev.x0, prev.z0), k = B.count;
      B.vert(prev.x0, prev.y0, prev.z0, prev.nx, prev.ny, prev.nz, prev.u, v[0], col); B.vert(prev.x1, prev.y1, prev.z1, prev.nx, prev.ny, prev.nz, prev.u, v[1], col);
      B.vert(cur.x0, cur.y0, cur.z0, cur.nx, cur.ny, cur.nz, cur.u, v[0], col); B.vert(cur.x1, cur.y1, cur.z1, cur.nx, cur.ny, cur.nz, cur.u, v[1], col);
      B.idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    prev = cur;
    if (q >= b) break;
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1);
// straight member between two points
function member(B, p, q, r0, r1 = r0, sides = 4) {
  _a.set(...p); _b.set(...q); const L = _a.distanceTo(_b), g = new THREE.CylinderGeometry(r1, r0, L, sides, 1);
  if (sides === 4) g.rotateY(Math.PI / 4);
  _q.setFromUnitVectors(_up, _b.clone().sub(_a).normalize());
  B.add(g, _m.compose(_a.add(_b).multiplyScalar(0.5), _q, _one));
}
const frame = (track, i, d, y, m = new THREE.Matrix4()) => m.makeRotationY(Math.atan2(-track.tz[i], track.tx[i])).setPosition(track.px[i] - track.tz[i] * d, y, track.pz[i] + track.tx[i] * d); // x along the road, z to the right
const tiles = () => new Tiles(420, () => new GeoBuilder());

// Japanese lettering uses the device's own fonts; without them the signs stay in roman letters
export const JFONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP","Noto Sans CJK JP","Yu Gothic","Meiryo","WenQuanYi Zen Hei",sans-serif';
let kanji = null;
export function hasKanji() {
  if (kanji !== null) return kanji;
  const ink = ch => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d', { willReadFrequently: true }); g.font = `28px ${JFONT}`; g.textBaseline = 'middle'; g.fillText(ch, 2, 16); return g.getImageData(0, 0, 32, 32).data.join(); };
  return (kanji = ink('港') !== ink('空') && ink('港') !== ink(' '));
}
const jp = (g, text, x, y, size, max, weight = 700) => { g.font = `${weight} ${size}px ${JFONT}`; g.fillText(text, x, y, max); };
const roman = (g, text, x, y, size, max, weight = 600) => { g.font = `${weight} ${size}px "Barlow Condensed","Arial Narrow",sans-serif`; g.fillText(text, x, y, max); };

// ------------------------------------------------------------------ decks and piers
function buildDecks(track, group) {
  const conc = tiles(), W = i => track.w[i] + 1.56, runs = structRuns(track, [DECK, BRIDGE]);
  for (const r of runs) {
    const Y = (i, d) => HH(track, i, d);
    sweep(conc, track, r, i => [W(i), Y(i, W(i)) + 0.12, W(i), Y(i, W(i)) - 1.25], { v: [1, 0.2] });
    sweep(conc, track, r, i => [W(i), Y(i, W(i)) - 1.25, W(i) - 2.4, Y(i, W(i) - 2.4) - 2.2], { v: [0.6, 0.2] });
    sweep(conc, track, r, i => [W(i) - 2.4, Y(i, W(i) - 2.4) - 2.2, 2.4 - W(i), Y(i, 2.4 - W(i)) - 2.2], { v: [0.3, 0.9] });
    sweep(conc, track, r, i => [2.4 - W(i), Y(i, 2.4 - W(i)) - 2.2, -W(i), Y(i, -W(i)) - 1.25], { v: [0.2, 0.6] });
    sweep(conc, track, r, i => [-W(i), Y(i, -W(i)) - 1.25, -W(i), Y(i, -W(i)) + 0.12], { v: [0.2, 1] });
  }
  // T-shaped piers under the decks
  const m = new THREE.Matrix4();
  for (const [a, b] of structRuns(track, [DECK])) for (let q = a + 14; q < b - 6; q += Math.round(34 / track.ds)) {
    const i = track.idx(q), top = track.py[i] - 2.2, base = track.def.terrain(track.px[i], track.pz[i]) - 1;
    if (top - base < 2.6) continue;
    const B = conc.at(track.px[i], track.pz[i]), cap = new THREE.BoxGeometry(2.2, 1.5, W(i) * 1.62);
    const p = cap.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) < 0) p.setZ(k, p.getZ(k) * 0.55); // the head tapers into the column
    B.add(cap, frame(track, i, 0, top - 0.7, m));
    B.add(new THREE.BoxGeometry(2, top - 1.3 - base, 3.4), frame(track, i, 0, (top - 1.3 + base) / 2, m));
  }
  return conc;
}

// ------------------------------------------------------------------ cuttings and tunnel
function buildTunnel(track, group, conc, night) {
  const cut = structRuns(track, [CUTTING, TUNNEL]), tun = structRuns(track, [TUNNEL]), W = i => track.w[i] + 1.55, land = i => track.def.terrain(track.px[i], track.pz[i]) > 1.5;
  const pave = tiles(), Y = (i, d) => HH(track, i, d), over = LAND + 0.06;
  for (const r of cut) for (const side of [1, -1]) {
    const lo = i => Y(i, side * W(i)) - 0.3, hi = i => Math.max(lo(i), (track.struct[i] === TUNNEL ? Y(i, 0) + ROOF : LAND + 0.95));
    // retaining wall towards the road, its coping, the back of the parapet and the paving behind
    sweep(conc, track, r, i => (side > 0 ? [W(i), lo(i), W(i), hi(i)] : [-W(i), hi(i), -W(i), lo(i)]), { v: side > 0 ? [0, 1] : [1, 0] });
  }
  for (const [a, b] of structRuns(track, [CUTTING])) for (const side of [1, -1]) {
    const e = 0.35;
    sweep(conc, track, [a, b], i => (side > 0 ? [W(i), LAND + 0.95, W(i) + e, LAND + 0.95] : [-W(i) - e, LAND + 0.95, -W(i), LAND + 0.95]), { v: [0.9, 1] });
    sweep(conc, track, [a, b], i => (side > 0 ? [W(i) + e, LAND + 0.95, W(i) + e, LAND - 0.4] : [-W(i) - e, LAND - 0.4, -W(i) - e, LAND + 0.95]), { v: [0.9, 0.2] });
    sweep(pave, track, [a, b], i => (side > 0 ? [W(i) + e, over, W(i) + 17, over - 0.03] : [-W(i) - 17, over - 0.03, -W(i) - e, over]), { uScale: 0.1, v: [0, 1.6] });
  }
  if (!tun.length) return [];
  // the lid where the tunnel passes under land
  for (const [a, b] of tun) {
    let s = -1;
    for (let q = a; q <= b; q++) {
      const on = q < b && land(track.idx(q));
      if (on && s < 0) s = q;
      if (!on && s >= 0) {
        sweep(pave, track, [s, q], i => [-W(i) - 17, over, W(i) + 17, over], { uScale: 0.1, v: [0, 3.4] });
        s = -1;
      }
    }
  }
  // lining: light tiles with a guide stripe, a dark ceiling, all lit by the tunnel's own lamps
  const wall = canvasTexture(512, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#8b6233'); grd.addColorStop(0.35, '#b98a50'); grd.addColorStop(1, '#6d5233'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(40,24,8,.28)'; for (let x = 0; x < w; x += 32) g.fillRect(x, h * 0.3, 1.5, h); for (let y = h * 0.3; y < h; y += 21) g.fillRect(0, y, w, 1.5);
    g.fillStyle = 'rgba(30,18,8,.55)'; g.fillRect(0, h * 0.27, w, 5); g.fillStyle = '#3c5b46'; g.fillRect(0, h * 0.52, w, 9);
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, 2, h); g.fillRect(w / 2, 0, 2, h);
  });
  const lin = tiles(), roof = tiles();
  for (const r of tun) {
    const w1 = i => W(i) - 0.05, w2 = i => track.w[i] + 0.35, H = 4.3;
    sweep(lin, track, r, i => [w1(i), Y(i, w1(i)), w1(i), Y(i, w1(i)) + H], { uScale: 1 / 8 });
    sweep(lin, track, r, i => [-w1(i), Y(i, -w1(i)) + H, -w1(i), Y(i, -w1(i))], { uScale: 1 / 8, v: [1, 0] });
    sweep(roof, track, r, i => [w1(i), Y(i, w1(i)) + H, w2(i), Y(i, 0) + ROOF], { v: [0, 0.3] });
    sweep(roof, track, r, i => [w2(i), Y(i, 0) + ROOF, -w2(i), Y(i, 0) + ROOF], { v: [0.3, 1] });
    sweep(roof, track, r, i => [-w2(i), Y(i, 0) + ROOF, -w1(i), Y(i, -w1(i)) + H], { v: [0.3, 0] });
  }
  const ceil = canvasTexture(256, 256, (g, w, h) => { g.fillStyle = '#3b2b1b'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.4)'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 4, h); });
  const lining = new THREE.MeshBasicMaterial({ map: wall }), ceiling = new THREE.MeshBasicMaterial({ map: ceil });
  for (const x of [...lin.meshes(lining, { receive: false }), ...roof.meshes(ceiling, { cast: true, receive: false })]) group.add(x);
  // lamp rows, jet fans, exit signs
  const lamps = [], fans = new GeoBuilder(), exits = [], m = new THREE.Matrix4(), glow = new GeoBuilder({ color: true });
  for (const [a, b] of tun) {
    for (let q = a + 2; q < b - 1; q += Math.round(6 / track.ds)) { const i = track.idx(q); for (const s of [-1, 1]) lamps.push([i, s * (track.w[i] - 1.4)]); }
    for (let q = a + 60; q < b - 40; q += Math.round(150 / track.ds)) { const i = track.idx(q); for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(0.5, 0.5, 3.6, 12); g.rotateZ(Math.PI / 2); fans.add(g, frame(track, i, s * 1.5, track.py[i] + ROOF - 0.62, m)); } }
    for (let q = a + 100; q < b - 40; q += Math.round(190 / track.ds)) exits.push(track.idx(q));
    // the light on the road, always on
    let prev = -1;
    for (let q = a - 6; q <= b + 6; q += 3) {
      const i = track.idx(q), in_ = smoothstep(a - 6, a + 10, q) * smoothstep(b + 6, b - 10, q), base = glow.count, C = [-1, -0.6, -0.2, 0.2, 0.6, 1];
      for (const f of C) { const d = f * (track.w[i] + 1), k = in_ * (0.6 + 0.4 * Math.exp(-((Math.abs(f) - 0.8) ** 2) / 0.1)); glow.vert(track.px[i] - track.tz[i] * d, Y(i, d) + 0.014, track.pz[i] + track.tx[i] * d, 0, 1, 0, 0, 0, [k * 0.27, k * 0.165, k * 0.075]); }
      if (prev >= 0) for (let c = 0; c < C.length - 1; c++) glow.idx.push(prev + c, prev + c + 1, base + c, prev + c + 1, base + c + 1, base + c);
      prev = base;
    }
  }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.1, 0.34), new THREE.MeshBasicMaterial({ color: new THREE.Color(AMBER).multiplyScalar(2.6) }), lamps.length);
  lamps.forEach(([i, d], k) => im.setMatrixAt(k, frame(track, i, d, track.py[i] + ROOF - 0.12, m))); im.computeBoundingSphere(); group.add(im);
  const still = x => { x.matrixAutoUpdate = false; group.add(x); return x; };
  still(new THREE.Mesh(fans.build(), new THREE.MeshBasicMaterial({ color: 0x4a3a28 })));
  const pool = still(new THREE.Mesh(glow.build(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }))); pool.renderOrder = 2;
  const exitTex = canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#0b8a4d'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (hasKanji()) { jp(g, '非常口', w / 2, 48, 62, 230); roman(g, 'EXIT', w / 2, 102, 34, 200); } else roman(g, 'EXIT', w / 2, 66, 92, 220);
  }, { repeat: false });
  const em = new THREE.MeshBasicMaterial({ map: exitTex, color: 0xdddddd });
  for (const i of exits) for (const s of [-1, 1]) {
    const d = s * (W(i) - 0.1), p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.75), em);
    p.position.set(track.px[i] - track.tz[i] * d, track.py[i] + 2.9, track.pz[i] + track.tx[i] * d); p.lookAt(track.px[i], track.py[i] + 2.9, track.pz[i]); p.updateMatrix(); still(p);
  }
  // portals: a headwall over the opening with the tunnel's name, striped edges beside it
  const name = canvasTexture(1024, 128, (g, w, h) => {
    g.fillStyle = '#8d9190'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e2422'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (hasKanji()) { jp(g, '港トンネル', w * 0.36, h / 2 + 4, 84, 460); roman(g, 'MINATO TUNNEL', w * 0.76, h / 2 + 4, 58, 420); } else roman(g, 'MINATO TUNNEL', w / 2, h / 2 + 4, 88, 900);
  }, { repeat: false });
  const stripes = canvasTexture(64, 256, (g, w, h) => { g.fillStyle = '#e8b80c'; g.fillRect(0, 0, w, h); g.fillStyle = '#16181a'; for (let y = -64; y < h + 64; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 32); g.lineTo(w, y + 64); g.lineTo(0, y + 32); g.fill(); } }, { repeat: false });
  const nm = new THREE.MeshStandardMaterial({ map: name, roughness: 0.8 }), sm = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.6, emissive: 0xffffff, emissiveMap: stripes, emissiveIntensity: 0.1 });
  for (const [a, b] of tun) for (const [q, out] of [[a, -1], [b, 1]]) {
    const i = track.idx(q), top = LAND + 1.5, y0 = track.py[i] + ROOF - 0.1, w = W(i) + 0.4;
    const lintel = new THREE.BoxGeometry(1.4, top - y0, w * 2); conc.at(track.px[i], track.pz[i]).add(lintel, frame(track, i, 0, (top + y0) / 2, m));
    const face = (mat, sx, sy, d, y) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(sx, sy), mat), f = out * 0.72; p.position.set(track.px[i] - track.tz[i] * d + track.tx[i] * f, y, track.pz[i] + track.tx[i] * d + track.tz[i] * f); p.rotation.y = Math.atan2(track.tx[i] * out, track.tz[i] * out); still(p).updateMatrix(); };
    face(nm, 9, 1.05, 0, (top + y0) / 2);
    for (const s of [-1, 1]) face(sm, 0.5, 3.6, s * (track.w[i] + 1.28), track.py[i] + 2.6);
  }
  for (const x of pave.meshes(new THREE.MeshStandardMaterial({ color: 0x73787a, roughness: 0.95 }), { cast: true })) group.add(x);
  return lamps.filter((_, k) => k % 6 < 2).map(([i, d]) => [track.px[i] - track.tz[i] * d, track.py[i] + ROOF - 0.7, track.pz[i] + track.tx[i] * d]);
}

// ------------------------------------------------------------------ bridge
function buildBridge(track, group, night) {
  const steel = new GeoBuilder(), rope = new GeoBuilder(), beacons = [], base = new GeoBuilder();
  for (const [a, b] of structRuns(track, [BRIDGE])) {
    const len = b - a, W = track.w[track.idx(a)] + 2.6, RISE = 74;
    for (const f of [0.25, 0.75]) {
      const q = Math.round(a + len * f), i = track.idx(q), y = track.py[i], P = (d, h, s = 0) => { const j = track.idx(q + Math.round(s / track.ds)); return [track.px[j] - track.tz[j] * d, (h > 1e3 ? track.py[j] + h - 2e3 : h), track.pz[j] + track.tx[j] * d]; };
      const at = k => [lerp(W, 1.7, k), y + RISE * k]; // leg offset and height, 0 at the deck and 1 at the top
      for (const s of [-1, 1]) {
        member(steel, P(s * (W + 1.6), -8), P(s * W, y), 2.7, 2.1); member(steel, P(s * W, y), P(s * 1.7, y + RISE), 2.1, 1.35);
        beacons.push(P(s * 1.2, y + RISE + 11));
      }
      member(steel, P(0, y + RISE - 4), P(0, y + RISE + 10), 2.3, 1.5);
      member(steel, P(-W, y - 3.6), P(W, y - 3.6), 1.5); member(steel, P(-at(0.45)[0], at(0.45)[1]), P(at(0.45)[0], at(0.45)[1]), 1.1);
      base.add(new THREE.BoxGeometry(13, 7, W * 2 + 12), frame(track, i, 0, -1.4));
      for (let k = 1; k <= 11; k++) for (const s of [-1, 1]) for (const dir of [-1, 1]) {
        const [d, h] = at(0.52 + k * 0.042), s1 = dir * k * len * track.ds * 0.0213;
        member(rope, P(s * d, h), P(s * (track.w[i] + 1.75), 2000.4, s1), 0.085, 0.085, 5);
      }
    }
  }
  const sm = new THREE.MeshStandardMaterial({ color: 0xdfe4e6, roughness: 0.55, metalness: 0.1, emissive: 0xbfd6ff, emissiveIntensity: 0 }), rm = new THREE.MeshStandardMaterial({ color: 0xe6eaec, roughness: 0.5, emissive: 0xbfd6ff, emissiveIntensity: 0 });
  for (const [g, mat, cast] of [[steel, sm, true], [rope, rm, false], [base, solid(0x8b8f8e), false]]) { const x = new THREE.Mesh(g.build(), mat); x.castShadow = cast; x.matrixAutoUpdate = false; group.add(x); }
  night.push(k => { sm.emissiveIntensity = k * 0.32; rm.emissiveIntensity = k * 0.22; });
  return beacons;
}

// ------------------------------------------------------------------ sound walls
function buildSoundWalls(track, group) {
  const solidT = tiles(), clearT = tiles(), curl = tiles();
  const kind = (i, side) => { if (track.struct[i] !== DECK) return 0; const v = valueNoise(i / 330, side * 3.1, 191); return v > 0.66 ? 1 : v < 0.3 ? 2 : 0; };
  for (const side of [-1, 1]) {
    let a = 0, cur = kind(0, side);
    for (let i = 4; i <= track.n; i += 4) {
      const k = i >= track.n ? -1 : kind(i, side);
      if (k === cur) continue;
      if (cur > 0 && i - a > 40) {
        const D = j => side * (track.w[j] + 1.36), Y = j => HH(track, j, D(j)) + 1.02, r = [a, Math.min(i, track.n)];
        sweep(cur === 1 ? solidT : clearT, track, r, j => [D(j), Y(j), D(j), Y(j) + 2.4], { uScale: 1 / 8 });
        sweep(curl, track, r, j => [D(j), Y(j) + 2.4, D(j) - side * 0.75, Y(j) + 3.1], { uScale: 1 / 8 });
      }
      a = i; cur = k;
    }
  }
  const panel = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#8f9a94'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(0, y, w, 5); g.fillStyle = 'rgba(20,28,24,.24)'; g.fillRect(0, y + 10, w, 4); }
    g.fillStyle = '#5b645f'; for (const x of [0, w / 2]) g.fillRect(x, 0, 14, h); g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7);
  });
  const glass = canvasTexture(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(150,190,196,.20)'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(92,102,102,1)'; for (const x of [0, w / 2]) g.fillRect(x, 0, 12, h); g.fillRect(0, 0, w, 7); g.fillRect(0, h - 9, w, 9); g.fillRect(0, h / 2 - 3, w, 6);
  });
  const both = THREE.DoubleSide;
  solidT.meshes(new THREE.MeshStandardMaterial({ map: panel, roughness: 0.6, metalness: 0.25, side: both }), { cast: true }).forEach(x => group.add(x));
  curl.meshes(new THREE.MeshStandardMaterial({ map: panel, roughness: 0.6, metalness: 0.25, side: both, color: 0xd8dedb }), { cast: true }).forEach(x => group.add(x));
  clearT.meshes(new THREE.MeshStandardMaterial({ map: glass, roughness: 0.2, transparent: true, depthWrite: false, side: both })).forEach(x => group.add(x));
}

// ------------------------------------------------------------------ signs
const PLACES = [['港島', 'Minatojima'], ['中央', 'Chuo'], ['空港', 'Airport'], ['北町', 'Kitamachi'], ['新橋通', 'Shinbashi-dori'], ['大橋', 'Ohashi']];
const LINES = [['港トンネル 通行可', 'MINATO TUNNEL OPEN'], ['渋滞なし', 'NO CONGESTION'], ['速度注意', 'WATCH YOUR SPEED'], ['横風注意', 'CROSSWINDS']];
function guideSign(k) {
  const L = PLACES[k % PLACES.length], R = PLACES[(k * 2 + 1) % PLACES.length], ja = hasKanji();
  return canvasTexture(1024, 320, (g, W, H) => {
    g.fillStyle = '#0a6b43'; g.fillRect(0, 0, W, H); g.strokeStyle = '#f2f6f3'; g.lineWidth = 9; g.beginPath(); g.roundRect(12, 12, W - 24, H - 24, 20); g.stroke();
    g.fillStyle = '#f2f6f3'; g.fillRect(W / 2 - 4, 34, 8, H - 68); g.textAlign = 'center'; g.textBaseline = 'middle';
    [[L, 0.25], [R === L ? PLACES[(k + 2) % PLACES.length] : R, 0.75]].forEach(([p, x], j) => {
      const X = W * x + 26;
      if (ja) { jp(g, p[0], X, 108, 104, 330); roman(g, p[1], X, 194, 54, 330); } else roman(g, p[1], X, 128, 104, 360);
      g.save(); g.translate(X - 26, 262); g.beginPath(); g.moveTo(0, 34); g.lineTo(-34, -4); g.lineTo(-12, -4); g.lineTo(-12, -34); g.lineTo(12, -34); g.lineTo(12, -4); g.lineTo(34, -4); g.fill(); g.restore();
      // route number in a white shield
      const sx = W * (j ? 0.5 : 0) + 74; g.beginPath(); g.roundRect(sx - 38, 40, 76, 76, 14); g.fill(); g.fillStyle = '#0a6b43'; roman(g, String([6, 1, 9, 4, 11, 2][(k * 2 + j) % 6]), sx, 82, 64, 66, 700); g.fillStyle = '#f2f6f3';
    });
  }, { repeat: false });
}
function ledSign(k) {
  const t = LINES[k % LINES.length], ja = hasKanji();
  return canvasTexture(1024, 160, (g, W, H) => {
    g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, W, H); g.fillStyle = k % 4 > 1 ? '#ff9d1c' : '#6dff7c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (ja) jp(g, t[0], W / 2, H / 2 + 5, 104, W - 60); else roman(g, t[1], W / 2, H / 2 + 5, 104, W - 60);
    g.fillStyle = 'rgba(0,0,0,.55)'; for (let x = 0; x < W; x += 6) g.fillRect(x, 0, 2, H); for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
  }, { repeat: false });
}
function buildSigns(track, group, night) {
  const steel = new GeoBuilder(), m = new THREE.Matrix4(), lit = [], S = track.struct;
  const still = x => { x.updateMatrix(); x.matrixAutoUpdate = false; group.add(x); };
  for (let k = 0, s = 330; s < track.length - 150; s += 610, k++) {
    let i = track.idx(Math.round(s / track.ds)); if (S[i] === TUNNEL || S[i] === CUTTING || S[i] === BRIDGE) continue;
    const w = track.w[i] + 1.75, y = track.py[i], add = (sx, sy, sz, x, yy, z) => { const g = new THREE.BoxGeometry(sx, sy, sz); g.translate(x, yy, z); steel.add(g, frame(track, i, 0, y, m)); };
    for (const e of [-1, 1]) add(0.38, 9.1, 0.38, 0, 3.9, e * w);
    for (const yy of [5.9, 8.4]) add(0.26, 0.26, w * 2, 0, yy, 0);
    const led = k % 3 === 2, t = led ? ledSign(k) : guideSign(k), mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: led ? 0.9 : 0, roughness: 0.5 }); lit.push([mat, led]);
    for (const f of [-1, 1]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(led ? 11 : 10.4, led ? 1.75 : 3.25), mat);
      pl.position.set(track.px[i] + track.tx[i] * f * 0.24, y + 7.2, track.pz[i] + track.tz[i] * f * 0.24); pl.rotation.y = Math.atan2(track.tx[i] * f, track.tz[i] * f); still(pl);
    }
  }
  // speed limits on the parapet and chevrons round the outside of the tighter bends
  const disc = canvasTexture(128, 128, (g, W) => { g.clearRect(0, 0, W, W); g.fillStyle = '#c81420'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 47, 0, 7); g.fill(); g.fillStyle = '#123a8c'; g.textAlign = 'center'; g.textBaseline = 'middle'; roman(g, '80', 64, 69, 76, 90, 700); }, { repeat: false });
  const chev = canvasTexture(128, 96, (g, W, H) => { g.fillStyle = '#f4c515'; g.fillRect(0, 0, W, H); g.fillStyle = '#15171a'; g.beginPath(); g.moveTo(30, 8); g.lineTo(62, 8); g.lineTo(104, 48); g.lineTo(62, 88); g.lineTo(30, 88); g.lineTo(72, 48); g.fill(); }, { repeat: false });
  const limits = [], arrows = [];
  for (let s = 120; s < track.length; s += 720) { const i = track.idx(Math.round(s / track.ds)); if (S[i] === DECK || S[i] === 0) limits.push(i); }
  for (let i = 0; i < track.n; i += Math.round(11 / track.ds)) if (Math.abs(track.curv[i]) > 1 / 165 && S[i] !== TUNNEL) arrows.push(i);
  const board = (tex, w, h, list, place) => {
    if (!list.length) return;
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0 }), im = new THREE.InstancedMesh(new THREE.PlaneGeometry(w, h), mat, list.length); lit.push([mat, false]);
    list.forEach((i, k) => { const [d, y, flip] = place(i); im.setMatrixAt(k, m.makeRotationY(Math.atan2(-track.tx[i], -track.tz[i])).scale(_a.set(flip, 1, 1)).setPosition(track.px[i] - track.tz[i] * d, track.py[i] + y, track.pz[i] + track.tx[i] * d)); });
    im.computeBoundingSphere(); group.add(im);
  };
  board(disc, 1.15, 1.15, limits, i => [-(track.w[i] + 1.5), 2.1, 1]);
  // facing the traffic the arrow points the way the road turns; its back shows it mirrored, right for the other direction
  board(chev, 0.95, 0.7, arrows, i => { const r = Math.sign(track.curv[i]); return [-r * (track.w[i] + 1.24), 1.5, r]; });
  const mesh = new THREE.Mesh(steel.build(), solid(0x9aa2a4, { metalness: 0.4, roughness: 0.55 })); mesh.castShadow = true; mesh.matrixAutoUpdate = false; group.add(mesh);
  night.push(k => lit.forEach(([x, led]) => { x.emissiveIntensity = led ? 0.9 + k * 0.5 : k * 0.4; }));
}

// ------------------------------------------------------------------ water and port
function buildWater(track, group) {
  const rnd = mulberry32(5), b = track.bounds, N = 128, ht = new Float32Array(N * N);
  const waves = Array.from({ length: 26 }, () => [Math.round((rnd() - 0.5) * 18), Math.round((rnd() - 0.5) * 18), rnd() * 6.28, 0.4 + rnd()]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let h = 0; for (const [a, c, p, k] of waves) h += k * Math.sin((a * x + c * y) / N * 6.28318 + p) / (1 + Math.hypot(a, c) * 0.22); ht[y * N + x] = h; }
  const map = canvasTexture(N, N, g => {
    const im = g.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = (i, j) => ht[((j + N) % N) * N + (i + N) % N], o = (y * N + x) * 4; im.data[o] = 128 - clamp((at(x + 1, y) - at(x - 1, y)) * 30, -120, 120); im.data[o + 1] = 128 - clamp((at(x, y + 1) - at(x, y - 1)) * 30, -120, 120); im.data[o + 2] = 235; im.data[o + 3] = 255; }
    g.putImageData(im, 0, 0);
  }, { srgb: false });
  const W = b.maxx - b.minx + 9000, D = 760, g = new THREE.PlaneGeometry(W, D, 24, 4); g.rotateX(-Math.PI / 2); map.repeat.set(W / 34, D / 34);
  const mat = new THREE.MeshStandardMaterial({ color: 0x0c2a33, roughness: 0.16, metalness: 0, normalMap: map, normalScale: new THREE.Vector2(0.34, 0.34) });
  const m = new THREE.Mesh(g, mat); m.position.set((b.minx + b.maxx) / 2, 0, 330); m.updateMatrix(); m.matrixAutoUpdate = false; m.receiveShadow = false; group.add(m);
  return t => { map.offset.set(t * 0.011, t * 0.017); };
}
function buildPort(track, group, night) {
  const rnd = mulberry32(909), spots = [], C = [0xa8402c, 0x2f5d86, 0x3d7a57, 0xc7c9c4, 0xd08a2c, 0x5b6770, 0x8a2f3a, 0x2a7f8c].map(c => new THREE.Color(c)), m = new THREE.Matrix4(), beacons = [];
  for (let z = 712; z < 960; z += 34) for (let x = 100; x < 1720; x += 13.4) {
    if (valueNoise(x / 95, z / 60, 303) < 0.46 || (x % 190) < 16) continue;
    const tall = 1 + Math.floor(valueNoise(x / 40, z / 40, 304) * 4.6);
    for (let r = 0; r < 4; r++) { const zz = z + r * 2.7; if (track.df.distAt(x, zz) < 26 || track.def.terrain(x, zz) < 2.4) continue; for (let h = 0; h < tall - (rnd() < 0.4 ? 1 : 0); h++) spots.push([x, LAND + 1.3 + h * 2.6, zz]); }
  }
  const tex = canvasTexture(256, 64, (g, w, h) => { g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x, 3, 3, h - 6); } g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); }, { repeat: false });
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 2.58, 2.44), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), Math.max(1, spots.length));
  spots.forEach((p, k) => { im.setMatrixAt(k, m.makeTranslation(...p)); im.setColorAt(k, C[Math.floor(rnd() * C.length)]); }); im.computeBoundingSphere(); im.receiveShadow = true; group.add(im);
  // ship-to-shore cranes along the quay
  const red = new GeoBuilder(), Z = 676;
  for (const x of [300, 560, 830, 1180, 1430]) {
    const z = Z, y = LAND, q = (a, b, r = 0.55) => member(red, [x + a[0], y + a[1], z + a[2]], [x + b[0], y + b[1], z + b[2]], r);
    for (const sx of [-9, 9]) { for (const sz of [-14, 14]) q([sx, 0, sz], [sx, 38, sz * 0.9], 0.8); q([sx, 38, -13], [sx, 38, 13]); q([sx, 14, -14], [sx, 14, 14]); q([sx, 38, -12], [sx * 0.4, 62, -4], 0.6); q([sx * 0.45, 40, -62], [sx * 0.45, 40, 34], 0.8); }
    q([-9, 38, -13], [9, 38, -13]); q([-9, 38, 13], [9, 38, 13]); q([-3.6, 62, -4], [3.6, 62, -4]);
    for (const sx of [-4, 4]) { q([sx, 62, -4], [sx, 41, -56], 0.18); q([sx, 62, -4], [sx, 41, 28], 0.18); }
    beacons.push([x, y + 63.5, z - 4]);
  }
  const mesh = new THREE.Mesh(red.build(), solid(0xb43a28, { roughness: 0.6 })); mesh.matrixAutoUpdate = false; group.add(mesh);
  return beacons;
}
// lattice broadcast tower on the skyline
function buildTower(track, group, night, at = [980, -1330]) {
  const parts = [new GeoBuilder(), new GeoBuilder()], H = 190, R = h => 24 * Math.pow(1 - h / H, 1.7) + 1.3, [x, z] = at, y = track.def.terrain(x, z), LV = 15;
  const P = (h, k) => { const a = k * Math.PI / 2 + Math.PI / 4; return [x + Math.cos(a) * R(h), y + h, z + Math.sin(a) * R(h)]; };
  for (let l = 0; l < LV; l++) {
    const h0 = H * l / LV, h1 = H * (l + 1) / LV, B = parts[l % 4 < 2 ? 0 : 1], t = lerp(1.0, 0.35, l / LV);
    for (let k = 0; k < 4; k++) { member(B, P(h0, k), P(h1, k), t); member(B, P(h1, k), P(h1, k + 1), t * 0.55); member(B, P(h0, k), P(h1, k + 1), t * 0.35); member(B, P(h0, k + 1), P(h1, k), t * 0.35); }
  }
  for (const [h, r, t] of [[70, 15, 6], [H * 0.78, 5.5, 4.5]]) { const g = new THREE.CylinderGeometry(r, r * 0.9, t, 16); parts[1].add(g, new THREE.Matrix4().makeTranslation(x, y + h, z)); }
  member(parts[0], [x, y + H, z], [x, y + H + 34, z], 0.8, 0.25);
  const mats = [0xd2452c, 0xe9e6e0].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, emissive: c === 0xd2452c ? 0xff6a24 : 0xffb070, emissiveIntensity: 0 }));
  parts.forEach((B, k) => { const o = new THREE.Mesh(B.build(), mats[k]); o.matrixAutoUpdate = false; group.add(o); });
  night.push(k => mats.forEach(x => { x.emissiveIntensity = k * 0.85; }));
  return [[x, y + H + 35, z]];
}

// Everything above; returns { night: [f(0..1)], tick(t), cover(x, y, z) } where cover is 1 inside the tunnel.
export function buildExpressway(track, group) {
  const night = [], conc = buildDecks(track, group);
  const inside = buildTunnel(track, group, conc, night); // lamp positions for the moving lights
  const mat = new THREE.MeshStandardMaterial({ map: canvasTexture(1024, 256, (g, W, H) => {
    const rnd = mulberry32(78); g.fillStyle = '#9c9f9d'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 8; k++) { g.fillStyle = `rgba(${140 + rnd() * 30},${142 + rnd() * 30},${140 + rnd() * 30},.5)`; g.fillRect(k * W / 8, 0, W / 8, H); g.fillStyle = 'rgba(30,32,32,.5)'; g.fillRect(k * W / 8, 0, 2, H); }
    for (let k = 0; k < 120; k++) { const h = 30 + rnd() * 200, s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, `rgba(44,46,46,${0.05 + rnd() * 0.16})`); s.addColorStop(1, 'rgba(44,46,46,0)'); g.fillStyle = s; g.fillRect(rnd() * W, 0, 2 + rnd() * 10, h); }
  }), roughness: 0.88 });
  mat.map.repeat.set(1 / 8, 1);
  conc.meshes(mat, { cast: true }).forEach(x => group.add(x));
  const beacons = [...buildBridge(track, group, night), ...buildPort(track, group, night), ...buildTower(track, group, night)];
  buildSoundWalls(track, group);
  buildSigns(track, group, night);
  const tick = buildWater(track, group);
  const loc = {}, runs = structRuns(track, [TUNNEL]);
  return {
    night, tick, beacons, inside,
    cover(x, y, z) {
      if (y > LAND) return 0;
      const L = track.locate(x, z, loc); if (!L || Math.abs(L.d) > track.w[L.i] + 2) return 0;
      for (const [a, b] of runs) { const q = L.i < a ? L.i + track.n : L.i, k = Math.min(q - a, b - q); if (q >= a && q <= b) return smoothstep(-4, 28, k); }
      return 0;
    },
  };
}
