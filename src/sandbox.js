// Development harness: one car on a location with a chase camera. URL parameters:
// loc=circuit|rally car=<id> time=<key> weather=<key> s=<start metres> ai=1 cam=chase|hood|fixed
// look=x,y,z,tx,ty,tz q=low|high
import * as THREE from 'three';
import { BUILDERS } from './world/tracks.js';
import { buildWorld } from './render/worldview.js';
import { Environment } from './render/env.js';
import { CarView, loadCar } from './render/carview.js';
import { setAnisotropy, texturesPending } from './render/materials.js';
import { CAR_BY_ID, buildSpec, geoFromMeta } from './data/cars.js';
import { Vehicle } from './physics/vehicle.js';
import { Collisions } from './physics/collide.js';
import { RacingLine } from './ai/line.js';
import { AIDriver, DRIVERS } from './ai/driver.js';
import { buildDressing } from './render/venue.js';

const Q = new URLSearchParams(location.search);
const qv = (k, d) => Q.get(k) ?? d;

export async function sandbox() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.style.margin = '0';
  document.body.appendChild(renderer.domElement);
  setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 9000);
  const quality = qv('q', 'high') === 'low' ? { shadows: 1024, terrain: 2, trees: 0.5, treeDistance: 500 } : { shadows: 2048, terrain: 1, trees: 1, treeDistance: 900 };
  const env = new Environment(renderer, scene, quality);
  env.set(qv('time', 'afternoon'), qv('weather', 'clear'));
  const loc = qv('loc', 'circuit');
  const t0 = performance.now();
  const track = BUILDERS[loc]();
  const line = new RacingLine(track);
  const tTrack = performance.now() - t0;
  const world = await buildWorld(track, { line, quality, onProgress: (f, l) => { document.title = `${l} ${(f * 100) | 0}%`; } });
  scene.add(world.group);
  const tWorld = performance.now() - t0 - tTrack;
  const ev = track.kind === 'rally' ? { from: 0, to: Math.min(4050, track.length) } : {};
  const dress = buildDressing(track, ev, world.obstacles.list);
  scene.add(dress.group);
  // car
  const id = qv('car', loc === 'rally' ? 'polo_wrc' : 'm3_e30');
  const meta = await (await fetch(`assets/cars/${id}.json`)).json();
  const geo = geoFromMeta(meta);
  const spec = buildSpec(CAR_BY_ID[id], geo);
  const phys = { wetness: 0, groundAt: (x, z, o) => track.groundAt(x, z, o) };
  const v = new Vehicle(spec, phys);
  Collisions.setupBox(v);
  const col = new Collisions(track, world.obstacles);
  const p = {}; track.pointAt(+qv('s', track.kind === 'rally' ? 6 : -30), 0, p);
  v.place(new THREE.Vector3(p.x, p.y, p.z), p.heading);
  const view = new CarView(id, await loadCar(id), geo);
  scene.add(view.root);
  view.addHeadlights();
  const ai = Q.get('ai') ? new AIDriver(v, track, line, { ...DRIVERS[0], consistency: 1 }) : null;
  // input
  const keys = {};
  addEventListener('keydown', e => { keys[e.code] = true; });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
  const DT = 1 / 360;
  let acc = 0, last = performance.now(), frames = 0, fpsT = 0, fps = 0;
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3();
  const look = Q.get('look') ? Q.get('look').split(',').map(Number) : null;
  const camMode = qv('cam', 'chase');
  let first = true;
  const frame = () => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    frames++; fpsT += dt; if (fpsT > 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
    if (ai) ai.update(dt, [], true);
    else {
      const inp = v.input;
      const st = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
      inp.steer = st; inp.digitalSteer = true;
      inp.throttle = keys.ArrowUp || keys.KeyW ? 1 : 0;
      inp.brake = keys.ArrowDown || keys.KeyS ? 1 : 0;
      inp.handbrake = keys.Space ? 1 : 0;
    }
    acc += dt;
    while (acc >= DT) { v.step(DT); col.step([v]); acc -= DT; }
    view.headOn = env.isNight || env.sunEl < 0.03;
    view.update(v, dt);
    // camera
    const at = window.__look || look;
    if (at) { camera.position.set(at[0], at[1], at[2]); camera.lookAt(at[3], at[4], at[5]); }
    else if (camMode === 'hood') {
      camera.position.copy(tmp.set(0, 1.25, -0.4).applyQuaternion(v.q).add(v.pos));
      camera.quaternion.copy(v.q);
    } else {
      const back = tmp.set(0, 0, 1).applyQuaternion(v.q); back.y = 0; back.normalize();
      const want = new THREE.Vector3().copy(v.pos).addScaledVector(back, 6.2); want.y += 2.1;
      if (first) { camPos.copy(want); first = false; } else camPos.lerp(want, 1 - Math.exp(-dt * 6));
      camLook.copy(v.pos); camLook.y += 0.8;
      camera.position.copy(camPos); camera.lookAt(camLook);
    }
    env.update(dt, v.pos);
    world.update(camera.position, env.night); env.coverTo = world.cover;
    renderer.render(scene, camera);
    window.__shots++;
    window.__stats = { fps: fps.toFixed(0), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: texturesPending(), speed: (v.fwdSpeed * 3.6).toFixed(0), gear: v.dt.gear, tTrack: tTrack | 0, tWorld: tWorld | 0, ...world.stats };
    window.__ready = texturesPending() === 0;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__v = v; window.__env = env; window.__cam = camera; window.__track = track; window.__world = world; window.__shots = 0;
}
