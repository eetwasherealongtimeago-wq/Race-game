// Settings and player profile. Kept in this browser's storage; when the page offers a
// per-user database the profile is mirrored there so it follows the player.
import { DEFAULT_KEYS, DEFAULT_PAD } from './input.js';

const SKEY = 'camber.settings.v1', PKEY = 'camber.profile.v1';

export const DEFAULT_SETTINGS = {
  units: 'kmh', quality: 'high', fov: 60, camera: 'chase', hud: true, codriver: 'voice',
  volume: { master: 0.8, engine: 1, effects: 1, ambience: 0.7, codriver: 1 },
  assists: { abs: true, tcs: true, esc: true, autoGear: true, autoClutch: true, steerAssist: true },
  controls: { keys: DEFAULT_KEYS, pad: DEFAULT_PAD, padId: null, deadzone: 0.06, steerLinearity: 1.3, steerSensitivity: 1, mouseSteer: false },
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
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

export function loadSettings() { return merge(structuredClone(DEFAULT_SETTINGS), read(SKEY) || {}); }
export function saveSettings(s) { write(SKEY, s); }

export function newProfile() {
  return {
    v: 1, created: Date.now(), credits: 24000, cars: [], current: null, career: {}, records: {}, ghosts: {},
    stats: { distance: 0, time: 0, events: 0, wins: 0, podiums: 0, stages: 0, laps: 0, topSpeed: 0, credits: 0 },
  };
}

export class Store {
  constructor() {
    this.settings = loadSettings();
    this.profile = merge(newProfile(), read(PKEY) || {});
    this.remote = null;
    this._t = null;
  }

  // optional per-user persistence through the page's database capability
  async connect() {
    try {
      const claude = globalThis.claude;
      const db = claude?.use ? await claude.use('db') : null;
      const user = claude?.use ? await claude.use('user') : null;
      if (!db || !user) return;
      const me = await (user.me?.() ?? user.get?.());
      const id = me?.id;
      if (!id) return;
      this.remote = { db, path: 'data/users/' + id };
      const doc = await db.get?.(this.remote.path);
      const data = doc?.data ?? doc;
      if (data?.profile && (data.profile.saved || 0) > (this.profile.saved || 0)) {
        this.profile = merge(newProfile(), data.profile);
        write(PKEY, this.profile);
      }
    } catch (e) { this.remote = null; }
  }

  save() {
    this.profile.saved = Date.now();
    write(PKEY, this.profile);
    saveSettings(this.settings);
    if (this.remote) {
      clearTimeout(this._t);
      this._t = setTimeout(() => { try { this.remote.db.set?.(this.remote.path, { profile: this.profile }); } catch (e) { /* stays local */ } }, 800);
    }
  }

  reset() {
    this.profile = newProfile();
    this.save();
  }

  car(uid) { return this.profile.cars.find(c => c.uid === uid); }
  get currentCar() { return this.car(this.profile.current) || this.profile.cars[0] || null; }
}
