import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CarView, loadCar, loadCabin } from '../../src/render/carview.js';
import { geoFromMeta } from '../../src/data/cars.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const q = new URLSearchParams(location.search);
const ids = (q.get('cars') || 'polo_wrc').split(',');
const mark = q.get('mark') !== '0';
const hl = (q.get('hl') || '').split(',').filter(Boolean);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x707478);
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(5, 8, 3); scene.add(sun);
const grid = new THREE.GridHelper(40, 40, 0x333333, 0x555555); scene.add(grid);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
// view=cockpit|near|far|full: the car as the game draws it, at one level of detail
const LEVEL = { far: 0, near: 1, full: 2, cockpit: 2 };
const n = ids.length, cols = Math.ceil(Math.sqrt(n));
const sp = 6;
let done = 0;
ids.forEach((id, k) => {
  if (q.get('view') in LEVEL) {
    Promise.all([loadCar(id), loadCabin(id), fetch(`assets/cars/${id}.json`).then(r => r.json())]).then(([src, cab, meta]) => {
      const geo = geoFromMeta(meta), v = new CarView(id, src, geo);
      v.addCabin(cab); v.setDetail(LEVEL[q.get('view')]);
      if (q.get('col')) v.setPaint({ color: '#' + q.get('col') });
      v.root.position.set((k % cols) * sp, 0, Math.floor(k / cols) * sp * 1.4);
      scene.add(v.root);
      if (q.get('view') === 'cockpit') {
        const e = geo.eye; cam.fov = +(q.get('fov') || 66); cam.near = 0.05; cam.updateProjectionMatrix();
        cam.position.set(e.x, e.y, e.z).add(v.root.position); cam.rotation.set(-0.07, 0, 0);
        scene.background = new THREE.Color(0x9fb6c8);
      }
      document.getElementById('l').textContent += id + ' ';
      if (++done === n) window.__ready = true;
    }).catch(e => { console.error('load fail', id, e.message); if (++done === n) window.__ready = true; });
    return;
  }
  loader.load(`assets/cars/${id}.glb`, g => {
    const root = g.scene;
    root.position.set((k % cols) * sp, 0, Math.floor(k / cols) * sp * 1.4);
    root.traverse(o => {
      if (!o.isMesh || !mark) return;
      const nm = o.name;
      let p = o; let tag = '';
      while (p) { if (/^(hub_|steer|wheel_)/.test(p.name)) { tag = p.name; break; } p = p.parent; }
      if (Array.isArray(o.material)) o.material = o.material.map(m => m.clone()); else o.material = o.material.clone();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m, i) => {
        // hl=NameA,NameB: show only these materials in flat colours
        if (hl.length) { const h = hl.indexOf(m.name); m.map = null; m.color.set(h < 0 ? 0x30343a : ['#f33', '#3f3', '#46f', '#fe3', '#3ff', '#f3f', '#fff', '#f90'][h % 8]); if (h >= 0) m.emissive = m.color.clone().multiplyScalar(0.6); m.needsUpdate = true; return; }
        if (tag.startsWith('hub_')) { m.emissive = new THREE.Color(1, 0, 1); }
        else if (tag.startsWith('steer')) { m.emissive = new THREE.Color(0, 1, 1); }
        if (/^L_HEAD_/.test(m.name)) m.emissive = new THREE.Color(1, 1, 0.2);
        if (/^L_TAIL_/.test(m.name)) m.emissive = new THREE.Color(1, 0, 0);
        if (/^L_IND_/.test(m.name)) m.emissive = new THREE.Color(1, 0.4, 0);
      });
    });
    if (mark) {
      const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1.8, 0), 2, 0x00ff00, 0.4, 0.25);
      root.add(arrow);
    }
    scene.add(root);
    document.getElementById('l').textContent += id + ' ';
    if (++done === n) window.__ready = true;
  }, undefined, e => { console.error('load fail', id, e.message); if (++done === n) window.__ready = true; });
});
const cam = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.1, 500);
const view = q.get('view') || 'f34';
const cx = (Math.min(cols, n) - 1) * sp / 2, cz = (Math.ceil(n / cols) - 1) * sp * 1.4 / 2;
const dist = n === 1 ? 7 : 6 + cols * 4.5;
if (view === 'side') cam.position.set(cx + dist, 1.2, cz);
else if (view === 'r34') cam.position.set(cx + dist * 0.35, dist * 0.2, cz + dist * 0.75);
else if (view === 'rear') cam.position.set(cx + dist * 0.5, dist * 0.35, cz + dist * 0.8);
else if (view === 'top') cam.position.set(cx, dist * 1.3, cz + 0.01);
else if (q.get('back')) cam.position.set(cx + dist * 0.5, dist * 0.35, cz + dist * 0.8);
else cam.position.set(cx - dist * 0.55, dist * 0.35, cz - dist * 0.8);
cam.lookAt(cx, 0.5, cz);
renderer.setAnimationLoop(() => renderer.render(scene, cam));
window.__scene = scene; window.__cam = cam;
