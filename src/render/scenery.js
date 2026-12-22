// Trees, rocks, poles, the village and spectators. Everything is placed deterministically
// from the track, so a location always looks the same; anything a car can hit near the
// road is also returned as a collision obstacle.
import * as THREE from 'three';
import { GeoBuilder, Tiles, houseGeometry, rockGeometry } from './geom.js';
import { tex, canvasTexture, solid } from './materials.js';
import { SURF } from '../physics/surfaces.js';
import { mulberry32, fbm, valueNoise, smoothstep, clamp, lerp } from '../world/noise.js';

// ------------------------------------------------------------------ foliage
function leafTexture(kind, seed) {
  const rnd = mulberry32(seed);
  return canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // clusters of small leaves, darker toward each cluster's core for depth
    const clusters = kind === 'needle' ? 26 : 22;
    for (let c = 0; c < clusters; c++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 88;
      const cx = w / 2 + Math.cos(a) * r, cy = h / 2 + Math.sin(a) * r;
      const n = kind === 'needle' ? 34 : 26;
      for (let i = 0; i < n; i++) {
        const t = i / n; // later leaves are on top and lighter
        const ang = rnd() * Math.PI * 2, rr = (1 - t * 0.6) * (kind === 'needle' ? 26 : 24) * Math.sqrt(rnd());
        const x = cx + Math.cos(ang) * rr, y = cy + Math.sin(ang) * rr;
        const light = kind === 'needle' ? 9 + t * 17 + rnd() * 6 : 11 + t * 22 + rnd() * 7;
        if (kind === 'needle') {
          g.strokeStyle = `hsl(${92 + rnd() * 22}, ${26 + rnd() * 14}%, ${light}%)`;
          g.lineWidth = 1.6 + rnd();
          const d = ang + (rnd() - 0.5) * 0.6, l = 9 + rnd() * 9;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(d) * l, y + Math.sin(d) * l); g.stroke();
        } else {
          g.fillStyle = `hsl(${74 + rnd() * 30}, ${28 + rnd() * 22}%, ${light}%)`;
          const l = 7 + rnd() * 7;
          g.save(); g.translate(x, y); g.rotate(rnd() * Math.PI);
          g.beginPath(); g.ellipse(0, 0, l, l * 0.5, 0, 0, Math.PI * 2); g.fill(); g.restore();
        }
      }
    }
  }, { repeat: false });
}

function foliageMaterial(kind) {
  const m = new THREE.MeshStandardMaterial({ map: leafTexture(kind, kind === 'needle' ? 5 : 9), vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
  // keep the volumetric (spherical) normals on both sides of each card
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;'); };
  m.customProgramCacheKey = () => 'foliage';
  return m;
}

// Canopy of crossed cards with normals pointing away from the canopy centre and darker
// vertex colour toward the inside and the underside (cheap self-shadowing).
function canopy(b, rnd, cx, cy, cz, rx, ry, rz, cards, size, upBias = 0.25) {
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const col = [1, 1, 1];
  for (let k = 0; k < cards; k++) {
    let px, py, pz;
    do { px = rnd() * 2 - 1; py = rnd() * 2 - 1; pz = rnd() * 2 - 1; } while (px * px + py * py + pz * pz > 1);
    const sh = 0.45 + 0.55 * Math.cbrt(rnd());
    const l = Math.hypot(px, py, pz) || 1;
    px = px / l * sh; py = py / l * sh; pz = pz / l * sh;
    const ox = cx + px * rx, oy = cy + py * ry, oz = cz + pz * rz;
    e.set(rnd() * Math.PI, rnd() * Math.PI * 2, rnd() * Math.PI); q.setFromEuler(e);
    const s = size * (0.75 + rnd() * 0.5);
    const base = b.count;
    for (const [a, c] of corners) {
      v.set(a * s * 0.5, c * s * 0.5, 0).applyQuaternion(q);
      const x = ox + v.x, y = oy + v.y, z = oz + v.z;
      const nx0 = (x - cx) / rx, ny0 = (y - cy) / ry, nz0 = (z - cz) / rz;
      const rad = Math.min(1, Math.hypot(nx0, ny0, nz0));
      const ao = clamp(0.38 + 0.5 * rad + 0.22 * ny0, 0.3, 1.05);
      col[0] = col[1] = col[2] = ao;
      let nx = nx0, ny = ny0 + upBias, nz = nz0;
      const nl = Math.hypot(nx, ny, nz) || 1;
      b.vert(x, y, z, nx / nl, ny / nl, nz / nl, (a + 1) / 2, (c + 1) / 2, col);
    }
    b.quad(base, base + 1, base + 2, base + 3);
  }
}

// conifer: tiers of drooping cards around the trunk, normals radial from the axis
function coniferCanopy(b, rnd, h0, h1, r0, tiers, perTier) {
  const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const col = [1, 1, 1];
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = lerp(h0, h1, f), r = lerp(r0, 0.35, f);
    for (let k = 0; k < perTier; k++) {
      const a = (k / perTier + rnd() * 0.15 + t * 0.37) * Math.PI * 2;
      const cx = Math.cos(a) * r * 0.55, cz = Math.sin(a) * r * 0.55;
      e.set(-0.9 + rnd() * 0.3, -a + Math.PI / 2, 0, 'YXZ'); q.setFromEuler(e);
      const sw = r * 1.25 + 0.6, sh = r * 1.05 + 0.6;
      const base = b.count;
      for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        v.set(u * sw * 0.5, w * sh * 0.5, 0).applyQuaternion(q);
        const x = cx + v.x, yy = y + v.y, z = cz + v.z;
        const rad = Math.min(1, Math.hypot(x, z) / (r + 0.4));
        const ao = clamp(0.35 + 0.55 * rad + 0.25 * f + (w > 0 ? 0.08 : -0.08), 0.3, 1.05);
        col[0] = col[1] = col[2] = ao;
        let nx = x, ny = 0.6 + (yy - y) * 0.3, nz = z;
        const nl = Math.hypot(nx, ny, nz) || 1;
        b.vert(x, yy, z, nx / nl, ny / nl, nz / nl, (u + 1) / 2, (w + 1) / 2, col);
      }
      b.quad(base, base + 1, base + 2, base + 3);
    }
  }
}

