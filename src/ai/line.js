// Racing line and speed profile. The line is a minimum-curvature path found by relaxing
// lateral offsets towards the chord of their neighbours; the speed profile comes from the
// grip limit in each corner plus forward (traction, power) and backward (braking) passes
// that share a friction ellipse.
import { SURFACES, tyreIndex } from '../physics/surfaces.js';
import { clamp, lerp } from '../world/noise.js';

const G = 9.81;

export class RacingLine {
  constructor(track, opts = {}) {
    this.track = track;
    const n = track.n;
    this.n = n;
    this.margin = opts.margin ?? 1.1;
    this.d = new Float32Array(n);
    this.x = new Float32Array(n); this.z = new Float32Array(n);
    this.k = new Float32Array(n);
    this.relax();
  }

  relax() {
    const t = this.track, n = this.n, d = this.d;
    const lim = i => Math.max(0, t.w[i] - this.margin);
    const pos = i => {
      // right = (-tz, tx)
      this.x[i] = t.px[i] - t.tz[i] * d[i];
      this.z[i] = t.pz[i] + t.tx[i] * d[i];
    };
    for (let i = 0; i < n; i++) pos(i);
    const scales = [48, 32, 20, 12, 7];
    for (const k of scales) {
      for (let pass = 0; pass < 60; pass++) {
        for (let i = 0; i < n; i++) {
          if (!t.closed && (i < k || i >= n - k)) continue;
          const a = t.idx(i - k), b = t.idx(i + k);
          const mx = (this.x[a] + this.x[b]) / 2, mz = (this.z[a] + this.z[b]) / 2;
          const nd = (mx - t.px[i]) * -t.tz[i] + (mz - t.pz[i]) * t.tx[i];
          const L = lim(i);
          d[i] = clamp(lerp(d[i], nd, 0.6), -L, L);
          pos(i);
        }
      }
    }
    // curvature of the line
    for (let i = 0; i < n; i++) {
      const a = t.idx(i - 3), b = t.idx(i + 3);
      if (!t.closed && (i < 3 || i >= n - 3)) { this.k[i] = t.curv[i]; continue; }
      const ax = this.x[i] - this.x[a], az = this.z[i] - this.z[a];
      const bx = this.x[b] - this.x[i], bz = this.z[b] - this.z[i];
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      const cr = (ax * bz - az * bx) / (la * lb);
      this.k[i] = Math.asin(clamp(cr, -1, 1)) / ((la + lb) / 2);
    }
    // light smoothing
    const k2 = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let j = -3; j <= 3; j++) { const q = t.closed ? t.idx(i + j) : i + j; if (q < 0 || q >= n) continue; s += this.k[q]; c++; }
      k2[i] = s / c;
    }
    this.k = k2;
  }
}

// Car capability summary used by the speed profile.
export function carCapability(spec) {
  const e = spec.engine;
  let pmax = 0;
  for (const [rpm, tq] of e.curve) pmax = Math.max(pmax, rpm * tq * Math.PI / 30);
  if (spec.hybrid) pmax += (spec.hybrid.kw ?? 120) * 1000 * 0.6;
  const driven = spec.drive === 'AWD' ? 1 : spec.drive === 'FWD' ? spec.weightFront * 0.95 : (1 - spec.weightFront) * 1.05;
  const a = spec.aero;
  // tyres gain less grip from each extra unit of load, so added downforce counts for part
  const own = spec.stockCl ?? a.clF + a.clR, cl = own + (a.clF + a.clR - own) * 0.55;
  return {
    mass: spec.mass + 75,
    power: pmax * 0.86,
    driven,
    cd: 0.5 * 1.2 * a.cd * a.area,
    cl: 0.5 * 1.2 * cl,
    tyreIdx: tyreIndex(spec.tyres.type),
    grip: spec.tyres.grip ?? 1,
    loose: spec.tyres.loose ?? 0,
    wetLoss: spec.tyres.type === 'slick' ? 1.6 : 1, // as in the tyre model
    brakeG: spec.brakeG ?? 1.1,
  };
}

