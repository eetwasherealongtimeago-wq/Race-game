// Engine sound synthesis, one processor per car. Combustion pulses are fired at each
// cylinder's firing angle in the 720-degree cycle, shaped by load, and passed through
// exhaust and intake resonators. Uneven firing orders, cylinder-to-cylinder variation
// and overrun pops give each layout its character.
const TAU = Math.PI * 2;

// firing angles (degrees in a 720 cycle) and per-cylinder exhaust gains by layout
const LAYOUTS = {
  i4: { fire: [0, 180, 360, 540], gain: [1, 0.94, 0.98, 0.92], res: [[140, 6, 1], [420, 4, 0.55], [1350, 3, 0.25]], noise: 0.25, intake: 0.5 },
  i5: { fire: [0, 144, 288, 432, 576], gain: [1, 0.9, 0.97, 0.93, 0.88], res: [[120, 6, 1], [380, 4, 0.6], [1150, 3, 0.3]], noise: 0.22, intake: 0.45 },
  flat4: { fire: [0, 180, 360, 540], gain: [1, 0.68, 0.95, 0.72], jitter: 0.05, res: [[95, 5, 1], [300, 4, 0.5], [900, 3, 0.2]], noise: 0.3, intake: 0.35 }, // unequal headers
  i6: { fire: [0, 120, 240, 360, 480, 600], gain: [1, 0.95, 0.98, 0.94, 0.97, 0.95], res: [[150, 6, 1], [450, 4, 0.7], [1400, 3, 0.35]], noise: 0.18, intake: 0.55 },
  v6: { fire: [0, 120, 240, 360, 480, 600], gain: [1, 0.8, 0.96, 0.84, 0.98, 0.79], jitter: 0.012, res: [[130, 5, 1], [410, 4, 0.6], [1250, 3, 0.3]], noise: 0.22, intake: 0.55 },
  // ten even pulses: a hard, high howl. The odd-firing version pairs them up into a flat, heavy beat
  v10: { fire: Array.from({ length: 10 }, (_, i) => i * 72), gain: [1, 0.92, 0.97, 0.9, 0.98, 0.93, 0.96, 0.91, 0.99, 0.92], res: [[185, 6, 1], [560, 4, 0.7], [1700, 3, 0.45]], noise: 0.18, intake: 0.7 },
  v10odd: { fire: [0, 54, 144, 198, 288, 342, 432, 486, 576, 630], gain: [1, 0.72, 0.95, 0.75, 0.98, 0.7, 0.94, 0.76, 0.97, 0.73], jitter: 0.02, res: [[90, 5, 1], [270, 4, 0.6], [820, 3, 0.25]], noise: 0.28, intake: 0.4 },
  flat6: { fire: [0, 120, 240, 360, 480, 600], gain: [1, 0.92, 0.97, 0.9, 0.95, 0.93], res: [[160, 6, 1], [520, 4, 0.6], [1600, 3, 0.35]], noise: 0.2, intake: 0.6 },
  v8: { fire: [0, 90, 270, 360, 450, 540, 630, 180], gain: [1, 0.75, 0.95, 0.7, 1, 0.8, 0.9, 0.72], jitter: 0.03, res: [[85, 5, 1], [260, 4, 0.6], [780, 3, 0.25]], noise: 0.3, intake: 0.4 }, // cross-plane lope
  v12: { fire: [0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 600, 660], gain: [1, 0.95, 0.97, 0.94, 0.98, 0.96, 1, 0.95, 0.97, 0.94, 0.98, 0.96], res: [[210, 6, 1], [640, 4, 0.7], [1900, 3, 0.45]], noise: 0.15, intake: 0.7 },
  v4: { fire: [0, 180, 360, 540], gain: [1, 0.85, 0.95, 0.8], res: [[170, 6, 1], [560, 4, 0.7], [1700, 3, 0.4]], noise: 0.2, intake: 0.6 },
  rotary: { fire: [0, 360, 180, 540], gain: [1, 1, 0.9, 0.9], rotary: true, res: [[190, 4, 1], [600, 3, 0.8], [2100, 3, 0.5]], noise: 0.35, intake: 0.5 },
  // flat-plane V8: even firing alternating banks, a harder, higher-pitched note than the cross-plane lope
  v8flat: { fire: [0, 90, 180, 270, 360, 450, 540, 630], gain: [1, 0.9, 0.97, 0.88, 1, 0.91, 0.96, 0.89], res: [[150, 5, 1], [470, 4, 0.65], [1450, 3, 0.4]], noise: 0.22, intake: 0.5 },
  // W16: sixteen even pulses through four turbos, a dense, smooth roar
  w16: { fire: Array.from({ length: 16 }, (_, i) => i * 45), gain: [1, 0.96, 0.92, 0.97, 0.94, 0.99, 0.93, 0.95, 1, 0.95, 0.93, 0.98, 0.94, 0.97, 0.92, 0.96], res: [[95, 5, 1], [290, 4, 0.6], [880, 3, 0.25]], noise: 0.22, intake: 0.45 },
  // four rotors: eight combustion events per two shaft turns
  rotary4: { fire: [0, 180, 360, 540, 90, 270, 450, 630], gain: [1, 0.97, 0.94, 0.98, 0.95, 1, 0.93, 0.96], rotary: true, res: [[230, 4, 1], [720, 3, 0.85], [2400, 3, 0.55]], noise: 0.32, intake: 0.55 },
  diesel: { fire: [0, 180, 360, 540, 90, 270], gain: [1, 0.9, 0.95, 0.88, 0.6, 0.6], res: [[110, 5, 1], [340, 4, 0.6], [2600, 4, 0.5]], noise: 0.45, intake: 0.3, knock: 1 },
};