function trunk(h, r0, r1, sides = 7) {
  const g = new THREE.CylinderGeometry(r1, r0, h, sides, 1, true);
  g.translate(0, h / 2, 0);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * h / 1.5);
  return g;
}

// tree species with a detailed crown for near views and a sparse one for distance
function makeSpecies() {
  const out = {};
  const mk = (seed, fn) => { const near = new GeoBuilder({ color: true }), far = new GeoBuilder({ color: true }); fn(near, mulberry32(seed), 1); fn(far, mulberry32(seed + 1), 0); return [near.build(), far.build()]; };
  // maritime pine: tall bare trunk, flat umbrella crown
  let [n, f] = mk(21, (b, rnd, hi) => {
    canopy(b, rnd, 0.4, 12.2, 0, 3.4, 1.5, 3.4, hi ? 26 : 8, hi ? 2.3 : 3.6, 0.5);
    canopy(b, rnd, -0.8, 10.6, 0.6, 2.4, 1.2, 2.2, hi ? 12 : 4, hi ? 2.0 : 3.0, 0.5);
  });
  out.pine = { trunk: trunk(12.6, 0.26, 0.12), trunkFar: trunk(12.6, 0.26, 0.12, 4), crown: n, crownFar: f, r: 0.26, kind: 'needle' };
  [n, f] = mk(33, (b, rnd, hi) => canopy(b, rnd, 0, 6.2, 0, 3.6, 2.9, 3.6, hi ? 36 : 10, hi ? 2.3 : 3.8, 0.3));
  out.broad = { trunk: trunk(6.0, 0.3, 0.15), trunkFar: trunk(6.0, 0.3, 0.15, 4), crown: n, crownFar: f, r: 0.3, kind: 'leaf' };
  [n, f] = mk(45, (b, rnd, hi) => coniferCanopy(b, rnd, 1.6, 11.5, 2.7, hi ? 9 : 5, hi ? 6 : 4));
  out.fir = { trunk: trunk(11, 0.22, 0.06), trunkFar: trunk(11, 0.22, 0.06, 4), crown: n, crownFar: f, r: 0.22, kind: 'needle' };
  [n, f] = mk(57, (b, rnd, hi) => canopy(b, rnd, 0, 0.9, 0, 1.3, 0.9, 1.3, hi ? 10 : 4, hi ? 1.4 : 2.0, 0.4));
  out.shrub = { trunk: null, crown: n, crownFar: f, r: 0, kind: 'leaf' };
  return out;
}

