// Recording and playback of car states. Frames are stored at a fixed rate in chunks;
// playback interpolates between frames into proxy objects shaped like a Vehicle, so
// views, cameras and audio work unchanged.
import * as THREE from 'three';

const F = 31; // floats per car per frame
const HZ = 20;
const CHUNK = 600; // frames per chunk
const MAX_SECONDS = 600;

// layout: 0-2 pos, 3-6 quat, 7-10 susp, 11-14 spin, 15-16 front steer, 17 steerAngle,
// 18 speed, 19 rpm, 20 throttle, 21 brake, 22 gear, 23-26 slip, 27-30 surface
export class Recorder {
  constructor(nCars) {
    this.n = nCars;
    this.chunks = [];
    this.times = [];
    this.count = 0;
    this.first = 0; // index of the oldest frame still held
    this.next = 0;
  }

  record(t, cars) {
    if (t < this.next) return;
    this.next = t + 1 / HZ;
    const k = this.count;
    const ci = Math.floor(k / CHUNK);
    if (!this.chunks[ci]) this.chunks[ci] = new Float32Array(CHUNK * this.n * F);
    const a = this.chunks[ci];
    let o = (k % CHUNK) * this.n * F;
    for (const c of cars) {
      const v = c.v;
      a[o] = v.pos.x; a[o + 1] = v.pos.y; a[o + 2] = v.pos.z;
      a[o + 3] = v.q.x; a[o + 4] = v.q.y; a[o + 5] = v.q.z; a[o + 6] = v.q.w;
      for (let i = 0; i < 4; i++) { const w = v.wheels[i]; a[o + 7 + i] = w.s; a[o + 11 + i] = w.spin; a[o + 23 + i] = w.slipV || 0; a[o + 27 + i] = w.contact ? w.surf : -1; }
      a[o + 15] = v.wheels[0].steer; a[o + 16] = v.wheels[1].steer; a[o + 17] = v.steerAngle;
      a[o + 18] = v.fwdSpeed; a[o + 19] = v.dt.rpm; a[o + 20] = v._throttle || 0; a[o + 21] = v.input.brake; a[o + 22] = v.dt.gear;
      o += F;
    }
    this.times[k] = t;
    this.count++;
    // drop the oldest chunk past the time limit
    if (t - this.times[this.first] > MAX_SECONDS + CHUNK / HZ) {
      const ci0 = Math.floor(this.first / CHUNK);
      this.chunks[ci0] = null;
      this.first = (ci0 + 1) * CHUNK;
    }
  }

  get start() { return this.times[this.first] ?? 0; }
  get end() { return this.times[this.count - 1] ?? 0; }

  frameAt(t) {
    // binary search over held frames
    let lo = this.first, hi = this.count - 1;
    if (hi < lo) return -1;
    if (t <= this.times[lo]) return lo;
    if (t >= this.times[hi]) return hi;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.times[m] <= t) lo = m; else hi = m; }
    return lo;
  }

  read(k, car, out) {
    const a = this.chunks[Math.floor(k / CHUNK)];
    const o = (k % CHUNK) * this.n * F + car * F;
    for (let i = 0; i < F; i++) out[i] = a[o + i];
    return out;
  }

  // the player's car between two times, for a ghost
  extract(car, t0, t1) {
    const k0 = this.frameAt(t0), k1 = this.frameAt(t1);
    const n = Math.max(0, k1 - k0 + 1);
    const data = new Float32Array(n * 8);
    const tmp = new Float32Array(F);
    for (let k = 0; k < n; k++) {
      this.read(k0 + k, car, tmp);
      data.set(tmp.subarray(0, 7), k * 8);
      data[k * 8 + 7] = this.times[k0 + k] - t0;
    }
    return { hz: HZ, data };
  }
}

// a stand-in for Vehicle that a CarView, camera or audio voice can read
export function proxyVehicle(v) {
  return {
    pos: new THREE.Vector3(), q: new THREE.Quaternion(), vel: new THREE.Vector3(), cog: v.cog.clone(),
    up: new THREE.Vector3(0, 1, 0), fwd: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0),
    wheels: [0, 1, 2, 3].map(i => ({ s: 0, spin: 0, steer: 0, slipV: 0, surf: 0, contact: true, front: i < 2, cp: new THREE.Vector3(), local: v.wheels[i].local, radius: v.wheels[i].radius })),
    steerAngle: 0, speed: 0, fwdSpeed: 0, input: { brake: 0, throttle: 0 }, _throttle: 0,
    dt: { rpm: 0, gear: 1, boost: 0 }, gForce: new THREE.Vector3(), spec: v.spec, damage: v.damage, assists: v.assists,
  };
}

const A = new Float32Array(F), B = new Float32Array(F);
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), _p = new THREE.Vector3();

