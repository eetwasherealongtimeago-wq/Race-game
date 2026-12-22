// Ground meshes: verge ribbons that follow the road edge at fine resolution (ditches, run-off
// areas, gravel traps), and chunked terrain whose resolution falls off with distance from
// the road. Heights come from Track.heightAt, the same function the physics uses.
import { GeoBuilder, Tiles } from './geom.js';
import { SURF } from '../physics/surfaces.js';
import { clamp, smoothstep, fbm, lerp } from '../world/noise.js';

// absolute distances beyond the road edge for the verge columns
// absolute distances beyond the road edge for the verge columns (fine where ditches are)
const VERGE_COLS = {
  circuit: [0, 0.6, 1.5, 3, 5, 8, 12, 17, 23, 30, 38, 47, 57],
  rally: [0, 0.4, 0.9, 1.3, 1.65, 1.95, 2.3, 2.6, 2.9, 3.5, 4.6, 6.2, 8.2, 10.6, 13.5],
};
const TILE = 512;

// sample indices for ribbons: every other metre on gentle road, every metre in tight corners
export function ribbonSamples(track, a = 0, b = track.n - 1) {
  const out = [];
  for (let i = a; i <= b;) {
    out.push(i);
    const k = Math.abs(track.curv[i]);
    i += k > 1 / 45 ? 1 : 2;
  }
  if (track.closed && a === 0 && b === track.n - 1) { if (out[out.length - 1] !== 0) out.push(0); }
  else if (out[out.length - 1] !== b) out.push(b);
  return out;
}

// Per-sample verge extent on each side: run-off plus most of the terrain blend, cut short on
// the inside of tight corners and where the ground belongs to another part of the road.
export function vergeExtents(track) {
  const COLS = VERGE_COLS[track.kind === 'circuit' && track.look !== 'city' ? 'circuit' : 'rally'];
  const n = track.n, ML = new Float32Array(n), MR = new Float32Array(n);
  const loc = {};
  for (let i = 0; i < n; i++) {
    for (const side of [-1, 1]) {
      const run = side > 0 ? track.flatR[i] : track.flatL[i];
      let M = track.struct?.[i] ? 1.6 : Math.max(8, run + track.blend * 0.8);
      const k = track.curv[i];
      if (Math.sign(k) === side && Math.abs(k) > 1e-4) M = Math.min(M, 0.8 / Math.abs(k) - track.w[i]);
      // walk outward until the ground is claimed by a different stretch of road
      if (i % 2 === 0) {
        for (const o of COLS) {
          if (o > M) break;
          const d = side * (track.w[i] + o);
          const x = track.px[i] - track.tz[i] * d, z = track.pz[i] + track.tx[i] * d;
          const L = track.locate(x, z, loc);
          if (!L || Math.abs(track.delta(L.s, i * track.ds)) > 12 + o * 0.6) { M = Math.max(0, o - 1); break; }
        }
      } else M = Math.min(M, side > 0 ? MR[i - 1] : ML[i - 1]);
      if (side > 0) MR[i] = Math.max(0, M); else ML[i] = Math.max(0, M);
    }
  }
  return { ML, MR };
}

export function buildVerges(track, ext, look, tiles) {
  const idxs = ribbonSamples(track);
  const COLS = VERGE_COLS[track.kind === 'circuit' && track.look !== 'city' ? 'circuit' : 'rally'];
  const o = {}, g = {}, L = { i: 0, u: 0, d: 0 };
  for (const side of [-1, 1]) {
    let prev = null, prevTile = null;
    for (let q = 0; q < idxs.length; q++) {
      const i = idxs[q];
      const M = side > 0 ? ext.MR[i] : ext.ML[i];
      const w = track.w[i], tx = track.tx[i], tz = track.tz[i];
      const tile = tiles.at(track.px[i], track.pz[i]);
      // a new strip starts when the tile changes (the previous row is repeated)
      const rowStart = tile.count;
      const row = [];
      for (const c of COLS) {
        const out = Math.min(c, M);
        const d = side * (w + out);
        const x = track.px[i] - tz * d, z = track.pz[i] + tx * d;
        L.i = i; L.u = 0; L.d = d;
        track.heightAt(x, z, L, o);
        const h = o.h, sf = o.surf;
        track.groundAt(x, z, g);
        row.push([x, h, z, sf, out, g.nx, g.ny, g.nz]);
      }
      if (prev && prevTile !== tile) {
        // duplicate the previous row into this tile so strips stay connected
        for (const v of prev) pushVert(tile, v, look, track);
        const base = tile.count - prev.length;
        for (const v of row) pushVert(tile, v, look, track);
        stitch(tile, base, base + prev.length, row.length, side);
      } else {
        for (const v of row) pushVert(tile, v, look, track);
        if (prev) stitch(tile, rowStart - row.length, rowStart, row.length, side);
      }
      prev = row; prevTile = tile;
    }
  }
}

