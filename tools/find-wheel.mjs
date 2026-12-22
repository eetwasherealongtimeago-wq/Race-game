// Finds the steering wheel in a processed car: a tilted ring of the right size in the cabin,
// plus the boss and spokes inside it. Used to seat the first-person camera.
// node tools/find-wheel.mjs <raw dir> <car> ...      prints what it finds
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import fs from 'fs';

export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

// body triangles as welded connected parts
export function partsOf(doc, names = ['body', 'steer']) {
  const tri = [], pos = [];
  const key = new Map(), weld = [];
  for (const n of doc.getRoot().listNodes()) {
    if (!names.includes(n.getName()) || !n.getMesh()) continue;
    const t = n.getWorldTranslation();
    n.getMesh().listPrimitives().forEach((p, pi) => {
      const P = p.getAttribute('POSITION'), I = p.getIndices(), at = [];
      const v = [];
      for (let i = 0; i < P.getCount(); i++) {
        P.getElement(i, v);
        const x = v[0] + t[0], y = v[1] + t[1], z = v[2] + t[2], k = `${Math.round(x * 2e3)},${Math.round(y * 2e3)},${Math.round(z * 2e3)}`;
        let id = key.get(k);
        if (id === undefined) { id = pos.length / 3; key.set(k, id); pos.push(x, y, z); }
        at.push(id);
      }
      for (let i = 0; i < I.getCount(); i += 3) tri.push({ p, i, a: at[I.getScalar(i)], b: at[I.getScalar(i + 1)], c: at[I.getScalar(i + 2)] });
    });
  }
  const par = Int32Array.from({ length: pos.length / 3 }, (_, i) => i);
  const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  for (const t of tri) { const r = find(t.a); par[find(t.b)] = r; par[find(t.c)] = r; }
  const parts = new Map();
  for (const t of tri) { const r = find(t.a); if (!parts.has(r)) parts.set(r, { tris: [], verts: new Set() }); const q = parts.get(r); q.tris.push(t); q.verts.add(t.a).add(t.b).add(t.c); }
  for (const q of parts.values()) {
    const mn = [9, 9, 9], mx = [-9, -9, -9];
    for (const i of q.verts) for (let k = 0; k < 3; k++) { const c = pos[i * 3 + k]; if (c < mn[k]) mn[k] = c; if (c > mx[k]) mx[k] = c; }
    q.mn = mn; q.mx = mx;
  }
  return { parts: [...parts.values()], pos };
}

const eig = C => { // smallest eigenvector of a symmetric 3x3 by Jacobi rotations
  const A = C.map(r => r.slice()), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let s = 0; s < 30; s++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(A[p][q]) < 1e-14) continue;
    const th = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(th), n = Math.sin(th);
    for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - n * b; A[k][q] = n * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - n * b; A[q][k] = n * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - n * b; V[k][q] = n * a + c * b; }
  }
  const o = [0, 1, 2].sort((a, b) => A[a][a] - A[b][b]);
  return { n: [0, 1, 2].map(k => V[k][o[0]]), l: o.map(i => A[i][i]) };
};

export function findWheel({ parts, pos }) {
  const hits = [];
  for (const q of parts) {
    const d = [0, 1, 2].map(k => q.mx[k] - q.mn[k]), c = [0, 1, 2].map(k => (q.mx[k] + q.mn[k]) / 2);
    if (q.verts.size < 24 || d[0] < 0.22 || d[0] > 0.46 || d[1] < 0.12 || d[1] > 0.46 || d[2] > 0.4) continue;
    if (Math.abs(c[0]) > 0.5 || c[1] < 0.48 || c[1] > 1.3 || c[2] < -1.15 || c[2] > 0.4) continue;
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    let m = [0, 0, 0]; for (const i of q.verts) for (let k = 0; k < 3; k++) m[k] += pos[i * 3 + k] / q.verts.size;
    for (const i of q.verts) { const e = [0, 1, 2].map(k => pos[i * 3 + k] - m[k]); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += e[a] * e[b] / q.verts.size; }
    let { n } = eig(C);
    if (n[2] < 0) n = n.map(x => -x); // towards the driver
    if (Math.abs(n[0]) > 0.12 || n[2] < 0.6 || n[1] < 0.06) continue; // leaning back a little
    // radii in the plane of the ring, about the box centre
    let R = 0, t0 = 9, t1 = -9; const rad = [];
    for (const i of q.verts) { const e = [0, 1, 2].map(k => pos[i * 3 + k] - c[k]), h = e[0] * n[0] + e[1] * n[1] + e[2] * n[2], r = Math.hypot(...e) ** 2 - h * h; const s = Math.sqrt(Math.max(0, r)); rad.push(s); R = Math.max(R, s); t0 = Math.min(t0, h); t1 = Math.max(t1, h); }
    if (R < 0.12 || R > 0.24 || t1 - t0 > 0.17) continue;
    const rim = rad.filter(r => r > R * 0.78).length / rad.length;
    const round = 1 - Math.abs(d[0] - 2 * R) / (2 * R);
    // points all the way round
    const e1 = [n[2], 0, -n[0]], l1 = Math.hypot(...e1), u = e1.map(x => x / l1), w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const sec = new Set(); let j = 0;
    for (const i of q.verts) { const e = [0, 1, 2].map(k => pos[i * 3 + k] - c[k]); if (rad[j++] > R * 0.7) sec.add(Math.floor((Math.atan2(e[0] * w[0] + e[1] * w[1] + e[2] * w[2], e[0] * u[0] + e[1] * u[1] + e[2] * u[2]) + Math.PI) / (Math.PI * 2) * 12)); }
    if (sec.size < 8) continue;
    hits.push({ score: rim * 0.6 + round * 0.5 + sec.size / 12 * 1.5, rim, sec: sec.size, c, n, R, q });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits;
}

if (process.argv[1].endsWith('find-wheel.mjs')) {
  const [dir, ...ids] = process.argv.slice(2);
  for (const id of ids) {
    const doc = await io.read(`${dir}/${id}.raw.glb`), P = partsOf(doc), H = findWheel(P);
    const meta = JSON.parse(fs.readFileSync(new URL(`../assets/cars/${id}.json`, import.meta.url))), s = meta.steer;
    const f = h => `s${h.score.toFixed(2)} at ${h.c.map(x => x.toFixed(2))} R${h.R.toFixed(2)} n${h.n.map(x => x.toFixed(1))} rim${h.rim.toFixed(2)} sec${h.sec}`;
    console.log(`${id.padEnd(14)} ${P.parts.length} parts | known ${s ? [s.x, s.z, -s.y].map(x => x.toFixed(2)) : '-'} | ${H.slice(0, 2).map(f).join(' | ') || 'NOTHING'}`);
  }
}
