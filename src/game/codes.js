// Codes for the hidden screen. The way in is a free drive on the circuit at night in fog:
// stop on the start line facing the wrong way and look back five times (CodeSpot).
// Each visit takes one code, and each code works once a day. Rewards are small.
export const CODES = {
  BANKROLL: { text: 'Cr 15,000', run(p) { p.credits += 15000; return 'Cr 15,000 added'; } },
  SHOWROOM: { text: '10% off your next car', run(p) { p.codes.carOff = 0.1; return '10% off the next car you buy'; } },
  TOOLBOX: { text: '20% off your next upgrade part', run(p) { p.codes.partOff = 0.2; return '20% off the next part you buy'; } },
  PAYDAY: { text: '20% more prize money for three career rounds', run(p) { p.codes.rounds = 3; return '20% more prize money for your next three career rounds'; } },
  WALKOVER: { text: 'Pole position in your next career race', run(p) { p.codes.pole = true; return 'You start your next career race on the circuit from pole'; } },
};
const DAY = 24 * 3600e3;

export const cleanCode = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
// milliseconds until a code can be used again (0 = now)
export const codeWait = (p, key, now = Date.now()) => Math.max(0, (p.codes.last?.[key] || 0) + DAY - now);
export const waitText = ms => { const h = Math.ceil(ms / 3600e3); return h > 1 ? `in ${h} hours` : 'within the hour'; };

// returns { ok, text }
export function enterCode(store, raw) {
  const key = cleanCode(raw), code = Object.hasOwn(CODES, key) ? CODES[key] : null;
  if (!code) return { ok: false, text: key ? 'Code not recognised' : 'Enter a code' };
  const p = store.profile, wait = codeWait(p, key);
  if (wait) return { ok: false, text: `Already used. Available again ${waitText(wait)}` };
  (p.codes.last ||= {})[key] = Date.now();
  if (!p.codes.used.includes(key)) p.codes.used.push(key);
  const text = code.run(p);
  store.save();
  return { ok: true, text };
}

// prices with a discount code applied
export const carPrice = (p, price) => Math.round(price * (1 - (p.codes?.carOff || 0)));
export const partCost = (p, price) => Math.round(price * (1 - (p.codes?.partOff || 0)));

// Watches a free drive for the way in. Returns true once when it is found.
export class CodeSpot {
  constructor(cfg) { this.on = cfg.mode === 'free' && cfg.location === 'circuit' && cfg.time === 'night' && cfg.weather === 'fog'; this.n = 0; }
  update(car, track, looking) {
    if (!this.on) return false;
    const looked = looking && !this.was; this.was = looking;
    const L = track.length, s = ((car.s % L) + L) % L, i = track.sampleAt(s), f = car.v.fwd;
    const onLine = Math.min(s, L - s) < 8 && Math.abs(car.d) < track.w[i] + 1;
    const wrongWay = f.x * track.tx[i] + f.z * track.tz[i] < -0.9;
    if (!onLine || !wrongWay || car.v.speed > 0.6) { this.n = 0; return false; }
    if (looked && ++this.n >= 5) { this.on = false; return true; }
    return false;
  }
}