// ------------------------------------------------------------------ placement
export function placeTrees(track, look, quality, rects) {
  const rnd = mulberry32(look.seed || 3);
  const b = track.bounds, spacing = look.treeSpacing;
  const L = {}, o = {};
  const out = [];
  const dens = quality.trees ?? 1;
  const maxD = look.treeBand;
  for (let z = b.minz - maxD; z < b.maxz + maxD; z += spacing) {
    for (let x = b.minx - maxD; x < b.maxx + maxD; x += spacing) {
      const px = x + (rnd() - 0.5) * spacing * 0.9, pz = z + (rnd() - 0.5) * spacing * 0.9;
      const r1 = rnd(), r2 = rnd(), r3 = rnd();
      const dist = track.df.distAt(px, pz);
      if (dist > maxD) continue;
      const loc = track.locate(px, pz, L);
      let near = Infinity;
      if (loc) {
        const out_ = Math.abs(loc.d) - track.w[loc.i];
        const side = loc.d > 0;
        const run = side ? track.runR[loc.i] : track.runL[loc.i];
        const bar = side ? track.barR[loc.i] : track.barL[loc.i];
        if (out_ < look.treeClear(run, bar - track.w[loc.i])) continue;
        near = out_;
      }
      if (rects && rects.some(r => px > r[0] && px < r[2] && pz > r[1] && pz < r[3])) continue;
      track.heightAt(px, pz, loc, o);
      const pick = look.tree(o.surf, px, pz, dist, near, r1, r2);
      if (!pick || r3 > pick.p * dens) continue;
      out.push({ x: px, y: o.h, z: pz, type: pick.type, s: pick.s, rot: rnd() * 6.283, tint: rnd(), near });
    }
  }
  return out;
}

// All trees of a location drawn with a few instanced meshes per species: detailed crowns
// near the camera, sparse ones further out, nothing beyond the draw distance. The instance
// lists are rebuilt as the camera moves.
export function buildTrees(trees, group, obstacles, quality) {
  const species = makeSpecies();
  const bark = new THREE.MeshStandardMaterial({ map: tex('pine_bark_c'), normalMap: tex('pine_bark_n', { srgb: false }), roughness: 0.95, color: 0xb0a598 });
  const fol = { leaf: foliageMaterial('leaf'), needle: foliageMaterial('needle') };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const sets = {};
  for (const t of trees) {
    const sp = species[t.type];
    if (sp.r && t.near < 16) obstacles.push({ x: t.x, z: t.z, r: sp.r * t.s + 0.04, h: 6, kind: 'tree' });
    (sets[t.type] || (sets[t.type] = [])).push(t);
  }
  const lists = [];
  for (const [type, list] of Object.entries(sets)) {
    const sp = species[type], n = list.length;
    const mats = new Float32Array(n * 16), cols = new Float32Array(n * 3), pos = new Float32Array(n * 2);
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, t.rot);
      sc.set(t.s * (0.92 + t.tint * 0.16), t.s, t.s * (0.92 + (1 - t.tint) * 0.16));
      p.set(t.x, t.y - 0.25, t.z);
      m.compose(p, q, sc).toArray(mats, i * 16);
      // muted greens, varied per tree
      const g = sp.kind === 'needle' ? 0.62 : 0.78;
      c.setRGB(g * (0.82 + t.tint * 0.3), g * (0.9 + t.tint * 0.14), g * (0.62 + (1 - t.tint) * 0.2));
      cols.set([c.r, c.g, c.b], i * 3);
      pos[i * 2] = t.x; pos[i * 2 + 1] = t.z;
    });
    const mk = (geo, mat, cast) => {
      if (!geo) return null;
      const im = new THREE.InstancedMesh(geo, mat, n);
      if (mat !== bark) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      im.count = 0; im.frustumCulled = false;
      im.castShadow = cast; im.receiveShadow = true;
      group.add(im);
      return im;
    };
    const shadows = quality.treeShadows !== false;
    lists.push({
      n, mats, cols, pos,
      near: [mk(sp.crown, fol[sp.kind], shadows), mk(sp.trunk, bark, shadows)],
      far: [mk(sp.crownFar, fol[sp.kind], false), mk(sp.trunkFar, bark, false)],
    });
  }
  const nearD = quality.treeNear ?? 200, farD = quality.treeDistance ?? 900;
  let lastX = Infinity, lastZ = Infinity;
  return {
    meshes: lists.flatMap(l => [...l.near, ...l.far]).filter(Boolean),
    update(cam, force = false) {
      if (!force && Math.hypot(cam.x - lastX, cam.z - lastZ) < 12) return;
      lastX = cam.x; lastZ = cam.z;
      const n2 = nearD * nearD, f2 = farD * farD;
      for (const l of lists) {
        let a = 0, b = 0;
        const [nc, nt] = l.near, [fc, ft] = l.far;
        for (let i = 0; i < l.n; i++) {
          const dx = l.pos[i * 2] - cam.x, dz = l.pos[i * 2 + 1] - cam.z, d2 = dx * dx + dz * dz;
          if (d2 > f2) continue;
          const nearOne = d2 < n2;
          const k = nearOne ? a++ : b++;
          const [cm, tm] = nearOne ? [nc, nt] : [fc, ft];
          cm.instanceMatrix.array.set(l.mats.subarray(i * 16, i * 16 + 16), k * 16);
          cm.instanceColor.array.set(l.cols.subarray(i * 3, i * 3 + 3), k * 3);
          if (tm) tm.instanceMatrix.array.set(l.mats.subarray(i * 16, i * 16 + 16), k * 16);
        }
        for (const [im, cnt] of [[nc, a], [nt, a], [fc, b], [ft, b]]) {
          if (!im) continue;
          im.count = cnt;
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
        }
      }
    },
  };
}

