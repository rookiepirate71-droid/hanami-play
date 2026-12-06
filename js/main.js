import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { WaterPond } from './water.js';
import { createGarden } from './garden.js';

/* ------------------------------------------------------------------ */
/*  renderer · scene · camera                                          */
/* ------------------------------------------------------------------ */
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xb98fa8, 20, 46);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.05, 220);
camera.position.set(6.2, 4.4, 7.2);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.4, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.35;
controls.minDistance = 3;
controls.maxDistance = 16;
controls.maxPolarAngle = Math.PI * 0.6;
controls.update();

const timer = new THREE.Timer();
timer.connect(document);

/* ------------------------------------------------------------------ */
/*  garden · pond                                                     */
/* ------------------------------------------------------------------ */
const garden = createGarden(scene, renderer);

const water = new WaterPond({
  width: garden.POND.w,
  depth: garden.POND.d,
  center: new THREE.Vector3(0, -0.16, 0),
});
scene.add(water.mesh);
water.stir(-1.4, 0.6, 0.9);
water.stir(1.1, -0.8, 0.7);

/* ------------------------------------------------------------------ */
/*  pointer interaction: stir the pond                                */
/* ------------------------------------------------------------------ */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const waterPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, water.center.y, 0),
);
const stirPoint = new THREE.Vector3();
const stirLast = new THREE.Vector3();
let stirring = false;

function setPointer(event) {
  pointer.x = (event.clientX / innerWidth) * 2 - 1;
  pointer.y = -(event.clientY / innerHeight) * 2 + 1;
}

function waterPointAt() {
  raycaster.setFromCamera(pointer, camera);
  const p = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(waterPlane, p)) return null;
  return water.heightAt(p.x, p.z) === null ? null : p;
}

renderer.domElement.addEventListener('pointerdown', (event) => {
  setPointer(event);
  const p = waterPointAt();
  if (!p) return;
  stirring = true;
  stirLast.copy(p);
  water.stir(p.x, p.z, 1.6);
  controls.enabled = false;
  renderer.domElement.setPointerCapture(event.pointerId);
  renderer.domElement.style.cursor = 'grabbing';
});

renderer.domElement.addEventListener('pointermove', (event) => {
  setPointer(event);
  if (!stirring) return;
  const p = waterPointAt();
  if (!p) return;
  const speed = p.distanceTo(stirLast);
  const steps = Math.min(6, 1 + Math.floor(speed / 0.05));
  for (let i = 1; i <= steps; i++) {
    stirPoint.copy(stirLast).lerp(p, i / steps);
    water.stir(stirPoint.x, stirPoint.z, 0.5 + Math.min(1.2, speed * 1.5));
  }
  stirLast.copy(p);
});

function endStir() {
  stirring = false;
  controls.enabled = true;
  renderer.domElement.style.cursor = 'grab';
}
renderer.domElement.addEventListener('pointerup', endStir);
renderer.domElement.addEventListener('pointercancel', endStir);
renderer.domElement.style.cursor = 'grab';

const calm = () => water.reset();
addEventListener('keydown', (e) => { if (e.key === 'r' || e.key === 'R') calm(); });
document.getElementById('reset').addEventListener('click', calm);

/* ------------------------------------------------------------------ */
/*  animate                                                           */
/* ------------------------------------------------------------------ */
let frames = 0;
function animate() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 1 / 30);
  const t = timer.getElapsed();

  water.update(dt);
  garden.update(t, dt, water);

  controls.update();
  renderer.render(scene, camera);

  frames++;
  if (frames === 2) {
    window.__ready = true;
    window.__stats = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    const el = document.getElementById('loading');
    if (el) { el.classList.add('gone'); setTimeout(() => el.remove(), 900); }
  }
}
renderer.setAnimationLoop(animate);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});