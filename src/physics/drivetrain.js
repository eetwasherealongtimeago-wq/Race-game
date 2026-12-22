// Engine, clutch, gearbox and differentials, solved as a small 1-D rigid-body system:
// spinning shafts are bodies, couplings (clutch, gears, diffs, brakes) are constraints
// with torque limits, solved with sequential impulses every physics step.

const RPM = 60 / (2 * Math.PI);

export function lerpCurve(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    if (x <= curve[i][0]) {
      const a = curve[i - 1], b = curve[i];
      const t = (x - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return curve[curve.length - 1][1];
}

class Shaft {
  constructor(I) { this.I = I; this.inv = 1 / I; this.w = 0; this.T = 0; }
}

// A constraint: sum(J_i * w_i) = 0, accumulated impulse bounded in [lo, hi].
class Link {
  constructor(bodies, J) { this.b = bodies; this.J = J; this.lo = -Infinity; this.hi = Infinity; this.acc = 0; this.on = true;
    this.m = 0; }
  prep() {
    let k = 0;
    for (let i = 0; i < this.b.length; i++) k += this.J[i] * this.J[i] * this.b[i].inv;
    this.m = k > 0 ? 1 / k : 0;
    this.acc = 0;
  }
  solve() {
    if (!this.on) return;
    let v = 0;
    for (let i = 0; i < this.b.length; i++) v += this.J[i] * this.b[i].w;
    let l = -v * this.m;
    const old = this.acc;
    this.acc = Math.min(this.hi, Math.max(this.lo, old + l));
    l = this.acc - old;
    for (let i = 0; i < this.b.length; i++) this.b[i].w += this.J[i] * this.b[i].inv * l;
  }
}

export class Drivetrain {
  constructor(spec, wheels) {
    const e = spec.engine, g = spec.gearbox;
    this.spec = spec;
    this.e = e; this.g = g;
    this.layout = spec.drive; // 'FWD' | 'RWD' | 'AWD'
    this.engine = new Shaft(e.inertia || 0.15);
    this.out = new Shaft(0.06);
    this.engine.w = (e.idle) / RPM;
    this.wheels = wheels; // array of Shaft-like (have I, inv, w, T)
    this.gear = 1;
    this.clutch = 1; // engagement 0..1
    this.throttle = 0;
    this.boost = 0;
    this.shiftTimer = 0;
    this.shiftDir = 0;
    this.cut = 0; // limiter cut timer
    this.engineTorque = 0;
    this.clutchTorque = 0;
    this.diffInT = { f: 0, r: 0, c: 0 };
    this.overrun = 0; // for audio crackles
    this.electric = 0; // hybrid deployment 0..1
    this.links = [];
    const [FL, FR, RL, RR] = wheels;
    this.clutchLink = new Link([this.engine, this.out], [1, -1]);
    this.links.push(this.clutchLink);
    const fd = g.final;
    const diff = (carrier, l, r, ratio, d, key) => {
      const link = new Link([carrier, l, r], [-1 / ratio, 0.5, 0.5]);
      this.links.push(link);
      if (d && d.type !== 'open' && d.type !== 'viscous') {
        const lsd = new Link([l, r], [1, -1]);
        lsd.diff = d; lsd.key = key; lsd.carrierLink = link;
        this.links.push(lsd);
      }
      return link;
    };
    this.diffs = [];
    if (this.layout === 'AWD') {
      this.cf = new Shaft(0.03); this.cr = new Shaft(0.03);
      const f = spec.diffs.split ?? 0.5;
      const center = new Link([this.out, this.cf, this.cr], [-1, f, 1 - f]);
      this.links.push(center);
      this.centerLink = center;
      const cd = spec.diffs.center;
      if (cd && cd.type !== 'open' && cd.type !== 'viscous') {
        const lk = new Link([this.cf, this.cr], [1, -1]);
        lk.diff = cd; lk.key = 'c'; lk.carrierLink = center;
        this.links.push(lk);
      }
      this.fLink = diff(this.cf, FL, FR, fd, spec.diffs.front, 'f');
      this.rLink = diff(this.cr, RL, RR, fd, spec.diffs.rear, 'r');
      this.shafts = [this.engine, this.out, this.cf, this.cr, ...wheels];
    } else if (this.layout === 'FWD') {
      this.fLink = diff(this.out, FL, FR, fd, spec.diffs.front, 'f');
      this.shafts = [this.engine, this.out, ...wheels];
    } else {
      this.rLink = diff(this.out, RL, RR, fd, spec.diffs.rear, 'r');
      this.shafts = [this.engine, this.out, ...wheels];
    }
    this.brakeLinks = wheels.map(w => new Link([w], [1]));
    this.links.push(...this.brakeLinks);
    for (const l of this.links) l.prep();
  }

  get rpm() { return this.engine.w * RPM; }
  ratio(gear = this.gear) {
    const g = this.g;
    if (gear === 0) return 0;
    if (gear < 0) return -g.reverse;
    return g.ratios[gear - 1];
  }
  get gears() { return this.g.ratios.length; }

  shift(dir) {
    const ng = this.gear + dir;
    if (ng < -1 || ng > this.gears) return false;
    if (this.shiftTimer > 0) return false;
    this.gear = ng;
    this.shiftDir = dir;
    this.shiftTimer = this.g.shiftTime;
    return true;
  }
  // H-pattern shifter: neutral is immediate; a gate engages after a short shift
  selectGear(n) {
    if (n < -1 || n > this.gears || n === this.gear) return;
    if (n === 0) { if (this.gear !== 0) this.lastGear = this.gear; this.gear = 0; this.shiftDir = 0; this.shiftTimer = 0; return; }
    if (this.shiftTimer > 0) return;
    const from = this.gear || this.lastGear || 1;
    this.gear = n; this.shiftDir = n > from ? 1 : -1; this.shiftTimer = this.g.shiftTime * 0.5;
  }
  setGear(n) {
    if (n === this.gear) return;
    this.gear = n; this.shiftDir = 0; this.shiftTimer = this.g.shiftTime * 0.6;
  }

  fullTorque(rpm) {
    const e = this.e;
    let t = lerpCurve(e.curve, rpm);
    if (e.turbo) t *= 1 - e.turbo.share * (1 - this.boost);
    return t;
  }
  frictionTorque(rpm) {
    const e = this.e;
    return (e.fric0 ?? 12) + (e.fric1 ?? 7) * rpm / 1000 + (e.fric2 ?? 0.6) * (rpm / 1000) ** 2;
  }

  // brakes[i]: max brake torque per wheel (Nm). wheelT[i]: road torque on each wheel.
  step(dt, throttleIn, clutchIn, brakes, damage) {
    const e = this.e, eng = this.engine;
    const rpm = eng.w * RPM;
    let thr = throttleIn;
    // shifting: clutch open, throttle cut on upshift, blip on downshift
    if (this.shiftTimer > 0) {
      this.shiftTimer -= dt;
      if (this.shiftDir > 0) thr = 0;
      else if (this.shiftDir < 0) {
        // rev-match: blip toward the speed the new gear will demand
        const target = this.rpmInGear(this.gear) + 150;
        thr = Math.max(thr, Math.min(1, Math.max(0, (target - rpm) / 600)));
      }
    }
    // limiter
    if (this.cut > 0) { this.cut -= dt; thr = 0; }
    if (rpm > e.limiter) { this.cut = e.cutTime ?? 0.04; thr = 0; }
    // idle governor
    if (rpm < e.idle) thr = Math.max(thr, Math.min(1, (e.idle - rpm) / 250));
    this.throttle = thr;
    // turbo
    if (e.turbo) {
      const tb = e.turbo;
      let target = thr > 0.05 ? Math.min(1, Math.max(0, (rpm - tb.spool) / (tb.full - tb.spool))) * Math.min(1, thr * 1.3) : 0;
      if (tb.als && thr < 0.05 && rpm > e.idle + 1200) target = Math.max(target, 0.75);
      const tau = target > this.boost ? tb.lag : 0.35;
      this.boost += (target - this.boost) * Math.min(1, dt / tau);
    }
    const dmg = 1 - (damage?.engine || 0) * 0.35;
    const full = this.fullTorque(Math.max(rpm, e.idle * 0.8)) * dmg;
    const fric = this.frictionTorque(Math.max(rpm, 0));
    this.engineTorque = thr * full - (1 - thr) * fric - thr * fric * 0.15;
    this.overrun = thr < 0.05 && rpm > e.idle + 1500 ? 1 : 0;
    eng.T = this.engineTorque;

    // clutch engagement
    const r = this.ratio();
    let c = clutchIn;
    if (r === 0) c = 0;
    if (this.shiftTimer > 0) c = Math.min(c, this.shiftDir === 0 ? 0 : 0.0);
    else if (this.shiftTimer > -0.08) c = Math.min(c, 1 + this.shiftTimer / 0.08);
    this.clutch = c;
    const tMax = (e.clutchMax ?? Math.max(...e.curve.map(p => p[1])) * 1.8) * c;
    const cl = this.clutchLink;
    cl.on = c > 0.001;
    cl.J[1] = -r; // engine w = r * out w
    cl.lo = -tMax * dt; cl.hi = tMax * dt;

    // differential locking from last step's input torque
    for (const l of this.links) {
      if (!l.diff) continue;
      const d = l.diff;
      if (d.type === 'locked') { l.lo = -Infinity; l.hi = Infinity; continue; }
      const tin = Math.abs(this.diffInT[l.key] || 0);
      const lim = (d.preload || 0) + (d.lock || 0) * tin;
      l.lo = -lim * dt; l.hi = lim * dt;
    }
    // viscous couplings act as torques
    const visc = (a, b, d) => {
      if (!d || d.type !== 'viscous') return;
      const t = (d.visc || 30) * (a.w - b.w);
      a.T -= t; b.T += t;
    };
    const [FL, FR, RL, RR] = this.wheels;
    if (this.layout === 'AWD') { visc(this.cf, this.cr, this.spec.diffs.center); }
    visc(FL, FR, this.spec.diffs.front); visc(RL, RR, this.spec.diffs.rear);
    // hybrid front axle (electric): pushes torque into front wheels
    if (this.spec.hybrid && this.layout === 'RWD') {
      const h = this.spec.hybrid, v = this.speedEst || 0;
      const on = thr > 0.6 && v > (h.minSpeed ?? 0) && v < (h.maxSpeed ?? 1e9) ? 1 : 0;
      this.electric += (on - this.electric) * Math.min(1, dt * 6);
      // constant torque until the motor reaches its power limit
      const w = Math.max(1, (Math.abs(FL.w) + Math.abs(FR.w)) / 2);
      const t = this.electric * thr * Math.min(h.torque, (h.kw ?? 120) * 1000 / w);
      FL.T += t * 0.5; FR.T += t * 0.5;
    }

    // integrate external torques
    for (const s of this.shafts) { s.w += s.T * s.inv * dt; s.T = 0; }
    // brakes as friction against the chassis
    for (let i = 0; i < 4; i++) {
      const bl = this.brakeLinks[i];
      bl.lo = -brakes[i] * dt; bl.hi = brakes[i] * dt; bl.on = brakes[i] > 0;
    }
    for (const l of this.links) l.acc = 0;
    // re-prepare clutch (ratio changes)
    cl.prep();
    for (let it = 0; it < 14; it++) for (const l of this.links) l.solve();
    this.clutchTorque = cl.acc / dt;
    // input torque of each diff, for the next step's lock limit
    if (this.fLink) this.diffInT.f = this.fLink.acc / dt;
    if (this.rLink) this.diffInT.r = this.rLink.acc / dt;
    if (this.centerLink) this.diffInT.c = this.centerLink.acc / dt;
    if (eng.w < 0) eng.w = 0;
  }

  // set every driveline shaft from the wheel speeds (rolling starts, resets)
  sync(engineToo = true) {
    const [FL, FR, RL, RR] = this.wheels;
    const fd = this.g.final;
    const fw = (FL.w + FR.w) * 0.5 * fd, rw = (RL.w + RR.w) * 0.5 * fd;
    if (this.layout === 'AWD') {
      const f = this.spec.diffs.split ?? 0.5;
      this.cf.w = fw; this.cr.w = rw; this.out.w = f * fw + (1 - f) * rw;
    } else this.out.w = this.layout === 'FWD' ? fw : rw;
    if (engineToo) this.engine.w = Math.max(this.e.idle / RPM, this.out.w * this.ratio());
    for (const s of this.shafts) s.T = 0;
    this.shiftTimer = 0;
  }

  // engine speed the driveline would impose if the clutch were locked in a given gear
  rpmInGear(gear) { return Math.abs(this.out.w * this.ratio(gear)) * RPM; }
}

export { RPM };