// ------------------------------------------------------------------ rocks
export function buildRocks(track, look, group, obstacles, quality) {
  if (!look.rocks) return;
  const rnd = mulberry32(77);
  const b = track.bounds, L = {}, o = {};
  const list = [];
  const sp = look.rocks.spacing;
  for (let z = b.minz; z < b.maxz; z += sp) for (let x = b.minx; x < b.maxx; x += sp) {
    const px = x + (rnd() - 0.5) * sp, pz = z + (rnd() - 0.5) * sp, r1 = rnd(), r2 = rnd(), r3 = rnd();
    const dist = track.df.distAt(px, pz);
    if (dist > 260) continue;
    const rocky = fbm(px / 70, pz / 70, 3, 13);
    if (r1 > look.rocks.p + Math.max(0, rocky) * 0.5) continue;
    const loc = track.locate(px, pz, L);
    let near = Infinity;
    if (loc) { near = Math.abs(loc.d) - track.w[loc.i]; if (near < 3.2) continue; }
    track.heightAt(px, pz, loc, o);
    const size = near < 8 ? 0.35 + r2 * 0.5 : 0.5 + r2 * r2 * 2.6;
    list.push({ x: px, y: o.h, z: pz, s: size, rot: r3 * 6.28, v: Math.floor(r3 * 3), near });
  }
  const mat = new THREE.MeshStandardMaterial({ map: tex('rock_face_03_c'), normalMap: tex('rock_face_03_n', { srgb: false }), roughness: 0.92, color: 0xbdb6ad });
  const geos = [rockGeometry(1), rockGeometry(2), rockGeometry(3)];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let v = 0; v < 3; v++) {
    const sub = list.filter(r => r.v === v);
    if (!sub.length) continue;
    const im = new THREE.InstancedMesh(geos[v], mat, sub.length);
    sub.forEach((r, i) => {
      q.setFromAxisAngle(up, r.rot); s.setScalar(r.s); p.set(r.x, r.y - r.s * 0.25, r.z);
      im.setMatrixAt(i, m.compose(p, q, s));
      if (r.near < 14) obstacles.push({ x: r.x, z: r.z, r: r.s * 1.0, h: r.s, kind: 'rock' });
    });
    im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere();
    group.add(im);
  }
}

// ------------------------------------------------------------------ village
function facadeTexture() {
  // one storey, 6 m wide: two shuttered windows and a door; tinted per house by vertex colour
  return canvasTexture(384, 192, (g, w, h) => {
    const px = w / 6; // pixels per metre
    g.fillStyle = '#f1ede4'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.05)';
    for (let i = 0; i < 500; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    g.fillStyle = '#c9c2b4'; g.fillRect(0, h - 0.35 * px, w, 0.35 * px); // plinth
    const win = (x) => {
      g.fillStyle = '#2a2622'; g.fillRect(x, h - 2.3 * px, 0.9 * px, 1.25 * px);
      g.fillStyle = '#5d4632'; g.fillRect(x - 0.34 * px, h - 2.3 * px, 0.32 * px, 1.25 * px); g.fillRect(x + 0.92 * px, h - 2.3 * px, 0.32 * px, 1.25 * px);
      g.fillStyle = '#d9d2c4'; g.fillRect(x - 0.08 * px, h - 1.08 * px, 1.06 * px, 0.08 * px);
    };
    win(0.8 * px); win(4.3 * px);
    g.fillStyle = '#4a3526'; g.fillRect(2.55 * px, h - 2.15 * px, 0.95 * px, 2.15 * px);
    g.fillStyle = '#3a2a1e'; g.fillRect(2.6 * px, h - 2.1 * px, 0.4 * px, 2.1 * px);
  });
}
function roofTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#9b4a2c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) {
      const l = 30 + Math.random() * 14;
      g.fillStyle = `hsl(14, 52%, ${l}%)`; g.fillRect(x * w / 6 + 1, y * h / 8 + 1, w / 6 - 2, h / 8 - 3);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x * w / 6, y * h / 8 + h / 8 - 3, w / 6, 2);
    }
  });
}

