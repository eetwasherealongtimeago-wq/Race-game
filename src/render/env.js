// Sky dome with a day-night cycle (sun arc, twilight colours, moon and stars), clouds, fog,
// rain and the environment map, driven by time of day and weather. Weather can change during
// an event; wetness builds in rain and dries out afterwards.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { WET, canvasTexture } from './materials.js';
import { clamp, lerp, smoothstep, mulberry32 } from '../world/noise.js';

export const WEATHER = {
  clear: { name: 'Clear', cloud: 0.12, rain: 0, fog: 0.00016, turb: 2.2, dim: 0 },
  cloudy: { name: 'Cloudy', cloud: 0.5, rain: 0, fog: 0.00026, turb: 5, dim: 0.22 },
  overcast: { name: 'Overcast', cloud: 0.86, rain: 0, fog: 0.00048, turb: 9, dim: 0.52 },
  rain: { name: 'Rain', cloud: 0.95, rain: 0.6, fog: 0.001, turb: 11, dim: 0.64 },
  storm: { name: 'Heavy rain', cloud: 1.0, rain: 1.0, fog: 0.0017, turb: 13, dim: 0.74 },
  fog: { name: 'Fog', cloud: 0.7, rain: 0, fog: 0.0042, turb: 8, dim: 0.45 },
};
// local solar time in hours
export const TIMES = { dawn: 5.45, morning: 8.5, noon: 13, afternoon: 16.5, dusk: 18.55, night: 22.5 };
export const TIME_NAMES = { dawn: 'Dawn', morning: 'Morning', noon: 'Midday', afternoon: 'Afternoon', dusk: 'Dusk', night: 'Night' };

const LAT = 40 * Math.PI / 180, DECL = 15 * Math.PI / 180;
// direction to a body at hour angle H and declination d: x = east, y = up, z = south
function bodyDir(H, d, out) {
  const E = -Math.cos(d) * Math.sin(H);
  const N = Math.sin(d) * Math.cos(LAT) - Math.cos(d) * Math.cos(H) * Math.sin(LAT);
  const U = Math.sin(d) * Math.sin(LAT) + Math.cos(d) * Math.cos(H) * Math.cos(LAT);
  return out.set(E, U, -N).normalize();
}

const SKY_PATCH = `
  {
    // night: deep blue gradient and a soft glow around the moon
    float up = clamp( direction.y, 0.0, 1.0 );
    vec3 nightSky = mix( vec3( 0.0045, 0.0062, 0.011 ), vec3( 0.0009, 0.0013, 0.0032 ), pow( up, 0.6 ) );
    float mg = max( dot( direction, uMoonDir ), 0.0 );
    nightSky += vec3( 0.55, 0.62, 0.8 ) * ( pow( mg, 60.0 ) * 0.02 + pow( mg, 6.0 ) * 0.0015 ) * uMoonUp;
    texColor = mix( texColor, max( texColor, nightSky ), uNight );
    float hz = 1.0 - smoothstep( 0.0, 0.3, direction.y );
    texColor = mix( texColor, uHaze, clamp( uHazeAmt * hz + uOvercast, 0.0, 1.0 ) );
  }
  gl_FragColor = vec4( texColor, 1.0 );`;

function patchSky(sky) {
  const m = sky.material;
  Object.assign(m.uniforms, {
    uHaze: { value: new THREE.Color(0.5, 0.56, 0.64) }, uHazeAmt: { value: 0.25 }, uOvercast: { value: 0 },
    uNight: { value: 0 }, uMoonDir: { value: new THREE.Vector3(0, 1, 0) }, uMoonUp: { value: 0 },
  });
  m.fragmentShader = m.fragmentShader
    .replace('uniform float time;', 'uniform float time;\nuniform vec3 uHaze, uMoonDir; uniform float uHazeAmt, uOvercast, uNight, uMoonUp;')
    .replace('gl_FragColor = vec4( texColor, 1.0 );', SKY_PATCH);
  m.needsUpdate = true;
  return sky;
}

function moonTexture() {
  const rnd = mulberry32(3);
  return canvasTexture(128, 128, (g, w, h) => {
    const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.44, 'rgba(240,242,248,1)');
    grd.addColorStop(0.47, 'rgba(200,210,230,0.25)'); grd.addColorStop(1, 'rgba(160,180,220,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 14; i++) {
      const a = rnd() * 6.28, r = rnd() * 22;
      g.fillStyle = `rgba(150,155,170,${0.25 + rnd() * 0.3})`;
      g.beginPath(); g.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 3 + rnd() * 9, 0, 6.28); g.fill();
    }
  }, { repeat: false });
}

