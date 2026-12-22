// Game audio, all synthesised at run time. Each car has an engine voice (an AudioWorklet
// that fires combustion pulses through exhaust resonators, or an oscillator fallback),
// placed in 3D with distance, air absorption and Doppler. The driven car adds turbo,
// gearbox, tyre, surface, wind and suspension layers. Ambience follows the location,
// time of day and weather.
import { SURFACES } from '../physics/surfaces.js';
import workletSource from './engine.worklet.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const SOUND_C = 343;

// ---------------------------------------------------------------- shared buffers
function noiseBuffer(ctx, secs = 3, kind = 'white') {
  const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
  }
  return b;
}

// sparse decaying clicks: stones hitting the floor pan, raindrops on the roof
function crackleBuffer(ctx, secs, density, decayMs) {
  const sr = ctx.sampleRate, n = Math.floor(sr * secs), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
  const k = Math.exp(-1 / (sr * decayMs / 1000));
  for (let c = 0; c < secs * density; c++) {
    let p = Math.floor(Math.random() * n), a = (Math.random() ** 2) * (Math.random() < 0.5 ? -1 : 1);
    for (let j = 0; j < sr * decayMs / 200 && p < n; j++, p++) { d[p] += a * (Math.random() * 2 - 1); a *= k; }
  }
  return b;
}

// --------------------------------------------------------------- engine voices
class WorkletEngine {
  constructor(ctx, spec, seed) {
    const A = spec.audio || {};
    this.node = new AudioWorkletNode(ctx, 'engine', {
      numberOfInputs: 0, outputChannelCount: [1],
      processorOptions: { layout: spec.engine.layout, seed, pitch: clamp(2.6 / (A.pipe || 2.6), 0.7, 1.4), muffler: A.muffler, rasp: A.rasp, crackle: A.crackle },
    });
    this.p = { rpm: this.node.parameters.get('rpm'), load: this.node.parameters.get('load'), gain: this.node.parameters.get('gain'), muffle: this.node.parameters.get('muffle') };
    this.out = this.node;
  }
  set(t, rpm, load, gain, muffle) {
    this.p.rpm.setTargetAtTime(rpm, t, 0.012); this.p.load.setTargetAtTime(load, t, 0.03);
    this.p.gain.setTargetAtTime(gain, t, 0.05); this.p.muffle.setTargetAtTime(muffle, t, 0.1);
  }
  pop(n) { this.node.port.postMessage({ pop: n }); }
  dispose() { this.node.disconnect(); }
}

// Fallback for browsers without AudioWorklet: firing-frequency sawtooth plus harmonics.
class OscEngine {
  constructor(ctx, spec) {
    const cyl = { i4: 4, i5: 5, i6: 6, v6: 6, v10: 10, v10odd: 10, flat4: 4, flat6: 6, v8: 8, v8flat: 8, v12: 12, w16: 16, v4: 4, rotary: 4, rotary4: 8, diesel: 4 }[spec.engine.layout] || 4;
    this.k = cyl / 2 / 60; // firing frequency per rpm
    this.out = ctx.createGain(); this.out.gain.value = 0;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 1800; this.lp.connect(this.out);
    this.osc = [1, 0.5, 2].map((m, i) => { const o = ctx.createOscillator(); o.type = i === 1 ? 'square' : 'sawtooth'; const g = ctx.createGain(); g.gain.value = [0.5, 0.25, 0.15][i]; o.connect(g).connect(this.lp); o.start(); return { o, m }; });
  }
  set(t, rpm, load, gain, muffle) {
    const f = Math.max(8, rpm * this.k);
    for (const { o, m } of this.osc) o.frequency.setTargetAtTime(f * m, t, 0.015);
    this.lp.frequency.setTargetAtTime(600 + load * 2400 - muffle * 400, t, 0.05);
    this.out.gain.setTargetAtTime(gain * (0.15 + load * 0.2), t, 0.05);
  }
  pop() {}
  dispose() { for (const { o } of this.osc) o.stop(); this.out.disconnect(); }
}

