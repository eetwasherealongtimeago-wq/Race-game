// Texture loading and the shared world materials: roads with wetness, a four-layer terrain
// splat, kerbs, barriers and simple painted props.
import * as THREE from 'three';

const loader = new THREE.TextureLoader();
const cache = new Map();
let anisotropy = 4;
export function setAnisotropy(a) { anisotropy = a; }

export function tex(name, { srgb = true, repeat = true } = {}) {
  const key = name + (srgb ? ':s' : ':l');
  if (cache.has(key)) return cache.get(key);
  const t = loader.load(`assets/tex/${name}.webp`, () => { pending.delete(key); });
  pending.add(key);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  cache.set(key, t);
  return t;
}
const pending = new Set();
export const texturesPending = () => pending.size;

export function canvasTexture(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

// Shared uniform so every wet-capable material follows the weather.
export const WET = { value: 0 };

function addWetness(mat, strength = 1, puddles = true) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uWet = WET;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uWet; varying vec3 vWPos;
float wHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(wHash(i), wHash(i+vec2(1,0)), f.x), mix(wHash(i+vec2(0,1)), wHash(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
float wetAmt = uWet * ${strength.toFixed(2)};
${puddles ? 'float pud = smoothstep(0.55, 0.75, wNoise(vWPos.xz * 0.12) * 0.7 + wNoise(vWPos.xz * 0.5) * 0.3) * smoothstep(0.35, 0.9, uWet);' : 'float pud = 0.0;'}
roughnessFactor = mix(roughnessFactor, 0.08, clamp(wetAmt * 0.85 + pud, 0.0, 1.0));
diffuseColor.rgb *= mix(1.0, 0.5, clamp(wetAmt + pud * 0.5, 0.0, 1.0));`);
  };
  mat.customProgramCacheKey = () => 'wet' + strength + puddles;
  return mat;
}

export function roadMaterial(kind) {
  const names = { asphalt: 'asphalt_track', gravel: 'gravel_road', tarmac: 'road_damaged', concrete: 'concrete_floor_02' };
  const n = names[kind] || kind;
  const m = new THREE.MeshStandardMaterial({
    map: tex(n + '_c'), normalMap: tex(n + '_n', { srgb: false }), roughnessMap: tex(n + '_orm', { srgb: false }),
    aoMap: null, roughness: 1, metalness: 0,
  });
  m.normalScale.set(kind === 'gravel' ? 1.2 : 0.7, kind === 'gravel' ? 1.2 : 0.7);
  // albedo correction: the scanned asphalt is far darker than worn track tarmac
  const tint = { asphalt: [5.6, 5.6, 5.7], tarmac: [1.45, 1.55, 1.7], gravel: [1.0, 1.04, 1.12], concrete: [0.95, 0.97, 1.0] }[kind];
  if (tint) m.color.setRGB(...tint);
  return addWetness(m, kind === 'gravel' ? 0.55 : 1, kind !== 'gravel');
}

// Terrain: four tiling layers chosen by a per-vertex weight attribute 'splat' (vec4),
// sampled in world-space metres (uv = x, z), with a low-frequency tint to break tiling.
export function terrainMaterial(layers, scales = [0.22, 0.25, 0.12, 0.4], tints = null) {
  const cols = layers.map(n => tex(n + '_c'));
  const nors = layers.map(n => tex(n + '_n', { srgb: false }));
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, normalMap: nors[0], vertexColors: true });
  m.normalScale.set(0.9, 0.9);
  m.onBeforeCompile = sh => {
    sh.uniforms.uWet = WET;
    cols.forEach((t, i) => { sh.uniforms['tC' + i] = { value: t }; sh.uniforms['tN' + i] = { value: nors[i] }; });
    sh.uniforms.uScale = { value: new THREE.Vector4(...scales) };
    (tints || [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]]).forEach((t, i) => { sh.uniforms['uT' + i] = { value: new THREE.Vector3(...t) }; });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 splat; varying vec4 vSplat; varying vec3 vTPos; varying vec3 vTNor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = splat; vTPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vTNor = normalize(mat3(modelMatrix) * objectNormal);');
    // Steep banks are textured from the side (x-y and z-y projections) instead of
    // stretching the top-down projection down the slope.
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D tC0, tC1, tC2, tC3, tN0, tN1, tN2, tN3; uniform vec4 uScale; uniform float uWet; uniform vec3 uT0, uT1, uT2, uT3;
varying vec4 vSplat; varying vec3 vTPos; varying vec3 vTNor;
vec4 splatW(){ vec4 w = max(vSplat, 0.0); return w / max(1e-3, w.x + w.y + w.z + w.w); }
vec3 layers(vec2 uv, vec4 sw) {
  return texture2D(tC0, uv * uScale.x).rgb * uT0 * sw.x + texture2D(tC1, uv * uScale.y).rgb * uT1 * sw.y
    + texture2D(tC2, uv * uScale.z).rgb * uT2 * sw.z + texture2D(tC3, uv * uScale.w).rgb * uT3 * sw.w;
}`)
      .replace('#include <map_fragment>', `
vec4 sw = splatW();
vec2 tuv = vNormalMapUv;
vec3 tn = normalize(vTNor);
float steep = smoothstep(0.82, 0.6, abs(tn.y));
vec3 tcol = layers(tuv, sw);
if (steep > 0.0) {
  vec2 wsd = pow(abs(tn.xz), vec2(4.0)); wsd /= max(1e-4, wsd.x + wsd.y);
  vec3 side = layers(vTPos.zy, sw) * wsd.x + layers(vTPos.xy, sw) * wsd.y;
  tcol = mix(tcol, side, steep);
}
diffuseColor.rgb *= tcol;`)
      .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;', `
vec3 mapN = (texture2D(tN0, tuv * uScale.x).xyz * sw.x + texture2D(tN1, tuv * uScale.y).xyz * sw.y
  + texture2D(tN2, tuv * uScale.z).xyz * sw.z + texture2D(tN3, tuv * uScale.w).xyz * sw.w) * 2.0 - 1.0;
mapN = normalize(mix(mapN, vec3(0.0, 0.0, 1.0), steep * 0.85));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(roughnessFactor, 0.35, uWet * 0.5 * (sw.z + sw.w));
diffuseColor.rgb *= mix(1.0, 0.72, uWet * 0.8);`);
  };
  m.customProgramCacheKey = () => 'terrain' + layers.join();
  return m;
}

export function kerbMaterial() {
  const t = canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = '#c4261d'; g.fillRect(0, 0, w, h / 2);
    g.fillStyle = '#ece9e2'; g.fillRect(0, h / 2, w, h / 2);
    g.fillStyle = 'rgba(0,0,0,0.08)';
    for (let i = 0; i < 200; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0 });
  return addWetness(m, 1, false);
}

export function lineMaterial() {
  return addWetness(new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 1, false);
}

export function checkerMaterial() {
  const t = canvasTexture(128, 64, (g, w, h) => {
    const s = 16;
    for (let y = 0; y < h / s; y++) for (let x = 0; x < w / s; x++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f2f2f2'; g.fillRect(x * s, y * s, s, s); }
  });
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
}

export const solid = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o });

// text sign as a texture
export function signTexture(text, { w = 512, h = 128, bg = '#f4f4f0', fg = '#111', font = '700 84px Barlow Condensed, Arial Narrow, sans-serif' } = {}) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  }, { repeat: false });
}