const _c1 = new THREE.Color(), _c2 = new THREE.Color();

export class Environment {
  constructor(renderer, scene, quality) {
    this.renderer = renderer; this.scene = scene; this.q = quality;
    this.sky = patchSky(new Sky());
    this.sky.scale.setScalar(20000);
    scene.add(this.sky);
    const u = this.sky.material.uniforms;
    u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.8;
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = quality.shadows > 0;
    if (this.sun.castShadow) {
      this.sun.shadow.mapSize.set(quality.shadows, quality.shadows);
      const c = this.sun.shadow.camera; c.left = -70; c.right = 70; c.top = 70; c.bottom = -70; c.near = 1; c.far = 600;
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04;
    }
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x4a4436, 0.5);
    scene.add(this.hemi);
    scene.fog = new THREE.FogExp2(0x8c98a6, 0.0003);
    // stars
    const sg = new THREE.BufferGeometry(), sp = [], sc = [], rnd = mulberry32(11);
    for (let i = 0; i < 2600; i++) {
      const v = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - v * v);
      if (v < 0.03) continue;
      sp.push(r * Math.cos(th) * 9000, v * 9000, r * Math.sin(th) * 9000);
      const b = 0.25 + rnd() ** 3 * 0.9, t = rnd();
      sc.push(b * (0.85 + t * 0.15), b * 0.92, b * (1.05 - t * 0.15));
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -2;
    scene.add(this.stars);
    // moon disc
    this.moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: moonTexture(), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.moon.scale.setScalar(260); this.moon.renderOrder = -1; this.moon.frustumCulled = false;
    scene.add(this.moon);
    // rain streaks
    const N = 5000;
    const g = new THREE.BufferGeometry();
    this.rainSeed = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) this.rainSeed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xaab4c0, transparent: true, opacity: 0.35, depthWrite: false }));
    this.rain.frustumCulled = false;
    scene.add(this.rain);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = patchSky(new Sky()); this.envSky.scale.setScalar(1000);
    this.envScene.add(this.envSky);
    this.time = 13; this.weatherKey = 'clear';
    this.cur = { ...WEATHER.clear };
    this.target = WEATHER.clear;
    this.wetness = 0; this.rainAmt = 0;
    this.clock = 0;
    this.sunDir = new THREE.Vector3(0, 1, 0); this.moonDir = new THREE.Vector3(0, -1, 0);
    this.sunEl = 1; this.night = 0;
    this.fogCol = new THREE.Color();
    this._envDirty = true; this._envTimer = 0;
    this.events = [];
    this.flash = 0;
  }

  set(timeKey, weatherKey, opts = {}) {
    this.time = typeof timeKey === 'number' ? timeKey : TIMES[timeKey] ?? 13;
    this.weatherKey = weatherKey;
    this.target = WEATHER[weatherKey] || WEATHER.clear;
    this.cur = { ...this.target };
    this.rainAmt = this.target.rain;
    this.wetness = opts.wetness ?? (this.target.rain > 0 ? 0.55 + this.target.rain * 0.4 : 0);
    this.timeFlow = opts.timeFlow ?? 0; // in-game hours per real hour
    this.seq = opts.sequence ? opts.sequence.map(s => ({ ...s })) : null; // [{at: seconds, weather}]
    this._envDirty = true;
    this.update(0, null);
  }

  dispose() {
    for (const o of [this.sky, this.stars, this.moon, this.rain, this.envSky]) { o.geometry?.dispose(); o.material?.dispose(); }
    this.scene.environment?.dispose?.();
    this.pmrem.dispose();
  }

  setWeather(key) { this.target = WEATHER[key] || WEATHER.clear; this.weatherKey = key; }
  get isNight() { return this.night > 0.5; }

  computeSky() {
    const H = (this.time - 12) / 24 * Math.PI * 2;
    bodyDir(H, DECL, this.sunDir);
    bodyDir(H + Math.PI * 0.92, -0.12, this.moonDir);
    this.sunEl = Math.asin(clamp(this.sunDir.y, -1, 1));
  }

  update(dt, focus) {
    this.clock += dt;
    if (this.timeFlow) {
      this.time = (this.time + dt * this.timeFlow / 3600 + 24) % 24;
      this._envTimer += dt * Math.min(4, this.timeFlow / 20);
    }
    if (this.seq) for (const s of this.seq) if (!s.done && this.clock >= s.at) { s.done = true; this.setWeather(s.weather); }
    const k = Math.min(1, dt / 40);
    for (const key of ['cloud', 'fog', 'turb', 'dim']) {
      const before = this.cur[key];
      this.cur[key] = lerp(before, this.target[key], k);
      if (Math.abs(this.cur[key] - before) > 1e-4 && key !== 'fog') this._envTimer += dt * 0.5;
    }
    this.rainAmt = lerp(this.rainAmt, this.target.rain, Math.min(1, dt / 25));
    this.computeSky();
    const el = this.sunEl;
    // wetness: builds while raining, dries slowly, faster in sunshine
    if (this.rainAmt > 0.05) this.wetness = Math.min(1, this.wetness + dt * this.rainAmt / 90);
    else this.wetness = Math.max(0, this.wetness - dt * (0.003 + Math.max(0, Math.sin(el)) * 0.008 * (1 - this.cur.dim)));
    WET.value = this.wetness;
    if (this._envTimer > 4) { this._envTimer = 0; this._envDirty = true; }

    const deg = el * 180 / Math.PI;
    const night = smoothstep(-2, -11, deg);           // fully night below -11 degrees
    const golden = smoothstep(14, 1, deg) * (1 - smoothstep(-1, -6, deg));
    const dim = this.cur.dim;
    this.night = night;
    const u = this.sky.material.uniforms;
    u.turbidity.value = this.cur.turb + golden * 2;
    u.rayleigh.value = lerp(1.0, 0.45, dim) + golden * 1.4;
    u.sunPosition.value.copy(this.sunDir);
    // sun: warm and weak at low elevation, gone below the horizon
    const sunVis = smoothstep(-1.5, 4, deg);
    _c1.setRGB(1, lerp(0.95, 0.58, golden), lerp(0.88, 0.32, golden));
    const sunI = 2.4 * (1 - dim * 0.78) * sunVis * lerp(1, 0.55, golden);
    // moon: cool, faint
    const moonUp = smoothstep(-0.02, 0.15, this.moonDir.y);
    const moonI = 0.22 * moonUp * night * (1 - dim * 0.75);
    if (sunI >= moonI) { this.sun.position.copy(this.sunDir).multiplyScalar(300); this.sun.color.copy(_c1); this.sun.intensity = sunI; }
    else { this.sun.position.copy(this.moonDir).multiplyScalar(300); this.sun.color.setRGB(0.62, 0.72, 1); this.sun.intensity = moonI; }
    this.sun.castShadow = this.q.shadows > 0 && this.sun.intensity > 0.08;
    // sky light
    const day = 1 - night;
    this.hemi.intensity = lerp(0.07, lerp(0.55, 0.75, dim), day) * (1 - golden * 0.25);
    this.hemi.color.setRGB(lerp(0.66, 0.78, dim), lerp(0.76, 0.8, dim), lerp(1.0, 0.86, dim)).lerp(_c2.setRGB(1, 0.72, 0.55), golden * 0.35).lerp(_c2.setRGB(0.35, 0.42, 0.7), night);
    this.hemi.groundColor.setRGB(0.3, 0.27, 0.22).multiplyScalar(lerp(0.25, 1, day));
    // fog and horizon colour
    const fog = this.fogCol.setRGB(0.5, 0.57, 0.67).lerp(_c2.setRGB(0.44, 0.46, 0.49), dim).lerp(_c2.setRGB(0.62, 0.42, 0.3), golden * 0.7 * (1 - dim * 0.6));
    fog.lerp(_c2.setRGB(0.012, 0.016, 0.03), night);
    this.scene.fog.color.copy(fog);
    this.scene.fog.density = this.cur.fog * (this.q.drawScale || 1) * lerp(1, 1.6, night * 0.5);
    this.renderer.toneMappingExposure = lerp(lerp(0.5, 0.62, dim) * (1 + golden * 0.35), 1.15, night) * (this.exposure ?? 1);
    // sky dome
    u.cloudCoverage.value = lerp(0.05, 1.0, this.cur.cloud);
    u.cloudDensity.value = lerp(0.3, 1.2, this.cur.cloud);
    u.cloudSpeed.value = 0.00002 * (1 + this.cur.turb * 0.12);
    u.time.value = this.clock;
    u.uHaze.value.copy(fog);
    u.uHazeAmt.value = clamp(0.2 + this.cur.fog * 260, 0, 1);
    u.uOvercast.value = clamp((this.cur.cloud - 0.7) * 1.6 + (this.cur.fog > 0.003 ? 0.35 : 0), 0, 0.85);
    u.uNight.value = night; u.uMoonDir.value.copy(this.moonDir); u.uMoonUp.value = moonUp * (1 - this.cur.cloud);
    const clearSky = clamp(1 - this.cur.cloud * 1.15, 0, 1);
    this.stars.material.opacity = night * clearSky;
    this.stars.visible = this.stars.material.opacity > 0.01;
    this.moon.material.opacity = moonUp * smoothstep(0, -8, deg) * (0.15 + 0.85 * clearSky);
    this.moon.visible = this.moon.material.opacity > 0.01;
    // lightning in heavy rain
    this.flash = Math.max(0, this.flash - dt * 6);
    if (this.cur.cloud > 0.97 && this.target === WEATHER.storm) {
      this._bolt = (this._bolt ?? 12 + Math.random() * 25) - dt;
      if (this._bolt < 0) { this._bolt = 18 + Math.random() * 35; this.flash = 1; this.events.push({ type: 'thunder', delay: 1 + Math.random() * 4, power: 0.5 + Math.random() * 0.5 }); }
    }
    if (this.flash > 0) this.hemi.intensity += this.flash * 1.5 * (Math.random() > 0.3 ? 1 : 0.2);
    // everything far away follows the focus point
    if (focus) {
      this.sun.target.position.copy(focus);
      this.sun.position.add(focus);
      this.sky.position.copy(focus); this.stars.position.copy(focus);
      this.moon.position.copy(focus).addScaledVector(this.moonDir, 8500);
      this.moon.lookAt(focus);
    }
    this.rain.visible = this.rainAmt > 0.03;
    if (this.rain.visible && focus) this.updateRain(dt, focus);
    // inside a tunnel there is no sky light; the exposure settles between day and night
    const c = this.cover = lerp(this.cover || 0, this.coverTo || 0, dt ? Math.min(1, dt * 5) : 1);
    if (c > 0.002) {
      this.hemi.intensity = lerp(this.hemi.intensity, 0.16, c); this.hemi.color.lerp(_c2.setRGB(1, 0.72, 0.4), c); this.sun.intensity *= 1 - c;
      this.renderer.toneMappingExposure = lerp(this.renderer.toneMappingExposure, 0.92, c);
      if (this.rain.visible && c > 0.5) this.rain.visible = false;
    }
    if (this._envDirty) { this._envDirty = false; this.rebuildEnvMap(night, dim); }
    this.scene.environmentIntensity = (this.envInt ?? 0.8) * (1 - 0.94 * c);
  }

  updateRain(dt, c) {
    const pos = this.rain.geometry.attributes.position.array;
    const N = this.rainSeed.length / 3;
    const n = Math.floor(N * clamp(this.rainAmt, 0, 1));
    const R = 30, H = 22, fall = 14;
    const t = this.clock;
    for (let i = 0; i < N; i++) {
      const o = i * 6;
      if (i >= n) { pos[o] = pos[o + 3] = 0; pos[o + 1] = pos[o + 4] = -9999; pos[o + 2] = pos[o + 5] = 0; continue; }
      const sx = this.rainSeed[i * 3], sy = this.rainSeed[i * 3 + 1], sz = this.rainSeed[i * 3 + 2];
      // positions wrap inside a box that travels with the camera
      const x = c.x + ((sx * 2 * R - c.x) % (2 * R) + 2 * R) % (2 * R) - R;
      const z = c.z + ((sz * 2 * R - c.z) % (2 * R) + 2 * R) % (2 * R) - R;
      const y = c.y - 4 + ((sy * H - t * fall) % H + H) % H;
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
      pos[o + 3] = x + 0.08; pos[o + 4] = y + 0.55; pos[o + 5] = z + 0.04;
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
    this.rain.material.opacity = (0.18 + 0.25 * this.rainAmt) * lerp(1, 0.35, this.night);
  }

  rebuildEnvMap(night, dim) {
    const u = this.envSky.material.uniforms, s = this.sky.material.uniforms;
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG', 'cloudCoverage', 'cloudDensity', 'uHazeAmt', 'uOvercast', 'uNight', 'uMoonUp']) u[k].value = s[k].value;
    u.uHaze.value.copy(s.uHaze.value); u.uMoonDir.value.copy(s.uMoonDir.value);
    u.showSunDisc.value = 0;
    u.sunPosition.value.copy(this.sunDir);
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
    this.scene.environment = this.envRT.texture;
    this.envInt = lerp(lerp(0.8, 0.5, dim), 0.6, night);
    if (old) old.dispose();
  }
}
