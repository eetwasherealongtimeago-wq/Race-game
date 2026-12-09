// Converts Poly Haven maps into game textures: <name>_c.webp (colour), _n.webp (GL normal), _orm.webp (R=AO, G=rough).
// usage: node tools/prep_textures.mjs <srcdir> name[:size] ...
import sharp from 'sharp';
import fs from 'fs';
const [src, ...specs] = process.argv.slice(2);
for (const spec of specs) {
  const [name, size = '1024'] = spec.split(':');
  const S = +size;
  const p = k => `${src}/${name}_${k}.jpg`;
  await sharp(p('diff')).resize(S, S).webp({ quality: 82 }).toFile(`assets/tex/${name}_c.webp`);
  await sharp(p('nor')).resize(Math.min(S, 1024), Math.min(S, 1024)).webp({ quality: 90 }).toFile(`assets/tex/${name}_n.webp`);
  const R = Math.min(S, 1024);
  const ao = fs.existsSync(p('ao')) ? await sharp(p('ao')).resize(R, R).greyscale().raw().toBuffer() : null;
  const ro = await sharp(p('rough')).resize(R, R).greyscale().raw().toBuffer();
  const out = Buffer.alloc(R * R * 3);
  for (let i = 0; i < R * R; i++) { out[i * 3] = ao ? ao[i] : 255; out[i * 3 + 1] = ro[i]; out[i * 3 + 2] = 0; }
  await sharp(out, { raw: { width: R, height: R, channels: 3 } }).webp({ quality: 88 }).toFile(`assets/tex/${name}_orm.webp`);
  console.log(name);
}
