// Settings and player profile. Kept in this browser's storage; when the page offers a
// per-user database the profile is mirrored there so it follows the player.
import { DEFAULT_KEYS, DEFAULT_PAD } from './input.js';

const SKEY = 'camber.settings.v1', PKEY = 'camber.profile.v1';

// First-person view: lens, seat offsets in metres, look into corners, head movement.
export const DEFAULT_SEAT = { fov: 66, height: 0, reach: 0, look: 0.5, motion: 0.6 };

// Steering feel. Values are multiples of the standard set-up; counter is 0 to 1.
// amount: how hard the front tyres are worked, fast: the same at high speed, turnIn and
// centre: how quickly keys and buttons turn the wheels and let them return.
export const STEERING = {
  relaxed: { amount: 0.85, fast: 0.85, turnIn: 0.7, centre: 0.8, counter: 0.8 },
  standard: { amount: 1, fast: 1, turnIn: 1, centre: 1, counter: 0.6 },
  quick: { amount: 1.15, fast: 1.1, turnIn: 1.5, centre: 1.4, counter: 0.45 },
  raw: { amount: 1.3, fast: 1.25, turnIn: 2, centre: 1.8, counter: 0 },
};
export const steeringPreset = s => Object.keys(STEERING).find(k => Object.keys(STEERING[k]).every(f => Math.abs(STEERING[k][f] - s[f]) < 0.005)) || 'custom';

// a car as it is kept in the garage
export const carRecord = id => ({ uid: id + '-' + Date.now().toString(36), id, paint: null, livery: null, tune: {}, upgrades: {}, parts: {}, odometer: 0, bought: Date.now() });

export const DEFAULT_SETTINGS = {
  units: 'kmh', quality: 'auto', fov: 60, camera: 'chase', hud: true, codriver: 'voice',
  volume: { master: 0.8, engine: 1, effects: 1, ambience: 0.7, codriver: 1 },
  assists: { abs: true, tcs: 'sport', esc: 'sport', autoGear: true, autoClutch: true, steerAssist: true },
  controls: { keys: DEFAULT_KEYS, pad: DEFAULT_PAD, padId: null, deadzone: 0.06, steerLinearity: 1.3, steerSensitivity: 1, mouseSteer: false, wheelRange: 0, vibration: 0.7, touchSteer: 'drag', touchSide: 'right', touchSize: 1, touchRange: 1, mouseRange: 1 },
  steering: { ...STEERING.standard },
  seat: { ...DEFAULT_SEAT },
  difficulty: 'club', damage: 'full', ghost: true,
};

export const DIFFICULTY = { novice: { name: 'Novice', pace: 0.9 }, club: { name: 'Club', pace: 0.95 }, pro: { name: 'Pro', pace: 0.985 }, elite: { name: 'Elite', pace: 1.005 } };

const merge = (a, b) => {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b ?? a;
  const o = { ...a };
  for (const k of Object.keys(b)) o[k] = a && typeof a[k] === 'object' && !Array.isArray(a[k]) ? merge(a[k], b[k]) : b[k];
  return o;
};

const read = k => { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } };
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const assignDeep = (t, src) => { for (const k of Object.keys(src)) { if (isObj(t[k]) && isObj(src[k])) assignDeep(t[k], src[k]); else t[k] = src[k]; } return t; };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

export function loadSettings() { return merge(structuredClone(DEFAULT_SETTINGS), read(SKEY) || {}); }
export function saveSettings(s) { write(SKEY, s); }

export function newProfile() {
  return {
    v: 1, created: Date.now(), credits: 24000, cars: [], current: null, career: {}, records: {}, ghosts: {}, codes: { used: [], last: {}, carOff: 0, partOff: 0, rounds: 0, double: 0, pole: false },
    stats: { distance: 0, time: 0, events: 0, wins: 0, podiums: 0, stages: 0, laps: 0, topSpeed: 0, credits: 0 },
  };
}

export class Store {
  constructor() {
    this.settings = loadSettings();
    this.profile = merge(newProfile(), read(PKEY) || {});
    this.remote = null;
    this.owner = false; // true only when Claude says this page belongs to the person looking at it
    this._t = null;
  }

  // Per-person saves through the page's database when it is available; local storage
  // otherwise and as a cache. Ghost laps live in documents of their own to keep the
  // profile small. Nothing is written remotely until a read has answered.
  async connect() {
    try {
      const use = globalThis.claude?.use;
      if (!use) return;
      const [db, user] = await Promise.all([use('db'), use('user')]);
      this.owner = (await user?.isOwner?.()) === true;
      if (!db || !user) return;
      const id = await user.id();
      if (!id) return;
      const col = 'data/users/' + id;
      const snaps = await Promise.race([db.collection(col).get(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 10000))]);
      if (snaps.metadata?.fromCache && !snaps.docs.length) return;
      const docs = {};
      for (const d of snaps.docs) docs[d.id] = d.data();
      const P = docs.profile;
      if (P && (P.saved || 0) > (this.profile.saved || 0)) {
        const ghosts = {};
        for (const [k, v] of Object.entries(docs)) if (k.startsWith('ghost_') && v?.key) ghosts[v.key] = v.g;
        this.profile = merge(newProfile(), { ...P, ghosts });
        if (docs.settings) assignDeep(this.settings, docs.settings); // in place: input, HUD and audio hold references
        write(PKEY, this.profile); saveSettings(this.settings);
        this.onRemoteLoad?.();
      }
      const gk = Object.keys(docs).filter(k => k.startsWith('ghost_'));
      this.remote = { db, col, synced: new Set(gk), ghostT: Object.fromEntries(gk.map(k => [k, docs[k]?.g?.t || 0])), busy: false, again: false };
      this.flush();
    } catch (e) { this.remote = null; }
  }

  save() {
    this.profile.saved = Date.now();
    write(PKEY, this.profile);
    saveSettings(this.settings);
    if (this.remote) { clearTimeout(this._t); this._t = setTimeout(() => this.flush(), 1200); }
  }

  // one write at a time; changes made meanwhile go in the next pass
  async flush() {
    const R = this.remote;
    if (!R) return;
    if (R.busy) { R.again = true; return; }
    R.busy = true;
    try {
      const { ghosts, ...profile } = this.profile;
      await R.db.doc(R.col + '/profile').set(JSON.parse(JSON.stringify(profile)));
      const { last, ...settings } = this.settings;
      await R.db.doc(R.col + '/settings').set(JSON.parse(JSON.stringify(settings)));
      const want = new Map(Object.entries(ghosts || {}).map(([k, g]) => ['ghost_' + k.replace(/[^\w-]/g, '_'), [k, g]]));
      for (const [docId, [key, g]] of want) {
        if (R.synced.has(docId) && (g.t || 0) <= (R.ghostT?.[docId] || 0)) continue;
        await R.db.doc(R.col + '/' + docId).set({ key, g });
        R.synced.add(docId); (R.ghostT ||= {})[docId] = g.t || Date.now();
      }
      for (const docId of [...R.synced]) if (!want.has(docId)) { await R.db.doc(R.col + '/' + docId).delete(); R.synced.delete(docId); }
    } catch (e) { /* kept locally; retried on the next save */ }
    R.busy = false;
    if (R.again) { R.again = false; this.flush(); }
  }

  reset() {
    this.profile = newProfile();
    this.save();
  }

  car(uid) { return this.profile.cars.find(c => c.uid === uid); }
  get currentCar() { return this.car(this.profile.current) || this.profile.cars[0] || null; }
}
