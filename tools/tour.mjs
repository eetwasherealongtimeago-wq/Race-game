// Looks at a location from several places on its road, in one page load.
// node tools/tour.mjs <base> <loc> <out.png> <shot> ...     (needs a dev build)
// shot: s[:height[:side[:ahead]]][@time[,weather]]   metres along the road, above it, to the right, and how far on to look
import { createRequire } from 'module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [base, loc, out, ...shots] = process.argv.slice(2), W = +(process.env.W || 640), H = +(process.env.H || 360), COLS = +(process.env.COLS || 3);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', e => console.log('error', e.message, e.stack?.split('\n')[1]));
page.on('console', m => { if (m.type() === 'error') console.log(m.text()); });
await page.goto(`${base}/?sandbox=1&loc=${loc}&car=${process.env.CAR || 'm3_e30'}&s=${process.env.S0 || ''}`);
await page.waitForFunction('window.__ready', null, { timeout: 90000 });
const imgs = [];
let first = true;
for (const sh of shots) {
  const [at, cond] = sh.split('@'), [s, h = 1.6, d = 0, ahead = 30] = at.split(':').map(Number), [time, weather] = (cond || '').split(',');
  await page.evaluate(([s, h, d, ahead, time, weather]) => {
    const t = window.__track, p = t.pointAt(s, d, {}), q = t.pointAt(t.closed ? s + ahead : Math.min(t.length - 1, s + ahead), 0, {}), i = t.idx(Math.round(s / t.ds));
    window.__look = [p.x, t.py[i] + h, p.z, q.x, q.y + (h > 8 ? 0 : 1.2), q.z];
    if (time) window.__env.set(time, weather || 'clear');
  }, [s, h, d, ahead, time, weather]);
  const n = await page.evaluate('window.__shots');
  await page.waitForFunction(k => window.__shots > k && window.__ready, n + (time || first ? 4 : 2), { timeout: 60000 }); first = false;
  imgs.push((await page.screenshot()).toString('base64'));
}
console.log(loc, JSON.stringify(await page.evaluate(() => ({ ...window.__stats, trees: window.__world.stats.trees, world: window.__world.stats.tris }))));
const sheet = await browser.newPage({ viewport: { width: Math.min(COLS, imgs.length) * W, height: Math.ceil(imgs.length / COLS) * H } });
await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${COLS},${W}px)">${imgs.map(b => `<img src="data:image/png;base64,${b}">`).join('')}</body>`);
await sheet.screenshot({ path: out });
await browser.close();
