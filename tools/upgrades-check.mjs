// Prints what each car gains from upgrades and checks the balance rules.
// node tools/upgrades-check.mjs
import { CARS, perfIndex } from '../src/data/cars.js';
import { upgradedCar, partsFor, strengthOf, SECTIONS, ratingOf, rivalUpgrades } from '../src/data/upgrades.js';

const hp = c => Math.round(Math.max(...c.engine.curve.map(([r, t]) => r * t)) * Math.PI / 30 / 745.7 + (c.hybrid ? (c.hybrid.kw ?? 120) * 0.6 / 0.7457 : 0));
let bad = 0;
const fail = m => { bad++; console.log('FAIL', m); };
const max = (c, secs) => {
  const f = {};
  for (const p of partsFor(c)) if (!secs || secs.includes(p.sec)) f[p.key] = p.key === 'susp' ? 2 : p.key === 'awd' ? 0 : p.options.length;
  return f;
};
console.log('car'.padEnd(15), 'hp stock>full'.padEnd(15), 'engine boost'.padEnd(13), 'mass'.padEnd(11), 'grip', 'brake'.padEnd(10), 'downforce'.padEnd(11), 'shift'.padEnd(10), 'rating'.padEnd(12), 'full cost');
for (const c of CARS) {
  const sum = Object.keys(SECTIONS).reduce((a, s) => a + strengthOf(c.id, s), 0);
  if (sum !== 21) fail(`${c.id} strengths add up to ${sum}`);
  const parts = partsFor(c), full = upgradedCar(c, max(c));
  const pc = u => `+${Math.round((hp(u) / hp(c) - 1) * 100)}%`;
  const cost = parts.reduce((a, p) => a + (p.key === 'awd' ? 0 : p.options.at(-1).price), 0);
  const cl = x => (x.aero.clF + x.aero.clR).toFixed(2);
  console.log(c.id.padEnd(15), `${hp(c)}>${hp(full)}`.padEnd(15), `${pc(upgradedCar(c, max(c, ['engine'])))} ${pc(upgradedCar(c, max(c, ['boost'])))}`.padEnd(13), `${c.mass}>${full.mass}`.padEnd(11), (full.tyres.grip / c.tyres.grip).toFixed(2), `${c.brakeG}>${full.brakeG.toFixed(2)}`.padEnd(10), `${cl(c)}>${cl(full)}`.padEnd(11), `${c.gearbox.shiftTime}>${full.gearbox.shiftTime.toFixed(2)}`.padEnd(10), `${perfIndex(c)}>${ratingOf(full)} x${(ratingOf(full) / perfIndex(c)).toFixed(2)}`.padEnd(16), cost);
  // every single part must change something and keep the numbers sane
  for (const p of parts) for (const o of p.options) {
    const f = p.ok ? { [p.key]: o.level } : { forced: 2, [p.key]: o.level };
    const u = upgradedCar(c, f), ref = p.ok ? c : upgradedCar(c, { forced: 2 });
    if (JSON.stringify({ ...u, rating: 0, upgraded: 0 }) === JSON.stringify({ ...ref, rating: 0, upgraded: 0 })) fail(`${c.id} ${p.key} ${o.level} changes nothing`);
    if (!(o.price > 0)) fail(`${c.id} ${p.key} price`);
  }
  if (JSON.stringify(full).includes('null')) fail(`${c.id} has a bad number`);
  if (full.engine.curve.some(([r, t], i, a) => !(t > 0) || (i && r <= a[i - 1][0]))) fail(`${c.id} curve`);
  const r = upgradedCar(c, rivalUpgrades(c, 0.25)); const k = ratingOf(r) / perfIndex(c);
  if (k < 1.1 || k > 1.45) console.log('   rival at +25% reaches x' + k.toFixed(2));
}
console.log(bad ? `${bad} problems` : 'all rules hold');
process.exit(bad ? 1 : 0);
