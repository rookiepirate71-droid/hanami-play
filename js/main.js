import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { WaterPond } from './water.js';
import { createGarden, WATER_LEVEL } from './garden.js';

/* ------------------------------------------------------------------ */
/*  renderer · scene · camera                                          */
/* ------------------------------------------------------------------ */
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xe8bfca, 0.0042);

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 1500);
camera.position.set(13, 8, 16);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, -1);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.25;
controls.minDistance = 5;
controls.maxDistance = 45;
controls.maxPolarAngle = Math.PI * 0.62;
controls.update();

const timer = new THREE.Timer();
timer.connect(document);

/* ------------------------------------------------------------------ */
/*  garden · pond                                                     */
/* ------------------------------------------------------------------ */
const garden = createGarden(scene, renderer);

const water = new WaterPond({
  boundary: garden.boundary,
  center: new THREE.Vector3(0, WATER_LEVEL, 0),
  simHalf: { x: 7.0, z: 5.0 },
});
scene.add(water.mesh);
scene.add(water.mesh2);
scene.add(water.foam);
water.stir(-1.6, 0.8, 0.9);
water.stir(1.4, -1.0, 0.7);

/* ------------------------------------------------------------------ */
/*  pointer interaction: stir the pond                                */
/* ------------------------------------------------------------------ */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const waterPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, WATER_LEVEL, 0),
);
const dragPlane = new THREE.Plane();
const dragPoint = new THREE.Vector3();
const cameraDir = new THREE.Vector3();
let grabbingWater = false;
let lastMoveTime = 0;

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
  if (!water.grabAt(p)) return;
  camera.getWorldDirection(cameraDir);
  dragPlane.setFromNormalAndCoplanarPoint(cameraDir.clone().negate(), p);
  dragPoint.copy(p);
  grabbingWater = true;
  lastMoveTime = event.timeStamp;
  controls.enabled = false;
  renderer.domElement.setPointerCapture(event.pointerId);
  renderer.domElement.style.cursor = 'grabbing';
});

renderer.domElement.addEventListener('pointermove', (event) => {
  setPointer(event);
  if (!grabbingWater) return;
  raycaster.setFromCamera(pointer, camera);
  if (!raycaster.ray.intersectPlane(dragPlane, dragPoint)) return;
  const dt = Math.min(0.05, Math.max(0.001, (event.timeStamp - lastMoveTime) / 1000));
  lastMoveTime = event.timeStamp;
  water.dragGrab(dragPoint.x, dragPoint.y, dragPoint.z, dt);
});

function endGrab() {
  if (grabbingWater) water.releaseGrab();
  grabbingWater = false;
  controls.enabled = true;
  renderer.domElement.style.cursor = 'grab';
}
renderer.domElement.addEventListener('pointerup', endGrab);
renderer.domElement.addEventListener('pointercancel', endGrab);
renderer.domElement.style.cursor = 'grab';

/* debug camera presets (keys 1-4) */
const VIEWS = {
  1: { pos: [13, 8, 16], target: [0, 1, -1] },
  2: { pos: [0, 18, 0.01], target: [0, 0, 0] },
  3: { pos: [-7.5, 3.2, 4.5], target: [-11, 4.2, 0] },
  4: { pos: [5.5, 3.0, -4.0], target: [0, 2.2, -8.4] },
};
addEventListener('keydown', (e) => {
  const view = VIEWS[e.key];
  if (!view) return;
  camera.position.set(...view.pos);
  controls.target.set(...view.target);
  controls.update();
});

const calm = () => water.reset();
addEventListener('keydown', (e) => { if (e.key === 'r' || e.key === 'R') calm(); });
document.getElementById('reset').addEventListener('click', calm);

/* ------------------------------------------------------------------ */
/*  animate                                                           */
/* ------------------------------------------------------------------ */
window.__debug = { scene, camera, renderer, controls, water, garden, raycaster, THREE };

let frames = 0;
function animate() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 1 / 30);
  const t = timer.getElapsed();

  water.update(dt, t);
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