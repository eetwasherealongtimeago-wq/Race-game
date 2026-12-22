// Renders engine sweeps offline in the browser to WAV: node tools/engine-render.mjs <outDir> [carId ...]
import { createRequire } from 'module';
import fs from 'fs';
import { CARS } from '../src/data/cars.js';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const [out, ...ids] = process.argv.slice(2);
const cars = ids.length ? CARS.filter(c => ids.includes(c.id)) : CARS;
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
page.on('pageerror', e => console.log('pageerror', e.message));
await page.goto('http://localhost:8123/index.html?norender=1');
for (const car of cars) {
  const r = await page.evaluate(async ({ layout, audio, idle, limiter }) => {
    const sr = 44100, secs = 9;
    const ctx = new OfflineAudioContext(1, sr * secs, sr);
    await ctx.audioWorklet.addModule('/engine-worklet.js');
    const n = new AudioWorkletNode(ctx, 'engine', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { layout, seed: 7, pitch: Math.min(1.4, Math.max(0.7, 2.6 / (audio.pipe || 2.6))), muffler: audio.muffler, rasp: audio.rasp, crackle: audio.crackle } });
    const P = k => n.parameters.get(k);
    P('gain').setValueAtTime(1, 0);
    P('rpm').setValueAtTime(idle, 0); P('rpm').setValueAtTime(idle, 1.2); P('rpm').linearRampToValueAtTime(limiter * 0.97, 5.5);
    P('load').setValueAtTime(0.05, 0); P('load').setValueAtTime(1, 1.2); P('load').setValueAtTime(0, 5.5);
    P('rpm').linearRampToValueAtTime(idle + 300, 8.5);
    n.connect(ctx.destination);
    const buf = await ctx.startRendering();
    const d = buf.getChannelData(0);
    let peak = 0, sum = 0, nan = 0;
    for (const x of d) { if (Number.isNaN(x)) nan++; peak = Math.max(peak, Math.abs(x)); sum += x * x; }
    const pcm = new Int16Array(d.length);
    for (let i = 0; i < d.length; i++) pcm[i] = Math.max(-1, Math.min(1, d[i] || 0)) * 32767;
    const bytes = new Uint8Array(pcm.buffer); let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return { peak, rms: Math.sqrt(sum / d.length), nan, b64: btoa(s), sr };
  }, { layout: car.engine.layout, audio: car.audio || {}, idle: car.engine.idle, limiter: car.engine.limiter });
  const pcm = Buffer.from(r.b64, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(r.sr, 24); h.writeUInt32LE(r.sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(`${out}/${car.id}.wav`, Buffer.concat([h, pcm]));
  console.log(car.id.padEnd(14), car.engine.layout.padEnd(7), 'peak', r.peak.toFixed(3), 'rms', r.rms.toFixed(3), r.nan ? 'NaN ' + r.nan : '');
}
await browser.close();
