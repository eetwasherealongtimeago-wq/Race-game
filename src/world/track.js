// Road geometry: a spline centreline resampled every metre, with width, banking,
// surfaces and run-off per sample, plus a spatial hash so any (x, z) can be mapped
// to (s, d) along the road. groundAt() is the single source of truth for surface
// height and type, shared by physics, AI and the terrain mesh.
import { SURF } from '../physics/surfaces.js';
import { smoothstep, lerp, clamp } from './noise.js';

const STEP = 1; // metres between samples

function catmull(p0, p1, p2, p3, t, out) {
  // centripetal Catmull-Rom on 2D (x, z); extra channels follow the same weights
  const d01 = Math.max(1e-3, Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) ** 0.5);
  const d12 = Math.max(1e-3, Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) ** 0.5);
  const d23 = Math.max(1e-3, Math.hypot(p3[0] - p2[0], p3[1] - p2[1]) ** 0.5);
  const t0 = 0, t1 = d01, t2 = t1 + d12, t3 = t2 + d23;
  const tt = t1 + (t2 - t1) * t;
  for (let k = 0; k < out.length; k++) {
    const a1 = (t1 - tt) / (t1 - t0) * p0[k] + (tt - t0) / (t1 - t0) * p1[k];
    const a2 = (t2 - tt) / (t2 - t1) * p1[k] + (tt - t1) / (t2 - t1) * p2[k];
    const a3 = (t3 - tt) / (t3 - t2) * p2[k] + (tt - t2) / (t3 - t2) * p3[k];
    const b1 = (t2 - tt) / (t2 - t0) * a1 + (tt - t0) / (t2 - t0) * a2;
    const b2 = (t3 - tt) / (t3 - t1) * a2 + (tt - t1) / (t3 - t1) * a3;
    out[k] = (t2 - tt) / (t2 - t1) * b1 + (tt - t1) / (t2 - t1) * b2;
  }
  return out;
}

function smoothArray(a, radius, closed, passes = 1) {
  const n = a.length;
  let src = Float32Array.from(a), dst = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    // box filter with running sum (three passes approximate a gaussian)
    for (let i = 0; i < n; i++) {
      let sum = 0, cnt = 0;
      for (let k = -radius; k <= radius; k++) {
        let j = i + k;
        if (closed) j = (j + n) % n; else if (j < 0 || j >= n) continue;
        sum += src[j]; cnt++;
      }
      dst[i] = sum / cnt;
    }
    [src, dst] = [dst, src];
  }
  return src;
}

export class Track {
  /**
   * def: {
   *   closed, points: [[x, z, h, halfWidth], ...], heightMode: 'design' | 'terrain',
   *   terrain(x, z) -> base height, roadSurface(s) -> SURF id,
   *   zone(track, i, side) -> { run, surf, barrier, kerb } run-off description,
   *   offSurface: SURF id for open terrain, blend: metres to blend into terrain,
   *   bankScale, ditch: {depth, width}
   * }
   */
  constructor(def) {
    this.def = def;
    this.closed = !!def.closed;
    this.build();
  }