// Speed profile along a racing line for a car. pace scales usable grip (driver skill).
export class SpeedProfile {
  constructor(line, cap, opts = {}) {
    const t = line.track, n = line.n;
    this.line = line; this.n = n;
    const pace = opts.pace ?? 0.95;
    const wet = opts.wetness ?? 0;
    const v = new Float32Array(n);
    const mu = new Float32Array(n);
    const vtop = opts.vtop ?? 95;
    const ds = t.ds;
    // vertical curvature of the road (negative over crests, positive in dips)
    const kv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = t.idx(i - 4), b = t.idx(i + 4);
      kv[i] = (!t.closed && (i < 4 || i >= n - 4)) ? 0 : (t.py[a] - 2 * t.py[i] + t.py[b]) / (16 * ds * ds);
    }
    const kv2 = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = -6; j <= 6; j++) { const q = t.closed ? t.idx(i + j) : i + j; if (q < 0 || q >= n) continue; s += kv[q]; c++; } kv2[i] = s / c; }
    this.kv = kv2;
    for (let i = 0; i < n; i++) {
      const S = SURFACES[t.surf[i]];
      mu[i] = S.grip[cap.tyreIdx] * cap.grip * (1 + cap.loose * S.loose) * (1 - S.wetLoss * wet * cap.wetLoss) * pace * 0.93;
      const k = Math.abs(line.k[i]);
      const den = k - mu[i] * cap.cl / cap.mass - mu[i] * kv2[i];
      v[i] = den > 1e-5 ? Math.min(vtop, Math.sqrt(mu[i] * G / den)) : vtop;
      // over a crest, stay planted if the road turns soon after
      if (kv2[i] < -1e-3) {
        let kmax = 0;
        for (let j = 0; j < 45; j++) { const q = t.closed ? t.idx(i + j) : Math.min(n - 1, i + j); kmax = Math.max(kmax, Math.abs(line.k[q])); }
        const keep = kmax > 1 / 350 ? 0.55 : 0.0;
        if (keep > 0) v[i] = Math.min(v[i], Math.sqrt((1 - keep) * G / -kv2[i]));
      }
    }
    const gEff = (i, vv) => Math.max(0.2 * G, G + vv * vv * kv2[i]);
    const latFrac = (i, vv) => clamp(vv * vv * Math.abs(line.k[i]) / (mu[i] * (gEff(i, vv) + cap.cl * vv * vv / cap.mass)), 0, 1);
    const passes = t.closed ? 2 : 1;
    // backward pass (braking)
    for (let p = 0; p < passes; p++) {
      for (let q = n - 1; q >= 0; q--) {
        const i = q, j = t.idx(i + 1);
        if (!t.closed && i === n - 1) continue;
        const vj = v[j];
        const down = cap.cl * vj * vj / cap.mass;
        const amax = Math.min(mu[i] * (gEff(j, vj) + down), cap.brakeG * G) + cap.cd * vj * vj / cap.mass;
        const lf = latFrac(j, vj);
        const fall = Math.max(0, (t.py[i] - t.py[j]) / ds); // downhill takes away braking
        const a = Math.max(1, amax * Math.sqrt(Math.max(0.05, 1 - lf * lf)) * 0.92 - G * fall);
        v[i] = Math.min(v[i], Math.sqrt(vj * vj + 2 * a * ds));
      }
    }
    // forward pass (traction and power)
    if (!t.closed) v[0] = 0;
    for (let p = 0; p < passes; p++) {
      for (let i = 0; i < n; i++) {
        const j = t.idx(i + 1);
        if (!t.closed && i === n - 1) continue;
        const vi = Math.max(1, v[i]);
        const down = cap.cl * vi * vi / cap.mass;
        const trac = mu[i] * (gEff(i, vi) + down) * cap.driven;
        const pw = cap.power / (cap.mass * vi);
        const drag = cap.cd * vi * vi / cap.mass;
        const lf = latFrac(i, vi);
        const a = Math.max(0, Math.min(trac * Math.sqrt(Math.max(0.05, 1 - lf * lf)), pw) - drag);
        v[j] = Math.min(v[j], Math.sqrt(vi * vi + 2 * a * ds));
      }
    }
    this.v = v;
    // estimated time over [s0, s1)
    this.time = (s0 = 0, s1 = t.length) => {
      let tt = 0;
      const i0 = Math.floor(s0 / ds), i1 = Math.min(n - 1, Math.floor(s1 / ds));
      for (let i = i0; i < i1; i++) tt += ds / Math.max(1, (v[i] + v[i + 1]) / 2);
      return tt;
    };
  }
  at(s) {
    const t = this.line.track;
    const f = (t.closed ? ((s % t.length) + t.length) % t.length : clamp(s, 0, t.length - 1)) / t.ds;
    const i = Math.min(this.n - 1, Math.floor(f)), u = f - i;
    return lerp(this.v[i], this.v[t.idx(i + 1)], u);
  }
}
