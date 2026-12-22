// Driving input from keyboard, gamepads, wheels, pedals and shifters (any device the
// browser exposes through the Gamepad API), mouse steering and touch. The device last
// used drives the car. Each pad binding can name its own device, so a wheel, a set of
// pedals and a shifter that connect separately all work together.
import { clamp } from '../world/noise.js';

export const ACTIONS = ['throttle', 'brake', 'steerLeft', 'steerRight', 'handbrake', 'shiftUp', 'shiftDown', 'clutch', 'camera', 'lookBack', 'reset', 'pause', 'hud'];
export const GEAR_ACTIONS = ['gearR', 'gear1', 'gear2', 'gear3', 'gear4', 'gear5', 'gear6', 'gear7'];
export const ACTION_NAMES = {
  throttle: 'Throttle', brake: 'Brake', steerLeft: 'Steer left', steerRight: 'Steer right', steer: 'Steering', handbrake: 'Handbrake',
  shiftUp: 'Shift up', shiftDown: 'Shift down', clutch: 'Clutch', camera: 'Change camera', lookBack: 'Look back', reset: 'Recover car', pause: 'Pause', hud: 'Toggle HUD',
  gearR: 'Reverse', gear1: 'First', gear2: 'Second', gear3: 'Third', gear4: 'Fourth', gear5: 'Fifth', gear6: 'Sixth', gear7: 'Seventh',
};
const EDGE_ACTIONS = ['shiftUp', 'shiftDown', 'camera', 'lookBack', 'reset', 'pause', 'hud'];

export const DEFAULT_KEYS = {
  throttle: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], steerLeft: ['ArrowLeft', 'KeyA'], steerRight: ['ArrowRight', 'KeyD'],
  handbrake: ['Space'], shiftUp: ['KeyE'], shiftDown: ['KeyQ'], clutch: ['ShiftLeft'], camera: ['KeyC'], lookBack: ['KeyB'],
  reset: ['KeyR'], pause: ['Escape', 'KeyP'], hud: ['KeyH'],
};

// standard-mapping gamepad defaults; axis entries map [rest, full] linearly to 0..1
export const DEFAULT_PAD = {
  steer: { axis: 0 },
  throttle: { button: 7 }, brake: { button: 6 }, handbrake: { button: 0 },
  shiftUp: { button: 5 }, shiftDown: { button: 4 }, camera: { button: 3 }, lookBack: { button: 2 },
  reset: { button: 8 }, pause: { button: 9 },
};

// ------------------------------------------------------------------ devices
// Families from the vendor id or name the browser reports, for names and button labels.
const WHEEL_RX = /wheel|racing|g2[579]\b|g29|g92[03]|driving force|dfgt|t300|t150|t248|t-?gt|tmx|t500|t818|ts-?pc|ts-?xw|fanatec|csl|clubsport|podium|moza|simucube|simagic|cammus|asetek|logitech g pro|pedal|shifter|handbrake|sequential/i;
const VENDOR = { '045e': 'xbox', '054c': 'playstation', '057e': 'switch', '044f': 'wheel', '0eb7': 'wheel', '346e': 'wheel', '16d0': 'wheel', '3416': 'wheel', '483': 'wheel', '28de': 'xbox' };
const LOGI_WHEELS = /c24f|c262|c266|c267|c268|c269|c26d|c26e|c272|c294|c298|c299|c29a|c29b|c29c/i;

export function padInfo(p) {
  if (!p) return null;
  const id = p.id || '';
  const vm = id.match(/vendor:\s*([0-9a-f]{4})/i) || id.match(/^([0-9a-f]{1,4})-[0-9a-f]{1,4}-/i);
  const pm = id.match(/product:\s*([0-9a-f]{4})/i) || id.match(/^[0-9a-f]{1,4}-([0-9a-f]{1,4})-/i);
  const vendor = vm ? vm[1].toLowerCase().padStart(4, '0') : '';
  const product = pm ? pm[1].toLowerCase() : '';
  let family = 'generic';
  if (WHEEL_RX.test(id) || (vendor === '046d' && LOGI_WHEELS.test(product))) family = 'wheel';
  else if (/dualsense|dualshock|playstation|ps[345]\b/i.test(id)) family = 'playstation';
  else if (/pro controller|joy-?con|nintendo|switch/i.test(id)) family = 'switch';
  else if (/xbox|xinput|x-?box/i.test(id)) family = 'xbox';
  else if (VENDOR[vendor]) family = VENDOR[vendor];
  // readable name: drop the browser's vendor/product decoration
  let name = id.replace(/\(.*?(vendor|standard gamepad).*?\)/ig, '').replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '').replace(/\s+/g, ' ').trim();
  if (!name || /^(wireless controller|usb gamepad|gamepad)$/i.test(name)) name = { playstation: 'PlayStation controller', xbox: 'Xbox controller', switch: 'Switch controller', wheel: 'Racing wheel' }[family] || 'Controller';
  return { id, family, name: name.slice(0, 48), standard: p.mapping === 'standard', vendor, product };
}

