// Driving input from keyboard, gamepads and wheels (any device the browser exposes
// through the Gamepad API), mouse steering and touch. The device last used drives the
// car; bindings for wheels and pedals are learned by moving the control.
import { clamp } from '../world/noise.js';

export const ACTIONS = ['throttle', 'brake', 'steerLeft', 'steerRight', 'handbrake', 'shiftUp', 'shiftDown', 'clutch', 'camera', 'lookBack', 'reset', 'pause', 'hud'];
export const ACTION_NAMES = {
  throttle: 'Throttle', brake: 'Brake', steerLeft: 'Steer left', steerRight: 'Steer right', steer: 'Steering', handbrake: 'Handbrake',
  shiftUp: 'Shift up', shiftDown: 'Shift down', clutch: 'Clutch', camera: 'Change camera', lookBack: 'Look back', reset: 'Recover car', pause: 'Pause', hud: 'Toggle HUD',
};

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

const keyName = code => code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow(.*)/, '$1 arrow').replace(/Left$/, ' left').replace(/Right$/, ' right').replace('Space', 'Space bar');
export const describeKey = keyName;
// names for the standard gamepad layout; wheels and pedals report their own axes and buttons
const PAD_BUTTONS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick', 'Right stick', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
const PAD_AXES = ['Left stick', 'Left stick vertical', 'Right stick', 'Right stick vertical'];
export const describePad = (b, standard = true) => !b ? '—'
  : b.axis !== undefined ? (standard && PAD_AXES[b.axis] ? PAD_AXES[b.axis] : `Axis ${b.axis + 1}`) + (b.invert ? ' (inverted)' : '')
  : standard && PAD_BUTTONS[b.button] ? PAD_BUTTONS[b.button] : `Button ${b.button + 1}`;

export class Input {
  constructor(settings) {
    this.settings = settings; // { keys, pad, padId, steerLinearity, deadzone, steerSensitivity, mouseSteer, touch }
    this.down = new Set();
    this.pressed = new Set(); // edges since last poll
    this.device = 'keyboard';
    this.mouse = { x: 0.5, buttons: 0, active: false };
    this.touch = { steer: 0, throttle: 0, brake: 0, handbrake: 0, active: false };
    this.padPrev = [];
    this.state = { steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0, digital: true };
    this._thr = 0; this._brk = 0;
    this.enabled = true;
    this.listeners = [];
    this.learn = null;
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
  }

  dispose() { for (const [t, e, f, o] of this.listeners) t.removeEventListener(e, f, o); }

  isDriveKey(code) {
    const k = this.settings.keys;
    for (const a of ACTIONS) if (k[a]?.includes(code)) return true;
    return false;
  }

  keyHeld(action) { return (this.settings.keys[action] || []).some(c => this.down.has(c)); }
  keyEdge(action) { return (this.settings.keys[action] || []).some(c => this.pressed.has(c)); }

