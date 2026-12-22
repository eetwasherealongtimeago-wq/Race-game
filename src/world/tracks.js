// The locations: permanent circuits, a city expressway loop, a mountain pass and gravel rally
// routes. Each builder returns a Track; `kind` says how it is raced, `look` how it is dressed.
import { Track } from './track.js';
import { SURF } from '../physics/surfaces.js';
import { fbm, ridged, mulberry32, smoothstep, lerp, clamp, valueNoise } from './noise.js';

// Coarse distance-to-road field with nearest road height, for shaping terrain and scenery.
export class DistanceField {
  // smooth: also keep an averaged road height, so slopes between nearby roads are even
  constructor(track, res = 20, margin = 1600, smooth = false) {
    const b = track.bounds;
    this.res = res;
    this.x0 = b.minx - margin; this.z0 = b.minz - margin;
    this.nx = Math.ceil((b.maxx - b.minx + 2 * margin) / res) + 1;
    this.nz = Math.ceil((b.maxz - b.minz + 2 * margin) / res) + 1;
    this.dist = new Float32Array(this.nx * this.nz);
    this.h = new Float32Array(this.nx * this.nz);
    this.si = new Int32Array(this.nx * this.nz);
    const step = 4;
    const xs = [], zs = [], hs = [], is = [];
    for (let i = 0; i < track.n; i += step) { xs.push(track.px[i]); zs.push(track.pz[i]); hs.push(track.py[i]); is.push(i); }
    const m = xs.length;
    if (smooth) this.sm = new Float32Array(this.nx * this.nz);
    for (let gz = 0; gz < this.nz; gz++) {
      const z = this.z0 + gz * res;
      for (let gx = 0; gx < this.nx; gx++) {
        const x = this.x0 + gx * res;
        let best = Infinity, bh = 0, bi = 0, sw = 0, sh = 0;
        for (let k = 0; k < m; k++) {
          const dx = xs[k] - x, dz = zs[k] - z;
          const d2 = dx * dx + dz * dz;
          if (d2 < best) { best = d2; bh = hs[k]; bi = is[k]; }
          if (smooth) { const w = 1 / (d2 * d2 + 4e4); sw += w; sh += hs[k] * w; }
        }
        const id = gz * this.nx + gx;
        if (smooth) this.sm[id] = sh / sw;
        this.dist[id] = Math.sqrt(best); this.h[id] = bh; this.si[id] = bi;
      }
    }
  }
  _bil(arr, x, z) {
    let fx = (x - this.x0) / this.res, fz = (z - this.z0) / this.res;
    fx = clamp(fx, 0, this.nx - 1.001); fz = clamp(fz, 0, this.nz - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const i = iz * this.nx + ix;
    const a = arr[i], b = arr[i + 1], c = arr[i + this.nx], d = arr[i + this.nx + 1];
    return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
  }
  distAt(x, z) { return this._bil(this.dist, x, z); }
  heightAt(x, z) { return this._bil(this.h, x, z); }
  smoothAt(x, z) { return this._bil(this.sm, x, z); }
}

// Window maximum of |curvature| (and the sign of the strongest value) for kerbs and run-off.
function curvWindow(track, i, r) {
  let best = 0, sgn = 0;
  for (let k = -r; k <= r; k++) {
    const j = track.closed ? track.idx(i + k) : i + k;
    if (j < 0 || j >= track.n) continue;
    const c = track.curv[j];
    if (Math.abs(c) > best) { best = Math.abs(c); sgn = Math.sign(c); }
  }
  return { k: best, sgn };
}

// ------------------------------------------------------------------ circuit
const CIRCUIT_POINTS = [
  [0, 0, 0, 7], [300, 0, 0, 7], [650, 0, 0, 7], [910, 0, -1, 7],
  [1000, 30, -2, 6.5], [1030, 110, -3, 6], [1015, 200, -3, 6],
  [960, 300, -2, 6], [985, 420, 0, 6], [1080, 500, 2, 6],
  [1120, 620, 4, 6], [1080, 740, 6, 6], [960, 800, 6, 6], [830, 815, 5, 6],
  [600, 830, 4, 6], [420, 830, 4, 6],
  [360, 820, 4, 6], [320, 850, 4, 6], [260, 840, 4, 6],
  [120, 840, 2, 6.5], [50, 800, 1, 6.5], [50, 730, 1, 6.5], [110, 690, 2, 6.5],
  [260, 640, 5, 6], [330, 560, 8, 6], [320, 440, 10, 6], [250, 380, 10, 6], [130, 330, 8, 6],
  [0, 310, 6, 6], [-120, 270, 4, 6],
  [-200, 190, 2, 6.5], [-215, 90, 1, 6.5], [-170, 20, 0, 7], [-80, 0, 0, 7],
];

// A permanent circuit with a pit straight along z = 0, starting at x = 0 and running east.
// o: { id, look, name, points, pits: [from, to], venue, wild(x, z, near, dist), kerb, gravel }
function permanentCircuit(o) {
  let df = null;
  const def = {
    id: o.id, closed: true, points: o.points, heightMode: 'design',
    bankScale: 2.2, blend: 28, kerbWidth: 1.1,
    terrain(x, z) {
      const near = df ? df.heightAt(x, z) : 0;
      const dist = df ? df.distAt(x, z) : 0;
      const roll = 2.5 * fbm(x / 220, z / 220, 3, 7);
      return lerp(near - 0.4 + roll * smoothstep(20, 120, dist), o.wild(x, z, near), smoothstep(40, 700, dist));
    },
    roadSurface: () => SURF.ASPHALT,
    offSurface: () => SURF.GRASS,
    zone(track, i, side) {
      const cw = curvWindow(track, i, 14);
      const outside = cw.sgn !== 0 && cw.sgn !== side;
      // pit straight: wall on the south side, close to the track
      const x = track.px[i], z = track.pz[i];
      if (Math.abs(z) < 12 && x > o.pits[0] && x < o.pits[1]) {
        const southSide = track.tx[i] * side > 0; // right = (-tz, tx): its z component is tx
        return southSide ? { run: 4, surf: SURF.CONCRETE, barrier: track.w[i] + 4.5, kerb: false }
          : { run: 9, surf: SURF.GRASS, barrier: track.w[i] + 11, kerb: false };
      }
      const kerb = cw.k > 1 / 260;
      if (outside && cw.k > 1 / 45) return { run: 22 * (o.room ?? 1), surf: SURF.CONCRETE, barrier: track.w[i] + 22 * (o.room ?? 1) + 4, kerb };
      if (outside && cw.k > 1 / 220) {
        const run = clamp(14 + cw.k * 900, 16, 34) * (o.room ?? 1);
        return { run, surf: SURF.GRAVEL, barrier: track.w[i] + run + 3, kerb };
      }
      const run = (cw.k > 1 / 220 ? 8 : 11) * (o.room ?? 1);
      return { run, surf: SURF.GRASS, barrier: track.w[i] + run + 4, kerb };
    },
  };
  const track = new Track(def);
  df = new DistanceField(track, o.res ?? 20, 1400);
  return Object.assign(track, { df, name: o.name, kind: 'circuit', look: o.look, venue: o.venue });
}

export const buildCircuit = () => permanentCircuit({
  id: 'circuit', look: 'circuit', name: 'Ashcombe Park', points: CIRCUIT_POINTS, pits: [-60, 640],
  venue: { lane: [-60, 600], garages: [280, 320], stands: [[110, 290], [320, 500]] },
  wild: (x, z, near) => 38 * Math.max(0, fbm(x / 1100, z / 1100, 4, 3) + 0.35) + 10 * fbm(x / 320, z / 320, 3, 9) + near * 0.3,
});

// Short, narrow and hilly: a club circuit with little run-off.
const CLUB_POINTS = [
  [0, 0, 0, 5.6], [150, 0, 0, 5.6], [330, 0, -1, 5.6], [425, 18, -2, 5.4], [452, 72, -3, 5.2], [412, 122, -3, 5.2], [330, 136, -1, 5.2],
  [268, 176, 2, 5.2], [290, 240, 5, 5.2], [372, 268, 8, 5.2], [432, 322, 11, 5.2], [402, 388, 14, 5.2], [310, 404, 15, 5.2], [205, 388, 15, 5.2],
  [118, 404, 14, 5.2], [58, 368, 13, 5.2], [66, 308, 11, 5.2], [122, 262, 8, 5.2], [104, 206, 6, 5.2], [26, 186, 5, 5.2],
  [-74, 200, 4, 5.2], [-152, 160, 2, 5.4], [-166, 82, 1, 5.4], [-128, 20, 0, 5.6], [-62, 0, 0, 5.6],
];
export const buildClub = () => permanentCircuit({
  id: 'club', look: 'circuit', name: 'Fallow Hill', points: CLUB_POINTS, pits: [-40, 330], room: 0.62,
  venue: { lane: [-40, 270], garages: [120, 96], stands: [[60, 150]], hut: true },
  wild: (x, z, near) => 26 * Math.max(0, fbm(x / 700, z / 700, 4, 21) + 0.3) + 9 * fbm(x / 260, z / 260, 3, 31) + near * 0.4,
});

// Long and fast through conifer forest, climbing to the back of the lap.
const FOREST_POINTS = [
  [0, 0, 0, 7], [300, 0, 0, 7], [620, 0, 2, 7], [900, 0, 6, 7], [1060, 18, 9, 6.6], [1128, 84, 11, 6.4], [1124, 178, 14, 6.4],
  [1180, 330, 21, 6.4], [1330, 470, 30, 6.4], [1550, 560, 37, 6.4], [1790, 640, 40, 6.4], [1950, 760, 38, 6.4], [1988, 920, 34, 6.4], [1892, 1052, 29, 6.4],
  [1700, 1100, 24, 6.4], [1450, 1086, 18, 6.4], [1210, 1104, 14, 6.4], [1120, 1168, 13, 6.2], [1020, 1160, 13, 6.2], [900, 1086, 13, 6.4],
  [700, 1060, 14, 6.4], [500, 1064, 18, 6.4], [300, 1104, 24, 6.4], [130, 1088, 27, 6.4], [26, 990, 28, 6.4], [38, 868, 26, 6.4],
  [148, 790, 21, 6.4], [196, 700, 17, 6.4], [140, 606, 13, 6.4], [0, 548, 10, 6.4], [-160, 520, 8, 6.4], [-300, 444, 6, 6.4],
  [-364, 310, 4, 6.6], [-344, 158, 2, 6.6], [-256, 42, 0, 7], [-130, 0, 0, 7],
];
export const buildForest = () => permanentCircuit({
  id: 'forest', look: 'conifer', name: 'Hohenwald', points: FOREST_POINTS, pits: [-60, 640],
  venue: { lane: [-60, 600], garages: [300, 288], stands: [[90, 250], [330, 460]] },
  wild: (x, z, near) => 90 * Math.max(0, fbm(x / 1300, z / 1300, 4, 53) + 0.3) + 16 * fbm(x / 340, z / 340, 3, 59) + near * 0.4,
});

// ------------------------------------------------------------------ city expressway
// The expressway loop: raised decks through the city, a bridge over the bay to the port island
// and a tunnel under the water back. Points are x, z, road height, half width; the sea is at 0.
const LAND = 2.5, SEABED = -9, SHORE = { north: 20, south: 640 };
const CITY_POINTS = [
  [650, -420, 13, 7.2], [900, -420, 13, 7.2], [1150, -424, 12, 7.2], [1400, -430, 13, 7.2], [1600, -420, 15, 7.2], [1780, -360, 18, 7.2], [1890, -230, 21, 7.2],
  [1930, -60, 26, 7.2], [1945, 130, 30, 7.2], [1950, 330, 32, 7.2], [1945, 530, 30, 7.2], [1935, 720, 25, 7.2], [1890, 890, 19, 7.2], [1770, 1010, 14, 7.2],
  [1590, 1060, 12, 7.2], [1390, 1110, 11, 7.2], [1190, 1100, 11, 7.2], [1000, 1040, 12, 7.2], [810, 1040, 12, 7.2], [620, 1105, 11, 7.2], [420, 1140, 9, 7.2],
  [210, 1130, 6.5, 7.2], [10, 1080, 4, 7.2], [-160, 980, 2.8, 7.2], [-280, 860, -1.5, 7.2], [-345, 720, -8, 7.2], [-385, 560, -14, 7.2], [-400, 380, -18.5, 7.2],
  [-385, 200, -18, 7.2], [-390, 40, -13, 7.2], [-420, -110, -6.5, 7.2], [-450, -260, 0.5, 7.2], [-470, -400, 6, 7.2], [-450, -560, 11.5, 7.2], [-400, -720, 13, 7.2],
  [-300, -860, 13, 7.2], [-150, -935, 13, 7.2], [30, -935, 13, 7.2], [210, -960, 14, 7.2], [400, -1015, 15, 7.2], [590, -1000, 15, 7.2], [740, -920, 14, 7.2],
  [790, -800, 13, 7.2], [710, -705, 13, 7.2], [560, -680, 13, 7.2], [400, -695, 13, 7.2], [240, -690, 13, 7.2], [130, -615, 13, 7.2], [140, -500, 13, 7.2], [250, -430, 13, 7.2], [430, -418, 13, 7.2],
];
export const seaAt = (x, z) => smoothstep(0, 16, z - SHORE.north - 26 * fbm(x / 420, 3.7, 2, 61)) * smoothstep(0, 16, SHORE.south + 30 * fbm(x / 380, 9.1, 2, 62) - z);
export function buildCity() {
  const def = {
    id: 'city', closed: true, points: CITY_POINTS, heightMode: 'design', bankScale: 3, blend: 10, kerbWidth: 0,
    terrain: (x, z) => lerp(LAND, SEABED, seaAt(x, z)),
    // 1 raised deck, 2 open cutting, 3 tunnel, 4 bridge over water, 0 at street level
    structure(track, i) {
      const x = track.px[i], z = track.pz[i], y = track.py[i], up = y - LAND;
      if (y < 0 || up < -0.6) return y < LAND - 6.4 ? 3 : 2;
      if (seaAt(x, z) > 0.02) return 4;
      return up > 1.2 ? 1 : 0;
    },
    roadSurface: () => SURF.ASPHALT,
    offSurface: (x, z) => (valueNoise(x / 130, z / 130, 47) > 0.8 ? SURF.GRASS : SURF.CONCRETE),
    zone: (track, i) => ({ run: 1.4, surf: SURF.ASPHALT, barrier: track.w[i] + 1.1, kerb: false }),
  };
  const track = new Track(def);
  const df = new DistanceField(track, 20, 1000);
  return Object.assign(track, { df, name: 'Minato Expressway', kind: 'circuit', look: 'city', lanes: 3, venue: null, sea: 0 });
}

// ------------------------------------------------------------------ rally
function rallyTerrain(x, z) {
  return 75 * fbm(x / 1500, z / 1500, 4, 11) + 20 * fbm(x / 340, z / 340, 4, 23) + 26 * ridged(x / 900, z / 900, 3, 5) - 10;
}

// Self-avoiding random route built from straights, arcs and hairpins. Clearance to earlier
// road grows with the distance travelled since, so hairpins are allowed but parallel legs
// never come close enough for their verges to overlap. Dead ends are backtracked.
export function generateRallyRoute(seed = 7, target = 8200, mix = { straight: 0.2, fast: 0.48, medium: 0.74, slow: 0.93 }) {
  const rnd = mulberry32(seed);
  const STEP = 5;
  const dense = [{ x: 0, z: 0, s: 0 }];
  const stack = []; // segment start states for backtracking
  let st = { x: 0, z: 0, hd: 0, len: 0, lastSign: 1, n: 1 };
  const fits = (nx, nz, s) => {
    if (Math.abs(nx) > 2400 || Math.abs(nz) > 2400) return false;
    for (let k = 0; k < dense.length; k++) {
      const p = dense[k];
      const ds = s - p.s;
      if (ds < 70) break;
      const need = Math.min(160, Math.max(0.42 * ds, ds > 140 ? 60 : 0));
      const dx = p.x - nx, dz = p.z - nz;
      if (dx * dx + dz * dz < need * need) return false;
    }
    return true;
  };
  const pick = () => {
    const r = rnd();
    if (r < mix.straight) return { k: 0, L: 50 + rnd() * 160 };
    let R, ang;
    if (r < mix.fast) { R = 180 + rnd() * 260; ang = 15 + rnd() * 35; }
    else if (r < mix.medium) { R = 60 + rnd() * 80; ang = 30 + rnd() * 60; }
    else if (r < mix.slow) { R = 26 + rnd() * 20; ang = 55 + rnd() * 55; }
    else { R = 16 + rnd() * 5; ang = 150 + rnd() * 25; }
    const sign = rnd() < 0.62 ? -st.lastSign : st.lastSign;
    return { k: sign / R, L: R * ang * Math.PI / 180 };
  };
  let guard = 0;
  while (st.len < target && guard++ < 20000) {
    let seg = null;
    for (let tries = 0; tries < 16 && !seg; tries++) {
      const c = pick();
      if (tries > 8) c.k *= -1;
      let cx = st.x, cz = st.z, ch = st.hd, ok = true;
      const add = [];
      for (let d = STEP; d <= c.L + 1e-6; d += STEP) {
        ch += c.k * STEP;
        cx += Math.sin(ch) * STEP; cz -= Math.cos(ch) * STEP;
        if (!fits(cx, cz, st.len + d)) { ok = false; break; }
        add.push({ x: cx, z: cz, s: st.len + d });
      }
      if (ok && add.length) seg = { c, add, ch };
    }
    if (!seg) {
      // dead end: drop the last two segments and try a different way
      for (let k = 0; k < 2 && stack.length; k++) { st = stack.pop(); dense.length = st.n; }
      continue;
    }
    stack.push({ ...st });
    for (const p of seg.add) dense.push(p);
    const lp = seg.add[seg.add.length - 1];
    st = { x: lp.x, z: lp.z, hd: seg.ch, len: lp.s, lastSign: seg.c.k !== 0 ? Math.sign(seg.c.k) : st.lastSign, n: dense.length };
  }
  const pts = [];
  for (let i = 0; i < dense.length; i += 2) pts.push([dense[i].x, dense[i].z]);
  return pts;
}

export function buildRally() {
  const raw = generateRallyRoute(7, 8200);
  // village: a tarmac section in the middle with narrower road and stone walls
  const total = raw.length * 10;
  const vA = 3600, vB = 4500;
  const points = raw.map((p, k) => {
    const s = k * 10;
    const inVillage = s > vA && s < vB;
    return [p[0], p[1], 0, inVillage ? 3.4 : 3.7 + 0.25 * Math.sin(k * 0.13)];
  });
  const def = {
    id: 'rally', closed: false, points, heightMode: 'terrain', maxGrade: 0.11,
    bankScale: 0.6, blend: 14, kerbWidth: 0,
    ditch: { start: 0.9, width: 2.0, depth: 0.45 },
    camber: (s, x, z) => 0.025 * (valueNoise(s / 90, 3.1, 41) * 2 - 1),
    terrain: rallyTerrain,
    roadSurface: (s) => {
      if (s > vA && s < vB) return SURF.TARMAC;
      const n = valueNoise(s / 140, 0.5, 77);
      return n > 0.78 ? SURF.DIRT : SURF.GRAVEL;
    },
    offSurface: (x, z) => (valueNoise(x / 60, z / 60, 5) > 0.62 ? SURF.GRASS : SURF.FOREST),
    zone(track, i, side) {
      const s = i * track.ds;
      // level yards either side of the village street, easing in and out over 100 m
      const wv = smoothstep(vA - 40, vA + 60, s) * (1 - smoothstep(vB - 60, vB + 40, s));
      const flat = 1 + 14 * wv;
      if (s > vA + 60 && s < vB - 60) {
        const wall = valueNoise(s / 50, side * 2.3, 19) > 0.42;
        return { run: 1.2, flat, surf: SURF.CONCRETE, barrier: wall ? track.w[i] + 1.4 : undefined, kerb: false };
      }
      return { run: 1.0, flat, surf: SURF.GRAVEL, kerb: false };
    },
  };
  const track = new Track(def);
  track.df = new DistanceField(track, 24, 1300);
  track.name = 'Serra Alta';
  track.kind = 'rally';
  track.look = 'rally';
  track.poles = true;
  track.village = [vA, vB];
  return track;
}

// ------------------------------------------------------------------ mountain pass
// Tarmac up one side of a mountain: zigzag legs joined by hairpins, then sweeping sections
// along the ridge. Each piece is [length, heading at its ends, wander, waves, phase]: degrees
// from straight uphill, positive to the right. Pieces are joined by arcs of the given radius.
const PASS = [
  { L: 260, a: 0, w: 26, n: 1.5, f: 0 }, { R: 60, L: 330, a: 72, w: 34, n: 2, f: 0.6 }, { R: 15, L: 300, a: -74, w: 30, n: 1.5, f: 2.2 }, { R: 14.5, L: 390, a: 75, w: 38, n: 2.5, f: 0.2 },
  { R: 16, L: 260, a: -72, w: 24, n: 1, f: 1 }, { R: 15, L: 330, a: 74, w: 36, n: 2, f: 2.6 }, { R: 48, L: 520, a: 8, w: 62, n: 3, f: 0.3 }, { R: 40, L: 300, a: -66, w: 32, n: 1.5, f: 1.4 },
  { R: 14.5, L: 280, a: 74, w: 28, n: 1.5, f: 0.4 }, { R: 15.5, L: 340, a: -75, w: 36, n: 2, f: 1.9 }, { R: 55, L: 640, a: -4, w: 58, n: 3.5, f: 2.8 }, { R: 36, L: 330, a: 70, w: 30, n: 2, f: 0 },
  { R: 15, L: 300, a: -72, w: 26, n: 1.5, f: 2 }, { R: 70, L: 420, a: 0, w: 44, n: 2, f: 0.8 },
];
export function buildPass() {
  const pts = [], rad = Math.PI / 180; let x = 0, z = 0, h = 0, s = 0, hd = 0;
  const step = (to, L) => { const m = (hd + to) / 2; x += Math.sin(m) * L; z -= Math.cos(m) * L; h += L * (0.064 + 0.018 * Math.sin(s / 190)) * (Math.abs(to - hd) / L > 1 / 22 ? 0.6 : 1); s += L; hd = to; pts.push([x, z, h, 3.7]); };
  pts.push([x, z, h, 3.7]);
  for (const p of PASS) {
    if (p.R) { const from = hd, turn = p.a * rad - hd, n = Math.max(2, Math.round(Math.abs(turn) * p.R / 5)); for (let i = 1; i <= n; i++) step(from + turn * i / n, Math.abs(turn) * p.R / n); }
    const n = Math.round(p.L / 6);
    for (let i = 1; i <= n; i++) { const t = i / n; step((p.a + p.w * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * p.n * t + p.f)) * rad, p.L / n); }
  }
  let df = null;
  const def = {
    id: 'pass', closed: false, points: pts, heightMode: 'design', bankScale: 1.2, blend: 13, kerbWidth: 0,
    terrain(px, pz) {
      if (!df) return 0;
      const d = df.distAt(px, pz), near = df.smoothAt(px, pz);
      const hill = near + 46 * fbm(px / 420, pz / 420, 4, 61) + 60 * ridged(px / 900, pz / 900, 3, 67) - 24;
      return lerp(near + 3 * fbm(px / 60, pz / 60, 2, 71) * smoothstep(10, 40, d), hill, smoothstep(30, 420, d));
    },
    roadSurface: () => SURF.TARMAC,
    offSurface: (px, pz) => (valueNoise(px / 60, pz / 60, 5) > 0.8 ? SURF.GRASS : SURF.FOREST),
    // guard rail on the falling side, a low wall against the bank in places
    zone: (track, i) => ({ run: 1.1, surf: SURF.GRAVEL, barrier: track.w[i] + 1.0, kerb: false }),
  };
  const track = new Track(def);
  df = new DistanceField(track, 16, 1300, true);
  // which side falls away decides where the rail goes; the bank side gets a wall in places
  track.cutL = new Uint8Array(track.n); track.cutR = new Uint8Array(track.n);
  for (let i = 0; i < track.n; i++) for (const side of [-1, 1]) {
    const at = d => def.terrain(track.px[i] - track.tz[i] * side * d, track.pz[i] + track.tx[i] * side * d);
    const slope = (at(track.w[i] + 15) - track.py[i]) / 15, bar = side > 0 ? track.barR : track.barL;
    const tight = Math.abs(track.curv[i]) > 1 / 70;
    if (slope > 0.05) (side > 0 ? track.cutR : track.cutL)[i] = 1;
    if (!(slope < -0.09 || (tight && slope < 0.02) || (slope > 0.2 && valueNoise(i / 70, side * 3.7, 83) > 0.45))) bar[i] = Infinity;
  }
  // no single-post gaps: fill short holes, drop short pieces
  for (const bar of [track.barL, track.barR]) for (const [open, min] of [[true, 26], [false, 18]]) {
    for (let i = 0; i < track.n;) {
      const is = !isFinite(bar[i]); let j = i; while (j < track.n && !isFinite(bar[j]) === is) j++;
      if (is === open && j - i < min) for (let q = i; q < j; q++) bar[q] = open ? track.w[q] + 1.0 : Infinity;
      i = j;
    }
  }
  return Object.assign(track, { df, name: 'Takamori Pass', kind: 'rally', look: 'pass', lanes: 2, poles: true });
}

