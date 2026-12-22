// A driving session: one event on one location. Owns the scene, the cars (player and
// AI), physics, timing and the race or stage procedure. Modes:
//   race  - standing start from a grid behind the line, laps, positions
//   rally - solo stage against the clock, splits compared with rival times
//   trial - flying laps against your own best, with a ghost
//   free  - no timing rules, drive anywhere
import * as THREE from 'three';
import { Vehicle } from '../physics/vehicle.js';
import { Collisions, ObstacleSet } from '../physics/collide.js';
import { SpeedProfile, carCapability } from '../ai/line.js';
import { AIDriver } from '../ai/driver.js';
import { CarView, loadCar, loadCabin } from '../render/carview.js';
import { buildDressing, gridSlot } from '../render/venue.js';
import { Environment } from '../render/env.js';
import { Effects } from '../render/effects.js';
import { CAR_BY_ID, buildSpec } from '../data/cars.js';
import { upgradedCar } from '../data/upgrades.js';
import { CodeSpot } from './codes.js';
import { getLocation, eventTrack, layoutOf, carGeo } from './worlds.js';
import { CameraRig } from './cameras.js';
import { Recorder } from './replay.js';
import { clamp, mulberry32 } from '../world/noise.js';

const DT = 1 / 360;
const _v = new THREE.Vector3(), _loc = {};
export const RALLY_CALIBRATION = 1.03; // speed-profile time to driven time

export class Session {
  constructor(app, cfg) {
    this.app = app;
    this.cfg = cfg;
    this.mode = cfg.mode;
    this.phase = 'loading';
    this.t = 0; // session clock
    this.raceTime = 0; // since the start signal
    this.events = []; // { type, ... } consumed by HUD and audio each frame
    this.cars = [];
    this.acc = 0;
    this.paused = false;
    this.rnd = mulberry32(cfg.seed ?? (Date.now() & 0xffff));
  }

  emit(type, data = {}) { this.events.push({ type, t: this.t, ...data }); }

