// Studio scene behind the menus: the selected car on a turntable under soft studio
// lighting, framed to the side of the menu column. Drag to orbit, wheel to zoom.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CarView, loadCar } from './carview.js';
import { tex, canvasTexture } from './materials.js';
import { carGeo } from '../game/worlds.js';

export class Showroom {
  constructor(renderer) {
    this.renderer = renderer;
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x141618);
    scene.fog = new THREE.Fog(0x141618, 9, 24);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.42;
    pm.dispose();
    // floor: dark polished concrete
    const fm = new THREE.MeshStandardMaterial({ map: tex('concrete_floor_02_c'), roughnessMap: tex('concrete_floor_02_orm', { srgb: false }), color: 0x2c2e31, roughness: 0.5, metalness: 0 });
    for (const t of [fm.map, fm.roughnessMap]) t.repeat.set(6, 6);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), fm);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
    scene.add(floor);
    // turntable
    const tt = new THREE.Mesh(new THREE.CylinderGeometry(3.7, 3.75, 0.06, 96), new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.3, metalness: 0.3 }));
    tt.position.y = 0.03; tt.receiveShadow = true;
    scene.add(tt);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.72, 0.012, 6, 128), new THREE.MeshBasicMaterial({ color: 0x5a5c60 }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.061;
    scene.add(ring);
    this.turntable = new THREE.Group(); this.turntable.position.y = 0.06;
    scene.add(this.turntable);
    // contact shadow under the body
    const blob = canvasTexture(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }, { repeat: false });
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; this.blob.position.y = 0.004;
    this.turntable.add(this.blob);
    // key and rim lights
    const key = new THREE.DirectionalLight(0xfff4e8, 2.2);
    key.position.set(-5, 9, 4); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
    key.shadow.bias = -0.0003; key.shadow.normalBias = 0.02;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xc8d8ff, 1.1); rim.position.set(6, 4, -7); scene.add(rim);
    scene.add(new THREE.HemisphereLight(0xdfe6ee, 0x202224, 0.35));
    // overhead soft box, visible in reflections
    const box = new THREE.Mesh(new THREE.PlaneGeometry(7, 2.4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    box.position.set(0, 6.5, 0); box.rotation.x = Math.PI / 2;
    scene.add(box);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    this.orbit = { yaw: -2.35, pitch: 0.17, dist: 9.5, vyaw: 0, auto: 0.06 };
    this.offset = 0.18; // horizontal framing: 0 centred, >0 car to the right
    this.view = null;
    this.carId = null;
    this.fade = 1;
    this.bindControls(renderer.domElement);
  }

  bindControls(el) {
    let id = null, lx = 0, ly = 0;
    this._down = e => { if (!this.active || e.target !== el) return; id = e.pointerId; lx = e.clientX; ly = e.clientY; el.setPointerCapture(id); this.orbit.auto = 0; };
    this._move = e => {
      if (e.pointerId !== id) return;
      const o = this.orbit;
      o.vyaw = -(e.clientX - lx) * 0.006; o.yaw += o.vyaw;
      o.pitch = Math.max(0.02, Math.min(0.75, o.pitch + (e.clientY - ly) * 0.004));
      lx = e.clientX; ly = e.clientY;
    };
    this._up = e => { if (e.pointerId === id) { id = null; } };
    this._wheel = e => { if (!this.active || e.target !== el) return; this.orbit.dist = Math.max(5.5, Math.min(14, this.orbit.dist * (1 + Math.sign(e.deltaY) * 0.08))); };
    el.addEventListener('pointerdown', this._down);
    el.addEventListener('pointermove', this._move);
    el.addEventListener('pointerup', this._up);
    el.addEventListener('pointercancel', this._up);
    el.addEventListener('wheel', this._wheel, { passive: true });
  }

  // a car at rest: front wheels turned a little, suspension at static height
  async show(id, paint, livery, ride) {
    this.setRide(ride);
    if (this.carId === id && this.view) { this.setPaint(paint, livery); return; }
    this.carId = id;
    const [src, geo] = await Promise.all([loadCar(id), carGeo(id)]);
    if (this.carId !== id) return;
    if (this.view) { this.view.root.removeFromParent(); this.view.dispose(); }
    const view = new CarView(id, src, geo);
    view.setDetail(2);
    this.view = view;
    this.setPaint(paint, livery);
    view.setRide(this.ride);
    const cogY = 0.5;
    const proxy = {
      q: new THREE.Quaternion(), pos: new THREE.Vector3(0, cogY, 0), cog: new THREE.Vector3(0, cogY, 0),
      wheels: [0, 1, 2, 3].map(i => ({ s: 0, spin: i * 0.7, steer: i < 2 ? 0.32 : 0 })), steerAngle: 0.32, input: { brake: 0 }, fwdSpeed: 0,
    };
    view.update(proxy, 0);
    // centre the body on the turntable
    view.root.position.z += -(geo.centerZ || 0);
    this.turntable.add(view.root);
    this.blob.scale.set(geo.width * 1.25, geo.length * 1.12, 1);
    this.blob.position.z = 0;
    this.orbit.dist = 5 + geo.length * 0.8;
    this.fade = 0;
    this.geo = geo;
  }

  // body height [front, rear] in metres; kept for a car that is still loading
  setRide(ride) { this.ride = ride || [0, 0]; if (this.view?.id === this.carId) this.view?.setRide(this.ride); }

  setPaint(paint, livery) {
    if (!this.view) return;
    this.view.setPaint(paint || {});
    if (livery !== undefined) this.view.setLivery?.(livery);
  }

  resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }

  frame(dt) {
    const o = this.orbit, c = this.camera;
    if (!o.dragging) { o.vyaw *= Math.exp(-dt * 4); o.yaw += o.auto * dt; }
    const target = new THREE.Vector3(0, 0.62, 0);
    const zoom = this.zoom ?? 1;
    this._zoom = (this._zoom ?? zoom) + (zoom - (this._zoom ?? zoom)) * Math.min(1, dt * 4);
    const dist = o.dist * this._zoom;
    c.position.set(Math.sin(o.yaw) * Math.cos(o.pitch) * dist, 0.62 + Math.sin(o.pitch) * dist, Math.cos(o.yaw) * Math.cos(o.pitch) * dist);
    c.lookAt(target);
    // frame the car off-centre so the menu column has room
    const w = this.renderer.domElement.width, h = this.renderer.domElement.height;
    const narrow = w / h < 1.1;
    const off = narrow ? 0 : this.offset;
    if (off) c.setViewOffset(w, h, -w * off, narrow ? 0 : 0, w, h); else c.clearViewOffset();
    c.aspect = w / h; c.updateProjectionMatrix();
    if (this.view) {
      this.fade = Math.min(1, this.fade + dt * 2.5);
      this.view.root.position.y = (1 - this.fade) ** 2 * -0.15;
      this.view.root.updateWorldMatrix(true, false);
      this.view.paint.uCarInv.value.copy(this.view.root.matrixWorld).invert();
    }
    this.renderer.render(this.scene, c);
  }

  dispose() {
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this._down); el.removeEventListener('pointermove', this._move);
    el.removeEventListener('pointerup', this._up); el.removeEventListener('wheel', this._wheel);
  }
}
