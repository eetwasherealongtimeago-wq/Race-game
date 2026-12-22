// Garage (owned cars: specs, setup, paint and livery) and dealer (buying cars).
import { CARS, CAR_BY_ID, CLASSES, fullTune, tuneRange, springRates, rideOf } from '../data/cars.js';
import { upgradedCar, partsValue, rideFor } from '../data/upgrades.js';
import { carPrice } from '../game/codes.js';
import { upgradesTab } from './upgrades.js';
import { esc, money, carStats, statRows, seg, slider, wire } from './dom.js';

const TYRE_NAMES = { road: 'Road', sport: 'Sport', slick: 'Slick', gravel: 'Gravel', offroad: 'Off-road', vintage: 'Period cross-ply' };
const SWATCHES = ['#c4161c', '#e85d1a', '#f2b705', '#1d6b3a', '#0f4c81', '#1e90c8', '#6a2c91', '#f4f3ef', '#b9bcc0', '#5a5e63', '#1b1c1e', '#7a1f2b'];
const PATTERNS = [[0, 'None'], [1, 'Twin stripes'], [4, 'Centre stripe'], [2, 'Side band'], [3, 'Two-tone'], [5, 'Side blocks']];
const PAINT_COST = 400;

const pct = v => Math.abs(v - 1) < 0.005 ? 'Standard' : `${v > 1 ? '+' : '−'}${Math.round(Math.abs(v - 1) * 100)}%`;
const mm = v => { const d = Math.round((v - 1) * 100); return d ? `${d > 0 ? '+' : '−'}${Math.abs(d)} mm` : 'Standard'; };
const bar = v => (v ? pct(v) : 'Disconnected');
// setup groups for a car: heading, hint, sliders [key, label, min, max, step, text]
function setupGroups(up, tune) {
  const R = tuneRange(up), [kF, kR] = springRates(up, {}), rate = k => v => `${(k * v * v).toFixed(0)} N/mm`;
  const row = (k, label, step, f) => [k, label, ...R[k], step, f];
  return [
    ['Springs', 'Softer springs find more grip on bumps. Stiffer ones react faster. Softening one end gives that end more grip.', [
      row('springF', 'Front stiffness', 0.01, rate(kF)), row('springR', 'Rear stiffness', 0.01, rate(kR))]],
    ['Dampers', 'Control how fast the springs move. Raise them along with the springs.', [
      row('dampF', 'Front', 0.01, pct), row('dampR', 'Rear', 0.01, pct), row('rebound', 'Rebound', 0.01, pct)]],
    ['Anti-roll bars', 'Hold the car flat in corners. A stiffer rear bar turns in more sharply, a stiffer front bar is steadier.', [
      ...(up.susp.arbF ? [row('arbF', 'Front', 0.05, bar)] : []), ...(up.susp.arbR ? [row('arbR', 'Rear', 0.05, bar)] : [])]],
    ['Ride height', 'Lower rolls less but has less travel before it hits the stops. A lower nose moves downforce forward.', [
      row('rideF', 'Front', 0.01, mm), row('rideR', 'Rear', 0.01, mm)]],
    ['Gearing and steering', '', [
      ['finalDrive', 'Final drive', 0.8, 1.15, 0.01, v => v === 1 ? 'Standard' : v > 1 ? `Shorter ${pct(v)}` : `Longer ${pct(v)}`],
      ['diffLock', 'Differential locking', 0.5, 1.6, 0.05, pct], ['steerLock', 'Steering lock', 0.8, 1.15, 0.01, pct]]],
    ['Brakes and aero', '', [
      ['brakeBias', 'Brake balance', 0.5, 0.75, 0.01, v => `${Math.round(v * 100)}% front`],
      ...(up.aero.clF > 0.2 || up.aero.clR > 0.2 ? [['aero', 'Wing angle', 0.5, 1.5, 0.05, pct]] : [])]],
  ];
}