  build() {
    const def = this.def, pts = def.points;
    const n = pts.length;
    // dense polyline through the control points
    const dense = [];
    const get = i => {
      if (this.closed) return pts[(i + n) % n];
      if (i < 0) return pts[0].map((v, k) => 2 * pts[0][k] - pts[1][k]);
      if (i >= n) return pts[n - 1].map((v, k) => 2 * pts[n - 1][k] - pts[n - 2][k]);
      return pts[i];
    };
    const segs = this.closed ? n : n - 1;
    const tmp = new Array(pts[0].length).fill(0);
    for (let i = 0; i < segs; i++) {
      const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
      const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const m = Math.max(4, Math.ceil(len / 0.5));
      for (let k = 0; k < m; k++) dense.push(catmull(p0, p1, p2, p3, k / m, tmp).slice());
    }
    if (!this.closed) dense.push(pts[n - 1].slice());
    else dense.push(dense[0].slice());
    // resample at uniform arc length
    const cum = [0];
    for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
    const total = cum[cum.length - 1];
    const N = this.closed ? Math.round(total / STEP) : Math.floor(total / STEP) + 1;
    const ds = this.closed ? total / N : STEP;
    this.length = this.closed ? total : (N - 1) * ds;
    this.ds = ds;
    this.n = N;
    const px = new Float32Array(N), pz = new Float32Array(N), ph = new Float32Array(N), pw = new Float32Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * ds;
      while (j < cum.length - 2 && cum[j + 1] < s) j++;
      const t = (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
      const a = dense[j], b = dense[j + 1];
      px[i] = lerp(a[0], b[0], t); pz[i] = lerp(a[1], b[1], t);
      ph[i] = lerp(a[2] ?? 0, b[2] ?? 0, t); pw[i] = lerp(a[3] ?? 5, b[3] ?? 5, t);
    }
    this.px = px; this.pz = pz;
    this.w = smoothArray(pw, 12, this.closed, 2);
    // heights
    let h;
    if (def.heightMode === 'terrain') {
      h = new Float32Array(N);
      for (let i = 0; i < N; i++) h[i] = def.terrain(px[i], pz[i]);
      h = smoothArray(h, 30, this.closed, 3);
      // grade limit
      const g = def.maxGrade ?? 0.12;
      for (let p = 0; p < 3; p++) {
        for (let i = 1; i < N; i++) h[i] = clamp(h[i], h[i - 1] - g * ds, h[i - 1] + g * ds);
        for (let i = N - 2; i >= 0; i--) h[i] = clamp(h[i], h[i + 1] - g * ds, h[i + 1] + g * ds);
      }
      h = smoothArray(h, 8, this.closed, 2);
      // crests are added last, so the smoothing does not flatten them
      if (def.roadLift) { for (let i = 0; i < N; i++) h[i] += def.roadLift(i * ds); h = smoothArray(h, 3, this.closed, 2); }
    } else h = smoothArray(ph, 25, this.closed, 3);
    this.py = h;
    // tangents (horizontal unit) and grade
    const tx = new Float32Array(N), tz = new Float32Array(N), grade = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = this.idx(i - 1), b = this.idx(i + 1);
      const dx = px[b] - px[a], dz = pz[b] - pz[a];
      const l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l;
      grade[i] = (h[b] - h[a]) / l;
    }
    this.tx = tx; this.tz = tz; this.grade = grade;
    // signed curvature: + = turning right (towards +right = (-tz, tx))
    let curv = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = this.idx(i - 2), b = this.idx(i + 2);
      const cr = tx[a] * tz[b] - tz[a] * tx[b];
      const dt = tx[a] * tx[b] + tz[a] * tz[b];
      curv[i] = Math.atan2(cr, dt) / (4 * ds);
    }
    curv = smoothArray(curv, 3, this.closed, 2);
    this.curv = curv;
    // banking: slope of height across the road, + raises the right side
    const bank = new Float32Array(N);
    const bs = def.bankScale ?? 0;
    for (let i = 0; i < N; i++) bank[i] = clamp(-curv[i] * bs, -0.06, 0.06) + (def.camber ? def.camber(i * ds, px[i], pz[i]) : 0);
    this.bank = smoothArray(bank, 10, this.closed, 2);
    // surfaces and run-off zones
    this.surf = new Uint8Array(N);
    this.kerbL = new Uint8Array(N); this.kerbR = new Uint8Array(N);
    this.runL = new Float32Array(N); this.runR = new Float32Array(N);
    this.flatL = new Float32Array(N); this.flatR = new Float32Array(N); // level ground at road height (village yards)
    this.zoneL = new Uint8Array(N); this.zoneR = new Uint8Array(N);
    this.barL = new Float32Array(N); this.barR = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      this.surf[i] = def.roadSurface ? def.roadSurface(i * ds, i) : SURF.ASPHALT;
      const zl = def.zone(this, i, -1), zr = def.zone(this, i, 1);
      this.kerbL[i] = zl.kerb ? 1 : 0; this.kerbR[i] = zr.kerb ? 1 : 0;
      this.runL[i] = zl.run; this.runR[i] = zr.run;
      this.flatL[i] = Math.max(zl.run, zl.flat ?? 0); this.flatR[i] = Math.max(zr.run, zr.flat ?? 0);
      this.zoneL[i] = zl.surf; this.zoneR[i] = zr.surf;
      this.barL[i] = zl.barrier ?? Infinity; this.barR[i] = zr.barrier ?? Infinity;
    }
    // bridges, decks, cuttings and tunnels: the ground beside the road is not joined to it
    this.struct = def.structure ? Uint8Array.from({ length: N }, (_, i) => def.structure(this, i)) : null;
    this.blend = def.blend ?? 25;
    this.kerbW = def.kerbWidth ?? 1.1;
    this.ditch = def.ditch || null;
    this.buildHash();
  }

  // the same road driven the other way: arrays mirrored, left and right swapped
  reversed() {
    const r = Object.create(Track.prototype);
    Object.assign(r, this);
    const n = this.n;
    const map = this.closed ? i => (n - i) % n : i => n - 1 - i;
    const rev = (a, neg = false) => {
      const o = new a.constructor(n);
      for (let i = 0; i < n; i++) o[i] = neg ? -a[map(i)] : a[map(i)];
      return o;
    };
    r.px = rev(this.px); r.pz = rev(this.pz); r.py = rev(this.py); r.w = rev(this.w);
    r.tx = rev(this.tx, true); r.tz = rev(this.tz, true); r.grade = rev(this.grade, true);
    r.curv = rev(this.curv, true); r.bank = rev(this.bank, true); r.surf = rev(this.surf);
    r.kerbL = rev(this.kerbR); r.kerbR = rev(this.kerbL);
    r.runL = rev(this.runR); r.runR = rev(this.runL);
    r.flatL = rev(this.flatR); r.flatR = rev(this.flatL);
    r.zoneL = rev(this.zoneR); r.zoneR = rev(this.zoneL);
    r.barL = rev(this.barR); r.barR = rev(this.barL);
    if (this.struct) r.struct = rev(this.struct);
    r.isReversed = !this.isReversed;
    r._loc = null; r._q = null; r._lq = null;
    r.buildHash();
    return r;
  }

  idx(i) {
    const n = this.n;
    return this.closed ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i));
  }

  influence(i) {
    return this.w[i] + Math.max(this.flatL[i], this.flatR[i]) + this.blend + 4;
  }

  buildHash() {
    let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity, maxR = 0;
    for (let i = 0; i < this.n; i++) {
      minx = Math.min(minx, this.px[i]); maxx = Math.max(maxx, this.px[i]);
      minz = Math.min(minz, this.pz[i]); maxz = Math.max(maxz, this.pz[i]);
      maxR = Math.max(maxR, this.influence(i));
    }
    const C = 12;
    this.cell = C;
    this.gx0 = minx - maxR - C; this.gz0 = minz - maxR - C;
    this.gnx = Math.ceil((maxx - minx + 2 * maxR + 2 * C) / C);
    this.gnz = Math.ceil((maxz - minz + 2 * maxR + 2 * C) / C);
    this.bounds = { minx: minx - maxR, maxx: maxx + maxR, minz: minz - maxR, maxz: maxz + maxR };
    const lists = new Array(this.gnx * this.gnz);
    const segs = this.closed ? this.n : this.n - 1;
    for (let i = 0; i < segs; i++) {
      const j = this.idx(i + 1);
      const R = Math.max(this.influence(i), this.influence(j));
      const x0 = Math.min(this.px[i], this.px[j]) - R, x1 = Math.max(this.px[i], this.px[j]) + R;
      const z0 = Math.min(this.pz[i], this.pz[j]) - R, z1 = Math.max(this.pz[i], this.pz[j]) + R;
      const cx0 = Math.floor((x0 - this.gx0) / C), cx1 = Math.floor((x1 - this.gx0) / C);
      const cz0 = Math.floor((z0 - this.gz0) / C), cz1 = Math.floor((z1 - this.gz0) / C);
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
        const k = cz * this.gnx + cx;
        (lists[k] || (lists[k] = [])).push(i);
      }
    }
    this.cells = lists.map(l => (l ? Int32Array.from(l) : null));
  }

  // nearest point on the centreline: fills {i, u, s, d, dist}; returns null when beyond influence
  locate(x, z, o = {}) {
    const C = this.cell;
    const cx = Math.floor((x - this.gx0) / C), cz = Math.floor((z - this.gz0) / C);
    if (cx < 0 || cz < 0 || cx >= this.gnx || cz >= this.gnz) return null;
    const list = this.cells[cz * this.gnx + cx];
    if (!list) return null;
    let best = Infinity, bi = -1, bu = 0;
    const px = this.px, pz = this.pz;
    for (let k = 0; k < list.length; k++) {
      const i = list[k], j = this.idx(i + 1);
      const ax = px[i], az = pz[i], dx = px[j] - ax, dz = pz[j] - az;
      const l2 = dx * dx + dz * dz;
      let u = ((x - ax) * dx + (z - az) * dz) / l2;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ex = ax + dx * u - x, ez = az + dz * u - z;
      const d2 = ex * ex + ez * ez;
      if (d2 < best) { best = d2; bi = i; bu = u; }
    }
    if (bi < 0) return null;
    return this._fill(x, z, bi, bu, o);
  }

  _fill(x, z, i, u, o) {
    const j = this.idx(i + 1);
    const cx = lerp(this.px[i], this.px[j], u), cz = lerp(this.pz[i], this.pz[j], u);
    let tx = lerp(this.tx[i], this.tx[j], u), tz = lerp(this.tz[i], this.tz[j], u);
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    // right = (-tz, tx)
    o.i = i; o.u = u;
    o.s = (i + u) * this.ds;
    o.d = (x - cx) * -tz + (z - cz) * tx;
    o.dist = Math.abs(o.d);
    o.tx = tx; o.tz = tz;
    return o;
  }

  // refine a location using a known nearby sample (cheap, for normals and per-car tracking)
  locateNear(x, z, hint, o = {}) {
    let bi = hint, bu = 0, best = Infinity;
    for (let k = -3; k <= 3; k++) {
      const i = this.closed ? this.idx(hint + k) : hint + k;
      if (i < 0 || i >= this.n - (this.closed ? 0 : 1)) continue;
      const j = this.idx(i + 1);
      const ax = this.px[i], az = this.pz[i], dx = this.px[j] - ax, dz = this.pz[j] - az;
      let u = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz);
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      const ex = ax + dx * u - x, ez = az + dz * u - z;
      const d2 = ex * ex + ez * ez;
      if (d2 < best) { best = d2; bi = i; bu = u; }
    }
    return this._fill(x, z, bi, bu, o);
  }

  // height of the road surface itself at (i,u,d), ignoring kerbs and verges
  roadHeight(i, u, d) {
    const j = this.idx(i + 1);
    return lerp(this.py[i], this.py[j], u) + d * lerp(this.bank[i], this.bank[j], u);
  }

  // height + surface for a located point (no normal)
  heightAt(x, z, L, o) {
    const def = this.def;
    const tH = def.terrain(x, z);
    if (!L) { o.h = tH; o.surf = def.offSurface(x, z, tH); o.zone = 3; return o; }
    const i = L.i, u = L.u, d = L.d, ad = Math.abs(d);
    const w = lerp(this.w[i], this.w[this.idx(i + 1)], u);
    const right = d >= 0;
    const ii = u < 0.5 ? i : this.idx(i + 1);
    if (ad <= w) {
      o.h = this.roadHeight(i, u, d) - 0.012 * (1 - (d / w) ** 2) * 0; // flat (crown disabled)
      o.surf = this.surf[ii];
      o.zone = 0;
      return o;
    }
    const kerb = right ? this.kerbR[ii] : this.kerbL[ii];
    const edgeH = this.roadHeight(i, u, right ? w : -w);
    const out = ad - w;
    if (kerb && out < this.kerbW) {
      // low rounded kerb with a ridge
      const k = out / this.kerbW;
      o.h = edgeH + 0.045 * Math.sin(Math.PI * Math.min(1, k * 1.15)) + 0.01;
      o.surf = SURF.KERB;
      o.zone = 1;
      return o;
    }
    const run = right ? this.runR[ii] : this.runL[ii];
    const flat = right ? this.flatR[ii] : this.flatL[ii];
    const zoneSurf = right ? this.zoneR[ii] : this.zoneL[ii];
    if (this.struct?.[ii]) { const near = out < 2; o.h = near ? edgeH - out * 0.02 : tH; o.surf = near ? zoneSurf : def.offSurface(x, z, tH); o.zone = near ? 2 : 3; return o; }
    const lv = clamp((flat - run) / 4, 0, 1); // 1 where the ground is kept level
    let vh = edgeH - out * lerp(0.02, 0.008, lv);
    if (this.ditch && lv < 1) {
      const dz = this.ditch;
      const t = (out - dz.start) / dz.width;
      if (t > 0 && t < 1) vh -= dz.depth * (1 - lv) * Math.sin(Math.PI * t) ** 2;
    }
    const b = smoothstep(flat, flat + this.blend, out);
    o.h = lerp(vh, tH, b);
    const inZone = flat > run ? out < run + 0.3 : b < 0.6;
    o.surf = inZone ? zoneSurf : def.offSurface(x, z, tH);
    o.zone = inZone ? 2 : 3;
    return o;
  }

  // full query for physics: height, normal and surface. _a/_b scratch to avoid allocation.
  groundAt(x, z, o) {
    const L = this.locate(x, z, this._loc || (this._loc = {}));
    this.heightAt(x, z, L, o);
    const h0 = o.h, surf = o.surf, zone = o.zone;
    o.s = L ? L.s : -1; o.d = L ? L.d : 0;
    if (L && zone === 0) {
      // analytic road normal: tangent with grade, right with bank
      const i = L.i, j = this.idx(i + 1), u = L.u;
      const g = lerp(this.grade[i], this.grade[j], u), bk = lerp(this.bank[i], this.bank[j], u);
      const tx = L.tx, tz = L.tz;
      // forward f = (tx, g, tz), right r = (-tz, bk, tx); n = r x f
      const fx = tx, fy = g, fz = tz, rx = -tz, ry = bk, rz = tx;
      let nx = ry * fz - rz * fy, ny = rz * fx - rx * fz, nz = rx * fy - ry * fx;
      const l = Math.hypot(nx, ny, nz);
      o.nx = nx / l; o.ny = ny / l; o.nz = nz / l;
    } else {
      const e = 0.35, q = this._q || (this._q = {}), Lq = this._lq || (this._lq = {});
      const hx = L ? this.heightAt(x + e, z, this.locateNear(x + e, z, L.i, Lq), q).h : this.heightAt(x + e, z, null, q).h;
      const hz = L ? this.heightAt(x, z + e, this.locateNear(x, z + e, L.i, Lq), q).h : this.heightAt(x, z + e, null, q).h;
      let nx = -(hx - h0) / e, nz = -(hz - h0) / e, ny = 1;
      const l = Math.hypot(nx, ny, nz);
      o.nx = nx / l; o.ny = ny / l; o.nz = nz / l;
    }
    o.h = h0; o.surf = surf; o.zone = zone;
    return o;
  }

  // world position of a point at distance s and lateral offset d (on the road surface)
  pointAt(s, d, out) {
    const L = this.length;
    if (this.closed) s = ((s % L) + L) % L; else s = clamp(s, 0, L - 1e-3);
    const f = s / this.ds, i = Math.min(this.n - 1, Math.floor(f)), u = f - i;
    const j = this.idx(i + 1);
    let tx = lerp(this.tx[i], this.tx[j], u), tz = lerp(this.tz[i], this.tz[j], u);
    const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    out.x = lerp(this.px[i], this.px[j], u) - tz * d;
    out.z = lerp(this.pz[i], this.pz[j], u) + tx * d;
    out.y = this.roadHeight(i, u, d);
    out.tx = tx; out.tz = tz;
    out.heading = Math.atan2(-tx, -tz); // vehicle yaw: 0 = facing -Z
    return out;
  }

  sampleAt(s) {
    const L = this.length;
    if (this.closed) s = ((s % L) + L) % L; else s = clamp(s, 0, L - 1e-3);
    return Math.min(this.n - 1, Math.floor(s / this.ds));
  }

  // wrap-aware signed difference b - a along the track
  delta(a, b) {
    let d = b - a;
    if (this.closed) { const L = this.length; d = ((d % L) + 1.5 * L) % L - 0.5 * L; }
    return d;
  }
}
