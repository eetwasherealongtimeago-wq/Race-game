// Settings: driving aids, controls (keys, pads, wheels and pedals, mouse), display,
// sound and gameplay. Changes apply at once and are saved.
import { ACTIONS, ACTION_NAMES, DEFAULT_KEYS, DEFAULT_PAD, describeKey, describePad } from '../game/input.js';
import { DIFFICULTY } from '../game/store.js';
import { QUALITY } from '../app.js';
import { esc, seg, slider, wire } from './dom.js';

const ONOFF = [['1', 'On'], ['0', 'Off']];
const AIDS = [['abs', 'Anti-lock brakes'], ['tcs', 'Traction control'], ['esc', 'Stability control'], ['steerAssist', 'Steering assistance'], ['autoGear', 'Automatic gearbox'], ['autoClutch', 'Automatic clutch']];
const PAD_ACTIONS = ['steer', 'throttle', 'brake', 'clutch', 'handbrake', 'shiftUp', 'shiftDown', 'camera', 'lookBack', 'reset', 'pause'];

export function settingsScreen(M, p) {
  const S = M.settings, app = M.app;
  const tab = p.tab || 'aids';
  const C = S.controls;
  let body = '';
  if (tab === 'aids') {
    body = AIDS.map(([k, l]) => `<div class="row"><span>${l}</span>${seg('aid.' + k, ONOFF, S.assists[k] ? '1' : '0')}</div>`).join('') +
      '<p class="note">Aids apply from your next session. The cars are fully simulated either way; aids only help you drive them.</p>';
  } else if (tab === 'controls') {
    const pad = app.input.pad();
    body = `<h3>Keyboard</h3><div class="binds">${ACTIONS.map(a => `<div class="bind"><span>${ACTION_NAMES[a]}</span><button data-key="${a}">${esc((C.keys[a] || []).map(describeKey).join(' / ') || '—')}</button></div>`).join('')}</div>
      <h3>Gamepad, wheel and pedals</h3>
      <p class="note">${pad ? `Using ${esc(pad.id.slice(0, 60))}` : 'Connect a controller or wheel and press any button on it.'}</p>
      <div class="binds">${PAD_ACTIONS.map(a => `<div class="bind"><span>${ACTION_NAMES[a]}</span><button data-pad="${a}" ${pad ? '' : 'disabled'}>${esc(describePad(C.pad[a], !pad || pad.mapping === 'standard'))}</button></div>`).join('')}</div>
      ${slider('deadzone', C.deadzone, 0, 0.25, 0.01, 'Steering dead zone', v => Math.round(v * 100) + '%')}
      ${slider('steerLinearity', C.steerLinearity, 1, 2.5, 0.05, 'Steering linearity', v => v.toFixed(2))}
      ${slider('steerSensitivity', C.steerSensitivity, 0.5, 1.5, 0.05, 'Steering sensitivity', v => Math.round(v * 100) + '%')}
      <div class="row"><span>Mouse steering</span>${seg('mouseSteer', ONOFF, C.mouseSteer ? '1' : '0')}</div>
      <p class="note">With mouse steering on, move the mouse sideways to steer; left button accelerates, right button brakes, wheel changes gear.</p>
      <button class="btn ghost" data-act="defaults">Restore default controls</button>`;
  } else if (tab === 'display') {
    body = `<div class="row"><span>Graphics</span>${seg('quality', [['auto', 'Automatic'], ...Object.entries(QUALITY).map(([k, q]) => [k, q.name])], S.quality)}</div>
      <div class="row"><span>Speed in</span>${seg('units', [['kmh', 'km/h'], ['mph', 'mph']], S.units)}</div>
      ${slider('fov', S.fov, 50, 80, 1, 'Field of view', v => v + '°')}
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
      ${seg('tab', [['aids', 'Driving aids'], ['controls', 'Controls'], ['display', 'Display'], ['sound', 'Sound'], ['game', 'Gameplay']], tab)}
      <div class="tabbody">${body}</div>
    </div>`, { offset: 0.27, zoom: 1.45 });
  const save = () => M.store.save();
  wire(main, (k, v) => {
    if (k === 'tab') { p.tab = v; M.render(); return; }
    if (k.startsWith('aid.')) S.assists[k.slice(4)] = v === '1';
    else if (k.startsWith('vol.')) { S.volume[k.slice(4)] = +v; app.audio?.setVolumes(S.volume); }
    else if (k in C) C[k] = k === 'mouseSteer' ? v === '1' : +v;
    else if (k === 'hud' || k === 'ghost') S[k] = v === '1';
    else if (k === 'fov') S.fov = +v;
    else S[k] = v;
    if (k === 'quality' && !app.session) app.applyQuality();
    save();
  }, { deadzone: v => Math.round(v * 100) + '%', steerLinearity: v => v.toFixed(2), steerSensitivity: v => Math.round(v * 100) + '%', fov: v => v + '°', 'vol.master': v => Math.round(v * 100) + '%', 'vol.engine': v => Math.round(v * 100) + '%', 'vol.effects': v => Math.round(v * 100) + '%', 'vol.ambience': v => Math.round(v * 100) + '%', 'vol.codriver': v => Math.round(v * 100) + '%' });
  main.querySelectorAll('[data-key]').forEach(b => b.addEventListener('click', async () => {
    b.textContent = 'Press a key…'; b.classList.add('wait');
    const code = await app.input.learnBinding('key');
    if (code && code !== 'Escape') C.keys[b.dataset.key] = [code];
    save(); M.render();
  }));
  main.querySelectorAll('[data-pad]').forEach(b => b.addEventListener('click', async () => {
    const a = b.dataset.pad;
    b.textContent = a === 'steer' ? 'Turn the wheel or stick to the right…' : /throttle|brake|clutch/.test(a) ? 'Press the pedal or trigger…' : 'Press a button…';
    b.classList.add('wait');
    const r = await app.input.learnBinding(a === 'steer' ? 'steer' : /throttle|brake|clutch/.test(a) ? 'axis' : 'button');
    if (r) C.pad[a] = r;
    save(); M.render();
  }));
  main.querySelector('[data-act=defaults]')?.addEventListener('click', () => { C.keys = structuredClone(DEFAULT_KEYS); C.pad = structuredClone(DEFAULT_PAD); Object.assign(C, { deadzone: 0.06, steerLinearity: 1.3, steerSensitivity: 1, mouseSteer: false }); save(); M.render(); });
  main.querySelector('[data-act=wipe]')?.addEventListener('click', e => {
    const b = e.currentTarget;
    if (!b.dataset.confirm) { b.dataset.confirm = 1; b.textContent = 'Confirm: erase cars, credits and records'; return; }
    M.store.reset(); M.toast('New career started'); M.home0();
  });
}
