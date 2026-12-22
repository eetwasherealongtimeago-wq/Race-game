// Answers one question quickly: is anything in the way along this ray? A flat bounding-volume
// tree over a triangle soup, stopping at the first hit.
export class Occluder {
  constructor(xyz) { // nine numbers per triangle
    const n = this.n = xyz.length / 9, c = new Float32Array(n * 3), T = Float32Array.from(xyz);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = (T[i * 9 + k] + T[i * 9 + 3 + k] + T[i * 9 + 6 + k]) / 3;
    const id = Uint32Array.from({ length: n }, (_, i) => i), box = [], link = []; // link: [first, count] for a leaf, [right child, 0] otherwise
    const build = (a, b) => {
      const me = link.length / 2, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let q = a; q < b; q++) { const i = id[q]; for (let k = 0; k < 3; k++) { for (let j = 0; j < 9; j += 3) { const v = T[i * 9 + j + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; } const v = c[i * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } }
      box.push(mn[0] - 1e-5, mn[1] - 1e-5, mn[2] - 1e-5, mx[0] + 1e-5, mx[1] + 1e-5, mx[2] + 1e-5); link.push(a, b - a);
      if (b - a <= 4) return me;
      let ax = 0; for (let k = 1; k < 3; k++) if (hi[k] - lo[k] > hi[ax] - lo[ax]) ax = k;
      const cut = (hi[ax] + lo[ax]) / 2; let m = a;
      for (let q = a; q < b; q++) if (c[id[q] * 3 + ax] < cut) { const t = id[q]; id[q] = id[m]; id[m++] = t; }
      if (m === a || m === b) { id.subarray(a, b).sort((x, y) => c[x * 3 + ax] - c[y * 3 + ax]); m = (a + b) >> 1; }
      link[me * 2 + 1] = 0; build(a, m); link[me * 2] = build(m, b);
      return me;
    };
    if (n) build(0, n);
    this.box = Float32Array.from(box); this.link = Uint32Array.from(link);
    const E = this.E = new Float32Array(n * 9); // corner and two edges, in tree order
    for (let q = 0; q < n; q++) { const i = id[q] * 9; for (let k = 0; k < 3; k++) { E[q * 9 + k] = T[i + k]; E[q * 9 + 3 + k] = T[i + 3 + k] - T[i + k]; E[q * 9 + 6 + k] = T[i + 6 + k] - T[i + k]; } }
    this.stack = new Uint32Array(128);
  }
  // distance to a hit before `far`, or 0. With `closest` it is the nearest one.
  hit(ox, oy, oz, dx, dy, dz, far = 1e9, closest = false) {
    if (!this.n) return 0;
    const { box, link, E, stack } = this, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    let sp = 0, best = 0; stack[sp++] = 0;
    while (sp) {
      const n = stack[--sp], b = n * 6;
      let t0 = (box[b] - ox) * ix, t1 = (box[b + 3] - ox) * ix; if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
      let u0 = (box[b + 1] - oy) * iy, u1 = (box[b + 4] - oy) * iy; if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
      if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1; if (t0 > t1) continue;
      u0 = (box[b + 2] - oz) * iz; u1 = (box[b + 5] - oz) * iz; if (u0 > u1) { const t = u0; u0 = u1; u1 = t; }
      if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1; if (t0 > t1 || t1 < 0 || t0 > far) continue;
      const cnt = link[n * 2 + 1];
      if (!cnt) { stack[sp++] = link[n * 2]; stack[sp++] = n + 1; continue; }
      for (let q = link[n * 2] * 9, end = q + cnt * 9; q < end; q += 9) {
        const ax = E[q + 3], ay = E[q + 4], az = E[q + 5], bx = E[q + 6], by = E[q + 7], bz = E[q + 8];
        const px = dy * bz - dz * by, py = dz * bx - dx * bz, pz = dx * by - dy * bx, det = ax * px + ay * py + az * pz;
        if (det > -1e-14 && det < 1e-14) continue;
        const inv = 1 / det, sx = ox - E[q], sy = oy - E[q + 1], sz = oz - E[q + 2], u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const t = (bx * qx + by * qy + bz * qz) * inv;
        if (t > 0 && t < far) { if (!closest) return t; far = best = t; }
      }
    }
    return best;
  }
}
