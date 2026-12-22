// Scripted UI walk: node tools/ui.mjs <url> <outPrefix> '<json steps>'
// steps: ["click:<selector>", "key:<code>", "wait:<ms>", "shot", "eval:<js>"]
import { createRequire } from 'module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [url, out, stepsJson] = process.argv.slice(2);
const steps = JSON.parse(stepsJson);
const browser = await chromium.launch({ headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// env: UI_W, UI_H viewport; UI_MOBILE=1 emulates a touch phone; UI_INIT=file injects a script first
const mobile = process.env.UI_MOBILE === '1';
const page = await browser.newPage({ viewport: { width: +(process.env.UI_W || 1280), height: +(process.env.UI_H || 720) }, deviceScaleFactor: 1, hasTouch: mobile, isMobile: mobile });
if (process.env.UI_INIT) await page.addInitScript({ path: process.env.UI_INIT });
const logs = [];
page.on('console', m => { if (!/GL Driver|PCFSoft|nonIndexed/.test(m.text())) logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', e => logs.push(`[pageerror] ${e.message}\n${e.stack}`));
await page.goto(url, { waitUntil: 'load' });
let k = 0;
for (const s of steps) {
  const [cmd, ...rest] = s.split(':'); const arg = rest.join(':');
  try {
    if (cmd === 'click') await page.click(arg, { timeout: 20000 });
    else if (cmd === 'key') await page.keyboard.press(arg);
    else if (cmd === 'wait') await page.waitForTimeout(+arg);
    else if (cmd === 'shot') { k++; await page.screenshot({ path: `${out}${k}.png` }); }
    else if (cmd === 'eval') console.log('eval', JSON.stringify(await page.evaluate(arg)));
  } catch (e) { logs.push(`[step ${s}] ${e.message.split('\n').slice(0,12).join(' | ')}`); }
}
console.log(logs.slice(-25).join('\n'));
await browser.close();
