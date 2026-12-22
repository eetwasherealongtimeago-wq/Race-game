// Camera rig: chase (near and far), hood, bumper, cockpit, trackside TV cameras, and an
// orbit camera for replays and photo mode. All follow a target { v, view, geo }.
import * as THREE from 'three';
import { clamp, lerp } from '../world/noise.js';

const _ray = new THREE.Raycaster(), _rd = new THREE.Vector3();

export const CAMERA_NAMES = { chase: 'Chase', far: 'Chase far', hood: 'Hood', bumper: 'Bumper', cockpit: 'First person', tv: 'Trackside', orbit: 'Orbit' };

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _g = {};
const UP = new THREE.Vector3(0, 1, 0);

export class CameraRig {
  constructor(camera, track) {
    this.cam = camera;
    this.track = track;
    this.mode = 'chase';
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.fov = 60;
    this.baseFov = 60;
    this.shake = 0;
    this.reset = true;
    this.head = new THREE.Vector3();
    this.headVel = new THREE.Vector3();
    this.glance = 0;
    this.seat = { fov: 66, height: 0, reach: 0, look: 0.5, motion: 0.6 }; // first person, from the settings
    this.yaw = 0;
    this.orbit = { yaw: 0.6, pitch: 0.18, dist: 7, auto: true, target: new THREE.Vector3() };
    this.tvCams = track ? this.placeTv(track) : [];
    this.tvIdx = -1;
    this.tvHold = 0;
  }

  modesFor(target) {
    const m = ['chase', 'far', 'hood', 'bumper'];
    if (target?.geo?.eye) m.push('cockpit');
    m.push('tv');
    return m;
  }

  next(target) {
    const m = this.modesFor(target);
    this.mode = m[(m.indexOf(this.mode) + 1) % m.length];
    this.reset = true;
    return this.mode;
  }

  set(mode) { this.mode = mode; this.reset = true; }

  // trackside camera spots: along the barrier, every ~170 m, alternating sides
  placeTv(track) {
    const out = [];
    const L = track.length, n = Math.max(6, Math.round(L / 170));
    for (let k = 0; k < n; k++) {
      const s = (k + 0.5) * L / n;
      const i = track.idx(Math.round(s / track.ds));
      // put it on the outside of the corner ahead when there is one
      let side = k % 2 ? 1 : -1, kmax = 0;
      for (let j = 0; j < 60; j++) { const c = track.curv[track.idx(i + j)]; if (Math.abs(c) > Math.abs(kmax)) kmax = c; }
      if (Math.abs(kmax) > 1 / 120) side = kmax > 0 ? -1 : 1;
      const bar = side > 0 ? track.barR[i] : track.barL[i];
      const st = track.struct?.[i];
      if (st) { const p = track.pointAt(s, side * (track.w[i] + 0.7), {}); out.push({ s, x: p.x, y: p.y + (st === 3 ? 3.1 : 3.6 + (k % 3)), z: p.z }); continue; }
      // at a circuit the camera stands just inside the barrier, clear of the debris fence on top of it
      const d = side * (!isFinite(bar) ? track.w[i] + 9 : track.kind === 'rally' ? bar + 4 : bar - 0.6);
      const p = track.pointAt(s, d, {});
      track.groundAt(p.x, p.z, _g);
      out.push({ s, x: p.x, y: _g.h + 3.2 + (k % 3) * 1.6, z: p.z });
    }
    return out;
  }