export function buildVillage(track, group, obstacles) {
  if (!track.village) return [];
  const [vA, vB] = track.village;
  const rnd = mulberry32(91);
  const wallsB = new GeoBuilder({ color: true }), roofB = new GeoBuilder({ color: true });
  const facade = facadeTexture(); facade.wrapS = THREE.RepeatWrapping;
  const wallMat = new THREE.MeshStandardMaterial({ map: facade, vertexColors: true, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTexture(), vertexColors: true, roughness: 0.8 });
  const L = {}, o = {};
  const colours = [[1, 1, 1], [1, 0.97, 0.9], [0.98, 0.9, 0.72], [0.93, 0.95, 0.97], [1, 0.93, 0.85]];
  const rects = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const side of [-1, 1]) {
    for (let s = vA + 30; s < vB - 30;) {
      const width = 7 + rnd() * 5, depth = 6 + rnd() * 3, floors = rnd() < 0.45 ? 2 : 1;
      const sm = s + width / 2;
      const i = Math.min(track.n - 1, Math.round(sm / track.ds));
      const w = track.w[i], tx = track.tx[i], tz = track.tz[i];
      const off = w + 1.2 + 0.7 + 0.4 + depth / 2 + rnd() * 1.5;
      const cx = track.px[i] - tz * side * off, cz = track.pz[i] + tx * side * off;
      const heading = Math.atan2(tx, tz);
      // reject if any corner lands near another stretch of road or on a tight inside curve
      let ok = Math.abs(track.curv[i]) < 1 / 30;
      let hmin = Infinity, hmax = -Infinity;
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
        const lx = a * width / 2, lz = c * depth / 2;
        const x = cx + tx * lx - tz * side * lz, z = cz + tz * lx + tx * side * lz;
        const loc = track.locate(x, z, L);
        if (loc && (Math.abs(track.delta(loc.s, sm)) > 25 || Math.abs(loc.d) < w + 1.8)) ok = false;
        track.heightAt(x, z, loc, o);
        hmin = Math.min(hmin, o.h); hmax = Math.max(hmax, o.h);
      }
      if (!ok || hmax - hmin > 3.5 || rnd() < 0.12) { s += 6 + rnd() * 8; continue; }
      const H = floors * 3 + 0.4, roofH = 1.4 + rnd() * 0.8;
      const { walls, roof } = houseGeometry(width, depth, H + (hmax - hmin) + 0.6, roofH);
      q.setFromAxisAngle(up, heading + Math.PI / 2);
      p.set(cx, hmin - 0.6, cz);
      m.compose(p, q, sc);
      // uv: facade is 6 m x 3 m per repeat
      const uv = walls.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 6, (uv.getY(k) - (hmax - hmin) - 0.6) / 3);
      wallsB.add(walls, m, colours[Math.floor(rnd() * colours.length)]);
      const ruv = roof.attributes.uv;
      for (let k = 0; k < ruv.count; k++) ruv.setXY(k, ruv.getX(k) / 2.2, ruv.getY(k) / 2.2);
      const rt = 0.85 + rnd() * 0.25;
      roofB.add(roof, m, [rt, rt * (0.95 + rnd() * 0.08), rt]);
      rects.push([cx - 12, cz - 12, cx + 12, cz + 12]);
      // the road-facing wall is solid for cars
      for (let u = -width / 2 + 1; u <= width / 2 - 1; u += 1.8) {
        const lz = -depth / 2 + 1.0;
        obstacles.push({ x: cx + tx * u - tz * side * lz, z: cz + tz * u + tx * side * lz, r: 1.05, h: 3, kind: 'wall' });
      }
      s += width + 1 + rnd() * (rnd() < 0.3 ? 14 : 3);
    }
  }
  for (const [b, mat] of [[wallsB, wallMat], [roofB, roofMat]]) {
    const g = b.build(); if (!g) continue;
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return rects;
}

