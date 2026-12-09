// Headless AI lap: verifies physics on real track geometry and AI line following.
import fs from 'fs';
import { Vector3 } from 'three';
import { CAR_BY_ID, buildSpec, geoFromMeta } from '../src/data/cars.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { buildCircuit, buildRally } from '../src/world/tracks.js';
import { RacingLine, SpeedProfile, carCapability } from '../src/ai/line.js';
import { AIDriver, DRIVERS } from '../src/ai/driver.js';

const which = process.argv[2] || 'circuit';
const cars = (process.argv[3] || 'm3_e30').split(',');
const rev = process.argv[4] === 'rev';
let track = which === 'circuit' ? buildCircuit() : buildRally();
if (rev) track = track.reversed();
const t0 = performance.now();
const line = new RacingLine(track);
console.log('line ms', (performance.now() - t0).toFixed(0), 'track', track.length.toFixed(0));
const world = { wetness: 0, groundAt: (x, z, o) => track.groundAt(x, z, o) };
const DT = 1 / 360;
for (const id of cars) {
  const spec = buildSpec(CAR_BY_ID[id], geoFromMeta(JSON.parse(fs.readFileSync(`assets/cars/${id}.json`))));
  const v = new Vehicle(spec, world);
  const p = {}; track.pointAt(which === 'circuit' ? -20 : 5, 0, p);
  v.place(new Vector3(p.x, p.y, p.z), p.heading);
  const ai = new AIDriver(v, track, line, { ...DRIVERS[0], consistency: 1, pace: 0.97 });
  ai.mistakeTimer = 1e9; ai.reaction = 0;
  const est = new SpeedProfile(line, carCapability(spec), { pace: 0.97 }).time();
  let t = 0, lapStart = null, laps = [], maxOff = 0, lastS = ai.s, sTot = 0, offTime = 0, maxV = 0;
  const goal = which === 'circuit' ? 2 : 1;
  const tl = performance.now();
  while (t < 900) {
    ai.update(DT, [], true);
    v.step(DT);
    t += DT;
    const ds = track.delta(lastS, ai.s); lastS = ai.s; if (Math.abs(ds) < 50) sTot += ds;
    const off = Math.abs(ai.d) - track.w[track.sampleAt(ai.s)];
    if (off > 0.5) offTime += DT;
    maxOff = Math.max(maxOff, off); maxV = Math.max(maxV, v.fwdSpeed * 3.6);
    if (!isFinite(v.pos.x)) { console.log('NaN'); break; }
    if (which === 'circuit') {
      if (sTot > 20 && lapStart === null) { lapStart = t; sTot = 20; }
      if (lapStart !== null && sTot >= 20 + track.length * (laps.length + 1)) { laps.push(t - lapStart); lapStart = t; if (laps.length >= goal) break; }
    } else if (ai.s > track.length - 3) { laps.push(t); break; }
  }
  const real = (performance.now() - tl) / 1000;
  console.log(id.padEnd(14), 'laps', laps.map(x => x.toFixed(1)).join(' / '), 'est', est.toFixed(1), 'maxOff', maxOff.toFixed(1), 'offTime', offTime.toFixed(1), 'vmax', maxV.toFixed(0), 'dist', sTot.toFixed(0), 'cpu x', (t / real).toFixed(1));
}