// ----------------------------------------------------------------- per-car voice
class CarVoice {
  constructor(A, car, full) {
    const ctx = A.ctx, spec = car.v.spec;
    this.A = A; this.car = car; this.full = full; this.spec = spec;
    this.aud = spec.audio || {};
    this.panner = ctx.createPanner();
    Object.assign(this.panner, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: full ? 4 : 5, rolloffFactor: 1.1, maxDistance: 3000 });
    this.air = ctx.createBiquadFilter(); this.air.type = 'lowpass'; this.air.frequency.value = 16000;
    this.mix = ctx.createGain();
    this.mix.connect(this.air).connect(this.panner).connect(A.bus.engine);
    this.engine = A.worklet ? new WorkletEngine(ctx, spec, car.index * 17 + 3) : new OscEngine(ctx, spec);
    this.engine.out.connect(this.mix);
    this.lastGear = 1; this.lastThr = 0; this.lastY = 0; this.bovT = 0; this.alsT = 0;
    // tyres: two narrow bands give the tonal squeal, a broad band the scrub
    this.fxIn = ctx.createGain(); this.fxIn.connect(this.air);
    const tyreSrc = A.loopNoise();
    this.squeal = ctx.createGain(); this.squeal.gain.value = 0;
    this.sqA = A.filter('bandpass', 900, 22); this.sqB = A.filter('bandpass', 1400, 18);
    tyreSrc.connect(this.sqA).connect(this.squeal); tyreSrc.connect(this.sqB).connect(this.squeal);
    this.squeal.connect(this.fxIn);
    this.loose = ctx.createGain(); this.loose.gain.value = 0;
    const looseSrc = A.loopBuffer(A.stones);
    this.looseSrc = looseSrc;
    this.looseF = A.filter('bandpass', 1600, 0.6);
    looseSrc.connect(this.looseF).connect(this.loose).connect(this.fxIn);
    if (!full) return;
    // ---- driven car only
    // road roar, surface rumble
    this.road = ctx.createGain(); this.road.gain.value = 0;
    this.roadF = A.filter('lowpass', 300, 0.7);
    A.loopNoise('brown').connect(this.roadF).connect(this.road).connect(A.bus.fx);
    this.rumble = ctx.createGain(); this.rumble.gain.value = 0;
    this.rumbleF = A.filter('lowpass', 140, 1.2);
    A.loopNoise('brown').connect(this.rumbleF).connect(this.rumble).connect(A.bus.fx);
    // kerb and rumble-strip buzz
    this.kerbOsc = ctx.createOscillator(); this.kerbOsc.type = 'square'; this.kerbOsc.frequency.value = 40;
    this.kerb = ctx.createGain(); this.kerb.gain.value = 0;
    this.kerbOsc.connect(A.filter('lowpass', 220, 1)).connect(this.kerb).connect(A.bus.fx); this.kerbOsc.start();
    // wind
    this.wind = ctx.createGain(); this.wind.gain.value = 0;
    this.windF = A.filter('bandpass', 700, 0.5);
    A.loopNoise().connect(this.windF).connect(this.wind).connect(A.bus.fx);
    // gearbox and final drive whine
    this.whine = ctx.createGain(); this.whine.gain.value = 0;
    this.whineA = ctx.createOscillator(); this.whineB = ctx.createOscillator(); this.whineB.type = 'triangle';
    const wa = ctx.createGain(); wa.gain.value = 0.7; const wb = ctx.createGain(); wb.gain.value = 0.35;
    this.whineA.connect(wa).connect(this.whine); this.whineB.connect(wb).connect(this.whine);
    this.whine.connect(this.mix); this.whineA.start(); this.whineB.start();
    // turbo: shaft whistle plus spool hiss
    if (spec.engine.turbo && this.aud.turbo) {
      this.turbo = ctx.createGain(); this.turbo.gain.value = 0;
      this.turboOsc = ctx.createOscillator(); this.turboOsc.frequency.value = 3000;
      const tg = ctx.createGain(); tg.gain.value = 0.35; this.turboOsc.connect(tg).connect(this.turbo); this.turboOsc.start();
      this.turboHiss = A.filter('bandpass', 5000, 3);
      A.loopNoise().connect(this.turboHiss).connect(this.turbo);
      this.turbo.connect(this.mix);
    }
    // hybrid motor: a pure whine that follows road speed, under drive and under regeneration
    if (this.aud.electric) {
      this.motor = ctx.createGain(); this.motor.gain.value = 0;
      this.motorA = ctx.createOscillator(); this.motorA.type = 'sawtooth';
      this.motorB = ctx.createOscillator();
      const ma = ctx.createGain(); ma.gain.value = 0.3; const mb = ctx.createGain(); mb.gain.value = 0.6;
      this.motorA.connect(ma).connect(A.filter('bandpass', 2200, 1.1)).connect(this.motor);
      this.motorB.connect(mb).connect(this.motor);
      this.motor.connect(this.mix); this.motorA.start(); this.motorB.start();
    }
  }

  // write the voice state for this frame; returns its rough loudness for voice culling
  update(t, v, cam, mode, dt, active) {
    const A = this.A, spec = this.spec, aud = this.aud;
    const p = v.pos;
    this.panner.positionX.setTargetAtTime(p.x, t, 0.02); this.panner.positionY.setTargetAtTime(p.y + 0.5, t, 0.02); this.panner.positionZ.setTargetAtTime(p.z, t, 0.02);
    // relative speed along the line of sight for Doppler
    const dx = p.x - cam.x, dy = p.y - cam.y, dz = p.z - cam.z, dist = Math.hypot(dx, dy, dz) || 1;
    const inCar = this.full && (mode === 'cockpit' || mode === 'hood' || mode === 'bumper');
    let dop = 1;
    if (!inCar) {
      const vr = ((v.vel.x - A.camVel.x) * dx + (v.vel.y - A.camVel.y) * dy + (v.vel.z - A.camVel.z) * dz) / dist; // + receding
      dop = clamp(SOUND_C / (SOUND_C + vr), 0.7, 1.4);
    }
    this.air.frequency.setTargetAtTime(clamp(18000 / (1 + dist / 120), 900, 18000), t, 0.1);
    const rpm = v.dt.rpm, thr = clamp(v._throttle ?? v.input.throttle ?? 0, 0, 1);
    const on = active ? 1 : 0;
    const muffle = inCar ? (mode === 'cockpit' ? 0.5 : 0.3) : 0;
    const eGain = on * (this.full ? 1.0 : 0.9) * (0.6 + 0.4 * clamp(spec.engine.disp / 4, 0.4, 1.2));
    this.engine.set(t, rpm * dop, thr, eGain, muffle);
    const speed = Math.abs(v.speed ?? v.vel.length());
    // tyres and surface
    let squeal = 0, loose = 0, kerb = 0, rough = 0, n = 0, wet = A.wetness;
    for (const w of v.wheels) {
      if (!w.contact || w.surf < 0) continue;
      const S = SURFACES[w.surf]; if (!S) continue;
      n++;
      const sv = w.slipV || 0;
      if (!S.loose) squeal = Math.max(squeal, clamp((sv - 2.2) / 7, 0, 1) * (1 - wet * 0.75));
      else loose += S.loose * (0.4 + clamp(sv / 6, 0, 1.2));
      if (S.name === 'kerb' || S.name === 'rumble strip') kerb += 0.25;
      rough += S.rough;
    }
    loose /= 4; rough = n ? rough / n : 0;
    const sp = clamp(speed / 25, 0, 1);
    this.squeal.gain.setTargetAtTime(on * squeal * squeal * 0.5, t, 0.04);
    const sq = 760 + squeal * 420 + Math.sin(t * 13) * 30;
    this.sqA.frequency.setTargetAtTime(sq * dop, t, 0.05); this.sqB.frequency.setTargetAtTime(sq * 1.52 * dop, t, 0.05);
    this.loose.gain.setTargetAtTime(on * loose * sp * (this.full ? 0.9 : 0.6), t, 0.05);
    this.looseSrc.playbackRate.setTargetAtTime(0.6 + clamp(speed / 30, 0, 1.6), t, 0.1);
    this.looseF.frequency.setTargetAtTime(1100 + speed * 30, t, 0.1);
    if (!this.full) return eGain / (1 + dist / 6);
    // road and rumble
    const interior = inCar ? 1 : 0.55;
    this.road.gain.setTargetAtTime(on * sp * (0.12 + rough * 0.25) * interior * (1 + wet * 0.6), t, 0.08);
    this.roadF.frequency.setTargetAtTime(220 + speed * 9 + wet * 900, t, 0.1);
    this.rumble.gain.setTargetAtTime(on * sp * rough * 0.5 * interior, t, 0.08);
    this.kerb.gain.setTargetAtTime(on * clamp(kerb, 0, 1) * sp * 0.25, t, 0.03);
    this.kerbOsc.frequency.setTargetAtTime(clamp(speed / 0.75, 5, 120), t, 0.05);
    const ws = clamp(speed / 70, 0, 1.4);
    this.wind.gain.setTargetAtTime(on * ws * ws * (inCar ? 0.12 : 0.3), t, 0.15);
    this.windF.frequency.setTargetAtTime(400 + speed * 12, t, 0.2);
    // gearbox: mesh frequency rises with gear; straight-cut gears howl in every gear
    const gear = v.dt.gear;
    const cut = spec.gearbox.straightCut ? 1 : 0.25;
    const mesh = rpm / 60 * (16 + 3 * Math.max(1, gear));
    const fd = speed / (2 * Math.PI * 0.32) * 41;
    this.whineA.frequency.setTargetAtTime(Math.max(20, mesh * dop), t, 0.02);
    this.whineB.frequency.setTargetAtTime(Math.max(20, fd * dop), t, 0.05);
    this.whine.gain.setTargetAtTime(on * (aud.whine ?? 0.2) * cut * (0.35 + thr * 0.65) * clamp(speed / 15, 0, 1) * (inCar ? 0.05 : 0.025), t, 0.05);
    if (this.motor) {
      const mf = speed / (2 * Math.PI * 0.34) * 9 * 4; // wheel speed x reduction x pole pairs
      this.motorA.frequency.setTargetAtTime(Math.max(20, mf * dop), t, 0.03);
      this.motorB.frequency.setTargetAtTime(Math.max(20, mf * 2.5 * dop), t, 0.03);
      const brk = clamp(v.input.brake ?? 0, 0, 1);
      const drive = spec.hybrid ? Math.max(v.dt.electric ?? 0, thr * 0.4) : thr;
      this.motor.gain.setTargetAtTime(on * aud.electric * (drive * 0.8 + brk * 0.5) * clamp(speed / 8, 0, 1) * (inCar ? 0.05 : 0.025), t, 0.05);
    }
    // turbo
    const boost = v.dt.boost ?? 0;
    if (this.turbo) {
      this.turboOsc.frequency.setTargetAtTime((2500 + boost * 6500) * dop, t, 0.05);
      this.turbo.gain.setTargetAtTime(on * aud.turbo * boost * boost * (0.3 + thr * 0.7) * 0.05, t, 0.05);
      // lift off with boost: blow-off valve, or compressor flutter without one
      if (active && this.lastThr > 0.6 && thr < 0.2 && boost > 0.45 && t - this.bovT > 0.6) {
        this.bovT = t;
        if (aud.bov) A.burst(this.mix, { f0: 2800, f1: 700, q: 1.2, dur: 0.38, gain: aud.bov * 0.35 * boost, type: 'bandpass' });
        else A.flutter(this.mix, 0.25 * boost * aud.turbo);
      }
    }
    // anti-lag: bangs on the overrun
    if (spec.engine.turbo?.als && active && thr < 0.05 && rpm > spec.engine.idle + 1800 && t - this.alsT > 0.07 + Math.random() * 0.25) {
      this.alsT = t;
      A.bang(this.mix, 0.5 + Math.random() * 0.6);
      this.engine.pop(0.3);
    } else if (active && this.lastThr > 0.5 && thr < 0.05 && (aud.crackle || 0) > 0.3) this.engine.pop(aud.crackle * 0.2);
    // gear changes
    if (active && gear !== this.lastGear) {
      const seq = spec.gearbox.type === 'sequential';
      A.burst(this.mix, { f0: seq ? 1400 : 700, f1: seq ? 500 : 250, q: 0.8, dur: seq ? 0.05 : 0.08, gain: (seq ? 0.5 : 0.25) * (inCar ? 1 : 0.4), type: 'bandpass' });
      if (seq) A.thud(this.mix, 0.25 * (inCar ? 1 : 0.5), 90);
    }
    // suspension knocks from sharp vertical load changes
    const gy = v.gForce?.y ?? 1;
    const jolt = Math.abs(gy - this.lastY);
    if (active && jolt > 0.9 && speed > 3) A.thud(A.bus.fx, clamp((jolt - 0.9) * 0.4, 0.05, 0.6) * interior, 70 + Math.random() * 40);
    this.lastY = gy; this.lastGear = gear; this.lastThr = thr;
    return 99;
  }

  silence(t) {
    this.engine.set(t, 0, 0, 0, 0);
    for (const g of [this.squeal, this.loose, this.road, this.rumble, this.kerb, this.wind, this.whine, this.turbo, this.motor]) g?.gain.setTargetAtTime(0, t, 0.05);
  }

  dispose() {
    this.engine.dispose();
    for (const o of [this.kerbOsc, this.whineA, this.whineB, this.turboOsc, this.motorA, this.motorB]) try { o?.stop(); } catch (e) { /* stopped */ }
    this.mix.disconnect(); this.panner.disconnect(); this.fxIn.disconnect();
  }
}

