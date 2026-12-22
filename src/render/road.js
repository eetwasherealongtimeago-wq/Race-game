// Road surface, kerbs, painted lines, rubber and rut decals, and barriers (armco, pit wall,
// village stone walls, tyre walls, catch fences), all built from the track samples.
import * as THREE from 'three';
import { GeoBuilder, Tiles } from './geom.js';
import { ribbonSamples } from './terrain.js';
import { roadMaterial, kerbMaterial, lineMaterial, tex, canvasTexture, solid } from './materials.js';
import { SURF } from '../physics/surfaces.js';
import { clamp, smoothstep, valueNoise, mulberry32 } from '../world/noise.js';

const ROAD_COLS = [-1, -0.8, -0.45, 0, 0.45, 0.8, 1];
const KIND = { [SURF.ASPHALT]: 'asphalt', [SURF.TARMAC]: 'tarmac', [SURF.GRAVEL]: 'gravel', [SURF.DIRT]: 'gravel', [SURF.CONCRETE]: 'concrete' };

function roadNormal(track, i, out) {
  const g = track.grade[i], bk = track.bank[i], tx = track.tx[i], tz = track.tz[i];
  const rx = -tz, ry = bk, rz = tx;
  let nx = ry * tz - rz * g, ny = rz * tx - rx * tz, nz = rx * g - ry * tx;
  const l = Math.hypot(nx, ny, nz);
  out[0] = nx / l; out[1] = ny / l; out[2] = nz / l;
  return out;
}

export function buildRoad(track, group) {
  const idxs = ribbonSamples(track);
  const mats = {};
  const mat = k => mats[k] || (mats[k] = roadMaterial(k));
  // tint per sample (dirt patches darker and browner), smoothed so changes are gradual
  const tint = new Float32Array(track.n);
  for (let i = 0; i < track.n; i++) tint[i] = track.surf[i] === SURF.DIRT ? 1 : 0;
  const tintS = new Float32Array(track.n);
  for (let i = 0; i < track.n; i++) { let a = 0, c = 0; for (let k = -12; k <= 12; k++) { const j = track.idx(i + k); a += tint[j]; c++; } tintS[i] = a / c; }
  let b = null, kind = null, rows = 0;
  const nrm = [0, 1, 0], col = [1, 1, 1];
  const flush = () => {
    if (b && rows > 1) {
      const m = new THREE.Mesh(b.build(), mat(kind));
      m.material.vertexColors = true;
      m.receiveShadow = true; m.matrixAutoUpdate = false;
      group.add(m);
    }
    b = null; rows = 0;
  };
  let lastRow = null;
  for (let q = 0; q < idxs.length; q++) {
    const i = idxs[q];
    const k = KIND[track.surf[i]] || 'asphalt';
    if (k !== kind || rows >= 120) {
      // start a new chunk, repeating the last row so there is no gap
      const prevKind = kind;
      flush();
      kind = k; b = new GeoBuilder({ color: true });
      if (lastRow && prevKind === k) { for (const v of lastRow) b.vert(...v); rows = 1; }
      else if (lastRow) { for (const v of lastRow) b.vert(...v); rows = 1; }
    }
    const w = track.w[i], tx = track.tx[i], tz = track.tz[i], s = q === idxs.length - 1 && track.closed && i === 0 ? track.length : i * track.ds;
    roadNormal(track, i, nrm);
    const t = tintS[i];
    const row = [];
    for (const f of ROAD_COLS) {
      const d = f * w;
      const x = track.px[i] - tz * d, z = track.pz[i] + tx * d;
      const n = valueNoise(x / 9, z / 9, 3) * 0.08 + valueNoise(s / 60, f, 8) * 0.06;
      const edge = Math.abs(f) > 0.9 ? 0.04 : 0;
      col[0] = (0.97 - n - edge) * (1 - t * 0.12); col[1] = (0.97 - n - edge) * (1 - t * 0.2); col[2] = (0.97 - n - edge) * (1 - t * 0.3);
      row.push([x, track.roadHeight(i, 0, d), z, nrm[0], nrm[1], nrm[2], d / 5 + 0.5, s / 5, [...col]]);
    }
    const base = b.count;
    for (const v of row) b.vert(...v);
    if (rows > 0) {
      const r0 = base - ROAD_COLS.length;
      for (let c = 0; c < ROAD_COLS.length - 1; c++) {
        const a = r0 + c, bb = a + 1, d = base + c, e = d + 1;
        b.idx.push(a, bb, d, bb, e, d);
      }
    }
    rows++;
    lastRow = row;
  }
  flush();
}

