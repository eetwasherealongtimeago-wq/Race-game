// Assembles a location's visible world from the track: ground, road, barriers, scenery and
// venue. Built in slices so a loading screen can show progress.
import * as THREE from 'three';
import { terrainTiles, buildVerges, buildTerrain, vergeExtents, LOOKS } from './terrain.js';
import { buildRoad, buildKerbs, buildLines, buildDecals, buildBarriers } from './road.js';
import { placeTrees, buildTrees, buildRocks, buildVillage, buildPoles, buildCrowd, rallySpectators } from './scenery.js';
import { buildCircuitVenue } from './venue.js';
import { buildCity, buildLamps, buildLanes } from './city.js';
import { buildExpressway } from './expressway.js';
import { terrainMaterial } from './materials.js';
import { ObstacleSet } from '../physics/collide.js';
import { SURF } from '../physics/surfaces.js';
import { fbm, valueNoise, smoothstep } from '../world/noise.js';

// scenery rules per location, added to the ground looks
Object.assign(LOOKS.circuit, {
  seed: 3, treeSpacing: 11, treeBand: 520,
  treeClear: (run, barOut) => Math.max(run + 12, (isFinite(barOut) ? barOut : 0) + 9),
  tree(surf, x, z, dist, near, r1, r2) {
    if (surf !== SURF.GRASS) return null;
    const cluster = fbm(x / 170, z / 170, 3, 17);
    const p = smoothstep(-0.05, 0.3, cluster) * 0.85 + 0.015;
    return { type: r1 < 0.78 ? 'broad' : r1 < 0.95 ? 'fir' : 'shrub', p, s: 0.8 + r2 * 0.55 };
  },
  barrier(track, i, side) {
    const zs = side > 0 ? track.zoneR[i] : track.zoneL[i];
    const out = (side > 0 ? track.barR[i] : track.barL[i]) - track.w[i];
    if (zs === SURF.CONCRETE && out < 6) return { key: 'wall', id: 'wall', fence: true };
    if (zs === SURF.CONCRETE || zs === SURF.GRAVEL) return { key: 'armco', id: 'armco_tf', tyres: true, fence: true };
    return { key: 'armco', id: 'armco' };
  },
  rocks: null,
});
Object.assign(LOOKS.rally, {
  seed: 4, treeSpacing: 6.5, treeBand: 330,
  treeClear: (run) => run + 3.0,
  tree(surf, x, z, dist, near, r1, r2) {
    const region = valueNoise(x / 420, z / 420, 31);
    if (surf === SURF.FOREST) {
      const p = 0.78 * (1 - smoothstep(110, 320, dist)) + 0.04;
      const type = near < 7 && r1 < 0.35 ? 'shrub' : r1 < 0.25 + region * 0.5 ? 'pine' : r1 < 0.82 ? 'broad' : 'fir';
      return { type, p, s: 0.72 + r2 * 0.55 };
    }
    if (surf === SURF.GRASS) return { type: r1 < 0.6 ? 'broad' : 'shrub', p: 0.06, s: 0.7 + r2 * 0.5 };
    return null;
  },
  barrier: () => ({ key: 'stone', id: 'stone' }),
  rocks: { spacing: 20, p: 0.07 },
});

