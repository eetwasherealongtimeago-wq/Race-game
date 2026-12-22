// Application shell: renderer, input, store, audio and the screen flow between menus
// and driving sessions.
import * as THREE from 'three';
import { setAnisotropy } from './render/materials.js';
import { Input, TouchControls, carWheelDegrees } from './game/input.js';
import { Haptics } from './game/haptics.js';
import { Session } from './game/session.js';
import { Hud } from './ui/hud.js';
import { Store, DIFFICULTY } from './game/store.js';
import { buildNotes, CoDriver } from './game/pacenotes.js';
import { Ghost, ReplayPlayer } from './game/replay.js';
import { GameAudio } from './audio/audio.js';
import { CarView, loadCar } from './render/carview.js';

export const QUALITY = {
  high: { name: 'High', pixel: 2, world: { shadows: 2048, terrain: 1, trees: 1, treeDistance: 900, treeNear: 200 }, env: { shadows: 2048 }, particles: 1 },
  medium: { name: 'Medium', pixel: 1.5, world: { shadows: 2048, terrain: 1, trees: 0.8, treeDistance: 650, treeNear: 150 }, env: { shadows: 1024 }, particles: 0.7, carShadows: false, carDetail: 32 },
  low: { name: 'Low', pixel: 1, world: { shadows: 0, terrain: 2, trees: 0.55, treeDistance: 450, treeNear: 110, treeShadows: false }, env: { shadows: 0 }, particles: 0.4, carShadows: false, carDetail: 22 },
};

export class App {
  constructor() {
    this.store = new Store();
    this.settings = this.store.settings;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.className = 'view';
    document.body.appendChild(r.domElement);
    setAnisotropy(Math.min(8, r.capabilities.getMaxAnisotropy()));
    this.ui = document.getElementById('ui') || Object.assign(document.body.appendChild(document.createElement('div')), { id: 'ui' });
    this.applyQuality();
    this.input = new Input(this.settings.controls);
    this.hasTouch = matchMedia('(pointer: coarse)').matches;
    if (this.hasTouch) document.body.classList.add('has-touch');
    this.audio = new GameAudio(this.settings);
    this.hud = new Hud(this.ui, this.settings);
    this.hud.show(false);
    this.touch = this.hasTouch ? new TouchControls(this.input, this.ui) : null;
    this.touch?.show(false);
    this.haptics = new Haptics(this.input);
    // controllers coming and going: tell the player, pause if the one driving drops out
    this.input.onDevice = (type, info, driving) => {
      this.onDevice?.(type, info);
      if (type === 'disconnected' && driving && this.state === 'session' && this.session && !this.session.paused && !this.replay) this.setPaused(true);
    };
    // leaving the page pauses the session; coming back takes the screen lock again
    document.addEventListener('visibilitychange', () => {
      if (this.state !== 'session' || !this.session) return;
      if (document.visibilityState === 'hidden') { if (!this.session.paused && !this.replay && this.test.render) this.setPaused(true); }
      else { this.wakeLock = null; this.keepAwake(true); }
    });
    // phones: turning to portrait mid-race pauses; the page asks to be turned back
    this.portrait = matchMedia('(orientation: portrait) and (pointer: coarse) and (max-width: 600px)');
    this.session = null;
    this.state = 'menu';
    // test hooks: ?norender skips drawing, ?ts=N runs N session updates per frame at 1/60 s
    const Q = new URLSearchParams(location.search);
    this.test = { bot: Q.has('bot'), render: !Q.has('norender'), reps: +(Q.get('ts') || 1), dt: Q.get('ts') ? 1 / 60 : undefined };
    this.last = performance.now();
    this.fps = 0;
    addEventListener('resize', () => this.resize());
    this.resize();
    requestAnimationFrame(t => this.frame(t));
  }

  get aspect() { return innerWidth / innerHeight; }

  // 'auto' picks a preset from the device, then trims resolution if frames run slow
  applyQuality() {
    const q = this.settings.quality;
    const touch = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4;
    const preset = q === 'auto' ? (touch ? 'low' : cores <= 4 ? 'medium' : 'high') : q;
    this.quality = QUALITY[preset] || QUALITY.high;
    this.pixel = Math.min(devicePixelRatio, this.quality.pixel);
    this.renderer.setPixelRatio(this.pixel);
    this.renderer.shadowMap.enabled = this.quality.env.shadows > 0;
    this.slowT = 0;
  }