  async load(onProgress = () => {}) {
    const { app, cfg } = this;
    const quality = this.quality = app.quality;
    const loc = await getLocation(cfg.location, quality.world, (f, l) => onProgress(f * 0.8, l));
    const lay = layoutOf(cfg.location, cfg.layout);
    this.layout = lay;
    const { track, line } = eventTrack(loc, lay.reverse);
    this.track = track; this.line = line; this.loc = loc;
    // stage section on the event track
    if (track.kind === 'rally') {
      const L = track.length;
      let a = Math.max(0, lay.from ?? 0), b = Math.min(L - 1, lay.to ?? L);
      if (lay.reverse) [a, b] = [L - b, L - a];
      // leave room for the stop control at the end of the road
      this.stage = { from: Math.max(a, 6), to: Math.min(b, L - 40) };
      this.stage.splits = [1 / 3, 2 / 3].map(f => Math.round(this.stage.from + (this.stage.to - this.stage.from) * f));
    }
    // scene
    const scene = this.scene = new THREE.Scene();
    this.env = new Environment(app.renderer, scene, quality.env);
    this.env.set(cfg.time ?? 'afternoon', cfg.weather ?? 'clear', { timeFlow: cfg.timeFlow ?? 0, sequence: cfg.weatherSequence });
    scene.add(loc.world.group);
    const obsList = loc.world.obstacles.list.slice();
    this.dress = buildDressing(track, this.stage ? { from: this.stage.from, to: this.stage.to } : { poleSide: -1 }, obsList);
    scene.add(this.dress.group);
    this.col = new Collisions(track, new ObstacleSet(obsList));
    this.effects = new Effects(scene);
    this.effects.quality = quality.particles ?? 1;
    this.camera = new THREE.PerspectiveCamera(60, app.aspect, 0.12, 9000);
    this.rig = new CameraRig(this.camera, track);
    // a faint light over the instruments, used in first person after dark and in tunnels
    this.dash = new THREE.PointLight(0xffd2a0, 0, 1.6, 1.4); scene.add(this.dash);
    // buildings and stands keep the orbiting cameras outside them
    this.rig.occluders = loc.world.group.children.filter(o => o.userData.tag === 'venue' && o.isMesh && !o.isInstancedMesh);
    this.rig.baseFov = app.settings.fov ?? 60;
    if (app.settings.seat) this.rig.seat = app.settings.seat;
    onProgress(0.84, 'Cars');
    // entrants
    const entries = [{ ...cfg.player, isPlayer: true }];
    if (this.mode === 'race') for (const o of cfg.field || []) entries.push({ ...o, isPlayer: false });
    const ids = [...new Set(entries.map(e => e.carId))];
    await Promise.all([...ids.map(id => Promise.all([loadCar(id), carGeo(id)])), app.settings.camera === 'cockpit' && loadCabin(entries[0].carId).catch(() => {})]);
    onProgress(0.92, 'Cars');
    const phys = { wetness: this.env.wetness, groundAt: (x, z, o) => track.groundAt(x, z, o) };
    this.phys = phys;
    for (const e of entries) {
      const geo = await carGeo(e.carId);
      const spec = buildSpec(upgradedCar(CAR_BY_ID[e.carId], e.upgrades), geo, e.tune || {});
      const v = new Vehicle(spec, phys);
      Collisions.setupBox(v);
      const dmgMode = cfg.damage ?? 'full';
      v.damageEnabled = dmgMode !== 'off';
      v.damageScale = (e.isPlayer ? 1 : 0.6) * (spec.damageK ?? 1);
      if (e.damage) Object.assign(v.damage, structuredClone(e.damage));
      if (e.isPlayer) { Object.assign(v.assists, cfg.assists || {}); if (cfg.steering) v.handling = cfg.steering; }
      const view = new CarView(e.carId, await loadCar(e.carId), geo, { shadows: e.isPlayer || quality.carShadows !== false });
      if (e.paint) view.setPaint(e.paint);
      if (e.livery) view.setLivery?.(e.livery);
      view.setRide(spec.ride);
      scene.add(view.root);
      if (e.isPlayer) view.addHeadlights();
      const car = {
        name: e.name || (e.persona?.name ?? 'Driver'), carId: e.carId, isPlayer: !!e.isPlayer, v, view, geo, spec,
        ai: null, persona: e.persona, hint: 0, s: 0, d: 0, prog: 0, lap: 0, lapStart: 0, lapTimes: [], best: Infinity,
        sector: 0, sectorStart: 0, sectors: [], marks: [], finished: false, finishTime: 0, pos: 0, resets: 0,
        wrong: 0, offTime: 0, topSpeed: 0, distance: 0, holdReset: 0, upside: 0, recovering: 0, collisions: 0,
        lapValid: true, number: e.number,
      };
      if (!e.isPlayer || cfg.bot) {
        car.ai = new AIDriver(v, track, line, e.persona || { name: 'Bot', pace: 0.95, aggression: 0.4, consistency: 1, wet: 0.8, seed: 3 }, { wetness: this.env.wetness });
        v.assists.abs = true; v.assists.tcs = 'full'; v.assists.autoGear = true; v.assists.autoClutch = true;
      }
      this.cars.push(car);
    }
    this.player = this.cars[0];
    this.codeSpot = new CodeSpot(cfg);
    this.vehicles = this.cars.map(c => c.v);
    this.placeAll();
    // timing helpers
    this.sectorMarks = [track.length / 3, track.length * 2 / 3];
    this.bestSectors = [Infinity, Infinity, Infinity];
    this.bestLap = Infinity; // fastest lap of the session, any car
    if (this.mode === 'rally') { for (const r of cfg.rivals || []) r.geo = await carGeo(r.carId); this.prepareRivals(); }
    if (this.mode === 'trial') this.ghostRef = cfg.ghost || null;
    this.recorder = new Recorder(this.cars.length);
    this.phase = 'intro';
    this.introT = 0;
    this.rig.set(this.mode === 'free' ? (app.settings.camera || 'chase') : 'orbit');
    this.rig.orbit.dist = 7 + this.player.geo.length * 0.4; this.rig.orbit.yaw = 2.4; this.rig.orbit.pitch = 0.16; this.rig.orbit.auto = true;
    this.lights = this.dress.lights;
    this.lights?.set(0);
    onProgress(1, 'Ready');
    // warm up shaders and settle suspensions
    for (const c of this.cars) { c.v.hold = true; c.v.input.brake = 1; }
    for (let i = 0; i < 360; i++) this.physicsStep(DT, false);
    app.renderer.compile(scene, this.camera);
    if (this.mode === 'free') this.startRunning();
  }

