// Upgrade parts. upgradedCar() turns a car from the roster and its fitted parts into a new
// car definition, so physics, AI, sound and the figures in the menus all read the same car.
//
// Balance: every car has a strength from 1 to 5 in each of the seven sections, and the
// strengths of a car always add up to 21. A car that gains a lot from one section gains
// less from others. Highly developed engines (race cars, hypercars) also have less left in
// them than a road car, which the class factors below take into account.
import { perfIndex, rideOf, CAR_BY_ID } from './cars.js';

export const SECTIONS = { engine: 'Engine', boost: 'Boost', drive: 'Drivetrain', chassis: 'Chassis', weight: 'Weight', tyres: 'Tyres', aero: 'Aero' };
const SEC_KEYS = Object.keys(SECTIONS);

const STRENGTH = { //  E  B  D  C  W  T  A
  polo_wrc:      [1, 3, 2, 4, 2, 4, 5],
  sport_quattro: [3, 5, 4, 3, 2, 2, 2],
  impreza_22b:   [3, 4, 3, 4, 3, 3, 1],
  mini_cooper_s: [4, 2, 3, 4, 1, 5, 2],
  hoggar:        [2, 5, 3, 4, 3, 3, 1],
  ranger_dakar:  [4, 2, 3, 5, 5, 1, 1],
  rx7_fd:        [3, 5, 2, 3, 2, 3, 3],
  ae86:          [4, 3, 4, 4, 2, 3, 1],
  m3_e30:        [5, 2, 3, 3, 3, 3, 2],
  golf_gti:      [3, 4, 4, 3, 2, 4, 1],
  p919:          [1, 4, 2, 2, 2, 5, 5],
  gt1_98:        [2, 4, 3, 3, 2, 3, 4],
  cobra427:      [5, 3, 3, 4, 1, 4, 1],
  miura:         [4, 1, 3, 4, 3, 3, 3],
  beetle:        [5, 5, 4, 2, 1, 3, 1],
  express_van:   [4, 4, 2, 3, 5, 2, 1],
  porsche_962c:  [2, 5, 3, 3, 2, 3, 3],
  sauber_c9:     [3, 4, 2, 2, 3, 3, 4],
  jaguar_xjr9:   [4, 1, 3, 3, 3, 3, 4],
  mazda_787b:    [4, 1, 4, 4, 2, 4, 2],
  nissan_r89c:   [1, 5, 3, 2, 3, 3, 4],
  mclaren_f1:    [4, 2, 5, 4, 1, 3, 2],
  laferrari:     [5, 1, 2, 3, 3, 3, 4],
  porsche_918:   [3, 4, 2, 3, 4, 3, 2],
  mclaren_p1:    [2, 5, 2, 3, 2, 3, 4],
  jesko:         [2, 4, 1, 4, 2, 4, 4],
  chiron_ss:     [2, 4, 2, 4, 5, 3, 1],
  valkyrie:      [3, 1, 3, 3, 2, 4, 5],
  civic_ek9:     [5, 3, 3, 4, 2, 3, 1],
  datsun_240z:   [4, 4, 3, 3, 1, 4, 2],
  s14:           [3, 5, 4, 3, 2, 3, 1],
  elise_s:       [3, 4, 2, 5, 1, 4, 2],
  clio_v6:       [4, 3, 3, 3, 3, 3, 2],
  delta_evo:     [3, 4, 3, 4, 3, 3, 1],
  evo6:          [3, 5, 3, 3, 2, 3, 2],
  m3_e46:        [4, 3, 3, 3, 4, 3, 1],
  focus_rs:      [3, 4, 5, 2, 3, 3, 1],
  supra:         [4, 5, 3, 2, 4, 2, 1],
  nsx_r:         [4, 3, 3, 3, 1, 4, 3],
  r34:           [3, 5, 3, 3, 4, 2, 1],
  viper_gts:     [5, 3, 2, 3, 4, 3, 1],
  gt2_993:       [2, 5, 3, 3, 2, 3, 3],
  f40:           [2, 5, 4, 2, 1, 4, 3],
  ford_gt:       [4, 4, 2, 3, 3, 3, 2],
  xsara_wrc:     [2, 3, 2, 5, 2, 4, 3],
  boss_302:      [5, 3, 3, 4, 3, 2, 1],
  huracan:       [3, 4, 1, 3, 3, 3, 4],
  amg_gtr:       [2, 4, 2, 3, 5, 3, 2],
  mclaren_720s:  [2, 5, 2, 3, 1, 4, 4],
  gt_one:        [2, 3, 3, 3, 2, 4, 4],
  f355:          [5, 2, 3, 3, 3, 3, 2],
  e_type:        [4, 3, 4, 3, 2, 4, 1],
  carrera_gt:    [4, 2, 3, 4, 2, 3, 3],
  gt3_992:       [3, 2, 2, 5, 2, 4, 3],
};
export const strengthOf = (carId, sec) => STRENGTH[carId]?.[SEC_KEYS.indexOf(sec)] ?? 3;
const GAIN = [0, 0.5, 0.75, 1, 1.2, 1.4];