// ------------------------------------------------------------------ poles
export function buildPoles(track, group, obstacles) {
  if (!track.poles) return;
  const rnd = mulberry32(13);
  const b = new GeoBuilder();
  const pole = new THREE.CylinderGeometry(0.1, 0.14, 8.5, 6); pole.translate(0, 4.25, 0);
  const arm = new THREE.BoxGeometry(1.4, 0.1, 0.1); arm.translate(0, 7.8, 0);
  const L = {}, o = {}, m = new THREE.Matrix4();
  let side = 1;
  for (let s = 200; s < track.length - 200; s += 48 + rnd() * 10) {
    if (valueNoise(s / 700, 1.5, 61) < 0.45) continue;
    if (rnd() < 0.02) side = -side;
    const i = Math.round(s / track.ds);
    if (Math.abs(track.curv[i]) > 1 / 60) continue;
    const d = side * (track.w[i] + 5.5);
    const x = track.px[i] - track.tz[i] * d, z = track.pz[i] + track.tx[i] * d;
    const loc = track.locate(x, z, L);
    if (!loc || Math.abs(track.delta(loc.s, s)) > 10) continue;
    track.heightAt(x, z, loc, o);
    m.makeRotationY(Math.atan2(track.tx[i], track.tz[i]) + Math.PI / 2).setPosition(x, o.h - 0.3, z);
    b.add(pole, m); b.add(arm, m);
    obstacles.push({ x, z, r: 0.16, h: 8, kind: 'pole' });
  }
  const g = b.build(); if (!g) return;
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex('pine_bark_c'), color: 0x8a7a68, roughness: 0.95 }));
  mesh.castShadow = true; mesh.matrixAutoUpdate = false;
  group.add(mesh);
}

// ------------------------------------------------------------------ people
// A handful of figure variants (clothes, skin, hair, hats, poses), each drawn as one
// instanced mesh with baked vertex colours. Seated figures fill the grandstands.
const SKIN = [0xf1c7a5, 0xe0ac86, 0xc68a62, 0x9c6644, 0x6e4630, 0xd9a07a];
const HAIR = [0x2a1d14, 0x4a3020, 0x8a6a40, 0x151210, 0xb8b0a4, 0x6b4a2e];
const TOPS = [0xb8322a, 0x2b4f8a, 0xe8e4dc, 0x2f6b45, 0xd9a520, 0x26282c, 0x6d7a86, 0xd3672a, 0x86a9c9, 0x6b3b5c, 0xc9c2b0, 0x3d5a73];
const LEGS = [0x2a3346, 0x22252a, 0x4a4a44, 0x6b5f4c, 0x334055, 0x1c1c1e];
const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

// Detail of the figure being built: 0 close up, 1 and 2 for people further and further away.
let plain = 0;

function limb(b, m, x0, y0, z0, x1, y1, z1, r0, r1, col) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz);
  const g = new THREE.CylinderGeometry(r1, r0, len, plain ? 3 : 7, 1, !!plain);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
  m.compose(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q, new THREE.Vector3(1, 1, 1));
  b.add(g, m, col);
}