  // grid slots, stage start or trial out-lap position
  placeAll() {
    const t = this.track;
    const p = {};
    if (this.mode === 'race') {
      // AI ordered by pace, the player inserted according to the chosen grid position
      const ai = this.cars.filter(c => !c.isPlayer).sort((a, b) => (b.persona?.pace ?? 0) - (a.persona?.pace ?? 0));
      const n = ai.length + 1;
      const gp = this.cfg.grid === 'front' ? 0 : this.cfg.grid === 'back' ? n - 1 : Math.floor(n / 2);
      const order = ai.slice(); order.splice(gp, 0, this.player);
      order.forEach((c, k) => {
        const { s, d } = gridSlot(t, k, 0, -1);
        t.pointAt(s, d, p);
        c.v.place(new THREE.Vector3(p.x, p.y, p.z), p.heading);
        c.prog = s; c.s = ((s % t.length) + t.length) % t.length; c.d = d; c.hint = t.sampleAt(c.s); c.gridPos = k + 1;
      });
    } else if (this.mode === 'rally') {
      const s = this.stage.from - 2.6;
      t.pointAt(s, 0, p);
      this.player.v.place(new THREE.Vector3(p.x, p.y, p.z), p.heading);
      Object.assign(this.player, { prog: s, s, d: 0, hint: t.sampleAt(s) });
    } else {
      const s = this.mode === 'trial' ? (t.closed ? -260 : 6) : (t.closed ? -30 : 6);
      t.pointAt(s, 0, p);
      this.player.v.place(new THREE.Vector3(p.x, p.y, p.z), p.heading);
      const ss = t.closed ? ((s % t.length) + t.length) % t.length : s;
      Object.assign(this.player, { prog: s, s: ss, d: 0, hint: t.sampleAt(ss) });
    }
    for (const c of this.cars) c.view.update(c.v, 0);
  }

  // rival times for a stage: each rival's speed profile with their pace, scatter and the odd mistake
  prepareRivals() {
    const st = this.stage, cfg = this.cfg;
    const wet = this.env.wetness;
    this.rivals = (cfg.rivals || []).map(r => {
      const spec = buildSpec(upgradedCar(CAR_BY_ID[r.carId], r.upgrades), r.geo, {});
      const pace = clamp(r.pace * (cfg.difficulty ?? 1) - wet * (1 - (r.wet ?? 0.7)) * 0.05, 0.8, 1.02);
      const prof = new SpeedProfile(this.line, carCapability(spec), { pace, wetness: wet });
      const rnd = mulberry32((r.seed || 7) + Math.round(st.from) * 13 + (cfg.stageIndex || 0) * 101);
      const scatter = 1 + (rnd() - 0.5) * 0.03 * (1.4 - (r.consistency ?? 0.85));
      const pts = [...st.splits, st.to];
      let mistake = 0;
      if (rnd() < (1 - (r.consistency ?? 0.85)) * 0.9) mistake = 3 + rnd() * 14 * (1 - (r.consistency ?? 0.85)) * 3;
      const mAt = Math.floor(rnd() * pts.length);
      let acc = 0;
      const times = pts.map((s1, k) => {
        const s0 = k === 0 ? st.from : pts[k - 1];
        acc += prof.time(s0, s1) * RALLY_CALIBRATION * scatter + (k === mAt ? mistake : 0);
        return acc;
      });
      return { name: r.name, carId: r.carId, splits: times.slice(0, -1), time: times[times.length - 1], nationality: r.nationality };
    });
  }

  startRunning() {
    this.phase = 'running';
    this.raceTime = 0;
    for (const c of this.cars) {
      c.v.hold = false;
      c.lapStart = 0; c.sectorStart = 0;
      if (c.ai) c.ai.started = true;
    }
    this.emit('go');
  }