export function garageScreens(M) {
  const store = () => M.store;

  function garage(p) {
    const prof = store().profile;
    if (!prof.cars.length) {
      const main = M.frame('Garage', `<div class="panel empty"><h2>No cars yet</h2><p>Career events need a car of your own. Open play lets you drive every car.</p><button class="btn" data-act="dealer" autofocus>Go to the dealer</button></div>`);
      main.querySelector('[data-act=dealer]').addEventListener('click', () => M.open('dealer', {}, true));
      return;
    }
    const uid = p.uid || prof.current || prof.cars[0].uid;
    const car = store().car(uid) || prof.cars[0];
    const tab = p.tab || 'specs';
    M.showroom.show(car.id, car.paint, car.livery || null, rideFor(car));
    const def = CAR_BY_ID[car.id], up = upgradedCar(def, car.upgrades);
    const worth = Math.round(def.price * 0.6 + partsValue(car, def) * 0.5);
    car.tune = car.tune || {};
    const t = fullTune(up, car.tune);
    const groups = tab === 'setup' ? setupGroups(up, car.tune) : [];
    if (!up.tyres.options.includes(t.tyre)) t.tyre = def.tyres.type;
    let body = '';
    if (tab === 'specs') {
      const s = carStats(car.id);
      body = `<h3>${esc(s.name)}</h3><p>${esc(s.blurb || '')}</p><dl>${statRows(car.id, car.upgrades).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}<dt>Distance</dt><dd>${((car.odometer || 0) / 1000).toFixed(0)} km</dd></dl>
        ${prof.current === car.uid ? '<p class="note">This is your current car.</p>' : '<button class="btn" data-act="use">Drive this car</button>'}
        <button class="btn ghost" data-act="sell">Sell for ${money(worth)}</button>`;
    } else if (tab === 'setup') {
      const kit = car.upgrades?.susp || up.cls === 'prototype' || up.cls === 'groupc' || up.cls === 'offroad' || up.id === 'polo_wrc';
      body = `<div class="row"><span>Tyres</span>${seg('tyre', up.tyres.options.map(o => [o, TYRE_NAMES[o] || o]), t.tyre)}</div>
        ${groups.map(([h, hint, rows]) => rows.length ? `<section class="tune"><h4>${h}</h4>${hint ? `<p>${hint}</p>` : ''}${rows.map(([k, l, a, b, st, f]) => slider(k, t[k], a, b, st, l, f)).join('')}</section>` : '').join('')}
        ${kit ? '' : '<p class="note">A suspension kit from Upgrades opens a wider range of settings.</p>'}
        <button class="btn ghost" data-act="reset">Reset to standard</button>`;
    } else if (tab === 'paint') {
      const l = car.livery || { pattern: 0, color2: '#f4f3ef', number: 0 };
      body = `<div class="row"><span>Colour</span><div class="sw">${['factory', ...SWATCHES].map(c => `<button class="swatch${(c === 'factory' && !car.paint?.color) || car.paint?.color === c ? ' on' : ''}" data-c="${c}" ${c === 'factory' ? 'aria-label="Factory colour"' : `style="--c:${c}" aria-label="${c}"`}>${c === 'factory' ? 'Factory' : ''}</button>`).join('')}</div></div>
        <div class="row"><span>Livery</span>${seg('pattern', PATTERNS, l.pattern)}</div>
        <div class="row"><span>Livery colour</span><div class="sw">${SWATCHES.map(c => `<button class="swatch2${l.color2 === c ? ' on' : ''}" data-c2="${c}" style="--c:${c}" aria-label="${c}"></button>`).join('')}</div></div>
        <div class="row"><span>Race number</span>${seg('number', [[0, 'None'], [7, '7'], [11, '11'], [23, '23'], [44, '44'], [86, '86']], l.number || 0)}</div>
        <p class="note">Each change of colour or livery costs ${money(PAINT_COST)}.</p>`;
    }
    const main = M.frame('Garage', `
      <div class="panel scroll">
        ${prof.cars.length > 3 && !p.choose ? `<button class="carpick" data-act="choose"><b>${esc(def.name)}</b><span>${esc(CLASSES[def.cls])}${car.uid === prof.current ? ' · current' : ''}</span><em>Change</em></button>` : `<div class="list">${prof.cars.map(c => `<button class="li${c.uid === car.uid ? ' on' : ''}" data-uid="${c.uid}"><b>${esc(CAR_BY_ID[c.id].name)}</b><span>${esc(CLASSES[CAR_BY_ID[c.id].cls])}${c.uid === prof.current ? ' · current' : ''}</span></button>`).join('')}</div>`}
        ${seg('tab', [['specs', 'Car'], ['upgrades', 'Upgrades'], ['setup', 'Setup'], ['paint', 'Paint']], tab)}
        <div class="tabbody">${body}</div>
      </div>${tab === 'upgrades' ? '<aside class="spec"></aside>' : ''}`, tab === 'upgrades' ? { offset: 0.36, cls: 'split upg' } : { offset: 0.22 });
    if (tab === 'upgrades') upgradesTab(M, p, car, def, main.querySelector('.tabbody'), main.querySelector('.spec'));
    main.querySelectorAll('[data-uid]').forEach(b => b.addEventListener('click', () => { p.uid = b.dataset.uid; p.sel = null; p.choose = false; M.render(); }));
    main.querySelector('[data-act=choose]')?.addEventListener('click', () => { p.choose = true; M.render(); M.root.querySelector('.list .on')?.focus(); });
    let pending = null;
    const charge = () => {
      if (pending) return true;
      if (prof.credits < PAINT_COST) { M.toast('Not enough credits'); return false; }
      prof.credits -= PAINT_COST; pending = true; return true;
    };
    wire(main, (k, v) => {
      if (k === 'tab') { p.tab = v; p.uid = car.uid; M.render(); return; }
      if (k === 'tyre') { car.tune.tyre = v; store().save(); return; }
      if (k === 'pattern' || k === 'number') {
        if (!charge()) { M.render(); return; }
        car.livery = { pattern: 0, color2: '#f4f3ef', number: 0, ...car.livery, [k]: +v };
        M.showroom.setPaint(car.paint, car.livery); store().save(); M.root.querySelector('.cr').textContent = money(prof.credits); return;
      }
      car.tune[k] = +v; store().save();
      if (k === 'rideF' || k === 'rideR') M.showroom.setRide(rideOf(up, car.tune));
    }, Object.fromEntries(groups.flatMap(g => g[2]).map(r => [r[0], r[5]])));
    main.querySelectorAll('.swatch').forEach(b => b.addEventListener('click', () => {
      if (!charge()) return;
      car.paint = b.dataset.c === 'factory' ? null : { color: b.dataset.c, amount: 1 };
      M.showroom.setPaint(car.paint || {}, car.livery); store().save(); p.uid = car.uid; M.render();
    }));
    main.querySelectorAll('.swatch2').forEach(b => b.addEventListener('click', () => {
      if (!charge()) return;
      car.livery = { pattern: 1, number: 0, ...car.livery, color2: b.dataset.c2 };
      M.showroom.setPaint(car.paint || {}, car.livery); store().save(); p.uid = car.uid; M.render();
    }));
    main.querySelector('[data-act=use]')?.addEventListener('click', () => { prof.current = car.uid; store().save(); M.render(); });
    main.querySelector('[data-act=reset]')?.addEventListener('click', () => { car.tune = {}; store().save(); M.render(); });
    main.querySelector('[data-act=sell]')?.addEventListener('click', e => {
      const b = e.currentTarget;
      if (!b.dataset.confirm) { b.dataset.confirm = 1; b.textContent = `Confirm sale: ${money(worth)}`; return; }
      prof.credits += worth;
      prof.cars = prof.cars.filter(c => c.uid !== car.uid);
      if (prof.current === car.uid) prof.current = prof.cars[0]?.uid || null;
      store().save(); p.uid = null; M.render();
    });
  }

  function dealer(p) {
    const prof = store().profile;
    const cls = p.cls || 'all';
    const list = CARS.filter(c => cls === 'all' || c.cls === cls).sort((a, b) => a.price - b.price);
    let cur = p.cur && list.some(c => c.id === p.cur) ? p.cur : list[0].id;
    const main = M.frame('Dealer', `
      <div class="panel">
        ${seg('cls', [['all', 'All'], ...Object.entries(CLASSES)], cls)}
        <div class="list scroll">${list.map(c => `<button class="li${c.id === cur ? ' on' : ''}" data-id="${c.id}"><b>${esc(c.name)}</b><span>${money(c.price)}${prof.cars.some(o => o.id === c.id) ? ' · owned' : ''}</span></button>`).join('')}</div>
      </div>
      <aside class="spec"></aside>`, { offset: 0.3, cls: 'split' });
    const spec = main.querySelector('.spec');
    const show = id => {
      cur = id; p.cur = id;
      M.showroom.show(id);
      const s = carStats(id), owned = prof.cars.some(o => o.id === id);
      s.price = carPrice(prof, s.price);
      const afford = prof.credits >= s.price;
      spec.innerHTML = `<h3>${esc(s.name)}</h3><p>${esc(s.blurb || '')}</p><dl>${statRows(id).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        <div class="price"><b>${money(s.price)}</b>${owned ? '<span>In your garage</span>' : afford ? '' : `<span>${money(s.price - prof.credits)} short</span>`}</div>
        <button class="btn" data-act="buy" ${owned || !afford ? 'disabled' : ''}>Buy</button>`;
      spec.querySelector('[data-act=buy]').addEventListener('click', e => {
        const b = e.currentTarget;
        if (!b.dataset.confirm) { b.dataset.confirm = 1; b.textContent = `Confirm: ${money(s.price)}`; return; }
        prof.credits -= s.price; if (prof.codes) prof.codes.carOff = 0;
        const uid = id + '-' + Date.now().toString(36);
        prof.cars.push({ uid, id, paint: null, livery: null, tune: {}, upgrades: {}, parts: {}, odometer: 0, bought: Date.now() });
        if (!prof.current) prof.current = uid;
        store().save();
        M.toast(`${s.name} is in your garage`);
        M.render();
      });
      main.querySelectorAll('.li').forEach(b => b.classList.toggle('on', b.dataset.id === id));
    };
    show(cur);
    wire(main, (k, v) => { p.cls = v; M.render(); });
    main.querySelectorAll('.li').forEach(b => { b.addEventListener('click', () => show(b.dataset.id)); b.addEventListener('focus', () => show(b.dataset.id)); });
    main.querySelector('.li.on')?.focus();
  }

  return { garage, dealer };
}
