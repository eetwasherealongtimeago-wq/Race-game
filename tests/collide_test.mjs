import fs from 'fs';
import { Vector3, Quaternion } from 'three';
import { CAR_BY_ID, buildSpec, geoFromMeta } from '../src/data/cars.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { buildCircuit } from '../src/world/tracks.js';
import { Collisions, ObstacleSet } from '../src/physics/collide.js';
const track = buildCircuit();
const world = { wetness: 0, groundAt: (x, z, o) => track.groundAt(x, z, o) };
const mk = id => new Vehicle(buildSpec(CAR_BY_ID[id], geoFromMeta(JSON.parse(fs.readFileSync(`assets/cars/${id}.json`)))), world);
const DT = 1 / 360;
const run = (name, vs, col, secs, setup) => {
  let maxV = 0, ok = true, ev = 0;
  for (let t = 0; t < secs; t += DT) {
    for (const v of vs) v.step(DT);
    col.step(vs); ev += col.events.length;
    for (const v of vs) { maxV = Math.max(maxV, v.vel.length()); if (!isFinite(v.pos.x) || v.vel.length() > 120) ok = false; }
    if (!ok) break;
  }
  console.log(name.padEnd(22), ok ? 'ok' : 'EXPLODED', 'maxV', maxV.toFixed(1), 'events', ev, vs.map(v => `pos(${v.pos.x.toFixed(1)},${v.pos.y.toFixed(2)},${v.pos.z.toFixed(1)}) up.y ${v.up.y.toFixed(2)} dmg ${v.damage.total.toFixed(2)} zones ${v.damage.zones.map(z => z.toFixed(2)).join('/')} steerDmg ${v.damage.steer.toFixed(2)}`).join(' | '));
};
// 1. drive into the pit wall at 30 m/s, 25 degrees
{
  const p = {}; track.pointAt(150, 0, p);
  const v = mk('m3_e30'); v.place(new Vector3(p.x, p.y, p.z), p.heading - 0.45);
  for (let i = 0; i < 200; i++) v.step(DT);
  v.vel.copy(v.fwd).multiplyScalar(30); v.wheels.forEach(w => w.w = 30 / w.radius); v.dt.setGear(3); v.dt.sync();
  run('barrier 30 m/s', [v], new Collisions(track), 4);
}
// 2. head-on-ish car vs car
{
  const p = {}; track.pointAt(400, 0, p);
  const a = mk('golf_gti'); a.place(new Vector3(p.x, p.y, p.z), p.heading);
  track.pointAt(430, 0.8, p);
  const b = mk('cobra427'); b.place(new Vector3(p.x, p.y, p.z), p.heading + Math.PI);
  for (let i = 0; i < 200; i++) { a.step(DT); b.step(DT); }
  a.vel.copy(a.fwd).multiplyScalar(15); b.vel.copy(b.fwd).multiplyScalar(15);
  a.wheels.forEach(w => w.w = 15 / w.radius); b.wheels.forEach(w => w.w = 15 / w.radius); a.dt.sync(); b.dt.sync();
  run('car vs car 2x15 m/s', [a, b], new Collisions(track), 4);
}
// 3. dropped upside down
{
  const p = {}; track.pointAt(600, 0, p);
  const v = mk('beetle'); v.place(new Vector3(p.x, p.y + 2, p.z), p.heading);
  v.q.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI * 0.95)); v.updateFrame();
  v.pos.y += 1.5;
  run('upside down drop', [v], new Collisions(track), 5);
}
// 4. tree hit
{
  const p = {}; track.pointAt(800, 0, p);
  const v = mk('ae86'); v.place(new Vector3(p.x, p.y, p.z), p.heading);
  for (let i = 0; i < 200; i++) v.step(DT);
  const ahead = new Vector3().copy(v.pos).addScaledVector(v.fwd, 15);
  v.vel.copy(v.fwd).multiplyScalar(20); v.wheels.forEach(w => w.w = 20 / w.radius); v.dt.sync();
  run('tree 20 m/s', [v], new Collisions(track, new ObstacleSet([{ x: ahead.x + 0.4, z: ahead.z, r: 0.35, kind: 'tree' }])), 3);
}