// how much is left to find in a car's engine, and to take off its weight
const HEAD = {
  power: { rally: 0.9, offroad: 0.7, sports: 1, super: 0.75, hyper: 0.5, prototype: 0.45, groupc: 0.45, classic: 1, utility: 1, works: 0.5 },
  weight: { rally: 0.9, offroad: 0.9, sports: 1, super: 0.8, hyper: 0.65, prototype: 0.35, groupc: 0.4, classic: 0.9, utility: 1.1, works: 0.4 },
};
const head = (kind, car) => HEAD[kind][car.works ? 'works' : car.cls] ?? 1;

const RACE = c => c.cls === 'prototype' || c.cls === 'groupc';
const COMP = c => RACE(c) || c.works || c.cls === 'offroad'; // built for competition
const rotary = c => c.engine.layout.startsWith('rotary');
const quickBox = c => c.gearbox.type === 'sequential' || c.gearbox.type === 'dct';
const boosted = (c, u) => !!c.engine.turbo || !!u.forced;
const turboed = (c, u) => !!c.engine.turbo || u.forced > 1;

// Each part: section, name, note, options [name, base price], and who it is offered for.
// Base prices are for a car worth Cr 50,000 and scale with the value of the car.
const PARTS = {
  intake: { sec: 'engine', name: 'Intake', note: 'More air at high revs.', opts: [['High-flow filter', 350], ['Cold air intake', 850], ['Throttle bodies', 2200]] },
  exhaust: { sec: 'engine', name: 'Exhaust', note: 'Power across the range. Louder with each stage.', opts: [['Rear section', 600], ['Full system', 1500], ['Race system', 3400]] },
  cams: { sec: 'engine', name: 'Camshafts', note: 'Strong top end, weaker at low revs.', opts: [['Fast road', 1300], ['Race', 3000]], when: c => !rotary(c) && c.engine.layout !== 'diesel' },
  ports: { sec: 'engine', name: 'Rotor porting', note: 'Strong top end, weaker at low revs.', opts: [['Street port', 1300], ['Bridge port', 3000], ['Peripheral port', 5800]], when: rotary },
  ecu: { sec: 'engine', name: 'Engine management', note: 'Fuel and ignition mapped to the engine. Worth more on turbo engines.', opts: [['Remap', 650], ['Standalone ECU', 2500]] },
  internals: { sec: 'engine', name: 'Internals', note: 'Raises the rev limit.', opts: [['Balanced', 1100], ['Forged', 3400], ['Race built', 6600]] },
  bore: { sec: 'engine', name: 'Displacement', note: 'More torque everywhere, a little slower to rev.', opts: [['Overbore', 2900], ['Stroker kit', 6200]], when: c => !rotary(c) },

  turbo: { sec: 'boost', name: 'Turbocharger', note: 'More boost, but it arrives later.', opts: [['Uprated', 2700], ['Large', 5300], ['Race', 9400]], when: c => !!c.engine.turbo },
  forced: { sec: 'boost', name: 'Forced induction', note: 'A supercharger responds at once. Turbos make more power with lag. All add weight.', kind: 'choice', opts: [['Supercharger', 4500], ['Turbo kit', 6300], ['Large turbo kit', 9800]], when: c => !c.engine.turbo },
  intercooler: { sec: 'boost', name: 'Intercooler', note: 'Cooler, denser charge air.', opts: [['Uprated', 650], ['Large front-mount', 1550]], needs: boosted, needText: 'Needs a turbo or supercharger' },
  als: { sec: 'boost', name: 'Anti-lag', note: 'Keeps the turbo spinning when you lift off.', opts: [['Fitted', 2400]], when: c => !c.engine.turbo?.als, needs: turboed, needText: 'Needs a turbo' },
  hybrid: { sec: 'boost', name: 'Electric motor', note: 'More drive from the front axle motor. Adds weight.', opts: [['Uprated', 4200], ['Race', 9000]], when: c => !!c.hybrid },

  gearbox: { sec: 'drive', name: 'Gearbox', note: c => quickBox(c) ? 'Shorter shifts and closer ratios.' : `Faster shifts. Close ratios${c.gearbox.ratios.length < 6 ? ' add a gear' : ' keep the engine in its power band'}.`,
    opts: c => quickBox(c) ? [['Shift calibration', 850], ['Close ratios', 2900]] : [['Quick shift', 850], ['Close ratios', 2900], ['Sequential', 6900]] },
  clutch: { sec: 'drive', name: 'Clutch and flywheel', note: 'The engine picks up revs faster.', opts: [['Sport', 650], ['Race', 1700]] },
  diff: { sec: 'drive', name: 'Differential', note: 'Better drive out of corners, more push on the way in.', opts: [['Sport', 1300], ['Race', 3200]] },
  awd: { sec: 'drive', name: 'Drive layout', note: 'Drives all four wheels. Adds weight.', opts: [['All-wheel drive', 9800]], when: c => c.drive !== 'AWD' && !c.hybrid && (['sports', 'classic', 'utility'].includes(c.cls) || c.id === 'mini_cooper_s') },

  susp: { sec: 'chassis', name: 'Suspension', note: 'Road and track kits sit lower and stiffer; the rally kit sits higher with more travel. Each opens wider settings in Setup.', kind: 'choice', opts: [['Fast road', 1300], ['Track', 3400], ['Rally', 3600]] },
  brakes: { sec: 'chassis', name: 'Brakes', note: 'Shorter stopping distances.', opts: [['Sport pads', 500], ['Large discs', 1700], ['Race brakes', 4300]] },
  cage: { sec: 'chassis', name: 'Roll cage', note: 'A stiffer body that takes less damage. Adds weight.', opts: [['Rear cage', 1050], ['Full cage', 2700]], when: c => !COMP(c) },

  shell: { sec: 'weight', name: 'Weight reduction', note: 'Less mass to move, turn and stop.', opts: c => COMP(c) ? [['Lightened fittings', 1200], ['Thin-wall panels', 3600], ['Carbon parts', 8400]] : [['Stripped interior', 850], ['Light panels', 3400], ['Carbon shell', 8400]] },
  wheels: { sec: 'weight', name: 'Wheels', note: 'Less weight for the engine to spin up.', opts: [['Forged', 1100], ['Magnesium', 2900]] },

  compound: { sec: 'tyres', name: 'Compound', note: 'More grip on every surface.', opts: [['Soft', 550], ['Extra soft', 1350], ['Competition', 2900]] },
  width: { sec: 'tyres', name: 'Width', note: 'More grip, slightly more drag.', opts: [['Wide', 500], ['Extra wide', 1100]] },
  slicks: { sec: 'tyres', name: 'Slicks', note: 'Adds slicks to the tyre choice in Setup. Poor in the wet and off the tarmac.', opts: [['Set of slicks', 1800]], when: c => !c.tyres.options.includes('slick') && c.cls !== 'offroad' },
  gravel: { sec: 'tyres', name: 'Gravel tyres', note: 'Adds gravel tyres to the tyre choice in Setup.', opts: [['Set of gravel tyres', 1250]], when: c => !c.tyres.options.includes('gravel') && ['sports', 'classic', 'rally', 'utility', 'offroad'].includes(c.cls) },

  splitter: { sec: 'aero', name: 'Front aero', note: 'Front downforce. Fit rear aero to match, or the back goes light.', opts: [['Front lip', 500], ['Splitter', 1350]] },
  wing: { sec: 'aero', name: 'Rear aero', note: 'Rear downforce, more drag.', opts: [['Lip spoiler', 420], ['Rear wing', 1250], ['Race wing', 3200]] },
  floor: { sec: 'aero', name: 'Underbody', note: 'Downforce at both ends with less drag.', opts: [['Flat floor', 1250], ['Venturi floor', 3600]] },
};
export const PART_KEYS = Object.keys(PARTS);