// ---------------------------------------------------------------- game audio
export class GameAudio {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null; this.worklet = false; this.voices = []; this.session = null;
    this.camVel = { x: 0, y: 0, z: 0 }; this._camLast = null; this.wetness = 0;
    this.sources = [];
    const unlock = () => this.unlock();
    for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { capture: true });
  }

  // created and resumed only from a user gesture, as browsers require
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
      this.build();
    }
    if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume().catch(() => {});
  }

  async build() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    this.master.connect(comp).connect(ctx.destination);
    // echo of a tunnel: a dense reverb of its own making, opened while the listener is inside
    const secs = 2.1, ir = ctx.createBuffer(2, ctx.sampleRate * secs, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let k = 0; k < d.length; k++) { const t = k / ctx.sampleRate; lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.4 * t / secs); d[k] = lp * Math.exp(-t * 3.1) * (t < 0.012 ? t / 0.012 : 1); } }
    this.echo = ctx.createGain(); this.echo.gain.value = 0;
    const conv = ctx.createConvolver(); conv.buffer = ir; this.echo.connect(conv).connect(comp);
    this.bus = {};
    for (const k of ['engine', 'fx', 'amb', 'ui']) { this.bus[k] = ctx.createGain(); this.bus[k].connect(this.master); if (k === 'engine' || k === 'fx') this.bus[k].connect(this.echo); }
    this.white = noiseBuffer(ctx, 3); this.brown = noiseBuffer(ctx, 4, 'brown');
    this.stones = crackleBuffer(ctx, 2, 260, 6);
    this.drops = crackleBuffer(ctx, 3, 900, 3);
    this.setVolumes(this.settings.volume);
    this.buildAmbience();
    try {
      const url = URL.createObjectURL(new Blob([workletSource], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(url);
      this.worklet = true;
    } catch (e) {
      try { await ctx.audioWorklet.addModule(new URL('engine-worklet.js', location.href).href); this.worklet = true; } catch (e2) { this.worklet = false; }
    }
    this.built = true;
    if (this.session) this.attach(this.session);
  }

  setVolumes(v) {
    if (!this.ctx || !v) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(v.master * 0.9, t, 0.05);
    this.bus.engine.gain.setTargetAtTime(v.engine * 0.8, t, 0.05);
    this.bus.fx.gain.setTargetAtTime(v.effects, t, 0.05);
    this.bus.amb.gain.setTargetAtTime(v.ambience * 0.8, t, 0.05);
    this.bus.ui.gain.setTargetAtTime(Math.min(1, v.effects + 0.3) * 0.5, t, 0.05);
  }

  // ---- building blocks
  filter(type, f, q) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  loopBuffer(buf) {
    const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    s.start(0, Math.random() * buf.duration); this.sources.push(s); return s;
  }
  loopNoise(kind) { return this.loopBuffer(kind === 'brown' ? this.brown : this.white); }

  // one-shot filtered noise with a frequency sweep
  burst(dest, { f0, f1, q, dur, gain, type = 'bandpass', delay = 0 }) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.white;
    const f = this.filter(type, f0, q); f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.01, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 2, dur + 0.05);
  }
  thud(dest, gain, f = 80) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f * 1.6, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + 0.12);
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.16);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 0.2);
    this.burst(dest, { f0: 400, f1: 120, q: 0.7, dur: 0.1, gain: gain * 0.6, type: 'lowpass' });
  }
  bang(dest, gain) {
    this.burst(dest, { f0: 2200, f1: 180, q: 0.6, dur: 0.09, gain: gain * 0.9, type: 'lowpass' });
    this.thud(dest, gain * 0.5, 60);
  }
  flutter(dest, gain) {
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.white;
    const f = this.filter('bandpass', 1400, 1.5);
    const g = c.createGain(); g.gain.value = 0;
    const lfo = c.createOscillator(); lfo.frequency.setValueAtTime(28, t); lfo.frequency.linearRampToValueAtTime(14, t + 0.4);
    const lg = c.createGain(); lg.gain.setValueAtTime(gain, t); lg.gain.exponentialRampToValueAtTime(0.0005, t + 0.45);
    lfo.connect(lg).connect(g.gain);
    s.connect(f).connect(g).connect(dest);
    s.start(t, Math.random() * 2, 0.5); lfo.start(t); lfo.stop(t + 0.5);
  }
  beep(f, dur, gain = 0.25, delay = 0) {
    if (!this.ready()) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.005); g.gain.setValueAtTime(gain, t + dur - 0.02); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(this.bus.ui); o.start(t); o.stop(t + dur + 0.02);
  }
  ui(kind) {
    if (!this.ready()) return;
    if (kind === 'move') this.burst(this.bus.ui, { f0: 5200, f1: 3800, q: 2, dur: 0.025, gain: 0.08 });
    else if (kind === 'back') this.burst(this.bus.ui, { f0: 1800, f1: 900, q: 2, dur: 0.05, gain: 0.12 });
    else this.burst(this.bus.ui, { f0: 2600, f1: 1500, q: 2.5, dur: 0.045, gain: 0.16 });
  }
  ready() { return this.ctx && this.built && this.ctx.state === 'running'; }

  // ---- ambience beds: crowd, forest wind, rain, roof drumming
  buildAmbience() {
    const A = this, ctx = this.ctx;
    const bed = (src, filt, gain = 0) => { const g = ctx.createGain(); g.gain.value = gain; src.connect(filt).connect(g).connect(A.bus.amb); return g; };
    this.amb = {
      crowd: bed(this.loopNoise(), this.filter('bandpass', 900, 0.9)),
      wind: bed(this.loopNoise('brown'), this.filter('lowpass', 420, 0.6)),
      trees: bed(this.loopNoise(), this.filter('bandpass', 2400, 0.5)),
      rain: bed(this.loopNoise(), this.filter('highpass', 1600, 0.4)),
      roof: bed(this.loopBuffer(this.drops), this.filter('bandpass', 2200, 0.8)),
    };
    this.birdT = 2; this.cricketT = 0; this.thunders = [];
  }

  chirp(x, gain) {
    const c = this.ctx, t = c.currentTime;
    const p = c.createStereoPanner(); p.pan.value = x; p.connect(this.bus.amb);
    const base = 2600 + Math.random() * 2400, notes = 2 + Math.floor(Math.random() * 5), step = 0.07 + Math.random() * 0.08;
    for (let i = 0; i < notes; i++) {
      const o = c.createOscillator(), g = c.createGain(), t0 = t + i * step, f = base * (1 + (Math.random() - 0.5) * 0.25);
      o.frequency.setValueAtTime(f, t0); o.frequency.exponentialRampToValueAtTime(f * (0.7 + Math.random() * 0.6), t0 + step * 0.7);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(gain, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t0 + step * 0.8);
      o.connect(g).connect(p); o.start(t0); o.stop(t0 + step);
    }
  }
  crickets(gain) {
    const c = this.ctx, t = c.currentTime;
    const p = c.createStereoPanner(); p.pan.value = Math.random() * 2 - 1; p.connect(this.bus.amb);
    const o = c.createOscillator(); o.frequency.value = 4300 + Math.random() * 700;
    const g = c.createGain(); g.gain.value = 0;
    for (let i = 0; i < 6; i++) { const t0 = t + i * 0.05; g.gain.setValueAtTime(gain, t0); g.gain.setValueAtTime(0, t0 + 0.025); }
    o.connect(g).connect(p); o.start(t); o.stop(t + 0.32);
  }
  thunder(power, delay) {
    const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.brown; s.loop = true;
    const f = this.filter('lowpass', 900 * power, 0.5); f.frequency.setValueAtTime(900 * power, t); f.frequency.exponentialRampToValueAtTime(110, t + 3);
    const g = c.createGain(); g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(power * 1.6, t + 0.08);
    let tt = t + 0.1;
    for (let i = 0; i < 6; i++) { tt += 0.2 + Math.random() * 0.6; g.gain.linearRampToValueAtTime(power * (0.4 + Math.random() * 0.9) * (1 - i / 7), tt); }
    g.gain.exponentialRampToValueAtTime(0.0005, tt + 2.5);
    s.connect(f).connect(g).connect(this.bus.amb);
    s.start(t, Math.random() * 3); s.stop(tt + 2.6);
  }

  // ---------------------------------------------------------------- session
  attach(session) {
    this.detach();
    this.session = session;
    if (!this.built) return;
    session.cars.forEach((c, i) => { c.index = i; });
    this.voices = session.cars.map((c, i) => new CarVoice(this, c, i === 0));
    this.crowdAt = session.track.venue ? session.track.pointAt(0, -30, {}) : null;
    this._camLast = null;
    this.paused = false;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  detach() {
    for (const v of this.voices) v.dispose();
    this.voices = [];
    this.session = null;
    if (this.amb) { const t = this.ctx.currentTime; for (const g of Object.values(this.amb)) g.gain.setTargetAtTime(0, t, 0.3); }
  }

  pause(p) {
    this.paused = p;
    if (!this.ctx) return;
    if (p) this.ctx.suspend().catch(() => {}); else this.ctx.resume().catch(() => {});
  }

  onEvent(e) {
    if (!this.ready() || !this.session) return;
    switch (e.type) {
      case 'light': this.beep(520, 0.14, 0.16); break;
      case 'count': this.beep(this.session.mode === 'rally' ? 660 : 520, 0.14, 0.18); break;
      case 'go': this.beep(this.session.mode === 'rally' ? 1320 : 1040, 0.5, 0.2); if (this.crowdAt) this.swell(0.5, 4); break;
      case 'jumpstart': this.beep(180, 0.5, 0.22); break;
      case 'finish': if (this.crowdAt) this.swell(0.8, 6); break;
      case 'thunder': this.thunder(e.power ?? 0.7, e.delay ?? 2); break;
      case 'impact': {
        const s = clamp(e.strength / 14, 0.05, 1);
        const v = this.voices[0];
        const dest = e.player && v ? v.fxIn : this.positional(e.x, e.y, e.z);
        if (e.kind === 'ground') this.thud(dest, s * 0.8, 55);
        else {
          this.thud(dest, s, 70);
          this.burst(dest, { f0: 3200, f1: 900, q: 3, dur: 0.12 + s * 0.3, gain: s * 0.5 });
          if (e.kind === 'car' || e.kind === 'barrier') this.burst(dest, { f0: 5200, f1: 2600, q: 6, dur: 0.2 + s * 0.4, gain: s * 0.25, delay: 0.02 });
        }
        if (e.kind === 'tyres' || e.kind === 'soft') this.burst(dest, { f0: 300, f1: 90, q: 0.7, dur: 0.25, gain: s * 0.8, type: 'lowpass' });
        break;
      }
      default: break;
    }
  }

  swell(gain, dur) { this._swell = { t0: this.ctx.currentTime, dur, gain }; }

  positional(x, y, z) {
    const c = this.ctx, p = c.createPanner();
    Object.assign(p, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 5, rolloffFactor: 1.2 });
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    p.connect(this.bus.fx);
    setTimeout(() => p.disconnect(), 1500);
    return p;
  }

  update(dt, session, replay) {
    if (!this.ready() || !this.session || this.session !== session || !this.voices.length) return;
    const c = this.ctx, t = c.currentTime, L = c.listener;
    const cam = session.camera, cp = cam.position;
    if (!Number.isFinite(cp.x + cp.y + cp.z)) return;
    // listener follows the camera
    if (this._camLast && dt > 0) {
      const k = Math.min(1, dt * 6);
      this.camVel.x += ((cp.x - this._camLast.x) / dt - this.camVel.x) * k;
      this.camVel.y += ((cp.y - this._camLast.y) / dt - this.camVel.y) * k;
      this.camVel.z += ((cp.z - this._camLast.z) / dt - this.camVel.z) * k;
      this._camLast.copy(cp);
    } else this._camLast = cp.clone();
    const e = cam.matrixWorld.elements;
    if (L.positionX) {
      L.positionX.setTargetAtTime(cp.x, t, 0.02); L.positionY.setTargetAtTime(cp.y, t, 0.02); L.positionZ.setTargetAtTime(cp.z, t, 0.02);
      L.forwardX.setTargetAtTime(-e[8], t, 0.02); L.forwardY.setTargetAtTime(-e[9], t, 0.02); L.forwardZ.setTargetAtTime(-e[10], t, 0.02);
      L.upX.setTargetAtTime(e[4], t, 0.02); L.upY.setTargetAtTime(e[5], t, 0.02); L.upZ.setTargetAtTime(e[6], t, 0.02);
    } else { L.setPosition(cp.x, cp.y, cp.z); L.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]); }
    const env = session.env;
    this.wetness = env.wetness || 0;
    const mode = session.rig.mode;
    const playing = replay ? replay.playing && Math.abs(replay.speed - 1) < 0.6 : true;
    const live = !replay && (session.phase !== 'loading');
    const loud = [];
    this.voices.forEach((voice, i) => {
      const v = replay ? replay.proxies[i] : session.cars[i].v;
      const d = Math.hypot(v.pos.x - cp.x, v.pos.z - cp.z);
      loud.push([i, d]);
      voice._v = v;
    });
    // keep the driven car plus the five nearest opponents audible
    loud.sort((a, b) => a[1] - b[1]);
    const keep = new Set([0, ...loud.filter(([i]) => i !== 0).slice(0, 5).map(([i]) => i)]);
    for (const [i, d] of loud) {
      const voice = this.voices[i];
      if (!keep.has(i) || d > 900 || !playing) { voice.silence(t); continue; }
      voice.update(t, voice._v, cp, i === (replay?.target ?? 0) ? mode : 'chase', dt, (live || replay) && playing);
    }
    // ambience
    const inCar = mode === 'cockpit' || mode === 'hood' || mode === 'bumper';
    const rain = env.rainAmt || 0, night = env.night || 0, isRally = session.track.kind !== 'circuit';
    const windy = (env.cur?.wind ?? (rain > 0.5 ? 0.8 : 0.3));
    let crowd = 0;
    if (this.crowdAt) {
      const dd = Math.hypot(cp.x - this.crowdAt.x, cp.z - this.crowdAt.z);
      crowd = 0.18 / (1 + dd / 120) * (1 - night * 0.6);
      if (this._swell) { const k = (t - this._swell.t0) / this._swell.dur; if (k > 1) this._swell = null; else crowd += this._swell.gain * Math.sin(Math.PI * Math.min(1, k * 1.5)) * 0.6 / (1 + dd / 200); }
    }
    const cover = session.loc?.world?.cover || 0;
    this.echo.gain.setTargetAtTime(cover * 0.5 * (this.settings.volume.master ?? 1) * (inCar ? 0.6 : 1), t, 0.12);
    const A = this.amb, inside = (inCar ? 0.45 : 1) * (1 - cover);
    A.crowd.gain.setTargetAtTime(crowd * inside, t, 0.3);
    A.wind.gain.setTargetAtTime((0.05 + windy * 0.12) * inside, t, 0.5);
    A.trees.gain.setTargetAtTime(isRally ? (0.02 + windy * 0.05) * inside : 0.008, t, 0.5);
    A.rain.gain.setTargetAtTime(rain * (inCar ? 0.08 : 0.22) * (1 - cover), t, 0.5);
    A.roof.gain.setTargetAtTime(inCar ? rain * 0.5 * (1 - cover) : 0, t, 0.3);
    // birds by day, crickets at night, off the circuit's crowd
    this.birdT -= dt; this.cricketT -= dt;
    if (this.birdT < 0) { this.birdT = 1.5 + Math.random() * (isRally ? 5 : 12); if (night < 0.4 && rain < 0.3) this.chirp(Math.random() * 2 - 1, (isRally ? 0.05 : 0.025) * inside); }
    if (this.cricketT < 0) { this.cricketT = 0.4 + Math.random() * 1.6; if (night > 0.6 && rain < 0.2) this.crickets(0.02 * inside); }
  }
}