  // the first connected pad, or the one chosen in settings
  pad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let best = null;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      if (this.settings.padId && p.id === this.settings.padId) return p;
      if (!best) best = p;
    }
    return best;
  }

  padValue(p, b) {
    if (!b || !p) return 0;
    if (b.button !== undefined) { const x = p.buttons[b.button]; return x ? (typeof x === 'object' ? Math.max(x.value, x.pressed ? 1 : 0) : x) : 0; }
    if (b.axis !== undefined) {
      const raw = p.axes[b.axis] ?? 0;
      if (b.rest !== undefined) return clamp((raw - b.rest) / ((b.full ?? 1) - b.rest), 0, 1);
      return raw;
    }
    return 0;
  }

  padEdge(p, action) {
    const b = this.settings.pad[action];
    if (!b || b.button === undefined || !p) return false;
    const now = this.padValue(p, b) > 0.5, was = this.padPrev[b.button];
    return now && !was;
  }

  // Wait for the player to move a control: resolves with a binding.
  // kind 'key' | 'button' | 'axis' (for pedals and wheel)
  learnBinding(kind) {
    return new Promise(resolve => {
      if (kind === 'key') { this.learn = { kind, done: code => resolve(code) }; return; }
      const p0 = this.pad();
      if (!p0) { resolve(null); return; }
      const base = p0.axes.slice(), bbase = p0.buttons.map(b => b.value);
      const t0 = performance.now();
      const tick = () => {
        const p = this.pad();
        if (!p || performance.now() - t0 > 8000) { resolve(null); return; }
        if (kind === 'button') {
          const i = p.buttons.findIndex((b, k) => b.value > 0.6 && bbase[k] < 0.3);
          if (i >= 0) { resolve({ button: i }); return; }
        } else {
          let bi = -1, bd = 0;
          p.axes.forEach((a, k) => { const d = Math.abs(a - base[k]); if (d > bd) { bd = d; bi = k; } });
          if (bd > 0.6) {
            // pedals: record where it rested and the direction it moved
            const full = Math.sign(p.axes[bi] - base[bi]);
            resolve({ axis: bi, rest: Math.round(base[bi]), full, ...(kind === 'steer' ? { rest: undefined, full: undefined, invert: p.axes[bi] < base[bi] } : {}) });
            return;
          }
          const i = p.buttons.findIndex((b, k) => b.value > 0.6 && bbase[k] < 0.3);
          if (i >= 0 && kind !== 'steer') { resolve({ button: i }); return; }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  // Sample all devices; returns the driving state and a set of edge-triggered actions.
  poll(dt, speed = 0) {
    const S = this.settings, st = this.state;
    const edges = new Set();
    for (const a of ['shiftUp', 'shiftDown', 'camera', 'lookBack', 'reset', 'pause', 'hud']) if (this.keyEdge(a)) edges.add(a);
    if (this.pressed.has('#wheelUp')) edges.add('shiftUp');
    if (this.pressed.has('#wheelDown')) edges.add('shiftDown');
    if (this.touchEdge) { edges.add(this.touchEdge); this.touchEdge = null; }
    this.pressed.clear();
    const p = this.pad();
    let padSteer = 0, padThr = 0, padBrk = 0, padHb = 0, padClutch = 0, padActive = false;
    if (p) {
      for (const a of ['shiftUp', 'shiftDown', 'camera', 'lookBack', 'reset', 'pause', 'hud']) if (this.padEdge(p, a)) edges.add(a);
      const sb = S.pad.steer;
      let x = sb ? this.padValue(p, sb) : 0;
      if (sb?.invert) x = -x;
      const dz = S.deadzone ?? 0.06;
      x = Math.abs(x) < dz ? 0 : Math.sign(x) * (Math.abs(x) - dz) / (1 - dz);
      padSteer = Math.sign(x) * Math.abs(x) ** (S.steerLinearity ?? 1.3);
      if (S.pad.steerLeft || S.pad.steerRight) padSteer += this.padValue(p, S.pad.steerRight) - this.padValue(p, S.pad.steerLeft);
      padThr = this.padValue(p, S.pad.throttle);
      padBrk = this.padValue(p, S.pad.brake);
      padHb = this.padValue(p, S.pad.handbrake);
      padClutch = this.padValue(p, S.pad.clutch);
      if (Math.abs(padSteer) > 0.15 || padThr > 0.1 || padBrk > 0.1 || p.buttons.some(b => b.pressed)) padActive = true;
      this.padPrev = p.buttons.map(b => b.value > 0.5);
    }
    if (padActive) this.device = 'pad';
    if (this.touch.active) this.device = 'touch';
    let steer, thr, brk, hb, clutch = 0, digital = false;
    if (this.device === 'pad') {
      steer = clamp(padSteer, -1, 1); thr = padThr; brk = padBrk; hb = padHb; clutch = padClutch;
    } else if (this.device === 'mouse' && S.mouseSteer) {
      steer = clamp((this.mouse.x - 0.5) / 0.32, -1, 1);
      steer = Math.sign(steer) * Math.abs(steer) ** 1.25;
      thr = this.mouse.buttons & 1 ? 1 : 0; brk = this.mouse.buttons & 2 ? 1 : 0;
      hb = this.mouse.buttons & 4 ? 1 : 0;
      if (this.keyHeld('throttle')) thr = 1;
      if (this.keyHeld('brake')) brk = 1;
      if (this.keyHeld('handbrake')) hb = 1;
    } else if (this.device === 'touch') {
      steer = this.touch.steer; thr = this.touch.throttle; brk = this.touch.brake; hb = this.touch.handbrake;
      digital = false;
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
    st.lookBack = this.keyHeld('lookBack') || (p && this.padValue(p, S.pad.lookBack) > 0.5);
    return { state: st, edges };
  }

  // menu navigation: returns 'up'|'down'|'left'|'right'|'ok'|'back' edges from the pad
  menuNav() {
    const p = this.pad();
    if (!p) return null;
    const b = i => p.buttons[i]?.pressed;
    const now = { up: b(12) || p.axes[1] < -0.6, down: b(13) || p.axes[1] > 0.6, left: b(14) || p.axes[0] < -0.6, right: b(15) || p.axes[0] > 0.6, ok: b(0), back: b(1) || b(9) };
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

// On-screen controls for touch screens: drag anywhere on the left half to steer,
// pedals on the right, handbrake and gear buttons above them.
export class TouchControls {
  constructor(input, root) {
    this.input = input;
    const el = this.el = document.createElement('div');
    el.className = 'touch';
    el.innerHTML = `<div class="t-steer"><div class="t-knob"></div></div>
      <button class="t-hb" aria-label="Handbrake">HB</button>
      <div class="t-gears"><button class="t-up" aria-label="Shift up">+</button><button class="t-dn" aria-label="Shift down">−</button></div>
      <div class="t-brake" aria-label="Brake"></div><div class="t-thr" aria-label="Throttle"></div>`;
    root.appendChild(el);
    const T = input.touch;
    const steerZone = el.querySelector('.t-steer'), knob = el.querySelector('.t-knob');
    let sid = null, sx = 0;
    steerZone.addEventListener('pointerdown', e => { sid = e.pointerId; sx = e.clientX; steerZone.setPointerCapture(sid); T.active = true; knob.style.left = sx + 'px'; knob.classList.add('on'); });
    steerZone.addEventListener('pointermove', e => { if (e.pointerId !== sid) return; T.steer = clamp((e.clientX - sx) / (innerWidth * 0.14), -1, 1); knob.style.transform = `translateX(${T.steer * innerWidth * 0.14}px)`; });
    const endSteer = e => { if (e.pointerId !== sid) return; sid = null; T.steer = 0; knob.style.transform = ''; knob.classList.remove('on'); };
    steerZone.addEventListener('pointerup', endSteer); steerZone.addEventListener('pointercancel', endSteer);
    const pedal = (sel, key) => {
      const p = el.querySelector(sel);
      const set = e => { const r = p.getBoundingClientRect(); T[key] = clamp(0.35 + (r.bottom - e.clientY) / r.height, 0.35, 1); p.style.setProperty('--v', T[key]); };
      p.addEventListener('pointerdown', e => { p.setPointerCapture(e.pointerId); T.active = true; set(e); p.classList.add('on'); });
      p.addEventListener('pointermove', e => { if (p.hasPointerCapture(e.pointerId)) set(e); });
      const end = () => { T[key] = 0; p.classList.remove('on'); };
      p.addEventListener('pointerup', end); p.addEventListener('pointercancel', end);
    };
    pedal('.t-thr', 'throttle'); pedal('.t-brake', 'brake');
    const hb = el.querySelector('.t-hb');
    hb.addEventListener('pointerdown', e => { e.preventDefault(); T.handbrake = 1; T.active = true; });
    hb.addEventListener('pointerup', () => { T.handbrake = 0; });
    hb.addEventListener('pointercancel', () => { T.handbrake = 0; });
    el.querySelector('.t-up').addEventListener('pointerdown', e => { e.preventDefault(); input.touchEdge = 'shiftUp'; });
    el.querySelector('.t-dn').addEventListener('pointerdown', e => { e.preventDefault(); input.touchEdge = 'shiftDown'; });
  }
  show(on, manual) { this.el.style.display = on ? '' : 'none'; this.el.querySelector('.t-gears').style.display = manual ? '' : 'none'; }
  dispose() { this.el.remove(); }
}
