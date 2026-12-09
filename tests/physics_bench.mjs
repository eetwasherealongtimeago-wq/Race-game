// Headless physics benchmark: acceleration, top speed, braking, skidpad per car.
import fs from 'fs';
import { Vector3 } from 'three';
import { CARS, buildSpec, geoFromMeta } from '../src/data/cars.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { SURF } from '../src/physics/surfaces.js';

const flat = (surf = SURF.ASPHALT) => ({ wetness: 0, groundAt(x, z, o) { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.surf = surf; o.wet = 0; } });
const DT = 1 / 360;
const only = process.argv[2] ? process.argv[2].split(',') : null;
const surfName = process.argv[3] || 'ASPHALT';
const rows = [];
for (const car of CARS) {
  if (only && !only.includes(car.id)) continue;
  const metaP = `assets/cars/${car.id}.json`;
  if (!fs.existsSync(metaP)) { console.log('no meta', car.id); continue; }
  const geo = geoFromMeta(JSON.parse(fs.readFileSync(metaP)));
  const spec = buildSpec(car, geo);
  const world = flat(SURF[surfName]);
  const v = new Vehicle(spec, world);
  v.place(new Vector3(0, 0, 0), 0);
  // settle
  for (let i = 0; i < 360; i++) v.step(DT);
  const settleY = v.pos.y;
  let t = 0, t100 = null, t60 = null, maxV = 0, dist = 0, tQ = null, vQ = 0;
  v.input.throttle = 1;
  let bad = false;
  for (; t < 90; t += DT) {
    v.step(DT);
    if (!isFinite(v.pos.x) || !isFinite(v.vel.x)) { bad = true; break; }
    const kmh = v.fwdSpeed * 3.6;
    if (t60 === null && kmh >= 60) t60 = t;
    if (t100 === null && kmh >= 100) t100 = t;
    dist = -v.pos.z;
    if (tQ === null && dist >= 402) { tQ = t; vQ = kmh; }
    maxV = Math.max(maxV, kmh);
  }
  // braking 100 -> 0
  const b = new Vehicle(spec, world); b.place(new Vector3(0, 0, 0), 0);
  for (let i = 0; i < 360; i++) b.step(DT);
  b.vel.set(0, 0, -100 / 3.6);
  b.wheels.forEach(w => w.w = 100 / 3.6 / w.radius);
  b.dt.setGear(4); b.dt.sync(true);
  b.input.throttle = 0; b.input.brake = 1;
  const z0 = b.pos.z; let tb = 0;
  for (; tb < 15 && b.vel.length() > 0.3; tb += DT) b.step(DT);
  const bd = Math.abs(b.pos.z - z0);
  // skidpad: steady radius ~ 40 m, find max lateral g by holding speed with steering controller
  const s = new Vehicle(spec, world); s.place(new Vector3(0, 0, 0), 0);
  s.assists.esc = false; s.assists.steerAssist = false;
  for (let i = 0; i < 360; i++) s.step(DT);
  let maxLat = 0; const R = 40;
  for (let tt = 0; tt < 40; tt += DT) {
    // speed ramp target
    const vt = Math.min(5 + tt * 0.7, 40);
    const err = vt - s.fwdSpeed;
    s.input.throttle = Math.max(0, Math.min(1, err * 0.4));
    s.input.brake = Math.max(0, Math.min(1, -err * 0.3));
    // steer for curvature 1/R: compare yaw rate
    const yawRate = -s.angVel.y; const want = s.fwdSpeed / R;
    s.input.steer = Math.max(-1, Math.min(1, (s.input.steer || 0) + (want - yawRate) * DT * 6));
    s.step(DT);
    if (tt > 3) maxLat = Math.max(maxLat, Math.abs(s.gForce.x) * (Math.abs(yawRate - want) < 0.05 ? 1 : 0));
  }
  rows.push({ id: car.id, settle: (settleY).toFixed(3), t60: t60?.toFixed(1), t100: t100?.toFixed(1), q: tQ ? `${tQ.toFixed(1)}s@${vQ.toFixed(0)}` : '-', vmax: maxV.toFixed(0), brake: bd.toFixed(1) + 'm', lat: maxLat.toFixed(2) + 'g', gear: v.dt.gear, rpm: v.rpm.toFixed(0), bad });
}
console.table(rows);
