import * as THREE from 'three';
import { canvasTex, fbm, makeRng } from './util.js';
import { buildTerrain } from './terrain.js';
import { buildTrees, TREE_LAYOUT } from './flora.js';
import { buildStructures } from './structures.js';
import { buildPond } from './pond.js';
import { buildPetals } from './petals.js';
import { buildPagoda } from './pagoda.js';

export const WATER_LEVEL = -0.16;

export function createGarden(scene, renderer) {
  const { rand, rr } = makeRng(13579);

  /* ---------------- pond outline ---------------- */
  const RX = 4.6, RZ = 3.1;
  const boundary = (th) => {
    const wob = 1
      + Math.sin(th * 3 + 1.7) * 0.07
      + Math.sin(th * 5 - 0.6) * 0.045
      + Math.sin(th * 2 + 4.1) * 0.08;
    const kidney = 1 - Math.pow(Math.max(0, Math.sin(th - 0.6)), 4) * 0.16;
    return new THREE.Vector2(Math.cos(th) * RX * wob * kidney, Math.sin(th) * RZ * wob * kidney);
  };
  const isInsidePond = (x, z, margin = 0) => {
    const th = Math.atan2(z, x);
    const b = boundary(th);
    return Math.hypot(x, z) <= Math.hypot(b.x, b.y) - margin;
  };

  /* ---------------- path ---------------- */
  const pathCurve = new THREE.CatmullRomCurve3([
    [-0.8, 13.5], [1.8, 10.5], [4.2, 8.0], [5.9, 5.2], [6.4, 2.2],
    [6.0, -0.8], [4.9, -3.6], [3.3, -5.8], [1.7, -7.2], [0.4, -7.9],
  ].map(([x, z]) => new THREE.Vector3(x, 0, z)));

  /* ---------------- sky, sun, clouds, stars ---------------- */
  const cTop = new THREE.Color(0x3b4374), cMid = new THREE.Color(0xa08cc0);
  const cHor = new THREE.Color(0xffd2bd), cBot = new THREE.Color(0x463650);
  function makeSkyMesh(radius) {
    const geo = new THREE.SphereGeometry(radius, 64, 40);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();
    const sm = THREE.MathUtils.smoothstep;
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getY(i) / radius;
      if (h < 0) tmp.copy(cHor).lerp(cBot, sm(-h, 0, 0.45));
      else { tmp.copy(cHor).lerp(cMid, sm(h, 0.02, 0.32)).lerp(cTop, sm(h, 0.28, 0.85)); }
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
    }));
  }
  scene.add(makeSkyMesh(600));

  const sunDir = new THREE.Vector3(-0.55, 0.28, -0.72).normalize();

  /* image-based lighting from the sky */
  {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(makeSkyMesh(60));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(4.5, 24), new THREE.MeshBasicMaterial({ color: 0xffe2c4 }));
    disc.position.copy(sunDir).multiplyScalar(50);
    disc.lookAt(0, 0, 0);
    envScene.add(disc);
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.5;
    pmrem.dispose();
  }

  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,238,222,0.5)');
    grad.addColorStop(0.65, 'rgba(255,220,210,0.12)');
    grad.addColorStop(1, 'rgba(255,220,210,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  const sun = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd8b8, transparent: true, opacity: 0.9,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  sun.position.copy(sunDir).multiplyScalar(500);
  sun.scale.setScalar(90);
  scene.add(sun);
  const sunCore = new THREE.Sprite(sun.material.clone());
  sunCore.material.opacity = 0.95;
  sunCore.scale.setScalar(30);
  sunCore.position.copy(sun.position);
  scene.add(sunCore);

  /* soft layered clouds */
  {
    const cloudTex = (() => {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 256;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(512, 256);
      for (let y = 0; y < 256; y++) for (let x = 0; x < 512; x++) {
        const edge = 1 - Math.pow(Math.abs(y / 255 - 0.5) * 2, 2);
        const n = fbm(x * 0.008 + 5, y * 0.016 + 9, 5) * edge;
        const v = THREE.MathUtils.smoothstep(n, 0.32, 0.62);
        const i = (y * 512 + x) * 4;
        img.data[i] = 255; img.data[i + 1] = 246; img.data[i + 2] = 240;
        img.data[i + 3] = Math.floor(v * 210);
      }
      ctx.putImageData(img, 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    for (let i = 0; i < 22; i++) {
      const warm = rand() < 0.45;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: cloudTex, color: warm ? 0xffd9c4 : 0xcfc4e8, transparent: true,
        opacity: rr(0.16, 0.38), depthWrite: false, fog: false,
      }));
      const az = rr(0, Math.PI * 2), el = rr(0.04, 0.5);
      const r = rr(380, 480);
      sp.position.set(Math.cos(az) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(az) * Math.cos(el) * r);
      sp.scale.set(rr(120, 260), rr(45, 90), 1);
      scene.add(sp);
    }
  }

  /* stars */
  {
    const n = 380;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rr(-1, 1), rr(0.2, 1), rr(-1, 1)).normalize().multiplyScalar(rr(520, 580));
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xfff0fa, size: 1.4, transparent: true, opacity: 0.6,
      depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    })));
  }

  /* ---------------- lights ---------------- */
  scene.add(new THREE.HemisphereLight(0xc8d4ff, 0x5a4a3a, 0.7));
  const key = new THREE.DirectionalLight(0xffd2a8, 3.4);
  key.position.copy(sunDir).multiplyScalar(60);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.camera.left = -14; key.shadow.camera.right = 14;
  key.shadow.camera.top = 14; key.shadow.camera.bottom = -14;
  key.shadow.camera.near = 10; key.shadow.camera.far = 130;
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.015;
  scene.add(key);
  key.target.position.set(0, 0, 0);
  scene.add(key.target);
  const rim = new THREE.DirectionalLight(0xc2b0ff, 0.35);
  rim.position.set(20, 25, 30);
  scene.add(rim);

  /* ---------------- world ---------------- */
  const terrain = buildTerrain(scene, { trees: TREE_LAYOUT, isInsidePond, pathCurve });
  buildTrees(scene, { heightAt: terrain.heightAt });
  buildPagoda(scene, { heightAt: terrain.heightAt, x: -6.4, z: 0.8, rotation: 1.1, scale: 1.7 });
  const structures = buildStructures(scene, { heightAt: terrain.heightAt, waterLevelAt: () => WATER_LEVEL });
  const pond = buildPond(scene, { boundary, heightAt: terrain.heightAt, waterLevel: WATER_LEVEL });
  const petals = buildPetals(scene, { boundary, heightAt: terrain.heightAt });

  return {
    boundary,
    isInsidePond,
    POND: { RX, RZ },
    update(t, dt, water) {
      terrain.update(t, dt);
      structures.update(t, dt, water);
      pond.update(t, dt, water);
      petals.update(t, dt, water);
    },
  };
}