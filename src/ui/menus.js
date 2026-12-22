// Menu screens and in-session overlays. Screens render into one root; the showroom
// draws the selected car behind them. Keyboard and gamepad move focus; Esc goes back.
import { CARS, CAR_BY_ID, CLASSES } from '../data/cars.js';
import { LOCATIONS } from '../world/tracks.js';
import { TIMES, TIME_NAMES, WEATHER } from '../render/env.js';
import { Showroom } from '../render/showroom.js';
import { baseTrack } from '../game/worlds.js';
import { quickEvent, ownCar, layoutName } from '../game/events.js';
import { rideFor } from '../data/upgrades.js';
import { DIFFICULTY } from '../game/store.js';
import { CAMERA_NAMES } from '../game/cameras.js';
import { fmt, fmtDelta, ordinal } from './hud.js';
import { esc, money, carStats, statRows, seg, stepper, wire, layoutSvg, moveFocus } from './dom.js';
import { garageScreens } from './garage.js';
import { careerScreens } from './career.js';
import { settingsScreen } from './settings.js';
import { codesScreen, logoTrigger } from './codes.js';
import { MODEL_CREDITS, MODEL_AUTHOR, GROUPC_AUTHOR, TEXTURES, SOFTWARE } from '../data/credits.js';

const WEATHER_NAMES = { clear: 'Clear', cloudy: 'Cloudy', overcast: 'Overcast', rain: 'Rain', storm: 'Storm', fog: 'Fog' };
const MODE_NAMES = { race: 'Race', rally: 'Rally stage', trial: 'Time trial', free: 'Free drive' };
void TIMES; void WEATHER;

export class Menus {
  constructor(app) {
    this.app = app;
    this.root = document.createElement('div');
    this.root.className = 'menu';
    app.ui.appendChild(this.root);
    this.overlay = document.createElement('div');
    this.overlay.className = 'overlay';
    this.overlay.hidden = true;
    app.ui.appendChild(this.overlay);
    this.showroom = new Showroom(app.renderer);
    this.stack = [];
    this.screens = { home: () => this.home(), setup: p => this.setup(p), picker: p => this.picker(p), ...garageScreens(this), ...careerScreens(this), settings: p => settingsScreen(this, p), credits: () => this.credits(), codes: p => codesScreen(this, p), cheats: p => codesScreen(this, p, true) };
    app.menuFrame = dt => { this.showroom.active = this.root.style.display !== 'none' && !this.overlayOpen; this.showroom.frame(dt); this.pollPad(); };
    app.screenResize = () => this.showroom.resize(innerWidth, innerHeight);
    app.onPause = p => (p ? this.pause() : this.closeOverlay());
    app.onSessionEvent = e => { if (e.type === 'complete') setTimeout(() => this.results(e.results), 1600); if (e.type === 'codes') setTimeout(() => { this.quit(); this.open('cheats'); }, 0); };
    app.onSessionError = () => this.open('home');
    app.onDevice = (type, info) => {
      if (type === 'connected') {
        const wheel = info.family === 'wheel' && !Object.values(this.settings.controls.pad).some(b => b?.dev === info.id);
        this.toast(wheel ? `${info.name} connected. Set it up in Settings, Controls.` : `${info.name} connected`);
      } else this.toast(`${info.name} disconnected`);
      if (this.cur?.name === 'settings' && this.root.style.display !== 'none' && !this.app.input.learning) this.render();
    };
    addEventListener('keydown', e => this.key(e));
    this.last = app.store.settings.last || {};
    this.downloads = null;
    globalThis.claude?.use?.('downloads').then(d => { this.downloads = d; }).catch(() => {});
    const tick = e => { const b = e.target.closest?.('button'); if (b && !b.disabled) app.audio?.ui(b.matches('.back,[data-act=back]') ? 'back' : 'click'); };
    this.root.addEventListener('click', tick); this.overlay.addEventListener('click', tick);
    app.ui.addEventListener('focusin', e => { if (e.target.matches?.('button') && this._kbd) app.audio?.ui('move'); });
    addEventListener('keydown', () => { this._kbd = true; }, true); addEventListener('pointerdown', () => { this._kbd = false; }, true);
  }

  get store() { return this.app.store; }
  get settings() { return this.app.settings; }
  get overlayOpen() { return !this.overlay.hidden; }