// Kerbs: raised strips following the physics profile, with a vertical outer face.
export function buildKerbs(track, group) {
  if (!track.kerbW) return;
  const idxs = ribbonSamples(track);
  const material = kerbMaterial();
  const KC = [0, 0.12, 0.26, 0.4, 0.55, 0.7, 0.84, 0.995];
  const o = {}, L = { i: 0, u: 0, d: 0 };
  for (const side of [-1, 1]) {
    const flag = side > 0 ? track.kerbR : track.kerbL;
    let b = null, prev = -1;
    const end = () => {
      if (b && b.idx.length) { const g = b.build(); g.computeVertexNormals(); const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); }
      b = null; prev = -1;
    };
    for (let q = 0; q < idxs.length; q++) {
      const i = idxs[q];
      if (!flag[i]) { end(); continue; }
      if (!b) b = new GeoBuilder();
      const w = track.w[i], tx = track.tx[i], tz = track.tz[i];
      const s = q === idxs.length - 1 && track.closed && i === 0 ? track.length : i * track.ds;
      const base = b.count;
      for (const k of KC) {
        const d = side * (w + k * track.kerbW);
        const x = track.px[i] - tz * d, z = track.pz[i] + tx * d;
        L.i = i; L.u = 0; L.d = d;
        track.heightAt(x, z, L, o);
        b.vert(x, o.h, z, 0, 1, 0, k, s / 3);
      }
      // outer face down to the verge
      const d = side * (w + track.kerbW);
      const x = track.px[i] - tz * d, z = track.pz[i] + tx * d;
      L.d = d * 1.001; track.heightAt(x, z, L, o);
      b.vert(x, o.h - 0.04, z, side * -tz, 0, side * tx, 1, s / 3);
      const C = KC.length + 1;
      if (prev >= 0) {
        for (let c = 0; c < C - 1; c++) {
          const a = prev + c, bb = a + 1, dd = base + c, e = dd + 1;
          if (side > 0) b.idx.push(a, bb, dd, bb, e, dd); else b.idx.push(a, dd, bb, bb, dd, e);
        }
      }
      prev = base;
    }
    end();
  }
}

// White edge lines on the circuit.
export function buildLines(track, group) {
  const idxs = ribbonSamples(track);
  const b = new GeoBuilder();
  const nrm = [0, 1, 0];
  for (const side of [-1, 1]) {
    let prev = -1;
    for (const i of idxs) {
      const w = track.w[i], tx = track.tx[i], tz = track.tz[i];
      roadNormal(track, i, nrm);
      const base = b.count;
      for (const off of [0.32, 0.12]) {
        const d = side * (w - off);
        b.vert(track.px[i] - tz * d, track.roadHeight(i, 0, d) + 0.004, track.pz[i] + tx * d, nrm[0], nrm[1], nrm[2]);
      }
      if (prev >= 0) { if (side > 0) b.idx.push(prev, prev + 1, base, prev + 1, base + 1, base); else b.idx.push(prev, base, prev + 1, prev + 1, base, base + 1); }
      prev = base;
    }
  }
  const m = new THREE.Mesh(b.build(), lineMaterial());
  m.receiveShadow = true; m.matrixAutoUpdate = false;
  group.add(m);
}

