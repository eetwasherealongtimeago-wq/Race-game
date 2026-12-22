// In-session overlay: speed, gear and revs; position, laps and timing; standings;
// rally splits, stage progress and pace notes; a track map; short messages.
import { CAR_BY_ID } from '../data/cars.js';

export const fmt = (t, plus = false) => {
  if (t === null || t === undefined || !isFinite(t)) return '–:––.–––';
  const sign = t < 0 ? '-' : plus ? '+' : '';
  t = Math.abs(t);
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${sign}${m}:${s < 10 ? '0' : ''}${s.toFixed(3)}`;
};
export const fmtDelta = d => (d === null || d === undefined || !isFinite(d)) ? '' : `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(d > 99 ? 1 : 2)}`;
const el = (cls, html = '', tag = 'div') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Hud {
  constructor(root, settings) {
    this.settings = settings;
    const r = this.root = el('hud');
    root.appendChild(r);
    r.innerHTML = `
      <div class="h-tl"><div class="h-pos"><b></b><span></span></div><div class="h-lap"></div></div>
      <div class="h-tower"></div>
      <div class="h-tr"><div class="h-time"></div><div class="h-delta"></div><div class="h-rows"></div></div>
      <div class="h-msg"></div>
      <div class="h-big"></div>
      <div class="h-notes"></div>
      <div class="h-stage"><div class="h-stage-bar"><i></i></div></div>
      <canvas class="h-map" width="360" height="360"></canvas>
      <div class="h-dash">
        <div class="h-rev"><i></i></div>
        <div class="h-dash-row"><div class="h-gear"></div><div class="h-speed"><b></b><span></span></div></div>
        <div class="h-aids"><span data-a="abs">ABS</span><span data-a="tcs">TCS</span><span data-a="esc">ESC</span></div>
      </div>
      <div class="h-hint"></div>`;
    const q = s => r.querySelector(s);
    this.e = {
      posB: q('.h-pos b'), posS: q('.h-pos span'), pos: q('.h-pos'), lap: q('.h-lap'), tower: q('.h-tower'), time: q('.h-time'), delta: q('.h-delta'), rows: q('.h-rows'),
      msg: q('.h-msg'), big: q('.h-big'), notes: q('.h-notes'), stage: q('.h-stage'), stageBar: q('.h-stage-bar'), stageFill: q('.h-stage-bar i'),
      map: q('.h-map'), rev: q('.h-rev i'), gear: q('.h-gear'), speedB: q('.h-speed b'), speedS: q('.h-speed span'), aids: [...r.querySelectorAll('.h-aids span')], hint: q('.h-hint'),
    };
    this.msgs = [];
    this.cache = {};
    this.visible = true;
  }

  set(key, node, value, prop = 'textContent') {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    node[prop] = value;
  }

  bind(session) {
    this.s = session;
    this.cache = {};
    this.msgs = [];
    this.e.msg.innerHTML = '';
    const mode = session.mode;
    this.root.dataset.mode = mode;
    this.e.tower.style.display = mode === 'race' ? '' : 'none';
    this.e.pos.style.display = mode === 'race' ? '' : 'none';
    this.e.stage.style.display = mode === 'rally' ? '' : 'none';
    this.e.notes.style.display = mode === 'rally' && this.settings.paceNotes !== false ? '' : 'none';
    if (mode === 'rally') {
      const st = session.stage;
      this.e.stageBar.querySelectorAll('b').forEach(b => b.remove());
      for (const s of st.splits) { const b = document.createElement('b'); b.style.bottom = ((s - st.from) / (st.to - st.from) * 100) + '%'; this.e.stageBar.appendChild(b); }
    }
    this.drawMapBase();
  }

  drawMapBase() {
    const t = this.s.track, st = this.s.stage;
    const a = st ? st.from : 0, b = st ? st.to : t.length;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let s = a; s <= b; s += 10) { const i = t.sampleAt(s); x0 = Math.min(x0, t.px[i]); x1 = Math.max(x1, t.px[i]); z0 = Math.min(z0, t.pz[i]); z1 = Math.max(z1, t.pz[i]); }
    const W = 360, pad = 26, sc = Math.min((W - pad * 2) / (x1 - x0), (W - pad * 2) / (z1 - z0));
    const ox = (W - (x1 - x0) * sc) / 2, oz = (W - (z1 - z0) * sc) / 2;
    this.map = { x: x => ox + (x - x0) * sc, z: z => oz + (z - z0) * sc };
    const c = document.createElement('canvas'); c.width = c.height = W;
    const g = c.getContext('2d');
    g.lineJoin = g.lineCap = 'round';
    const path = () => { g.beginPath(); for (let s = a; s <= b; s += 6) { const i = t.sampleAt(s); const X = this.map.x(t.px[i]), Z = this.map.z(t.pz[i]); s === a ? g.moveTo(X, Z) : g.lineTo(X, Z); } if (t.closed && !st) g.closePath(); };
    g.strokeStyle = 'rgba(10,11,13,0.55)'; g.lineWidth = 14; path(); g.stroke();
    g.strokeStyle = 'rgba(236,235,231,0.92)'; g.lineWidth = 6; path(); g.stroke();
    // start/finish marks
    const mark = (s, col) => { const i = t.sampleAt(s); const X = this.map.x(t.px[i]), Z = this.map.z(t.pz[i]); g.fillStyle = col; g.beginPath(); g.arc(X, Z, 7, 0, 7); g.fill(); };
    mark(a, '#ecebe7'); if (st) mark(b, '#d7262e');
    this.mapBase = c;
  }

  drawMap() {
    const g = this.e.map.getContext('2d');
    g.clearRect(0, 0, 360, 360);
    g.drawImage(this.mapBase, 0, 0);
    const cars = this.s.cars;
    for (let k = cars.length - 1; k >= 0; k--) {
      const c = cars[k];
      const X = this.map.x(c.v.pos.x), Z = this.map.z(c.v.pos.z);
      g.fillStyle = c.isPlayer ? '#d7262e' : '#1b1d20';
      g.strokeStyle = c.isPlayer ? '#fff' : '#ecebe7';
      g.lineWidth = 3;
      g.beginPath(); g.arc(X, Z, c.isPlayer ? 11 : 8, 0, 7); g.fill(); g.stroke();
    }
  }

  message(text, cls = '', ms = 2600) {
    const m = el('h-m ' + cls, text);
    this.e.msg.prepend(m);
    while (this.e.msg.children.length > 3) this.e.msg.lastChild.remove();
    setTimeout(() => { m.classList.add('out'); setTimeout(() => m.remove(), 400); }, ms);
  }

  // session events -> messages
  onEvent(e) {
    const s = this.s;
    switch (e.type) {
      case 'go': this.big('Go', 'go', 900); break;
      case 'count': this.big(String(e.n), 'count', 850); break;
      case 'jumpstart': this.message(s.mode === 'rally' ? 'False start · 10 s penalty' : 'Jump start · 5 s penalty', 'warn', 4000); break;
      case 'sector': this.message(`Sector ${e.k + 1}  ${fmt(e.time).replace(/^0:/, '')}`, !e.valid ? 'dim' : e.ob ? 'purple' : e.pb ? 'green' : '', 2200); break;
      case 'lap': {
        const t = fmt(e.time);
        if (!e.valid) this.message(`Lap ${t} · not counted`, 'dim', 3200);
        else this.message(e.ob && s.mode === 'race' ? `Fastest lap ${t}` : e.pb ? `Best lap ${t}` : `Lap ${t}`, e.ob && s.mode === 'race' ? 'purple' : e.pb ? 'green' : '', 3200);
        if (s.mode === 'race' && e.lap === s.cfg.laps - 1) this.message('Final lap', 'white', 3000);
        break;
      }
      case 'invalid': this.message('Track limits · lap not counted', 'warn', 2600); break;
      case 'split': this.message(`Split ${e.k + 1}  ${fmt(e.time)}  <em class="${e.pos === 1 ? 'purple' : e.delta < 0 ? 'green' : 'red'}">${e.pos === 1 ? 'Fastest' : fmtDelta(e.delta)}</em>  <small>${e.pos}/${e.of}</small>`, '', 4200); break;
      case 'finish':
        if (s.mode === 'rally') this.big(`${fmt(e.time)}<small>${ordinal(e.pos)} of ${e.of}</small>`, 'finish', 5000);
        else this.big(`${ordinal(e.pos)}<small>${fmt(e.time)}</small>`, 'finish', 5000);
        break;
      case 'recover': this.message('Recovered', 'dim', 1200); break;
    }
  }

  big(html, cls, ms) {
    const b = this.e.big;
    b.innerHTML = html; b.className = 'h-big on ' + cls;
    clearTimeout(this._bigT);
    this._bigT = setTimeout(() => { b.className = 'h-big'; }, ms);
  }

  show(on) { this.visible = on; this.root.style.display = on ? '' : 'none'; }

  update(dt, notes) {
    if (!this.visible || !this.s) return;
    const h = this.s.hud();
    const S = this.settings, e = this.e;
    const mph = S.units === 'mph';
    const sp = Math.abs(h.speed) * (mph ? 2.23694 : 3.6);
    this.set('sp', e.speedB, String(Math.round(sp)));
    this.set('spu', e.speedS, mph ? 'mph' : 'km/h');
    this.set('gear', e.gear, h.gear === -1 ? 'R' : h.gear === 0 ? 'N' : String(h.gear));
    const rf = Math.min(1, h.rpm / h.limiter);
    e.rev.style.transform = `scaleX(${rf.toFixed(3)})`;
    this.set('shift', e.rev.parentNode, h.rpm > h.shift * 0.97 ? 'h-rev hot' : 'h-rev', 'className');
    e.aids.forEach(a => { const on = h[a.dataset.a]; if (this.cache['aid' + a.dataset.a] !== on) { this.cache['aid' + a.dataset.a] = on; a.classList.toggle('on', !!on); } });
    // timing
    if (h.mode === 'race') {
      this.set('posb', e.posB, String(h.pos || '–'));
      this.set('poss', e.posS, '/' + h.of);
      this.set('lap', e.lap, h.lap >= h.laps ? 'Finished' : `Lap ${Math.min(h.laps, h.lap + 1)}/${h.laps}`);
      this.set('time', e.time, fmt(h.lapStarted ? Math.max(0, h.lapTime) : 0));
      this.rowsTiming(h);
      this.tower(h);
    } else if (h.mode === 'rally') {
      const stg = h.stage;
      const run = h.phase === 'running' || h.phase === 'finished';
      this.set('time', e.time, fmt(run ? (h.player.finished ? h.player.stageTime : h.raceTime) : 0));
      this.set('lap', e.lap, '');
      const f = Math.max(0, Math.min(1, (h.prog - stg.from) / (stg.to - stg.from)));
      e.stageFill.style.transform = `scaleY(${f.toFixed(4)})`;
      this.set('rows', e.rows, `<div><span>Stage</span><b>${((stg.to - stg.from) / 1000).toFixed(2)} km</b></div><div><span>Left</span><b>${Math.max(0, (stg.to - h.prog) / 1000).toFixed(2)} km</b></div>`, 'innerHTML');
    } else {
      // trial and free: lap timing on circuits
      const timed = h.lapStarted;
      this.set('time', e.time, timed ? fmt(h.lapTime) : '');
      this.set('lap', e.lap, timed ? `Lap ${h.lap + 1}` : this.s.track.closed ? 'Out lap' : '');
      this.rowsTiming(h);
    }
    const d = h.delta;
    const dt2 = d === null ? '' : fmtDelta(d);
    this.set('delta', e.delta, dt2);
    this.set('deltac', e.delta, d === null ? 'h-delta' : d < 0 ? 'h-delta green' : 'h-delta red', 'className');
    if (h.mode === 'trial' && !h.valid) this.set('deltac', e.delta, 'h-delta dim', 'className');
    // hints
    const hint = h.wrong ? 'Wrong way' : h.upside ? `Press ${S.keyHint?.reset || 'R'} to recover` : '';
    this.set('hint', e.hint, hint);
    this.set('hintc', e.hint, hint ? 'h-hint on' : 'h-hint', 'className');
    // map at 15 Hz
    this._mapT = (this._mapT || 0) - dt;
    if (this._mapT <= 0) { this._mapT = 1 / 15; this.drawMap(); }
    if (notes) this.notes(notes);
  }

  rowsTiming(h) {
    const rows = [];
    if (h.last) rows.push(`<div><span>Last</span><b class="${h.last.valid ? '' : 'dim'}">${fmt(h.last.time)}</b></div>`);
    if (isFinite(h.best)) rows.push(`<div><span>Best</span><b>${fmt(h.best)}</b></div>`);
    this.set('rows', this.e.rows, rows.join(''), 'innerHTML');
  }

  tower(h) {
    this._towerT = (this._towerT || 0) - 1;
    if (this._towerT > 0 || !h.order) return;
    this._towerT = 10;
    const rows = h.order.map(c => {
      const gap = c.pos === 1 ? (c.finished ? 'Finished' : 'Leader') : c.gap === null || c.gap === undefined ? '' : fmtDelta(c.gap).replace('−', '-');
      const surname = c.name.split(' ').slice(-1)[0];
      return `<div class="${c.isPlayer ? 'me' : ''}"><i>${c.pos}</i><span>${esc(surname)}</span><em>${gap}</em></div>`;
    });
    this.set('tower', this.e.tower, rows.join(''), 'innerHTML');
  }

  notes(list) {
    const html = list.slice(0, 2).map((n, k) => `<div class="pn${k ? ' next' : ''}">${noteIcon(n)}<b>${esc(n.label)}</b>${n.mods ? `<small>${esc(n.mods)}</small>` : ''}</div>`).join('');
    this.set('notes', this.e.notes, html, 'innerHTML');
  }

  dispose() { this.root.remove(); }
}

export const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

// arrow drawn by severity: tighter corners bend further
function noteIcon(n) {
  if (!n.dir) return `<svg viewBox="0 0 48 48"><path d="M8 34 Q24 6 40 34" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>`;
  const sev = n.sev; // 1 (slowest) .. 6, 0 = hairpin
  const ang = sev === 0 ? 170 : [0, 120, 95, 72, 52, 34, 20][sev];
  const a = ang * Math.PI / 180 * (n.dir > 0 ? 1 : -1);
  const r = 18;
  const x0 = 24 - (n.dir > 0 ? 8 : -8), y0 = 44, y1 = 22;
  const cx = x0 + (n.dir > 0 ? r : -r);
  const ex = cx - Math.cos(a) * r * (n.dir > 0 ? 1 : -1), ey = y1 - Math.sin(Math.abs(a)) * r;
  const hx = ex + Math.sin(a) * 7 * (n.dir > 0 ? 1 : 1), hy = ey - Math.cos(a) * 7;
  return `<svg viewBox="0 0 48 48"><path d="M${x0} ${y0} L${x0} ${y1} A${r} ${r} 0 0 ${n.dir > 0 ? 1 : 0} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="3.2" fill="currentColor"/></svg>`;
}

export function carName(id) { return CAR_BY_ID[id]?.name || id; }