const val = (x, c) => (typeof x === 'function' ? x(c) : x);
const roundPrice = n => { const s = n < 2000 ? 50 : n < 20000 ? 100 : 500; return Math.max(100, Math.round(n / s) * s); };

// Parts are bought in stages: each builds on the one before it (`after`), and the later ones
// open as the car gains levels (`need`). Of the parts that are a choice of kinds, only the
// bigger version of a kind builds on the smaller one.
const AFTER = { susp: { 2: 1 }, forced: { 3: 2 } };
const needLevel = (i, base) => (i === 0 ? (base < 3000 ? 1 : base < 6000 ? 2 : 3) : i === 1 ? (base < 2000 ? 2 : base < 4500 ? 3 : 4) : base < 4000 ? 4 : base < 7000 ? 5 : 6);

// A car earns points by being driven: one per kilometre, and more for finishing events well.
export const LEVELS = [0, 12, 30, 55, 90, 135]; // points at which levels 1 to 6 begin
export const drivePoints = (metres, pos = 0) => metres / 1000 + (pos ? 4 + ([0, 8, 5, 3][pos] || 0) : 0);
export function carLevel(rec) {
  const xp = rec?.xp || 0; let level = 1;
  while (level < LEVELS.length && xp >= LEVELS[level]) level++;
  const from = LEVELS[level - 1], to = LEVELS[level] ?? null;
  return { level, xp, to, left: to === null ? 0 : Math.max(1, Math.ceil(to - xp)), k: to === null ? 1 : (xp - from) / (to - from) };
}
// what stands between a car and a part: '' when it can be bought, else the reason
export function partLock(rec, part, o) {
  const own = rec.parts?.[part.key] || [];
  if (own.includes(o.level)) return '';
  if (o.after && !own.some(l => l === o.after || (part.kind !== 'choice' && l > o.after))) return `After ${part.options[o.after - 1].name.toLowerCase()}`;
  return carLevel(rec).level < o.need ? `Car level ${o.need}` : '';
}

