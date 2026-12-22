// Events: what the player chose to drive, as a sequence of sessions. A quick race is
// one session; a rally event runs its stages in order with service between them; a
// career round adds points, prize money and standings. Results feed records and stats.
import { LOCATIONS } from '../world/tracks.js';
import { DRIVERS } from '../ai/driver.js';
import { CAR_BY_ID, gridPaints } from '../data/cars.js';
import { CHAMP_BY_ID, POINTS, championshipField } from '../data/career.js';
import { DIFFICULTY } from './store.js';

export const layoutName = (loc, id) => LOCATIONS[loc].layouts.find(l => l.id === id)?.name || id;

export class EventRunner {
  // def: { kind, location, layouts: [ids], laps, time, weather, player, field, rivals, champId, round, opponents, grid }
  constructor(app, def) {
    this.app = app;
    this.def = def;
    this.stage = 0;
    this.totals = new Map(); // rally: name -> total time
    this.stageResults = [];
    this.damage = null;
    this.done = false;
  }

  get store() { return this.app.store; }
  get isRally() { return this.def.kind === 'rally'; }
  get stageCount() { return this.def.layouts.length; }

  config() {
    const d = this.def, s = this.app.settings;
    const layout = d.layouts[this.stage];
    const cfg = {
      mode: d.kind, location: d.location, layout, laps: d.laps, time: d.time, weather: d.weather, grid: d.grid || 'middle',
      player: { ...d.player, damage: this.damage, name: d.player.name || 'You' },
      difficulty: DIFFICULTY[s.difficulty]?.pace ?? 0.95,
      title: this.title(), subtitle: this.subtitle(), stageIndex: this.stage,
      seed: (d.seed || 1) + this.stage * 977, bot: this.app.test?.bot || undefined,
    };
    if (d.kind === 'race') cfg.field = d.field;
    if (d.kind === 'rally') cfg.rivals = d.rivals;
    if (d.kind === 'trial') cfg.ghostData = this.loadGhost();
    return cfg;
  }

  title() {
    const d = this.def;
    if (d.champId) return `${CHAMP_BY_ID[d.champId].name} · Round ${d.round + 1}`;
    return { race: 'Race', rally: 'Rally', trial: 'Time trial', free: 'Free drive' }[d.kind];
  }

  subtitle() {
    const d = this.def, lay = d.layouts[this.stage];
    const loc = LOCATIONS[d.location].name;
    if (d.kind === 'rally') return `${loc} · Stage ${this.stage + 1} of ${this.stageCount}: ${layoutName(d.location, lay)}`;
    if (d.kind === 'race') return `${loc} ${layoutName(d.location, lay)} · ${d.laps} laps`;
    return `${loc} ${layoutName(d.location, lay)}`;
  }

  start() { return this.app.startSession(this.config()); }

  key(layout = this.def.layouts[this.stage]) { return `${this.def.location}/${layout}`; }

  // ghosts are kept per layout and car, quantised to keep storage small
  loadGhost() {
    const g = this.store.profile.ghosts?.[this.key() + '/' + this.def.player.carId];
    if (!g) return null;
    try {
      const bin = atob(g.b64), n = bin.length / 2;
      const i16 = new Int16Array(n);
      for (let k = 0; k < n; k++) i16[k] = bin.charCodeAt(k * 2) | (bin.charCodeAt(k * 2 + 1) << 8);
      const data = new Float32Array(n);
      for (let k = 0; k < n; k++) { const c = k % 8; data[k] = c < 3 ? i16[k] / g.sp + g.o[c] : c < 7 ? i16[k] / 32767 : i16[k] / 100; }
      return { hz: g.hz, data };
    } catch (e) { return null; }
  }

  saveGhost(ghost) {
    if (!ghost) return;
    const d = ghost.data, n = d.length;
    const o = [d[0], d[1], d[2]], sp = 15; // positions relative to the first frame, 1/15 m steps
    const i16 = new Int16Array(n);
    for (let k = 0; k < n; k++) { const c = k % 8; i16[k] = Math.round(c < 3 ? (d[k] - o[c]) * sp : c < 7 ? d[k] * 32767 : d[k] * 100); }
    let bin = '';
    for (let k = 0; k < n; k++) bin += String.fromCharCode(i16[k] & 255, (i16[k] >> 8) & 255);
    const p = this.store.profile;
    p.ghosts = p.ghosts || {};
    p.ghosts[this.key() + '/' + this.def.player.carId] = { hz: ghost.hz, o, sp, b64: btoa(bin), t: Date.now() };
    // keep the 12 most recent
    const keys = Object.keys(p.ghosts).sort((a, b) => p.ghosts[b].t - p.ghosts[a].t);
    for (const k of keys.slice(12)) delete p.ghosts[k];
  }

  record(layout, carId, time, kind) {
    if (!isFinite(time) || !time) return false;
    const p = this.store.profile;
    const k = `${this.def.location}/${layout}`;
    const r = p.records[k] || (p.records[k] = {});
    const prev = r[carId];
    if (!prev || time < prev.time) { r[carId] = { time, kind, date: Date.now() }; return true; }
    return false;
  }

