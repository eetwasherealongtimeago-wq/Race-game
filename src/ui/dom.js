// Small UI helpers shared by the menu screens.
import { CAR_BY_ID, CLASSES } from '../data/cars.js';
import { upgradedCar, ratingOf } from '../data/upgrades.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = n => 'Cr ' + Math.round(n).toLocaleString('en-GB');

// figures for a car, with its fitted upgrades if given
export function carStats(id, upgrades) {
  const c = upgradedCar(CAR_BY_ID[id], upgrades);
  let pk = 0, rpmAt = 0, tq = 0;
  for (const [rpm, t] of c.engine.curve) { const p = rpm * t; if (p > pk) { pk = p; rpmAt = rpm; } tq = Math.max(tq, t); }
  const kw = pk * Math.PI / 30 / 1000 + (c.hybrid ? (c.hybrid.kw ?? 120) * 0.6 : 0);
  return {
    name: c.name, year: c.year, cls: CLASSES[c.cls], hp: Math.round(kw / 0.7457), kw: Math.round(kw), rpm: rpmAt, tq: Math.round(tq), mass: c.mass,
    drive: c.drive, gears: c.gearbox.ratios.length, box: { sequential: 'sequential', hpattern: 'manual', dct: 'dual-clutch', auto: 'automatic' }[c.gearbox.type] || 'manual',
    pi: ratingOf(c), grip: c.tyres.grip ?? 1, down: c.aero.clF + c.aero.clR, brakeG: c.brakeG ?? 1.3, shift: c.gearbox.shiftTime, curve: c.engine.curve, limiter: c.engine.limiter, price: c.price, blurb: c.blurb, ratio: Math.round(c.mass / (kw / 0.7457) * 10) / 10,
  };
}

export const statRows = (id, upgrades) => {
  const s = carStats(id, upgrades);
  return [['Power', `${s.hp} hp`], ['Torque', `${s.tq} Nm`], ['Weight', `${s.mass} kg`], ['Drive', s.drive], ['Gearbox', `${s.gears}-speed ${s.box}`], ['Rating', s.pi]];
};

// segmented control: options [[value, label]]
export const seg = (name, opts, cur) => `<div class="seg" data-seg="${name}" role="radiogroup">${opts.map(([v, l]) => `<button role="radio" aria-checked="${String(v) === String(cur)}" class="${String(v) === String(cur) ? 'on' : ''}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

export const stepper = (name, v, min, max, fmt = x => x) => `<div class="step" data-step="${name}" data-min="${min}" data-max="${max}" data-v="${v}"><button data-d="-1" aria-label="Fewer">−</button><b>${esc(fmt(v))}</b><button data-d="1" aria-label="More">+</button></div>`;

export const slider = (name, v, min, max, step, label, fmt) => `<label class="sl"><span>${esc(label)}</span><input type="range" data-sl="${name}" min="${min}" max="${max}" step="${step}" value="${v}"><em>${esc(fmt ? fmt(v) : v)}</em></label>`;

// wire segs, steppers and sliders inside a root: onChange(name, value)
export function wire(root, onChange, fmts = {}) {
  root.querySelectorAll('[data-seg]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    g.querySelectorAll('button').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
    onChange(g.dataset.seg, b.dataset.v);
  }));
  root.querySelectorAll('[data-step]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const v = Math.max(+g.dataset.min, Math.min(+g.dataset.max, +g.dataset.v + +b.dataset.d));
    g.dataset.v = v; g.querySelector('b').textContent = (fmts[g.dataset.step] || (x => x))(v);
    onChange(g.dataset.step, v);
  }));
  root.querySelectorAll('[data-sl]').forEach(i => i.addEventListener('input', () => {
    const f = fmts[i.dataset.sl] || (x => x);
    i.nextElementSibling.textContent = f(+i.value);
    onChange(i.dataset.sl, +i.value);
  }));
}

// Map of a layout as an SVG path (for setup cards and event screens)
export function layoutSvg(track, from = 0, to = track.length, reverse = false, w = 220, h = 140) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  const pts = [];
  for (let s = from; s <= to; s += 12) { const i = track.sampleAt(s); pts.push([track.px[i], track.pz[i]]); }
  for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  const pad = 10, sc = Math.min((w - pad * 2) / (x1 - x0), (h - pad * 2) / (z1 - z0));
  const ox = (w - (x1 - x0) * sc) / 2, oz = (h - (z1 - z0) * sc) / 2;
  const P = pts.map(([x, z]) => [(ox + (x - x0) * sc).toFixed(1), (oz + (z - z0) * sc).toFixed(1)]);
  const d = 'M' + P.map(p => p.join(' ')).join('L') + (track.closed && from === 0 && to >= track.length - 1 ? 'Z' : '');
  const a = reverse ? P[P.length - 1] : P[0], b = reverse ? P[0] : P[P.length - 1];
  return `<svg viewBox="0 0 ${w} ${h}" class="map" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${a[0]}" cy="${a[1]}" r="5" fill="var(--ink)"/>${track.closed ? '' : `<circle cx="${b[0]}" cy="${b[1]}" r="5" fill="var(--red)"/>`}</svg>`;
}

// Keyboard and gamepad focus movement inside the active screen
export function focusables(root) {
  return [...root.querySelectorAll('button:not([disabled]), input, select, [tabindex="0"]')].filter(e => e.offsetParent !== null && !e.closest('[hidden]'));
}

export function moveFocus(root, dir) {
  const list = focusables(root);
  if (!list.length) return;
  const cur = document.activeElement;
  let i = list.indexOf(cur);
  if (dir === 'left' || dir === 'right') {
    if (cur?.type === 'range') { cur.value = +cur.value + (dir === 'right' ? 1 : -1) * (+cur.step || 1); cur.dispatchEvent(new Event('input')); return; }
    const g = cur?.closest('.seg, .step');
    if (g) { const bs = [...g.querySelectorAll('button')]; const k = bs.indexOf(cur) + (dir === 'right' ? 1 : -1); if (bs[k]) { bs[k].focus(); if (g.classList.contains('seg')) bs[k].click(); } return; }
  }
  if (dir === 'up' || dir === 'left') i = i <= 0 ? list.length - 1 : i - 1;
  else i = i < 0 ? 0 : (i + 1) % list.length;
  list[i].focus();
  list[i].scrollIntoView?.({ block: 'nearest' });
}
