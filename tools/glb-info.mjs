// What a car file is made of: node tools/glb-info.mjs <car> ...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'fs';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const id of process.argv.slice(2)) {
  const f = new URL(`../assets/cars/${id}.glb`, import.meta.url).pathname, doc = await io.read(f), R = doc.getRoot();
  const tex = R.listTextures().map(t => [t.getImage().length, t.getSize()?.join('x'), t.getName()]).sort((a, b) => b[0] - a[0]);
  let tris = 0, verts = 0, attrs = new Set();
  for (const m of R.listMeshes()) for (const p of m.listPrimitives()) { tris += (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3; verts += p.getAttribute('POSITION').getCount(); p.listSemantics().forEach(s => attrs.add(s)); }
  console.log(`${id.padEnd(14)} ${(fs.statSync(f).size / 1e6).toFixed(2)} MB, textures ${(tex.reduce((a, t) => a + t[0], 0) / 1e6).toFixed(2)} MB (${tex.length}), ${Math.round(tris / 1000)}k triangles, ${Math.round(verts / 1000)}k vertices, ${R.listMaterials().length} materials, ${[...attrs]} | ${tex.slice(0, 3).map(t => `${(t[0] / 1e3).toFixed(0)}k ${t[1]}`).join(', ')}`);
}
