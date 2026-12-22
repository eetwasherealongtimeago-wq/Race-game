// Settings: driving aids, controls (keys, pads, wheels and pedals, mouse), display,
// sound and gameplay. Changes apply at once and are saved.
import { ACTIONS, ACTION_NAMES, GEAR_ACTIONS, DEFAULT_KEYS, DEFAULT_PAD, describeKey, describePad, padInfo } from '../game/input.js';
import { DEFAULT_SEAT, DIFFICULTY, STEERING, steeringPreset } from '../game/store.js';
import { QUALITY } from '../app.js';
import { CAMERA_NAMES } from '../game/cameras.js';
import { esc, seg, slider, wire } from './dom.js';

const ONOFF = [['1', 'On'], ['0', 'Off']];
const LEVELS = [['full', 'Full'], ['sport', 'Sport'], ['0', 'Off']];
const rangeFmt = v => v ? v + '°' : 'Off';
const cm = v => { const n = Math.round(v * 100); return n ? `${n > 0 ? '+' : '−'}${Math.abs(n)} cm` : 'Standard'; };
const pc = v => Math.round(v * 100) + '%';
const PRESETS = [['relaxed', 'Relaxed'], ['standard', 'Standard'], ['quick', 'Quick'], ['raw', 'Direct'], ['custom', 'Custom']];
const AIDS = [['abs', 'Anti-lock brakes'], ['tcs', 'Traction control'], ['esc', 'Stability control'], ['steerAssist', 'Steering assistance'], ['autoGear', 'Automatic gearbox'], ['autoClutch', 'Automatic clutch']];
const PAD_ACTIONS = ['steer', 'throttle', 'brake', 'clutch', 'handbrake', 'shiftUp', 'shiftDown', 'camera', 'lookBack', 'reset', 'pause'];
const OPTIONAL = new Set(['clutch', 'handbrake', 'lookBack', ...GEAR_ACTIONS]);
const FAMILY = { playstation: 'PlayStation layout', xbox: 'Xbox layout', switch: 'Switch layout', wheel: 'Wheel', generic: 'Controller' };
// guided set-up for a wheel, pedals and paddles; optional steps can be skipped
const WHEEL_STEPS = [
  ['steer', 'steer', 'Turn the wheel a quarter turn to the right'],
  ['throttle', 'axis', 'Press the throttle pedal all the way down'],
  ['brake', 'axis', 'Press the brake pedal'],
  ['clutch', 'axis', 'Press the clutch pedal, or skip if you have none'],
  ['shiftUp', 'button', 'Pull the upshift paddle'],
  ['shiftDown', 'button', 'Pull the downshift paddle'],
  ['handbrake', 'axis', 'Pull the handbrake, or skip if you have none'],
];
const learnKind = a => a === 'steer' ? 'steer' : /throttle|brake|clutch|handbrake/.test(a) ? 'axis' : 'button';
const learnPrompt = a => a === 'steer' ? 'Turn the wheel or stick to the right…' : /throttle|brake|clutch/.test(a) ? 'Press the pedal or trigger…' : a.startsWith('gear') ? 'Select the gear…' : 'Press a button…';

