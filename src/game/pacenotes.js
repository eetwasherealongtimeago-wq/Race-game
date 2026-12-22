// Pace notes for a stage, derived from the road geometry: corners graded 1 (slowest)
// to 6 (flat out), hairpins and squares, with tightens/opens/long, crests, and surface
// changes. The co-driver calls them ahead of the car, by voice when available.
import { SURF } from '../physics/surfaces.js';

const GRADE = [[160, 6], [100, 5], [65, 4], [42, 3], [26, 2], [14, 1]];

export function buildNotes(track, from, to) {
  const step = 2;
  const n = Math.floor((to - from) / step);
  const k = new Float32Array(n), kv = new Float32Array(n), surf = new Uint8Array(n);
  for (let j = 0; j < n; j++) {
    const s = from + j * step;
    let a = 0, c = 0;
    for (let q = -8; q <= 8; q += 2) { a += track.curv[track.sampleAt(s + q)]; c++; }
    k[j] = a / c;
    const y0 = track.py[track.sampleAt(s - 14)], y1 = track.py[track.sampleAt(s)], y2 = track.py[track.sampleAt(s + 14)];
    kv[j] = (y0 - 2 * y1 + y2) / (14 * 14);
    surf[j] = track.surf[track.sampleAt(s)];
  }
  const notes = [];
  // corners: runs of curvature above a threshold, merged when the same direction follows closely
  let j = 0;
  const TH = 1 / 230;
  while (j < n) {
    if (Math.abs(k[j]) < TH) { j++; continue; }
    const dir = Math.sign(k[j]);
    let e = j, kmax = 0, turn = 0, gap = 0, kFirst = 0, kSecond = 0;
    while (e < n) {
      if (Math.sign(k[e]) === dir && Math.abs(k[e]) >= TH) { gap = 0; }
      else if (++gap * step > 14) break;
      kmax = Math.max(kmax, Math.abs(k[e]) * (Math.sign(k[e]) === dir ? 1 : 0));
      turn += k[e] * step;
      e++;
    }
    e -= gap;
    const len = (e - j) * step;
    const mid = (j + e) >> 1;
    for (let q = j; q < e; q++) { if (q < mid) kFirst = Math.max(kFirst, Math.abs(k[q])); else kSecond = Math.max(kSecond, Math.abs(k[q])); }
    const R = 1 / Math.max(kmax, 1e-6);
    let sev = 0;
    for (const [r, g] of GRADE) if (R >= r) { sev = g; break; }
    const ang = Math.abs(turn) * 180 / Math.PI;
    if (ang < 18 && sev >= 5) { j = e + 1; continue; } // a kink, not worth a call
    const mods = [];
    let label;
    if (sev === 0 || ang > 150) { label = `Hairpin ${dir > 0 ? 'right' : 'left'}`; sev = 0; }
    else if (sev <= 2 && ang > 70 && ang < 110 && len < 34) label = `Square ${dir > 0 ? 'right' : 'left'}`;
    else label = `${sev} ${dir > 0 ? 'right' : 'left'}`;
    if (kSecond > kFirst * 1.35 && sev > 0) mods.push('tightens');
    else if (kFirst > kSecond * 1.35 && sev > 0) mods.push('opens');
    if (ang > 110 && len > 70 && sev > 0) mods.push('long');
    notes.push({ s: from + j * step, end: from + e * step, dir, sev, label, mods, kind: 'corner' });
    j = e + 1;
  }
  // crests
  for (let q = 1; q < n - 1; q++) {
    if (kv[q] < -1 / 260 && kv[q] <= kv[q - 1] && kv[q] <= kv[q + 1]) {
      const s = from + q * step;
      if (!notes.some(o => Math.abs(o.s - s) < 25 && o.kind === 'crest')) notes.push({ s: s - 12, end: s + 10, dir: 0, sev: 7, label: kv[q] < -1 / 110 ? 'Big crest' : 'Over crest', mods: [], kind: 'crest' });
    }
  }
  // surface changes
  for (let q = 1; q < n; q++) {
    const a = surf[q - 1], b = surf[q];
    const tar = x => x === SURF.TARMAC || x === SURF.ASPHALT || x === SURF.CONCRETE;
    if (tar(a) !== tar(b)) notes.push({ s: from + q * step - 10, end: from + q * step, dir: 0, sev: 7, label: tar(b) ? 'Onto tarmac' : 'Onto gravel', mods: [], kind: 'surface' });
  }
  notes.sort((a, b) => a.s - b.s);
  // link: "into" when the next follows within 25 m; caution after a long fast run into a slow one
  for (let i = 0; i < notes.length; i++) {
    const a = notes[i], b = notes[i + 1];
    if (b && b.s - a.end < 25 && b.kind === 'corner') a.mods.push('into');
    else if (b) { const d = Math.round((b.s - a.end) / 50) * 50; if (d >= 100 && a.kind === 'corner') a.mods.push(String(Math.min(d, 400))); }
    const p = notes[i - 1];
    if (a.kind === 'corner' && a.sev <= 2 && (!p || a.s - p.end > 220)) a.mods.unshift('caution');
  }
  for (const nt of notes) nt.mods = nt.mods.join(' ');
  return notes;
}

// Which notes to show, and voice calls
export class CoDriver {
  constructor(notes, mode = 'voice') {
    this.notes = notes;
    this.mode = mode;
    this.i = 0;
    this.called = -1;
    this.voice = null;
    if (mode === 'voice' && typeof speechSynthesis !== 'undefined') {
      const pick = () => {
        const vs = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
        this.voice = vs.find(v => /GB|UK/i.test(v.lang + v.name)) || vs[0] || null;
      };
      pick();
      speechSynthesis.onvoiceschanged = pick;
    }
  }

  update(prog, speed) {
    while (this.i < this.notes.length && this.notes[this.i].end < prog) this.i++;
    const ahead = 40 + Math.max(0, speed) * 3.2;
    const list = [];
    for (let q = this.i; q < this.notes.length && list.length < 2; q++) if (this.notes[q].s - prog < ahead + (list.length ? 120 : 0)) list.push(this.notes[q]);
    // call each note once, a little earlier than it shows
    const nx = this.notes[this.called + 1];
    if (nx && nx.s - prog < ahead + 30 && this.mode === 'voice') {
      this.called++;
      this.say(nx);
    }
    return list;
  }

  say(n) {
    if (typeof speechSynthesis === 'undefined') return;
    try {
      const u = new SpeechSynthesisUtterance(`${n.label.replace('Square', 'square')}${n.mods ? ', ' + n.mods : ''}`);
      u.rate = 1.25; u.pitch = 0.95; u.volume = this.volume ?? 1;
      if (this.voice) u.voice = this.voice;
      speechSynthesis.speak(u);
    } catch (e) { this.mode = 'icons'; }
  }

  stop() { try { if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel(); } catch (e) { /* ignore */ } }
}
