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
const eyeFrom = s => [s.c[0], s.c[1] + 0.33, s.c[2] + 0.5];

const isGlass = m => m && (m.getAlphaMode() === 'BLEND' || !!m.getExtension('KHR_materials_transmission'));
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
  for (const t of shuffled) {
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
      const m = p.getMaterial(), f = m ? m.getBaseColorFactor() : [0.5, 0.5, 0.5, 1], x = m && thumbs.get(m.getBaseColorTexture()), g = isGlass(m), map = new Map();
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), T = p.getAttribute(`TEXCOORD_${m?.getBaseColorTextureInfo()?.getTexCoord() || 0}`);
      const metal = m && !m.getMetallicRoughnessTexture() ? m.getMetallicFactor() : 0;
      for (const i of ix) {
        let j = map.get(i);
        if (j === undefined) {
          j = pos.length / 3; map.set(i, j);
          P.getElement(i, e); pos.push(e[0] + (off?.[0] || 0), e[1] + (off?.[1] || 0), e[2] + (off?.[2] || 0));
          N.getElement(i, e); nor.push(e[0], e[1], e[2]);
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
  const kp = share(plain, 62000), ku = share(under, 1500), ki = share(inside, 3600), kf = share(plain, 1700), kpf = share(new Map([...ext].filter(([p]) => isPaint(p.getMaterial()))), 2400);
  const steerAt = steerNode ? steerNode.getWorldTranslation() : [0, 0, 0];
  const bodyPrims = [], lo = [], far = [], farPrims = [];
  for (const [p, l] of ext) {
    const m = p.getMaterial(), paint = isPaint(m);
    bodyPrims.push(make(p, paint ? pick(p, l, l.length, 0) : pick(p, l, l.length * kp, 0.02)));
    if (paint) farPrims.push(make(p, pick(p, l, Math.max(12, l.length * kpf), 0.5, 0.25)));
    else if (isLight(m)) farPrims.push(make(p, pick(p, l, Math.max(8, Math.min(120, l.length * 0.1)), 0.5, 0.1)));
    else if (l.length > 12) far.push([p, pick(p, l, Math.max(4, l.length * kf), 0.5, 0.1)]);
  }
  const uP = []; for (const [p, l] of under) uP.push([p, pick(p, l, Math.max(4, l.length * ku), 0.2, 0.1)]);
  for (const [p, l] of inside) if (l.length > 3) lo.push([p, pick(p, l, Math.max(4, l.length * ki), 0.3, 0.2), steerNode?.getMesh().listPrimitives().includes(p) ? steerAt : null]);
  const loMat = flat('LO_cabin', 0.85), farMat = flat('FAR_body', 0.5), farWheel = flat('FAR_wheel', 0.7), underMat = flat('UNDER', 0.9);
  const merged = (list, mat) => { // pieces with their own offsets
    const a = merge(list.filter(x => !x[2]), mat), b = list.some(x => x[2]) ? merge(list.filter(x => x[2]), mat, steerAt) : null; return [a, b];
  };
  const nBody = add('body_out', [...bodyPrims, merge(uP, underMat)]), nLo = add('body_lo', merged(lo, loMat)), nFar = add('body_far', [...farPrims, merge(far, farMat)]);

  // ---- wheels and hubs
  let wt = 0, wf = 0;
  for (const k of ['FL', 'FR', 'RL', 'RR']) for (const kind of ['wheel', 'hub']) {
    const n = node(`${kind}_${k}`); if (!n) continue;
    const prims = n.getMesh().listPrimitives(), all = p => Array.from({ length: p.getIndices().getCount() / 3 }, (_, i) => i * 3), total = trisOf(n);
    const r = Math.min(1, (kind === 'wheel' ? 5200 : 1200) / total);
    const near = prims.map(p => make(p, pick(p, all(p), all(p).length * r, 0.03, 0.4)));
    if (kind === 'wheel') wf += trisOf(add(`far_${k}`, [merge(prims.map(p => [p, pick(p, all(p), Math.max(6, all(p).length * 340 / total), 0.6, 0.1)]), farWheel)], [0, 0, 0], n));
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
  const facts = { body: trisOf(nBody), cabinLight: trisOf(nLo), far: trisOf(nFar) + wf, wheels: wt, cabin: trisOf(nCab) + trisOf(nSt), dropped: count.none, view: Math.round(facts0 * 100) };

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
