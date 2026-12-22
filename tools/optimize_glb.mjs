// Optimizes a GLB for the game: dedup, prune, texture resize + WebP, meshopt compression.
// usage: node tools/optimize_glb.mjs in.glb out.glb [maxColor=2048] [maxOther=1024] [maxTriangles]
// With a triangle budget, everything but the painted panels is simplified, keeping the shading.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, meshopt, weld, quantize, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [inp, out, maxC = '2048', maxO = '1024', maxT = '0'] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder,
  'meshopt.decoder': MeshoptDecoder,
});
const doc = await io.read(inp);

// Which textures are base colour (sRGB) and which are data maps.
const colorTex = new Set();
for (const m of doc.getRoot().listMaterials()) {
  const t = m.getBaseColorTexture();
  if (t) colorTex.add(t);
  const e = m.getEmissiveTexture();
  if (e) colorTex.add(e);
}
// Lamp materials differ only by name (L_HEAD_ / L_TAIL_), so materials are only
// merged when their names match too.
await doc.transform(dedup({ propertyTypes: ['Accessor', 'Mesh', 'Texture', 'Skin'] }), dedup({ propertyTypes: ['Material'], keepUniqueNames: true }), prune(), weld());
if (+maxT) {
  await MeshoptSimplifier.ready;
  const prims = [];
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) prims.push(p);
  const tris = p => p.getIndices().getCount() / 3, total = prims.reduce((n, p) => n + tris(p), 0);
  // painted panels show every flaw in their reflections, so they stay as they are
  const free = prims.filter(p => !/paint/i.test(p.getMaterial()?.getName() || '')), loose = free.reduce((n, p) => n + tris(p), 0);
  const ratio = Math.max(0.25, (+maxT - (total - loose)) / loose);
  if (ratio < 1) {
    for (const p of free) {
      const idx = new Uint32Array(p.getIndices().getArray()), P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL');
      const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, new Float32Array(P.getArray()), 3, new Float32Array(N.getArray()), 3, [0.6, 0.6, 0.6], null, Math.floor(idx.length * ratio / 3) * 3, 0.02);
      p.setIndices(doc.createAccessor().setType('SCALAR').setArray(out).setBuffer(doc.getRoot().listBuffers()[0]));
      compactPrimitive(p);
    }
    await doc.transform(prune());
  }
  console.log(`${total} -> ${prims.reduce((n, p) => n + tris(p), 0)} triangles, ${total - loose} of them paint`);
}
const C = +maxC, O = +maxO;
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 84, resize: [C, C],
    slots: /^(baseColorTexture|emissiveTexture)$/ }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 88, resize: [O, O],
    slots: /^(?!baseColorTexture|emissiveTexture).*/ }),
);
await doc.transform(quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
const fs = await import('fs');
console.log(out, (fs.statSync(out).size / 1024 / 1024).toFixed(2) + ' MB');
