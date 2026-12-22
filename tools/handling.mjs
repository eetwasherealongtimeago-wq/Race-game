// Measures how cars feel with player controls on a flat road, without a browser.
// node tools/handling.mjs [--off] <car>[:part=level,...] ...     --off turns the driving aids off
import fs from 'fs';
import * as THREE from 'three';
import { Vehicle } from '../src/physics/vehicle.js';
import { CARS, CAR_BY_ID, buildSpec, geoFromMeta } from '../src/data/cars.js';
import { upgradedCar } from '../src/data/upgrades.js';

const args = process.argv.slice(2), off = args.includes('--off'), ids = args.filter(a => !a.startsWith('--'));
const DT = 1 / 360, KMH = 3.6;
const flat = { wetness: 0, groundAt: (x, z, o) => Object.assign(o, { h: 0, nx: 0, ny: 1, nz: 0, surf: 0, wet: 0, bump: 0 }) };

export function make(sp, assists = {}) {
  const [id, what] = sp.split(':');
  const car = upgradedCar(CAR_BY_ID[id], what ? Object.fromEntries(what.split(',').map(x => x.split('=')).map(([k, v]) => [k, +v])) : {});
  const geo = geoFromMeta(JSON.parse(fs.readFileSync(new URL(`../assets/cars/${id}.json`, import.meta.url))));
  const v = new Vehicle(buildSpec(car, geo, {}), flat);
  v.place(new THREE.Vector3(0, 0, 0), 0);
  Object.assign(v.assists, { abs: true, tcs: !off, esc: !off, autoGear: true, autoClutch: true, steerAssist: !off, ...assists });
  v.input.digitalSteer = false;
  for (let i = 0; i < 180; i++) v.step(DT);
  return v;
}
// rolling start at a speed, in the gear the automatic would pick
export function roll(v, ms) {
  v.vel.copy(v.fwd).multiplyScalar(ms); v.fwdSpeed = v.speed = ms;
  for (const w of v.wheels) w.w = ms / w.radius;
  let g = 1; while (g < v.dt.gears && v.roadRpm(g) > (v.spec.engine.shiftUp ?? v.spec.engine.limiter - 250) * 0.97) g++;
  v.dt.gear = g; v.dt.sync(); v.dt.boost = 1;
}
// hold a speed with a simple cruise control while `fn` runs
const hold = (v, ms) => { const e = ms - v.fwdSpeed; v.input.throttle = Math.max(0, Math.min(1, 0.25 + e * 0.35)); v.input.brake = 0; };