export class ReplayPlayer {
  constructor(rec, cars) {
    this.rec = rec;
    this.cars = cars;
    this.proxies = cars.map(c => proxyVehicle(c.v));
    this.t = rec.start;
    this.speed = 1;
    this.playing = true;
  }

  seek(t) { this.t = Math.max(this.rec.start, Math.min(this.rec.end, t)); }

  update(dt) {
    if (this.playing) this.t += dt * this.speed;
    if (this.t > this.rec.end) { this.t = this.rec.end; this.playing = false; }
    if (this.t < this.rec.start) { this.t = this.rec.start; this.playing = false; }
    const r = this.rec;
    const k = r.frameAt(this.t);
    const k2 = Math.min(r.count - 1, k + 1);
    const t0 = r.times[k], t1 = r.times[k2];
    const u = t1 > t0 ? Math.max(0, Math.min(1, (this.t - t0) / (t1 - t0))) : 0;
    this.cars.forEach((c, i) => {
      const p = this.proxies[i];
      r.read(k, i, A); r.read(k2, i, B);
      _p.copy(p.pos);
      p.pos.set(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u);
      if (t1 > t0) p.vel.set((B[0] - A[0]) / (t1 - t0), (B[1] - A[1]) / (t1 - t0), (B[2] - A[2]) / (t1 - t0));
      qa.set(A[3], A[4], A[5], A[6]); qb.set(B[3], B[4], B[5], B[6]);
      p.q.copy(qa).slerp(qb, u);
      p.up.set(0, 1, 0).applyQuaternion(p.q); p.fwd.set(0, 0, -1).applyQuaternion(p.q); p.right.set(1, 0, 0).applyQuaternion(p.q);
      for (let w = 0; w < 4; w++) {
        const W = p.wheels[w];
        W.s = A[7 + w] + (B[7 + w] - A[7 + w]) * u;
        W.spin = A[11 + w] + (B[11 + w] - A[11 + w]) * u;
        W.slipV = A[23 + w] + (B[23 + w] - A[23 + w]) * u;
        W.surf = Math.max(0, A[27 + w]); W.contact = A[27 + w] >= 0;
        W.steer = w < 2 ? A[15 + w] + (B[15 + w] - A[15 + w]) * u : 0;
        W.cp.copy(W.local).applyQuaternion(p.q).add(p.pos); W.cp.y -= W.radius;
      }
      p.steerAngle = A[17] + (B[17] - A[17]) * u;
      p.fwdSpeed = A[18] + (B[18] - A[18]) * u; p.speed = Math.abs(p.fwdSpeed);
      p.dt.rpm = A[19] + (B[19] - A[19]) * u; p._throttle = A[20] + (B[20] - A[20]) * u;
      p.input.brake = A[21]; p.dt.gear = A[22];
    });
  }
}

// A translucent car following a recorded lap, aligned to the current lap time.
export class Ghost {
  constructor(view, data) {
    this.view = view;
    this.data = data;
    this.n = data.data.length / 8;
    view.root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = false;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) { m.transparent = true; m.opacity = 0.32; m.depthWrite = false; }
      }
    });
    this.proxy = { q: new THREE.Quaternion(), pos: new THREE.Vector3(), cog: new THREE.Vector3(), wheels: [0, 1, 2, 3].map(() => ({ s: 0, spin: 0, steer: 0 })), steerAngle: 0, input: { brake: 0 }, fwdSpeed: 0 };
    this.cog = null;
  }

  update(lapTime, cog) {
    const d = this.data.data, n = this.n;
    if (!n) { this.view.root.visible = false; return; }
    let k = Math.min(n - 2, Math.max(0, Math.floor(lapTime * this.data.hz)));
    while (k > 0 && d[k * 8 + 7] > lapTime) k--;
    while (k < n - 2 && d[(k + 1) * 8 + 7] < lapTime) k++;
    const t0 = d[k * 8 + 7], t1 = d[(k + 1) * 8 + 7];
    const u = t1 > t0 ? Math.max(0, Math.min(1, (lapTime - t0) / (t1 - t0))) : 0;
    const p = this.proxy;
    p.cog.copy(cog);
    p.pos.set(d[k * 8] + (d[k * 8 + 8] - d[k * 8]) * u, d[k * 8 + 1] + (d[k * 8 + 9] - d[k * 8 + 1]) * u, d[k * 8 + 2] + (d[k * 8 + 10] - d[k * 8 + 2]) * u);
    qa.set(d[k * 8 + 3], d[k * 8 + 4], d[k * 8 + 5], d[k * 8 + 6]); qb.set(d[k * 8 + 11], d[k * 8 + 12], d[k * 8 + 13], d[k * 8 + 14]);
    p.q.copy(qa).slerp(qb, u);
    this.view.root.visible = lapTime < d[(n - 1) * 8 + 7];
    this.view.update(p, 0);
  }
}
