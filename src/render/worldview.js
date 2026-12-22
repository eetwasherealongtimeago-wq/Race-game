// Assembles a location's visible world from the track: ground, road, barriers, scenery and
// venue. Built in slices so a loading screen can show progress.
import * as THREE from 'three';
import { terrainTiles, buildVerges, buildTerrain, vergeExtents, LOOKS } from './terrain.js';
import { buildRoad, buildKerbs, buildLines, buildDecals, buildBarriers } from './road.js';
import { placeTrees, buildTrees, buildRocks, buildVillage, buildPoles, buildCrowd, rallySpectators } from './scenery.js';
import { buildCircuitVenue } from './venue.js';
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

const tick = () => new Promise(r => setTimeout(r, 0));

export async function buildWorld(track, { line = null, quality = {}, onProgress = () => {} } = {}) {
  const look = LOOKS[track.kind];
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
  const dbg = new URLSearchParams(location.search).get('dbg');
  const tmat = dbg === 'plain' ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }) : terrainMaterial(look.layers, look.scales, look.tints);
  if (dbg === 'tcol' || dbg === 'nrm') { const ob = tmat.onBeforeCompile; tmat.onBeforeCompile = sh => { ob(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', dbg === 'tcol' ? 'gl_FragColor = vec4(diffuseColor.rgb, 1.0);' : 'gl_FragColor = vec4(reflectedLight.indirectDiffuse * 4.0 + reflectedLight.directDiffuse * 0.0, 1.0);'); }; }
  if (dbg === 'splat') tmat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vSplat;').replace('#include <map_fragment>', 'diffuseColor.rgb = vSplat.rgb + vSplat.aaa * 0.5;');
  };
  for (const m of tiles.meshes(tmat)) group.add(m);
  tag('terrain');
  prog(0.58, 'road'); await tick();
  buildRoad(track, group);
  buildKerbs(track, group);
  if (track.kind === 'circuit') buildLines(track, group);
  buildDecals(track, line, group, track.kind);
  tag('road');
  buildBarriers(track, look, group, obstacles);
  tag('barriers');
  prog(0.68, 'buildings'); await tick();
  let rects = [];
  if (track.kind === 'circuit') rects = buildCircuitVenue(track, group, obstacles);
  else {
    rects = buildVillage(track, group, obstacles);
    buildPoles(track, group, obstacles);
    buildCrowd(rallySpectators(track, obstacles), group);
  }
  tag('venue');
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
    update(cam) { treeSet.update(cam); },
    dispose() {
      group.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      });
    },
  };
}
