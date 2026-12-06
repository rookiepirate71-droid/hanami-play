import * as THREE from 'three';
import { makeRng, canvasTex } from './util.js';

export function buildPetals(scene, { boundary, heightAt }) {
  const { rand, rr } = makeRng(31415);
  const group = new THREE.Group();
  scene.add(group);

  /* ---------------- one cupped, notched petal ---------------- */
  const petalGeo = (() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.55);
    shape.bezierCurveTo(0.45, -0.2, 0.4, 0.3, 0.13, 0.5);
    shape.lineTo(0, 0.4);          // heart notch
    shape.lineTo(-0.13, 0.5);
    shape.bezierCurveTo(-0.4, 0.3, -0.45, -0.2, 0, -0.55);
    const g = new THREE.ShapeGeometry(shape, 8);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      p.setZ(i, x * x * 0.9 + y * y * 0.15); // cupped + curled
      const k = 0.75 + 0.25 * Math.min(1, Math.hypot(x, y) / 0.5);
      col[i * 3] = k; col[i * 3 + 1] = k * 0.9; col[i * 3 + 2] = k * 0.95;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  })();

  const COUNT = 900;
  const palette = [0xfbe9ee, 0xf9dbe4, 0xf4b6c8, 0xf0a5bc, 0xfff2f5, 0xe07a9f];
  const inst = new THREE.InstancedMesh(petalGeo, new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide, vertexColors: true,
    emissive: 0x8a3a55, emissiveIntensity: 0.22,
  }), COUNT);
  const dummy = new THREE.Object3D();
  const c = new THREE.Color();
  const petals = [];
  function spawn(p, initial = false) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 18;
    p.x = Math.cos(a) * r;
    p.z = Math.sin(a) * r;
    p.y = initial ? rr(0.6, 9) : rr(6.5, 9.5);
    p.vy = -rr(0.4, 0.8);
    p.phase = rr(0, 6.28);
    p.freq = rr(0.6, 1.6);
    p.sway = rr(0.15, 0.5);
    p.rx = rr(-1, 1); p.ry = rr(-1, 1); p.rz = rr(-1, 1);
    p.spin = rr(-2.5, 2.5);
    p.life = 0;
    p.state = 'falling';
    p.size = rr(0.012, 0.022); // 1.2-2.2 cm
  }
  for (let i = 0; i < COUNT; i++) {
    const p = {};
    spawn(p, true);
    petals.push(p);
    c.setHex(palette[i % palette.length]).offsetHSL(0, 0, rr(-0.03, 0.04));
    inst.setColorAt(i, c);
  }
  inst.instanceColor.needsUpdate = true;
  inst.castShadow = false;
  inst.frustumCulled = false;
  group.add(inst);

  /* ---------------- dust motes / pollen ---------------- */
  const MOTES = 150;
  const moteData = [];
  let motePoints;
  {
    const glow = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 64;
      const g = cv.getContext('2d');
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,244,230,1)');
      grad.addColorStop(0.4, 'rgba(255,236,220,0.35)');
      grad.addColorStop(1, 'rgba(255,236,220,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    for (let i = 0; i < MOTES; i++) {
      moteData.push({
        x: rr(-14, 14), z: rr(-14, 14), y0: rr(0, 6),
        speed: rr(0.03, 0.1), phase: rr(0, 6.28), sway: rr(0.2, 0.8),
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
    motePoints = new THREE.Points(geo, new THREE.PointsMaterial({
      map: glow, color: 0xffe9d6, size: 0.06, transparent: true, opacity: 0.4,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
    motePoints.frustumCulled = false;
    group.add(motePoints);
  }

  /* ---------------- faint light shafts through the canopy ---------------- */
  {
    const shaftTex = canvasTex(64, (ctx, s) => {
      const g = ctx.createLinearGradient(0, 0, 0, s);
      g.addColorStop(0, 'rgba(255,236,214,0.55)');
      g.addColorStop(1, 'rgba(255,236,214,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      const g2 = ctx.createLinearGradient(0, 0, s, 0);
      g2.addColorStop(0, 'rgba(0,0,0,0)');
      g2.addColorStop(0.5, 'rgba(0,0,0,1)');
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'destination-in';
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, s, s);
    });
    const shaftMat = new THREE.MeshBasicMaterial({
      map: shaftTex, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    for (let i = 0; i < 5; i++) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(rr(1.5, 3.5), rr(8, 12)), shaftMat);
      shaft.position.set(rr(-10, 10), rr(4, 6), rr(-10, 10));
      shaft.rotation.set(0.35, rr(0, 6.28), 0.5);
      group.add(shaft);
    }
  }

  function update(t, dt, waterSim) {
    const windX = Math.sin(t * 0.23) * 0.35 + Math.sin(t * 0.71 + 1.3) * 0.15;
    const windZ = Math.cos(t * 0.19) * 0.3 + Math.sin(t * 0.53 + 2.1) * 0.12;

    for (let i = 0; i < COUNT; i++) {
      const p = petals[i];
      p.life += dt;

      if (p.state === 'falling') {
        const flutter = Math.sin(t * p.freq * 3 + p.phase);
        p.x += (windX + flutter * p.sway) * dt;
        p.z += (windZ + Math.cos(t * p.freq * 2.2 + p.phase) * p.sway) * dt;
        p.y += p.vy * dt;
        p.rx += p.spin * dt * 0.8;
        p.ry += p.spin * dt * 0.5;
        p.rz += p.spin * dt * 1.1;

        // land on the pond
        const wh = waterSim ? waterSim.heightAt(p.x, p.z) : null;
        if (wh !== null && p.y <= wh + 0.01) {
          p.y = wh + 0.008;
          p.state = 'water';
          p.life = 0;
          waterSim.stir(p.x, p.z, 0.5);
          p.rx = -Math.PI / 2;
          p.ry = 0;
          p.rz = rr(0, 6.28);
        } else if (p.y <= heightAt(p.x, p.z) + 0.01 && wh === null) {
          p.y = heightAt(p.x, p.z) + 0.01;
          p.state = 'ground';
          p.life = 0;
          p.rx = -Math.PI / 2;
          p.rz = rr(0, 6.28);
        }
      } else if (p.state === 'water') {
        const wh = waterSim ? waterSim.heightAt(p.x, p.z) : null;
        if (wh !== null) p.y = wh + 0.008;
        p.x += windX * dt * 0.15;
        p.z += windZ * dt * 0.15;
        p.rz += dt * 0.1;
        if (p.life > 10) spawn(p);
      } else {
        if (p.life > 4) spawn(p);
      }

      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.setScalar(p.size);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;

    const arr = motePoints.geometry.attributes.position.array;
    for (let i = 0; i < MOTES; i++) {
      const m = moteData[i];
      arr[i * 3] = m.x + Math.sin(t * 0.3 + m.phase) * m.sway;
      arr[i * 3 + 1] = ((m.y0 + t * m.speed) % 6) - 2;
      arr[i * 3 + 2] = m.z + Math.cos(t * 0.25 + m.phase) * m.sway;
    }
    motePoints.geometry.attributes.position.needsUpdate = true;
  }

  return { group, update };
}