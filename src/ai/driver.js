// AI driver: follows a racing line with pure-pursuit steering and a speed profile,
// shaped by a personality (pace, aggression, consistency) and occasional mistakes.
// Handles traffic by picking a passing side, holding position alongside and braking
// for slower cars directly ahead.
import { clamp, lerp, mulberry32 } from '../world/noise.js';
import { SpeedProfile, carCapability } from './line.js';

const _p = {}, _loc = {};

export class AIDriver {
  constructor(vehicle, track, line, persona, opts = {}) {
    this.v = vehicle;
    this.track = track;
    this.line = line;
    this.p = persona; // { name, pace 0.9..1, aggression 0..1, consistency 0..1, wet 0..1 }
    this.rnd = mulberry32(persona.seed || 1);
    this.cap = carCapability(vehicle.spec);
    this.wetness = opts.wetness ?? 0;
    this.rebuildProfile();
    this.hint = 0;
    this.s = 0; this.d = 0;
    this.offset = 0; // racecraft lateral offset from the line
    this.offsetTarget = 0;
    this.mistake = null;
    this.mistakeTimer = 8 + this.rnd() * 20;
    this.started = false;
    this.reaction = 0.18 + (1 - persona.consistency) * 0.35 + this.rnd() * 0.15;
    this.stuck = 0;
    this.recover = 0;
    // assists for AI: keep traction and ABS, steer unassisted
    vehicle.assists.steerAssist = false;
    vehicle.assists.esc = 'full'; vehicle.assists.tcs = 'full';
  }

  rebuildProfile() {
    const pace = clamp(this.p.pace - this.wetness * (1 - this.p.wet) * 0.06, 0.8, 1.02);
    this.prof = new SpeedProfile(this.line, this.cap, { pace, wetness: this.wetness });
  }

  setWetness(w) {
    if (Math.abs(w - this.wetness) > 0.08) { this.wetness = w; this.rebuildProfile(); }
  }