class Biquad {
  constructor() { this.b0 = 0; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.x1 = 0; this.x2 = 0; this.y1 = 0; this.y2 = 0; }
  bandpass(f, q, sr) {
    const w = TAU * Math.min(f, sr * 0.45) / sr, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a;
    this.b0 = a / n; this.b1 = 0; this.b2 = -a / n; this.a1 = -2 * c / n; this.a2 = (1 - a) / n;
  }
  lowpass(f, q, sr) {
    const w = TAU * Math.min(f, sr * 0.45) / sr, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a;
    this.b0 = (1 - c) / 2 / n; this.b1 = (1 - c) / n; this.b2 = this.b0; this.a1 = -2 * c / n; this.a2 = (1 - a) / n;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 900, minValue: 0, maxValue: 20000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gain', defaultValue: 0, minValue: 0, maxValue: 4, automationRate: 'k-rate' },
      { name: 'muffle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor(opt) {
    super();
    const o = opt.processorOptions || {};
    const L = LAYOUTS[o.layout] || LAYOUTS.i4;
    this.L = L;
    this.fire = L.fire.map(d => d / 720);
    this.order = this.fire.map((f, i) => i).sort((a, b) => this.fire[a] - this.fire[b]);
    this.phase = 0;
    this.next = 0;
    this.env = 0; this.envB = 0;
    this.seed = (o.seed || 1) * 9301 + 49297;
    const sr = sampleRate;
    const pitch = o.pitch || 1; // car-specific exhaust size
    this.crackle = o.crackle ?? 0.3;
    this.rasp = o.rasp ?? 0.5;
    this.res = L.res.map(([f, q, g]) => { const b = new Biquad(); b.bandpass(f * pitch, q, sr); return { b, g, f: f * pitch, q }; });
    this.intakeBp = new Biquad(); this.intakeBp.bandpass(2400 * pitch, 1.4, sr);
    this.body = new Biquad(); this.body.lowpass(o.muffler ? o.muffler * 1.3 : 4200, 0.7, sr);
    this.raspBp = new Biquad(); this.raspBp.bandpass(3200 * pitch, 2.5, sr);
    this.muff = new Biquad(); this.muff.lowpass(9000, 0.7, sr);
    this.lastMuffle = -1;
    this.dc = 0;
    this.pop = 0;
    this.lastRpm = 900;
    this.limiterGate = 1;
    this.port.onmessage = e => { if (e.data.pop) this.pop = Math.max(this.pop, e.data.pop); };
  }

  rand() { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }

  process(inputs, outputs, params) {
    const out = outputs[0][0];
    if (!out) return true;
    const sr = sampleRate;
    const rpm = Math.max(0, params.rpm[0]), load = params.load[0], gain = params.gain[0], muffle = params.muffle[0];
    if (gain < 1e-4 && this.env < 1e-4) { out.fill(0); return true; }
    if (Math.abs(muffle - this.lastMuffle) > 0.02) { this.muff.lowpass(9000 - muffle * 7600, 0.7, sr); this.lastMuffle = muffle; }
    const L = this.L;
    // retune resonators slightly with engine speed (hotter gas, shorter pulses)
    const shift = 0.9 + Math.min(1, rpm / 9000) * 0.25;
    for (const r of this.res) r.b.bandpass(r.f * shift, r.q, sr);
    const cyc = rpm / 120; // cycles per second (720 degrees)
    const dPhase = cyc / sr;
    const decay = Math.exp(-1 / (sr * (0.0009 + 0.0035 / (1 + rpm / 2500)))); // pulse length shrinks with rpm
    const decayB = Math.exp(-1 / (sr * 0.012));
    const amp = 0.25 + 0.75 * load;
    const n = this.fire.length;
    for (let i = 0; i < out.length; i++) {
      this.phase += dPhase;
      if (this.phase >= 1) { this.phase -= 1; this.next = 0; }
      // fire any cylinder whose angle we have passed this sample
      while (this.next < n && this.phase >= this.fire[this.order[this.next]]) {
        const c = this.order[this.next++];
        const jit = L.jitter ? 1 + (this.rand() - 0.5) * L.jitter * 4 : 1;
        let e = L.gain[c] * amp * jit * (0.85 + this.rand() * 0.3);
        if (L.knock) e *= 1 + 0.5 * (1 - load);
        this.env += e;
        this.envB += e * 0.5;
        // overrun: occasional pops from unburnt fuel
        if (load < 0.05 && rpm > 2500 && this.rand() < this.crackle * 0.02 + this.pop * 0.25) this.envB += 2.2 + this.rand() * 2;
      }
      if (this.pop > 0) this.pop *= 0.99995;
      this.env *= decay; this.envB *= decayB;
      const nz = this.rand() * 2 - 1;
      const x = this.env * (1 + L.noise * 0.7 * nz) + this.envB * nz * 0.6;
      let y = 0;
      for (const r of this.res) y += r.b.run(x) * r.g;
      // rotary: buzzy, brighter
      if (L.rotary) y += x * 0.25;
      // intake roar, rises with rpm and load
      const intake = this.intakeBp.run(nz) * L.intake * load * Math.min(1, rpm / 7000) * 0.6;
      const rasp = this.raspBp.run(x * nz) * this.rasp * (0.3 + load) * Math.min(1, rpm / 5000);
      let s = this.body.run(y * 1.4 + intake + rasp * 0.8);
      s = this.muff.run(s);
      // gentle saturation
      s = Math.tanh(s * 1.6) * 0.62;
      this.dc += (s - this.dc) * 0.0005;
      out[i] = (s - this.dc) * gain;
    }
    for (let ch = 1; ch < outputs[0].length; ch++) outputs[0][ch].set(out);
    return true;
  }
}

registerProcessor('engine', EngineProcessor);