  // -------------------------------------------------------------- per-frame update
  update(dt, input) {
    if (this.paused || this.phase === 'loading') return;
    this.t += dt;
    const P = this.player;
    // start procedures
    if (this.phase === 'intro') {
      this.introT += dt;
      this.holdAll(input);
      if (this.introT > (this.mode === 'free' ? 0 : 2.2) || input?.edges.has('skip')) {
        this.phase = 'countdown'; this.countT = 0; this.lit = 0;
        this.rig.set(this.app.settings.camera || 'chase');
        this.goAt = this.mode === 'race' ? 5 + 0.4 + this.rnd() * 1.6 : this.mode === 'rally' ? 5 : 0.6;
      }
    } else if (this.phase === 'countdown') {
      this.countT += dt;
      this.holdAll(input);
      if (this.mode === 'race') {
        const n = Math.min(5, Math.floor(this.countT));
        if (n !== this.lit && this.countT < this.goAt) { this.lit = n; this.lights?.set(n); if (n > 0) this.emit('light', { n }); }
      } else if (this.mode === 'rally') {
        const n = Math.ceil(this.goAt - this.countT);
        if (n !== this.lit && n > 0) { this.lit = n; this.emit('count', { n }); }
      }
      // false start: the car rolled forward before the signal
      if (this.mode !== 'trial' && !this.jumped && this.startPos && P.v.pos.distanceTo(this.startPos) > 0.6) { this.jumped = true; this.emit('jumpstart'); }
      if (this.countT >= this.goAt) { this.lights?.set(0); this.startRunning(); }
    }
    if ((this.phase === 'running' || this.phase === 'finished') && !this.cfg.bot) this.applyInput(input);
    // physics at a fixed rate
    if (this.phase === 'running' && this.codeSpot.update(P, this.track, !!input?.state.lookBack)) this.emit('codes');
    this.acc += Math.min(dt, 0.06);
    let steps = 0;
    const aiEvery = 3;
    while (this.acc >= DT) {
      const doAi = (this._stepN = (this._stepN || 0) + 1) % aiEvery === 0;
      this.physicsStep(DT, doAi);
      this.acc -= DT; steps++;
    }
    this.track && this.timing(dt);
    // effects, views
    const wet = this.env.wetness;
    for (const c of this.cars) {
      c.view.headOn = this.env.isNight || this.env.sunEl < 0.04 || (this.env.cur.fog > 0.002);
      c.view.update(c.v, dt);
      c.view.setDirt?.(Math.min(1, (c.v.odometer || 0) / (this.track.kind === 'rally' ? 6000 : 60000) + (c.dirt0 || 0)));
      if (c.v.speed > 0.5 || c.v.wheels.some(w => w.slipV > 2)) this.effects.car(c.v, dt, wet);
    }
    for (const e of this.col.events) {
      if (e.strength > 3) { this.effects.impact(e.x, e.y, e.z, e.strength, e.kind === 'ground' ? [0.5, 0.45, 0.38] : [0.55, 0.54, 0.52]); }
      if (e.kind === 'barrier' || e.kind === 'car' || e.kind === 'ground') if (e.strength > 2.5) this.effects.sparks(e.x, e.y, e.z, e.vehicle.vel.x, e.vehicle.vel.z, Math.min(18, e.strength * 2));
      if (e.vehicle === P.v) { P.collisions++; this.rig.shake = Math.min(3, this.rig.shake + e.strength * 0.15); }
      this.emit('impact', { strength: e.strength, kind: e.kind, player: e.vehicle === P.v, x: e.x, y: e.y, z: e.z });
    }
    // environment and wetness feed the physics
    this.env.update(dt, this.camera.position);
    this.phys.wetness = this.env.wetness;
    for (const c of this.cars) { c.v.wetness = this.env.wetness; c.ai?.setWetness(this.env.wetness); }
    for (const e of this.env.events) this.emit(e.type, e);
    this.env.events.length = 0;
    this.effects.update(dt, this.lightColour(), this.scene.fog);
    this.recorder.record(this.t, this.cars);
  }

  lightColour() {
    const e = this.env, c = this._lc || (this._lc = new THREE.Color());
    const sun = e.sun.intensity / 2.4, hemi = e.hemi.intensity;
    c.copy(e.sun.color).multiplyScalar(sun * 0.55).add(_c2.copy(e.hemi.color).multiplyScalar(hemi * 0.9));
    return c;
  }

  holdAll(input) {
    for (const c of this.cars) {
      c.v.hold = true;
      if (c.isPlayer && input && !this.cfg.bot) {
        // the player can rev the engine on the line
        const inp = c.v.input;
        inp.throttle = input.state.throttle; inp.brake = 1; inp.steer = input.state.steer; inp.handbrake = 0;
        inp.digitalSteer = input.state.digital;
      } else if (c.ai) {
        const inp = c.v.input;
        inp.throttle = this.phase === 'countdown' && this.countT > this.goAt - 1.2 ? 0.45 + 0.1 * Math.sin(this.t * 7 + c.gridPos) : 0;
        inp.brake = 1; inp.steer = 0;
      }
    }
    if (!this.startPos) this.startPos = this.player.v.pos.clone();
  }