export function settingsScreen(M, p) {
  const S = M.settings, app = M.app;
  const tab = p.tab || 'aids';
  const C = S.controls;
  let body = '';
  if (tab === 'aids') {
    body = AIDS.map(([k, l]) => `<div class="row"><span>${l}</span>${k === 'tcs' || k === 'esc' ? seg('aid.' + k, LEVELS, !S.assists[k] ? '0' : S.assists[k] === 'full' ? 'full' : 'sport') : seg('aid.' + k, ONOFF, S.assists[k] ? '1' : '0')}</div>`).join('') +
      '<p class="note">Sport lets the car slide before it steps in. Full steps in early and suits the wet. The cars are fully simulated either way; aids only help you drive them.</p>';
  } else if (tab === 'steering') {
    const H = S.steering;
    body = `<div class="row"><span>Steering feel</span>${seg('steerPreset', PRESETS.filter(x => x[0] !== 'custom' || steeringPreset(H) === 'custom'), steeringPreset(H))}</div>
      <section class="tune"><h4>All controls</h4><p>These work with steering assistance on. Changes apply at once, also from the pause menu.</p>
      ${slider('st.amount', H.amount, 0.6, 1.5, 0.05, 'Steering strength', pc)}
      ${slider('st.fast', H.fast, 0.6, 1.5, 0.05, 'Strength at high speed', pc)}
      ${slider('st.counter', H.counter, 0, 1, 0.05, 'Counter-steer help', v => v ? pc(v) : 'Off')}</section>
      <section class="tune"><h4>Keyboard and buttons</h4>
      ${slider('st.turnIn', H.turnIn, 0.4, 2.5, 0.05, 'Turn-in speed', pc)}
      ${slider('st.centre', H.centre, 0.4, 2.5, 0.05, 'Return to centre', pc)}</section>
      <section class="tune"><h4>Stick and wheel</h4>
      ${slider('steerSensitivity', C.steerSensitivity, 0.5, 1.5, 0.05, 'Sensitivity', pc)}
      ${slider('steerLinearity', C.steerLinearity, 1, 2.5, 0.05, 'Stick linearity', v => v.toFixed(2))}
      ${slider('deadzone', C.deadzone, 0, 0.25, 0.01, 'Stick dead zone', pc)}
      ${slider('wheelRange', C.wheelRange ?? 0, 0, 1080, 90, 'Wheel rotation', rangeFmt)}
      <p>Set wheel rotation to match your wheel, so each car keeps its own steering lock. Off uses the full range for every car.</p></section>
      <section class="tune"><h4>Mouse</h4>
      <div class="row"><span>Mouse steering</span>${seg('mouseSteer', ONOFF, C.mouseSteer ? '1' : '0')}</div>
      ${slider('mouseRange', C.mouseRange ?? 1, 0.4, 1.4, 0.05, 'Movement for full lock', pc)}
      <p>Move the mouse sideways to steer. Left button accelerates, right button brakes, wheel changes gear.</p></section>
      ${app.hasTouch ? `<section class="tune"><h4>Touch screen</h4>
      <div class="row"><span>Steering</span>${seg('touchSteer', [['drag', 'Drag'], ['buttons', 'Buttons']], C.touchSteer || 'drag')}</div>
      ${slider('touchRange', C.touchRange ?? 1, 0.4, 1.8, 0.05, 'Drag for full lock', pc)}</section>` : ''}
      <button class="btn ghost" data-act="steerreset">Restore standard steering</button>`;
  } else if (tab === 'controls' && p.wizard != null) {
    const [a, , text] = WHEEL_STEPS[p.wizard];
    body = `<h3>Wheel set-up</h3><p class="note">Step ${p.wizard + 1} of ${WHEEL_STEPS.length}</p>
      <div class="wizard"><b>${esc(text)}</b><span>${esc(ACTION_NAMES[a])}</span></div>
      <div class="actions"><button class="btn ghost" data-act="wskip">${OPTIONAL.has(a) ? 'Skip' : 'Skip this step'}</button><button class="btn ghost" data-act="wstop">Stop set-up</button></div>`;
  } else if (tab === 'controls') {
    const pads = app.input.pads(), infos = pads.map(padInfo);
    const byId = Object.fromEntries(infos.map(i => [i.id, i]));
    const def = padInfo(app.input.pad());
    const famOf = b => b?.dev ? byId[b.dev]?.family ?? false : def?.standard === false ? false : def?.family ?? 'xbox';
    const devName = b => b?.dev ? (byId[b.dev]?.name ?? 'Device not connected') : '';
    const bindRow = a => {
      const b = C.pad[a];
      const label = describePad(b, famOf(b));
      return `<div class="bind"><span>${ACTION_NAMES[a]}</span><button data-pad="${a}" ${pads.length ? '' : 'disabled'}>${esc(label)}${b?.dev && pads.length > 1 ? `<small>${esc(devName(b))}</small>` : ''}</button>${b && OPTIONAL.has(a) ? `<button class="clr" data-clear="${a}" aria-label="Clear ${esc(ACTION_NAMES[a])}">×</button>` : ''}</div>`;
    };
    const wheel = infos.find(i => i.family === 'wheel');
    body = `<h3>Devices</h3>
      ${pads.length ? `<ul class="devices">${infos.map(i => `<li><b>${esc(i.name)}</b><span>${FAMILY[i.family]}${i.standard ? '' : ' · raw mapping'}</span></li>`).join('')}</ul>`
        : '<p class="note">Connect a controller, wheel or pedals and press any button on it. Browsers only report a controller after a button press.</p>'}
      ${wheel ? `<button class="btn" data-act="wizard">Set up ${esc(wheel.name)}</button>` : ''}
      <h3>Keyboard</h3><div class="binds">${ACTIONS.map(a => `<div class="bind"><span>${ACTION_NAMES[a]}</span><button data-key="${a}">${esc((C.keys[a] || []).map(describeKey).join(' / ') || '—')}</button></div>`).join('')}</div>
      <h3>Controller, wheel and pedals</h3>
      <div class="binds">${PAD_ACTIONS.map(bindRow).join('')}</div>
      <h3>H-pattern shifter</h3>
      <p class="note">Bind each gate to drive with a shifter: a held gate selects that gear and the centre is neutral. Works with the gearbox aid off.</p>
      <div class="binds">${GEAR_ACTIONS.map(bindRow).join('')}</div>
      <h3>Feedback</h3>
      ${slider('vibration', C.vibration ?? 0.7, 0, 1, 0.05, 'Vibration', v => v ? Math.round(v * 100) + '%' : 'Off')}
      <p class="note">Sensitivity, wheel rotation, mouse and touch steering are on the Steering tab.</p>
      ${app.hasTouch ? `<h3>Touch screen</h3>
      <div class="row"><span>Pedals on the</span>${seg('touchSide', [['right', 'Right'], ['left', 'Left']], C.touchSide || 'right')}</div>
      <div class="row"><span>Control size</span>${seg('touchSize', [['0.85', 'Small'], ['1', 'Medium'], ['1.2', 'Large']], String(C.touchSize || 1))}</div>` : ''}
      <button class="btn ghost" data-act="defaults">Restore default controls</button>`;
  } else if (tab === 'camera') {
    const E = S.seat;
    body = `<div class="row"><span>View while driving</span>${seg('camera', ['chase', 'far', 'hood', 'bumper', 'cockpit'].map(m => [m, CAMERA_NAMES[m]]), S.camera)}</div>
      ${slider('fov', S.fov, 50, 80, 1, 'Field of view', v => v + '°')}
      <section class="tune"><h4>First person</h4>
      ${slider('seat.fov', E.fov, 45, 95, 1, 'Field of view', v => v + '°')}
      ${slider('seat.height', E.height, -0.12, 0.12, 0.01, 'Seat height', cm)}
      ${slider('seat.reach', E.reach, -0.2, 0.2, 0.01, 'Distance from the wheel', cm)}
      ${slider('seat.look', E.look, 0, 1, 0.05, 'Look into corners', v => v ? pc(v) : 'Off')}
      ${slider('seat.motion', E.motion, 0, 1, 0.05, 'Head movement', v => v ? pc(v) : 'Off')}</section>
      <button class="btn ghost" data-act="seatreset">Restore standard seat</button>`;
  } else if (tab === 'display') {
    body = `<div class="row"><span>Graphics</span>${seg('quality', [['auto', 'Automatic'], ...Object.entries(QUALITY).map(([k, q]) => [k, q.name])], S.quality)}</div>
      <div class="row"><span>Speed in</span>${seg('units', [['kmh', 'km/h'], ['mph', 'mph']], S.units)}</div>
      <div class="row"><span>HUD</span>${seg('hud', ONOFF, S.hud ? '1' : '0')}</div>
      <p class="note">Graphics changes take effect from the next session.</p>`;
  } else if (tab === 'sound') {
    body = [['master', 'Master'], ['engine', 'Engines'], ['effects', 'Tyres and impacts'], ['ambience', 'Ambience'], ['codriver', 'Co-driver']].map(([k, l]) => slider('vol.' + k, S.volume[k], 0, 1, 0.05, l, v => Math.round(v * 100) + '%')).join('') +
      `<div class="row"><span>Co-driver calls</span>${seg('codriver', [['voice', 'Voice and notes'], ['icons', 'Notes only'], ['off', 'Off']], S.codriver)}</div>`;
  } else {
    body = `<div class="row"><span>Opponents' skill</span>${seg('difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]), S.difficulty)}</div>
      <div class="row"><span>Damage</span>${seg('damage', [['full', 'Visual and mechanical'], ['visual', 'Visual only'], ['off', 'Off']], S.damage)}</div>
      <div class="row"><span>Ghost car in time trial</span>${seg('ghost', ONOFF, S.ghost ? '1' : '0')}</div>
      <h3>Progress</h3><button class="btn ghost" data-act="wipe">Start a new career</button>`;
  }
  const main = M.frame('Settings', `
    <div class="panel scroll wide">
      ${seg('tab', [['aids', 'Driving aids'], ['steering', 'Steering'], ['controls', 'Controls'], ['camera', 'Camera'], ['display', 'Display'], ['sound', 'Sound'], ['game', 'Gameplay']], tab)}
      <div class="tabbody">${body}</div>
    </div>`, { offset: 0.27, zoom: 1.45 });
  const save = () => M.store.save();
  // poll for controllers appearing or disappearing while this tab is open
  clearInterval(M._padWatch);
  if (tab === 'controls' && p.wizard == null) {
    const sig = () => app.input.pads().map(q => q.id).join('|');
    let last = sig();
    M._padWatch = setInterval(() => { if (!main.isConnected) { clearInterval(M._padWatch); return; } if (app.input.learning) return; const n = sig(); if (n !== last) { last = n; M.render(); } }, 700);
  }
  wire(main, (k, v) => {
    if (k === 'tab') { if (p.wizard != null) { p.wizRun = null; p.wizard = null; app.input.cancelLearn?.(); } p.tab = v; M.render(); return; }
    if (k.startsWith('aid.')) { S.assists[k.slice(4)] = v === '1' ? true : v === '0' ? false : v; app.session?.setAssists?.(S.assists); app.touch?.apply?.(); app.touch?.setGears?.(!S.assists.autoGear); }
    else if (k === 'steerPreset') { if (STEERING[v]) Object.assign(S.steering, STEERING[v]); save(); M.render(); return; }
    else if (k.startsWith('st.')) { S.steering[k.slice(3)] = +v; const n = steeringPreset(S.steering); main.querySelectorAll('[data-seg=steerPreset] button').forEach(b => b.classList.toggle('on', b.dataset.v === n)); }
    else if (k.startsWith('vol.')) { S.volume[k.slice(4)] = +v; app.audio?.setVolumes(S.volume); }
    else if (k === 'touchSteer' || k === 'touchSide') { C[k] = v; app.touch?.apply(); }
    else if (k === 'touchSize') { C[k] = +v; app.touch?.apply(); }
    else if (k in C || ['wheelRange', 'vibration', 'touchRange', 'mouseRange'].includes(k)) C[k] = k === 'mouseSteer' ? v === '1' : +v;
    else if (k === 'hud' || k === 'ghost') S[k] = v === '1';
    else if (k === 'fov') { S.fov = +v; if (app.session) app.session.rig.baseFov = S.fov; }
    else if (k.startsWith('seat.')) S.seat[k.slice(5)] = +v;
    else if (k === 'camera') { S.camera = v; const rig = app.session?.rig; if (rig && !app.replay && rig.mode !== 'orbit') rig.set(v); }
    else S[k] = v;
    if (k === 'quality' && !app.session) app.applyQuality();
    save();
    if (k === 'vibration' && +v > 0) app.input.rumble(0.6, 0.6);
  }, { 'seat.height': cm, 'seat.reach': cm, 'seat.look': v => +v ? pc(v) : 'Off', 'seat.motion': v => +v ? pc(v) : 'Off', 'seat.fov': v => v + '°', 'st.amount': pc, 'st.fast': pc, 'st.turnIn': pc, 'st.centre': pc, 'st.counter': v => +v ? pc(v) : 'Off', touchRange: pc, mouseRange: pc, wheelRange: rangeFmt, vibration: v => v ? Math.round(v * 100) + '%' : 'Off', deadzone: v => Math.round(v * 100) + '%', steerLinearity: v => v.toFixed(2), steerSensitivity: v => Math.round(v * 100) + '%', fov: v => v + '°', 'vol.master': v => Math.round(v * 100) + '%', 'vol.engine': v => Math.round(v * 100) + '%', 'vol.effects': v => Math.round(v * 100) + '%', 'vol.ambience': v => Math.round(v * 100) + '%', 'vol.codriver': v => Math.round(v * 100) + '%' });
  main.querySelectorAll('[data-key]').forEach(b => b.addEventListener('click', async () => {
    b.textContent = 'Press a key…'; b.classList.add('wait');
    const code = await app.input.learnBinding('key');
    if (code && code !== 'Escape') C.keys[b.dataset.key] = [code];
    save(); M.render();
  }));
  main.querySelectorAll('[data-pad]').forEach(b => b.addEventListener('click', async () => {
    const a = b.dataset.pad;
    b.textContent = learnPrompt(a);
    b.classList.add('wait');
    const r = await app.input.learnBinding(learnKind(a), a);
    if (r) C.pad[a] = r;
    save(); M.render();
  }));
  main.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', () => { delete C.pad[b.dataset.clear]; save(); M.render(); }));
  main.querySelector('[data-act=defaults]')?.addEventListener('click', () => { C.keys = structuredClone(DEFAULT_KEYS); C.pad = structuredClone(DEFAULT_PAD); Object.assign(C, { deadzone: 0.06, steerLinearity: 1.3, steerSensitivity: 1, mouseSteer: false, wheelRange: 0, vibration: 0.7 }); save(); M.render(); });
  main.querySelector('[data-act=seatreset]')?.addEventListener('click', () => { Object.assign(S.seat, DEFAULT_SEAT); save(); M.render(); });
  main.querySelector('[data-act=steerreset]')?.addEventListener('click', () => { Object.assign(S.steering, STEERING.standard); Object.assign(C, { steerSensitivity: 1, steerLinearity: 1.3, deadzone: 0.06, wheelRange: 0, touchRange: 1, mouseRange: 1 }); save(); M.render(); });
  // wheel set-up: learn each control in turn
  main.querySelector('[data-act=wizard]')?.addEventListener('click', async () => {
    const run = p.wizRun = {};
    for (let i = 0; i < WHEEL_STEPS.length; i++) {
      if (p.wizRun !== run) return;
      p.wizard = i; M.render();
      const [a, kind] = WHEEL_STEPS[i];
      const r = await app.input.learnBinding(kind, a);
      if (p.wizRun !== run) return;
      if (r) C.pad[a] = r;
    }
    p.wizard = null; p.wizRun = null;
    if ((C.wheelRange ?? 0) === 0) C.wheelRange = 900;
    save(); M.render(); M.toast('Wheel set up');
  });
  main.querySelector('[data-act=wskip]')?.addEventListener('click', () => app.input.cancelLearn?.());
  main.querySelector('[data-act=wstop]')?.addEventListener('click', () => { p.wizRun = null; p.wizard = null; app.input.cancelLearn?.(); save(); M.render(); });
  main.querySelector('[data-act=wipe]')?.addEventListener('click', e => {
    const b = e.currentTarget;
    if (!b.dataset.confirm) { b.dataset.confirm = 1; b.textContent = 'Confirm: erase cars, credits and records'; return; }
    M.store.reset(); M.toast('New career started'); M.home0();
  });
}