// Dark decals along the driven line: rubber on the circuit, swept wheel tracks on gravel.
export function buildDecals(track, line, group, kind) {
  if (!line) return;
  const idxs = ribbonSamples(track);
  const strips = kind === 'circuit'
    ? [{ off: 0, cols: [-1.4, -0.7, 0, 0.7, 1.4], a: [0, 0.6, 1, 0.6, 0], alpha: 0.22, color: [0.02, 0.02, 0.02] }]
    : [-0.78, 0.78].map(off => ({ off, cols: [-0.5, -0.18, 0.18, 0.5], a: [0, 1, 1, 0], alpha: 0.34, color: [0.1, 0.085, 0.07] }));
  const b = new GeoBuilder({ uv: false });
  b.col = [];
  const nrm = [0, 1, 0];
  // smooth the line offset more than the AI needs, decals should not wiggle
  const n = track.n, ld = new Float32Array(n);
  for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let k = -6; k <= 6; k++) { const j = track.idx(i + k); a += line.d[j]; c++; } ld[i] = a / c; }
  for (const st of strips) {
    let prev = -1;
    for (const i of idxs) {
      const sf = track.surf[i];
      const on = kind === 'circuit' ? 1 : (sf === SURF.GRAVEL || sf === SURF.DIRT ? 1 : 0);
      const w = track.w[i], tx = track.tx[i], tz = track.tz[i];
      roadNormal(track, i, nrm);
      const base = b.count;
      st.cols.forEach((c, k) => {
        const d = clamp(ld[i] + st.off + c, -w + 0.2, w - 0.2);
        b.pos.push(track.px[i] - tz * d, track.roadHeight(i, 0, d) + 0.006, track.pz[i] + tx * d);
        b.nor.push(nrm[0], nrm[1], nrm[2]);
        b.col.push(st.color[0], st.color[1], st.color[2], st.a[k] * st.alpha * on);
      });
      if (prev >= 0) for (let c = 0; c < st.cols.length - 1; c++) b.idx.push(prev + c, prev + c + 1, base + c, prev + c + 1, base + c + 1, base + c);
      prev = base;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 4));
  g.setIndex(b.idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  m.matrixAutoUpdate = false; m.renderOrder = 1;
  group.add(m);
}

// ------------------------------------------------------------------ barriers
const ARMCO = [[0, 0.4], [0.07, 0.46], [0.03, 0.57], [0.07, 0.68], [0, 0.75]];
const WALL = [[0.05, -0.3], [0, 0.25], [0.15, 0.5], [0.18, 1.05], [0.42, 1.05], [0.42, -0.3]];
const STONE = [[0, -0.3], [0, 0.85], [0.1, 1.0], [0.5, 1.0], [0.6, 0.85], [0.6, -0.3]];

function profileStrip(b, path, prof, uScale, side, shift = 0) {
  // path: [{x, y, z, nx, nz, s}] with (nx, nz) pointing toward the road
  const P = prof.length;
  for (let k = 0; k < path.length; k++) {
    const p = path[k];
    for (let j = 0; j < P; j++) {
      const [o, h] = prof[j];
      b.vert(p.x - p.nx * (o + shift), p.y + h, p.z - p.nz * (o + shift), p.nx, 0, p.nz, p.s * uScale, h + o);
    }
    if (k > 0) {
      const r0 = (k - 1) * P + b._base, r1 = k * P + b._base;
      for (let j = 0; j < P - 1; j++) {
        if (side > 0) b.idx.push(r0 + j, r0 + j + 1, r1 + j, r0 + j + 1, r1 + j + 1, r1 + j);
        else b.idx.push(r0 + j, r1 + j, r0 + j + 1, r0 + j + 1, r1 + j, r1 + j + 1);
      }
    }
  }
}