  // driving aids changed from the pause menu
  setAssists(a) {
    this.cfg.assists = a;
    if (!this.cfg.bot) Object.assign(this.player.v.assists, a);
  }

  applyInput(input) {
    const P = this.player, inp = P.v.input;
    if (P.finishedDrive) return;
    if (!input) return;
    const s = input.state;
    if (P.recovering > 0) { inp.throttle = 0; inp.brake = 1; return; }
    inp.steer = s.steer; inp.throttle = s.throttle; inp.brake = s.brake; inp.handbrake = s.handbrake;
    inp.digitalSteer = s.digital;
    inp.clutch = 1 - (s.clutch || 0);
    inp.gearSelect = s.gear;
    if (input.edges.has('shiftUp')) { if (P.v.assists.autoGear) P.v.assists.autoGear = this.cfg.assists?.autoGear ?? true; inp.shiftUp = true; }
    if (input.edges.has('shiftDown')) inp.shiftDown = true;
    if (input.edges.has('reset')) this.recover(P);
  }

  // How much of each car to draw. The full cabin is only for the car whose driver's seat the
  // camera is in, and close-ups; cars a long way off use their simplified version.
  updateDetail(focus) {
    const cam = this.camera, zoom = Math.tan(cam.fov * Math.PI / 360) / 0.577; // 1 at 60 degrees
    const inside = this.rig.mode === 'cockpit', close = this.rig.mode === 'orbit';
    const reach = this.quality.carDetail ?? 45, eye = inside && focus?.geo?.eye;
    this.dash.intensity = eye ? 0.16 * Math.max(this.env.night, (this.env.cover || 0) * 0.6) : 0;
    if (eye) { this.dash.position.set(eye.x, eye.y - 0.06, eye.z - 0.28).applyMatrix4(focus.view.root.matrixWorld); this.dash.updateMatrixWorld(); }
    for (const c of this.cars) {
      const v = c.view, d = v.root.position.distanceTo(cam.position) * zoom;
      if (c === focus && (inside || (close && d < 9))) v.setDetail(2);
      else v.setDetail(d < (v.detail === 0 ? reach * 0.88 : reach) ? 1 : 0);
    }
  }

  physicsStep(dt, doAi) {
    const cars = this.cars;
    if (doAi) {
      const others = this._others || (this._others = cars.map(c => ({ s: 0, d: 0, speed: 0, vehicle: c.v })));
      cars.forEach((c, i) => { const o = others[i]; o.s = c.s; o.d = c.d; o.speed = c.v.fwdSpeed; });
      const started = this.phase === 'running' || this.phase === 'finished' || this.phase === 'done';
      for (const c of cars) if (c.ai && !c.aiParked) c.ai.update(dt * 3, others, started);
    }
    for (const c of cars) {
      if (c.aiParked) { c.v.input.throttle = 0; c.v.input.brake = 1; }
      // rally: after the flying finish, pull up at the stop control
      if (c.finishedDrive && this.mode === 'rally') {
        const sp = c.v.speed;
        c.v.input.throttle = 0; c.v.input.handbrake = 0;
        c.v.input.brake = sp > 2 ? clamp(sp / 25, 0.3, 0.75) : 0;
        if (sp < 2) c.v.hold = true;
      }
      c.v.step(dt);
    }
    this.col.step(this.vehicles);
    // damage: visual-only mode keeps the mechanical effects at zero
    if (this.cfg.damage === 'visual') for (const c of cars) { const d = c.v.damage; d.engine = d.steer = d.susp = d.gearbox = 0; }
  }