// ------------------------------------------------------------------ fast forest gravel
export function buildLakes() {
  const raw = generateRallyRoute(23, 7600, { straight: 0.2, fast: 0.62, medium: 0.88, slow: 0.985 });
  const lift = s => 1.1 * Math.max(0, Math.sin(s / 41 + 2.3 * Math.sin(s / 260))) ** 3 * smoothstep(0.35, 0.6, valueNoise(s / 330, 2.7, 91));
  const def = {
    id: 'lakes', closed: false, points: raw.map((p, k) => [p[0], p[1], 0, 3.9 + 0.2 * Math.sin(k * 0.11)]), heightMode: 'terrain', maxGrade: 0.1,
    bankScale: 0.8, blend: 14, kerbWidth: 0, roadLift: lift,
    ditch: { start: 1.0, width: 2.0, depth: 0.4 },
    camber: s => 0.02 * (valueNoise(s / 90, 3.1, 43) * 2 - 1),
    terrain: (x, z) => 34 * fbm(x / 900, z / 900, 4, 101) + 13 * fbm(x / 260, z / 260, 4, 103),
    roadSurface: s => (valueNoise(s / 160, 0.5, 107) > 0.8 ? SURF.DIRT : SURF.GRAVEL),
    offSurface: (x, z) => (valueNoise(x / 70, z / 70, 109) > 0.72 ? SURF.GRASS : SURF.FOREST),
    zone: () => ({ run: 1.0, surf: SURF.GRAVEL, kerb: false }),
  };
  const track = new Track(def);
  return Object.assign(track, { df: new DistanceField(track, 24, 1300), name: 'Kivikoski', kind: 'rally', look: 'lakes' });
}