function personVariant(k, seated, detail = 0) {
  plain = detail;
  const r = mulberry32(101 + k * 7919);
  const pick = a => a[Math.floor(r() * a.length)];
  const skin = lin(pick(SKIN)), hair = lin(pick(HAIR)), top = lin(pick(TOPS)), legs = lin(pick(LEGS)), shoe = lin(r() < 0.5 ? 0x1b1b1b : 0x5a4636);
  const b = new GeoBuilder({ color: true }), m = new THREE.Matrix4();
  const slim = 0.9 + r() * 0.2;
  // seated figures have their origin on the seat, feet down on the row in front
  const hip = seated ? 0.1 : 0.92, sh = hip + 0.56;
  if (plain === 2) { // far away: a block of legs, a body and a head
    m.makeTranslation(0, seated ? hip - 0.2 : hip / 2, seated ? -0.3 : 0); b.add(new THREE.BoxGeometry(0.32 * slim, seated ? 0.5 : hip, seated ? 0.4 : 0.17), m, legs);
    m.compose(new THREE.Vector3(0, hip + 0.3, 0), new THREE.Quaternion(), new THREE.Vector3(1.15, 1, 0.75)); b.add(new THREE.CylinderGeometry(0.2 * slim, 0.17 * slim, 0.64, 4, 1), m, top);
    m.makeTranslation(0, sh + 0.17, 0); b.add(new THREE.SphereGeometry(0.115, 4, 2), m, skin);
    m.makeTranslation(0, sh + 0.24, 0.015); b.add(new THREE.ConeGeometry(0.125, 0.12, 4, 1, true), m, hair);
    return b.build();
  }
  const box = (w, h, d, at, col) => { if (!plain) b.add(new THREE.BoxGeometry(w, h, d), at, col); };
  const ball = (r, w, h, ...cut) => new THREE.SphereGeometry(r, plain ? 5 : w, plain ? 3 : h, ...cut);
  // legs
  for (const sx of [-1, 1]) {
    const x = sx * 0.1 * slim;
    if (seated) { limb(b, m, x, hip, 0, x, hip, -0.42, 0.075, 0.065, legs); limb(b, m, x, hip, -0.42, x, hip - 0.5, -0.47, 0.062, 0.052, legs); m.makeTranslation(x, hip - 0.53, -0.53); box(0.1, 0.08, 0.22, m, shoe); }
    else { limb(b, m, x, hip, 0, x * 1.05, 0.08, 0.01, 0.08, 0.055, legs); m.makeTranslation(x * 1.05, 0.04, -0.05); box(0.1, 0.08, 0.24, m, shoe); }
  }
  // torso: hips to shoulders, slightly tapered and flattened front to back
  const t = new THREE.CylinderGeometry(0.2 * slim, 0.16 * slim, 0.58, plain ? 5 : 8, 1, !!plain);
  m.compose(new THREE.Vector3(0, hip + 0.29, 0), new THREE.Quaternion(), new THREE.Vector3(1, 1, 0.62)); b.add(t, m, top);
  m.compose(new THREE.Vector3(0, sh, 0), new THREE.Quaternion(), new THREE.Vector3(1, 0.45, 0.62)); b.add(ball(0.2 * slim, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), m, top);
  // arms: down, folded, or one raised holding a camera
  const pose = seated ? (r() < 0.25 ? 2 : 0) : Math.floor(r() * 3);
  for (const sx of [-1, 1]) {
    const x = sx * 0.24 * slim;
    if (pose === 1) { limb(b, m, x, sh - 0.04, 0, x * 0.9, sh - 0.3, -0.06, 0.055, 0.05, top); limb(b, m, x * 0.9, sh - 0.3, -0.06, -x * 0.3, sh - 0.26, -0.14, 0.05, 0.045, top); }
    else if (pose === 2 && sx > 0) { limb(b, m, x, sh - 0.04, 0, x * 0.9, sh + 0.12, -0.2, 0.055, 0.05, top); limb(b, m, x * 0.9, sh + 0.12, -0.2, x * 0.4, sh + 0.22, -0.3, 0.05, 0.045, skin); m.makeTranslation(x * 0.35, sh + 0.24, -0.33); box(0.08, 0.13, 0.02, m, lin(0x18191b)); }
    else if (seated) { limb(b, m, x, sh - 0.04, 0, x * 1.05, sh - 0.3, -0.08, 0.055, 0.05, top); limb(b, m, x * 1.05, sh - 0.3, -0.08, x * 0.7, hip + 0.06, -0.3, 0.05, 0.045, skin); }
    else { limb(b, m, x, sh - 0.04, 0, x * 1.12, sh - 0.32, 0.02, 0.055, 0.05, top); limb(b, m, x * 1.12, sh - 0.32, 0.02, x * 1.15, sh - 0.6, -0.02, 0.05, 0.042, skin); }
  }
  // neck, head, hair or a cap
  limb(b, m, 0, sh, 0, 0, sh + 0.1, 0, 0.05, 0.05, skin);
  const hy = sh + 0.21;
  m.compose(new THREE.Vector3(0, hy, 0), new THREE.Quaternion(), new THREE.Vector3(0.88, 1.06, 0.96)); b.add(ball(0.11, 10, 8), m, skin);
  const hat = r();
  if (hat < 0.3) {
    const capC = lin(pick(TOPS));
    m.makeTranslation(0, hy + 0.04, 0); b.add(ball(0.112, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), m, capC);
    m.makeTranslation(0, hy + 0.045, -0.12); box(0.16, 0.015, 0.1, m, capC);
  } else {
    m.compose(new THREE.Vector3(0, hy + 0.025, 0.012), new THREE.Quaternion(), new THREE.Vector3(0.92, hat > 0.8 ? 1.2 : 1, 1)); b.add(ball(0.11, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), m, hair);
  }
  return b.build();
}