  // ------------------------------------------------------------------ timing
  timing(dt) {
    const t = this.track, L = t.length;
    const running = this.phase === 'running' || this.phase === 'finished';
    if (running) this.raceTime += dt;
    for (const c of this.cars) {
      const v = c.v;
      let Lc = t.locateNear(v.pos.x, v.pos.z, c.hint, _loc);
      if (Math.abs(Lc.d) > t.w[Lc.i] + 30) { const g = t.locate(v.pos.x, v.pos.z, {}); if (g) Lc = g; }
      const ds = t.delta(c.s, Lc.s);
      c.hint = Lc.i;
      if (Math.abs(ds) < 40) c.prog += ds;
      c.s = Lc.s; c.d = Lc.d;
      c.distance += v.speed * dt;
      c.topSpeed = Math.max(c.topSpeed, v.speed);
      if (c.recovering > 0) c.recovering -= dt;
      // going the wrong way
      const tx = t.tx[Lc.i], tz = t.tz[Lc.i];
      const along = v.vel.x * tx + v.vel.z * tz;
      c.wrong = along < -4 && !c.finished ? c.wrong + dt : Math.max(0, c.wrong - dt * 2);
      // off track: all four wheels beyond the road edge (plus kerb)
      const edge = t.w[Lc.i] + (t.kerbW || 0) + 0.3;
      const off = Math.abs(Lc.d) - c.geo.width * 0.5 > edge;
      if (off && running) { c.offTime += dt; if (this.mode === 'trial' && c.isPlayer && c.lapValid && c.lapStarted) { c.lapValid = false; this.emit('invalid'); } }
      // upside down or stuck: AI recover on their own, the player is told how
      const upright = v.up.y;
      c.upside = (upright < 0.3 && v.speed < 2) ? c.upside + dt : 0;
      if (c.ai && (c.upside > 2.5 || (c.ai.stuck > 2 && v.speed < 1 && running && !c.finished))) { if ((c.aiStuckT = (c.aiStuckT || 0) + dt) > 4) { this.recover(c); c.aiStuckT = 0; } }
      else c.aiStuckT = 0;
      if (!running) continue;
      if (this.mode === 'race' || this.mode === 'trial' || (this.mode === 'free' && t.closed)) this.lapTiming(c, L);
      else if (this.mode === 'rally' && c.isPlayer) this.stageTiming(c);
    }
    if (this.mode === 'race') this.positions();
    // race end: everyone else finishes within a while after the winner
    if (this.mode === 'race' && this.phase === 'finished') {
      this.afterFinish = (this.afterFinish || 0) + dt;
      const allDone = this.cars.every(c => c.finished || c.retired);
      if (allDone || this.afterFinish > 90) this.complete();
    }
  }

  lapTiming(c, L) {
    // marks every 10 m of total progress, for gaps and live delta
    const m = Math.floor(c.prog / 10);
    if (m >= 0 && c.marks[m] === undefined) c.marks[m] = this.raceTime;
    if (this.mode === 'trial' || this.mode === 'free') {
      // flying laps: the first crossing starts the clock
      if (!c.lapStarted) {
        if (c.prog >= 0) { c.lapStarted = true; c.lapStart = this.raceTime; c.lapStartT = this.t; c.sectorStart = this.raceTime; c.sector = 0; c.lap = 0; c.lapValid = true; c.cur = []; this.emit('lapstart'); }
        return;
      }
    }
    const lapDist = c.prog - c.lap * L;
    // current-lap position samples for the live delta
    if (c.isPlayer) {
      const k = Math.floor(lapDist / 10);
      if (k >= 0) { c.cur = c.cur || []; if (c.cur[k] === undefined) c.cur[k] = this.raceTime - c.lapStart; }
    }
    // sectors
    if (c.sector < 2 && lapDist >= this.sectorMarks[c.sector]) {
      const st = this.raceTime - c.sectorStart;
      c.sectors[c.sector] = st;
      const pb = st < (c.bestSectors?.[c.sector] ?? Infinity), ob = st < this.bestSectors[c.sector];
      (c.bestSectors || (c.bestSectors = [Infinity, Infinity, Infinity]))[c.sector] = Math.min(c.bestSectors[c.sector], st);
      if (ob && (this.mode !== 'race' || c.lap > 0 || true)) this.bestSectors[c.sector] = st;
      if (c.isPlayer) this.emit('sector', { k: c.sector, time: st, pb, ob, valid: c.lapValid });
      c.sector++; c.sectorStart = this.raceTime;
    }
    if (lapDist >= L) {
      const lt = this.raceTime - c.lapStart;
      const st = this.raceTime - c.sectorStart;
      c.sectors[2] = st;
      (c.bestSectors || (c.bestSectors = [Infinity, Infinity, Infinity]))[2] = Math.min(c.bestSectors[2], st);
      const pb = c.lapValid && lt < c.best;
      const ob = c.lapValid && lt < this.bestLap;
      if (st < this.bestSectors[2]) this.bestSectors[2] = st;
      c.lapTimes.push({ time: lt, valid: c.lapValid, sectors: c.sectors.slice() });
      if (pb) { c.best = lt; if (c.isPlayer) c.bestTrace = c.cur ? c.cur.slice() : null; }
      if (ob) this.bestLap = lt;
      c.lap++; c.lapStart = this.raceTime; c.sectorStart = this.raceTime; c.sector = 0; c.sectors = [];
      const prevStartT = c.lapStartT; c.lapStartT = this.t;
      if (c.isPlayer) {
        this.emit('lap', { lap: c.lap, time: lt, pb, ob, valid: c.lapValid });
        if (pb && this.mode === 'trial') { this.ghostData = this.recorder.extract(0, prevStartT ?? 0, this.t); this.emit('ghost', { data: this.ghostData, time: lt }); }
        c.cur = [];
        c.lapValid = true;
      }
      if (this.mode === 'race' && c.lap >= this.cfg.laps && !c.finished) this.finishCar(c);
    }
  }