  update(dt, target, opts = {}) {
    const { v, geo } = target;
    const cam = this.cam;
    const q = opts.q || v.q, P = opts.pos || v.pos;
    const speed = v.speed ?? 0;
    const fwd = _v.set(0, 0, -1).applyQuaternion(q);
    let fov = this.baseFov;
    const mode = opts.lookBack && /chase|far|hood|bumper|cockpit/.test(this.mode) ? this.mode + 'Back' : this.mode;
    const cog = v.cog;
    // model-frame point to world
    const toWorld = (x, y, z, out) => out.set(x, y, z).sub(cog).applyQuaternion(q).add(P);
    if (mode === 'chase' || mode === 'far' || mode === 'chaseBack' || mode === 'farBack') {
      const far = mode.startsWith('far');
      const back = mode.endsWith('Back');
      const dist = (far ? 8.6 : 5.6) + geo.length * 0.35, h = far ? 2.6 : 1.75;
      // follow the velocity direction when moving, the heading otherwise; ignore pitch
      const dir = _w.copy(fwd); dir.y = 0; dir.normalize();
      if (speed > 3 && !back) {
        const vh = v.vel.clone(); vh.y = 0;
        if (vh.lengthSq() > 1 && vh.dot(dir) > 0) dir.lerp(vh.normalize(), clamp((speed - 3) / 12, 0, 0.55)).normalize();
      }
      if (back) dir.negate();
      const yawT = Math.atan2(dir.x, dir.z);
      if (this.reset) this.yaw = yawT;
      let dy = yawT - this.yaw; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
      this.yaw += dy * (1 - Math.exp(-dt * (back ? 30 : 7.5)));
      const ox = Math.sin(this.yaw), oz = Math.cos(this.yaw);
      const want = _w.set(P.x - ox * dist, P.y + h, P.z - oz * dist);
      // keep above the ground
      this.track?.groundAt(want.x, want.z, _g);
      if (_g.h !== undefined) want.y = Math.max(want.y, _g.h + 0.6);
      if (this.reset) { this.pos.copy(want); this.vel.set(0, 0, 0); }
      else {
        // critically damped spring: stiffer on the horizontal plane, softer vertically
        // integrated in fixed substeps so it stays stable at low frame rates
        const k = 140, c = 2 * Math.sqrt(k);
        const n = Math.min(30, Math.ceil(dt / (1 / 240))), h = dt / n;
        for (let i = 0; i < n; i++) {
          const ax = (want.x - this.pos.x) * k * 4 - this.vel.x * c * 2, ay = (want.y - this.pos.y) * k - this.vel.y * c, az = (want.z - this.pos.z) * k * 4 - this.vel.z * c * 2;
          this.vel.x += ax * h; this.vel.y += ay * h; this.vel.z += az * h;
          this.pos.addScaledVector(this.vel, h);
        }
        if (!(this.pos.distanceTo(want) < 12)) { this.pos.copy(want); this.vel.set(0, 0, 0); }
      }
      this.look.set(P.x + ox * 3, P.y + 0.75 + (far ? 0.2 : 0), P.z + oz * 3);
      cam.position.copy(this.pos);
      cam.up.copy(UP);
      cam.lookAt(this.look);
      fov = this.baseFov + clamp((speed - 20) / 60, 0, 1) * 7;
    } else if (/hood|bumper|cockpit/.test(mode)) {
      const back = mode.endsWith('Back');
      const m = mode.replace('Back', '');
      let x = 0, y, z;
      if (m === 'hood') { y = geo.height * 0.86 + 0.08; z = geo.centerZ - geo.length * 0.16; }
      else if (m === 'bumper') { y = 0.5; z = geo.centerZ - geo.length / 2 - 0.05; }
      else { const s = geo.eye; x = s.x; y = s.y + this.seat.height + (target.view?.sprung.position.y || 0); z = s.z + this.seat.reach; }
      // the head moves a little with acceleration (spring), in the car frame
      if (m === 'cockpit') {
        const g = v.gForce || _w.set(0, 0, 0);
        const k = this.seat.motion / 0.6, tx = clamp(-g.x * 0.03, -0.06, 0.06) * k, tz = clamp(g.z * 0.025, -0.05, 0.05) * k;
        const n = Math.min(30, Math.ceil(dt / (1 / 240))), h = dt / n;
        for (let i = 0; i < n; i++) {
          this.headVel.x += ((tx - this.head.x) * 90 - this.headVel.x * 12) * h;
          this.headVel.z += ((tz - this.head.z) * 90 - this.headVel.z * 12) * h;
          this.head.addScaledVector(this.headVel, h);
        }
        x += this.head.x; z += this.head.z;
      }
      toWorld(x, y, z, cam.position);
      cam.quaternion.copy(q);
      if (back) cam.quaternion.multiply(_q.setFromAxisAngle(UP, Math.PI));
      if (m === 'cockpit') {
        // the driver's eyes turn a little towards where the car is going
        const want = back || speed < 3 ? 0 : clamp((v.angVel?.y ?? 0) * 0.55 - (v.steerAngle || 0) * 0.5, -0.45, 0.45) * this.seat.look * clamp(speed / 14, 0, 1);
        this.glance = this.reset ? 0 : lerp(this.glance, want, 1 - Math.exp(-dt * 4));
        cam.quaternion.multiply(_q.setFromAxisAngle(UP, this.glance)).multiply(_q.setFromAxisAngle(_w.set(1, 0, 0), -0.07));
        fov = this.seat.fov;
      }
      else if (m === 'bumper') fov = this.baseFov + 4;
      // pitch the bumper/hood view against the body's pitch a little so the horizon is steadier
      cam.up.copy(UP);
    } else if (mode === 'tv' || mode === 'tvBack') {
      this.updateTv(dt, P, v, opts);
      fov = this.fov;
    } else if (mode === 'orbit') {
      const o = this.orbit;
      if (o.auto) o.yaw += dt * 0.12;
      o.target.lerp(_w.copy(P).add(_v.set(0, 0.6, 0)), this.reset ? 1 : 1 - Math.exp(-dt * 8));
      const hy = Math.atan2(fwd.x, fwd.z);
      const yaw = hy + o.yaw, cp = Math.cos(o.pitch);
      cam.position.set(o.target.x + Math.sin(yaw) * cp * o.dist, o.target.y + Math.sin(o.pitch) * o.dist, o.target.z + Math.cos(yaw) * cp * o.dist);
      if (this.occluders?.length) {
        const dir = _rd.copy(cam.position).sub(o.target), len = dir.length();
        dir.divideScalar(len || 1);
        _ray.set(o.target, dir); _ray.far = len;
        const hit = _ray.intersectObjects(this.occluders, false)[0];
        if (hit) cam.position.copy(o.target).addScaledVector(dir, Math.max(1.6, hit.distance - 0.5));
      }
      this.track?.groundAt(cam.position.x, cam.position.z, _g);
      if (_g.h !== undefined) cam.position.y = Math.max(cam.position.y, _g.h + 0.3);
      cam.up.copy(UP);
      cam.lookAt(o.target);
      fov = o.fov ?? this.baseFov;
    }
    // light shake from road and impacts in external views
    if (this.shake > 0.001 && !/tv|orbit/.test(mode)) {
      const s = this.shake * 0.02;
      cam.position.x += (Math.random() - 0.5) * s; cam.position.y += (Math.random() - 0.5) * s;
      this.shake *= Math.exp(-dt * 9);
    }
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = this.reset ? fov : lerp(cam.fov, fov, 1 - Math.exp(-dt * 4)); cam.updateProjectionMatrix(); }
    cam.near = /cockpit/.test(mode) ? 0.05 : 0.12;
    this.reset = false;
  }

  updateTv(dt, P, v, opts) {
    const cams = this.tvCams;
    if (!cams.length) return;
    // switch to the closest camera the car is approaching, hold each for a moment
    this.tvHold -= dt;
    let best = -1, bd = Infinity;
    for (let i = 0; i < cams.length; i++) {
      const c = cams[i];
      const d = Math.hypot(c.x - P.x, c.z - P.z);
      if (d < bd) { bd = d; best = i; }
    }
    const cur = cams[this.tvIdx];
    const curD = cur ? Math.hypot(cur.x - P.x, cur.z - P.z) : Infinity;
    if (this.tvIdx < 0 || (best !== this.tvIdx && this.tvHold <= 0 && curD > bd * 1.25) || curD > 260) { this.tvIdx = best; this.tvHold = 2.5; this.reset = true; }
    const c = cams[this.tvIdx];
    this.cam.position.set(c.x, c.y, c.z);
    const aim = _w.copy(P).addScaledVector(v.vel || _v.set(0, 0, 0), 0.08);
    aim.y += 0.5;
    if (this.reset) this.look.copy(aim); else this.look.lerp(aim, 1 - Math.exp(-dt * 10));
    this.cam.up.copy(UP);
    this.cam.lookAt(this.look);
    const dist = this.cam.position.distanceTo(P);
    // frame the car at roughly a fifth of the screen height
    this.fov = clamp(2 * Math.atan(7.5 / dist) * 180 / Math.PI, 7, 55);
  }
}
