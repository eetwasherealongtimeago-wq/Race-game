// Times laps (or a rally stage) without a browser, for balance work.
// REV=1 drives the road the other way, WHERE=N traces the places where a car leaves it.
// node tools/lap-sim.mjs <location> <spec> [<spec>...]   spec: car[:part=level,...|:full|:<section>][:setting=value,...]
import fs from 'fs';
import * as THREE from 'three';
import { BUILDERS } from '../src/world/tracks.js';
import { RacingLine } from '../src/ai/line.js';
import { AIDriver } from '../src/ai/driver.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { CAR_BY_ID, buildSpec, geoFromMeta } from '../src/data/cars.js';
import { upgradedCar, partsFor, ratingOf, SECTIONS } from '../src/data/upgrades.js';

const [where, ...specs] = process.argv.slice(2);
const built = BUILDERS[where](), track = process.env.REV ? built.reversed() : built, line = new RacingLine(track);
const DT = 1 / 360;
const maxed = (car, sec) => Object.fromEntries(partsFor(car).filter(p => (!sec || p.sec === sec) && !['awd', 'slicks', 'gravel', 'als'].includes(p.key)).map(p => [p.key, p.key === 'susp' ? (!track.closed ? 3 : 2) : p.options.length]));
const parse = (car, s) => !s ? {} : s === 'full' ? maxed(car) : SECTIONS[s] ? maxed(car, s) : Object.fromEntries(s.split(',').map(x => x.split('=')).map(([k, v]) => [k, +v]));

for (const sp of specs) {
  const [id, what, set] = sp.split(':'), base = CAR_BY_ID[id], car = upgradedCar(base, parse(base, what));
  const geo = geoFromMeta(JSON.parse(fs.readFileSync(new URL(`../assets/cars/${id}.json`, import.meta.url))));
  const v = new Vehicle(buildSpec(car, geo, parse(null, set)), { wetness: +(process.env.WET || 0), groundAt: (x, z, o) => track.groundAt(x, z, o) });
  const p = {}, s0 = track.closed ? -60 : 6;
  track.pointAt(s0, 0, p); v.place(new THREE.Vector3(p.x, p.y, p.z), p.heading);
  const ai = new AIDriver(v, track, line, { name: 'Sim', pace: 0.96, aggression: 0.4, consistency: 1, wet: 0.8, seed: 3 }, { wetness: +(process.env.WET || 0) });
  ai.hint = track.sampleAt(s0); Object.assign(v.assists, { abs: true, tcs: 'full', autoGear: true, autoClutch: true });
  let t = 0, prog = s0, last = null, start = null, top = 0, off = 0, spins = 0, lap = null, err = '', offT = -9;
  const hist = [];
  const end = track.closed ? track.length * 2 : track.length - 60;
  for (let k = 0; t < 900; k++) {
    if (k % 3 === 0) {
      ai.update(DT * 3, [], true);
      if (last !== null) { let d = ai.s - last; if (track.closed) { if (d < -track.length / 2) d += track.length; else if (d > track.length / 2) d -= track.length; } prog += d; }
      last = ai.s;
      if (Math.abs(ai.d) > track.w[ai.hint] + 1.5) { off += DT * 3; if (process.env.WHERE && !(t - offT < 3)) console.log(`   off at s=${Math.round(ai.s)} d=${ai.d.toFixed(1)} ${Math.round(v.fwdSpeed * 3.6)} km/h`, hist.slice(-(+process.env.WHERE || 10)).join(' | ')); offT = t; }
      if (process.env.WHERE && k % 72 === 0) hist.push(`${Math.round(ai.s)} v${Math.round(v.fwdSpeed * 3.6)}/${Math.round(ai.prof.at(ai.s) * 3.6)} b${v.input.brake.toFixed(1)} t${v.input.throttle.toFixed(1)} st${v.input.steer.toFixed(2)} yaw${(Math.atan2(v.vel.dot(v.right), v.fwdSpeed) * 57.3).toFixed(1)} tc${v.tcsCut.toFixed(2)} F${((v.wheels[0].alpha+v.wheels[1].alpha)*28.65).toFixed(1)} R${((v.wheels[2].alpha+v.wheels[3].alpha)*28.65).toFixed(1)} thr${(v._throttle??0).toFixed(1)} d${ai.d.toFixed(1)}/${ai.lineOffset(ai.s).toFixed(1)}`);
      const vl = v.vel.length(); if (vl > 8 && v.vel.dot(v.fwd) / vl < 0.6) spins += DT * 3;
      const from = track.closed ? track.length : 0; // flying lap
      if (start === null && prog >= from) start = t;
      if (start !== null && prog >= end) { lap = t - start; break; }
    }
    v.step(DT); t += DT; top = Math.max(top, v.fwdSpeed);
    if (!Number.isFinite(v.pos.x)) { err = 'not a number'; break; }
  }
  console.log(sp.padEnd(28), lap ? `${lap.toFixed(1)} s`.padEnd(9) : 'no finish', `top ${Math.round(top * 3.6)} km/h`.padEnd(13), `rating ${ratingOf(car)}`.padEnd(12), `off ${off.toFixed(1)} s`.padEnd(11), `sideways ${spins.toFixed(1)} s`, track.closed ? '' : `driven/predicted ${(lap / ai.prof.time(6, end)).toFixed(3)}`, err);
}