// parts on offer for a car, with prices; `fitted` decides which ones can be used now
export function partsFor(car, fitted = {}) {
  const k = (car.price / 50000) ** 0.45;
  return PART_KEYS.filter(key => !PARTS[key].when || PARTS[key].when(car)).map(key => {
    const P = PARTS[key];
    const ok = !P.needs || P.needs(car, fitted);
    return { key, kind: P.kind, sec: P.sec, name: P.name, note: val(P.note, car), ok, needText: ok ? '' : P.needText,
      options: val(P.opts, car).map(([name, base], i) => ({ level: i + 1, name, price: roundPrice(base * k), need: needLevel(i, base), after: P.kind === 'choice' ? (AFTER[key]?.[i + 1] || 0) : i })) };
  });
}
export const partPrice = (car, key, level) => partsFor(car).find(p => p.key === key)?.options[level - 1]?.price ?? 0;

// ---------------------------------------------------------------- effects
const lerp = (a, b, t) => a + (b - a) * t;
const step01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// torque curve shapes over x = rpm / rev limit; each is 1 near peak power
const FLAT = () => 1;
const TOP = x => lerp(0.35, 1.05, step01(0.2, 0.85, x));
const LOW = x => lerp(1.3, 0.95, step01(0.3, 0.9, x));
const CAM = x => lerp(-0.7, 1.1, step01(0.25, 0.75, x));

const cache = new Map();

export function upgradedCar(base, fitted) {
  const on = fitted ? PART_KEYS.filter(k => fitted[k]) : [];
  if (!on.length) return base;
  const id = base.id + '|' + on.map(k => k + fitted[k]).join(',');
  if (cache.has(id)) return cache.get(id);
  const c = build(base, fitted);
  if (cache.size > 400) cache.clear();
  cache.set(id, c);
  return c;
}

