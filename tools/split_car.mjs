// Turns a processed car into the two files the game loads:
//   <id>.glb        body (what can be seen from outside), a light cabin, and a far version
//   <id>.cabin.glb  the full cabin and steering wheel, only loaded for the car you drive
// Every triangle is ray-tested to see if it shows from outside, only through glass, only from
// below, or never. What never shows is dropped.
// node tools/split_car.mjs <raw dir> <car> ...
import fs from 'fs';
import * as THREE from 'three';
import { Occluder } from './occluder.mjs';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, meshopt, weld, quantize, cloneDocument, unpartition } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import { io, partsOf, findWheel } from './find-wheel.mjs';
import { PAINT } from '../src/data/paint.js';

await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const outIo = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const CARS = new URL('../assets/cars/', import.meta.url).pathname;

// driver's eye for cars whose steering wheel is part of a larger mesh: [x, y, z] in the game frame
const EYES = { express_van: [-0.5, 1.52, -0.72], m3_e46: [-0.37, 1.13, 0.22], ranger_dakar: [-0.38, 1.6, -0.1] };
// open cars whose small windscreen is left out of the far version rather than drawn solid
const OPEN = new Set(['cobra427']);
const eyeFrom = s => [s.c[0], s.c[1] + 0.33, s.c[2] + 0.5];

const isGlass = m => m && (m.getAlphaMode() === 'BLEND' || !!m.getExtension('KHR_materials_transmission'));
// clear panes with no tint at all
const isClear = m => m && m.getAlphaMode() === 'MASK' && m.getBaseColorFactor()[3] < m.getAlphaCutoff();
const isLight = m => /^L_(HEAD|TAIL|IND)_/.test(m?.getName() || '');