function stitch(b, r0, r1, cols, side) {
  for (let c = 0; c < cols - 1; c++) {
    const a = r0 + c, bb = r0 + c + 1, d = r1 + c, e = r1 + c + 1;
    if (side > 0) b.idx.push(a, bb, d, bb, e, d); else b.idx.push(a, d, bb, bb, d, e);
  }
}

const _sp = [0, 0, 0, 0], _col = [1, 1, 1];
function pushVert(b, v, look, track) {
  const [x, y, z, surf, out, nx, ny, nz] = v;
  const dist = track.df ? track.df.distAt(x, z) : 0;
  look.splat(surf, x, z, y, ny, dist, _sp, _col, out);
  b.vert(x, y, z, nx, ny, nz, x, z, _col, _sp);
}

// Terrain chunks: 128 m squares, merged into 512 m tiles. Under the road and verges the
// terrain is pushed down so the finer ribbons always draw on top.
export function buildTerrain(track, ext, look, tiles, quality) {
  const b = track.bounds, M = look.margin;
  const C = 128;
  const x0 = Math.floor((b.minx - M) / C) * C, x1 = Math.ceil((b.maxx + M) / C) * C;
  const z0 = Math.floor((b.minz - M) / C) * C, z1 = Math.ceil((b.maxz + M) / C) * C;
  const q = quality.terrain || 1; // 1 = full resolution, 2 = half
  const L = {}, o = {};
  const chunks = [];
  for (let cz = z0; cz < z1; cz += C) for (let cx = x0; cx < x1; cx += C) chunks.push([cx, cz]);
  let k = 0;
  return {
    total: chunks.length,
    step(budgetMs) {
      const t0 = performance.now();
      while (k < chunks.length && performance.now() - t0 < budgetMs) {
        const [cx, cz] = chunks[k++];
        const dRoad = track.df.distAt(cx + C / 2, cz + C / 2) - C * 0.71;
        const sp = (dRoad < 90 ? look.near : dRoad < 380 ? look.near * 2 : dRoad < 950 ? look.near * 4 : look.near * 8) * q;
        chunk(track, ext, look, tiles.at(cx + 1, cz + 1), cx, cz, C, Math.min(64, sp), L, o);
      }
      return k / chunks.length;
    },
  };
}

function chunk(track, ext, look, tile, cx, cz, C, sp, L, o) {
  const n = Math.round(C / sp), N = n + 3; // one-vertex border for normals
  const H = new Float32Array(N * N), S = new Uint8Array(N * N), lower = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = cx + (i - 1) * sp, z = cz + (j - 1) * sp;
    const loc = track.locate(x, z, L);
    track.heightAt(x, z, loc, o);
    const id = j * N + i;
    H[id] = o.h; S[id] = o.surf;
    const st = loc && track.struct ? track.struct[loc.i] : 0;
    if (st) {
      // under a deck the ground runs on; along a cutting it is dug out wide enough for this grid
      // (the retaining walls, the paving beside them and the tunnel roof cover the edge)
      const g = track.def.terrain(x, z);
      H[id] = (st === 2 || st === 3) && Math.abs(loc.d) < track.w[loc.i] + 2.6 + sp * 1.5 ? Math.min(g, track.py[loc.i] - 1.5) : g; S[id] = track.def.offSurface(x, z, g);
    } else if (loc) {
      const out = Math.abs(loc.d) - track.w[loc.i];
      const Mx = loc.d > 0 ? ext.MR[loc.i] : ext.ML[loc.i];
      if (out < Mx) lower[id] = clamp((Mx - out) * 0.12 + 0.12, 0, out < 0 ? 1.5 : 0.9) * smoothstep(0, 2.5, Mx - out) + (out < 0 ? 0.4 : 0);
    }
  }
  const base = tile.count;
  const nrm = [0, 0, 0];
  for (let j = 1; j <= n + 1; j++) for (let i = 1; i <= n + 1; i++) {
    const id = j * N + i;
    const x = cx + (i - 1) * sp, z = cz + (j - 1) * sp;
    const hx = H[id + 1] - H[id - 1], hz = H[id + N] - H[id - N];
    let nx = -hx / (2 * sp), nz = -hz / (2 * sp), ny = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    nrm[0] = nx; nrm[1] = ny; nrm[2] = nz;
    const dist = track.df.distAt(x, z);
    look.splat(S[id], x, z, H[id], ny, dist, _sp, _col, -1);
    tile.vert(x, H[id] - lower[id], z, nx, ny, nz, x, z, _col, _sp);
  }
  const cols = n + 1;
  tile.gridIndices(base, cols, cols);
  // skirts hide cracks between chunks of different resolution
  const drop = sp * 0.5 + 0.6;
  const edge = (list) => {
    const sb = tile.count;
    for (const v of list) {
      const p = v * 3;
      tile.vert(tile.pos[p], tile.pos[p + 1] - drop, tile.pos[p + 2], tile.nor[p], tile.nor[p + 1], tile.nor[p + 2], tile.pos[p], tile.pos[p + 2], [tile.col[p], tile.col[p + 1], tile.col[p + 2]], tile.extra.data.slice(v * 4, v * 4 + 4));
    }
    for (let k = 0; k < list.length - 1; k++) tile.idx.push(list[k], sb + k, list[k + 1], list[k + 1], sb + k, sb + k + 1, list[k], list[k + 1], sb + k, list[k + 1], sb + k + 1, sb + k);
  };
  const row = r => Array.from({ length: cols }, (_, c) => base + r * cols + c);
  const col = c => Array.from({ length: cols }, (_, r) => base + r * cols + c);
  edge(row(0)); edge(row(cols - 1)); edge(col(0)); edge(col(cols - 1));
}