const LABELS = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick press', 'Right stick press', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide'],
  playstation: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'PS', 'Touchpad'],
  switch: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Minus', 'Plus', 'Left stick press', 'Right stick press', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home', 'Capture'],
};
const AXES = ['Left stick', 'Left stick vertical', 'Right stick', 'Right stick vertical'];
const HAT_DIR = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];

// label for a pad binding; fam is a family name, or true/false for standard/raw mapping
export function describePad(b, fam = 'xbox') {
  if (!b) return '—';
  if (fam === true) fam = 'xbox';
  const labels = fam && LABELS[fam === 'generic' ? 'xbox' : fam];
  let s;
  if (b.hat !== undefined) s = `Hat ${b.dir}`;
  else if (b.axis !== undefined) s = (labels && AXES[b.axis] && !b.dev ? AXES[b.axis] : `Axis ${b.axis + 1}`) + (b.invert ? ' (reversed)' : '');
  else s = labels && LABELS && !b.dev && labels[b.button] ? labels[b.button] : `Button ${b.button + 1}`;
  return s;
}

// keyboard labels follow the layout in use where the browser can tell us
let KEYMAP = null;
try { navigator.keyboard?.getLayoutMap?.().then(m => { KEYMAP = m; }).catch(() => {}); } catch (e) { /* not offered */ }
export function describeKey(code) {
  const k = KEYMAP?.get?.(code);
  if (k && /^(Key|Digit)/.test(code)) return k.toUpperCase();
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow(.*)/, '$1 arrow').replace(/Left$/, ' left').replace(/Right$/, ' right').replace('Space', 'Space bar');
}

// a DirectInput point-of-view hat reads about 1.29 at rest and steps in sevenths
const hatIndex = v => (v > 1.05 || v < -1.05 || !Number.isFinite(v)) ? -1 : Math.round((v + 1) * 3.5) % 8;
const hatHas = (i, dir) => i >= 0 && HAT_DIR[i].includes(dir);

// how far the car's own steering wheel turns from centre to full lock, in degrees x2
export const carWheelDegrees = spec => spec.steer.wheel || (spec.steer.lock <= 26 ? 540 : spec.cls === 'rally' ? 600 : 900);