export const BUILDERS = { circuit: buildCircuit, club: buildClub, forest: buildForest, city: buildCity, rally: buildRally, lakes: buildLakes, pass: buildPass };

// Events run on a section of a track, in either direction.
export const LOCATIONS = {
  circuit: {
    id: 'circuit', name: 'Ashcombe Park', kind: 'circuit',
    layouts: [
      { id: 'gp', name: 'Grand Prix', reverse: false },
      { id: 'gp_r', name: 'Grand Prix Reverse', reverse: true },
    ],
  },
  club: {
    id: 'club', name: 'Fallow Hill', kind: 'circuit',
    layouts: [{ id: 'club', name: 'Club', reverse: false }, { id: 'club_r', name: 'Club Reverse', reverse: true }],
  },
  forest: {
    id: 'forest', name: 'Hohenwald', kind: 'circuit',
    layouts: [{ id: 'ring', name: 'Ring', reverse: false }, { id: 'ring_r', name: 'Ring Reverse', reverse: true }],
  },
  city: {
    id: 'city', name: 'Minato Expressway', kind: 'circuit',
    layouts: [{ id: 'east', name: 'Eastbound', reverse: false }, { id: 'west', name: 'Westbound', reverse: true }],
  },
  rally: {
    id: 'rally', name: 'Serra Alta', kind: 'rally',
    layouts: [
      { id: 'pinhal', name: 'Pinhal', from: 0, to: 4050, reverse: false },
      { id: 'pinhal_r', name: 'Pinhal Reverse', from: 0, to: 4050, reverse: true },
      { id: 'aldeia', name: 'Aldeia', from: 3900, to: Infinity, reverse: false },
      { id: 'aldeia_r', name: 'Aldeia Reverse', from: 3900, to: Infinity, reverse: true },
      { id: 'full', name: 'Serra Alta', from: 0, to: Infinity, reverse: false },
      { id: 'full_r', name: 'Serra Alta Reverse', from: 0, to: Infinity, reverse: true },
    ],
  },
  lakes: {
    id: 'lakes', name: 'Kivikoski', kind: 'rally',
    layouts: [
      { id: 'harju', name: 'Harju', from: 0, to: 3800, reverse: false },
      { id: 'harju_r', name: 'Harju Reverse', from: 0, to: 3800, reverse: true },
      { id: 'jarvi', name: 'Jarvi', from: 3700, to: Infinity, reverse: false },
      { id: 'jarvi_r', name: 'Jarvi Reverse', from: 3700, to: Infinity, reverse: true },
      { id: 'kivi', name: 'Kivikoski', from: 0, to: Infinity, reverse: false },
    ],
  },
  pass: {
    id: 'pass', name: 'Takamori Pass', kind: 'rally', tarmac: true,
    layouts: [
      { id: 'climb', name: 'Climb', from: 0, to: Infinity, reverse: false },
      { id: 'descent', name: 'Descent', from: 0, to: Infinity, reverse: true },
      { id: 'lower', name: 'Lower Climb', from: 0, to: 2900, reverse: false },
      { id: 'lower_r', name: 'Lower Descent', from: 0, to: 2900, reverse: true },
    ],
  },
};