export function terrainTiles() {
  return new Tiles(TILE, () => new GeoBuilder({ color: true, extra: { name: 'splat', size: 4 } }));
}

// Per-location ground look: which texture layer each surface uses, plus tint variation.
export const LOOKS = {
  circuit: {
    layers: ['leafy_grass', 'gravel_stones', 'concrete_floor_02', 'forrest_ground_01'],
    scales: [0.2, 0.3, 0.18, 0.2],
    tints: [[0.62, 0.92, 0.5], [1.05, 1.02, 0.98], [1.0, 1.0, 1.0], [0.85, 0.85, 0.8]],
    margin: 1300, near: 5,
    splat(surf, x, z, h, ny, dist, sp, col, out) {
      sp[0] = sp[1] = sp[2] = sp[3] = 0;
      if (surf === SURF.GRAVEL) sp[1] = 1;
      else if (surf === SURF.CONCRETE) sp[2] = 1;
      else {
        const worn = out >= 0 && out < 1.6 ? 0.35 * (1 - out / 1.6) : 0;
        const patch = smoothstep(0.45, 0.75, fbm(x / 40, z / 40, 2, 5)) * 0.35;
        const steep = smoothstep(0.88, 0.75, ny);
        sp[3] = clamp(worn + patch * smoothstep(60, 200, dist) + steep, 0, 1); sp[0] = 1 - sp[3];
      }
      const v = fbm(x / 160, z / 160, 3, 2);
      const far = smoothstep(200, 900, dist);
      col[0] = 0.9 + v * 0.12 - far * 0.1; col[1] = 0.95 + v * 0.08; col[2] = 0.82 + v * 0.06 - far * 0.08;
      if (surf === SURF.CONCRETE || surf === SURF.GRAVEL) col[0] = col[1] = col[2] = 1;
    },
  },
  rally: {
    layers: ['sparse_grass', 'forrest_ground_01', 'rock_face_03', 'brown_mud_leaves_01'],
    scales: [0.22, 0.22, 0.09, 0.3],
    tints: [[0.95, 1.05, 0.85], [0.72, 0.72, 0.66], [0.9, 0.9, 0.9], [0.9, 0.88, 0.85]],
    margin: 2200, near: 6,
    splat(surf, x, z, h, ny, dist, sp, col, out) {
      sp[0] = sp[1] = sp[2] = sp[3] = 0;
      const rock = clamp(smoothstep(0.86, 0.7, ny) + smoothstep(0.55, 0.8, fbm(x / 70, z / 70, 3, 13)) * 0.8 * smoothstep(12, 40, dist), 0, 1);
      if (out >= 0 && (surf === SURF.GRAVEL || surf === SURF.DIRT || surf === SURF.CONCRETE)) sp[3] = 1;
      else if (surf === SURF.FOREST) sp[1] = 1; else sp[0] = 1;
      if (out >= 0 && out < 4) { const t = 1 - out / 4; sp[3] = Math.max(sp[3], t * 0.8); }
      for (let k = 0; k < 4; k++) sp[k] *= 1 - rock;
      sp[2] += rock;
      const v = fbm(x / 200, z / 200, 3, 4);
      col[0] = 0.92 + v * 0.12; col[1] = 0.94 + v * 0.1; col[2] = 0.88 + v * 0.08;
      // distant forest reads as canopy from afar
      if (surf === SURF.FOREST) {
        const f = smoothstep(120, 320, dist) * 0.85;
        col[0] = lerp(col[0], 0.34, f); col[1] = lerp(col[1], 0.46, f); col[2] = lerp(col[2], 0.27, f);
      }
    },
  },
};