  stageTiming(c) {
    const st = this.stage;
    if (c.finished) {
      // after the flying finish, slow down and stop at the stop control
      if (c.v.speed < 1.5 || this.raceTime - c.finishTime > 14 || c.prog > st.to + 260) this.complete();
      return;
    }
    const k = c.splitIdx || 0;
    if (k < st.splits.length && c.prog >= st.splits[k]) {
      const time = this.raceTime + (this.jumped ? 10 : 0);
      c.splits = c.splits || []; c.splits[k] = time;
      c.splitIdx = k + 1;
      const better = this.rivals.filter(r => r.splits[k] < time).length;
      const leader = Math.min(...this.rivals.map(r => r.splits[k]));
      this.emit('split', { k, time, pos: better + 1, delta: time - leader, of: this.rivals.length + 1 });
    }
    if (c.prog >= st.to) {
      c.finished = true;
      c.finishTime = this.raceTime;
      c.stageTime = this.raceTime + (this.jumped ? 10 : 0);
      const pos = this.rivals.filter(r => r.time < c.stageTime).length + 1;
      this.phase = 'finished';
      // the car is steered to the stop control and brought to rest
      c.finishedDrive = true;
      if (!c.ai) {
        c.ai = new AIDriver(c.v, this.track, this.line, { name: c.name, pace: 0.82, aggression: 0, consistency: 1, wet: 1, seed: 5 }, { wetness: this.env.wetness });
        c.ai.hint = c.hint; c.ai.started = true; c.ai.reaction = 0; c.ai.mistakeTimer = 1e9;
      }
      this.emit('finish', { time: c.stageTime, pos, of: this.rivals.length + 1, penalty: this.jumped ? 10 : 0 });
    }
  }

  finishCar(c) {
    c.finished = true;
    c.finishTime = this.raceTime;
    c.finishPos = this.cars.filter(o => o.finished).length;
    // AI ease off for a cool-down lap
    if (c.ai && !c.isPlayer) { c.ai.p = { ...c.ai.p, pace: Math.min(c.ai.p.pace, 0.84), aggression: 0 }; c.ai.rebuildProfile(); c.ai.mistakeTimer = 1e9; }
    if (c.isPlayer || this.phase !== 'finished') {
      if (this.phase !== 'finished') this.phase = 'finished';
    }
    if (c.isPlayer) {
      // a slower AI drives the cool-down lap
      c.finishedDrive = true;
      c.ai = new AIDriver(c.v, this.track, this.line, { name: c.name, pace: 0.82, aggression: 0, consistency: 1, wet: 1, seed: 5 }, { wetness: this.env.wetness });
      c.ai.hint = c.hint; c.ai.started = true; c.ai.reaction = 0; c.ai.mistakeTimer = 1e9;
      this.emit('finish', { pos: c.finishPos, time: c.finishTime + (this.jumped ? 5 : 0), of: this.cars.length });
      this.playerDoneAt = this.t;
    }
  }

  positions() {
    const order = this.cars.slice().sort((a, b) => {
      if (a.finished && b.finished) return a.finishPos - b.finishPos;
      if (a.finished) return -1; if (b.finished) return 1;
      return b.prog - a.prog;
    });
    order.forEach((c, i) => { c.pos = i + 1; });
    this.order = order;
    // interval to the car ahead from the time it passed the same mark
    for (let i = 1; i < order.length; i++) {
      const c = order[i], a = order[i - 1];
      const m = Math.floor(c.prog / 10);
      const ta = a.marks[m];
      c.gap = c.finished ? c.finishTime - a.finishTime : ta !== undefined ? this.raceTime - ta : null;
    }
    order[0].gap = 0;
  }