function barrierPaths(track, side, look) {
  const idxs = ribbonSamples(track);
  const bar = side > 0 ? track.barR : track.barL;
  const runs = [];
  let cur = null;
  const loc = {}, o = {};
  for (const i of idxs) {
    const B = bar[i];
    let ok = isFinite(B);
    const k = track.curv[i];
    if (ok && Math.sign(k) === side && Math.abs(k) > 1e-4 && B > 0.85 / Math.abs(k)) ok = false;
    let x = 0, z = 0;
    if (ok) {
      const d = side * B;
      x = track.px[i] - track.tz[i] * d; z = track.pz[i] + track.tx[i] * d;
      const L = track.locate(x, z, loc);
      if (!L || Math.abs(track.delta(L.s, i * track.ds)) > 10) ok = false;
    }
    const type = ok ? look.barrier(track, i, side) : null;
    if (!ok || !type || (cur && (cur.type.id !== type.id || Math.hypot(x - cur.pts[cur.pts.length - 1].x, z - cur.pts[cur.pts.length - 1].z) > 12))) {
      if (cur && cur.pts.length > 1) runs.push(cur);
      cur = null;
      if (!ok || !type) continue;
    }
    if (!cur) cur = { type, pts: [] };
    const loc2 = track.locate(x, z, loc);
    track.heightAt(x, z, loc2, o);
    cur.pts.push({ x, z, y: o.h, i, nx: track.tz[i] * side, nz: -track.tx[i] * side });
  }
  if (cur && cur.pts.length > 1) runs.push(cur);
  // closed loops: join a run that wraps across the start
  for (const r of runs) {
    let s = 0;
    r.pts.forEach((p, k) => { if (k) s += Math.hypot(p.x - r.pts[k - 1].x, p.z - r.pts[k - 1].z); p.s = s; });
    // recompute normals from the polyline so diagonal transitions face correctly
    r.pts.forEach((p, k) => {
      const a = r.pts[Math.max(0, k - 1)], c = r.pts[Math.min(r.pts.length - 1, k + 1)];
      let dx = c.x - a.x, dz = c.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      // toward the road = left of travel for the right side, right of travel for the left side
      p.nx = side > 0 ? dz : -dz; p.nz = side > 0 ? -dx : dx;
    });
  }
  return runs;
}

let _tyreTex = null, _fenceTex = null;
function tyreMaterial() {
  _tyreTex = _tyreTex || canvasTexture(64, 64, (g, w, h) => {
    g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) { g.fillStyle = '#0c0c0c'; g.fillRect(0, y * 16 + 13, w, 3); g.fillStyle = '#262626'; g.fillRect(0, y * 16 + 2, w, 3); }
  });
  return new THREE.MeshStandardMaterial({ map: _tyreTex, roughness: 0.92, side: THREE.DoubleSide });
}
function fenceMaterial() {
  _fenceTex = _fenceTex || canvasTexture(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(190,196,200,1)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
    g.fillStyle = 'rgba(160,166,170,1)'; g.fillRect(0, 0, w, 3);
  });
  return new THREE.MeshStandardMaterial({ map: _fenceTex, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, metalness: 0.5, roughness: 0.5 });
}

// cast concrete parapet: four-metre panels with joints, rain streaks and a painted foot
function panelTexture() {
  const rnd = mulberry32(77);
  const t = canvasTexture(1024, 128, (g, W, H) => {
    g.fillStyle = '#a9aba9'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 4; k++) { const v = 160 + rnd() * 18; g.fillStyle = `rgba(${v},${v + 1},${v - 1},.6)`; g.fillRect(k * W / 4, 0, W / 4, H); }
    for (let k = 0; k < 150; k++) { const x = rnd() * W, h = 16 + rnd() * 80; const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, `rgba(48,50,50,${0.05 + rnd() * 0.16})`); s.addColorStop(1, 'rgba(48,50,50,0)'); g.fillStyle = s; g.fillRect(x, 0, 2 + rnd() * 9, h); }
    const foot = g.createLinearGradient(0, H * 0.6, 0, H); foot.addColorStop(0, 'rgba(40,40,40,0)'); foot.addColorStop(1, 'rgba(40,40,40,.45)'); g.fillStyle = foot; g.fillRect(0, H * 0.6, W, H * 0.4);
    g.fillStyle = 'rgba(30,32,32,.75)'; for (let k = 0; k < 4; k++) g.fillRect(k * W / 4, 0, 3, H);
  });
  t.repeat.set(1 / 8, 1 / 1.5); // strips are mapped at half a unit per metre along and one per metre up
  return t;
}

