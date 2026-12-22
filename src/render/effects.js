// Particle effects: dust from loose surfaces, tyre smoke, wet spray and sparks. One
// instanced billboard mesh holds every particle; the buffers are refilled each frame.
import * as THREE from 'three';
import { SURFACES } from '../physics/surfaces.js';

const MAX = 2600;
const DUST = { gravel: [0.68, 0.6, 0.5], dirt: [0.58, 0.48, 0.37], grass: [0.42, 0.44, 0.32], sand: [0.78, 0.7, 0.56], mud: [0.38, 0.31, 0.24], 'forest floor': [0.46, 0.4, 0.31] };

const VERT = /* glsl */`
attribute vec4 aPos;   // xyz, size
attribute vec4 aCol;   // rgb, alpha
attribute float aRot;
varying vec4 vCol; varying vec2 vUv; varying float vFogDepth;
void main() {
  vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
  float c = cos(aRot), s = sin(aRot);
  vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y);
  mv.xy += q * aPos.w;
  vCol = aCol; vUv = position.xy; vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
uniform vec3 uLight; uniform vec3 fogColor; uniform float fogDensity;
varying vec4 vCol; varying vec2 vUv; varying float vFogDepth;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float r = length(vUv) * 2.0;
  if (r > 1.0) discard;
  float a = (1.0 - smoothstep(0.25, 1.0, r)) * vCol.a;
  a *= 0.6 + 0.6 * n2(vUv * 5.0 + vCol.rg * 9.0);
  if (a < 0.004) discard;
  vec3 col = vCol.rgb * (vCol.a > 1.5 ? vec3(1.0) : uLight);
  // sparks (alpha encoded > 1.5) are emissive
  if (vCol.a > 1.5) { a = (1.0 - smoothstep(0.0, 1.0, r)); col = vec3(1.0, 0.62, 0.25) * 3.0; }
  float fog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  col = mix(col, fogColor, fog);
  gl_FragColor = vec4(col, min(1.0, a));
}`;

