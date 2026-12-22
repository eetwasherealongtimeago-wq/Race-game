// Rigid-body vehicle: raycast suspension with anti-roll bars, transient combined-slip
// tyres, drivetrain from drivetrain.js, aerodynamics, driver assists.
// Car frame: +X right, +Y up, -Z forward. Body origin at the centre of gravity.
import { Vector3, Quaternion, Matrix3, Matrix4 } from 'three';
import { Drivetrain, RPM } from './drivetrain.js';
import { SURFACES, TYRE_TYPES, tyreIndex } from './surfaces.js';

const G = 9.81;
const AIR = 1.2;
const _v = new Vector3(), _v2 = new Vector3(), _v3 = new Vector3(), _f = new Vector3(), _r = new Vector3();
const _q = new Quaternion();
const _m3 = new Matrix3();
const _ground = { h: 0, nx: 0, ny: 1, nz: 0, surf: 0, wet: 0, bump: 0 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
// inverse of the tyre force curve on tarmac: turns a share of peak grip into a share of peak slip
const STEER_C = 1.45, STEER_B = Math.tan(Math.PI / (2 * STEER_C));

export class Wheel {
  constructor(i, pos, radius, width, spec, axle) {
    this.i = i;
    this.front = i < 2;
    this.left = i % 2 === 0;
    this.local = pos.clone(); // static wheel centre relative to CoG (car frame)
    this.radius = radius;
    this.width = width;
    this.I = spec.wheelInertia ?? (radius * radius * 14 * (this.front ? 1 : 1));
    this.inv = 1 / this.I;
    this.w = 0; this.T = 0;
    this.s = 0; this.sPrev = 0; // suspension position (+ = compressed)
    this.contact = false;
    this.Fz = 0; this.Fx = 0; this.Fy = 0;
    this.dx = 0; this.dy = 0; // tyre deflection states
    this.kappa = 0; this.alpha = 0;
    this.slipV = 0; // combined slip speed, for audio/effects
    this.steer = 0;
    this.spin = 0; // visual spin angle
    this.surf = 0;
    this.wet = 0;
    this.cp = new Vector3(); // contact point (world)
    this.n = new Vector3(0, 1, 0);
    this.fwd = new Vector3(); this.side = new Vector3();
    this.vLong = 0; this.vLat = 0;
    this.brakeScale = 1; // ABS modulation
    this.absK = 1.1;
    this.load0 = 0;
    this.bumpHit = 0;
    this.axle = axle;
  }
}

export class Vehicle {
  constructor(spec, world) {
    this.spec = spec;
    this.world = world;
    const m = spec.mass;
    this.mass = m; this.invMass = 1 / m;
    this.pos = new Vector3();
    this.q = new Quaternion();
    this.vel = new Vector3();
    this.angVel = new Vector3();
    const geo = spec.geo; // from the model: wheel centres (car frame, ground y=0), dims
    const wf = spec.weightFront;
    const zf = (geo.wheels[0].z + geo.wheels[1].z) / 2, zr = (geo.wheels[2].z + geo.wheels[3].z) / 2;
    this.wheelbase = zr - zf;
    this.cog = new Vector3(0, spec.cogHeight, zr - wf * (zr - zf)); // in model frame
    const L = geo.length, W = geo.width, H = geo.height;
    const k = spec.inertiaScale ?? 0.82; // mass sits nearer the middle than in a solid box
    this.Ib = new Vector3(m / 12 * (H * H + L * L) * k, m / 12 * (W * W + L * L) * k, m / 12 * (W * W + H * H) * k * 0.9);
    this.IbInv = new Vector3(1 / this.Ib.x, 1 / this.Ib.y, 1 / this.Ib.z);
    this.half = new Vector3(W / 2, H / 2, L / 2);
    this.boxCenter = new Vector3(0, H / 2, geo.centerZ ?? 0).sub(this.cog); // box centre relative to CoG
    const tyre = spec.tyres;
    this.tyreType = TYRE_TYPES[tyre.type] || TYRE_TYPES.road;
    this.tyreIdx = tyreIndex(tyre.type);
    this.wheels = geo.wheels.map((w, i) => {
      const p = new Vector3(w.x, w.y, w.z).sub(this.cog);
      return new Wheel(i, p, w.r, w.w, spec, i < 2 ? 0 : 1);
    });
    // static loads and spring rates from target ride frequencies
    const s = spec.susp;
    const mf = m * wf / 2, mr = m * (1 - wf) / 2;
    this.wheels.forEach(w => {
      const mc = w.front ? mf : mr;
      const f = w.front ? s.freqF : s.freqR;
      w.k = mc * (2 * Math.PI * f) ** 2;
      const z = w.front ? s.dampF : s.dampR;
      const cc = 2 * Math.sqrt(w.k * mc);
      w.cBump = cc * z * 0.7; w.cReb = cc * z * 1.3 * (s.rebound ?? 1);
      w.F0 = mc * G;
      w.load0 = w.F0;
      w.bump = s.bump ?? 0.09; w.droop = s.droop ?? 0.11;
      w.rch = (w.front ? s.rcF : s.rcR) ?? 0.08;
    });
    this.arbF = s.arbF ?? 20000; this.arbR = s.arbR ?? 15000;
    this.dt = new Drivetrain(spec, this.wheels);
    // controls
    this.input = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 1, shiftUp: false, shiftDown: false };
    this.steerAngle = 0;
    this.assists = { abs: true, tcs: true, esc: true, autoGear: true, autoClutch: true, steerAssist: true };
    // how the driver has the steering set up; see the Steering settings
    this.handling = { amount: 1, fast: 1, turnIn: 1, centre: 1, counter: 0.6 };
    this.rearNow = 0; this.rearRate = 0; this.rearSlip = 0;
    this.tcsCut = 0; this.absActive = false; this.tcsActive = false; this.escActive = false;
    this.damage = { engine: 0, steer: 0, susp: 0, gearbox: 0, total: 0, zones: [0, 0, 0, 0] };
    this.speed = 0; this.fwdSpeed = 0;
    this.time = 0;
    this.gForce = new Vector3();
    this.lastAcc = new Vector3();
    this.reverseIntent = false;
    this.airTime = 0;
    this.odometer = 0;
    this.wetness = 0;
    this.downforce = 0;
    this.Rm = new Matrix3();
    this.R4 = new Matrix4();
    this.up = new Vector3(0, 1, 0); this.fwd = new Vector3(0, 0, -1); this.right = new Vector3(1, 0, 0);
    this.collisionImpulse = 0; this.scrape = 0;
  }

  place(pos, heading) {
    this.q.setFromAxisAngle(new Vector3(0, 1, 0), heading);
    this.pos.copy(pos);
    this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    this.updateFrame();
    // settle on the ground at static ride height
    this.world.groundAt(pos.x, pos.z, _ground);
    const lowest = Math.min(...this.wheels.map(w => w.local.y - w.radius));
    this.pos.y = _ground.h - lowest + 0.01;
    this.reverseIntent = false;
    for (const w of this.wheels) { w.w = 0; w.dx = w.dy = 0; w.s = w.sPrev = 0; }
    this.dt.engine.w = this.spec.engine.idle / RPM;
    this.dt.out.w = 0;
    this.dt.gear = 1;
  }

  updateFrame() {
    this.R4.makeRotationFromQuaternion(this.q);
    this.Rm.setFromMatrix4(this.R4);
    const e = this.R4.elements;
    this.right.set(e[0], e[1], e[2]);
    this.up.set(e[4], e[5], e[6]);
    this.fwd.set(-e[8], -e[9], -e[10]);
  }

  toWorld(local, out) { return out.copy(local).applyQuaternion(this.q).add(this.pos); }

  // world inverse inertia applied to a vector
  invInertia(v, out) {
    // R * Ib^-1 * R^T * v
    _v3.copy(v).applyMatrix3(_m3.copy(this.Rm).transpose());
    _v3.multiply(this.IbInv);
    return out.copy(_v3).applyMatrix3(this.Rm);
  }

  pointVel(p, out) {
    _r.subVectors(p, this.pos);
    return out.crossVectors(this.angVel, _r).add(this.vel);
  }

  applyImpulse(J, p) {
    this.vel.addScaledVector(J, this.invMass);
    _r.subVectors(p, this.pos);
    _v2.crossVectors(_r, J);
    this.invInertia(_v2, _v2);
    this.angVel.add(_v2);
  }

  // ---------------------------------------------------------------- controls & assists
  processInput(dt) {
    const inp = this.input, A = this.assists, dtr = this.dt;
    const v = this.fwdSpeed;
    // slip angle of the rear axle and where it is heading a tenth of a second from now
    const ar = (this.wheels[2].alpha + this.wheels[3].alpha) * 0.5;
    this.rearRate += ((ar - this.rearNow) / dt - this.rearRate) * Math.min(1, dt * 25);
    this.rearNow = ar;
    this.rearSlip = ar + clamp(this.rearRate, -3, 3) * 0.1;
    // steering: rate limit and speed-sensitive limit for digital input
    const lock = this.spec.steer.lock * Math.PI / 180;
    const H = this.handling;
    let target = inp.steer * lock, reach = lock;
    if (A.steerAssist) {
      // The driver asks for a share of the grip the front tyres have. Full input holds them at
      // their best slip angle whatever the speed, measured from the way the front axle is
      // really travelling, so a slide is met with opposite lock instead of more scrub.
      const u = inp.steer, au = Math.abs(u), yaw = -this.angVel.dot(this.up);
      const ap = this.surfAp() * 1.05 * H.amount * (1 + (H.fast - 1) * clamp((Math.abs(v) - 14) / 30, 0, 1));
      const zf = (this.wheels[0].local.z + this.wheels[1].local.z) / 2;
      const dir = Math.atan2(this.vel.dot(this.right) - yaw * zf, Math.max(2, Math.abs(v))) * Math.sign(v || 1);
      const slide = dir * yaw < 0 ? clamp((Math.abs(dir) - 0.02) / 0.05, 0, 1) * H.counter : 0;
      const follow = u * dir > 0 ? Math.max(au, slide) : slide;
      // once the rear is past its best, stop asking the front for more, as a driver would
      const over = this.rearSlip * yaw > 0 && u * yaw > 0 ? clamp((Math.abs(this.rearSlip) / this.surfAp() - 0.75) / 0.7, 0, 1) * H.counter : 0;
      const ask = Math.min(1, au) * (1 - over);
      const want = Math.sign(u) * Math.atan(Math.tan(Math.asin(ask) / STEER_C) / STEER_B * ap) + follow * dir;
      const b = clamp((Math.abs(v) - 2.5) / 6, 0, 1);
      reach = lock + (Math.min(lock, ap + Math.abs(dir)) - lock) * b;
      target = clamp(target + (want - target) * b, -lock, lock);
    }
    target += this.damage.steer * 0.04;
    // keys and buttons sweep across the useful range in a fixed time; letting go is quicker
    const back = Math.abs(target) < Math.abs(this.steerAngle) || target * this.steerAngle < 0;
    const quick = this.spec.steer.ratio ?? 1;
    const rate = inp.digitalSteer ? Math.max(0.06, reach) * (back ? 7.5 * H.centre : 4.6 * H.turnIn) * quick : Math.max(7 * lock * H.turnIn * quick, 2.5);
    this.steerAngle += clamp(target - this.steerAngle, -rate * dt, rate * dt);
    // Ackermann
    const L = this.wheelbase, T = Math.abs(this.wheels[0].local.x - this.wheels[1].local.x);
    const a = this.steerAngle;
    if (Math.abs(a) > 1e-4) {
      const Rr = L / Math.tan(Math.abs(a));
      const inner = Math.atan(L / (Rr - T / 2)), outer = Math.atan(L / (Rr + T / 2));
      const s = Math.sign(a);
      // positive steer = right turn
      this.wheels[0].steer = s > 0 ? outer * s * 0.6 + a * 0.4 : inner * s * 0.6 + a * 0.4;
      this.wheels[1].steer = s > 0 ? inner * s * 0.6 + a * 0.4 : outer * s * 0.6 + a * 0.4;
    } else { this.wheels[0].steer = this.wheels[1].steer = a; }

    // gears
    if (A.autoGear) this.autoGearbox(dt);
    else {
      if (inp.gearSelect !== undefined) dtr.selectGear(inp.gearSelect);
      if (inp.shiftUp) { dtr.shift(+1); inp.shiftUp = false; }
      if (inp.shiftDown) { dtr.shift(-1); inp.shiftDown = false; }
    }
    let throttle = inp.throttle, brake = inp.brake;
    if (A.autoGear && this.reverseIntent) { const t = throttle; throttle = brake; brake = t; }

    // traction control: PI controller on the worst driven-wheel slip ratio
    this.tcsActive = false;
    if (A.tcs && throttle > 0.05) {
      let slip = 0;
      for (const w of this.wheels) {
        if (!this.isDriven(w) || !w.contact) continue;
        const sr = (w.w * w.radius - w.vLong) * (this.dt.gear < 0 ? -1 : 1) / Math.max(Math.abs(w.vLong), 4);
        if (sr > slip) slip = sr;
      }
      // sport lets the tyres reach their peak and leaves room to slide; full keeps a margin
      const use = Math.min(1, Math.abs(this.wheels[2].alpha + this.wheels[3].alpha) * 0.5 / this.surfAp());
      const target = this.surfKp() * (A.tcs === 'full' ? 0.7 - 0.25 * use : 1.05 - 0.3 * use);
      const e = (slip - target) / target;
      this._tcsI = clamp((this._tcsI || 0) + clamp(e, -1, 3) * dt * (e > 0 ? 9 : 6), 0, 0.92);
      this.tcsCut = clamp(this._tcsI + 0.5 * Math.max(0, e), 0, 0.95);
      this.tcsActive = this.tcsCut > 0.04;
    } else { this.tcsCut = 0; this._tcsI = 0; }

    // brakes per wheel
    const b = this.spec.brakes;
    const brakes = this._brakes || (this._brakes = [0, 0, 0, 0]);
    this.absActive = false;
    for (const w of this.wheels) {
      let t = brake * b.torque * (w.front ? b.bias : 1 - b.bias) / 2;
      if (A.abs && t > 0 && w.contact && Math.abs(w.vLong) > 1.5) {
        // cap brake torque near what the tyre can transmit, trimmed by measured slip
        const S = SURFACES[w.surf];
        const mu = S.grip[this.tyreIdx] * (this.spec.tyres.grip ?? 1) * (1 - S.wetLoss * w.wet);
        const kp = S.kp * this.tyreType.kp;
        const slip = -(w.w * w.radius - w.vLong) * Math.sign(w.vLong) / Math.max(Math.abs(w.vLong), 3);
        const e = (slip - kp * 0.85) / (kp * 0.85);
        w.absK = clamp(w.absK - dt * (e > 0 ? 7 * Math.min(e, 2) : 1.2 * Math.max(e, -1)), 0.45, 1.3);
        const cap = w.absK * mu * w.Fz * w.radius;
        if (t > cap) { t = cap; this.absActive = true; }
        w.brakeScale = t / Math.max(1, brake * b.torque * (w.front ? b.bias : 1 - b.bias) / 2);
      } else { w.brakeScale = 1; w.absK = Math.min(1.3, w.absK + dt * 2); }
      if (!w.front && inp.handbrake > 0) t += inp.handbrake * b.handbrake;
      brakes[w.i] = t;
    }
    // stability control: catches the car once the rear tyres are past their best slip angle by
    // braking the outside front wheel. Sport allows a real slide first, full steps in early.
    this.escActive = false;
    if (A.esc && Math.abs(v) > 6 && !(inp.handbrake > 0)) {
      const slip = this.rearSlip, ap = this.surfAp(), full = A.esc === 'full';
      const yaw = -this.angVel.dot(this.up), growing = slip * yaw > 0 ? 1 : 0;
      const mag = clamp((Math.abs(slip) / ap - (full ? 0.75 : 1.1)) * (full ? 2 : 1.4), 0, 1) * growing;
      if (mag > 0) {
        brakes[yaw > 0 ? 0 : 1] += mag * b.torque * 0.45;
        throttle *= 1 - mag * (full ? 0.85 : 0.6);
        this.escActive = mag > 0.05;
      }
    }
    // clutch; while an automatic launch is slipping, traction control trims the clutch instead of the engine
    let clutch = inp.clutch;
    if (A.autoClutch) {
      clutch = this.autoClutch(A.autoGear && this.reverseIntent ? inp.brake : inp.throttle);
      if (this.launching) {
        clutch *= 1 - this.tcsCut;
        // launch limiter keeps the engine near the launch speed
        const L = this.launchRpm;
        throttle *= clamp((L * 1.2 - dtr.rpm) / (L * 0.12), 0, 1);
      } else throttle *= 1 - this.tcsCut;
    } else throttle *= 1 - this.tcsCut;
    // held on the start line: engine free to rev, brakes on
    if (this.hold) { clutch = 0; this.launching = false; throttle = Math.min(throttle, 0.85); for (let i = 0; i < 4; i++) brakes[i] = Math.max(brakes[i], this.spec.brakes.torque * 0.5); }
    this._throttle = throttle;
    this._clutch = clutch;
    return brakes;
  }

  surfAp() {
    let ap = 0, n = 0;
    for (const w of this.wheels) if (w.contact) { ap += SURFACES[w.surf].ap; n++; }
    return (n ? ap / n : 0.12) * this.tyreType.ap;
  }

  surfKp() {
    let kp = 0, n = 0;
    for (const w of this.wheels) if (w.contact) { kp += SURFACES[w.surf].kp; n++; }
    return (n ? kp / n : 0.1) * this.tyreType.kp;
  }

  isDriven(w) {
    const d = this.spec.drive;
    return d === 'AWD' || (d === 'FWD' && w.front) || (d === 'RWD' && !w.front);
  }

  autoClutch(throttle) {
    const d = this.dt, e = this.spec.engine;
    this.launching = false;
    if (d.gear === 0) return 0;
    const rpm = d.rpm, rpmG = d.rpmInGear(d.gear);
    // locked once the gearbox side has caught up with the engine at road speed (not on wheelspin)
    const caught = Math.min(rpmG, this.roadRpm(d.gear) * 1.15);
    if (rpmG > e.idle + 200 && (caught > rpm - 250 || throttle < 0.05)) return 1;
    if (throttle < 0.05) return 0;
    // slipping launch: hold the engine near the launch speed, like a driver feeding the clutch
    const L = e.idle + (this.launchRpm - e.idle) * Math.min(1, throttle * 1.25);
    this.launching = true;
    return clamp((rpm - L * 0.82) / (L * 0.3), 0, 1);
  }

  get launchRpm() {
    const e = this.spec.engine;
    if (e.launch) return e.launch;
    return e.turbo ? Math.max(e.turbo.spool + 600, e.limiter * 0.5) : Math.max(e.idle + 1500, e.limiter * 0.42);
  }

  autoGearbox(dt) {
    const d = this.dt, e = this.spec.engine;
    const v = this.fwdSpeed;
    const thr = this.input.throttle, brk = this.input.brake;
    this._shiftWait = Math.max(0, (this._shiftWait || 0) - dt);
    // reverse handling
    if (Math.abs(v) < 1.2) {
      if (brk > 0.3 && thr < 0.05 && !this.reverseIntent && v < 0.5 && !this.hold) {
        this._revHold = (this._revHold || 0) + dt;
        if (this._revHold > 0.45) { this.reverseIntent = true; d.setGear(-1); }
      } else this._revHold = 0;
      if (this.reverseIntent && thr > 0.3 && v > -0.6) { this.reverseIntent = false; d.setGear(1); }
    }
    if (this.reverseIntent) { if (d.gear !== -1) d.setGear(-1); return; }
    if (d.gear <= 0) { d.setGear(1); return; }
    if (d.shiftTimer > 0 || this._shiftWait > 0) return;
    const rpm = Math.max(this.roadRpm(d.gear), Math.min(d.rpmInGear(d.gear), e.limiter));
    const up = e.shiftUp ?? (e.limiter - 250);
    const anyAir = this.wheels.every(w => !w.contact);
    if (rpm > up * (0.72 + 0.28 * Math.min(1, thr * 1.4)) && d.gear < d.gears && !anyAir) {
      if (thr > 0.15 || rpm > up * 0.9) { d.shift(+1); this._shiftWait = 0.35; return; }
    }
    if (d.gear > 1) {
      const lower = this.roadRpm(d.gear - 1);
      const downAt = brk > 0.1 ? e.limiter * 0.74 : (thr > 0.85 ? e.limiter * 0.68 : e.idle + 1600);
      if (lower < downAt && lower < up - 500) { d.shift(-1); this._shiftWait = brk > 0.1 ? 0.3 : 0.25; }
    }
  }

  // engine rpm the car's road speed implies in a gear (ignores wheelspin and lock-up)
  roadRpm(gear) {
    const d = this.dt;
    let r = 0, n = 0;
    for (const w of this.wheels) if (this.isDriven(w)) { r += w.radius; n++; }
    return Math.abs(this.fwdSpeed) / (r / n) * this.spec.gearbox.final * Math.abs(d.ratio(gear)) * RPM;
  }

  // ---------------------------------------------------------------- simulation step
  step(dt) {
    this.time += dt;
    this.updateFrame();
    const brakes = this.processInput(dt);
    const F = _f.set(0, -G * this.mass, 0);
    const T = this._T || (this._T = new Vector3()); T.set(0, 0, 0);
    const tyre = this.tyreType;
    const grip = this.spec.tyres.grip ?? 1, loose = this.spec.tyres.loose ?? 0, bal = this.spec.tyres.balance ?? 0;
    const wet = this.world.wetness || 0;
    let anyContact = false;
    const sw = this.wheels;
    // --- suspension & contact
    for (const w of sw) {
      _v.copy(w.local); _v.y += w.bump;
      const hp = this.toWorld(_v, w._hp || (w._hp = new Vector3()));
      // ray along body down
      const dir = _v2.copy(this.up).negate();
      const len = w.bump + w.droop + w.radius;
      let t = len;
      this.world.groundAt(hp.x, hp.z, _ground);
      // iterate intersection of the ray with the height field
      for (let it = 0; it < 3; it++) {
        const px = hp.x + dir.x * t, pz = hp.z + dir.z * t;
        this.world.groundAt(px, pz, _ground);
        const py = hp.y + dir.y * t;
        const nd = (hp.y - _ground.h) / Math.max(0.2, -dir.y);
        if (Math.abs(nd - t) < 1e-3) { t = nd; break; }
        t = nd;
        void py;
      }
      w.sPrev = w.s;
      w.surf = _ground.surf;
      w.wet = Math.max(wet, _ground.wet || 0);
      if (t < len && t > -0.5) {
        w.contact = true;
        let s = w.bump - (t - w.radius);
        w.s = Math.min(s, w.bump + 0.03);
        w.n.set(_ground.nx, _ground.ny, _ground.nz);
        w.cp.copy(hp).addScaledVector(dir, t);
        w._comp = s;
      } else {
        w.contact = false;
        w.s = Math.max(-w.droop, w.s - dt * 2.5);
        w._comp = -1;
      }
    }
    // spring + damper + anti-roll
    const arbF = this.arbF * (1 - this.damage.susp * 0.3), arbR = this.arbR;
    for (const w of sw) {
      if (!w.contact) { w.Fz = 0; continue; }
      const s = w._comp;
      const vs = (w.s - w.sPrev) / dt;
      let Fs = w.F0 + w.k * s + (vs > 0 ? w.cBump : w.cReb) * vs;
      if (s > w.bump) Fs += Math.min(s - w.bump, 0.08) * w.k * 12 + Math.max(0, vs) * w.cBump * 2;
      Fs = Math.min(Fs, w.F0 * 14);
      if (s < -w.droop) Fs = 0;
      const other = sw[w.i ^ 1];
      const arb = w.front ? arbF : arbR;
      Fs += arb * (w.s - other.s);
      w.Fz = Math.max(0, Fs);
      w.bumpHit = s > w.bump ? (s - w.bump) : 0;
      anyContact = true;
    }
    // --- tyres
    const ls = tyre.loadSens;
    for (const w of sw) {
      if (!w.contact || w.Fz <= 0) {
        w.Fx = w.Fy = 0; w.slipV = 0; w.kappa = 0; w.alpha = 0;
        w.dx *= 0.9; w.dy *= 0.9;
        continue;
      }
      const S = SURFACES[w.surf];
      // wheel heading in world, projected on the contact plane
      const c = Math.cos(w.steer), sn = Math.sin(w.steer);
      const hf = _v.copy(this.fwd).multiplyScalar(c).addScaledVector(this.right, sn);
      const n = w.n;
      w.fwd.copy(hf).addScaledVector(n, -hf.dot(n)).normalize();
      w.side.crossVectors(w.fwd, n); // right
      const vp = this.pointVel(w.cp, _v2);
      const vx = vp.dot(w.fwd), vy = vp.dot(w.side);
      w.vLong = vx; w.vLat = vy;
      const u = w.w * w.radius;
      const vsx = u - vx;
      const avx = Math.abs(vx);
      // transient slip (implicit relaxation)
      const Lx = tyre.relaxX, Ly = tyre.relaxY;
      w.dx = (w.dx + vsx * dt) / (1 + avx * dt / Lx);
      w.dy = (w.dy - vy * dt) / (1 + avx * dt / Ly);
      w.dx = clamp(w.dx, -Lx * 1.2, Lx * 1.2);
      w.dy = clamp(w.dy, -Ly * 2.5, Ly * 2.5);
      const kappa = w.dx / Lx, tana = w.dy / Ly;
      w.kappa = kappa; w.alpha = Math.atan(tana);
      // peak friction with load sensitivity, surface, wetness and damage
      const wetLoss = S.wetLoss * w.wet * (this.spec.tyres.type === 'slick' ? 1.6 : 1);
      const mu = S.grip[this.tyreIdx] * grip * (w.front ? 1 + bal : 1 - bal) * (1 + loose * S.loose) * (1 - ls * (w.Fz - w.load0) / w.load0) * (1 - wetLoss);
      const kp = S.kp * tyre.kp, ap = S.ap * tyre.ap;
      const C = S.shape * tyre.shape;
      const B = Math.tan(Math.PI / (2 * C));
      const sx = kappa / kp, sy = tana / ap;
      const rho = Math.hypot(sx, sy);
      let Fx = 0, Fy = 0;
      if (rho > 1e-6) {
        const f = Math.sin(C * Math.atan(B * rho));
        const D = mu * w.Fz;
        Fx = D * f * sx / rho * tyre.pull; // tyres drive and brake a little harder than they corner
        Fy = D * f * sy / rho * 0.97;
      }
      // low-speed damping keeps a parked car still without jitter
      const lowS = clamp(1 - avx / 3, 0, 1);
      if (lowS > 0) {
        const mc = w.Fz / G;
        Fx += lowS * vsx * mc * 8;
        Fy += -lowS * vy * mc * 14;
        const lim = mu * w.Fz;
        Fx = clamp(Fx, -lim, lim); Fy = clamp(Fy, -lim, lim);
      }
      w.Fx = Fx; w.Fy = Fy;
      w.slipV = Math.hypot(vsx, vy);
      // apply at contact point raised to the roll centre height
      const ap_ = _v3.copy(w.cp).addScaledVector(this.up, w.rch);
      const force = _v.copy(w.fwd).multiplyScalar(Fx).addScaledVector(w.side, Fy).addScaledVector(n, w.Fz);
      // sinkage drag on loose surfaces
      if (S.sink > 0 && avx > 0.1) force.addScaledVector(w.fwd, -Math.sign(vx) * S.sink * w.Fz * Math.min(1, avx / 4));
      F.add(force);
      _r.subVectors(ap_, this.pos);
      T.add(_v2.crossVectors(_r, force));
      // reaction torque on the wheel + rolling resistance
      w.T += -Fx * w.radius - Math.sign(w.w) * S.roll * w.Fz * w.radius * Math.min(1, Math.abs(w.w) * 2);
    }
    // --- drivetrain
    this.dt.speedEst = Math.abs(this.fwdSpeed);
    this.dt.step(dt, this._throttle, this._clutch, brakes, this.damage);
    for (const w of sw) w.spin += w.w * dt;

    // --- aerodynamics
    const a = this.spec.aero;
    const v2 = this.vel.lengthSq();
    if (v2 > 0.01) {
      const vlen = Math.sqrt(v2);
      F.addScaledVector(this.vel, -0.5 * AIR * a.cd * a.area * vlen);
      const vf = Math.max(0, this.vel.dot(this.fwd));
      const q = 0.5 * AIR * vf * vf;
      const dF = q * a.clF, dR = q * a.clR;
      this.downforce = dF + dR;
      const pf = this.toWorld(_v.set(0, 0, (sw[0].local.z + sw[1].local.z) / 2), this._pf || (this._pf = new Vector3()));
      const pr = this.toWorld(_v.set(0, 0, (sw[2].local.z + sw[3].local.z) / 2), this._pr || (this._pr = new Vector3()));
      const df = _v2.copy(this.up).multiplyScalar(-dF);
      F.add(df); _r.subVectors(pf, this.pos); T.add(_v3.crossVectors(_r, df));
      const dr = _v2.copy(this.up).multiplyScalar(-dR);
      F.add(dr); _r.subVectors(pr, this.pos); T.add(_v3.crossVectors(_r, dr));
    }
    // --- integrate
    this.lastAcc.copy(F).multiplyScalar(this.invMass);
    this.vel.addScaledVector(F, this.invMass * dt);
    // gyroscopic term omitted (small for cars); world inverse inertia
    const dw = this.invInertia(T, _v);
    this.angVel.addScaledVector(dw, dt);
    // light angular damping for numerical calm
    this.angVel.multiplyScalar(1 - 0.02 * dt);
    if (!anyContact) this.airTime += dt; else this.airTime = 0;
    this.pos.addScaledVector(this.vel, dt);
    const wv = this.angVel;
    _q.set(wv.x * dt * 0.5, wv.y * dt * 0.5, wv.z * dt * 0.5, 0).multiply(this.q);
    this.q.x += _q.x; this.q.y += _q.y; this.q.z += _q.z; this.q.w += _q.w;
    this.q.normalize();
    this.updateFrame();
    this.fwdSpeed = this.vel.dot(this.fwd);
    this.speed = this.vel.length();
    this.odometer += this.speed * dt;
    // g-force in car frame (excluding gravity)
    const acc = _v.copy(this.lastAcc); acc.y += G;
    this.gForce.set(acc.dot(this.right) / G, acc.dot(this.up) / G, acc.dot(this.fwd) / G);
  }

  // visual helpers
  get rpm() { return this.dt.rpm; }
  get gear() { return this.dt.gear; }
}
