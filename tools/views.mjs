// Several car preview shots in one browser, side by side:
// node tools/views.mjs <base> <out.png> <w> <h> "query1" "query2" ...   (needs a --preview build)
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [base, out, w, h, ...qs] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const one = async q => {
  const p = await browser.newPage({ viewport: { width: +w, height: +h } });
  p.on('pageerror', e => console.log(q, e.message));
  await p.goto(`${base}/preview.html?${q}`);
  await p.waitForFunction('window.__ready', null, { timeout: 40000 });
  await p.waitForTimeout(900);
  const b = await p.screenshot(); await p.close();
  return b.toString('base64');
};
const imgs = [];
for (let i = 0; i < qs.length; i += 3) imgs.push(...await Promise.all(qs.slice(i, i + 3).map(one)));
const cols = Math.min(+(process.env.COLS || 3), qs.length);
const sheet = await browser.newPage({ viewport: { width: cols * +w, height: Math.ceil(qs.length / cols) * +h } });
await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px)">${imgs.map(b => `<img src="data:image/png;base64,${b}">`).join('')}</body>`);
await sheet.screenshot({ path: out });
await browser.close();