function build(base, fitted) {
  const c = structuredClone(base), e = c.engine, A = c.audio;
  // a level only counts when the car can take the part
  const usable = Object.fromEntries(partsFor(base, fitted).filter(p => p.ok).map(p => [p.key, p.options.length]));
  const L = k => Math.min(fitted[k] || 0, usable[k] || 0);
  const g = sec => GAIN[strengthOf(base.id, sec)];
  const pw = head('power', base);
  const lim0 = e.limiter;
  const scale = (amount, shape) => { e.curve = e.curve.map(([r, t]) => [r, t * (1 + amount * shape(r / lim0))]); };

  // --- engine
  const E = g('engine') * pw * 0.82;
  scale([0, 0.015, 0.03, 0.05][L('intake')] * E, TOP);
  scale([0, 0.02, 0.038, 0.06][L('exhaust')] * E, FLAT);
  scale([0, 0.035, 0.07][L('cams')] * E, CAM);
  scale([0, 0.045, 0.09, 0.14][L('ports')] * E, CAM);
  scale((e.turbo ? [0, 0.045, 0.08] : [0, 0.022, 0.042])[L('ecu')] * E, FLAT);
  scale([0, 0.01, 0.025, 0.045][L('internals')] * E, FLAT);
  scale([0, 0.05, 0.105][L('bore')] * E, LOW);
  e.disp *= 1 + [0, 0.05, 0.11][L('bore')];
  e.inertia = (e.inertia || 0.15) * (1 + [0, 0.03, 0.08][L('bore')]);
  // more revs: the curve above peak torque is stretched up to the new limit
  const revs = 1 + ([0, 0.015, 0.035, 0.055][L('internals')] + [0, 0.01, 0.02][L('cams')] + [0, 0.01, 0.02, 0.035][L('ports')]) * Math.min(1.2, g('engine')) * (pw < 0.6 ? 0.6 : 1);
  if (revs > 1) {
    const peak = e.curve.reduce((a, p) => (p[1] > a[1] ? p : a));
    e.limiter = Math.round(lim0 * revs / 10) * 10;
    const s = (e.limiter - peak[0]) / (lim0 - peak[0]);
    e.curve = e.curve.map(([r, t]) => (r > peak[0] ? [peak[0] + (r - peak[0]) * s, t] : [r, t]));
    e.shiftUp = Math.round(e.shiftUp * revs / 10) * 10;
  }

  // --- boost
  const B = g('boost') * pw * 0.85;
  const cool = [0, 0.025, 0.055][L('intercooler')] * B;
  const tl = L('turbo');
  if (tl && e.turbo) {
    const up = [0, 0.09, 0.18, 0.29][tl] * B, t = e.turbo;
    e.curve = e.curve.map(([r, q]) => [r, q * (1 + up)]);
    t.share = 1 - (1 - t.share) / (1 + up); // the engine is unchanged off boost
    t.lag *= [1, 1.1, 1.3, 1.6][tl]; const later = [1, 1.03, 1.08, 1.15][tl]; t.spool *= later; t.full *= later;
    A.turbo = Math.min(1, (A.turbo || 0.4) + 0.1 * tl);
  }
  const fl = L('forced');
  if (fl) {
    const up = [0, 0.2, 0.31, 0.46][fl] * B;
    if (fl === 1) { e.curve = e.curve.map(([r, q]) => [r, q * (1 + up)]); e.inertia *= 1.06; A.whine = Math.min(1, (A.whine || 0) + 0.35); c.mass += 14; }
    else {
      const down = 0.95; // lower compression off boost
      e.curve = e.curve.map(([r, q]) => [r, q * (1 + up)]);
      e.turbo = { share: 1 - down / (1 + up), lag: [0, 0, 0.4, 0.65][fl], spool: e.limiter * [0, 0, 0.27, 0.33][fl], full: e.limiter * [0, 0, 0.46, 0.55][fl], als: false };
      A.turbo = [0, 0, 0.6, 0.8][fl]; A.bov = 0.7; c.mass += [0, 0, 18, 24][fl];
    }
    c.weightFront += (c.weightFront > 0.5 ? 1 : -1) * 0.004;
  }
  if (cool) e.curve = e.curve.map(([r, q]) => [r, q * (1 + cool)]);
  if (L('als') && e.turbo) { e.turbo.als = true; e.turbo.lag *= 0.6; A.crackle = Math.min(1, (A.crackle || 0) + 0.4); }
  if (L('hybrid') && c.hybrid) {
    const up = 1 + [0, 0.22, 0.45][L('hybrid')] * g('boost');
    c.hybrid.kw = (c.hybrid.kw ?? 120) * up; c.hybrid.torque *= up; c.mass += [0, 8, 18][L('hybrid')];
  }
  e.curve = e.curve.map(([r, q]) => [Math.round(r), Math.round(q * 10) / 10]);

  // --- drivetrain
  const D = g('drive');
  const gb = c.gearbox, gl = L('gearbox');
  if (gl) {
    const cut = (quickBox(base) ? [0, 0.12, 0.22] : [0, 0.2, 0.34, 0.68])[gl] * D;
    gb.shiftTime = Math.max(0.025, gb.shiftTime * (1 - Math.min(0.85, cut)));
    if (gl >= 2) gb.ratios = closeRatios(gb.ratios);
    if (gl === 3) { gb.type = 'sequential'; gb.straightCut = true; A.whine = Math.max(A.whine || 0, 0.7); }
  }
  e.inertia *= 1 - [0, 0.09, 0.2][L('clutch')] * D;
  gb.shiftTime *= 1 - [0, 0.04, 0.08][L('clutch')] * D;
  if (L('awd')) {
    const fwd = c.drive === 'FWD', old = fwd ? c.diffs.front : c.diffs.rear;
    c.drive = 'AWD';
    c.diffs = { split: fwd ? 0.55 : 0.35, center: { type: 'lsd', preload: 40, lock: 0.3 }, front: fwd ? old : { type: 'lsd', preload: 15, lock: 0.15 }, rear: fwd ? { type: 'lsd', preload: 30, lock: 0.3 } : old };
    c.mass += Math.round(35 + c.mass * 0.02);
  }
  const dl = L('diff');
  if (dl) for (const k of ['front', 'rear', 'center']) {
    const d = c.diffs[k];
    if (!d || d.type === 'locked') continue;
    const add = [0, 0.1, 0.2][dl] * D * (k === 'front' ? 0.6 : 1);
    c.diffs[k] = d.type === 'lsd' ? { ...d, preload: d.preload * (1 + 0.3 * dl), lock: Math.min(0.8, d.lock + add) } : { type: 'lsd', preload: 15 + 15 * dl, lock: 0.12 + add };
  }

  // --- chassis
  const C = g('chassis'), S = c.susp, sl = L('susp');
  let grip = 1;
  if (sl === 1 || sl === 2) {
    const k = (sl === 1 ? 0.1 : 0.22) * C;
    S.freqF *= 1 + k; S.freqR *= 1 + k; S.arbF *= 1 + k; S.arbR *= 1 + k;
    S.dampF *= 1 + k * 0.6; S.dampR *= 1 + k * 0.6;
    c.cogHeight -= (sl === 1 ? 0.012 : 0.024) * C;
    grip += (sl === 1 ? 0.008 : 0.018) * C;
  } else if (sl === 3) {
    S.bump = (S.bump ?? 0.09) * (1 + 0.3 * C); S.droop = (S.droop ?? 0.11) * (1 + 0.3 * C);
    S.dampF *= 1 + 0.14 * C; S.dampR *= 1 + 0.14 * C;
    S.arbF *= 0.85; S.arbR *= 0.85;
    c.cogHeight += 0.02;
    grip += 0.004 * C; c.tyres.loose = 0.032 * C; // extra grip on loose ground
  }
  if (sl === 2) c.tyres.loose = -0.014 * C;
  if (sl) { c.kit = sl; c.kitRide = [0, -0.012, -0.024, 0.032][sl]; } // opens up the Setup sliders and moves the body
  c.brakeG = (c.brakeG ?? 1.3) + [0, 0.07, 0.16, 0.27][L('brakes')] * C;
  if (L('cage')) { c.mass += [0, 14, 26][L('cage')]; grip += [0, 0.004, 0.009][L('cage')] * C; c.damageK = [1, 0.78, 0.55][L('cage')]; }

  // --- weight
  const W = g('weight') * head('weight', base);
  c.mass = Math.round(c.mass - base.mass * [0, 0.028, 0.06, 0.1][L('shell')] * W - [0, 7, 13][L('wheels')] * Math.min(1, W));
  c.cogHeight -= [0, 0.002, 0.005, 0.01][L('shell')] * W;
  c.wheelK = (base.mass > 1800 ? 22 : base.mass < 900 ? 11 : 15) * (1 - [0, 0.1, 0.2][L('wheels')] * g('weight')) * (1 + [0, 0.03, 0.06][L('width')]);

  // --- tyres
  const T = g('tyres') * (RACE(base) ? 0.7 : 1);
  grip += ([0, 0.014, 0.029, 0.047][L('compound')] + [0, 0.011, 0.023][L('width')]) * T;
  c.tyres.grip = (c.tyres.grip ?? 1) * grip;
  if (L('slicks')) c.tyres.options = [...c.tyres.options, 'slick'];
  if (L('gravel')) c.tyres.options = [...c.tyres.options, 'gravel'];

  // --- aero
  const F = g('aero'), a = c.aero;
  c.stockCl = a.clF + a.clR;
  a.clF += ([0, 0.07, 0.15][L('splitter')] + [0, 0.05, 0.1][L('floor')]) * F;
  a.clR += ([0, 0.08, 0.2, 0.34][L('wing')] + [0, 0.06, 0.13][L('floor')]) * F;
  a.cd += [0, 0.004, 0.01][L('splitter')] + [0, 0.006, 0.018, 0.034][L('wing')] - [0, 0.008, 0.015][L('floor')] * F + [0, 0.004, 0.008][L('width')];

  // --- sound
  const x = L('exhaust');
  A.muffler *= 1 + 0.11 * x; A.rasp = Math.min(1, (A.rasp || 0) + 0.07 * x); A.crackle = Math.min(1, (A.crackle || 0) + 0.1 * x);
  A.intake = Math.min(1, (A.intake || 0) + 0.1 * L('intake'));

  // --- rating: the usual index plus what it does not measure
  c.rating = Math.round(perfIndex(c) + 500 * (c.tyres.grip / (base.tyres.grip ?? 1) - 1) + 30 * (c.brakeG - (base.brakeG ?? 1.3))
    + 40 * (base.gearbox.shiftTime - gb.shiftTime) + 4 * dl + (L('awd') ? 12 : 0) + 25 * (1 - e.inertia / (base.engine.inertia || 0.15)) * (L('clutch') ? 1 : 0));
  c.upgraded = true;
  return c;
}