  // Called when a session completes. Returns a summary for the results screen.
  complete(res) {
    const d = this.def, p = this.store.profile, st = p.stats;
    st.distance += res.distance || 0;
    st.topSpeed = Math.max(st.topSpeed, res.topSpeed || 0);
    const layout = d.layouts[this.stage];
    const out = { res, kind: d.kind, stage: this.stage, stages: this.stageCount, newRecord: false };
    if (d.kind === 'race' || d.kind === 'trial' || d.kind === 'free') {
      st.laps += res.lapTimes?.length || 0;
      if (isFinite(res.best)) out.newRecord = this.record(layout, d.player.carId, res.best, 'lap');
      if (d.kind === 'trial' && this.app.session?.ghostData && out.newRecord) this.saveGhost(this.app.session.ghostData);
    }
    if (d.kind === 'race') {
      st.events++;
      if (res.pos === 1) st.wins++;
      if (res.pos <= 3) st.podiums++;
      out.pos = res.pos;
      this.done = true;
    }
    if (d.kind === 'rally') {
      st.stages++;
      this.damage = res.damage;
      out.newRecord = this.record(layout, d.player.carId, res.time, 'stage');
      for (const row of res.table) {
        const t = row.time ?? 600;
        this.totals.set(row.name, (this.totals.get(row.name) || 0) + t + (row.player ? res.penalty || 0 : 0));
      }
      this.stageResults.push(res);
      out.overall = [...this.totals.entries()].map(([name, time]) => ({ name, time, player: name === (d.player.name || 'You'), carId: res.table.find(r => r.name === name)?.carId })).sort((a, b) => a.time - b.time);
      out.overall.forEach((r, i) => { r.pos = i + 1; r.gap = r.time - out.overall[0].time; });
      this.stage++;
      if (this.stage >= this.stageCount) {
        this.done = true;
        st.events++;
        out.pos = out.overall.findIndex(r => r.player) + 1;
        if (out.pos === 1) st.wins++;
        if (out.pos <= 3) st.podiums++;
      }
    }
    if (this.done && d.champId) Object.assign(out, this.careerRound(out));
    this.store.save();
    return out;
  }

  careerRound(out) {
    const d = this.def, p = this.store.profile;
    const rows = d.kind === 'race' ? out.res.table : out.overall;
    return settleRound(p, d.champId, d.round, rows.map(r => ({ name: r.player ? 'You' : r.name, pos: r.pos })), out.pos);
  }
}

export const prizeScale = p => (p.codes?.payday ? 10 : 1);

// points and prize money for a career round; the championship advances
export function settleRound(p, champId, round, order, pos) {
  const champ = CHAMP_BY_ID[champId], k = prizeScale(p);
  const cs = p.career[champId] || (p.career[champId] = { round: 0, points: {}, results: [] });
  for (const r of order) cs.points[r.name] = (cs.points[r.name] || 0) + (POINTS[r.pos - 1] || 0);
  const prize = (champ.prize[pos - 1] || 0) * k;
  cs.results.push({ pos, prize });
  cs.round = round + 1;
  p.credits += prize;
  p.stats.credits += prize;
  const result = { prize, points: POINTS[pos - 1] || 0 };
  const table = Object.entries(cs.points).sort((a, b) => b[1] - a[1]);
  if (cs.round >= champ.rounds.length) {
    const place = table.findIndex(([n]) => n === 'You') + 1;
    cs.done = true; cs.best = Math.min(cs.best || 99, place);
    cs.finalPos = place;
    if (place === 1) { const bonus = champ.bonus * k; p.credits += bonus; p.stats.credits += bonus; result.bonus = bonus; }
    result.champPos = place;
  }
  result.standings = table.map(([name, pts], i) => ({ pos: i + 1, name, pts, player: name === 'You' }));
  return result;
}

// Build an event for a career round
export function careerEvent(app, champId, carUid) {
  const champ = CHAMP_BY_ID[champId];
  const cs = app.store.profile.career[champId];
  if (cs?.done) { delete app.store.profile.career[champId]; }
  const round = app.store.profile.career[champId]?.round || 0;
  const R = champ.rounds[round];
  const car = app.store.car(carUid);
  const field = championshipField(champ);
  const def = {
    kind: champ.kind === 'rally' ? 'rally' : 'race', champId, round, location: R.location,
    layouts: R.stages || [R.layout], laps: R.laps, time: R.time, weather: R.weather, grid: 'back',
    player: { carId: car.id, tune: car.tune, paint: car.paint, livery: car.livery, name: 'You', number: 1 },
    seed: round * 131 + champ.id.length,
  };
  if (def.kind === 'race') def.field = field;
  else def.rivals = field.map(f => ({ ...f.persona, name: f.name, carId: f.carId }));
  return new EventRunner(app, def);
}

// quick events from the setup screen
export function quickEvent(app, o) {
  const def = { kind: o.kind, location: o.location, layouts: [o.layout], laps: o.laps, time: o.time, weather: o.weather, grid: o.grid,
    player: { carId: o.carId, name: 'You', paint: o.paint, tune: o.tune }, seed: Date.now() & 0xffff };
  const pool = o.opponentCars === 'same' ? [o.carId] : CAR_BY_ID[o.carId] ? Object.values(CAR_BY_ID).filter(c => c.cls === CAR_BY_ID[o.carId].cls).map(c => c.id) : [o.carId];
  const drivers = DRIVERS.slice().sort(() => Math.random() - 0.5);
  if (o.kind === 'race') {
    const ids = drivers.slice(0, o.opponents).map((p, i) => pool[i % pool.length]);
    const paints = gridPaints(ids, Math.random, o.carId);
    def.field = ids.map((id, i) => ({ persona: drivers[i], name: drivers[i].name, carId: id, paint: paints[i] }));
  }
  if (o.kind === 'rally') def.rivals = drivers.slice(0, 9).map((p, i) => ({ ...p, carId: pool[i % pool.length] }));
  return new EventRunner(app, def);
}
