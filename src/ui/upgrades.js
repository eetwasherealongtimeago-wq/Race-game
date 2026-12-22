// Upgrades tab of the garage: parts by section on the left, the effect of the selected
// part on the right. Owned parts can be swapped freely; new ones are bought and fitted.
import { rideOf } from '../data/cars.js';
import { SECTIONS, upgradedCar, partsFor, strengthOf, ownsPart, addPart, fitPart, carLevel, partLock } from '../data/upgrades.js';
import { partCost } from '../game/codes.js';
import { esc, money, carStats } from './dom.js';

const WORDS = ['', 'very little', 'less than most cars', 'an average amount', 'more than most cars', 'a great deal'];
const ABOUT = { engine: 'engine work', boost: 'boost', drive: 'the drivetrain', chassis: 'the chassis', weight: 'losing weight', tyres: 'tyres', aero: 'aero' };
const meter = n => `<i class="pips" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<u${i <= n ? ' class="on"' : ''}></u>`).join('')}</i>`;

// stat rows: label, value, text, true when a higher value is better
const ROWS = [
  ['Power', s => s.hp, v => `${v} hp`, true],
  ['Torque', s => s.tq, v => `${v} Nm`, true],
  ['Weight', s => s.mass, v => `${v} kg`, false],
  ['Grip', s => Math.round(s.grip * 100), v => `${v}%`, true],
  ['Braking', s => Math.round(s.brakeG * 100) / 100, v => `${v.toFixed(2)} g`, true],
  ['Downforce', s => Math.round(s.down * 100), v => `${v}`, true],
  ['Shift time', s => Math.round(s.shift * 1000), v => `${v} ms`, false],
  ['Rating', s => s.pi, v => `${v}`, true],
];

function rows(a, b) {
  return ROWS.map(([label, get, fmt, up]) => {
    const x = get(a), y = get(b), d = y - x;
    return `<dt>${label}</dt><dd>${d ? `<s>${fmt(x).replace(/ .*/, '')}</s><b class="${(d > 0) === up ? 'better' : 'worse'}">${fmt(y)}</b>` : fmt(y)}</dd>`;
  }).join('');
}

// power against engine speed: reference in grey, the shown build in the accent colour
const W = 284, H = 132, PL = 30, PR = 6, PT = 8, PB = 20;
const powerAt = (curve, rpm) => {
  if (rpm > curve.at(-1)[0]) return null;
  let i = curve.findIndex(p => p[0] >= rpm); if (i < 1) i = 1;
  const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
  return (t0 + (t1 - t0) * (rpm - r0) / (r1 - r0)) * rpm * Math.PI / 30 / 745.7;
};
function chart(a, b, nameA, nameB) {
  const same = a.curve === b.curve || JSON.stringify(a.curve) === JSON.stringify(b.curve);
  const maxR = Math.max(a.limiter, b.limiter);
  const line = s => { const out = []; for (let r = 1000; r <= s.limiter; r += 100) { const p = powerAt(s.curve, r); if (p !== null) out.push([r, p]); } return out; };
  const la = line(a), lb = line(b);
  const top = Math.max(...la.map(p => p[1]), ...lb.map(p => p[1]));
  const step = [10, 20, 25, 50, 100, 200, 250, 500, 1000].find(s => top / s <= 3.6) || 1000;
  const maxP = Math.ceil(top * 1.02 / step) * step;
  const X = r => PL + (r - 1000) / (maxR - 1000) * (W - PL - PR), Y = p => H - PB - p / maxP * (H - PB - PT);
  const path = l => 'M' + l.map(([r, p]) => `${X(r).toFixed(1)} ${Y(p).toFixed(1)}`).join('L');
  let grid = '';
  for (let p = 0; p <= maxP; p += step) grid += `<line x1="${PL}" x2="${W - PR}" y1="${Y(p)}" y2="${Y(p)}"/><text x="${PL - 5}" y="${Y(p) + 3.5}" text-anchor="end">${p}</text>`;
  const rs = maxR > 7000 ? 3000 : 2000;
  for (let r = rs; r <= maxR; r += rs) grid += `<text x="${X(r)}" y="${H - 5}" text-anchor="middle">${r}</text>`;
  return `<figure class="pchart" data-max="${maxR}">
    <figcaption>${same ? `<span class="k-b">${esc(nameB)}</span>` : `<span class="k-a">${esc(nameA)}</span><span class="k-b">${esc(nameB)}</span>`}<em>hp by rpm</em></figcaption>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Engine power against engine speed. ${esc(nameB)}: ${b.hp} hp at ${b.rpm} rpm.">
      <g class="grid">${grid}</g>${same ? '' : `<path class="a" d="${path(la)}"/>`}<path class="b" d="${path(lb)}"/>
      <g class="cur" visibility="hidden"><line y1="${PT}" y2="${H - PB}"/>${same ? '' : '<circle class="a" r="4"/>'}<circle class="b" r="4"/></g>
    </svg></figure>`;
}
function wireChart(fig, a, b) {
  if (!fig) return;
  const svg = fig.querySelector('svg'), cur = fig.querySelector('.cur'), cap = fig.querySelector('figcaption'), html = cap.innerHTML;
  const maxR = +fig.dataset.max, maxP = Math.max(...[...fig.querySelectorAll('.grid text[text-anchor=end]')].map(t => +t.textContent));
  const off = () => { cur.setAttribute('visibility', 'hidden'); cap.innerHTML = html; };
  svg.addEventListener('pointerleave', off); svg.addEventListener('pointercancel', off);
  svg.addEventListener('pointermove', e => {
    const box = svg.getBoundingClientRect(), x = (e.clientX - box.left) / box.width * W;
    const r = Math.round(Math.min(maxR, Math.max(1000, 1000 + (x - PL) / (W - PL - PR) * (maxR - 1000))) / 100) * 100;
    const px = PL + (r - 1000) / (maxR - 1000) * (W - PL - PR);
    cur.setAttribute('visibility', 'visible');
    cur.querySelector('line').setAttribute('x1', px); cur.querySelector('line').setAttribute('x2', px);
    cap.innerHTML = html; cap.querySelector('em').textContent = `${r} rpm`;
    for (const [k, s] of [['a', a], ['b', b]]) {
      const c = cur.querySelector('circle.' + k), p = r <= s.limiter ? powerAt(s.curve, r) : null, key = cap.querySelector('.k-' + k);
      if (c) { c.setAttribute('visibility', p === null ? 'hidden' : 'inherit'); if (p !== null) { c.setAttribute('cx', px); c.setAttribute('cy', H - PB - p / maxP * (H - PB - PT)); } }
      if (key) key.textContent = p === null ? 'over limit' : `${Math.round(p)} hp`;
    }
  });
}

// draws the tab into `body` and `side`; p holds the section and selection between redraws
export function upgradesTab(M, p, car, def, body, side) {
  const prof = M.store.profile;
  car.upgrades ||= {}; car.parts ||= {};
  p.sec ||= 'engine';
  const save = () => { M.store.save(); M.root.querySelector('.cr').textContent = money(prof.credits); };
  const list = () => partsFor(def, car.upgrades);

  const draw = focus => {
    const parts = list(), n = strengthOf(def.id, p.sec);
    const secs = Object.entries(SECTIONS).filter(([k]) => parts.some(q => q.sec === k));
    const lv = carLevel(car);
    body.innerHTML = `
      <div class="level"><b>Car level ${lv.level}</b><span>${lv.to === null ? 'Every stage is open' : `${lv.left} ${lv.left === 1 ? 'point' : 'points'} to level ${lv.level + 1}`}</span><i role="progressbar" aria-label="Progress to the next car level" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(lv.k * 100)}"><u style="width:${(lv.k * 100).toFixed(1)}%"></u></i>${lv.to === null ? '' : '<p>One point for each kilometre in this car, and more for finishing events. Higher levels open later stages.</p>'}</div>
      <div class="seg secs" data-secs role="radiogroup" aria-label="Section">${secs.map(([k, l]) => `<button role="radio" aria-checked="${k === p.sec}" class="${k === p.sec ? 'on' : ''}" data-sec="${k}">${l}${meter(strengthOf(def.id, k))}</button>`).join('')}</div>
      <p class="note strength">This car gains ${WORDS[n]} from ${ABOUT[p.sec]}.</p>
      ${parts.filter(q => q.sec === p.sec).map(q => {
        const fit = car.upgrades[q.key] || 0, sel = p.sel?.key === q.key ? p.sel.level : -1;
        let lock = '';
        const opt = (level, name, small, shut) => `<button class="opt${fit === level ? ' on' : ''}${sel === level ? ' sel' : ''}${shut ? ' shut' : ''}" data-key="${q.key}" data-level="${level}" ${!q.ok && level ? 'disabled' : ''}><b>${esc(name)}</b><span>${small}</span></button>`;
        return `<section class="part-set"><h4>${esc(q.name)}</h4><p>${esc(q.ok ? q.note : q.needText)}</p><div class="opts">${opt(0, 'Standard', fit ? 'Owned' : 'Fitted')}${q.options.map(o => opt(o.level, o.name, fit === o.level ? 'Fitted' : ownsPart(car, q.key, o.level) ? 'Owned' : (lock = q.ok && partLock(car, q, o)) ? lock : money(partCost(prof, o.price)), !!lock && !ownsPart(car, q.key, o.level))).join('')}</div></section>`;
      }).join('')}`;
    panel();
    if (focus) body.querySelector(focus)?.focus({ preventScroll: true });
    body.querySelectorAll('[data-sec]').forEach(b => b.addEventListener('click', () => { p.sec = b.dataset.sec; p.sel = null; draw(`[data-sec=${p.sec}]`); }));
    body.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => {
      const key = b.dataset.key, level = +b.dataset.level;
      if (!level || ownsPart(car, key, level)) { fitPart(car, key, level); p.sel = null; save(); } else p.sel = { key, level };
      draw(`[data-key=${key}][data-level="${level}"]`);
    }));
  };

  const panel = () => {
    M.showroom.setRide(rideOf(upgradedCar(def, p.sel ? { ...car.upgrades, [p.sel.key]: p.sel.level } : car.upgrades), car.tune));
    const now = carStats(def.id, car.upgrades), stock = carStats(def.id);
    const q = p.sel && list().find(x => x.key === p.sel.key), o = q?.options[p.sel.level - 1];
    if (o) {
      const next = carStats(def.id, { ...car.upgrades, [q.key]: o.level }), cost = partCost(prof, o.price), short = cost - prof.credits, lock = partLock(car, q, o);
      side.innerHTML = `<h3>${esc(q.name)}: ${esc(o.name)}</h3><dl>${rows(now, next)}</dl>${chart(now, next, 'Now', 'With this part')}
        ${lock ? `<p class="note">${money(cost)}. ${lock.startsWith('After') ? `Buy ${esc(q.options[o.after - 1].name.toLowerCase())} first.` : `Opens at car level ${o.need}. This car is at level ${carLevel(car).level}.`}</p>` : ''}
        <button class="btn" data-act="buypart" ${lock || short > 0 ? 'disabled' : ''}>${lock ? 'Not open yet' : short > 0 ? `${money(short)} short` : `Buy and fit: ${money(cost)}`}</button>`;
      wireChart(side.querySelector('.pchart'), now, next);
      side.querySelector('[data-act=buypart]').addEventListener('click', () => {
        if (lock || prof.credits < cost) return;
        prof.credits -= cost; if (prof.codes) prof.codes.partOff = 0;
        addPart(car, q.key, o.level); fitPart(car, q.key, o.level);
        const at = p.sel; p.sel = null; save(); M.app.audio?.ui('ok');
        draw(`[data-key=${at.key}][data-level="${at.level}"]`);
      });
    } else {
      const any = Object.keys(car.upgrades).length;
      side.innerHTML = `<h3>${any ? 'Standard and now' : 'Standard car'}</h3><dl>${rows(stock, now)}</dl>${chart(stock, now, 'Standard', any ? 'Now' : 'Standard')}
        ${any ? '<button class="btn ghost" data-act="strip">Return to standard</button>' : '<p class="note">Choose a part to see what it changes.</p>'}`;
      wireChart(side.querySelector('.pchart'), stock, now);
      side.querySelector('[data-act=strip]')?.addEventListener('click', () => { car.upgrades = {}; save(); draw(); });
    }
  };
  draw();
}
