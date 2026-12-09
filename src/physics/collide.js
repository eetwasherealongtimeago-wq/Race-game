// Contacts that the suspension does not handle: body against ground (scrapes, rollovers),
// track barriers and walls, round obstacles (trees, posts) and car against car. Impulses
// feed damage zones and impact events for audio and effects.
import { Vector3 } from 'three';

const _a = new Vector3(), _b = new Vector3(), _n = new Vector3(), _r1 = new Vector3(), _r2 = new Vector3();
const _vp = new Vector3(), _J = new Vector3(), _t = new Vector3(), _c = new Vector3();
const _g = {}, _loc = {}, _k = new Vector3();

// effective inverse mass of a body at point p along direction n
function kInv(v, p, n) {
  _r1.subVectors(p, v.pos).cross(n);
  v.invInertia(_r1, _r2);
  _r2.cross(_k.subVectors(p, v.pos));
  return v.invMass + n.dot(_r2);
}

export class ObstacleSet {
  constructor(list, cell = 10) {
    this.cell = cell;
    this.map = new Map();
    this.list = list; // {x, z, r, h, kind}
    list.forEach((o, i) => {
      const x0 = Math.floor((o.x - o.r) / cell), x1 = Math.floor((o.x + o.r) / cell);
      const z0 = Math.floor((o.z - o.r) / cell), z1 = Math.floor((o.z + o.r) / cell);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const k = x * 73856093 ^ z * 19349663;
        let a = this.map.get(k); if (!a) this.map.set(k, a = []);
        a.push(i);
      }
    });
  }
  near(x, z, out) {
    out.length = 0;
    const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const a = this.map.get((cx + dx) * 73856093 ^ (cz + dz) * 19349663);
      if (a) for (const i of a) if (!out.includes(i)) out.push(i);
    }
    return out;
  }
}

export class Collisions {
  constructor(track, obstacles) {
    this.track = track;
    this.obs = obstacles || new ObstacleSet([]);
    this.events = []; // {x,y,z, strength, kind, vehicle}
    this._near = [];
  }

  // collision box: from ground clearance to roof, over the model length and width
  static setupBox(v) {
    const g = v.spec.geo;
    const clear = Math.min(...g.wheels.map(w => w.r)) * 0.55;
    const H = g.height;
    v.colHalf = new Vector3(g.width / 2 * 0.96, (H - clear) / 2, g.length / 2 * 0.98);
    v.colCenter = new Vector3(0, (H + clear) / 2, g.centerZ ?? 0).sub(v.cog);
    v.trackHint = 0;
  }

