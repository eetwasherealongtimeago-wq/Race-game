// Controller rumble and phone vibration from what the car is doing: surface texture and
// kerbs on the light motor, impacts, gear changes and tyre slip on the heavy one.
import { SURFACES } from '../physics/surfaces.js';
import { clamp } from '../world/noise.js';

export class Haptics {
  constructor(input) {
    this.input = input;
    this.kick = 0; this.lastGear = null; this.onKerb = false;
  }

  impact(e) {
    if (!e.player) return;
    const k = clamp(e.strength / 8, 0.15, 1);
    this.kick = Math.max(this.kick, k);
    this.input.buzz(25 + 70 * k);
  }

  update(dt, v, running) {
    if (!running || !v) { this.lastGear = null; return; }
    let rough = 0, kerb = 0, slip = 0, n = 0;
    for (const w of v.wheels) {
      if (!w.contact || w.surf < 0) continue;
      const S = SURFACES[w.surf];
      if (!S) continue;
      n++;
      rough += S.rough || 0;
      if (S.name === 'kerb' || S.name === 'rumble strip') kerb += 0.25;
      slip = Math.max(slip, clamp(((w.slipV || 0) - 2.5) / 8, 0, 1));
    }
    rough = n ? rough / n : 0;
    const sp = clamp(Math.abs(v.speed ?? 0) / 30, 0, 1);
    const gear = v.dt.gear;
    if (this.lastGear !== null && gear !== this.lastGear) this.kick = Math.max(this.kick, 0.3);
    this.lastGear = gear;
    this.kick = Math.max(0, this.kick - dt * 5);
    const limiter = v.dt.cut > 0 ? 0.2 : 0;
    const strong = this.kick + slip * 0.35 * sp + kerb * 0.45 * sp;
    const weak = rough * 0.3 * sp + kerb * 0.7 * sp + limiter + slip * 0.2;
    this.input.rumble(strong, weak);
    if (kerb > 0 && sp > 0.3) { if (!this.onKerb) this.input.buzz(20); this.onKerb = true; } else if (kerb === 0) this.onKerb = false;
  }
}
