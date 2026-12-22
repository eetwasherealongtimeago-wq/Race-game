// Car models: loads the processed GLB once per car, then gives each car on track its own
// instance with animated wheels, hubs and steering wheel, working lights and paint control.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { PAINT } from '../data/paint.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

// A car comes as two files: the outside with a light cabin and a far version, and the full
// cabin, which is only fetched for a car someone looks at closely or sits in.
const fetchCar = file => {
  if (!cache.has(file)) {
    const p = new Promise((res, rej) => loader.load(`assets/cars/${file}.glb`, g => res(g.scene), undefined, rej));
    p.catch(() => cache.delete(file));
    cache.set(file, p);
  }
  return cache.get(file);
};
export const loadCar = id => fetchCar(id);
export const loadCabin = id => fetchCar(id + '.cabin');

// Paint: hue/saturation/value applied after the base map, so liveries keep their artwork.
// Liveries are drawn in the car's own frame (stripes, bands, two-tone, door numbers), and
// damage shows as scuffed, dull paint in the struck zones; neither needs texture UVs.
function paintShader(mat, uni) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uHSV = uni.hsv; sh.uniforms.uTint = uni.tint; sh.uniforms.uMix = uni.mix; sh.uniforms.uDirt = uni.dirt;
    for (const k of ['uPat', 'uCol2', 'uNum', 'uNumTex', 'uNumPos', 'uDims', 'uCarInv', 'uDmg']) sh.uniforms[k] = uni[k];
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform mat4 uCarInv; varying vec3 vCarPos; varying vec3 vCarN;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 wp0 = modelMatrix * vec4(transformed, 1.0); vCarPos = (uCarInv * wp0).xyz; vCarN = normalize(mat3(uCarInv) * (mat3(modelMatrix) * objectNormal)); }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPat; uniform vec3 uCol2; uniform float uNum; uniform sampler2D uNumTex; uniform vec2 uNumPos; uniform vec3 uDims; uniform vec4 uDmg;
varying vec3 vCarPos; varying vec3 vCarN;
float lhash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float lnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lhash(i), lhash(i + vec2(1, 0)), f.x), mix(lhash(i + vec2(0, 1)), lhash(i + vec2(1, 1)), f.x), f.y); }
uniform vec3 uHSV; uniform vec3 uTint; uniform float uMix; uniform float uDirt;
vec3 rgb2hsv(vec3 c){ vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x); }
vec3 hsv2rgb(vec3 c){ vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 h = rgb2hsv(diffuseColor.rgb); h.x = fract(h.x + uHSV.x); h.y = clamp(h.y * uHSV.y, 0.0, 1.0); h.z = h.z * uHSV.z;
  diffuseColor.rgb = mix(hsv2rgb(h), uTint * (0.35 + 0.65 * h.z / max(uHSV.z, 0.01)), uMix);
  vec3 P = vCarPos, N = vCarN; float H = uDims.z;
  float m = 0.0, ax = abs(P.x);
  if (uPat > 0.5 && uPat < 1.5) m = step(0.07, ax) * step(ax, 0.22) * step(-0.2, N.y);            // twin stripes
  else if (uPat > 1.5 && uPat < 2.5) m = step(H * 0.33, P.y) * step(P.y, H * 0.42) * step(0.45, abs(N.x)); // side band
  else if (uPat > 2.5 && uPat < 3.5) m = step(P.y, H * 0.4);                                     // two-tone
  else if (uPat > 3.5 && uPat < 4.5) m = step(ax, 0.2) * step(-0.2, N.y);                          // centre stripe
  else if (uPat > 4.5) m = step(0.5, fract((P.z / uDims.x + 0.5) * 3.0)) * step(0.45, abs(N.x)) * step(H * 0.25, P.y); // side blocks
  diffuseColor.rgb = mix(diffuseColor.rgb, uCol2, m);
  if (uNum > 0.5 && abs(N.x) > 0.6) {
    vec2 q = vec2((P.z - uNumPos.x) * sign(P.x) * -1.0, P.y - uNumPos.y) / 0.66 + 0.5;
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) { vec4 t = texture2D(uNumTex, q); diffuseColor.rgb = mix(diffuseColor.rgb, t.rgb, t.a); }
  }
  // damage: front, rear, left, right zones
  float zf = smoothstep(0.18, 0.5, -P.z / uDims.x) * uDmg.x, zr = smoothstep(0.18, 0.5, P.z / uDims.x) * uDmg.y;
  float zl = smoothstep(0.2, 0.5, -P.x / uDims.y) * uDmg.z, zrr = smoothstep(0.2, 0.5, P.x / uDims.y) * uDmg.w;
  float dmg = clamp(zf + zr + zl + zrr, 0.0, 1.0);
  float scr = smoothstep(0.55, 0.8, lnoise(P.xz * 9.0 + P.y * 21.0) * 0.6 + lnoise(vec2(P.y * 60.0, P.z * 4.0 + P.x * 4.0)) * 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.36, 0.35), dmg * scr * 0.85);
  diffuseColor.rgb *= 1.0 - dmg * 0.25 * lnoise(P.xz * 3.0 + P.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.27, 0.21), uDirt * 0.55 * (0.6 + 0.4 * smoothstep(H * 0.6, 0.1, P.y))); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, uDirt * 0.7);\nroughnessFactor = mix(roughnessFactor, 0.75, clamp(dot(uDmg, vec4(1.0)), 0.0, 1.0) * 0.6);');
  };
  mat.customProgramCacheKey = () => 'paint';
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

