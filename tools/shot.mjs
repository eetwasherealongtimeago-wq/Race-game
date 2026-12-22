// Headless screenshot + console capture.
// usage: node tools/shot.mjs <url> <out.png> [waitMs] [w] [h] [evalJS]
import { createRequire } from 'module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [url, out, wait = '4000', w = '1280', h = '720', ev] = process.argv.slice(2);
const browser = await chromium.launch({ headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on('console', m => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
await page.goto(url, { waitUntil: 'load' });
if (ev) { try { await page.evaluate(ev); } catch (e) { logs.push('[eval] ' + e.message); } }
await page.waitForTimeout(+wait);
await page.screenshot({ path: out });
try { console.log('stats', JSON.stringify(await page.evaluate(() => window.__stats))); } catch (e) {}
console.log(logs.filter(l => !/GL Driver|PCFSoft/.test(l)).slice(-40).join('\n'));
await browser.close();