  // ------------------------------------------------------------ navigation
  open(name, params = {}, replace = false) {
    if (!replace && this.cur) this.stack.push(this.cur);
    this.cur = { name, params };
    this.render();
  }
  back() {
    if (this.cur?.params?.onBack) { this.cur.params.onBack(); return; }
    const prev = this.stack.pop();
    if (prev) { this.cur = prev; this.render(); }
  }
  home0() { this.stack = []; this.cur = { name: 'home', params: {} }; this.render(); }
  render() {
    this.root.style.display = '';
    this.app.state = 'menu';
    this.screens[this.cur.name](this.cur.params);
    this.root.dataset.screen = this.cur.name;
    const f = this.root.querySelector('[autofocus], .nav button, main button');
    f?.focus({ preventScroll: true });
  }
  hide() { this.root.style.display = 'none'; }

  frame(title, body, opts = {}) {
    this.root.innerHTML = `
      <header class="bar">${opts.noBack ? '' : '<button class="back" data-act="back" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" stroke-width="2.4"/></svg></button>'}
        <h1>${title}</h1><div class="cr">${money(this.store.profile.credits)}</div></header>
      <main class="${opts.cls || ''}">${body}</main>`;
    this.root.querySelector('[data-act=back]')?.addEventListener('click', () => this.back());
    this.showroom.offset = opts.offset ?? 0.2;
    this.showroom.zoom = opts.zoom ?? 1;
    return this.root.querySelector('main');
  }

