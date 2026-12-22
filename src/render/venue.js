// Built venue: the circuit's pit building, grandstands and start gantry, plus everything that
// depends on the layout being driven (grid, start and finish, distance boards, chevrons).
import * as THREE from 'three';
import { GeoBuilder } from './geom.js';
import { tex, canvasTexture, solid, signTexture, checkerMaterial, lineMaterial, roadMaterial } from './materials.js';
import { mulberry32 } from '../world/noise.js';

const _p = {};
// frame on the centreline at distance s: x along the road, y up, z to the right
function frameAt(track, s, y = null) {
  const p = track.pointAt(s, 0, _p);
  const t = new THREE.Vector3(p.tx, 0, p.tz), up = new THREE.Vector3(0, 1, 0), r = new THREE.Vector3(-p.tz, 0, p.tx);
  return new THREE.Matrix4().makeBasis(t, up, r).setPosition(p.x, y ?? p.y, p.z);
}
function groundAtSD(track, s, d) {
  const p = track.pointAt(s, d, {});
  const o = {};
  track.heightAt(p.x, p.z, track.locate(p.x, p.z, {}), o);
  return o.h;
}
function boxAt(b, m, x0, x1, y0, y1, z0, z1, color = null) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  b.add(g, m, color);
}
function mesh(g, mat, cast = true) {
  const m = new THREE.Mesh(g, mat);
  m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false;
  return m;
}

function garageTexture() {
  // 16 m x 8 m of facade: two garage openings below, a glazed hospitality floor above
  return canvasTexture(512, 256, (g, w, h) => {
    const px = w / 16;
    g.fillStyle = '#d8d9d6'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2b3036'; g.fillRect(0, h * 0.06, w, h * 0.3);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    for (let x = 0; x < 16; x += 2) g.fillRect(x * px, h * 0.06, 2, h * 0.3);
    g.fillStyle = '#9da3a8'; g.fillRect(0, h * 0.42, w, 6);
    for (const x0 of [0.8, 8.8]) {
      g.fillStyle = '#1a1c1f'; g.fillRect(x0 * px, h * 0.5, 6.4 * px, h * 0.5);
      g.fillStyle = '#3a3f45'; g.fillRect(x0 * px + 6, h * 0.53, 6.4 * px - 12, h * 0.47);
      g.fillStyle = '#c9ccce'; g.fillRect(x0 * px, h * 0.5, 6.4 * px, 5);
    }
  });
}
function towerTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#e4e4e0'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) { g.fillStyle = '#26303a'; g.fillRect(0, r * 64 + 14, w, 36); g.fillStyle = 'rgba(160,190,210,0.25)'; g.fillRect(0, r * 64 + 14, w, 8); }
  });
}