function accel(v) {
  const out = {}; v.input.throttle = 1; let t = 0, cut = 0, n = 0;
  while (t < 45) { v.step(DT); t += DT; const k = v.fwdSpeed * KMH; if (k > 15 && k < 190) { cut += v.tcsCut; n++; } for (const m of [60, 100, 200, 300]) if (!out[m] && k >= m) out[m] = t; if (out[300]) break; }
  out.top = v.fwdSpeed * KMH; out.cut = cut / n; return out;
}
function brakeDist(v, ms) { roll(v, ms); v.input.brake = 1; const x0 = v.pos.clone(); let t = 0; while (v.fwdSpeed > 0.5 && t < 15) { v.step(DT); t += DT; } return v.pos.distanceTo(x0); }
// turn the controls fully and hold: grip reached, how quickly the car answers, how much power is taken away
function corner(v, ms, steer, throttle = null, secs = 2.6) {
  roll(v, ms); let t = 0, yawPk = 0, g = 0, n = 0, thr = 0, beta = 0; const yaws = [];
  while (t < secs) {
    v.input.steer = steer; if (throttle === null) hold(v, ms); else { v.input.throttle = throttle; v.input.brake = 0; }
    const want = v.input.throttle; v.step(DT); t += DT;
    const yaw = -v.angVel.dot(v.up); yaws.push(yaw); yawPk = Math.max(yawPk, yaw);
    beta = Math.max(beta, Math.abs(Math.atan2(v.vel.dot(v.right), Math.max(1, v.fwdSpeed))) * 57.3);
    if (t > secs * 0.5) { g += Math.abs(v.gForce.x); n++; if (want > 0.1) thr += v._throttle / want; else thr++; }
  }
  const steady = yaws.slice(-200).reduce((a, b) => a + b, 0) / 200, i63 = yaws.findIndex(y => y > steady * 0.63), i90 = yaws.findIndex(y => y > steady * 0.9);
  return { g: g / n, t63: i63 * DT, t90: i90 * DT, power: thr / n, beta, lost: ms * KMH - v.fwdSpeed * KMH, front: (Math.abs(v.wheels[0].alpha) + Math.abs(v.wheels[1].alpha)) / 2 * 57.3, rear: (Math.abs(v.wheels[2].alpha) + Math.abs(v.wheels[3].alpha)) / 2 * 57.3, steer: v.steerAngle * 57.3 };
}
// thrown about at a speed: full throttle mid-corner, lifting mid-corner, a quick left-right-left, letting go of a slide
function feel(sp, kmh) {
  const run = (plan, secs) => { const v = make(sp); roll(v, kmh / KMH); v.input.digitalSteer = true; let t = 0, beta = 0, rear = 0, spin = false, cut = 0, n = 0; while (t < secs) { plan(v, t); v.step(DT); t += DT; const b = Math.atan2(v.vel.dot(v.right), v.vel.dot(v.fwd)) * 57.3; beta = Math.max(beta, Math.abs(b)); rear = Math.max(rear, Math.abs(v.wheels[2].alpha + v.wheels[3].alpha) * 28.65); if (v.input.throttle > 0.9) { cut += v._throttle; n++; } if (Math.abs(b) > 60) spin = true; } return { beta, rear, spin, end: v.fwdSpeed * KMH, pw: n ? cut / n * 100 : 0, bEnd: Math.abs(Math.atan2(v.vel.dot(v.right), v.vel.dot(v.fwd)) * 57.3) }; };
  const at = (v, on) => { if (on) { v.input.throttle = 1; } else hold(v, kmh / KMH); };
  const P = run((v, t) => { v.input.steer = 0.8; at(v, t > 1.2); }, 4), L = run((v, t) => { v.input.steer = 0.9; if (t > 1.2) v.input.throttle = 0; else at(v, false); }, 3);
  const Z = run((v, t) => { v.input.steer = t < 0.7 ? 1 : t < 1.5 ? -1 : t < 2.3 ? 1 : 0; at(v, false); }, 4.5), R = run((v, t) => { v.input.steer = t < 1.4 ? 1 : 0; at(v, t > 0.8 && t < 1.8); }, 4);
  const f = r => `${r.spin ? 'SPIN ' : ''}${r.beta.toFixed(0)}° (rear ${r.rear.toFixed(0)}°)`.padEnd(18);
  console.log(`${sp.slice(0, 14).padEnd(14)} ${String(kmh).padStart(3)} | power ${f(P)} ${P.pw.toFixed(0)}% → ${P.end.toFixed(0)} km/h | lift ${f(L)} | flick ${f(Z)} ends ${Z.bEnd.toFixed(0)}° | let go ${f(R)} ends ${R.bEnd.toFixed(0)}°`);
}
if (args.includes('--feel')) { for (const sp of ids) for (const k of [70, 130, 200]) feel(sp, k); }
else if (process.argv[1].endsWith('handling.mjs')) {
  const f = (x, d = 1) => x === undefined ? '  - ' : x.toFixed(d);
  console.log(`aids ${off ? 'off' : 'on'}\n${'car'.padEnd(16)} 0-100 0-200 0-300 tcs%  top | brake 200-0 | corner g at 60/120/200 km/h, power kept at 120/200 | answer 63%/90% at 100 | slip F/R at 120 | steer 60/120/200`);
  for (const sp of ids.length ? ids : CARS.map(c => c.id)) {
    const a = accel(make(sp)), b = brakeDist(make(sp), 200 / KMH), c = [60, 120, 200].map(k => corner(make(sp), k / KMH, 1)), r = corner(make(sp), 100 / KMH, 0.5);
    console.log(`${sp.slice(0, 16).padEnd(16)} ${f(a[100])}  ${f(a[200]).padStart(4)}  ${f(a[300]).padStart(4)}  ${f(a.cut * 100, 0).padStart(3)}  ${f(a.top, 0)} | ${f(b, 0).padStart(4)} m | ${c.map(x => f(x.g, 2)).join(' ')}  power ${f(c[1].power * 100, 0)}% ${f(c[2].power * 100, 0)}% | ${f(r.t63 * 1000, 0)} / ${f(r.t90 * 1000, 0)} ms | ${f(c[1].front)}/${f(c[1].rear)} | ${c.map(x => f(x.steer)).join(' ')}`);
  }
}