// conifer forest around a fast circuit
LOOKS.conifer = { ...LOOKS.circuit, seed: 12, treeSpacing: 9.5, treeBand: 420,
  tints: [[0.6, 0.86, 0.5], [1.0, 0.98, 0.94], [1, 1, 1], [0.7, 0.72, 0.62]],
  tree(surf, x, z, dist, near, r1, r2) {
    if (surf !== SURF.GRASS) return null;
    const p = smoothstep(-0.34, 0.02, fbm(x / 210, z / 210, 3, 57)) * (0.86 - 0.5 * smoothstep(150, 420, dist)) + 0.02;
    return { type: r1 < 0.58 ? 'fir' : r1 < 0.9 ? 'pine' : 'broad', p, s: 0.85 + r2 * 0.6 };
  },
};
// mountain road: dense woods, guard rail where the ground falls away, a stone wall at the bank
LOOKS.pass = { ...LOOKS.rally, seed: 21, treeSpacing: 6.8, treeBand: 260,
  treeClear: (run, barOut) => Math.max(run + 2.2, (isFinite(barOut) ? barOut : 0) + 2.4),
  tree(surf, x, z, dist, near, r1, r2) {
    const p = (surf === SURF.FOREST ? 0.74 : 0.16) * (1 - 0.7 * smoothstep(110, 260, dist));
    const cedar = valueNoise(x / 260, z / 260, 37);
    return { type: near < 6 && r1 < 0.3 ? 'shrub' : r1 < 0.2 + cedar * 0.6 ? 'fir' : 'broad', p, s: 0.7 + r2 * 0.55 };
  },
  barrier: (track, i, side) => ((side > 0 ? track.cutR : track.cutL)[i] ? { key: 'stone', id: 'stone' } : { key: 'armco', id: 'armco' }),
  rocks: { spacing: 26, p: 0.05 },
};
// northern gravel: pine and birch, open and fast
LOOKS.lakes = { ...LOOKS.rally, seed: 33, treeSpacing: 7,
  tints: [[0.9, 1.0, 0.72], [0.66, 0.72, 0.56], [0.9, 0.9, 0.92], [0.98, 0.94, 0.86]],
  tree(surf, x, z, dist, near, r1, r2) {
    const birch = valueNoise(x / 190, z / 190, 39), wood = surf === SURF.FOREST;
    return { type: near < 7 && r1 < 0.25 ? 'shrub' : r1 < 0.62 - birch * 0.3 ? 'pine' : r1 < 0.86 - birch * 0.2 ? 'fir' : 'broad', p: (wood ? 0.72 : 0.08) * (1 - 0.8 * smoothstep(110, 320, dist)) + 0.02, s: 0.75 + r2 * 0.5 };
  },
  rocks: { spacing: 24, p: 0.09 },
};
// city: concrete ground, a few trees in the gaps, walls along the whole road
LOOKS.city = { ...LOOKS.circuit, seed: 44, treeSpacing: 13, treeBand: 90, margin: 1000, near: 8,
  layers: ['leafy_grass', 'asphalt_track', 'concrete_floor_02', 'forrest_ground_01'], scales: [0.2, 0.16, 0.05, 0.2], panels: true,
  tints: [[0.5, 0.72, 0.42], [1.5, 1.5, 1.5], [0.8, 0.81, 0.82], [0.6, 0.6, 0.58]],
  splat(surf, x, z, h, ny, dist, sp, col, out) {
    sp[0] = sp[1] = sp[2] = sp[3] = 0;
    const green = surf === SURF.GRASS && dist > 16 ? 1 : 0, paved = smoothstep(0.02, 0.2, valueNoise(x / 90, z / 90, 71) - 0.45);
    if (green) sp[0] = 1; else { sp[1] = out >= 0 && out < 4 ? 1 : 1 - paved; sp[2] = 1 - sp[1]; }
    col[0] = col[1] = col[2] = 0.94 + 0.1 * valueNoise(x / 34, z / 34, 72);
  },
  treeClear: () => 9,
  tree: (surf, x, z, dist, near, r1, r2) => (surf === SURF.GRASS ? { type: r1 < 0.8 ? 'broad' : 'shrub', p: 0.5, s: 0.55 + r2 * 0.3 } : null),
  barrier: () => ({ key: 'wall', id: 'wall' }),
};

const tick = () => new Promise(r => setTimeout(r, 0));

