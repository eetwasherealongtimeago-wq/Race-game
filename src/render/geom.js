// Geometry helpers: a growable buffer builder for merged static meshes, spatial tiling
// so large merged meshes still frustum-cull, and small parametric shapes.
import * as THREE from 'three';

export class GeoBuilder {
  constructor({ color = false, uv = true, extra = null } = {}) {
    this.pos = []; this.nor = []; this.uv = uv ? [] : null; this.col = color ? [] : null;
    this.extra = extra ? { name: extra.name, size: extra.size, data: [] } : null;
    this.idx = [];
  }
  get count() { return this.pos.length / 3; }
  vert(x, y, z, nx = 0, ny = 1, nz = 0, u = 0, v = 0, c = null, e = null) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz);
    if (this.uv) this.uv.push(u, v);
    if (this.col) this.col.push(c ? c[0] : 1, c ? c[1] : 1, c ? c[2] : 1);
    if (this.extra) for (let k = 0; k < this.extra.size; k++) this.extra.data.push(e ? e[k] : 0);
    return this.count - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  // grid of rows x cols vertices laid out row-major, quads between them
  gridIndices(base, rows, cols, flip = false) {
    for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
      const a = base + r * cols + c, b = a + 1, d = a + cols, e = d + 1;
      if (flip) this.idx.push(a, b, d, b, e, d); else this.idx.push(a, d, b, b, d, e);
    }
  }
  // append a BufferGeometry transformed by a matrix, with an optional vertex colour
  add(geo, m, color = null) {
    const base = this.count;
    const p = geo.attributes.position, n = geo.attributes.normal, t = geo.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      if (n) w.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); else w.set(0, 1, 0);
      this.vert(v.x, v.y, v.z, w.x, w.y, w.z, t ? t.getX(i) : 0, t ? t.getY(i) : 0, color);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) this.idx.push(base + geo.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }
  build() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.extra) g.setAttribute(this.extra.name, new THREE.Float32BufferAttribute(this.extra.data, this.extra.size));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// Splits static content into square tiles so each tile is its own mesh (frustum culling,
// distance culling) while keeping the draw-call count bounded.
export class Tiles {
  constructor(size, make) { this.size = size; this.make = make; this.map = new Map(); }
  at(x, z) {
    const k = Math.floor(x / this.size) + ':' + Math.floor(z / this.size);
    let t = this.map.get(k);
    if (!t) { t = this.make(); this.map.set(k, t); }
    return t;
  }
  meshes(material, opts = {}) {
    const out = [];
    for (const b of this.map.values()) {
      const g = b.build();
      if (!g) continue;
      const m = new THREE.Mesh(g, material);
      m.castShadow = !!opts.cast; m.receiveShadow = opts.receive !== false;
      m.matrixAutoUpdate = false;
      out.push(m);
    }
    return out;
  }
}

// gable-roofed box (house), origin at the base centre, x = width, z = depth
export function houseGeometry(w, d, h, roofH, overhang = 0.35) {
  const b = new GeoBuilder({ uv: true });
  const x = w / 2, z = d / 2;
  // walls: uv in metres so a facade texture tiles per storey
  const wall = (ax, az, bx, bz, nx, nz) => {
    const len = Math.hypot(bx - ax, bz - az);
    const a = b.vert(ax, 0, az, nx, 0, nz, 0, 0), c = b.vert(bx, 0, bz, nx, 0, nz, len, 0);
    const e = b.vert(bx, h, bz, nx, 0, nz, len, h), f = b.vert(ax, h, az, nx, 0, nz, 0, h);
    b.quad(a, c, e, f);
  };
  wall(-x, z, x, z, 0, 1); wall(x, -z, -x, -z, 0, -1);
  wall(x, z, x, -z, 1, 0); wall(-x, -z, -x, z, -1, 0);
  // gable ends (triangles above the end walls)
  for (const s of [1, -1]) {
    const nx = s;
    const a = b.vert(s * x, h, s * z, nx, 0, 0, 0, h), c = b.vert(s * x, h, -s * z, nx, 0, 0, d, h);
    const e = b.vert(s * x, h + roofH, 0, nx, 0, 0, d / 2, h + roofH);
    b.tri(a, c, e);
  }
  const walls = b.build();
  // roof: two slopes with overhang, separate geometry for the tile material
  const r = new GeoBuilder({ uv: true });
  const ox = x + overhang, oz = z + overhang, rise = roofH * (oz / z);
  for (const s of [1, -1]) {
    const ny = z, nz = s * roofH; const l = Math.hypot(ny, nz);
    const a = r.vert(-ox, h + roofH - rise, s * oz, 0, ny / l, nz / l, 0, 0);
    const c = r.vert(ox, h + roofH - rise, s * oz, 0, ny / l, nz / l, ox * 2, 0);
    const e = r.vert(ox, h + roofH, 0, 0, ny / l, nz / l, ox * 2, Math.hypot(oz, rise));
    const f = r.vert(-ox, h + roofH, 0, 0, ny / l, nz / l, 0, Math.hypot(oz, rise));
    if (s > 0) r.quad(a, c, e, f); else r.quad(c, a, f, e);
  }
  return { walls, roof: r.build() };
}

// displaced icosahedron for rocks
export function rockGeometry(seed, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const k = [rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.22 * Math.sin(x * 2.1 + k[0]) * Math.cos(z * 1.7 + k[1]) + 0.12 * Math.sin(y * 3.3 + k[2]);
    p.setXYZ(i, x * n * 1.2, Math.max(y * n * 0.75, -0.4), z * n);
  }
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  // spherical uv in metres-ish
  const q = ng.attributes.position, uv = new Float32Array(q.count * 2);
  for (let i = 0; i < q.count; i++) { uv[i * 2] = q.getX(i) * 0.5 + q.getZ(i) * 0.3; uv[i * 2 + 1] = q.getY(i) * 0.5; }
  ng.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return ng;
}
