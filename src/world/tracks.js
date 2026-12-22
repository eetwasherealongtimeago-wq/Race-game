// The two locations: a permanent circuit and a gravel rally route through hills.
import { Track } from './track.js';
import { SURF } from '../physics/surfaces.js';
import { fbm, ridged, mulberry32, smoothstep, lerp, clamp, valueNoise } from './noise.js';

// Coarse distance-to-road field with nearest road height, for shaping terrain and scenery.
export class DistanceField {
  constructor(track, res = 20, margin = 1600) {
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
    for (let gz = 0; gz < this.nz; gz++) {
      const z = this.z0 + gz * res;
      for (let gx = 0; gx < this.nx; gx++) {
        const x = this.x0 + gx * res;
        let best = Infinity, bh = 0, bi = 0;
        for (let k = 0; k < m; k++) {
          const dx = xs[k] - x, dz = zs[k] - z;
          const d2 = dx * dx + dz * dz;
          if (d2 < best) { best = d2; bh = hs[k]; bi = is[k]; }
        }
        const id = gz * this.nx + gx;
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

export function buildCircuit() {
  let df = null;
  const def = {
    id: 'circuit', closed: true, points: CIRCUIT_POINTS, heightMode: 'design',
    bankScale: 2.2, blend: 28, kerbWidth: 1.1,
    terrain(x, z) {
      const near = df ? df.heightAt(x, z) : 0;
      const dist = df ? df.distAt(x, z) : 0;
      const roll = 2.5 * fbm(x / 220, z / 220, 3, 7);
      const hills = 38 * Math.max(0, fbm(x / 1100, z / 1100, 4, 3) + 0.35) + 10 * fbm(x / 320, z / 320, 3, 9);
      const t = smoothstep(40, 700, dist);
      return lerp(near - 0.4 + roll * smoothstep(20, 120, dist), hills + near * 0.3, t);
    },
    roadSurface: () => SURF.ASPHALT,
    offSurface: () => SURF.GRASS,
    zone(track, i, side) {
      const cw = curvWindow(track, i, 14);
      const outside = cw.sgn !== 0 && cw.sgn !== side;
      // pit straight: wall on the south side, close to the track
      const x = track.px[i], z = track.pz[i];
      if (Math.abs(z) < 12 && x > -60 && x < 640) {
        const southSide = track.tx[i] * side > 0; // right = (-tz, tx): its z component is tx
        return southSide ? { run: 4, surf: SURF.CONCRETE, barrier: track.w[i] + 4.5, kerb: false }
          : { run: 9, surf: SURF.GRASS, barrier: track.w[i] + 11, kerb: false };
      }
      const kerb = cw.k > 1 / 260;
      if (outside && cw.k > 1 / 45) return { run: 22, surf: SURF.CONCRETE, barrier: track.w[i] + 26, kerb };
      if (outside && cw.k > 1 / 220) {
        const run = clamp(14 + cw.k * 900, 16, 34);
        return { run, surf: SURF.GRAVEL, barrier: track.w[i] + run + 3, kerb };
      }
      const run = cw.k > 1 / 220 ? 8 : 11;
      return { run, surf: SURF.GRASS, barrier: track.w[i] + run + 4, kerb };
    },
  };
  const track = new Track(def);
  df = new DistanceField(track, 20, 1400);
  track.df = df;
  track.name = 'Ashcombe Park';
  track.kind = 'circuit';
  return track;
}

// ------------------------------------------------------------------ rally
function rallyTerrain(x, z) {
  return 75 * fbm(x / 1500, z / 1500, 4, 11) + 20 * fbm(x / 340, z / 340, 4, 23) + 26 * ridged(x / 900, z / 900, 3, 5) - 10;
}

// Self-avoiding random route built from straights, arcs and hairpins. Clearance to earlier
// road grows with the distance travelled since, so hairpins are allowed but parallel legs
// never come close enough for their verges to overlap. Dead ends are backtracked.
export function generateRallyRoute(seed = 7, target = 8200) {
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
    if (r < 0.2) return { k: 0, L: 50 + rnd() * 160 };
    let R, ang;
    if (r < 0.48) { R = 180 + rnd() * 260; ang = 15 + rnd() * 35; }
    else if (r < 0.74) { R = 60 + rnd() * 80; ang = 30 + rnd() * 60; }
    else if (r < 0.93) { R = 26 + rnd() * 20; ang = 55 + rnd() * 55; }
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
  track.village = [vA, vB];
  return track;
}

// Events run on a section of a track, in either direction.
export const LOCATIONS = {
  circuit: {
    id: 'circuit', name: 'Ashcombe Park', kind: 'circuit',
    layouts: [
      { id: 'gp', name: 'Grand Prix', reverse: false },
      { id: 'gp_r', name: 'Grand Prix Reverse', reverse: true },
    ],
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
};