const [raw, ...ids] = process.argv.slice(2);
for (const id of ids) {
  const t0 = Date.now(), doc = await io.read(`${raw}/${id}.raw.glb`), root = doc.getRoot(), isPaint = m => PAINT[id].test(m?.getName() || '');
  const meta = JSON.parse(fs.readFileSync(`${CARS}${id}.json`));
  const node = n => root.listNodes().find(x => x.getName() === n && x.getMesh());

  // ---- many opaque parts are marked see-through because one corner of their texture is;
  // look at the alpha each material's triangles really use
  const solidified = [];
  {
    const alpha = new Map(), use = new Map(), e = [];
    for (const x of root.listTextures()) { try { alpha.set(x, await sharp(x.getImage()).ensureAlpha().extractChannel(3).resize(256, 256, { fit: 'fill' }).raw().toBuffer()); } catch (err) { /* unreadable */ } }
    for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
      const m = p.getMaterial(); if (!m || m.getAlphaMode() === 'OPAQUE') continue;
      const A = alpha.get(m.getBaseColorTexture()), T = p.getAttribute(`TEXCOORD_${m.getBaseColorTextureInfo()?.getTexCoord() || 0}`), P = p.getAttribute('POSITION'), I = p.getIndices(), f = m.getBaseColorFactor()[3];
      const u = use.get(m) || { all: 0, clear: 0, half: 0 }; use.set(m, u);
      for (let i = 0; i < I.getCount(); i += 3) {
        const q = [], t = []; for (let k = 0; k < 3; k++) { P.getElement(I.getScalar(i + k), e); q.push(e.slice()); if (T) { T.getElement(I.getScalar(i + k), e); t.push(e.slice(0, 2)); } }
        const a = q[1].map((v, k) => v - q[0][k]), b = q[2].map((v, k) => v - q[0][k]), area = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
        for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) {
          let v = f; if (A && T) { const g = k => { const z = t[0][k] * w[0] + t[1][k] * w[1] + t[2][k] * w[2]; return Math.min(255, Math.floor((((z % 1) + 1) % 1) * 256)); }; v *= A[g(1) * 256 + g(0)] / 255; }
          u.all += area; if (v < 0.95) u.clear += area; if (v > 0.08 && v < 0.9) u.half += area;
        }
      }
    }
    for (const [m, u] of use) {
      const c = u.clear / u.all, h = u.half / u.all, was = m.getAlphaMode();
      if (m.getExtension('KHR_materials_transmission')) continue;
      if (c < 0.04) m.setAlphaMode('OPAQUE'); else if (h < 0.12 && h < c * 0.6) m.setAlphaMode('MASK').setAlphaCutoff(0.5); else m.setAlphaMode('BLEND');
      if (m.getAlphaMode() !== was) solidified.push(m.getName().slice(-22) + '>' + m.getAlphaMode()[0]);
    }
  }

  // ---- steering wheel
  const parts = partsOf(doc);
  let sw = null, facts0 = 0;
  const inSteer = new Set(); // "primitive index : triangle" that turn with the wheel
  const pid = new Map(); root.listMeshes().forEach(m => m.listPrimitives().forEach(p => pid.set(p, pid.size)));
  const steerNode = node('steer');
  if (steerNode && meta.steer) {
    sw = { c: [meta.steer.x, meta.steer.z, -meta.steer.y], n: [meta.steer.axis[0], meta.steer.axis[2], -meta.steer.axis[1]] };
  } else {
    const h = findWheel(parts)[0];
    if (h) {
      sw = { c: h.c, n: h.n };
      for (const q of parts.parts) {
        let ok = true;
        for (const i of q.verts) {
          const e = [0, 1, 2].map(k => parts.pos[i * 3 + k] - h.c[k]), a = e[0] * h.n[0] + e[1] * h.n[1] + e[2] * h.n[2];
          if (a < -0.11 || a > 0.1 || Math.hypot(...e) ** 2 - a * a > (h.R * 1.06) ** 2) { ok = false; break; }
        }
        if (ok) for (const t of q.tris) inSteer.add(pid.get(t.p) + ':' + t.i);
      }
      meta.steer = { x: h.c[0], y: -h.c[2], z: h.c[1], axis: [h.n[0], -h.n[2], h.n[1]] };
    }
  }
  let eye = EYES[id] || eyeFrom(sw);

  // ---- ray tests
  const opaque = [], glass = [], v = [];
  const tris = []; // { p, i, m, c: centre, s: [sample points] }
  for (const n of root.listNodes()) {
    if (!n.getMesh()) continue;
    const t = n.getWorldTranslation(), body = n.getName() === 'body' || n.getName() === 'steer';
    for (const p of n.getMesh().listPrimitives()) {
      const P = p.getAttribute('POSITION'), I = p.getIndices(), m = p.getMaterial(), to = isGlass(m) ? glass : opaque;
      for (let i = 0; i < I.getCount(); i += 3) {
        const q = [];
        for (let k = 0; k < 3; k++) { P.getElement(I.getScalar(i + k), v); q.push(v[0] + t[0], v[1] + t[1], v[2] + t[2]); }
        to.push(...q);
        if (!body) continue;
        const c = [0, 1, 2].map(k => (q[k] + q[k + 3] + q[k + 6]) / 3), s = [c];
        const ab = [q[3] - q[0], q[4] - q[1], q[5] - q[2]], ac = [q[6] - q[0], q[7] - q[1], q[8] - q[2]];
        const area = Math.hypot(ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]) / 2;
        if (area > 3e-4) for (let j = 0; j < 3; j++) s.push([0, 1, 2].map(k => c[k] * 0.25 + q[j * 3 + k] * 0.75));
        tris.push({ p, i, m, s, steer: n === steerNode || inSteer.has(pid.get(p) + ':' + i) });
      }
    }
  }
  const bo = new Occluder(opaque), bg = new Occluder(glass);
  const above = [], below = [];
  for (let k = 0, N = 34; k < N; k++) { const y = 1 - 2 * (k + 0.5) / N, r = Math.sqrt(1 - y * y), a = k * 2.39996; (y > -0.22 ? above : below).push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
  above.sort((a, b) => (Math.sin(a.x * 91) - Math.sin(b.x * 91))); // a fixed, well mixed order
  const free = (b, s, d, far) => !b.hit(s[0] + d.x * 0.003, s[1] + d.y * 0.003, s[2] + d.z * 0.003, d.x, d.y, d.z, far);
  // seat height: below the roof, and where the most road can be seen past the pillars and dash
  {
    const roof = bo.hit(...eye, 0, 1, 0, 0.6, true), top = roof ? eye[1] + roof - 0.1 : 9;
    const view = [];
    for (let a = -24; a <= 24; a += 4) for (let b = -7; b <= 8; b += 2.5) view.push(new THREE.Vector3(Math.sin(a * Math.PI / 180), Math.tan(b * Math.PI / 180), -Math.cos(a * Math.PI / 180)).normalize());
    let best = -1, at = eye;
    for (let dy = -0.1; dy <= 0.121; dy += 0.02) for (const dz of [0, -0.06, -0.12]) {
      const e = [eye[0], Math.min(top, eye[1] + dy), eye[2] + dz];
      const open = view.filter(d => free(bo, e, d, 6)).length / view.length, score = open - Math.abs(dy) * 1.2 + dz * 0.8;
      if (score > best) { best = score; at = e; facts0 = open; }
    }
    eye = at;
  }
  const toEye = new THREE.Vector3(), spots = [[0, 0, 0], [0.09, 0, 0], [-0.09, 0, 0], [0, 0.05, -0.1]];
  const FAST = 9; // rays for the corners of a triangle; its centre gets the full set
  const count = { ext: 0, int: 0, under: 0, eye: 0, none: 0 };
  let hint = 0;
  const shuffled = tris.slice(); { let r = 7; for (let i = shuffled.length - 1; i > 0; i--) { r = (r * 1103515245 + 12345) & 0x7fffffff; const j = r % (i + 1); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; } }
  const partOf = new Map(), hist = new Map();
  parts.parts.forEach((q, k) => { for (const t of q.tris) partOf.set(pid.get(t.p) + ':' + t.i, k); });
  // the tests take most of the time, so their result is kept beside the raw model (delete it to test again)
  const LET = { ext: 'x', int: 'i', under: 'u', eye: 'e', none: '-', steer: 's' }, kept = `${raw}/${id}.kinds.txt`;
  const old = fs.existsSync(kept) ? fs.readFileSync(kept, 'utf8') : '', reuse = old.length === tris.length;
  if (reuse) tris.forEach((t, k) => { t.kind = Object.keys(LET).find(n => LET[n] === old[k]); count[t.kind] = (count[t.kind] || 0) + 1; });
  for (const t of reuse ? [] : shuffled) {
    let kind = 'none';
    // a part that has not shown once in its first 60 triangles gets a quicker look
    const g = partOf.get(pid.get(t.p) + ':' + t.i), seen = t.seen = hist.get(g) || { n: 0, hit: 0 }, quick = seen.n > 60 && !seen.hit; hist.set(g, seen);
    if (!t.steer) out: for (const s of t.s) for (let k = 0; k < (s === t.s[0] && !quick ? above.length : FAST); k++) {
      const d = above[(k + hint) % above.length];
      if (!free(bo, s, d)) continue;
      if (free(bg, s, d) || isGlass(t.m)) { kind = 'ext'; hint = (k + hint) % above.length; break out; }
      kind = 'int';
    }
    if (kind === 'none') for (const s of t.s) { if (kind !== 'none') break; for (const o of spots) { toEye.set(eye[0] + o[0] - s[0], eye[1] + o[1] - s[1], eye[2] + o[2] - s[2]); const L = toEye.length(); toEye.divideScalar(L); if (free(bo, s, toEye, L - 0.01)) { kind = 'eye'; break; } } }
    if (kind === 'none' && !t.steer) for (const d of below) if (free(bo, t.s[0], d)) { kind = 'under'; break; }
    if (t.steer) kind = 'steer';
    seen.n++; if (kind !== 'none') seen.hit++;
    t.kind = kind; count[kind] = (count[kind] || 0) + 1;
  }
  if (!reuse) fs.writeFileSync(kept, tris.map(t => LET[t.kind]).join(''));

  // ---- mesh helpers
  const D = outIo && doc, buf = root.listBuffers()[0];
  const thumbs = new Map();
  for (const x of root.listTextures()) { try { thumbs.set(x, await sharp(x.getImage()).resize(96, 96, { fit: 'fill' }).removeAlpha().raw().toBuffer()); } catch (e) { /* unreadable texture: use the plain colour */ } }
  const lin = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  // picks triangles out of a primitive and simplifies them; returns { idx, P, N, prim }
  const pick = (p, list, target, err, wN = 0.6) => {
    const I = p.getIndices(), src = new Uint32Array(list.length * 3);
    list.forEach((i, k) => { for (let j = 0; j < 3; j++) src[k * 3 + j] = I.getScalar(i + j); });
    if (target >= list.length) return src;
    const P = new Float32Array(p.getAttribute('POSITION').getArray()), N = new Float32Array(p.getAttribute('NORMAL').getArray());
    const goal = Math.max(1, Math.floor(target)) * 3;
    let [o] = MeshoptSimplifier.simplifyWithAttributes(src, P, 3, N, 3, [wN, wN, wN], null, goal, err, err > 0.03 ? ['Prune'] : []);
    if (err > 0.03 && o.length > goal * 1.8) { try { [o] = MeshoptSimplifier.simplifySloppy(src, P, 3, null, goal, 1); } catch (e) { [o] = MeshoptSimplifier.simplifySloppy(src, P, 3, goal, 1); } }
    return o;
  };
  const areaOf = (P, ix) => { let a = 0; for (let k = 0; k < ix.length; k += 3) { const [x, y, z] = [ix[k] * 3, ix[k + 1] * 3, ix[k + 2] * 3], u = [0, 1, 2].map(j => P[y + j] - P[x + j]), v = [0, 1, 2].map(j => P[z + j] - P[x + j]); a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]); } return a; };
  // for the far version: the cheapest of several ways to simplify that still keeps the part's surface
  const coarse = (p, list, target) => {
    const I = p.getIndices(), src = new Uint32Array(list.length * 3);
    list.forEach((i, k) => { for (let j = 0; j < 3; j++) src[k * 3 + j] = I.getScalar(i + j); });
    const goal = Math.max(2, Math.floor(target)) * 3;
    if (src.length <= goal) return src;
    const P = new Float32Array(p.getAttribute('POSITION').getArray()), N = new Float32Array(p.getAttribute('NORMAL').getArray()), all = areaOf(P, src), T = [];
    for (const flags of [[], ['Prune']]) for (const w of [0.2, 0.02]) T.push(MeshoptSimplifier.simplifyWithAttributes(src, P, 3, N, 3, [w, w, w], null, goal, 1, flags)[0]);
    for (const k of [1, 2]) T.push(MeshoptSimplifier.simplifySloppy(src, P, 3, null, Math.min(src.length, goal * k), 1)[0]);
    const L = T.filter(o => o.length).map(o => ({ o, n: o.length / goal, a: Math.min(1, areaOf(P, o) / all) }));
    if (!L.length) return src;
    return L.sort((a, b) => (a.n * 0.12 - a.a) - (b.n * 0.12 - b.a))[0].o;
  };
  const by = (list, f = t => t.p) => { const m = new Map(); for (const t of list) { const k = f(t); if (!m.has(k)) m.set(k, []); m.get(k).push(t.i); } return m; };
  // a new primitive holding only the vertices it uses
  const make = (p, idx) => {
    const map = new Map(), out = new Uint32Array(idx.length), used = [];
    idx.forEach((i, k) => { let j = map.get(i); if (j === undefined) { j = used.length; map.set(i, j); used.push(i); } out[k] = j; });
    const q = D.createPrimitive().setMaterial(p.getMaterial()).setIndices(D.createAccessor().setType('SCALAR').setArray(used.length > 65535 ? out : new Uint16Array(out)).setBuffer(buf));
    for (const sem of p.listSemantics()) {
      if (!/^(POSITION|NORMAL|TEXCOORD_[012]|COLOR_0)$/.test(sem)) continue;
      const A = p.getAttribute(sem), n = A.getElementSize(), a = new Float32Array(used.length * n), e = [];
      used.forEach((i, k) => { A.getElement(i, e); for (let j = 0; j < n; j++) a[k * n + j] = e[j]; });
      q.setAttribute(sem, D.createAccessor().setType(A.getType()).setArray(a).setBuffer(buf));
    }
    return q;
  };
  // several pieces as one vertex-coloured primitive
  const merge = (pieces, mat, off) => {
    const pos = [], nor = [], col = [], idx = [], e = [];
    for (const [p, ix] of pieces) {
      const m = p.getMaterial(), f = m ? m.getBaseColorFactor() : [0.5, 0.5, 0.5, 1], x = m && thumbs.get(m.getBaseColorTexture()), g = isGlass(m) || (isClear(m) && mat.getName() === 'FAR_body'), map = new Map();
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute(`TEXCOORD_${m?.getBaseColorTextureInfo()?.getTexCoord() || 0}`);
      const metal = m && !m.getMetallicRoughnessTexture() ? m.getMetallicFactor() : 0;
      // window panes are often two layers back to back: turn both outwards so they cannot flicker
      const turn = new Set();
      if (g && mat.getName() === 'FAR_body') for (let k = 0; k < ix.length; k += 3) {
        const q = [0, 1, 2].map(n => { P.getElement(ix[k + n], e); return e.slice(0, 3); }), a = q[1].map((v, n) => v - q[0][n]), b = q[2].map((v, n) => v - q[0][n]);
        const out = [q[0][0], q[0][1] - 0.6, q[0][2] * 0.6]; // away from the middle of the cabin
        if ((a[1] * b[2] - a[2] * b[1]) * out[0] + (a[2] * b[0] - a[0] * b[2]) * out[1] + (a[0] * b[1] - a[1] * b[0]) * out[2] < 0) turn.add(k);
      }
      for (let at = 0; at < ix.length; at++) {
        const k = at - at % 3, flip = turn.has(k), i = flip ? ix[k + 2 - at % 3] : ix[at], key = flip ? -i - 1 : i;
        let j = map.get(key);
        if (j === undefined) {
          j = pos.length / 3; map.set(key, j);
          P.getElement(i, e); pos.push(e[0] + (off?.[0] || 0), e[1] + (off?.[1] || 0), e[2] + (off?.[2] || 0));
          N.getElement(i, e); { const out = turn.size || flip ? (e[0] * pos[pos.length - 3] + e[1] * (pos[pos.length - 2] - 0.6) + e[2] * pos[pos.length - 1] * 0.6 < 0 ? -1 : 1) : 1; nor.push(e[0] * out, e[1] * out, e[2] * out); }
          let c = f.slice(0, 3);
          if (x && T) { T.getElement(i, e); const w = z => ((z % 1) + 1) % 1, k = (Math.min(95, Math.floor(w(e[1]) * 96)) * 96 + Math.min(95, Math.floor(w(e[0]) * 96))) * 3; c = c.map((a, q) => a * lin(x[k + q] / 255)); }
          if (g) c = [0.012, 0.014, 0.016];
          col.push(...c.map(a => Math.min(1, a * (1 - 0.25 * metal))), 1);
        }
        idx.push(j);
      }
    }
    if (!idx.length) return null;
    const A = (t, a) => D.createAccessor().setType(t).setArray(a).setBuffer(buf);
    return D.createPrimitive().setMaterial(mat).setIndices(A('SCALAR', pos.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)))
      .setAttribute('POSITION', A('VEC3', new Float32Array(pos))).setAttribute('NORMAL', A('VEC3', new Float32Array(nor))).setAttribute('COLOR_0', A('VEC4', new Float32Array(col)));
  };
  const flat = (n, r) => D.createMaterial(n).setRoughnessFactor(r).setMetallicFactor(0).setDoubleSided(true);
  const add = (name, prims, at = [0, 0, 0], parent = null) => {
    prims = prims.filter(Boolean); if (!prims.length) return null;
    const m = D.createMesh(name); prims.forEach(p => m.addPrimitive(p));
    const n = D.createNode(name).setMesh(m).setTranslation(at);
    if (parent) parent.addChild(n); else root.listScenes()[0].addChild(n);
    return n;
  };
  const share = (map, total) => { let n = 0; for (const l of map.values()) n += l.length; return Math.min(1, total / n); };
  const trisOf = n => n ? n.getMesh().listPrimitives().reduce((a, p) => a + p.getIndices().getCount() / 3, 0) : 0;

  // ---- body: what shows from outside
  const ext = by(tris.filter(t => t.kind === 'ext')), under = by(tris.filter(t => t.kind === 'under')), inside = by(tris.filter(t => t.kind === 'int' || t.kind === 'steer'));
  const plain = new Map([...ext].filter(([p]) => !isPaint(p.getMaterial())));
  const kp = share(plain, 62000), ku = share(under, 1500), ki = share(inside, 3600), kf = share(plain, 1500), kpf = share(new Map([...ext].filter(([p]) => isPaint(p.getMaterial()))), 1900);
  const steerAt = steerNode ? steerNode.getWorldTranslation() : [0, 0, 0];
  const bodyPrims = [], lo = [];
  for (const [p, l] of ext) bodyPrims.push(make(p, isPaint(p.getMaterial()) ? pick(p, l, l.length, 0) : pick(p, l, l.length * kp, 0.02)));
  // far version: more triangles until rays from all round meet the same surface as on the car itself
  let farParts, cover = 0, farK = 0;
  {
    const soup = list => { const a = [], e = []; for (const [p, ix] of list) { const P = p.getAttribute('POSITION'); for (const i of ix) { P.getElement(i, e); a.push(e[0], e[1], e[2]); } } return a; };
    const whole = [...ext].map(([p, l]) => { const I = p.getIndices(), o = []; for (const i of l) for (let j = 0; j < 3; j++) o.push(I.getScalar(i + j)); return [p, o]; });
    const near = new Occluder(soup(whole)), rays = [], up = new THREE.Vector3(0, 1, 0);
    for (const d of above.filter(d => d.y < 0.75).slice(0, 14)) {
      const u = new THREE.Vector3().crossVectors(up, d).normalize(), w = new THREE.Vector3().crossVectors(d, u);
      for (let k = 0; k < 900; k++) {
        const r = 2.9 * Math.sqrt((k + 0.5) / 900), a = k * 2.39996, o = [0, 1, 2].map(q => (q === 1 ? 0.6 : 0) + d.getComponent(q) * 6 + u.getComponent(q) * r * Math.cos(a) + w.getComponent(q) * r * Math.sin(a));
        const t = near.hit(...o, -d.x, -d.y, -d.z, 12, true); if (t) rays.push([o, d, t]);
      }
    }
    for (farK of [1, 1.6, 2.4, 3.4]) {
      const F = [];
      for (const [p, l] of ext) { const m = p.getMaterial(); F.push([p, coarse(p, l, isPaint(m) ? l.length * Math.min(1, kpf * farK) : isLight(m) ? Math.min(120, Math.max(8, l.length * 0.1)) : l.length * Math.min(1, kf * farK))]); }
      const b = new Occluder(soup(F)), ok = rays.filter(([o, d, t]) => { const h = b.hit(...o, -d.x, -d.y, -d.z, 12, true); return h && h < t + 0.12; }).length / rays.length;
      if (ok > cover + 0.002) { cover = ok; farParts = F; }
      if (ok > 0.975) break;
    }
  }
  const isOwn = p => isPaint(p.getMaterial()) || isLight(p.getMaterial());
  const farPrims = farParts.filter(([p, ix]) => isOwn(p) && ix.length).map(([p, ix]) => make(p, ix)), far = farParts.filter(([p, ix]) => !isOwn(p) && ix.length && !(OPEN.has(id) && (isGlass(p.getMaterial()) || isClear(p.getMaterial()))));
  { // trim that lies right on a window (tints, printed borders) would flicker against it from far away
    const panes = []; const e = [], at = (P, i) => { P.getElement(i, e); return e.slice(0, 3); };
    for (const [p, ix] of far) if (isGlass(p.getMaterial())) { const P = p.getAttribute('POSITION'); for (const i of ix) panes.push(...at(P, i)); }
    const G = new Occluder(panes);
    if (panes.length) for (const f of far) {
      if (isGlass(f[0].getMaterial())) continue;
      const P = f[0].getAttribute('POSITION'), ix = f[1], keep = [];
      for (let i = 0; i < ix.length; i += 3) {
        const q = [0, 1, 2].map(k => at(P, ix[i + k])), a = q[1].map((v, k) => v - q[0][k]), b = q[2].map((v, k) => v - q[0][k]), n = new THREE.Vector3(...a).cross(new THREE.Vector3(...b)).normalize();
        let on = 0; for (const w of [[0.34, 0.33, 0.33], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]]) { const c = [0, 1, 2].map(k => q[0][k] * w[0] + q[1][k] * w[1] + q[2][k] * w[2]); if (G.hit(c[0] - n.x * 0.012, c[1] - n.y * 0.012, c[2] - n.z * 0.012, n.x, n.y, n.z, 0.024)) on++; }
        if (on < 3) keep.push(ix[i], ix[i + 1], ix[i + 2]);
      }
      f[1] = keep;
    }
  }
  const uP = []; for (const [p, l] of under) uP.push([p, pick(p, l, Math.max(4, l.length * ku), 0.2, 0.1)]);
  for (const [p, l] of inside) if (l.length > 3) lo.push([p, pick(p, l, Math.max(4, l.length * ki), 0.3, 0.2), steerNode?.getMesh().listPrimitives().includes(p) ? steerAt : null]);
  const loMat = flat('LO_cabin', 0.85), farMat = flat('FAR_body', 0.5).setMetallicFactor(0.6), farWheel = flat('FAR_wheel', 0.7).setMetallicFactor(0.3), underMat = flat('UNDER', 0.9);
  const merged = (list, mat) => { // pieces with their own offsets
    const a = merge(list.filter(x => !x[2]), mat), b = list.some(x => x[2]) ? merge(list.filter(x => x[2]), mat, steerAt) : null; return [a, b];
  };
  const nBody = add('body_out', [...bodyPrims, merge(uP, underMat)]), nLo = add('body_lo', merged(lo, loMat)), nFar = add('body_far', [...farPrims, merge(far, farMat)]);

  // a wheel seen from far away: tyre and rim as plain rings, coloured from a small picture of the real one
  const farWheelOf = (prims, side, mat) => {
    let R = 0, x0 = 9, x1 = -9; const e = [], G = 96, zb = new Float32Array(G * G).fill(-9), px = new Float32Array(G * G * 3);
    for (const p of prims) { const P = p.getAttribute('POSITION'); for (let i = 0; i < P.getCount(); i++) { P.getElement(i, e); const r = Math.hypot(e[1], e[2]); R = Math.max(R, r); x0 = Math.min(x0, e[0]); x1 = Math.max(x1, e[0]); } }
    for (const p of prims) {
      const m = p.getMaterial(), f = m ? m.getBaseColorFactor() : [0.5, 0.5, 0.5], x = m && thumbs.get(m.getBaseColorTexture()), P = p.getAttribute('POSITION'), T = p.getAttribute(`TEXCOORD_${m?.getBaseColorTextureInfo()?.getTexCoord() || 0}`), I = p.getIndices();
      for (let i = 0; i < I.getCount(); i += 3) {
        const q = [], t = []; for (let k = 0; k < 3; k++) { P.getElement(I.getScalar(i + k), e); q.push([(e[2] / R * 0.5 + 0.5) * G, (e[1] / R * 0.5 + 0.5) * G, e[0] * side]); if (T) { T.getElement(I.getScalar(i + k), e); t.push([e[0], e[1]]); } }
        const D2 = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]); if (Math.abs(D2) < 1e-9) continue;
        const lo2 = k => Math.max(0, Math.floor(Math.min(q[0][k], q[1][k], q[2][k]))), hi = k => Math.min(G - 1, Math.ceil(Math.max(q[0][k], q[1][k], q[2][k])));
        for (let v = lo2(1); v <= hi(1); v++) for (let u = lo2(0); u <= hi(0); u++) {
          const X = u + 0.5 - q[0][0], Y = v + 0.5 - q[0][1], b = (X * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * Y) / D2, c = ((q[1][0] - q[0][0]) * Y - X * (q[1][1] - q[0][1])) / D2;
          if (b < 0 || c < 0 || b + c > 1) continue;
          const z = q[0][2] + b * (q[1][2] - q[0][2]) + c * (q[2][2] - q[0][2]), o = v * G + u; if (z <= zb[o]) continue;
          zb[o] = z; let col = f.slice(0, 3);
          if (x && T) { const w = k => { const a = t[0][k] + b * (t[1][k] - t[0][k]) + c * (t[2][k] - t[0][k]); return Math.min(95, Math.floor((((a % 1) + 1) % 1) * 96)); }, at = (w(1) * 96 + w(0)) * 3; col = col.map((a, k) => a * lin(x[at + k] / 255)); }
          px.set(col, o * 3);
        }
      }
    }
    // mean colour of a piece of the picture; deep places count as dark
    const face = Math.max(...zb), w = x1 - x0, mean = (r0, r1, a0, a1) => {
      const c = [0, 0, 0]; let n = 0;
      for (let v = 0; v < G; v++) for (let u = 0; u < G; u++) {
        const X = (u + 0.5) / G * 2 - 1, Y = (v + 0.5) / G * 2 - 1, r = Math.hypot(X, Y); if (r < r0 || r > r1) continue;
        if (a1 - a0 < 6.28) { const a = (Math.atan2(Y, X) + 6.28318) % 6.28318; if (a < a0 || a > a1) continue; }
        const o = v * G + u, k = zb[o] < -8 ? 0 : Math.max(0.15, 1 - Math.max(0, face - zb[o] - w * 0.3) / (w * 0.5)); n++; for (let j = 0; j < 3; j++) c[j] += px[o * 3 + j] * k;
      }
      return c.map(z => z / (n || 1) * (r1 < 0.9 ? 0.6 : 1)); // rims are mostly bright metal, which reflects a darker world
    };
    const lum = c => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1, tyre = mean(0.9, 0.97, 0, 7).map(z => Math.min(0.06, Math.max(0.006, z)));
    let rim = 0.7; for (let r = 0.86; r > 0.5; r -= 0.02) if (lum(mean(r - 0.03, r, 0, 7)) > lum(tyre) * 2 + 0.012) { rim = r; break; }
    const SEG = 20, pos = [], nor = [], col = [], at = (r, a, x) => [x, Math.sin(a) * r * R, Math.cos(a) * r * R];
    const quad = (A, B, C, E, n0, n1, c) => {
      const u = B.map((v, k) => v - A[k]), v2 = C.map((v, k) => v - A[k]), g = [u[1] * v2[2] - u[2] * v2[1], u[2] * v2[0] - u[0] * v2[2], u[0] * v2[1] - u[1] * v2[0]];
      const L = E ? [[A, n0], [B, n1], [C, n1], [A, n0], [C, n1], [E, n0]] : [[A, n0], [B, n1], [C, n1]];
      if (g[0] * n0[0] + g[1] * n0[1] + g[2] * n0[2] < 0) L.reverse(); // front sides face outwards
      for (const [v, n] of L) { pos.push(...v); nor.push(...n); col.push(...c.map(z => Math.min(1, z)), 1); }
    };
    const xo = side > 0 ? x1 : x0, xi = side > 0 ? x0 : x1, S1 = [side, 0, 0], S0 = [-side, 0, 0], hub = xo - side * w * 0.12, edge = xo - side * w * 0.1;
    for (let k = 0; k < SEG; k++) {
      const a = k / SEG * 2 * Math.PI, b = (k + 1) / SEG * 2 * Math.PI, na = at(1 / R, a, 0), nb = at(1 / R, b, 0), dark = tyre.map(z => z * 0.7);
      quad(at(1, a, edge), at(1, b, edge), at(1, b, xi), at(1, a, xi), na, nb, tyre);
      quad(at(rim, a, xo), at(rim, b, xo), at(1, b, edge), at(1, a, edge), S1, S1, tyre);
      quad(at(0.4 * rim, a, hub), at(0.4 * rim, b, hub), at(rim, b, xo), at(rim, a, xo), S1, S1, mean(0.4 * rim, rim * 0.97, a, b));
      quad([hub, 0, 0], at(0.4 * rim, a, hub), at(0.4 * rim, b, hub), null, S1, S1, mean(0, 0.4 * rim, 0, 7));
      quad([xi, 0, 0], at(1, a, xi), at(1, b, xi), null, S0, S0, dark);
    }
    const A = (t, a) => D.createAccessor().setType(t).setArray(a).setBuffer(buf);
    return D.createPrimitive().setMaterial(mat).setIndices(A('SCALAR', Uint16Array.from({ length: pos.length / 3 }, (_, i) => i))).setAttribute('POSITION', A('VEC3', new Float32Array(pos))).setAttribute('NORMAL', A('VEC3', new Float32Array(nor))).setAttribute('COLOR_0', A('VEC4', new Float32Array(col)));
  };

  // ---- wheels and hubs
  let wt = 0, wf = 0;
  for (const k of ['FL', 'FR', 'RL', 'RR']) for (const kind of ['wheel', 'hub']) {
    const n = node(`${kind}_${k}`); if (!n) continue;
    const prims = n.getMesh().listPrimitives(), all = p => Array.from({ length: p.getIndices().getCount() / 3 }, (_, i) => i * 3), total = trisOf(n);
    const r = Math.min(1, (kind === 'wheel' ? 5200 : 1200) / total);
    const near = prims.map(p => make(p, pick(p, all(p), all(p).length * r, 0.03, 0.4)));
    if (kind === 'wheel') wf += trisOf(add(`far_${k}`, [farWheelOf(prims, Math.sign(n.getWorldTranslation()[0]) || 1, farWheel)], [0, 0, 0], n));
    const m = D.createMesh(`${kind}_${k}`); near.forEach(p => m.addPrimitive(p)); n.setMesh(m); wt += trisOf(n);
  }

  // ---- the full cabin, as its own file
  const cab = by(tris.filter(t => t.kind === 'int' || t.kind === 'eye')), st = by(tris.filter(t => t.kind === 'steer'));
  const kc = share(cab, 70000);
  const nCab = add('cabin', [...cab].map(([p, l]) => make(p, pick(p, l, l.length * kc, 0.015))));
  let nSt = null;
  if (st.size && sw) {
    const c = sw.c;
    const prims = [...st].map(([p, l]) => { const q = make(p, pick(p, l, l.length, 0)), P = q.getAttribute('POSITION'), a = P.getArray().slice(), o = p === null ? c : steerNode?.getMesh().listPrimitives().includes(p) ? steerAt : [0, 0, 0]; for (let i = 0; i < a.length; i++) a[i] += o[i % 3] - c[i % 3]; P.setArray(a); return q; });
    nSt = add('steer', prims, c);
  }
  node('body')?.dispose(); if (steerNode && steerNode !== nSt) steerNode.dispose();
  const facts = { body: trisOf(nBody), cabinLight: trisOf(nLo), far: trisOf(nFar) + wf, wheels: wt, cabin: trisOf(nCab) + trisOf(nSt), dropped: count.none, view: Math.round(facts0 * 100), farLike: Math.round(cover * 1000) / 10 };

  // ---- write
  const save = async (keep, file, big) => {
    const d = cloneDocument(doc);
    for (const n of d.getRoot().listNodes()) if (!keep(n.getName())) n.dispose();
    await d.transform(prune(), dedup({ propertyTypes: ['Accessor', 'Mesh', 'Texture', 'Skin'] }), dedup({ propertyTypes: ['Material'], keepUniqueNames: true }), prune(), weld(),
      textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 84, resize: big, slots: /^(baseColorTexture|emissiveTexture)$/ }),
      textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 86, resize: [big[0] / 1.5, big[1] / 1.5].map(x => (x > 700 ? 1024 : 512)), slots: /^(?!baseColorTexture|emissiveTexture).*/ }),
      quantize({ quantizePosition: 15, quantizeNormal: 10, quantizeTexcoord: 14 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    await outIo.write(file, d);
    return fs.statSync(file).size;
  };
  const inCabin = n => n === 'cabin' || n === 'steer';
  const a = await save(n => !inCabin(n), `${CARS}${id}.glb`, [1536, 1536]), b = await save(inCabin, `${CARS}${id}.cabin.glb`, [1024, 1024]);
  meta.eye = eye; meta.tris = facts;
  fs.writeFileSync(`${CARS}${id}.json`, JSON.stringify(meta));
  console.log(`${id.padEnd(14)} ${tris.length + 0} tris: ${Object.entries(count).map(([k, n]) => k + ' ' + n).join(', ')} -> ${Object.entries(facts).map(([k, n]) => k + ' ' + Math.round(n)).join(', ')} | ${(a / 1e6).toFixed(2)} + ${(b / 1e6).toFixed(2)} MB | ${((Date.now() - t0) / 1000).toFixed(0)} s | ${solidified.join(' ')}`);
}