  // live delta to the best lap at the same distance
  delta() {
    const P = this.player;
    if (!P.bestTrace || !P.cur) return null;
    const k = P.cur.length - 1;
    if (k < 1 || P.bestTrace[k] === undefined) return null;
    return P.cur[k] - P.bestTrace[k];
  }

  // put a car back on the road, pointing the right way, a little behind where it left
  recover(c) {
    const t = this.track, p = {};
    const s = c.s - 6;
    const i = t.sampleAt(s);
    const d = clamp(c.d, -(t.w[i] - 1.6), t.w[i] - 1.6) * 0.6;
    t.pointAt(s, d, p);
    c.v.place(new THREE.Vector3(p.x, p.y, p.z), p.heading);
    c.v.vel.set(0, 0, 0); c.v.angVel.set(0, 0, 0);
    c.prog -= Math.max(0, t.delta(s, c.s));
    c.s = t.closed ? ((s % t.length) + t.length) % t.length : s; c.hint = i;
    c.resets++; c.recovering = 1.0; c.upside = 0;
    if (c.ai) { c.ai.stuck = 0; c.ai.recover = 0; c.ai.hint = i; }
    if (c.isPlayer) { this.emit('recover'); this.rig.reset = true; }
  }

  complete() {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.emit('complete', { results: this.results() });
  }

  results() {
    const P = this.player;
    const base = { mode: this.mode, location: this.cfg.location, layout: this.cfg.layout, carId: P.carId, distance: P.distance, topSpeed: P.topSpeed, resets: P.resets, damage: structuredClone(P.v.damage), collisions: P.collisions };
    if (this.mode === 'race') {
      // cars still running are classified by position on the road
      const order = this.order || this.cars;
      return { ...base, laps: this.cfg.laps, pos: P.finishPos ?? P.pos, of: this.cars.length, best: P.best, lapTimes: P.lapTimes, penalty: this.jumped ? 5 : 0,
        table: order.map(c => ({ name: c.name, carId: c.carId, player: c.isPlayer, pos: c.pos, time: c.finished ? c.finishTime : null, laps: c.lap, best: c.best, gap: c.gap })) };
    }
    if (this.mode === 'rally') {
      const rows = this.rivals.map(r => ({ name: r.name, carId: r.carId, time: r.time, splits: r.splits }));
      rows.push({ name: P.name, carId: P.carId, time: P.stageTime ?? null, splits: P.splits || [], player: true });
      rows.sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9));
      return { ...base, time: P.stageTime, penalty: this.jumped ? 10 : 0, table: rows, pos: rows.findIndex(r => r.player) + 1, of: rows.length };
    }
    return { ...base, best: P.best, lapTimes: P.lapTimes };
  }

  hud() {
    const P = this.player, v = P.v;
    return {
      mode: this.mode, phase: this.phase, speed: v.fwdSpeed, rpm: v.dt.rpm, gear: v.dt.gear, limiter: v.spec.engine.limiter, shift: v.spec.engine.shiftUp,
      throttle: v._throttle, brake: v.input.brake, lap: P.lap, laps: this.cfg.laps, pos: P.pos, of: this.cars.length,
      lapTime: this.raceTime - P.lapStart, lapStarted: this.mode === 'race' ? this.phase !== 'intro' && this.phase !== 'countdown' : !!P.lapStarted,
      best: P.best, last: P.lapTimes[P.lapTimes.length - 1], raceTime: this.raceTime, delta: this.delta(), wrong: P.wrong > 2.5,
      abs: v.absActive, tcs: v.tcsActive, esc: v.escActive, damage: v.damage, upside: P.upside > 1.5,
      stage: this.stage, prog: P.prog, valid: P.lapValid, order: this.order, player: P, countT: this.countT, goAt: this.goAt,
    };
  }

  setPaused(p) { this.paused = p; }

  dispose() {
    for (const c of this.cars) { c.view.root.removeFromParent(); c.view.dispose(); }
    this.effects.dispose();
    this.dress.group.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } });
    this.dress.group.removeFromParent();
    this.loc.world.group.removeFromParent();
    this.env.dispose?.();
    this.scene.clear();
  }
}

const _c2 = new THREE.Color();