export async function buildWorld(track, { line = null, quality = {}, onProgress = () => {} } = {}) {
  const look = LOOKS[track.look], night = [], tarmac = track.kind === 'circuit' || track.lanes > 0;
  let lamps = null, road = null;
  const group = new THREE.Group();
  group.name = 'world';
  let tagged = 0;
  const tag = name => { for (; tagged < group.children.length; tagged++) group.children[tagged].userData.tag = name; };
  group.matrixAutoUpdate = false;
  const obstacles = [];
  const prog = (f, label) => onProgress(Math.min(1, f), label);
  prog(0.02, 'ground');
  await tick();
  const ext = vergeExtents(track);
  const tiles = terrainTiles();
  buildVerges(track, ext, look, tiles);
  const terr = buildTerrain(track, ext, look, tiles, quality);
  let f = 0;
  while (f < 1) { f = terr.step(30); prog(0.05 + f * 0.5, 'ground'); await tick(); }
  const tmat = terrainMaterial(look.layers, look.scales, look.tints);
  for (const m of tiles.meshes(tmat)) group.add(m);
  tag('terrain');
  prog(0.58, 'road'); await tick();
  buildRoad(track, group);
  buildKerbs(track, group);
  if (tarmac) buildLines(track, group);
  if (track.lanes) buildLanes(track, group);
  buildDecals(track, line, group, tarmac ? 'circuit' : 'rally');
  tag('road');
  buildBarriers(track, look, group, obstacles);
  tag('barriers');
  prog(0.68, 'buildings'); await tick();
  let rects = [], crowd = null;
  if (track.venue) ({ rects, crowd } = buildCircuitVenue(track, group, obstacles));
  else if (track.kind === 'rally') {
    rects = buildVillage(track, group, obstacles);
    buildPoles(track, group, obstacles);
    if (!tarmac) crowd = buildCrowd(rallySpectators(track, obstacles), group);
  }
  tag('venue');
  if (track.look === 'city') {
    road = buildExpressway(track, group);
    night.push(...road.night, ...buildCity(track, group, road.beacons));
    lamps = buildLamps(track, group); night.push(lamps.night);
    tag('city');
  }
  // the nearest street lamps also light the cars
  const glow = lamps && quality.terrain !== 2 ? [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffcf94, 0, 26, 1.6); group.add(l); return l; }) : [];
  prog(0.75, 'trees'); await tick();
  const trees = placeTrees(track, look, quality, rects);
  prog(0.85, 'trees'); await tick();
  const treeSet = buildTrees(trees, group, obstacles, quality);
  tag('trees');
  buildRocks(track, look, group, obstacles, quality);
  tag('rocks');
  const tris = {};
  for (const o of group.children) {
    const g = o.geometry; if (!g) continue;
    const n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    const t = o.userData.tag || '?';
    tris[t] = (tris[t] || 0) + Math.round(n);
  }
  group.updateMatrixWorld(true);
  prog(1, 'done');
  return {
    group,
    obstacles: new ObstacleSet(obstacles),
    stats: { trees: trees.length, obstacles: obstacles.length, tris },
    // zoom: how much closer the lens brings things than a 60 degree view
    update(cam, dark = 0, zoom = 1) {
      treeSet.update(cam); crowd?.update(cam, zoom);
      this.cover = road ? road.cover(cam.x, cam.y, cam.z) : 0; // 1 inside a tunnel
      road?.tick(performance.now() / 1000);
      if (Math.abs(dark - (this.dark ?? -1)) > 0.01) { this.dark = dark; night.forEach(f => f(dark)); }
      if (glow.length) {
        const c = this.cover, near = c > 0.02 || dark > 0.05 ? (c > 0.02 ? road.inside : lamps.at).map(p => [(p[0] - cam.x) ** 2 + (p[2] - cam.z) ** 2, p]).sort((a, b) => a[0] - b[0]) : [];
        glow.forEach((l, k) => { const n = near[k]; l.intensity = n ? (c > 0.02 ? c * 60 : dark * 260) : 0; if (n) { l.position.set(...n[1]); l.updateMatrixWorld(true); } });
      }
    },
    dispose() {
      group.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      });
    },
  };
}
