// Two sets of codes. CODES give small rewards and are entered on the codes screen, opened by
// tapping the logo five times. CHEATS give large ones and have their own screen, reached from a
// free drive on the circuit at night in fog: stop on the start line facing the wrong way and
// look back five times (CodeSpot). That screen takes one cheat per visit.
// OWNER codes work only for the person the page belongs to, which the page asks Claude about
// (store.owner), as often as they like, on the codes screen.
// Every other code and cheat works once a day. `run` returns null when it would change nothing: it is
// then not used up, and `none` says why.
import { CARS, CAR_BY_ID } from '../data/cars.js';
import { carRecord } from './store.js';
import { partsFor, ownsPart, addPart, partLock, LEVELS } from '../data/upgrades.js';

const cr = n => `Cr ${n.toLocaleString('en-GB')}`;
const morePrize = (p, n) => { p.codes.rounds = (p.codes.rounds || 0) + n; return `20% more prize money for your next ${p.codes.rounds} career rounds`; };

export const CODES = {
  BANKROLL: { text: 'Cr 15,000', run(p) { p.credits += 15000; return 'Cr 15,000 added'; } },
  SHOWROOM: { text: '10% off your next car', none: 'You already have a car discount waiting', run(p) { if (p.codes.carOff >= 0.1) return null; p.codes.carOff = 0.1; return '10% off the next car you buy'; } },
  TOOLBOX: { text: '20% off your next upgrade part', none: 'You already have a parts discount waiting', run(p) { if (p.codes.partOff >= 0.2) return null; p.codes.partOff = 0.2; return '20% off the next part you buy'; } },
  PAYDAY: { text: '20% more prize money for three career rounds', run: p => morePrize(p, 3) },
  WALKOVER: { text: 'Pole position in your next career race', none: 'You already have pole position waiting', run(p) { if (p.codes.pole) return null; p.codes.pole = true; return 'You start your next career race on the circuit from pole'; } },
  WHEELSPIN: { text: 'One spin of the prize wheel', wheel: true },
};
export const CHEATS = {
  GOLDRESERVE: { text: 'Cr 500,000', run(p) { p.credits += 500000; return 'Cr 500,000 added'; } },
  CARTEBLANCHE: { text: 'Your next car is free', none: 'Your next car is already free', run(p) { if (p.codes.carOff >= 1) return null; p.codes.carOff = 1; return 'The next car you buy is free'; } },
  FULLWORKS: { text: 'Every upgrade part for your current car', none: p => (p.cars.length ? 'Your current car already has every part' : 'You need a car first'), run: everyPart },
  DOUBLEUP: { text: 'Double prize money for ten career rounds', run(p) { p.codes.double = (p.codes.double || 0) + 10; return `Double prize money for your next ${p.codes.double} career rounds`; } },
  RESTOCK: { text: 'Makes every normal code ready again', none: 'Every normal code is ready already', run(p) { const L = Object.keys(CODES).filter(k => codeWait(p, k)); if (!L.length) return null; for (const k of L) delete p.codes.last[k]; return 'Every normal code is ready again'; } },
};
const count = (n, one, many) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;
export const OWNER = {
  FULLBANK: { text: 'Cr 10,000,000', run(p) { p.credits += 1e7; return 'Cr 10,000,000 added'; } },
  WHOLEGARAGE: { text: 'Every car you do not own yet', none: 'You own every car already', run(p) {
    const L = CARS.filter(c => !p.cars.some(o => o.id === c.id)); if (!L.length) return null;
    for (const c of L) p.cars.push(carRecord(c.id)); p.current ||= p.cars[0].uid;
    return `${count(L.length, 'car', 'cars')} added to your garage`; } },
  EVERYBOLT: { text: 'Every upgrade part for every car you own', none: p => (p.cars.length ? 'All your cars have every part already' : 'You need a car first'), run(p) { const n = p.cars.reduce((a, rec) => a + allParts(rec), 0); return n ? `${count(n, 'part', 'parts')} added. Fit them free in Upgrades` : null; } },
  TOPLEVEL: { text: 'Every car you own at the highest car level', none: p => (p.cars.length ? 'All your cars are at the highest level already' : 'You need a car first'), run(p) { const L = p.cars.filter(c => (c.xp || 0) < LEVELS.at(-1)); for (const c of L) c.xp = LEVELS.at(-1); return L.length ? `${count(L.length, 'car', 'cars')} raised to level ${LEVELS.length}` : null; } },
  NOWAIT: { text: 'Every code and cheat ready to use again', none: 'Every code and cheat is ready already', run(p) { const L = Object.keys({ ...CODES, ...CHEATS }).filter(k => codeWait(p, k)); for (const k of L) delete p.codes.last[k]; return L.length ? `${count(L.length, 'code is', 'codes are')} ready again` : null; } },
};
function allParts(rec) {
  const car = CAR_BY_ID[rec.id]; let n = 0;
  if (car) for (const q of partsFor(car, rec.upgrades)) for (const o of q.options) if (!ownsPart(rec, q.key, o.level)) { addPart(rec, q.key, o.level); n++; }
  return n;
}
function everyPart(p) {
  const rec = p.cars.find(c => c.uid === p.current) || p.cars[0], car = rec && CAR_BY_ID[rec.id], n = rec ? allParts(rec) : 0;
  return n ? `Every part for the ${car.name} is yours. Fit them free in Upgrades` : null;
}