  key(e) {
    if (this.app.state === 'session' && !this.overlayOpen) return;
    if (/INPUT|SELECT/.test(document.activeElement?.tagName) && document.activeElement.type !== 'range' && e.code !== 'Escape') return;
    if (this.app.input.learn) return;
    const root = this.overlayOpen ? this.overlay : this.root;
    const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.code];
    if (k) {
      if (document.activeElement?.type === 'range' && (k === 'left' || k === 'right')) return;
      e.preventDefault(); moveFocus(root, k); return;
    }
    if (e.code === 'Escape' || e.code === 'Backspace') {
      if (this.overlayOpen) { if (this.app.state === 'session' && this.overlay.dataset.kind === 'pause') { e.preventDefault(); this.app.setPaused(false); } return; }
      e.preventDefault(); this.back();
    }
  }

  pollPad() {
    const n = this.app.input.menuNav();
    if (!n) return;
    const root = this.overlayOpen ? this.overlay : this.root;
    if (n === 'ok') document.activeElement?.click();
    else if (n === 'back') { if (this.overlayOpen && this.app.session) this.app.setPaused(false); else if (!this.overlayOpen) this.back(); }
    else moveFocus(root, n);
  }

  // ------------------------------------------------------------ home
  home() {
    const car = this.store.currentCar;
    const showId = car?.id || this.last.carId || 'm3_e30';
    this.showroom.show(showId, car?.paint || this.last.paint, car?.livery, car && rideFor(car));
    this.showroom.orbit.auto = 0.06;
    const items = [['career', 'Career'], ['quick', 'Quick race'], ['trial', 'Time trial'], ['free', 'Free drive'], ['garage', 'Garage'], ['dealer', 'Dealer'], ['records', 'Records'], ['settings', 'Settings']];
    this.root.innerHTML = `
      <div class="home">
        <div class="brand"><svg viewBox="0 0 64 20" aria-hidden="true"><path d="M2 18 C 20 2, 44 2, 62 18" fill="none" stroke="var(--red)" stroke-width="3.4"/></svg><b>Camber</b></div>
        <nav class="nav">${items.map(([k, l]) => `<button data-go="${k}">${l}</button>`).join('')}</nav>
        <div class="carline">${car ? `<small>Your car</small><b>${esc(CAR_BY_ID[car.id].name)}</b><span>${esc(CLASSES[CAR_BY_ID[car.id].cls])} · ${CAR_BY_ID[car.id].year}</span>` : `<small>No car yet</small><b>Visit the dealer to buy one for the career</b>`}</div>
        <div class="cr">${money(this.store.profile.credits)}</div>
        <div class="foot">${this.app.canFullscreen ? '<button class="credits-link" data-act="fs">Full screen</button>' : ''}<claude-share></claude-share><button class="credits-link" data-go="credits">Credits</button></div>
      </div>`;
    logoTrigger(this.root.querySelector('.brand'), () => this.open('codes'));
    this.root.querySelector('[data-act=fs]')?.addEventListener('click', () => this.app.toggleFullscreen());
    this.root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
      const g = b.dataset.go;
      if (g === 'quick') this.open('setup', { mode: 'quick' });
      else if (g === 'trial') this.open('setup', { mode: 'trial' });
      else if (g === 'free') this.open('setup', { mode: 'free' });
      else this.open(g);
    }));
    this.showroom.offset = 0.2;
  }

  credits() {
    const m = MODEL_CREDITS.map(c => `<li><a href="${c.url}" target="_blank" rel="noopener">${esc(c.title)}</a> <span>by <a href="${c.author.url}" target="_blank" rel="noopener">${esc(c.author.name)}</a>, <a href="${c.licUrl}" target="_blank" rel="noopener">${c.lic}</a></span></li>`).join('');
    this.frame('Credits', `
      <div class="panel scroll wide credits">
        <section><h2>Car models</h2>
          <p>Car models by ${MODEL_AUTHOR.name} and ${GROUPC_AUTHOR.name}, converted, reduced and re-rigged for real-time use. The converted models are shared under the same licence as each original.</p>
          <ul>${m}</ul></section>
        <section><h2>Surface textures</h2><p>${TEXTURES.join(', ')} from <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a>, CC0.</p></section>
        <section><h2>Software and type</h2><ul>${SOFTWARE.map(([n, l, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(n)}</a> <span>${l}</span></li>`).join('')}</ul></section>
        <section><h2>Everything else</h2><p>Physics, sound, tracks, terrain, trees and buildings are generated by the game itself.</p>
          <p class="note">Car makes and model names are used only to describe the vehicles; the game is not affiliated with or endorsed by any manufacturer.</p></section>
      </div>`, { offset: 0.27, zoom: 1.45 });
  }

  // ------------------------------------------------------------ event setup
  setup(p) {
    const L = this.last;
    const st = p.state || (p.state = {
      location: L.location || 'circuit', layout: L.layout, carId: L.carId || 'm3_e30', time: L.time || 'afternoon', weather: L.weather || 'clear',
      laps: L.laps || 3, opponents: L.opponents ?? 7, grid: L.grid || 'middle', opponentCars: L.opponentCars || 'class',
      build: L.build || 'own', opponentTuning: L.opponentTuning || 'match',
    });
    if (p.mode === 'trial') st.location = 'circuit';
    const loc = LOCATIONS[st.location];
    if (!loc.layouts.some(l => l.id === st.layout)) st.layout = loc.layouts[0].id;
    const kind = p.mode === 'quick' ? (loc.kind === 'rally' ? 'rally' : 'race') : p.mode;
    const mine = ownCar(this.store, st.carId), own = mine && st.build === 'own' ? mine : null;
    const tuned = own && Object.keys(own.upgrades || {}).length > 0;
    if (own) this.showroom.show(st.carId, own.paint || {}, own.livery || null, rideFor(own)); else this.showroom.show(st.carId, st.paint || {}, null);
    const track = baseTrack(st.location);
    const cards = loc.layouts.map(l => {
      const L2 = track.length;
      const a = l.from ?? 0, b = Math.min(l.to ?? L2, L2);
      const len = ((b - a) / 1000).toFixed(2);
      return `<button class="card${l.id === st.layout ? ' on' : ''}" data-layout="${l.id}">${layoutSvg(track, a, b, l.reverse)}<b>${esc(l.name)}</b><span>${len} km</span></button>`;
    }).join('');
    const cs = carStats(st.carId, own?.upgrades);
    const timeOpts = Object.keys(TIME_NAMES).map(k => [k, TIME_NAMES[k]]);
    const wOpts = Object.keys(WEATHER_NAMES).map(k => [k, WEATHER_NAMES[k]]);
    const tuning = `<div class="row"><span>${kind === 'rally' ? 'Rival' : 'Opponent'} tuning</span>${seg('opponentTuning', [['match', 'Like yours'], ['stock', 'Standard']], st.opponentTuning)}</div>`;
    const title = p.mode === 'quick' ? 'Quick race' : MODE_NAMES[p.mode];
    const main = this.frame(title, `
      <div class="panel scroll">
        ${p.mode === 'trial' ? '' : `<section><h2>Location</h2>${seg('location', Object.values(LOCATIONS).map(l => [l.id, l.name]), st.location)}</section>`}
        <section><h2>${loc.kind === 'rally' ? 'Stage' : 'Layout'}</h2><div class="cards">${cards}</div></section>
        <section><h2>Car</h2><button class="carpick" data-act="car"><b>${esc(cs.name)}</b><span>${esc(cs.cls)} · ${cs.hp} hp · ${cs.mass} kg</span><em>Change</em></button>
          ${mine ? `<div class="row"><span>Version</span>${seg('build', [['own', 'From your garage'], ['stock', 'Showroom']], own ? 'own' : 'stock')}</div>` : ''}</section>
        <section><h2>Conditions</h2><div class="row"><span>Time</span>${seg('time', timeOpts, st.time)}</div><div class="row"><span>Weather</span>${seg('weather', wOpts, st.weather)}</div></section>
        ${kind === 'race' ? `<section><h2>Race</h2>
          <div class="row"><span>Laps</span>${stepper('laps', st.laps, 1, 20)}</div>
          <div class="row"><span>Opponents</span>${stepper('opponents', st.opponents, 0, 9)}</div>
          <div class="row"><span>Opponent cars</span>${seg('opponentCars', [['class', 'Same class'], ['same', 'Same car']], st.opponentCars)}</div>
          ${tuned ? tuning : ''}
          <div class="row"><span>Start</span>${seg('grid', [['back', 'Back'], ['middle', 'Middle'], ['front', 'Pole']], st.grid)}</div>
          <div class="row"><span>Opponents' skill</span>${seg('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]), this.settings.difficulty)}</div></section>` : ''}
        ${kind === 'rally' ? `<section><h2>Rivals</h2><div class="row"><span>Rival crews' pace</span>${seg('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]), this.settings.difficulty)}</div>
          <div class="row"><span>Rival cars</span>${seg('opponentCars', [['class', 'Same class'], ['same', 'Same car']], st.opponentCars)}</div>${tuned ? tuning : ''}</section>` : ''}
      </div>
      <div class="go"><button class="btn" data-act="start" autofocus>Start</button></div>`, { offset: 0.22 });
    wire(main, (k, v) => {
      if (k === 'difficulty') { this.settings.difficulty = v; this.store.save(); return; }
      st[k] = typeof st[k] === 'number' ? +v : v;
      if (k === 'location') { st.layout = null; this.render(); }
      if (k === 'build') { const y = main.querySelector('.panel').scrollTop; this.render(); this.root.querySelector('.panel').scrollTop = y; this.root.querySelector(`[data-seg=build] [data-v=${v}]`)?.focus({ preventScroll: true }); }
    });
    main.querySelectorAll('[data-layout]').forEach(b => b.addEventListener('click', () => {
      st.layout = b.dataset.layout;
      main.querySelectorAll('[data-layout]').forEach(x => x.classList.toggle('on', x === b));
    }));
    main.querySelector('[data-act=car]').addEventListener('click', () => this.open('picker', { cur: st.carId, onPick: id => { st.carId = id; st.paint = null; } }));
    main.querySelector('[data-act=start]').addEventListener('click', () => {
      Object.assign(this.last, st);
      this.store.settings.last = this.last; this.store.save();
      this.runEvent(quickEvent(this.app, { kind, ...st }));
    });
  }

  picker(p) {
    const cls = p.cls || 'all';
    const list = CARS.filter(c => cls === 'all' || c.cls === cls);
    let cur = p.cur;
    const tabs = [['all', 'All'], ...Object.entries(CLASSES)];
    const main = this.frame('Choose a car', `
      <div class="panel">
        ${seg('cls', tabs, cls)}
        <div class="list scroll">${list.map(c => `<button class="li${c.id === cur ? ' on' : ''}" data-id="${c.id}"><b>${esc(c.name)}</b><span>${c.year} · ${carStats(c.id).hp} hp</span></button>`).join('')}</div>
      </div>
      <aside class="spec"></aside>
      <div class="go"><button class="btn" data-act="pick">Select</button></div>`, { offset: 0.3, cls: 'split' });
    const spec = main.querySelector('.spec');
    const show = id => {
      cur = id;
      this.showroom.show(id);
      const s = carStats(id);
      spec.innerHTML = `<h3>${esc(s.name)}</h3><p>${esc(s.blurb || '')}</p><dl>${statRows(id).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
      main.querySelectorAll('.li').forEach(b => b.classList.toggle('on', b.dataset.id === id));
    };
    show(cur && list.some(c => c.id === cur) ? cur : list[0].id);
    wire(main, (k, v) => { p.cls = v; p.cur = cur; this.render(); });
    main.querySelectorAll('.li').forEach(b => { b.addEventListener('click', () => show(b.dataset.id)); b.addEventListener('focus', () => show(b.dataset.id)); b.addEventListener('dblclick', () => { p.onPick(cur); this.back(); }); });
    main.querySelector('[data-act=pick]').addEventListener('click', () => { p.onPick(cur); this.back(); });
    main.querySelector('.li.on')?.focus();
  }

  // ------------------------------------------------------------ running events
  async runEvent(ev) {
    this.event = ev;
    this.hide();
    this.closeOverlay();
    this.showroom.active = false;
    const s = await ev.start();
    if (!s) { this.root.style.display = ''; this.toast('This event could not be loaded.'); }
  }

  toast(text) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
    this.app.ui.appendChild(t); setTimeout(() => t.remove(), 3200);
  }

  openOverlay(kind, html) {
    this.overlay.hidden = false;
    this.overlay.dataset.kind = kind;
    this.overlay.innerHTML = html;
    this.app.input.mouse.armed = false;
    this.app.blockPause = kind !== 'pause';
    return this.overlay;
  }
  closeOverlay() {
    this.overlay.hidden = true; this.overlay.innerHTML = '';
    this.app.blockPause = false;
    if (this.app.session) this.app.input.mouse.armed = true;
  }

  pause() {
    const s = this.app.session;
    if (!s) return;
    const modes = s.rig.modesFor(s.player).map(m => [m, CAMERA_NAMES[m]]);
    const ov = this.openOverlay('pause', `
      <div class="modal">
        <h2>Paused</h2><p>${esc(this.event?.subtitle() || '')}</p>
        <div class="stack">
          <button class="btn" data-act="resume" autofocus>Resume</button>
          ${this.event?.def.champId && this.event.def.kind === 'rally' ? '' : '<button class="btn ghost" data-act="restart">Restart</button>'}
          <button class="btn ghost" data-act="replay">Replay</button>
          <button class="btn ghost" data-act="photo">Photo mode</button>
          <button class="btn ghost" data-act="settings">Settings</button>
          ${this.app.canFullscreen ? '<button class="btn ghost" data-act="fs">Full screen</button>' : ''}
          <button class="btn ghost" data-act="quit">${this.event?.def.champId ? 'Retire from event' : 'Quit to menu'}</button>
        </div>
        <div class="row"><span>Camera</span>${seg('cam', modes, s.rig.mode)}</div>
      </div>`);
    ov.querySelector('[autofocus]').focus();
    wire(ov, (k, v) => { s.rig.set(v); this.settings.camera = v; this.store.save(); });
    const act = (a, f) => ov.querySelector(`[data-act=${a}]`)?.addEventListener('click', f);
    act('resume', () => this.app.setPaused(false));
    act('restart', () => { this.closeOverlay(); this.event.stage = Math.max(0, this.event.stage); this.runEvent(this.event); });
    act('replay', () => { this.closeOverlay(); this.app.session.setPaused(false); this.replayUi(); });
    act('photo', () => { this.closeOverlay(); this.app.session.setPaused(false); this.photoUi(); });
    act('settings', () => { this.closeOverlay(); this.root.style.display = ''; this.open('settings', { inSession: true, onBack: () => { this.hide(); this.app.state = 'session'; this.pause(); } }); this.app.state = 'session'; });
    act('fs', () => this.app.toggleFullscreen());
    act('quit', () => this.quit());
  }

  quit() {
    this.closeOverlay();
    this.app.endSession();
    this.event = null;
    this.home0();
  }

  // ------------------------------------------------------------ results
  results(sum0) {
    const ev = this.event;
    if (!ev || !this.app.session) return;
    const sum = ev.complete(sum0);
    const r = sum.res;
    let table = '', head = '';
    const carCell = id => `<td class="car">${esc(CAR_BY_ID[id]?.name || '')}</td>`;
    if (r.mode === 'race') {
      head = `${ordinal(r.pos)} of ${r.of}`;
      const lead = r.table[0]?.time;
      table = `<table><thead><tr><th>Pos</th><th>Driver</th><th class="car">Car</th><th>Time</th><th>Best lap</th></tr></thead><tbody>${r.table.map(t => `<tr class="${t.player ? 'me' : ''}"><td>${t.pos}</td><td>${esc(t.name)}</td>${carCell(t.carId)}<td>${t.time ? (t.pos === 1 ? fmt(t.time) : fmtDelta(t.time - lead)) : `${t.laps} laps`}</td><td>${isFinite(t.best) ? fmt(t.best) : '–'}</td></tr>`).join('')}</tbody></table>`;
    } else if (r.mode === 'rally') {
      head = `Stage ${sum.stage + 1}: ${ordinal(r.pos)} of ${r.of}`;
      const lead = r.table[0]?.time;
      table = `<h3>Stage</h3><table><thead><tr><th>Pos</th><th>Crew</th><th class="car">Car</th><th>Time</th><th>Gap</th></tr></thead><tbody>${r.table.map((t, i) => `<tr class="${t.player ? 'me' : ''}"><td>${i + 1}</td><td>${esc(t.name)}</td>${carCell(t.carId)}<td>${fmt(t.time)}</td><td>${i ? fmtDelta(t.time - lead) : ''}</td></tr>`).join('')}</tbody></table>`;
      if (sum.stages > 1) table += `<h3>Overall after stage ${sum.stage + 1}</h3><table><tbody>${sum.overall.map(t => `<tr class="${t.player ? 'me' : ''}"><td>${t.pos}</td><td>${esc(t.name)}</td>${carCell(t.carId)}<td>${fmt(t.time)}</td><td>${t.pos > 1 ? fmtDelta(t.gap) : ''}</td></tr>`).join('')}</tbody></table>`;
      if (r.penalty) head += ` · ${r.penalty} s penalty`;
    } else {
      head = isFinite(r.best) ? `Best lap ${fmt(r.best)}` : 'Session over';
      table = r.lapTimes?.length ? `<table><tbody>${r.lapTimes.map((l, i) => `<tr class="${l.time === r.best ? 'me' : ''}"><td>Lap ${i + 1}</td><td>${fmt(l.time)}${l.valid ? '' : ' <small>not counted</small>'}</td></tr>`).join('')}</tbody></table>` : '';
    }
    const career = sum.prize !== undefined ? `<div class="earn"><div><span>Points</span><b>${sum.points}</b></div><div><span>Prize</span><b>${money(sum.prize)}</b></div>${sum.bonus ? `<div><span>Champion</span><b>${money(sum.bonus)}</b></div>` : ''}${sum.champPos ? `<div><span>Championship</span><b>${ordinal(sum.champPos)}</b></div>` : ''}</div>` : '';
    const more = ev.isRally && !ev.done;
    const ov = this.openOverlay('results', `
      <div class="modal wide">
        <h2>${head}</h2>${sum.newRecord ? '<p class="rec">New personal record</p>' : ''}
        ${career}
        <div class="scroll tbl">${table}</div>
        <div class="stack row2">
          <button class="btn" data-act="next" autofocus>${more ? 'Service and next stage' : 'Continue'}</button>
          <button class="btn ghost" data-act="replay">Replay</button>
          ${!ev.def.champId && !ev.isRally ? '<button class="btn ghost" data-act="again">Race again</button>' : ''}
        </div>
      </div>`);
    ov.querySelector('[autofocus]').focus();
    const me = ov.querySelector('.tbl tr.me'), box = ov.querySelector('.tbl');
    if (me && box) box.scrollTop = Math.max(0, me.offsetTop - box.clientHeight / 2);
    ov.querySelector('[data-act=replay]').addEventListener('click', () => { this.closeOverlay(); this.replayUi(() => this.reopenResults(ov.innerHTML)); });
    ov.querySelector('[data-act=again]')?.addEventListener('click', () => { ev.stage = 0; ev.done = false; this.runEvent(ev); });
    ov.querySelector('[data-act=next]').addEventListener('click', () => {
      if (more) this.service();
      else { this.quit(); if (ev.def.champId) this.open('champ', { id: ev.def.champId }); }
    });
  }

  reopenResults(html) {
    const ov = this.openOverlay('results', html);
    // rebinding the same buttons: simplest is to rebuild from the event's last summary
    ov.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.act;
      if (a === 'replay') { this.closeOverlay(); this.replayUi(() => this.reopenResults(html)); }
      else if (a === 'again') { this.event.stage = 0; this.event.done = false; this.runEvent(this.event); }
      else if (a === 'next') { if (this.event.isRally && !this.event.done) this.service(); else { const ev = this.event; this.quit(); if (ev.def.champId) this.open('champ', { id: ev.def.champId }); } }
    }));
    ov.querySelector('button')?.focus();
  }

  // between rally stages: repair within a time budget
  service() {
    const ev = this.event;
    const d = ev.damage || { engine: 0, steer: 0, susp: 0, gearbox: 0, zones: [0, 0, 0, 0] };
    const parts = [['engine', 'Engine', 12], ['susp', 'Suspension', 10], ['steer', 'Steering alignment', 6], ['gearbox', 'Gearbox', 14], ['body', 'Bodywork', 8]];
    const level = k => k === 'body' ? Math.min(1, (d.zones || []).reduce((a, b) => a + b, 0) / 2) : Math.abs(d[k] || 0);
    const budget = 30;
    const chosen = new Set(parts.filter(([k]) => level(k) > 0.02).map(([k]) => k));
    const draw = () => {
      let used = 0;
      for (const [k, , m] of parts) if (chosen.has(k)) used += Math.ceil(m * level(k));
      const ov = this.openOverlay('service', `
        <div class="modal">
          <h2>Service</h2><p>${budget} minutes for repairs before stage ${ev.stage + 1}. Time over the limit is added as a penalty.</p>
          <div class="parts">${parts.map(([k, n, m]) => { const l = level(k); return `<button class="part${chosen.has(k) ? ' on' : ''}" data-k="${k}" ${l < 0.02 ? 'disabled' : ''}><span>${n}</span><i><b style="width:${Math.round(l * 100)}%"></b></i><em>${l < 0.02 ? 'OK' : Math.ceil(m * l) + ' min'}</em></button>`; }).join('')}</div>
          <p class="used ${used > budget ? 'red' : ''}">${used} of ${budget} minutes${used > budget ? ` · ${(used - budget) * 10} s penalty` : ''}</p>
          <div class="stack"><button class="btn" data-act="go" autofocus>Start stage ${ev.stage + 1}</button></div>
        </div>`);
      ov.querySelectorAll('.part').forEach(b => b.addEventListener('click', () => { const k = b.dataset.k; chosen.has(k) ? chosen.delete(k) : chosen.add(k); draw(); }));
      ov.querySelector('[data-act=go]').addEventListener('click', () => {
        for (const k of chosen) { if (k === 'body') d.zones = [0, 0, 0, 0]; else d[k] = 0; }
        d.total = Math.min(1, (d.zones || [0]).reduce((a, b) => a + b, 0) / 2.2);
        ev.damage = d;
        const over = Math.max(0, used - budget) * 10;
        if (over) ev.totals.set(ev.def.player.name || 'You', (ev.totals.get(ev.def.player.name || 'You') || 0) + over);
        this.runEvent(ev);
      });
      ov.querySelector('[autofocus]')?.focus();
    };
    draw();
  }

  // ------------------------------------------------------------ replay and photo
  replayUi(onExit) {
    const app = this.app, s = app.session;
    app.startReplay();
    const R = app.replay;
    const modes = ['tv', 'chase', 'far', 'hood', 'cockpit', 'orbit'].filter(m => m !== 'cockpit' || s.player.geo.steer).map(m => [m, CAMERA_NAMES[m]]);
    const el = document.createElement('div');
    el.className = 'replay';
    el.innerHTML = `
      <div class="rbar">
        <button data-act="play" aria-label="Play or pause"><svg viewBox="0 0 24 24"><path d="M7 5v14l12-7z" fill="currentColor"/></svg></button>
        <input type="range" data-act="seek" min="0" max="1000" value="0" aria-label="Position">
        <span class="rt num"></span>
        ${seg('speed', [[0.25, '¼×'], [0.5, '½×'], [1, '1×'], [2, '2×']], 1)}
      </div>
      <div class="rbar">
        ${seg('cam', modes, 'tv')}
        ${s.cars.length > 1 ? '<button class="btn ghost sm" data-act="prev">Previous car</button><button class="btn ghost sm" data-act="next">Next car</button>' : ''}
        <span class="who"></span>
        <button class="btn ghost sm" data-act="photo">Photo</button>
        <button class="btn sm" data-act="exit">Done</button>
      </div>`;
    app.ui.appendChild(el);
    this.replayEl = el;
    const seek = el.querySelector('[data-act=seek]'), rt = el.querySelector('.rt'), who = el.querySelector('.who');
    let dragging = false;
    seek.addEventListener('input', () => { dragging = true; R.seek(R.rec.start + (R.rec.end - R.rec.start) * seek.value / 1000); s.rig.reset = true; });
    seek.addEventListener('change', () => { dragging = false; });
    wire(el, (k, v) => { if (k === 'speed') R.speed = +v; else { s.rig.set(v); s.rig.orbit.auto = true; } });
    el.querySelector('[data-act=play]').addEventListener('click', () => { if (R.t >= R.rec.end) R.seek(R.rec.start); R.playing = !R.playing; });
    const target = d => { R.target = ((R.target ?? 0) + d + s.cars.length) % s.cars.length; s.rig.reset = true; };
    el.querySelector('[data-act=prev]')?.addEventListener('click', () => target(-1));
    el.querySelector('[data-act=next]')?.addEventListener('click', () => target(1));
    el.querySelector('[data-act=photo]').addEventListener('click', () => { R.playing = false; this.photoUi(); });
    const exit = () => { clearInterval(tick); el.remove(); this.replayEl = null; app.stopReplay(); if (onExit) onExit(); else { app.setPaused(true); } };
    el.querySelector('[data-act=exit]').addEventListener('click', exit);
    const tick = setInterval(() => {
      if (!app.replay) return;
      if (!dragging) seek.value = Math.round((R.t - R.rec.start) / Math.max(1e-3, R.rec.end - R.rec.start) * 1000);
      rt.textContent = fmt(R.t - R.rec.start);
      who.textContent = s.cars[R.target ?? 0].name;
    }, 100);
  }

  photoUi() {
    const app = this.app, s = app.session;
    const wasReplay = !!app.replay;
    if (!wasReplay) { app.startReplay(); app.replay.seek(app.replay.rec.end); }
    app.replay.playing = false;
    const prevMode = s.rig.mode;
    s.rig.set('orbit');
    const o = s.rig.orbit;
    o.auto = false; o.fov = s.camera.fov;
    if (this.replayEl) this.replayEl.hidden = true;
    const el = document.createElement('div');
    el.className = 'photo';
    el.innerHTML = `
      <div class="pbar">
        <label class="sl"><span>Lens</span><input type="range" data-k="fov" min="12" max="80" step="1" value="${Math.round(o.fov)}"></label>
        <label class="sl"><span>Exposure</span><input type="range" data-k="exp" min="-1.5" max="1.5" step="0.05" value="0"></label>
        <label class="sl"><span>Height</span><input type="range" data-k="pitch" min="0.02" max="1.2" step="0.01" value="${o.pitch}"></label>
        <button class="btn ghost sm" data-act="hide">Hide controls</button>
        ${this.downloads ? '<button class="btn sm" data-act="save">Save image</button>' : ''}
        <button class="btn ghost sm" data-act="done">Done</button>
      </div>`;
    app.ui.appendChild(el);
    const cv = app.renderer.domElement;
    let id = null, lx = 0, ly = 0;
    const down = e => { if (e.target !== cv) return; id = e.pointerId; lx = e.clientX; ly = e.clientY; cv.setPointerCapture(id); };
    const move = e => { if (e.pointerId !== id) return; o.yaw -= (e.clientX - lx) * 0.006; o.pitch = Math.max(0.02, Math.min(1.2, o.pitch + (e.clientY - ly) * 0.004)); lx = e.clientX; ly = e.clientY; };
    const up = e => { if (e.pointerId === id) id = null; };
    const wheel = e => { o.dist = Math.max(2.5, Math.min(40, o.dist * (1 + Math.sign(e.deltaY) * 0.08))); };
    cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('wheel', wheel, { passive: true });
    el.querySelectorAll('input').forEach(i => i.addEventListener('input', () => {
      if (i.dataset.k === 'fov') o.fov = +i.value;
      if (i.dataset.k === 'exp') s.env.exposure = 2 ** +i.value;
      if (i.dataset.k === 'pitch') o.pitch = +i.value;
    }));
    el.querySelector('[data-act=hide]').addEventListener('click', () => { el.classList.add('gone'); const show = () => { el.classList.remove('gone'); removeEventListener('keydown', show); cv.removeEventListener('click', show); }; setTimeout(() => { addEventListener('keydown', show); cv.addEventListener('click', show); }, 50); });
    el.querySelector('[data-act=save]')?.addEventListener('click', () => this.saveImage());
    el.querySelector('[data-act=done]').addEventListener('click', () => {
      cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('wheel', wheel);
      el.remove(); s.env.exposure = 1; o.fov = undefined;
      if (wasReplay) { this.replayEl.hidden = false; s.rig.set(prevMode); }
      else { app.stopReplay(); app.setPaused(true); }
    });
  }

  async saveImage() {
    const app = this.app, s = app.session;
    app.renderer.render(s.scene, s.camera);
    const blob = await new Promise(r => app.renderer.domElement.toBlob(r, 'image/png'));
    const name = `camber-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
    if (!this.downloads) { this.toast('Saving images is not available here'); return; }
    try { await this.downloads.save({ filename: name, data: blob }); this.toast('Image saved'); }
    catch (e) { this.toast('Image not saved'); }
  }
}

export { MODE_NAMES, layoutName };
