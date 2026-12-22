// Codes entered on the hidden codes screen (five quick presses on the home screen logo).
// Each run() changes the profile and returns the line shown to the player.
import { CARS } from '../data/cars.js';
import { CHAMPIONSHIPS, championshipField } from '../data/career.js';
import { settleRound } from './events.js';

const cash = n => 'Cr ' + n.toLocaleString('en-US');

export const CODES = {
  BANKROLL: { text: 'Adds Cr 5,000,000', run(p) { p.credits += 5e6; return `${cash(5e6)} added`; } },
  SHOWROOM: {
    text: 'Puts every car in your garage', run(p) {
      const missing = CARS.filter(c => !p.cars.some(o => o.id === c.id));
      const t = Date.now();
      for (const c of missing) p.cars.push({ uid: `${c.id}-${t.toString(36)}`, id: c.id, paint: null, livery: null, tune: {}, odometer: 0, bought: t });
      p.current ||= p.cars[0]?.uid;
      return missing.length ? `${missing.length} car${missing.length > 1 ? 's' : ''} added to your garage` : 'You already own every car';
    },
  },
  PAYDAY: { text: 'Career prize money ×10', toggle: p => p.codes.payday, run(p) { p.codes.payday = !p.codes.payday; return `Prize money ×10 is ${p.codes.payday ? 'on' : 'off'}`; } },
  WALKOVER: {
    text: 'Wins the next round of every season in progress', run(p) {
      const live = CHAMPIONSHIPS.filter(c => p.career[c.id] && !p.career[c.id].done);
      if (!live.length) return 'Start a season first, then enter this again';
      for (const c of live) {
        const rest = championshipField(c).map(f => f.name).sort(() => Math.random() - 0.5);
        settleRound(p, c.id, p.career[c.id].round, ['You', ...rest].map((name, i) => ({ name, pos: i + 1 })), 1);
      }
      return live.map(c => { const s = p.career[c.id]; return `${c.name}: ${s.done ? `season finished, P${s.finalPos}` : `round ${s.round} of ${c.rounds.length} won`}`; }).join('. ');
    },
  },
};

export const cleanCode = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

// returns { ok, text }; accepted codes are remembered so they can be used again with one press
export function enterCode(store, raw) {
  const key = cleanCode(raw), code = Object.hasOwn(CODES, key) ? CODES[key] : null;
  if (!code) return { ok: false, text: key ? 'Code not recognised' : 'Enter a code' };
  const p = store.profile;
  if (!p.codes.used.includes(key)) p.codes.used.push(key);
  const text = code.run(p);
  store.save();
  return { ok: true, text };
}