export class CarView {
  constructor(id, source, geo, opts = {}) {
    this.id = id;
    this.root = new THREE.Group();
    this.model = source.clone(true);
    this.model.position.x = -(geo.offsetX || 0);
    this.root.add(this.model);
    this.geo = geo;
    this.wheels = []; this.hubs = []; this.steerNode = null;
    this.lights = { head: [], tail: [], ind: [] };
    this.paint = { hsv: { value: new THREE.Vector3(0, 1, 1) }, tint: { value: new THREE.Color(1, 1, 1) }, mix: { value: 0 }, dirt: { value: 0 },
      uPat: { value: 0 }, uCol2: { value: new THREE.Color(1, 1, 1) }, uNum: { value: 0 }, uNumTex: { value: null }, uNumPos: { value: new THREE.Vector2(geo.centerZ || 0, geo.height * 0.48) },
      uDims: { value: new THREE.Vector3(geo.length, geo.width, geo.height) }, uCarInv: { value: new THREE.Matrix4() }, uDmg: { value: new THREE.Vector4() } };
    const order = ['FL', 'FR', 'RL', 'RR'];
    const paintRe = PAINT[id];
    const cloned = new Map();
    this.near = []; this.light = []; this.far = []; this.full = []; // what each level of detail shows
    this.shadows = opts.shadows !== false;
    const own = this.own = m => {
      if (!cloned.has(m)) {
        const c = m.clone();
        if (paintRe && paintRe.test(m.name)) paintShader(c, this.paint);
        if (/^L_HEAD_/.test(m.name)) this.lights.head.push(c);
        else if (/^L_TAIL_/.test(m.name)) this.lights.tail.push(c);
        else if (/^L_IND_/.test(m.name)) this.lights.ind.push(c);
        cloned.set(m, c);
      }
      return cloned.get(m);
    };
    this.model.traverse(o => {
      if (o.isMesh) {
        o.castShadow = opts.shadows !== false; o.receiveShadow = true;
        o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material);
      }
      const n = o.name;
      let k;
      if (n === 'body_out' || n.startsWith('hub_')) this.near.push(o);
      else if (n === 'body_lo') this.light.push(o);
      else if (n === 'body_far' || n.startsWith('far_')) this.far.push(o);
      if ((k = order.indexOf(n.replace('wheel_', ''))) >= 0 && n.startsWith('wheel_')) this.wheels[k] = { node: o, rest: o.position.clone() };
      else if ((k = order.indexOf(n.replace('hub_', ''))) >= 0 && n.startsWith('hub_')) this.hubs[k] = { node: o, rest: o.position.clone() };
      else if (n === 'steer') this.steerNode = { node: o, rest: o.quaternion.clone() };
    });
    // body and steering wheel hang from one group, so ride height moves them without the wheels
    this.sprung = new THREE.Group();
    for (const o of this.model.children.filter(c => c.name.startsWith('body_'))) this.sprung.add(o);
    this.model.add(this.sprung);
    // a wheel holds its own far version, so its near meshes are listed one by one
    for (const w of this.wheels) if (w) w.node.children.forEach(c => { if (!c.name.startsWith('far_')) this.near.push(c); });
    this.wheelMesh = this.wheels.filter(w => w?.node.isMesh).map(w => w.node);
    for (const m of this.lights.tail) { m.emissive = m.emissive || new THREE.Color(); m.userData.base = m.emissive.clone(); m.emissiveMap ??= m.map; }
    for (const m of this.lights.head) { m.emissive = m.emissive || new THREE.Color(); m.userData.base = m.emissive.clone(); }
    if (geo.steer) this.steerAxis = new THREE.Vector3(...geo.steer.axis).normalize();
    this.headOn = false;
    this.setDetail(1);
  }

  // adds the full cabin once it has loaded
  addCabin(source) {
    if (this.full.length || !source) return;
    const c = source.clone(true);
    for (const o of [...c.children]) {
      o.traverse(m => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = true; m.material = Array.isArray(m.material) ? m.material.map(this.own) : this.own(m.material); } });
      if (o.name === 'steer') this.steerNode = { node: o, rest: o.quaternion.clone() };
      this.sprung.add(o); this.full.push(o);
    }
    const d = this.detail; this.detail = null; this.setDetail(d ?? 1);
  }
  // 0 far away, 1 near with a light cabin, 2 near with the full cabin
  setDetail(d) {
    if (d === this.detail) return;
    this.detail = d;
    if (d === 2 && !this.wantCabin) { this.wantCabin = true; loadCabin(this.id).then(c => this.addCabin(c), () => { this.wantCabin = false; }); }
    const full = d === 2 && this.full.length > 0;
    for (const o of this.near) o.visible = d > 0;
    for (const o of this.light) o.visible = d > 0 && !full;
    for (const o of this.full) o.visible = full;
    for (const o of this.far) o.visible = d === 0;
  }

  // working headlight beams (player car and nearby cars only: each is a real light)
  addHeadlights() {
    if (this.beam) return;
    const z = this.geo.centerZ - this.geo.length / 2 + 0.2;
    const beam = new THREE.SpotLight(0xfff1dc, 0, 180, 0.46, 0.5, 1.3);
    beam.position.set(0, 0.68, z);
    beam.target.position.set(0, -0.6, z - 25);
    this.root.add(beam, beam.target);
    this.beam = beam;
  }

  setPaint(p) {
    // p: { hue: 0..1 shift, sat: multiplier, val: multiplier } or { color: '#rrggbb', amount }
    if (p.color) { this.paint.tint.value.set(p.color); this.paint.mix.value = p.amount ?? 1; }
    else this.paint.mix.value = 0;
    this.paint.hsv.value.set(p.hue || 0, p.sat ?? 1, p.val ?? 1);
  }
  // body height above standard at the front and rear axles, in metres
  setRide([f, r] = [0, 0]) {
    const w = this.geo.wheels, zf = (w[0].z + w[1].z) / 2, zr = (w[2].z + w[3].z) / 2, s = (r - f) / (zr - zf);
    this.sprung.rotation.x = -Math.asin(s);
    this.sprung.position.y = f - zf * s;
  }
  setDirt(d) { this.paint.dirt.value = d; }

  // livery: { pattern: 0..5, color2: '#rrggbb', number: 0..99 }
  setLivery(l) {
    const P = this.paint;
    P.uPat.value = l?.pattern || 0;
    if (l?.color2) P.uCol2.value.set(l.color2);
    const n = l?.number;
    if (n && n !== this._num) {
      this._num = n;
      P.uNumTex.value?.dispose();
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#f4f3ef'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
      g.fillStyle = '#16171a'; g.font = '700 84px Barlow Condensed, Arial Narrow, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(n), 64, 70);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = true;
      P.uNumTex.value = t;
    }
    P.uNum.value = n && P.uNumTex.value ? 1 : 0;
  }

  setDamage(zones) { this.paint.uDmg.value.set(zones[0], zones[1], zones[2], zones[3]); }

  update(v, dt) {
    // body: physics origin is the centre of gravity
    this.root.quaternion.copy(v.q);
    _v.copy(v.cog).negate().applyQuaternion(v.q);
    this.root.position.copy(v.pos).add(_v);
    this.root.updateWorldMatrix(true, false);
    this.paint.uCarInv.value.copy(this.root.matrixWorld).invert();
    if (v.damage?.zones) this.setDamage(v.damage.zones);
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i], a = this.wheels[i];
      if (!a) continue;
      const steer = -(w.steer || 0);
      _q.setFromAxisAngle(Y, steer);
      _q2.setFromAxisAngle(X, -w.spin);
      a.node.quaternion.copy(_q).multiply(_q2);
      a.node.position.copy(a.rest); a.node.position.y += w.s;
      const h = this.hubs[i];
      if (h) {
        _v.subVectors(h.rest, a.rest).applyQuaternion(_q);
        h.node.position.copy(a.node.position).add(_v);
        h.node.quaternion.copy(_q);
      }
    }
    if (this.steerNode && this.steerAxis) {
      const ang = Math.max(-7.8, Math.min(7.8, -v.steerAngle * 14));
      this.steerNode.node.quaternion.copy(this.steerNode.rest).premultiply(_q.setFromAxisAngle(this.steerAxis, ang));
    }
    const braking = v.input.brake > 0.05 && v.fwdSpeed > -0.5;
    const tailI = braking ? 1.5 : this.headOn ? 0.4 : 0; // higher values wash out to orange in the tone curve
    for (const m of this.lights.tail) { m.emissive.setRGB(1, 0, 0); m.emissiveIntensity = tailI; }
    for (const m of this.lights.head) { m.emissive.setRGB(1, 0.95, 0.85); m.emissiveIntensity = this.headOn ? 2.5 : 0; }
    if (this.beam) this.beam.intensity = this.headOn ? 900 : 0;
  }

  dispose() {
    this.model.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); });
  }
}