// ------------------------------------------------------------------ circuit venue
export function buildCircuitVenue(track, group, obstacles) {
  const rects = [];
  const w = track.w[0];
  const concrete = new THREE.MeshStandardMaterial({ map: tex('concrete_floor_02_c'), color: 0xcfcdc7, roughness: 0.9 });
  const white = solid(0xe6e6e2), grey = solid(0x8d9196), dark = solid(0x30353b, { roughness: 0.6 });
  const seatsMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const PS = 1, GS = -1; // pits on the right of the start straight, grandstands on the left
  const zr = (a, b) => [Math.min(a, b), Math.max(a, b)];
  // pit lane apron behind the pit wall
  {
    const b = new GeoBuilder();
    const d0 = PS * (w + 4.9), d1 = PS * (w + 20);
    for (let s = -60; s <= 600; s += 10) {
      const base = b.count;
      for (const d of [d0, d1]) {
        const p = track.pointAt(s, d, {});
        b.vert(p.x, track.pointAt(s, PS * w, {}).y + 0.06, p.z, 0, 1, 0, d / 5, s / 5);
      }
      if (s > -60) b.idx.push(base - 2, base - 1, base, base - 1, base + 1, base);
    }
    group.add(mesh(b.build(), roadMaterial('concrete'), false));
    // vertical skirt so the slab never floats
    const sk = new GeoBuilder();
    for (let s = -60; s < 600; s += 10) {
      const a = track.pointAt(s, d1, {}), c = track.pointAt(s + 10, d1, {});
      const y = track.pointAt(s, PS * w, {}).y + 0.06;
      const k = sk.count;
      sk.vert(a.x, y, a.z); sk.vert(c.x, y, c.z); sk.vert(c.x, y - 1.5, c.z); sk.vert(a.x, y - 1.5, a.z);
      sk.idx.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 2, k + 1, k, k + 3, k + 2);
    }
    group.add(mesh(sk.build(), concrete, false));
  }
  // pit garages with a canopy over the lane
  {
    const y0 = track.pointAt(280, PS * w, {}).y + 0.06;
    const m = frameAt(track, 280, y0);
    const L = 320, H = 8, [z0, z1] = zr(PS * (w + 20), PS * (w + 34));
    const ft = garageTexture(); ft.repeat.set(L / 16, 1);
    const g = new THREE.BoxGeometry(L, H, z1 - z0);
    g.translate(0, H / 2, (z0 + z1) / 2);
    const fm = new THREE.MeshStandardMaterial({ map: ft, roughness: 0.6 });
    const mats = [white, white, grey, grey, PS < 0 ? fm : white, PS > 0 ? fm : white];
    const bld = new THREE.Mesh(g, mats);
    bld.applyMatrix4(m); bld.castShadow = true; bld.receiveShadow = true;
    group.add(bld);
    const cb = new GeoBuilder();
    const [c0, c1] = zr(PS * (w + 20), PS * (w + 13));
    boxAt(cb, m, -L / 2, L / 2, H - 0.25, H + 0.1, c0, c1);
    for (let x = -L / 2 + 8; x < L / 2; x += 32) boxAt(cb, m, x - 0.15, x + 0.15, 0, H, ...zr(PS * (w + 13.3), PS * (w + 13.6)));
    group.add(mesh(cb.build(), dark));
    const c = new THREE.Vector3(0, 0, PS * (w + 27)).applyMatrix4(m);
    rects.push([c.x - 190, c.z - 40, c.x + 190, c.z + 40]);
  }
  // race control by the line
  {
    const y0 = track.pointAt(0, PS * w, {}).y + 0.06;
    const m = frameAt(track, -6, y0);
    const tt = towerTexture(); tt.repeat.set(2, 1);
    const g = new THREE.BoxGeometry(16, 13, 10); g.translate(0, 6.5, PS * (w + 26));
    const fm = new THREE.MeshStandardMaterial({ map: tt, roughness: 0.35, metalness: 0.2 });
    const t = new THREE.Mesh(g, [fm, fm, grey, grey, PS < 0 ? fm : white, PS > 0 ? fm : white]);
    t.applyMatrix4(m); t.castShadow = true; t.receiveShadow = true;
    group.add(t);
    const c = new THREE.Vector3(0, 0, PS * (w + 26)).applyMatrix4(m);
    rects.push([c.x - 30, c.z - 30, c.x + 30, c.z + 30]);
  }
  // grandstands opposite the pits
  const crowd = [];
  const rnd = mulberry32(5);
  for (const [s0, s1] of [[110, 290], [320, 500]]) {
    const sm = (s0 + s1) / 2, L = s1 - s0;
    const dF = w + 16, rows = 12, rd = 0.85, rr = 0.45;
    const base = groundAtSD(track, sm, GS * dF) - 0.2;
    const m = frameAt(track, sm, base);
    const b = new GeoBuilder({ color: true });
    const p = track.pointAt(sm, 0, {});
    const face = Math.atan2(-GS * -p.tz, -GS * p.tx); // toward the road
    const Z = d => GS * d;
    for (let r = 0; r < rows; r++) {
      const top = 0.9 + r * rr;
      boxAt(b, m, -L / 2, L / 2, -1, top, ...zr(Z(dF + r * rd), Z(dF + (r + 1) * rd)), [0.72, 0.72, 0.7]);
      boxAt(b, m, -L / 2, L / 2, top, top + 0.12, ...zr(Z(dF + r * rd + 0.3), Z(dF + r * rd + 0.8)), [0.16, 0.3, 0.55]);
      for (let x = -L / 2 + 0.4; x < L / 2; x += 0.62) {
        if (rnd() > 0.72) continue;
        const v = new THREE.Vector3(x + (rnd() - 0.5) * 0.1, top + 0.12, Z(dF + r * rd + 0.5)).applyMatrix4(m);
        crowd.push({ x: v.x, y: v.y, z: v.z, rot: face + (rnd() - 0.5) * 0.4 });
      }
    }
    const back = dF + rows * rd, topY = 0.9 + rows * rr;
    boxAt(b, m, -L / 2, L / 2, -1, topY + 3.2, ...zr(Z(back), Z(back + 0.3)), [0.8, 0.8, 0.78]);
    boxAt(b, m, -L / 2 - 0.5, L / 2 + 0.5, topY + 3.2, topY + 3.5, ...zr(Z(dF - 1.5), Z(back + 0.6)), [0.86, 0.87, 0.88]);
    for (let x = -L / 2; x <= L / 2; x += 20) boxAt(b, m, x - 0.15, x + 0.15, topY, topY + 3.2, ...zr(Z(back - 0.3), Z(back)), [0.4, 0.42, 0.45]);
    boxAt(b, m, -L / 2, L / 2, -1, 1.25, ...zr(Z(dF - 0.25), Z(dF)), [0.85, 0.85, 0.83]);
    group.add(mesh(b.build(), seatsMat));
    const c = new THREE.Vector3(0, 0, Z(dF + 5)).applyMatrix4(m);
    rects.push([c.x - L / 2 - 20, c.z - 25, c.x + L / 2 + 20, c.z + 25]);
  }
  buildSeated(crowd, group);
  return rects;
}

