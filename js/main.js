import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { WaterPond } from './water.js';
import { ClothLeaf } from './cloth.js';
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
/*  garden · pond · petal cloths                                       */
/* ------------------------------------------------------------------ */
const garden = createGarden(scene, renderer);

const water = new WaterPond({
  width: garden.POND.w,
  depth: garden.POND.d,
  center: new THREE.Vector3(0, -0.16, 0),
});
scene.add(water.mesh);
// a couple of idle ripples so the water never looks frozen
water.stir(-1.4, 0.6, 0.9);
water.stir(1.1, -0.8, 0.7);

const cloths = [
  new ClothLeaf({ pin: new THREE.Vector3(-2.3, 2.4, 0.6), width: 0.95, height: 0.8, color: 0xffb7c5 }),
  new ClothLeaf({ pin: new THREE.Vector3(2.2, 2.2, -1.2), width: 0.85, height: 0.72, color: 0xffd1dc }),
  new ClothLeaf({ pin: new THREE.Vector3(0.3, 2.6, 2.4), width: 1.05, height: 0.9, color: 0xf78fb3 }),
  new ClothLeaf({ pin: new THREE.Vector3(-3.4, 1.9, -1.5), width: 0.7, height: 0.6, color: 0xffe3ea }),
];
for (const c of cloths) scene.add(c.mesh);

/* ------------------------------------------------------------------ */
/*  pointer interaction: drag petals, stir the pond                   */
/* ------------------------------------------------------------------ */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const dragPlane = new THREE.Plane();
const dragPoint = new THREE.Vector3();
const waterPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, water.center.y, 0),
);
const stirPoint = new THREE.Vector3();
const stirLast = new THREE.Vector3();
const cameraDir = new THREE.Vector3();

let grabbed = null;
let stirring = false;
let pointerInside = false;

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
  pointerInside = true;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(cloths.map((c) => c.mesh), false);
  if (hits.length) {
    const cloth = hits[0].object.userData.cloth;
    cloth.startGrab(hits[0].point);
    camera.getWorldDirection(cameraDir);
    dragPlane.setFromNormalAndCoplanarPoint(cameraDir.clone().negate(), hits[0].point);
    dragPoint.copy(hits[0].point);
    grabbed = cloth;
    controls.enabled = false;
    renderer.domElement.setPointerCapture(event.pointerId);
    renderer.domElement.style.cursor = 'grabbing';
    return;
  }

  const p = waterPointAt();
  if (p) {
    stirring = true;
    stirLast.copy(p);
    water.stir(p.x, p.z, 1.6);
    controls.enabled = false;
    renderer.domElement.setPointerCapture(event.pointerId);
  }
});

renderer.domElement.addEventListener('pointermove', (event) => {
  setPointer(event);
  pointerInside = true;

  if (grabbed) {
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(dragPlane, dragPoint)) {
      // clamped to a comfortable reach around the original pin
    }
    return;
  }
  if (stirring) {
    const p = waterPointAt();
    if (p) {
      const speed = p.distanceTo(stirLast);
      const steps = Math.min(6, 1 + Math.floor(speed / 0.05));
      for (let i = 1; i <= steps; i++) {
        stirPoint.copy(stirLast).lerp(p, i / steps);
        water.stir(stirPoint.x, stirPoint.z, 0.5 + Math.min(1.2, speed * 1.5));
      }
      stirLast.copy(p);
    }
  }
});

function endInteraction() {
  if (grabbed) {
    grabbed.endGrab();
    grabbed = null;
  }
  stirring = false;
  controls.enabled = true;
  renderer.domElement.style.cursor = 'grab';
}
renderer.domElement.addEventListener('pointerup', endInteraction);
renderer.domElement.addEventListener('pointercancel', endInteraction);

renderer.domElement.addEventListener('pointerleave', () => { pointerInside = false; });
renderer.domElement.style.cursor = 'grab';

addEventListener('keydown', (e) => {
  if (e.key === 'r' || e.key === 'R') for (const c of cloths) c.reset();
});
document.getElementById('reset').addEventListener('click', () => {
  for (const c of cloths) c.reset();
});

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

  const env = {
    time: t,
    gravity: -5.5,
    wind: new THREE.Vector3(Math.sin(t * 0.4) * 0.12, 0, Math.cos(t * 0.33) * 0.12),
    waterSurfaceAt: (x, z) => water.heightAt(x, z),
    groundY: 0,
    onSplash: (x, z, s) => water.stir(x, z, s),
    substeps: 4,
    iterations: 6,
  };
  for (const c of cloths) {
    if (c.grab >= 0 && pointerInside) c.moveGrab(dragPoint, dt);
    c.step(dt, env);
  }

  controls.update();
  renderer.render(scene, camera);

  frames++;
  if (frames === 2) {
    window.__ready = true;
    window.__stats = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, cloths: cloths.length };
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