// closer steps; boxes with fewer than six gears gain a taller top gear
function closeRatios(r) {
  const n = r.length, top = r[n - 1];
  if (n >= 6) return r.map(x => +(top * (x / top) ** 0.93).toFixed(3));
  const first = r[0] * 0.95, last = top * 0.88, m = n + 1;
  return Array.from({ length: m }, (_, i) => +(first * (last / first) ** (1 - (1 - i / (m - 1)) ** 1.2)).toFixed(3));
}

// ---------------------------------------------------------------- owned parts
// car record: parts { key: [owned levels] }, upgrades { key: fitted level }
export const ownsPart = (rec, key, level) => !!rec.parts?.[key]?.includes(level);
export function addPart(rec, key, level) {
  rec.parts ||= {};
  const own = rec.parts[key] ||= [];
  if (!own.includes(level)) own.push(level);
}
export function fitPart(rec, key, level) {
  rec.upgrades ||= {};
  if (level) rec.upgrades[key] = level; else delete rec.upgrades[key];
}
export const partsValue = (rec, car) => Object.entries(rec.parts || {}).reduce((a, [k, own]) => a + own.reduce((b, l) => b + partPrice(car, k, l), 0), 0);

// body height of an owned car as it stands, for showing it
export const rideFor = rec => rideOf(upgradedCar(CAR_BY_ID[rec.id], rec.upgrades), rec.tune);

// ---------------------------------------------------------------- rivals
export const ratingOf = car => car.rating ?? perfIndex(car);

// Parts for a rival so its rating rises by `gain` (0.2 = 20%). Same rules as the player's
// car; layout swaps and extra tyre sets are left out.
const RIVAL_SKIP = new Set(['awd', 'slicks', 'gravel', 'susp', 'als']);
export function rivalUpgrades(base, gain, rnd = Math.random) {
  const fit = {};
  if (!(gain > 0.01)) return fit;
  const target = perfIndex(base) * (1 + gain);
  const steps = [];
  for (const p of partsFor(base)) if (!RIVAL_SKIP.has(p.key)) for (const o of p.options) steps.push([p.key, o.level, o.level + rnd() * 1.2]);
  steps.sort((a, b) => a[2] - b[2]);
  for (const [k, l] of steps) {
    if (ratingOf(upgradedCar(base, fit)) >= target) break;
    const was = fit[k] || 0;
    if (l <= was) continue;
    fit[k] = l;
    if (ratingOf(upgradedCar(base, fit)) > target * 1.03) { if (was) fit[k] = was; else delete fit[k]; } // too big a step
  }
  return fit;
}