export class Effects {
  constructor(scene) {
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index; g.setAttribute('position', base.getAttribute('position'));
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aRot = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.aPos); g.setAttribute('aCol', this.aCol); g.setAttribute('aRot', this.aRot);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      uniforms: { uLight: { value: new THREE.Color(1, 1, 1) }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 } },
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.geo = g;
    // particle state (structure of arrays)
    this.n = 0;
    this.p = new Float32Array(MAX * 3); this.v = new Float32Array(MAX * 3);
    this.age = new Float32Array(MAX); this.life = new Float32Array(MAX);
    this.s0 = new Float32Array(MAX); this.s1 = new Float32Array(MAX);
    this.a0 = new Float32Array(MAX); this.col = new Float32Array(MAX * 3);
    this.rot = new Float32Array(MAX); this.drag = new Float32Array(MAX); this.lift = new Float32Array(MAX);
    this.kind = new Uint8Array(MAX);
    this.acc = new Map();
    this.quality = 1;
  }

  emit(x, y, z, vx, vy, vz, life, s0, s1, a0, r, g, b, drag, lift, kind = 0) {
    if (this.n >= MAX * this.quality) return;
    const i = this.n++;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a0;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.rot[i] = Math.random() * 6.28; this.drag[i] = drag; this.lift[i] = lift; this.kind[i] = kind;
  }

  // per-car emission from wheel slip and surface
  car(v, dt, wetness) {
    let acc = this.acc.get(v);
    if (!acc) this.acc.set(v, acc = [0, 0, 0, 0, 0]);
    const sp = v.speed;
    for (let k = 0; k < 4; k++) {
      const w = v.wheels[k];
      if (!w.contact) continue;
      const S = SURFACES[w.surf];
      const loose = S.loose;
      const slip = w.slipV || 0;
      let rate = 0, kind = 0;
      if (loose) {
        rate = (Math.max(0, sp - 4) * 0.9 + slip * 3.5) * (w.front ? 0.45 : 1) * loose * (1 - wetness * 0.8);
        kind = 1;
      } else if (slip > 4.5) { rate = (slip - 4.5) * 6; kind = 2; }
      if (wetness > 0.25 && !loose && sp > 8) { rate += (sp - 8) * 1.2 * wetness * (w.front ? 0.5 : 1); kind = kind === 2 ? 2 : 3; }
      acc[k] += rate * dt;
      while (acc[k] >= 1) {
        acc[k] -= 1;
        const j = () => (Math.random() - 0.5);
        const cp = w.cp;
        const bx = -v.vel.x * 0.12 + j() * 1.2, bz = -v.vel.z * 0.12 + j() * 1.2;
        if (kind === 1) {
          const c = DUST[S.name] || DUST.gravel;
          const t = 0.9 + j() * 0.15;
          this.emit(cp.x + j() * 0.4, cp.y + 0.25, cp.z + j() * 0.4, v.vel.x * 0.35 + bx, 0.6 + Math.random() * 1.2, v.vel.z * 0.35 + bz,
            2.4 + Math.random() * 2.2, 0.7, 4.8 + Math.random() * 2.5, 0.34, c[0] * t, c[1] * t, c[2] * t, 1.4, 0.35);
        } else if (kind === 2) {
          this.emit(cp.x, cp.y + 0.2, cp.z, v.vel.x * 0.3 + bx, 0.5 + Math.random(), v.vel.z * 0.3 + bz,
            1.6 + Math.random() * 1.4, 0.5, 4.5, 0.38, 0.86, 0.86, 0.85, 1.6, 0.5);
        } else {
          this.emit(cp.x, cp.y + 0.15, cp.z, v.vel.x * 0.55 + bx, 0.8 + Math.random() * 0.8, v.vel.z * 0.55 + bz,
            0.7 + Math.random() * 0.5, 0.4, 2.6, 0.22, 0.8, 0.82, 0.85, 2.5, 0.1);
        }
      }
    }
  }

  sparks(x, y, z, vx, vz, n) {
    for (let i = 0; i < n; i++) this.emit(x, y, z, vx * 0.6 + (Math.random() - 0.5) * 6, 1 + Math.random() * 3, vz * 0.6 + (Math.random() - 0.5) * 6, 0.25 + Math.random() * 0.35, 0.05, 0.03, 2, 1, 1, 1, 0.5, -9, 1);
  }

  impact(x, y, z, strength, color = [0.5, 0.48, 0.45]) {
    const n = Math.min(30, strength * 3);
    for (let i = 0; i < n; i++) this.emit(x, y, z, (Math.random() - 0.5) * 4, Math.random() * 2, (Math.random() - 0.5) * 4, 1 + Math.random(), 0.6, 3, 0.3, ...color, 2, 0.2);
  }

  update(dt, light, fog) {
    let n = this.n;
    const P = this.p, V = this.v;
    for (let i = 0; i < n; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) {
        // swap-remove
        n--;
        if (i !== n) {
          for (const [arr, k] of [[P, 3], [V, 3], [this.col, 3]]) for (let c = 0; c < k; c++) arr[i * k + c] = arr[n * k + c];
          for (const arr of [this.age, this.life, this.s0, this.s1, this.a0, this.rot, this.drag, this.lift, this.kind]) arr[i] = arr[n];
          i--;
        }
        continue;
      }
      const dr = Math.exp(-this.drag[i] * dt);
      V[i * 3] *= dr; V[i * 3 + 2] *= dr;
      V[i * 3 + 1] = V[i * 3 + 1] * dr + this.lift[i] * dt;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
    }
    this.n = n;
    const ap = this.aPos.array, ac = this.aCol.array, ar = this.aRot.array;
    for (let i = 0; i < n; i++) {
      const t = this.age[i] / this.life[i];
      ap[i * 4] = P[i * 3]; ap[i * 4 + 1] = P[i * 3 + 1]; ap[i * 4 + 2] = P[i * 3 + 2];
      ap[i * 4 + 3] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      ac[i * 4] = this.col[i * 3]; ac[i * 4 + 1] = this.col[i * 3 + 1]; ac[i * 4 + 2] = this.col[i * 3 + 2];
      const fade = Math.min(1, t * 8) * (1 - t) * (1 - t);
      ac[i * 4 + 3] = this.kind[i] === 1 ? 2 : this.a0[i] * fade;
      ar[i] = this.rot[i] + t * 0.6;
    }
    this.geo.instanceCount = n;
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aRot.needsUpdate = true;
    this.aPos.clearUpdateRanges(); this.aPos.addUpdateRange(0, n * 4);
    this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, n * 4);
    this.aRot.clearUpdateRanges(); this.aRot.addUpdateRange(0, n);
    this.mat.uniforms.uLight.value.copy(light);
    if (fog) { this.mat.uniforms.fogColor.value.copy(fog.color); this.mat.uniforms.fogDensity.value = fog.density; }
  }

  clear() { this.n = 0; this.geo.instanceCount = 0; this.acc.clear(); }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}