// The prize wheel. `odds` are percentages and add up to 100; slices are drawn to that size.
// A prize that would change nothing returns null and pays Cr 5,000 instead.
const cash = n => p => { p.credits += n; return `${cr(n)} added`; };
export const PRIZES = [
  { name: 'Cr 5,000', tag: '5,000', odds: 18, run: cash(5000) },
  { name: 'A free part for your current car', tag: 'Free part', odds: 15, run: freePart },
  { name: 'Cr 10,000', tag: '10,000', odds: 14, run: cash(10000) },
  { name: 'A new car', tag: 'New car', odds: 2, run: newCar, kind: 'car' },
  { name: '15% off your next car', tag: 'Car −15%', odds: 9, run(p) { if (p.codes.carOff >= 0.15) return null; p.codes.carOff = 0.15; return '15% off the next car you buy'; } },
  { name: 'Spin again', tag: 'Spin again', odds: 8, run: () => ({ again: true, text: 'Spin again' }) },
  { name: 'Cr 20,000', tag: '20,000', odds: 8, run: cash(20000) },
  { name: '30% off your next upgrade part', tag: 'Parts −30%', odds: 13, run(p) { if (p.codes.partOff >= 0.3) return null; p.codes.partOff = 0.3; return '30% off the next part you buy'; } },
  { name: 'Cr 50,000', tag: '50,000', odds: 3, run: cash(50000), kind: 'top' },
  { name: '20% more prize money for two career rounds', tag: 'Prizes +20%', odds: 10, run: p => morePrize(p, 2) },
];
// Chance of each car you don't own when the wheel lands on New car, most likely first.
// The dearer the car, the rarer: a car at ten times the price comes up about six times less often.
export function carOdds(p) {
  const L = CARS.filter(c => !p.cars.some(o => o.id === c.id)).map(car => ({ car, w: car.price ** -0.8 })), sum = L.reduce((a, c) => a + c.w, 0);
  return L.map(({ car, w }) => ({ car, odds: w / sum * 100 })).sort((a, b) => b.odds - a.odds);
}
function newCar(p, rnd) {
  const L = carOdds(p);
  if (!L.length) return `You own every car, so ${cash(50000)(p)} instead`;
  let x = rnd() * 100, i = 0;
  while (i < L.length - 1 && (x -= L[i].odds) >= 0) i++;
  const car = L[i].car, rec = carRecord(car.id);
  p.cars.push(rec); p.current ||= rec.uid;
  return { car: car.id, text: `${car.name}, worth ${cr(car.price)}. It's in your garage` };
}
// a part worth up to Cr 4,000 that the current car can use and does not have yet
function freePart(p, rnd) {
  const rec = p.cars.find(c => c.uid === p.current) || p.cars[0], car = rec && CAR_BY_ID[rec.id];
  if (!car) return null;
  const all = partsFor(car, rec.upgrades).filter(x => x.ok).flatMap(x => x.options.filter(o => o.price <= 4000 && !ownsPart(rec, x.key, o.level) && !partLock(rec, x, o).startsWith('After')).map(o => ({ x, o })));
  const good = all.filter(c => c.o.price >= 1000), list = good.length ? good : all; // small parts only when nothing else is left
  if (!list.length) return null;
  const { x, o } = list[Math.floor(rnd() * list.length)];
  addPart(rec, x.key, o.level);
  return `${x.name}: ${o.name} for the ${car.name}, worth ${cr(o.price)}. Fit it free in Upgrades`;
}
const DAY = 24 * 3600e3;

export const cleanCode = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
// milliseconds until a code can be used again (0 = now)
export const codeWait = (p, key, now = Date.now()) => Math.max(0, (p.codes.last?.[key] || 0) + DAY - now);
export const waitText = ms => { const h = Math.ceil(ms / 3600e3); return h > 1 ? `in ${h} hours` : 'within the hour'; };

// returns { ok, text }; `cheats` is true on the cheat screen, which takes only cheats
export function enterCode(store, raw, cheats = false) {
  const key = cleanCode(raw), mine = !cheats && store.owner && Object.hasOwn(OWNER, key), set = mine ? OWNER : cheats ? CHEATS : CODES, code = Object.hasOwn(set, key) ? set[key] : null;
  if (!code) return { ok: false, text: !key ? 'Enter a code' : cheats && Object.hasOwn(CODES, key) ? 'That is a normal code. Tap the logo on the main menu five times to use it' : 'Code not recognised' };
  const p = store.profile, wait = mine ? 0 : codeWait(p, key);
  if (wait) return { ok: false, text: `Already used. Available again ${waitText(wait)}` };
  if (code.wheel) return { ok: true, wheel: true, text: 'Bigger slices come up more often.' }; // counts as used once it is spun
  const text = code.run(p);
  if (text === null) return { ok: false, text: typeof code.none === 'function' ? code.none(p) : code.none };
  if (!mine) markUsed(p, key);
  store.save();
  return { ok: true, text };
}
function markUsed(p, key) {
  (p.codes.last ||= {})[key] = Date.now();
  if (!p.codes.used.includes(key)) p.codes.used.push(key);
}
// Draws a prize and pays it at once, before the wheel is seen to stop, so leaving early
// neither loses the prize nor gives another go. Returns { index, text, again, car } or null.
// Spin again leaves the code ready to use.
export function spinWheel(store, rnd = Math.random) {
  const p = store.profile;
  if (codeWait(p, 'WHEELSPIN')) return null;
  markUsed(p, 'WHEELSPIN');
  let x = rnd() * 100, index = 0;
  while (index < PRIZES.length - 1 && (x -= PRIZES[index].odds) >= 0) index++;
  const r = PRIZES[index].run(p, rnd) ?? `Not available right now, so ${cash(5000)(p)} instead`;
  if (r.again) delete p.codes.last.WHEELSPIN;
  store.save();
  return { index, ...(typeof r === 'string' ? { text: r } : r) };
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
