// Prize wheel. Slices are drawn to the size of their odds, so the picture is the real chance.
import { PRIZES } from '../game/codes.js';
import { esc } from './dom.js';

// the two greys alternate around the coloured slices
const tone = i => PRIZES[i].kind || (PRIZES.slice(0, i).filter(p => !p.kind).length % 2 ? 'odd' : 'even');
const R = 100, TAU = Math.PI * 2;
const at = (a, r) => `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`;
const edges = PRIZES.reduce((l, p) => [...l, l[l.length - 1] + p.odds / 100 * TAU], [0]);

export function wheelSvg(angle = 0) {
  const slices = PRIZES.map((p, i) => {
    const a = edges[i], b = edges[i + 1], m = (a + b) / 2;
    return `<path class="${tone(i)}" d="M0 0L${at(a, R)}A${R} ${R} 0 0 1 ${at(b, R)}Z"/>
      <text class="t-${tone(i)}" transform="rotate(${(m * 360 / TAU - 90).toFixed(2)})" x="${R - 10}" y="0" dy=".35em">${esc(p.tag)}</text>`;
  }).join('');
  return `<div class="wheel" role="img" aria-label="Prize wheel"><svg viewBox="-104 -104 208 208">
    <g class="disc" transform="rotate(${angle.toFixed(2)})">${slices}<circle r="${R}" class="rim"/></g><circle r="15" class="hub"/></svg>
    <svg class="pin" viewBox="0 0 20 24"><path d="M1 1h18L10 23Z"/></svg></div>`;
}

const rows = L => `<dl class="odds">${L.map(([name, odds, won]) => `<dt${won ? ' class="won"' : ''}>${esc(name)}</dt><dd>${odds}%</dd>`).join('')}</dl>`;
export const oddsList = (won, cars, wonCar) => rows(PRIZES.map((p, i) => [p.name, p.odds, i === won]))
  + (cars.length ? `<h3 class="oddsh">If you win a car</h3>${rows(cars.map(({ car, odds }) => [car.name, odds.toFixed(1), car.id === wonCar]))}` : '');

// Turns the disc until `index` is under the pointer; resolves with the final angle.
// Resolves with null if the wheel leaves the page first.
export function turnWheel(root, index, { from = 0, tick, rnd = Math.random } = {}) {
  const disc = root.querySelector('.disc'), pin = root.querySelector('.pin');
  // stop anywhere inside the slice, clear of its edges
  const stop = edges[index] + (edges[index + 1] - edges[index]) * (0.15 + rnd() * 0.7), a0 = from / 360 * TAU;
  const end = TAU * (Math.ceil(a0 / TAU) + 6) - stop;
  const show = a => disc.setAttribute('transform', `rotate(${(a * 360 / TAU).toFixed(2)})`);
  const final = (end * 360 / TAU) % 360;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { show(end); return Promise.resolve(final); }
  const T = 5600, sliceAt = a => { const x = ((-a % TAU) + TAU) % TAU; return edges.findIndex((e, i) => x < edges[i + 1]); };
  return new Promise(done => {
    let t0 = 0, last = sliceAt(a0), bend = 0, prev = 0, heard = 0;
    const step = now => {
      if (!disc.isConnected) return done(null);
      t0 ||= now;
      const u = Math.min(1, (now - t0) / T), a = a0 + (end - a0) * (1 - (1 - u) ** 3.2), s = sliceAt(a), dt = Math.min(50, now - (prev || now)); prev = now;
      show(a);
      if (s !== last) { last = s; bend = 1; if (now - heard > 45) { heard = now; tick?.(); } }
      bend *= Math.exp(-dt / 70);
      pin.style.transform = `translateX(-50%) rotate(${(-bend * 16).toFixed(1)}deg)`;
      if (u < 1) requestAnimationFrame(step); else done(final);
    };
    requestAnimationFrame(step);
  });
}