  adaptResolution(dt) {
    if (this.settings.quality !== 'auto' || !this.test.render) return;
    this.slowT = this.fps < 40 ? (this.slowT || 0) + dt : Math.max(0, (this.slowT || 0) - dt * 2);
    if (this.slowT > 4 && this.pixel > 1) {
      this.pixel = Math.max(1, this.pixel - 0.25);
      this.renderer.setPixelRatio(this.pixel); this.resize();
      this.slowT = 0;
    }
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight, false);
    if (this.session?.camera) { this.session.camera.aspect = this.aspect; this.session.camera.updateProjectionMatrix(); }
    this.screenResize?.();
  }

  // --------------------------------------------------------------- sessions
  async startSession(cfg) {
    this.endSession();
    this.state = 'loading';
    const ld = this.loadingScreen(cfg);
    cfg.difficulty = cfg.difficulty ?? DIFFICULTY[this.settings.difficulty]?.pace ?? 0.95;
    cfg.assists = cfg.assists ?? this.settings.assists;
    cfg.steering = this.settings.steering; // shared, so changes made in the pause menu apply at once
    cfg.damage = cfg.damage ?? this.settings.damage;
    const s = new Session(this, cfg);
    this.session = s;
    try {
      await s.load((f, label) => ld.progress(f, label));
    } catch (e) {
      console.error(e);
      ld.remove();
      this.state = 'menu';
      this.session = null;
      this.onSessionError?.(e);
      return null;
    }
    if (this.session !== s) return null;
    ld.remove();
    this.hud.bind(s);
    this.hud.show(this.settings.hud !== false);
    this.input.carWheel = carWheelDegrees(s.player.v.spec);
    this.input.shifterUsed = false;
    this.keepAwake(true);
    document.body.classList.add('driving');
    this.touch?.show(true, !s.player.v.assists.autoGear);
    this.input.enabled = true;
    this.input.mouse.armed = true;
    if (s.mode === 'rally') {
      s.notes = buildNotes(s.track, s.stage.from, s.stage.to);
      this.codriver = new CoDriver(s.notes, this.settings.codriver);
      this.codriver.volume = this.settings.volume.codriver * this.settings.volume.master;
    }
    if (s.mode === 'trial' && cfg.ghostData && this.settings.ghost) this.makeGhost(cfg.ghostData);
    this.audio?.attach(s);
    this.state = 'session';
    return s;
  }

  async makeGhost(data) {
    const s = this.session;
    if (!this.ghost) {
      const p = s.player;
      const view = new CarView(p.carId, await loadCar(p.carId), p.geo, { shadows: false });
      s.scene.add(view.root);
      this.ghost = new Ghost(view, data);
    } else { this.ghost.data = data; this.ghost.n = data.data.length / 8; }
  }

  endSession() {
    this.codriver?.stop(); this.codriver = null;
    if (this.ghost) { this.ghost.view.root.removeFromParent(); this.ghost.view.dispose(); this.ghost = null; }
    this.replay = null;
    if (this.session) { this.audio?.detach(); this.session.dispose(); this.session = null; }
    this.hud.show(false);
    this.touch?.show(false);
    this.input.mouse.armed = false;
    this.keepAwake(false);
    document.body.classList.remove('driving');
  }

  // stop phones and tablets dimming the screen during a session, where allowed
  async keepAwake(on) {
    try {
      if (on && !this.wakeLock && navigator.wakeLock && document.visibilityState === 'visible') this.wakeLock = await navigator.wakeLock.request('screen');
      else if (!on && this.wakeLock) { await this.wakeLock.release(); this.wakeLock = null; }
    } catch (e) { this.wakeLock = null; }
  }

  // fullscreen where the page is allowed it (called from a click)
  get canFullscreen() { return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled); }
  toggleFullscreen() {
    const d = document, el = d.documentElement;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' })?.catch?.(() => {});
    } catch (e) { /* refused */ }
  }

  loadingScreen(cfg) {
    const el = document.createElement('div');
    el.className = 'screen loading';
    el.innerHTML = `<h2>${cfg.title || ''}</h2><p>${cfg.subtitle || ''}</p><div class="bar"><i></i></div>`;
    this.ui.appendChild(el);
    const bar = el.querySelector('.bar i');
    return { progress: f => { bar.style.transform = `scaleX(${f})`; }, remove: () => el.remove() };
  }

  setPaused(p) {
    if (!this.session) return;
    this.session.setPaused(p);
    this.audio?.pause(p);
    if (p) this.codriver?.stop();
    this.onPause?.(p);
  }

  // --------------------------------------------------------------- frame loop
  frame(now) {
    requestAnimationFrame(t => this.frame(t));
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    const s = this.session;
    if (this.state === 'session' && s) {
      const inp = this.input.poll(dt, s.player.v.speed);
      if (this.portrait.matches && !s.paused && !this.replay && s.phase !== 'intro') this.setPaused(true);
      if (inp.edges.has('pause') && !this.blockPause) this.setPaused(!s.paused);
      if (inp.edges.has('skip') || (this.input.down.has('Enter') && s.phase === 'intro')) s.introT = 99;
      if (!s.paused) {
        if (inp.edges.has('camera')) { const m = s.rig.next(s.player); this.settings.camera = m; }
        if (inp.edges.has('hud')) { this.settings.hud = !this.settings.hud; this.hud.show(this.settings.hud); }
        if (this.replay) this.updateReplay(dt);
        else {
          for (let r = 1; r < this.test.reps; r++) { s.update(this.test.dt, inp); for (const e of s.events) { this.hud.onEvent(e); this.onSessionEvent?.(e); } s.events.length = 0; }
          s.update(this.test.dt ?? dt, inp);
          for (const e of s.events) { this.hud.onEvent(e); this.audio?.onEvent(e); this.onSessionEvent?.(e); if (e.type === 'ghost' && this.settings.ghost) this.makeGhost(e.data); if (e.type === 'impact') this.haptics.impact(e); }
          s.events.length = 0;
          const P = s.player;
          this.haptics.update(dt, P.v, s.phase === 'running' || s.phase === 'finished');
          s.rig.update(dt, P, { lookBack: inp.state.lookBack, steer: inp.state.steer });
          s.updateDetail(P);
          if (this.ghost) this.ghost.update(s.raceTime - P.lapStart, P.v.cog);
          const notes = this.codriver && s.phase !== 'intro' ? this.codriver.update(P.prog, P.v.speed) : null;
          this.hud.update(dt, notes);
        }
      }
      s.loc.world.update(s.camera.position, s.env.night, 0.577 / Math.tan(s.camera.fov * Math.PI / 360));
      s.env.coverTo = s.loc.world.cover;
      this.audio?.update(dt, s, this.replay);
      if (this.test.render) this.renderer.render(s.scene, s.camera);
      if (!s.paused && s.phase === 'running') this.adaptResolution(dt);
    } else if (this.state === 'menu') {
      this.menuFrame?.(dt);
    }
    window.__stats = { fps: this.fps.toFixed(0), calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles, state: this.state, phase: s?.phase };
  }

  // replays use the session's scene and cameras with recorded car states
  startReplay() {
    const s = this.session;
    if (!s) return;
    this.replay = new ReplayPlayer(s.recorder, s.cars);
    this.replay.t = s.recorder.start;
    this.hud.show(false);
    s.rig.set('tv');
    this.codriver?.stop();
  }

  stopReplay() { this.replay = null; this.session?.rig.set(this.settings.camera || 'chase'); }

  updateReplay(dt) {
    const s = this.session, R = this.replay;
    R.update(dt);
    s.cars.forEach((c, i) => c.view.update(R.proxies[i], dt));
    const target = R.target ?? 0;
    const p = R.proxies[target];
    s.rig.update(dt, { v: p, geo: s.cars[target].geo }, {});
    s.updateDetail(s.cars[target]);
    s.env.update(dt * (R.playing ? R.speed : 0), s.camera.position);
  }
}
