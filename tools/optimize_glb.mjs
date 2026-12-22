// Optimizes a GLB for the game: dedup, prune, texture resize + WebP, meshopt compression.
// usage: node tools/optimize_glb.mjs in.glb out.glb [maxColor=2048] [maxOther=1024]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, meshopt, weld, quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const [inp, out, maxC = '2048', maxO = '1024'] = process.argv.slice(2);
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