export class Input {
  constructor(settings) {
    this.settings = settings; // { keys, pad, padId, steerLinearity, deadzone, steerSensitivity, mouseSteer, wheelRange, vibration, touch* }
    this.down = new Set();
    this.pressed = new Set(); // edges since last poll
    this.device = 'keyboard';
    this.mouse = { x: 0.5, buttons: 0, active: false };
    this.touch = { steer: 0, throttle: 0, brake: 0, handbrake: 0, left: 0, right: 0, active: false };
    this.touchEdges = new Set();
    this.prev = new Map(); // `${dev}|${button}` -> pressed last poll
    this.state = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0, digital: true, gear: undefined };
    this._thr = 0; this._brk = 0; this._tst = 0;
    this.enabled = true;
    this.listeners = [];
    this.learn = null;
    this.activePad = null; // id of the pad last used to drive
    this.shifterUsed = false;
    this.rumbleT = 0;
    this._hats = new Map();
    const on = (t, e, f, o) => { t.addEventListener(e, f, o); this.listeners.push([t, e, f, o]); };
    on(window, 'keydown', e => {
      if (this.learn?.kind === 'key') { e.preventDefault(); this.learn.done(e.code); this.learn = null; return; }
      if (e.repeat) return;
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.code !== 'Escape') return;
      this.down.add(e.code); this.pressed.add(e.code);
      if (this.enabled && this.isDriveKey(e.code)) { e.preventDefault(); this.device = 'keyboard'; }
    });
    on(window, 'keyup', e => { this.down.delete(e.code); });
    on(window, 'blur', () => { this.down.clear(); this.mouse.buttons = 0; });
    on(window, 'pointermove', e => { if (e.pointerType === 'mouse') { this.mouse.x = e.clientX / innerWidth; if (this.settings.mouseSteer && this.enabled && this.mouse.armed) this.device = 'mouse'; } });
    on(window, 'pointerdown', e => {
      if (e.pointerType !== 'mouse' || !this.settings.mouseSteer || !this.enabled || !this.mouse.armed) return;
      if (e.target.closest && e.target.closest('button, input, select, .menu')) return;
      this.mouse.buttons = e.buttons; this.device = 'mouse';
    });
    on(window, 'pointerup', e => { if (e.pointerType === 'mouse') this.mouse.buttons = e.buttons; });
    on(window, 'contextmenu', e => { if (this.device === 'mouse' && this.enabled) e.preventDefault(); });
    on(window, 'wheel', e => { if (this.device === 'mouse' && this.enabled && this.mouse.armed) { this.pressed.add(e.deltaY < 0 ? '#wheelUp' : '#wheelDown'); } }, { passive: true });
    on(window, 'gamepadconnected', e => this.onDevice?.('connected', padInfo(e.gamepad)));
    on(window, 'gamepaddisconnected', e => {
      const info = padInfo(e.gamepad);
      const wasDriving = this.device === 'pad' && (this.activePad === info.id || Object.values(this.settings.pad).some(b => b?.dev === info.id));
      if (this.activePad === info.id) this.activePad = null;
      this.onDevice?.('disconnected', info, wasDriving);
    });
  }

  dispose() { for (const [t, e, f, o] of this.listeners) t.removeEventListener(e, f, o); }

  isDriveKey(code) {
    const k = this.settings.keys;
    for (const a of ACTIONS) if (k[a]?.includes(code)) return true;
    return false;
  }

  keyHeld(action) { return (this.settings.keys[action] || []).some(c => this.down.has(c)); }
  keyEdge(action) { return (this.settings.keys[action] || []).some(c => this.pressed.has(c)); }

  // axes of a raw-mapped device that behave as a point-of-view hat (seen resting near 1.29)
  hatAxes(p) {
    let set = this._hats.get(p.id);
    if (!set) this._hats.set(p.id, set = new Set());
    p.axes.forEach((a, k) => { if (a > 1.05) set.add(k); });
    return set;
  }

  pads() {
    const out = [];
    try { for (const p of navigator.getGamepads ? navigator.getGamepads() : []) if (p && p.connected) out.push(p); } catch (e) { /* blocked by the page's permissions */ }
    return out;
  }

  // the pad for bindings that do not name a device: the one chosen in settings, the one
  // last used to drive, or the first connected
  pad() {
    const pads = this.pads();
    return pads.find(p => p.id === this.settings.padId) || pads.find(p => p.id === this.activePad)
      || pads.find(p => p.mapping === 'standard') || pads[0] || null;
  }

  padFor(b, pads, def) { return b?.dev ? pads.find(p => p.id === b.dev) || null : def; }

  padValue(p, b) {
    if (!b || !p) return 0;
    if (b.button !== undefined) { const x = p.buttons[b.button]; return x ? (typeof x === 'object' ? Math.max(x.value, x.pressed ? 1 : 0) : x) : 0; }
    if (b.hat !== undefined) return hatHas(hatIndex(p.axes[b.hat]), b.dir) ? 1 : 0;
    if (b.axis !== undefined) {
      const raw = p.axes[b.axis] ?? 0;
      if (b.rest !== undefined) return clamp((raw - b.rest) / ((b.full ?? 1) - b.rest), 0, 1);
      return raw;
    }
    return 0;
  }

  bindingValue(action, pads, def) {
    const b = this.settings.pad[action];
    return b ? this.padValue(this.padFor(b, pads, def), b) : 0;
  }

  // Wait for the player to move a control on any connected device: resolves with a binding.
  // kind 'key' | 'button' | 'axis' (pedals) | 'steer'
  learnBinding(kind, action) {
    this.cancelLearn?.();
    // axes already doing another job on a device are ignored (letting go of the
    // throttle must not become the brake)
    const taken = new Set(Object.entries(this.settings.pad).filter(([a, b]) => a !== action && b?.axis !== undefined).map(([, b]) => `${b.dev || ''}|${b.axis}`));
    return new Promise(resolve => {
      if (kind === 'key') { this.learn = { kind, done: code => resolve(code) }; return; }
      if (!this.pads().length) { resolve(null); return; }
      const snap = () => new Map(this.pads().map(p => [p.id, { axes: p.axes.slice(), buttons: p.buttons.map(b => b.value) }]));
      // arm only once every control is released and still, so letting go of the
      // previous pedal or button is not taken as the new one
      let base = null, last = snap(), still = performance.now();
      const t0 = performance.now();
      const token = {};
      this.learning = token;
      const finish = r => { if (this.learning !== token) return; this.learning = false; resolve(r); };
      this.cancelLearn = () => finish(null);
      const tick = () => {
        if (this.learning !== token) return;
        const now = performance.now();
        if (now - t0 > 12000) { finish(null); return; }
        if (!base) {
          const cur = snap();
          let moving = false;
          for (const [id, c] of cur) {
            const l = last.get(id);
            if (!l || c.buttons.some((v, k) => Math.abs(v - (l.buttons[k] ?? v)) > 0.3) || c.axes.some((a, k) => Math.abs(a - (l.axes[k] ?? a)) > 0.02)) moving = true;
          }
          last = cur;
          if (moving) still = now;
          else if (now - still > 250) base = cur;
          requestAnimationFrame(tick);
          return;
        }
        for (const p of this.pads()) {
          const b0 = base.get(p.id);
          if (!b0) { base.set(p.id, { axes: p.axes.slice(), buttons: p.buttons.map(b => b.value) }); continue; }
          const dev = p.mapping === 'standard' ? {} : { dev: p.id };
          const btn = p.buttons.findIndex((b, k) => b.value > 0.6 && (b0.buttons[k] ?? 0) < 0.3);
          if (kind === 'button') {
            if (btn >= 0) { finish({ button: btn, ...dev }); return; }
            const hat = p.axes.findIndex((a, k) => hatIndex(b0.axes[k]) < 0 && b0.axes[k] > 1.05 && hatIndex(a) >= 0);
            if (hat >= 0) { finish({ hat, dir: HAT_DIR[hatIndex(p.axes[hat])].split('-')[0], dev: p.id }); return; }
            continue;
          }
          let bi = -1, bd = 0;
          p.axes.forEach((a, k) => { if (b0.axes[k] > 1.05 || taken.has(`${dev.dev || ''}|${k}`)) return; const d = Math.abs(a - b0.axes[k]); if (d > bd) { bd = d; bi = k; } });
          if (bd > 0.6) {
            if (kind === 'steer') { finish({ axis: bi, invert: p.axes[bi] < b0.axes[bi], ...dev }); return; }
            // pedals: record where it rested and the direction it moved
            finish({ axis: bi, rest: Math.round(b0.axes[bi]), full: Math.sign(p.axes[bi] - b0.axes[bi]), ...dev });
            return;
          }
          if (btn >= 0 && kind !== 'steer') { finish({ button: btn, ...dev }); return; }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  padEdges(pads, def, edges) {
    const S = this.settings;
    const seen = new Map();
    for (const a of EDGE_ACTIONS) {
      const b = S.pad[a];
      if (!b || b.axis !== undefined) continue;
      const p = this.padFor(b, pads, def);
      if (!p) continue;
      const key = `${p.id}|${b.button ?? 'h' + b.hat + b.dir}`;
      const now = this.padValue(p, b) > 0.5;
      if (now && !this.prev.get(key)) edges.add(a);
      seen.set(key, now);
    }
    for (const [k, v] of seen) this.prev.set(k, v);
  }

  // Sample all devices; returns the driving state and a set of edge-triggered actions.
  poll(dt, speed = 0) {
    const S = this.settings, st = this.state;
    const edges = new Set();
    for (const a of EDGE_ACTIONS) if (this.keyEdge(a)) edges.add(a);
    if (this.pressed.has('#wheelUp')) edges.add('shiftUp');
    if (this.pressed.has('#wheelDown')) edges.add('shiftDown');
    for (const e of this.touchEdges) edges.add(e);
    this.touchEdges.clear();
    this.pressed.clear();
    const pads = this.pads();
    const def = this.pad();
    let padSteer = 0, padThr = 0, padBrk = 0, padHb = 0, padClutch = 0, padActive = false, gear;
    if (pads.length) {
      const n0 = edges.size;
      this.padEdges(pads, def, edges);
      const padEdge = edges.size > n0;
      const sb = S.pad.steer, sp = this.padFor(sb, pads, def);
      let x = sb ? this.padValue(sp, sb) : 0;
      if (sb?.invert) x = -x;
      const wheel = sb?.dev && padInfo(sp)?.family === 'wheel';
      if (wheel && S.wheelRange > 0) {
        // match the in-game wheel to the real one: full lock at the car's own rotation
        x = clamp(x * S.wheelRange / (this.carWheel || 900), -1, 1);
        padSteer = x;
      } else {
        const dz = wheel ? Math.min(S.deadzone ?? 0.06, 0.02) : S.deadzone ?? 0.06;
        x = Math.abs(x) < dz ? 0 : Math.sign(x) * (Math.abs(x) - dz) / (1 - dz);
        padSteer = Math.sign(x) * Math.abs(x) ** (wheel ? 1 : S.steerLinearity ?? 1.3);
      }
      if (S.pad.steerLeft || S.pad.steerRight) padSteer += this.bindingValue('steerRight', pads, def) - this.bindingValue('steerLeft', pads, def);
      padThr = this.bindingValue('throttle', pads, def);
      padBrk = this.bindingValue('brake', pads, def);
      padHb = this.bindingValue('handbrake', pads, def);
      padClutch = this.bindingValue('clutch', pads, def);
      // H-pattern shifter: a held gate selects that gear, no gate is neutral
      if (GEAR_ACTIONS.some(a => S.pad[a])) {
        GEAR_ACTIONS.forEach((a, i) => { if (this.bindingValue(a, pads, def) > 0.5) gear = i === 0 ? -1 : i; });
        if (gear !== undefined) this.shifterUsed = true;
        else if (this.shifterUsed) gear = 0;
      }
      const pressed = pads.find(p => p.buttons.some(b => b.pressed));
      if (Math.abs(padSteer) > 0.15 || padThr > 0.1 || padBrk > 0.1 || padEdge || pressed) {
        padActive = true;
        // remember which controller is in use; raw devices only when no standard pad is around
        const used = pressed || sp;
        if (used && (used.mapping === 'standard' || !pads.some(p => p.mapping === 'standard'))) this.activePad = used.id;
      }
    }
    if (padActive) this.device = 'pad';
    if (this.touch.active) this.device = 'touch';
    let steer, thr, brk, hb, clutch = 0, digital = false;
    if (this.device === 'pad') {
      steer = clamp(padSteer, -1, 1); thr = padThr; brk = padBrk; hb = padHb; clutch = padClutch;
    } else if (this.device === 'mouse' && S.mouseSteer) {
      steer = clamp((this.mouse.x - 0.5) / (0.32 * (S.mouseRange ?? 1)), -1, 1);
      steer = Math.sign(steer) * Math.abs(steer) ** 1.25;
      thr = this.mouse.buttons & 1 ? 1 : 0; brk = this.mouse.buttons & 2 ? 1 : 0;
      hb = this.mouse.buttons & 4 ? 1 : 0;
      if (this.keyHeld('throttle')) thr = 1;
      if (this.keyHeld('brake')) brk = 1;
      if (this.keyHeld('handbrake')) hb = 1;
    } else if (this.device === 'touch') {
      const T = this.touch;
      if (S.touchSteer === 'buttons') {
        // steering buttons ramp like keys, faster back to centre
        const want = T.right - T.left;
        const rate = want === 0 || Math.sign(want) !== Math.sign(this._tst) ? 9 : 4.5;
        this._tst += clamp(want - this._tst, -rate * dt, rate * dt);
        steer = this._tst; digital = true;
      } else steer = T.steer;
      thr = T.throttle; brk = T.brake; hb = T.handbrake;
    } else {
      steer = (this.keyHeld('steerRight') ? 1 : 0) - (this.keyHeld('steerLeft') ? 1 : 0);
      // pedals ramp so a tap is not a full stab
      this._thr = this.keyHeld('throttle') ? Math.min(1, this._thr + dt * 7) : Math.max(0, this._thr - dt * 12);
      this._brk = this.keyHeld('brake') ? Math.min(1, this._brk + dt * 9) : Math.max(0, this._brk - dt * 14);
      thr = this._thr; brk = this._brk;
      hb = this.keyHeld('handbrake') ? 1 : 0;
      clutch = this.keyHeld('clutch') ? 1 : 0;
      digital = true;
    }
    st.steer = clamp(steer * (S.steerSensitivity ?? 1), -1, 1);
    st.throttle = thr; st.brake = brk; st.handbrake = hb; st.clutch = clutch; st.digital = digital;
    st.gear = this.device === 'pad' ? gear : undefined;
    st.lookBack = this.keyHeld('lookBack') || (pads.length > 0 && this.bindingValue('lookBack', pads, def) > 0.5) || !!this.touch.lookBack || !!this.touch.lookTap;
    this.touch.lookTap = false; // a tap shorter than one frame still counts
    return { state: st, edges };
  }

  // Rumble on the pad being driven, or a short buzz on phones that offer one.
  // strong/weak 0..1; called every frame, sends effects at most every 60 ms.
  rumble(strong, weak, now = performance.now()) {
    const k = this.settings.vibration ?? 0.7;
    if (k <= 0 || now < this.rumbleT) return;
    strong = clamp(strong * k, 0, 1); weak = clamp(weak * k, 0, 1);
    if (this.device === 'pad') {
      const p = this.pads().find(q => q.id === this.activePad) || this.pad();
      const act = p?.vibrationActuator;
      if (!act || (strong < 0.02 && weak < 0.02)) return;
      this.rumbleT = now + 60;
      try { act.playEffect?.(act.type || 'dual-rumble', { startDelay: 0, duration: 90, strongMagnitude: strong, weakMagnitude: weak })?.catch?.(() => {}); } catch (e) { /* not supported */ }
    }
  }

  // single pulse for impacts and kerbs on touch screens
  buzz(ms) {
    if (this.device !== 'touch' || (this.settings.vibration ?? 0.7) <= 0) return;
    try { navigator.vibrate?.(Math.round(ms * (this.settings.vibration ?? 0.7))); } catch (e) { /* not offered */ }
  }

  // menu navigation: returns 'up'|'down'|'left'|'right'|'ok'|'back' edges from any pad
  menuNav() {
    const pads = this.pads();
    if (!pads.length || this.learning) return null;
    const now = { up: false, down: false, left: false, right: false, ok: false, back: false };
    for (const p of pads) {
      const b = i => !!p.buttons[i]?.pressed;
      const std = p.mapping === 'standard';
      let h = -1;
      if (!std) for (const k of this.hatAxes(p)) { const i = hatIndex(p.axes[k]); if (i >= 0) { h = i; break; } }
      const wheel = padInfo(p).family === 'wheel';
      now.up ||= (std && b(12)) || hatHas(h, 'up') || (!wheel && p.axes[1] < -0.6);
      now.down ||= (std && b(13)) || hatHas(h, 'down') || (!wheel && p.axes[1] > 0.6);
      now.left ||= (std && b(14)) || hatHas(h, 'left') || (!wheel && p.axes[0] < -0.6);
      now.right ||= (std && b(15)) || hatHas(h, 'right') || (!wheel && p.axes[0] > 0.6);
      now.ok ||= b(0);
      now.back ||= b(1) || (std && b(9));
    }
    const prev = this._nav || {};
    this._nav = now;
    const t = performance.now();
    for (const k of ['up', 'down', 'left', 'right', 'ok', 'back']) {
      if (now[k] && !prev[k]) { this._navT = t + 380; return k; }
      if (now[k] && /up|down|left|right/.test(k) && t > (this._navT || 0)) { this._navT = t + 110; return k; }
    }
    return null;
  }
}

// On-screen controls for touch screens. Steering is either a drag anywhere on its half
// or two buttons; pedals sit on the other half with handbrake and gear buttons above.
// Pause, camera and look-back sit along the top edge.
export class TouchControls {
  constructor(input, root) {
    this.input = input;
    const el = this.el = document.createElement('div');
    el.className = 'touch';
    const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;
    el.innerHTML = `<div class="t-steer"><div class="t-knob"></div></div>
      <div class="t-arrows"><button class="t-left" aria-label="Steer left">${icon('M15 5 8 12l7 7z')}</button><button class="t-right" aria-label="Steer right">${icon('m9 5 7 7-7 7z')}</button></div>
      <div class="t-pedals">
        <button class="t-hb" aria-label="Handbrake">Handbrake</button>
        <div class="t-gears"><button class="t-up" aria-label="Shift up">+</button><button class="t-dn" aria-label="Shift down">−</button></div>
        <div class="t-brake" aria-label="Brake"><span>Brake</span></div><div class="t-thr" aria-label="Throttle"><span>Throttle</span></div>
      </div>
      <div class="t-top">
        <button class="t-pause" aria-label="Pause">${icon('M7 5h3.5v14H7zm6.5 0H17v14h-3.5z')}</button>
        <button class="t-cam" aria-label="Change camera">${icon('M4 7h3l2-2h6l2 2h3v12H4zm8 3a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z')}</button>
        <button class="t-back" aria-label="Look back">${icon('M12 5a7 7 0 1 1-6.7 9H7.4A5 5 0 1 0 8.5 8.5L11 11H4V4l3 3a7 7 0 0 1 5-2z')}</button>
      </div>`;
    root.appendChild(el);
    const T = input.touch;
    const steerZone = el.querySelector('.t-steer'), knob = el.querySelector('.t-knob');
    let sid = null, sx = 0;
    const span = () => Math.min(innerWidth * 0.14, 150) * (this.settings.touchRange ?? 1);
    steerZone.addEventListener('pointerdown', e => { sid = e.pointerId; sx = e.clientX; steerZone.setPointerCapture(sid); T.active = true; knob.style.left = (sx - steerZone.getBoundingClientRect().left) + 'px'; knob.classList.add('on'); });
    steerZone.addEventListener('pointermove', e => { if (e.pointerId !== sid) return; T.steer = clamp((e.clientX - sx) / span(), -1, 1); knob.style.transform = `translateX(${T.steer * span()}px)`; });
    const endSteer = e => { if (e.pointerId !== sid) return; sid = null; T.steer = 0; knob.style.transform = ''; knob.classList.remove('on'); };
    steerZone.addEventListener('pointerup', endSteer); steerZone.addEventListener('pointercancel', endSteer);
    const hold = (sel, key, v = 1) => {
      const b = el.querySelector(sel);
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); T[key] = v; if (key === 'lookBack') T.lookTap = true; T.active = true; b.classList.add('on'); });
      const end = () => { T[key] = 0; b.classList.remove('on'); };
      b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); b.addEventListener('lostpointercapture', end);
    };
    hold('.t-left', 'left'); hold('.t-right', 'right'); hold('.t-hb', 'handbrake'); hold('.t-back', 'lookBack', true);
    const pedal = (sel, key) => {
      const p = el.querySelector(sel);
      const set = e => { const r = p.getBoundingClientRect(); T[key] = clamp(0.35 + (r.bottom - e.clientY) / r.height, 0.35, 1); p.style.setProperty('--v', T[key]); };
      p.addEventListener('pointerdown', e => { p.setPointerCapture(e.pointerId); T.active = true; set(e); p.classList.add('on'); });
      p.addEventListener('pointermove', e => { if (p.hasPointerCapture(e.pointerId)) set(e); });
      const end = () => { T[key] = 0; p.classList.remove('on'); };
      p.addEventListener('pointerup', end); p.addEventListener('pointercancel', end);
    };
    pedal('.t-thr', 'throttle'); pedal('.t-brake', 'brake');
    const tap = (sel, edge) => el.querySelector(sel).addEventListener('pointerdown', e => { e.preventDefault(); input.touchEdges.add(edge); });
    tap('.t-up', 'shiftUp'); tap('.t-dn', 'shiftDown'); tap('.t-pause', 'pause'); tap('.t-cam', 'camera');
    this.apply();
  }

  // layout settings: steering mode, which side the pedals are on, control size
  apply() {
    const S = this.input.settings;
    this.el.dataset.steer = S.touchSteer === 'buttons' ? 'buttons' : 'drag';
    this.el.dataset.side = S.touchSide === 'left' ? 'left' : 'right';
    this.el.style.setProperty('--ts', S.touchSize || 1);
  }

  show(on, manual) {
    this.apply();
    this.el.style.display = on ? '' : 'none';
    this.setGears(manual);
    if (!on) Object.assign(this.input.touch, { steer: 0, throttle: 0, brake: 0, handbrake: 0, left: 0, right: 0, lookBack: false, active: false });
  }
  setGears(manual) { this.el.querySelector('.t-gears').style.display = manual ? '' : 'none'; }
  dispose() { this.el.remove(); }
}
