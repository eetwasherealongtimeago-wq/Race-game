// Bundles the game into dist/ and copies static assets.
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const dev = process.argv.includes('--dev');
const entries = { game: 'src/main.js' };
if (process.argv.includes('--preview')) entries.preview = 'tools/preview/preview.js';
fs.mkdirSync('dist', { recursive: true });
await esbuild.build({
  entryPoints: entries,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outdir: 'dist',
  minify: !dev,
  sourcemap: false,
  legalComments: 'none',
  loader: { '.glsl': 'text', '.worklet.js': 'text' },
  logLevel: 'warning',
});
const copy = (src, dst) => {
  if (!fs.existsSync(src)) return;
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const f of fs.readdirSync(src)) copy(path.join(src, f), path.join(dst, f));
  } else if (!fs.existsSync(dst) || fs.statSync(dst).mtimeMs < st.mtimeMs) fs.copyFileSync(src, dst);
};
copy('src/index.html', 'dist/index.html');
copy('src/style.css', 'dist/style.css');
copy('src/audio/engine.worklet.js', 'dist/engine-worklet.js');
copy('assets', 'dist/assets');
if (entries.preview) copy('tools/preview/preview.html', 'dist/preview.html');
let total = 0;
const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); const s = fs.statSync(p); s.isDirectory() ? walk(p) : (total += s.size); } };
walk('dist');
console.log('dist', (total / 1048576).toFixed(1), 'MB', 'game.js', (fs.statSync('dist/game.js').size / 1024).toFixed(0), 'KB');
