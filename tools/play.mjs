// Drive a session headless and probe it over time.
// usage: node tools/play.mjs <url> <outPrefix> <seconds> [shotEvery] [probeJS]
import { createRequire } from 'module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [url, out, secs = '60', every = '20', probe] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', m => { if (!/GL Driver|PCFSoft|nonIndexed/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load' });
const P = probe || `(() => { const s = __game.session; if (!s) return { state: __game.state }; return { fps: __stats.fps, phase: s.phase, t: +s.t.toFixed(1), rt: +s.raceTime.toFixed(1), cars: s.cars.map(c => [c.name.split(' ').pop(), c.pos, c.lap, c.prog | 0, (c.v.speed * 3.6) | 0]) }; })()`;
let k = 0;
while ((Date.now() - t0) / 1000 < +secs) {
  await page.waitForTimeout(+every * 1000);
  k++;
  try { console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', JSON.stringify(await page.evaluate(P))); } catch (e) { console.log('probe err', e.message); }
  await page.screenshot({ path: `${out}${k}.png` });
}
console.log(logs.slice(-30).join('\n'));
await browser.close();