let _seated = null;
function seatedGeometries() {
  if (_seated) return _seated;
  const body = new GeoBuilder(), head = new GeoBuilder({ color: true });
  const m = new THREE.Matrix4();
  m.makeTranslation(0, 0.3, 0); body.add(new THREE.BoxGeometry(0.42, 0.56, 0.28), m);
  m.makeTranslation(0, 0.71, 0.02); head.add(new THREE.BoxGeometry(0.19, 0.22, 0.2), m, [0.78, 0.6, 0.48]);
  _seated = { body: body.build(), rest: head.build() };
  return _seated;
}

function buildSeated(spots, group) {
  if (!spots.length) return;
  const g = seatedGeometries();
  const bodyM = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const restM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const a = new THREE.InstancedMesh(g.body, bodyM, spots.length), b = new THREE.InstancedMesh(g.rest, restM, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const shirts = [0xb8322a, 0x2b4f8a, 0xe8e4dc, 0x2f6b45, 0xd9a520, 0x1d1d1d, 0x6d7a86, 0xd3672a, 0x86a9c9];
  spots.forEach((t, i) => {
    q.setFromAxisAngle(up, t.rot); s.set(1, 1, 1); p.set(t.x, t.y, t.z);
    m.compose(p, q, s); a.setMatrixAt(i, m); b.setMatrixAt(i, m);
    c.setHex(shirts[(i * 5 + (i >> 3)) % shirts.length]); a.setColorAt(i, c);
  });
  for (const im of [a, b]) { im.castShadow = false; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); }
}