  // others: array of { s, d, speed, vehicle } for nearby cars
  update(dt, others, raceStarted) {
    const v = this.v, t = this.track, inp = v.input;
    const L = t.locateNear(v.pos.x, v.pos.z, this.hint, _loc);
    if (Math.abs(L.d) > t.w[L.i] + 40) { const g = t.locate(v.pos.x, v.pos.z, _loc); if (g) Object.assign(L, g); }
    this.hint = L.i;
    this.s = L.s; this.d = L.d;
    const speed = v.fwdSpeed;
    if (!raceStarted) { inp.throttle = 0; inp.brake = 1; inp.steer = 0; return; }
    if (this.reaction > 0) { this.reaction -= dt; inp.brake = 0; inp.throttle = 0.3; return; }

    // --- traffic
    this.traffic(others, speed);
    this.offset += clamp(this.offsetTarget - this.offset, -2.2 * dt, 2.2 * dt);

    // --- mistakes
    this.mistakeTimer -= dt;
    if (this.mistakeTimer <= 0 && !this.mistake) {
      const rate = 0.25 + (1 - this.p.consistency) * 1.4;
      if (this.rnd() < rate * 0.35) {
        const kind = this.rnd();
        this.mistake = kind < 0.45 ? { type: 'late', t: 2.5 } : kind < 0.8 ? { type: 'wide', t: 3, side: this.rnd() < 0.5 ? -1 : 1 } : { type: 'slow', t: 4 };
      }
      this.mistakeTimer = 10 + this.rnd() * 25;
    }
    let speedMul = 1, brakeLate = 0, extraOff = 0;
    if (this.mistake) {
      const m = this.mistake;
      m.t -= dt;
      if (m.type === 'late') brakeLate = 14;
      if (m.type === 'wide') extraOff = m.side * Math.min(1.6, (3 - m.t) * 1.2);
      if (m.type === 'slow') speedMul = 0.93;
      if (m.t <= 0) this.mistake = null;
    }

    // --- steering: pure pursuit on the line plus offset
    const la = clamp(Math.abs(speed) * 0.42 + 4, 6, 42);
    const sAhead = this.s + la;
    const i2 = t.sampleAt(sAhead);
    const w2 = t.w[i2];
    const dLine = this.lineOffset(sAhead) + this.offset + extraOff;
    t.pointAt(sAhead, clamp(dLine, -w2 + 0.9, w2 - 0.9), _p);
    const dx = _p.x - v.pos.x, dz = _p.z - v.pos.z;
    const lx = dx * v.right.x + dz * v.right.z; // right
    const lf = dx * v.fwd.x + dz * v.fwd.z; // forward
    const ld2 = lx * lx + lf * lf;
    const wb = v.wheelbase;
    let delta = Math.atan(2 * wb * lx / Math.max(4, ld2));
    // damp yaw: blend in the yaw-rate error
    const yaw = -v.angVel.dot(v.up);
    const wantYaw = speed * Math.tan(delta) / wb;
    delta += clamp((wantYaw - yaw) * 0.11, -0.07, 0.07);
    const lock = v.spec.steer.lock * Math.PI / 180;
    inp.steer = clamp(delta / lock, -1, 1);
    inp.digitalSteer = false;

    // --- speed
    const ahead = Math.max(0, speed) * 0.25 + 2 - brakeLate;
    let vt = this.prof.at(this.s + ahead) * speedMul;
    vt = Math.min(vt, this.trafficSpeed ?? Infinity);
    // stay on track: if far off line, slow down a bit
    const off = Math.abs(this.d) - t.w[L.i];
    // (gently: hard braking with a wheel on the grass spins the car)
    if (off > 0) vt = Math.min(vt, Math.max(18 + 10 / (1 + off), speed - 0.8 - 2 * Math.max(0, off - 0.6)));
    const err = vt - speed;
    if (err > 0.4) { inp.throttle = clamp(0.35 + err * 0.25, 0, 1); inp.brake = 0; }
    else if (err > -1.2) { inp.throttle = clamp(0.25 + err * 0.3, 0, 0.6); inp.brake = 0; }
    else { inp.throttle = 0; inp.brake = clamp(-err * 0.22, 0, 1); }
    // running wide on the way out of a corner: ease off until the car comes back
    const wide = this.d - (this.lineOffset(this.s) + this.offset + extraOff), away = wide - (this.wide0 ?? wide);
    this.wide0 = wide;
    const slack = off > -0.7 ? 0.4 : 1; // sooner near the edge of the road
    if (Math.abs(wide) > slack && wide * away > 0 && speed > 15) inp.throttle = Math.min(inp.throttle, clamp(1 - (Math.abs(wide) - slack) * 0.6, 0, 1));
    // squeeze the throttle back when the rear tyres are working near their limit
    const rear = Math.abs(v.rearSlip) / v.surfAp();
    if (rear > 0.75 && speed > 10) inp.throttle = Math.min(inp.throttle, clamp(1 - (rear - 0.75) * 2.2, 0.15, 1));
    inp.handbrake = 0;

    // --- stuck recovery: reverse out when not moving with throttle applied
    if (this.recover > 0) {
      this.recover -= dt;
      inp.throttle = 0; inp.brake = 0.9; inp.steer = -inp.steer;
      return;
    }
    if (Math.abs(speed) < 1.5 && inp.throttle > 0.3) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 2.5) { this.stuck = 0; this.recover = 2.2; }
  }

  lineOffset(s) {
    const t = this.track;
    const f = (t.closed ? ((s % t.length) + t.length) % t.length : clamp(s, 0, t.length - 1)) / t.ds;
    const i = Math.min(t.n - 1, Math.floor(f));
    return lerp(this.line.d[i], this.line.d[t.idx(i + 1)], f - i);
  }

  traffic(others, speed) {
    const t = this.track;
    this.trafficSpeed = Infinity;
    let target = 0;
    let blocked = false;
    for (const o of others) {
      if (o.vehicle === this.v) continue;
      const ds = t.delta(this.s, o.s);
      const dd = o.d - (this.d);
      if (ds > -8 && ds < 45) {
        const sameLane = Math.abs(dd) < 2.3;
        if (ds > 0 && sameLane) {
          // closing on a car ahead
          const closing = speed - o.speed;
          if (closing > -1 && ds < 30) {
            // try to pass on the side with more room
            const myD = this.d;
            const room = t.w[t.sampleAt(o.s)];
            const left = o.d + room, right = room - o.d;
            const side = (right > left ? 1 : -1);
            const can = this.p.aggression > 0.25 || ds < 12;
            if (can) target = clamp((o.d - this.lineOffset(o.s)) + side * 2.6, -room, room);
            if (ds < 6 + speed * 0.35 && Math.abs(dd) < 1.9) {
              blocked = true;
              this.trafficSpeed = Math.min(this.trafficSpeed, o.speed - 0.5 + (ds - 6) * 0.3);
            }
            void myD;
          }
        } else if (ds > -6 && ds < 6 && Math.abs(dd) < 3.4) {
          // alongside: keep a car-width gap
          target = clamp(target - Math.sign(dd || 1) * (3.4 - Math.abs(dd)) * 1.2, -4, 4);
        }
      }
    }
    if (!blocked && Math.abs(target) < 0.01) target = 0;
    this.offsetTarget = target;
  }
}

// A small field of named drivers with distinct styles.
export const DRIVERS = [
  { name: 'Elena Varga', pace: 0.985, aggression: 0.55, consistency: 0.9, wet: 0.8 },
  { name: 'Tomas Lindqvist', pace: 0.975, aggression: 0.35, consistency: 0.95, wet: 0.9 },
  { name: 'Marco Bellini', pace: 0.98, aggression: 0.85, consistency: 0.7, wet: 0.6 },
  { name: 'Aiko Tanabe', pace: 0.97, aggression: 0.5, consistency: 0.92, wet: 0.75 },
  { name: 'Rhys Morgan', pace: 0.965, aggression: 0.65, consistency: 0.8, wet: 0.95 },
  { name: 'Lucie Martin', pace: 0.96, aggression: 0.4, consistency: 0.88, wet: 0.7 },
  { name: 'Diego Ferreira', pace: 0.955, aggression: 0.75, consistency: 0.65, wet: 0.65 },
  { name: 'Jonas Becker', pace: 0.95, aggression: 0.3, consistency: 0.93, wet: 0.6 },
  { name: 'Sofia Russo', pace: 0.945, aggression: 0.6, consistency: 0.78, wet: 0.85 },
  { name: 'Pieter de Vries', pace: 0.94, aggression: 0.45, consistency: 0.85, wet: 0.7 },
  { name: 'Hana Novak', pace: 0.93, aggression: 0.5, consistency: 0.82, wet: 0.8 },
  { name: 'Callum Reid', pace: 0.925, aggression: 0.7, consistency: 0.7, wet: 0.9 },
].map((d, i) => ({ ...d, seed: 1000 + i * 97 }));
