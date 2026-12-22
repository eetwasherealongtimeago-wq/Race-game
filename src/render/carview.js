// Car models: loads the processed GLB once per car, then gives each car on track its own
// instance with animated wheels, hubs and steering wheel, working lights and paint control.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

// the body-colour material of each model
export const PAINT = {
  ae86: /AE86_Carpaint/, beetle: /Beetle_1968_Base/, cobra427: /cobra427_paint$/, express_van: /^CGphong5SG1$/,
  golf_gti: /^vM_CarPaint_Max1$/, gt1_98: /mm_ext1$/, hoggar: /^CarPaint$/, impreza_22b: /^material$/,
  m3_e30: /^BMWM_CarPaint_Max1$/, mini_cooper_s: /^CarPaint_Color_1$/, miura: /^Color_P$/, p919: /mm_ext1$/,
  polo_wrc: /^carpaint$/, ranger_dakar: /^carpaint$/, rx7_fd: /^mazdaM_CarPaint_Max_018$/, sport_quattro: /Audi_S1_Red_Base1/,
};

export function loadCar(id) {
  if (!cache.has(id)) {
    cache.set(id, new Promise((res, rej) => loader.load(`assets/cars/${id}.glb`, g => res(g.scene), undefined, rej)));
  }
  return cache.get(id);
}

// Paint: hue/saturation/value applied after the base map, so liveries keep their artwork.
function paintShader(mat, uni) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uHSV = uni.hsv; sh.uniforms.uTint = uni.tint; sh.uniforms.uMix = uni.mix; sh.uniforms.uDirt = uni.dirt;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uHSV; uniform vec3 uTint; uniform float uMix; uniform float uDirt;
vec3 rgb2hsv(vec3 c){ vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); float e = 1.0e-10;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x); }
vec3 hsv2rgb(vec3 c){ vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 h = rgb2hsv(diffuseColor.rgb); h.x = fract(h.x + uHSV.x); h.y = clamp(h.y * uHSV.y, 0.0, 1.0); h.z = h.z * uHSV.z;
  diffuseColor.rgb = mix(hsv2rgb(h), uTint * (0.35 + 0.65 * h.z / max(uHSV.z, 0.01)), uMix);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.27, 0.21), uDirt * 0.55); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, uDirt * 0.7);');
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
    this.paint = { hsv: { value: new THREE.Vector3(0, 1, 1) }, tint: { value: new THREE.Color(1, 1, 1) }, mix: { value: 0 }, dirt: { value: 0 } };
    const order = ['FL', 'FR', 'RL', 'RR'];
    const paintRe = PAINT[id];
    const cloned = new Map();
    const own = m => {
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
      if ((k = order.indexOf(n.replace('wheel_', ''))) >= 0 && n.startsWith('wheel_')) this.wheels[k] = { node: o, rest: o.position.clone() };
      else if ((k = order.indexOf(n.replace('hub_', ''))) >= 0 && n.startsWith('hub_')) this.hubs[k] = { node: o, rest: o.position.clone() };
      else if (n === 'steer') this.steerNode = { node: o, rest: o.quaternion.clone() };
    });
    for (const m of this.lights.tail) { m.emissive = m.emissive || new THREE.Color(); m.userData.base = m.emissive.clone(); }
    for (const m of this.lights.head) { m.emissive = m.emissive || new THREE.Color(); m.userData.base = m.emissive.clone(); }
    if (geo.steer) this.steerAxis = new THREE.Vector3(...geo.steer.axis).normalize();
    this.headOn = false;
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
  setDirt(d) { this.paint.dirt.value = d; }

  update(v, dt) {
    // body: physics origin is the centre of gravity
    this.root.quaternion.copy(v.q);
    _v.copy(v.cog).negate().applyQuaternion(v.q);
    this.root.position.copy(v.pos).add(_v);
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
    const tailI = braking ? 3.5 : this.headOn ? 0.9 : 0;
    for (const m of this.lights.tail) { m.emissive.setRGB(1, 0.05, 0.02); m.emissiveIntensity = tailI; }
    for (const m of this.lights.head) { m.emissive.setRGB(1, 0.95, 0.85); m.emissiveIntensity = this.headOn ? 2.5 : 0; }
    if (this.beam) this.beam.intensity = this.headOn ? 900 : 0;
  }

  dispose() {
    this.model.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); });
  }
}