  corners(v, out) {
    const h = v.colHalf, c = v.colCenter;
    let k = 0;
    for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) for (let sz = -1; sz <= 1; sz += 2) {
      const p = out[k] || (out[k] = new Vector3());
      p.set(c.x + sx * h.x, c.y + sy * h.y, c.z + sz * h.z);
      v.toWorld(p, p);
      k++;
    }
    // mid points of the long bottom and top edges (long cars ground out in the middle)
    for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) {
      const p = out[k] || (out[k] = new Vector3());
      p.set(c.x + sx * h.x, c.y + sy * h.y, c.z);
      v.toWorld(p, p); k++;
    }
    out.length = k;
    return out;
  }

  // single-body impulse against static geometry
  resolveStatic(v, p, n, pen, e, mu, kind) {
    const vp = v.pointVel(p, _vp);
    const vn = vp.dot(n);
    // positional correction (split so several contacts don't overshoot)
    v.pos.addScaledVector(n, Math.min(pen, 0.3) * 0.5);
    if (vn >= 0) return 0;
    const k = kInv(v, p, n);
    const jn = -(1 + e) * vn / k;
    _J.copy(n).multiplyScalar(jn);
    // friction
    _t.copy(vp).addScaledVector(n, -vn);
    const vt = _t.length();
    if (vt > 1e-4) {
      _t.multiplyScalar(1 / vt);
      const kt = kInv(v, p, _t);
      const jt = Math.min(vt / kt, mu * jn);
      _J.addScaledVector(_t, -jt);
    }
    v.applyImpulse(_J, p);
    this.hit(v, p, jn, kind, n);
    return jn;
  }

  hit(v, p, jn, kind, n) {
    const dv = jn * v.invMass;
    if (dv > 1.2) this.events.push({ x: p.x, y: p.y, z: p.z, strength: dv, kind, vehicle: v });
    if (v.damageEnabled === false) return;
    if (dv > 2.5) {
      // zone from the contact direction in the car frame: 0 front, 1 rear, 2 left, 3 right
      _c.subVectors(p, v.pos);
      const lf = _c.dot(v.fwd) / v.colHalf.z, lr = _c.dot(v.right) / v.colHalf.x;
      const zone = Math.abs(lf) > Math.abs(lr) ? (lf > 0 ? 0 : 1) : (lr < 0 ? 2 : 3);
      const amt = Math.min(0.5, (dv - 2.5) ** 1.5 * 0.012) * (v.damageScale ?? 1);
      const d = v.damage;
      d.zones[zone] = Math.min(1, d.zones[zone] + amt);
      if (zone === 0) { d.engine = Math.min(1, d.engine + amt * 0.6); d.steer += (lr > 0 ? 1 : -1) * amt * 0.5; }
      if (zone >= 2 && Math.abs(lf) > 0.55) { d.susp = Math.min(1, d.susp + amt * 0.7); d.steer += (zone === 2 ? 1 : -1) * amt * 0.35 * (lf > 0 ? 1 : 0); }
      if (dv > 9) d.gearbox = Math.min(1, d.gearbox + amt * 0.4);
      d.steer = Math.max(-1, Math.min(1, d.steer));
      d.total = Math.min(1, (d.zones[0] + d.zones[1] + d.zones[2] + d.zones[3]) / 2.2);
    }
  }

  step(vehicles) {
    this.events.length = 0;
    const tr = this.track;
    for (const v of vehicles) {
      if (!v.colHalf) Collisions.setupBox(v);
      const cs = this.corners(v, v._corners || (v._corners = []));
      // body vs ground
      for (const p of cs) {
        tr.groundAt(p.x, p.z, _g);
        if (p.y < _g.h) {
          _n.set(_g.nx, _g.ny, _g.nz);
          const pen = (_g.h - p.y) * _g.ny;
          this.resolveStatic(v, p, _n, pen, 0.1, 0.55, 'ground');
        }
      }
      // barriers: use the four horizontal corners at mid height
      const L = tr.locateNear(v.pos.x, v.pos.z, v.trackHint || 0, _loc);
      if (Math.abs(L.d) > tr.w[L.i] + 60) { const g = tr.locate(v.pos.x, v.pos.z, _loc); if (g) Object.assign(L, g); }
      v.trackHint = L.i;
      v.trackS = L.s; v.trackD = L.d;
      const maxBar = Math.min(tr.barL[L.i], tr.barR[L.i]);
      if (Math.abs(L.d) + v.colHalf.z + 2 > maxBar) {
        for (let k = 0; k < 8; k++) {
          const p = cs[k];
          const Lc = tr.locateNear(p.x, p.z, L.i, _loc);
          const j = Lc.u < 0.5 ? Lc.i : tr.idx(Lc.i + 1);
          const right = Lc.d > 0;
          const bar = right ? tr.barR[j] : tr.barL[j];
          const pen = Math.abs(Lc.d) - bar;
          if (pen > 0 && pen < 3) {
            // normal points back towards the road
            const sgn = right ? -1 : 1;
            _n.set(-Lc.tz * sgn, 0, Lc.tx * sgn);
            this.resolveStatic(v, p, _n, pen, 0.25, 0.3, 'barrier');
          }
        }
      }
      // obstacles (trees, poles, rocks)
      if (this.obs.list.length) {
        const near = this.obs.near(v.pos.x, v.pos.z, this._near);
        for (const oi of near) {
          const o = this.obs.list[oi];
          // closest point of the car's horizontal box to the obstacle centre
          _c.set(o.x - v.pos.x, 0, o.z - v.pos.z);
          const lx = _c.dot(v.right), lz = _c.x * -v.fwd.x + _c.z * -v.fwd.z; // model z (+ = rear)
          const cx = v.colCenter.x, cz = v.colCenter.z, hx = v.colHalf.x, hz = v.colHalf.z;
          const qx = Math.max(cx - hx, Math.min(cx + hx, lx)), qz = Math.max(cz - hz, Math.min(cz + hz, lz));
          const ddx = lx - qx, ddz = lz - qz;
          const dist = Math.hypot(ddx, ddz);
          if (dist < o.r) {
            // contact point on the car (world), normal from obstacle to car
            const wx = v.pos.x + v.right.x * qx - v.fwd.x * qz, wz = v.pos.z + v.right.z * qx - v.fwd.z * qz;
            let nx, nz;
            if (dist > 1e-4) {
              nx = wx - o.x; nz = wz - o.z; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
            } else { nx = v.pos.x - o.x; nz = v.pos.z - o.z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; }
            _n.set(nx, 0, nz);
            _a.set(wx, v.pos.y + v.colCenter.y * 0.5, wz);
            this.resolveStatic(v, _a, _n, o.r - dist, 0.2, 0.4, o.kind || 'tree');
          }
        }
      }
    }
    // car vs car
    for (let i = 0; i < vehicles.length; i++) for (let j = i + 1; j < vehicles.length; j++) this.carCar(vehicles[i], vehicles[j]);
  }

  carCar(A, B) {
    const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z;
    const rA = Math.hypot(A.colHalf.x, A.colHalf.z), rB = Math.hypot(B.colHalf.x, B.colHalf.z);
    if (dx * dx + dz * dz > (rA + rB) ** 2) return;
    if (Math.abs(B.pos.y - A.pos.y) > 2) return;
    // 2D SAT on the four box axes
    const boxes = [A, B].map(v => {
      const c = _c.copy(v.colCenter); v.toWorld(c, c);
      return { cx: c.x, cz: c.z, ax: [v.right.x, v.right.z], az: [v.fwd.x, v.fwd.z], hx: v.colHalf.x, hz: v.colHalf.z, y: c.y };
    });
    const proj = (b, ux, uz) => b.hx * Math.abs(b.ax[0] * ux + b.ax[1] * uz) + b.hz * Math.abs(b.az[0] * ux + b.az[1] * uz);
    let best = Infinity, bn = null;
    const cdx = boxes[1].cx - boxes[0].cx, cdz = boxes[1].cz - boxes[0].cz;
    for (const b of boxes) for (const ax of [b.ax, b.az]) {
      const ov = proj(boxes[0], ax[0], ax[1]) + proj(boxes[1], ax[0], ax[1]) - Math.abs(cdx * ax[0] + cdz * ax[1]);
      if (ov <= 0) return;
      if (ov < best) { best = ov; const s = Math.sign(cdx * ax[0] + cdz * ax[1]) || 1; bn = [ax[0] * s, ax[1] * s]; }
    }
    // contact point: deepest corner of either box along the normal
    const corner = (b, sgn) => {
      let bestD = -Infinity, px = 0, pz = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = b.cx + b.ax[0] * b.hx * sx + b.az[0] * b.hz * sz, z = b.cz + b.ax[1] * b.hx * sx + b.az[1] * b.hz * sz;
        const d = (x * bn[0] + z * bn[1]) * sgn;
        if (d > bestD) { bestD = d; px = x; pz = z; }
      }
      return [px, pz];
    };
    const pa = corner(boxes[0], 1), pb = corner(boxes[1], -1);
    const px = (pa[0] + pb[0]) / 2, pz = (pa[1] + pb[1]) / 2;
    const py = (A.pos.y + B.pos.y) / 2 + 0.05; // bumpers meet near CoG height, so contact does not roll cars over
    const p = _b.set(px, py, pz);
    _n.set(bn[0], 0, bn[1]); // from A to B
    // separate
    const tot = A.invMass + B.invMass;
    A.pos.addScaledVector(_n, -best * A.invMass / tot * 0.6);
    B.pos.addScaledVector(_n, best * B.invMass / tot * 0.6);
    const va = A.pointVel(p, _vp).clone(), vb = B.pointVel(p, _a);
    const rel = _t.subVectors(vb, va);
    const vn = rel.dot(_n);
    if (vn >= 0) return;
    const k = kInv(A, p, _n) + kInv(B, p, _n);
    const e = 0.2;
    const jn = -(1 + e) * vn / k;
    _J.copy(_n).multiplyScalar(jn);
    // friction
    const tv = rel.addScaledVector(_n, -vn);
    const vt = tv.length();
    if (vt > 1e-4) {
      tv.multiplyScalar(1 / vt);
      const jt = Math.min(vt / (kInv(A, p, tv) + kInv(B, p, tv)), 0.3 * jn);
      _J.addScaledVector(tv, jt);
    }
    B.applyImpulse(_J, p);
    _J.negate();
    A.applyImpulse(_J, p);
    this.hit(A, p, jn, 'car', _n);
    this.hit(B, p, jn, 'car', _n);
  }
}