let _people = null;
const VARIANTS = 10;
function personGeometries(seated, detail) {
  _people ||= {};
  return (_people[seated + ':' + detail] ||= Array.from({ length: VARIANTS }, (_, k) => personVariant(k + (seated ? 50 : 0), seated, detail)));
}

// spots: [{ x, y, z, rot, h? }]. Each figure is drawn in one of three levels of detail by its
// distance. Returns { update(cam, zoom) }.
const PEOPLE_AT = [40, 110];
export function buildCrowd(spots, group, seated = false) {
  if (!spots.length) return null;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  const by = Array.from({ length: VARIANTS }, () => []);
  spots.forEach((t, i) => by[(i * 7 + Math.floor(Math.abs(t.x) * 13) + Math.floor(Math.abs(t.z) * 3)) % VARIANTS].push(t));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const sets = by.map((list, k) => {
    if (!list.length) return null;
    const mats = new Float32Array(list.length * 16);
    list.forEach((t, i) => {
      const h = t.h || 1;
      q.setFromAxisAngle(up, t.rot + Math.PI); s.set(h, h, h); p.set(t.x, t.y, t.z);
      m.compose(p, q, s).toArray(mats, i * 16);
    });
    const levels = [0, 1, 2].map(d => {
      const im = new THREE.InstancedMesh(personGeometries(seated, d)[k], mat, list.length);
      im.count = 0; im.frustumCulled = false;
      im.castShadow = !seated && d < 2; im.receiveShadow = d < 2;
      group.add(im);
      return im;
    });
    return { mats, n: list.length, levels };
  }).filter(Boolean);
  let lx = Infinity, lz = Infinity, lk = 1;
  return {
    update(cam, zoom = 1) {
      if (Math.hypot(cam.x - lx, cam.z - lz) < 6 && Math.abs(zoom - lk) < 0.1 * lk) return;
      lx = cam.x; lz = cam.z; lk = zoom;
      const a2 = (PEOPLE_AT[0] / zoom) ** 2, b2 = (PEOPLE_AT[1] / zoom) ** 2;
      for (const { mats, n, levels } of sets) {
        const c = [0, 0, 0];
        for (let i = 0; i < n; i++) {
          const o = i * 16, dx = mats[o + 12] - cam.x, dz = mats[o + 14] - cam.z, d2 = dx * dx + dz * dz, l = d2 < a2 ? 0 : d2 < b2 ? 1 : 2;
          const to = levels[l].instanceMatrix.array, at = c[l]++ * 16;
          for (let k = 0; k < 16; k++) to[at + k] = mats[o + k];
        }
        levels.forEach((im, l) => { im.count = c[l]; im.instanceMatrix.needsUpdate = true; });
      }
    },
  };
}

// rally spectators: groups on the inside of hairpins and slow corners, well back from the road
export function rallySpectators(track, obstacles) {
  const rnd = mulberry32(29);
  const spots = [];
  const L = {}, o = {};
  let last = -1e9;
  for (let i = 30; i < track.n - 30; i++) {
    const k = track.curv[i];
    if (Math.abs(k) < 1 / 32 || Math.abs(k) < Math.abs(track.curv[i - 1]) || Math.abs(k) < Math.abs(track.curv[i + 1])) continue;
    if (i * track.ds - last < 380) continue;
    last = i * track.ds;
    const side = Math.sign(k); // inside of the corner
    const n = 14 + Math.floor(rnd() * 24);
    for (let j = 0; j < n; j++) {
      const ii = Math.min(track.n - 1, Math.max(0, i + Math.round((rnd() - 0.3) * 40)));
      const d = side * (track.w[ii] + 7 + rnd() * 7);
      const x = track.px[ii] - track.tz[ii] * d, z = track.pz[ii] + track.tx[ii] * d;
      const loc = track.locate(x, z, L);
      if (loc && (Math.abs(loc.d) < track.w[loc.i] + 5.5 || Math.abs(track.delta(loc.s, ii * track.ds)) > 30)) continue;
      track.heightAt(x, z, loc, o);
      // face the road
      const rot = Math.atan2(track.px[ii] - x, track.pz[ii] - z) + (rnd() - 0.5) * 0.8;
      spots.push({ x, y: o.h, z, rot, h: 0.9 + rnd() * 0.18 });
    }
  }
  return spots;
}

export const _test = { makeSpecies };