// ------------------------------------------------------------------ start lights
export class StartLights {
  constructor(group, m) {
    this.mats = [];
    const lamp = new THREE.CircleGeometry(0.16, 16);
    for (let c = 0; c < 5; c++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x220606, emissive: 0xff1a0a, emissiveIntensity: 0, roughness: 0.3 });
      this.mats.push(mat);
      for (const r of [0, 1]) for (const dir of [-1, 1]) {
        const l = new THREE.Mesh(lamp, mat);
        l.position.set(dir * 0.21, 6.15 + r * 0.42, (c - 2) * 0.55);
        l.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        l.updateMatrix(); l.applyMatrix4(m);
        group.add(l);
      }
    }
    this.set(0);
  }
  set(n) { this.mats.forEach((m, i) => { m.emissiveIntensity = i < n ? 6 : 0; m.color.setHex(i < n ? 0xff3020 : 0x220606); }); }
}

// ------------------------------------------------------------------ layout dressing
export function gridSlot(track, k, startS = 0, poleSide = -1) {
  const row = k;
  const s = startS - 9 - row * 8;
  const d = (k % 2 === 0 ? poleSide : -poleSide) * track.w[track.idx(Math.round(s / track.ds))] * 0.42;
  return { s, d };
}

function board(text, opts) {
  const t = signTexture(text, opts);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
}

function chevronTexture(right) {
  return canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c3221a';
    for (let k = 0; k < 3; k++) {
      const x = 40 + k * 70;
      g.beginPath();
      if (right) { g.moveTo(x, 14); g.lineTo(x + 34, 14); g.lineTo(x + 70, 64); g.lineTo(x + 34, 114); g.lineTo(x, 114); g.lineTo(x + 36, 64); }
      else { g.moveTo(x + 70, 14); g.lineTo(x + 36, 14); g.lineTo(x, 64); g.lineTo(x + 36, 114); g.lineTo(x + 70, 114); g.lineTo(x + 34, 64); }
      g.closePath(); g.fill();
    }
  }, { repeat: false });
}

// A panel on two posts, facing drivers approaching from lower s.
function panel(group, track, s, d, w, h, y0, mat, obstacles) {
  const p = track.pointAt(s, d, {});
  const o = {}; track.heightAt(p.x, p.z, track.locate(p.x, p.z, {}), o);
  const g = new THREE.PlaneGeometry(w, h);
  const m = new THREE.Mesh(g, mat);
  m.position.set(p.x, o.h + y0 + h / 2, p.z);
  m.rotation.y = Math.atan2(-p.tx, -p.tz);
  m.castShadow = true;
  group.add(m);
  const back = new THREE.Mesh(g, solid(0x5b5f63));
  back.position.copy(m.position); back.rotation.y = m.rotation.y + Math.PI; back.position.x += p.tx * 0.02; back.position.z += p.tz * 0.02;
  group.add(back);
  const pg = new THREE.CylinderGeometry(0.04, 0.04, y0 + h, 6);
  for (const e of [-1, 1]) {
    const post = new THREE.Mesh(pg, solid(0x7a7f84, { metalness: 0.5 }));
    post.position.set(p.x - p.tz * e * w * 0.4 + p.tx * 0.04, o.h + (y0 + h) / 2, p.z + p.tx * e * w * 0.4 + p.tz * 0.04);
    group.add(post);
  }
  if (obstacles) obstacles.push({ x: p.x, z: p.z, r: 0.25, h: y0 + h, kind: 'board' });
}