export function buildBarriers(track, look, group, obstacles) {
  const steel = new THREE.MeshStandardMaterial({ color: 0xb4b9bd, metalness: 0.7, roughness: 0.42, side: THREE.DoubleSide });
  const post = solid(0x6e7377, { metalness: 0.5, roughness: 0.6 });
  const concrete = look.panels ? new THREE.MeshStandardMaterial({ map: panelTexture(), roughness: 0.8 }) : new THREE.MeshStandardMaterial({ map: tex('concrete_floor_02_c'), color: 0xe2e0da, roughness: 0.85 });
  const stone = new THREE.MeshStandardMaterial({ map: tex('rock_face_03_c'), normalMap: tex('rock_face_03_n', { srgb: false }), roughness: 0.95, color: 0xb8b0a4 });
  const rail = new Tiles(400, () => new GeoBuilder()), posts = new Tiles(400, () => new GeoBuilder()), walls = new Tiles(400, () => new GeoBuilder()), stones = new Tiles(400, () => new GeoBuilder()), fences = new Tiles(400, () => new GeoBuilder());
  const tyres = [];
  const postGeo = new THREE.BoxGeometry(0.1, 0.95, 0.14);
  const fencePost = new THREE.CylinderGeometry(0.05, 0.05, 3.8, 6);
  const mtx = new THREE.Matrix4();
  for (const side of [-1, 1]) {
    for (const run of barrierPaths(track, side, look)) {
      const t = run.type, p0 = run.pts[0];
      const target = t.key === 'armco' ? rail : t.key === 'wall' ? walls : stones;
      const b = target.at(p0.x, p0.z);
      b._base = b.count;
      // with a tyre wall in front, the tyres sit on the barrier line and the rail behind them
      const shift = t.tyres ? 0.72 : 0;
      profileStrip(b, run.pts, t.key === 'armco' ? ARMCO : t.key === 'wall' ? WALL : STONE, t.key === 'armco' ? 0.25 : 0.5, side, shift);
      // posts, tyres and fences along the run
      let acc = 0, accT = 0, accF = 0;
      for (let k = 1; k < run.pts.length; k++) {
        const a = run.pts[k - 1], c = run.pts[k];
        const seg = Math.hypot(c.x - a.x, c.z - a.z);
        for (let u = 0; u < seg; u += 0.25) {
          const f = u / seg, x = a.x + (c.x - a.x) * f, z = a.z + (c.z - a.z) * f, y = a.y + (c.y - a.y) * f;
          const nx = a.nx, nz = a.nz;
          acc += 0.25; accT += 0.25; accF += 0.25;
          if (t.key === 'armco' && acc >= 3.8) {
            acc = 0;
            mtx.makeRotationY(Math.atan2(nx, nz)).setPosition(x - nx * (0.12 + shift), y + 0.35, z - nz * (0.12 + shift));
            posts.at(x, z).add(postGeo, mtx);
          }
          if (t.tyres && accT >= 0.7) {
            accT = 0;
            tyres.push([x - nx * 0.36, y, z - nz * 0.36, Math.random() * 6]);
          }
          if (t.fence && accF >= 3.5) {
            accF = 0;
            mtx.identity().setPosition(x - nx * (0.55 + shift), y + 1.9, z - nz * (0.55 + shift));
            fences.at(x, z).add(fencePost, mtx);
          }
        }
      }
      if (t.fence) {
        const fb = fences.at(p0.x, p0.z);
        fb._base = fb.count;
        profileStrip(fb, run.pts, [[0, t.key === 'wall' ? 1.1 : 0.85], [0, 3.7]], 0.6, side, 0.55 + shift);
      }
      // stone walls and the pit wall: posts of obstacles are not needed, barriers collide
    }
  }
  const add = (tiles, m, cast = true) => tiles.meshes(m, { cast }).forEach(x => { x.geometry.computeVertexNormals(); group.add(x); });
  add(rail, steel); posts.meshes(post, { cast: true }).forEach(x => group.add(x)); add(walls, concrete); add(stones, stone);
  add(fences, fenceMaterial(), false);
  if (tyres.length) {
    const g = new THREE.CylinderGeometry(0.34, 0.34, 1.0, 8, 1, true);
    g.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(g, tyreMaterial(), tyres.length);
    tyres.forEach((t, k) => { mtx.makeRotationY(t[3]).setPosition(t[0], t[1] - 0.05, t[2]); im.setMatrixAt(k, mtx); });
    im.castShadow = true; im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  }
}