// direction-specific pieces for one event layout; returns {group, lights}
export function buildDressing(track, ev, obstacles) {
  const group = new THREE.Group();
  const out = { group, lights: null };
  if (track.kind === 'circuit') {
    // start/finish line: chequered band across the road
    const w = track.w[0];
    const b = new GeoBuilder();
    for (const s of [-0.7, 0.7]) for (const d of [-w, w]) {
      const p = track.pointAt(s, d, {});
      b.vert(p.x, p.y + 0.008, p.z, 0, 1, 0, (d + w) / (2 * w) * (2 * w / 1.2) / 2, (s + 0.7) / 1.4);
    }
    b.idx.push(0, 1, 2, 1, 3, 2);
    const ck = checkerMaterial(); ck.map.repeat.set(2 * w / 4.8, 1);
    group.add(mesh(b.build(), ck, false));
    // grid boxes
    const poleSide = ev.poleSide ?? -1;
    const lb = new GeoBuilder();
    for (let k = 0; k < 12; k++) {
      const { s, d } = gridSlot(track, k, 0, poleSide);
      for (const [a, c, e, f] of [[s + 2.6, s + 2.75, d - 1.1, d + 1.1], [s - 1.6, s + 2.75, d - 1.1, d - 0.95], [s - 1.6, s + 2.75, d + 0.95, d + 1.1]]) {
        const base = lb.count;
        for (const [ss, dd] of [[a, e], [a, f], [c, e], [c, f]]) { const p = track.pointAt(ss, dd, {}); lb.vert(p.x, p.y + 0.007, p.z); }
        lb.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
    group.add(mesh(lb.build(), lineMaterial(), false));
    // gantry over the line
    const m = frameAt(track, 0);
    const gb = new GeoBuilder();
    const dl = -(w + 12), dr = w + 5.2;
    const yl = groundAtSD(track, 0, dl), yr = groundAtSD(track, 0, dr), y = track.pointAt(0, 0, {}).y;
    boxAt(gb, m, -0.3, 0.3, yl - y - 0.5, 7.4, dl - 0.3, dl + 0.3);
    boxAt(gb, m, -0.3, 0.3, yr - y - 0.5, 7.4, dr - 0.3, dr + 0.3);
    boxAt(gb, m, -0.45, 0.45, 6.9, 7.6, dl, dr);
    boxAt(gb, m, -0.2, 0.2, 5.85, 7.0, -1.6, 1.6);
    group.add(mesh(gb.build(), solid(0x2a2e33, { roughness: 0.5, metalness: 0.3 })));
    out.lights = new StartLights(group, m);
    // braking boards before the heavy stops
    for (const c of brakingPoints(track)) {
      for (const [dist, label] of [[300, '300'], [200, '200'], [100, '100']]) {
        const s = c.s - dist;
        const i = track.idx(Math.round(s / track.ds));
        const bar = c.side > 0 ? track.barR[i] : track.barL[i];
        if (!isFinite(bar)) continue;
        panel(group, track, s, c.side * (bar + 1.0), 1.3, 1.3, 0.9, board(label, { w: 256, h: 256, font: '700 150px Barlow Condensed, Arial Narrow, sans-serif' }));
      }
    }
  } else {
    const s0 = ev.from, s1 = ev.to;
    const arch = (s, text, colours) => {
      const w = track.w[track.idx(Math.round(s / track.ds))];
      const m = frameAt(track, s);
      const y = track.pointAt(s, 0, {}).y;
      const gb = new GeoBuilder();
      for (const d of [-(w + 1.6), w + 1.6]) {
        const yy = groundAtSD(track, s, d);
        boxAt(gb, m, -0.2, 0.2, yy - y - 0.4, 5.2, d - 0.2, d + 0.2);
        const p = track.pointAt(s, d, {});
        obstacles.push({ x: p.x, z: p.z, r: 0.3, h: 5, kind: 'post' });
      }
      group.add(mesh(gb.build(), solid(0x2a2e33)));
      const ban = new THREE.Mesh(new THREE.PlaneGeometry(2 * w + 3.2, 1.0), board(text, { w: 1024, h: 128, bg: colours[0], fg: colours[1], font: '700 86px Barlow Condensed, Arial Narrow, sans-serif' }));
      ban.material.side = THREE.DoubleSide;
      const p = track.pointAt(s, 0, {});
      ban.position.set(p.x, y + 4.7, p.z); ban.rotation.y = Math.atan2(-p.tx, -p.tz);
      group.add(ban);
    };
    arch(s0 + 0.5, 'START', ['#1f2328', '#f2f0ea']);
    arch(s1, 'FINISH', ['#f2f0ea', '#1f2328']);
    // warning board 100 m before the finish, stop control after it
    panel(group, track, s1 - 100, track.w[track.idx(Math.round((s1 - 100) / track.ds))] + 2.2, 1.1, 1.1, 1.0, board('FINISH', { w: 256, h: 256, bg: '#e7b416', font: '700 74px Barlow Condensed, Arial Narrow, sans-serif' }), obstacles);
    if (s1 + 220 < track.length) panel(group, track, s1 + 220, track.w[track.idx(Math.round((s1 + 220) / track.ds))] + 2.2, 1.1, 1.1, 1.0, board('STOP', { w: 256, h: 256, bg: '#c3221a', fg: '#ffffff', font: '700 96px Barlow Condensed, Arial Narrow, sans-serif' }), obstacles);
    // timing hut at the start
    {
      const w = track.w[track.idx(Math.round(s0 / track.ds))];
      const m = frameAt(track, s0 - 4);
      const gb = new GeoBuilder();
      const y = track.pointAt(s0 - 4, 0, {}).y, yy = groundAtSD(track, s0 - 4, w + 4);
      boxAt(gb, m, -1.5, 1.5, yy - y - 0.3, yy - y + 2.4, w + 3, w + 5.4);
      group.add(mesh(gb.build(), solid(0xd8d6cf)));
      const p = track.pointAt(s0 - 4, w + 4.2, {});
      obstacles.push({ x: p.x, z: p.z, r: 1.4, h: 2.4, kind: 'hut' });
    }
    // chevrons on the outside of hairpins and the tightest corners
    const tR = chevronTexture(true), tL = chevronTexture(false);
    const mR = new THREE.MeshStandardMaterial({ map: tR, roughness: 0.6 }), mL = new THREE.MeshStandardMaterial({ map: tL, roughness: 0.6 });
    let last = -1e9;
    for (let i = Math.round(s0 / track.ds) + 20; i < Math.round(s1 / track.ds) - 5; i++) {
      const k = track.curv[i];
      if (Math.abs(k) < 1 / 30 || Math.abs(k) < Math.abs(track.curv[i - 1]) || Math.abs(k) < Math.abs(track.curv[i + 1])) continue;
      if (i * track.ds - last < 60) continue;
      last = i * track.ds;
      const side = -Math.sign(k); // outside
      for (const off of [-10, -4, 2]) {
        const s = (i + off) * track.ds;
        const ii = track.idx(i + off);
        panel(group, track, s, side * (track.w[ii] + 3.4), 1.6, 0.8, 0.5, k > 0 ? mR : mL, obstacles);
      }
    }
  }
  return out;
}

// corners preceded by a long straight: where the circuit's braking boards go
export function brakingPoints(track) {
  const out = [];
  const n = track.n, ds = track.ds;
  for (let i = 0; i < n; i++) {
    const k = Math.abs(track.curv[i]);
    if (k < 1 / 120) continue;
    const kp = Math.abs(track.curv[track.idx(i - 1)]), kn = Math.abs(track.curv[track.idx(i + 1)]);
    if (k < kp || k < kn) continue;
    // turn-in: walk back until the road is nearly straight
    let j = i;
    while (Math.abs(track.curv[track.idx(j - 1)]) > 1 / 400 && i - j < 200) j--;
    let straight = 0;
    for (let q = j - 1; q > j - 400; q--) { if (Math.abs(track.curv[track.idx(q)]) > 1 / 500) break; straight++; }
    if (straight * ds < 330) continue;
    if (out.some(c => Math.abs(track.delta(c.s, j * ds)) < 400)) continue;
    out.push({ s: j * ds, side: -Math.sign(track.curv[i]) });
  }
  return out;
}
