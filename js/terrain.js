import * as THREE from 'three';
import { makeRng, fbm, canvasTex, normalMapFromHeight, heightCanvas, addMesh } from './util.js';

export const WATER_LEVEL = -0.12;
const TERRAIN_RADIUS = 320;
const GRASS_COUNT = 120000;
const GRASS_RADIUS = 26;

export function buildTerrain(scene, { trees, pondSDF, pathCurve }) {
  const { rand, rr } = makeRng(1234501);
  const group = new THREE.Group();
  scene.add(group);

  /* ---------------------------------------------------------------- */
  /*  height field: base noise blended with the pond bank profile      */
  /* ---------------------------------------------------------------- */
  function baseNoise(x, z) {
    const d = Math.hypot(x, z);
    const flat = THREE.MathUtils.smoothstep(d, 13, 34);
    const rolling = (fbm(x * 0.012 + 7.3, z * 0.012 + 2.1, 4) - 0.5) * 3.2
                  + (fbm(x * 0.004, z * 0.004, 3) - 0.5) * 7.0;
    const detail = (fbm(x * 0.09, z * 0.09, 3) - 0.5) * 0.25;
    return rolling * flat + detail * flat;
  }
  function bankProfile(sdf) {
    if (sdf >= 0) return 0;
    const inner = -sdf;
    if (inner < 0.3) return THREE.MathUtils.lerp(0, -0.25, inner / 0.3);
    const depth = THREE.MathUtils.smoothstep(inner, 0.3, 1.6);
    return -0.25 - depth * 0.87;
  }
  function heightAt(x, z) {
    const sdf = pondSDF(x, z);
    const w = 1 - THREE.MathUtils.smoothstep(sdf, 0, 1.5);
    return baseNoise(x, z) * (1 - w) + bankProfile(sdf) * w;
  }

  /* ---------------------------------------------------------------- */
  /*  radial graded terrain mesh (dense near the pond, coarse far)     */
  /* ---------------------------------------------------------------- */
  const radii = [0];
  {
    let r = 0;
    while (r < 22) { r += 0.18 + r * 0.012; radii.push(r); }
    while (r < TERRAIN_RADIUS) { r *= 1.035; radii.push(r); }
  }
  const SEG = 256;
  const pos = [], col = [], uv = [], idx = [];
  const cGrass = new THREE.Color(0x728a58), cDry = new THREE.Color(0x9c9466);
  const cMoss = new THREE.Color(0x53683f), cSoil = new THREE.Color(0x5e4c3e);
  const cMud = new THREE.Color(0x3b3026), cSilt = new THREE.Color(0x2c3a30);
  const tmp = new THREE.Color();

  function slopeAt(x, z) {
    const e = 0.35;
    const dx = heightAt(x + e, z) - heightAt(x - e, z);
    const dz = heightAt(x, z + e) - heightAt(x, z - e);
    return Math.min(1, Math.hypot(dx, dz) / (2 * e));
  }
  function groundColor(x, z, slope, out) {
    const n1 = fbm(x * 0.07 + 3, z * 0.07, 4);
    const n2 = fbm(x * 0.21 + 40, z * 0.21, 3);
    out.copy(cGrass).lerp(cDry, THREE.MathUtils.smoothstep(n1, 0.45, 0.75));
    out.lerp(cMoss, THREE.MathUtils.smoothstep(n2, 0.5, 0.8) * 0.75);
    let treeDark = 0;
    for (const tr of trees) {
      const d = Math.hypot(x - tr.x, z - tr.z);
      treeDark = Math.max(treeDark, THREE.MathUtils.smoothstep(d, 5.5, 1.5));
    }
    out.lerp(cSoil, treeDark * 0.5);
    const sdf = pondSDF(x, z);
    if (sdf < 0.5) {
      const wet = 1 - THREE.MathUtils.smoothstep(sdf, -0.05, 0.5);
      out.lerp(cMud, wet * 0.9);
      const depth = THREE.MathUtils.smoothstep(-sdf, 0.3, 1.4);
      out.lerp(cSilt, depth * 0.85);
    }
    out.multiplyScalar(1 - slope * 1.5);
  }

  let vi = 0;
  const ringStart = [];
  for (let ri = 0; ri < radii.length; ri++) {
    const r = radii[ri];
    ringStart.push(vi);
    const nSeg = ri === 0 ? 1 : SEG + 1;
    for (let s = 0; s < nSeg; s++) {
      const a = (s / SEG) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = heightAt(x, z);
      pos.push(x, y, z);
      groundColor(x, z, slopeAt(x, z), tmp);
      col.push(tmp.r, tmp.g, tmp.b);
      uv.push(x * 0.12, z * 0.12);
      vi++;
    }
  }
  // center fan
  for (let s = 0; s < SEG; s++) {
    idx.push(0, 1 + ((s + 1) % SEG), 1 + s);
  }
  // ring quads
  for (let ri = 1; ri < radii.length - 1; ri++) {
    const a0 = ringStart[ri], b0 = ringStart[ri + 1];
    for (let s = 0; s < SEG; s++) {
      const a = a0 + s, b = b0 + s;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const terrainGeo = new THREE.BufferGeometry();
  terrainGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  terrainGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  terrainGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  terrainGeo.setIndex(idx);
  terrainGeo.computeVertexNormals();

  /* detail maps */
  const groundHeight = heightCanvas(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = 128 + (fbm(x * 0.12, y * 0.12, 4) - 0.5) * 90 + (fbm(x * 0.6, y * 0.6, 2) - 0.5) * 40;
      const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
  const groundNormal = normalMapFromHeight(groundHeight, 1.6);
  groundNormal.repeat.set(1, 1);

  const groundDetail = canvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#d6d4c8'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 16000; i++) {
      const v = Math.floor(rr(150, 235));
      ctx.fillStyle = `rgba(${v},${v},${Math.floor(v * 0.9)},${rr(0.15, 0.45)})`;
      ctx.fillRect(rand() * s, rand() * s, rr(1, 3), rr(2, 6));
    }
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(70,80,50,${rr(0.1, 0.3)})`;
      ctx.beginPath();
      ctx.ellipse(rand() * s, rand() * s, rr(2, 10), rr(1, 4), rand() * 3, 0, 6.3);
      ctx.fill();
    }
  });

  const ground = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundDetail,
    normalMap: groundNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 1,
  }));
  ground.receiveShadow = true;
  ground.name = 'terrain';
  group.add(ground);

  /* ---------------------------------------------------------------- */
  /*  layered hills with ridge noise + aerial perspective              */
  /* ---------------------------------------------------------------- */
  function hillBand(radius, baseH, varH, colorBottom, colorTop, seed) {
    const segs = 220;
    const posH = [], colH = [], idxH = [];
    const cb = new THREE.Color(colorBottom), ct = new THREE.Color(colorTop);
    const horizon = new THREE.Color(0xe8bfca);
    const tops = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ridge = 1 - Math.abs(2 * fbm(Math.cos(a) * 2.4 + seed, Math.sin(a) * 2.4 + seed * 1.7, 5) - 1);
      tops.push(baseH + ridge * varH + fbm(Math.cos(a) * 8 + seed, Math.sin(a) * 8, 3) * varH * 0.18);
    }
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      posH.push(x, -4, z, x, tops[i], z);
      const cBot = cb.clone().lerp(horizon, 0.45);
      const cTop = ct.clone().lerp(horizon, 0.3);
      colH.push(cBot.r, cBot.g, cBot.b, cTop.r, cTop.g, cTop.b);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      idxH.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(posH, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colH, 3));
    g.setIndex(idxH);
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true }));
  }
  group.add(hillBand(210, 2, 26, 0x8a7080, 0x6b5470, 3.7));
  group.add(hillBand(130, 0, 13, 0x6b5570, 0x4a3a55, 9.2));

  /* ---------------------------------------------------------------- */
  /*  instanced grass: curved tapered ribbons in clumps                */
  /* ---------------------------------------------------------------- */
  const grassUniforms = { uTime: { value: 0 } };
  {
    const rows = 5;
    const posB = [], colB = [], idxB = [];
    for (let i = 0; i < rows; i++) {
      const t = i / (rows - 1);
      const w = 0.5 * (1 - t) + 0.012;
      const bend = t * t * 0.45;
      posB.push(-w, t, bend, w, t, bend);
      const shade = 0.3 + t * 0.7;
      colB.push(shade, shade, shade, shade, shade, shade);
    }
    for (let i = 0; i < rows - 1; i++) {
      const a = i * 2;
      idxB.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(posB, 3));
    bladeGeo.setAttribute('color', new THREE.Float32BufferAttribute(colB, 3));
    bladeGeo.setIndex(idxB);
    bladeGeo.computeVertexNormals();

    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true, side: THREE.DoubleSide, roughness: 1,
    });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = grassUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 iPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float sway = sin(uTime * 1.7 + iPos.x * 0.45 + iPos.z * 0.3) * 0.6
                     + sin(uTime * 2.9 + iPos.z * 0.9 + iPos.x * 0.2) * 0.25;
          float bendF = position.y * position.y;
          transformed.x += sway * 0.14 * bendF;
          transformed.z += sway * 0.07 * bendF;`);
    };

    const grass = new THREE.InstancedMesh(bladeGeo, grassMat, GRASS_COUNT);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    let placed = 0, guard = 0;
    while (placed < GRASS_COUNT && guard < GRASS_COUNT * 6) {
      guard++;
      const ca = rand() * Math.PI * 2;
      const cr = Math.sqrt(rand()) * GRASS_RADIUS;
      const cx = Math.cos(ca) * cr, cz = Math.sin(ca) * cr;
      if (pondSDF(cx, cz) < 0.15) continue;
      if (pathCurve && distanceToCurve(pathCurve, cx, cz) < 0.35) continue;
      const density = 1 - THREE.MathUtils.smoothstep(cr, 8, GRASS_RADIUS);
      if (rand() > 0.2 + density * 0.8) continue;
      let treeBoost = 0;
      for (const tr of trees) {
        const d = Math.hypot(cx - tr.x, cz - tr.z);
        treeBoost = Math.max(treeBoost, THREE.MathUtils.smoothstep(d, 4, 0.8));
      }
      if (treeBoost > 0.4 && rand() < 0.4) continue; // thin out near trunks
      const nBlades = 4 + Math.floor(rand() * 8);
      for (let b = 0; b < nBlades && placed < GRASS_COUNT; b++) {
        const x = cx + rr(-0.09, 0.09), z = cz + rr(-0.09, 0.09);
        dummy.position.set(x, heightAt(x, z), z);
        dummy.rotation.set(0, rand() * Math.PI * 2, rr(-0.15, 0.15));
        dummy.scale.set(rr(0.008, 0.014), rr(0.10, 0.25), rr(0.8, 1.3));
        dummy.updateMatrix();
        grass.setMatrixAt(placed, dummy.matrix);
        c.setHSL(rr(0.2, 0.27), rr(0.3, 0.48), rr(0.35, 0.55));
        grass.setColorAt(placed, c);
        placed++;
      }
    }
    grass.name = 'grass';
    grass.count = placed;
    grass.instanceColor.needsUpdate = true;
    grass.receiveShadow = true;
    grass.castShadow = false;
    grass.frustumCulled = false;
    group.add(grass);
  }

  /* clover + tiny wildflowers */
  {
    const cloverGeo = (() => {
      const posC = [], idxC = [];
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        const cxp = Math.cos(a) * 0.35, cyp = Math.sin(a) * 0.35;
        const base = posC.length / 3;
        for (let i = 0; i <= 4; i++) {
          const t = i / 4;
          posC.push(cxp + Math.cos(t * Math.PI) * 0.22, cyp + Math.sin(t * Math.PI) * 0.22, 0);
        }
        for (let i = 0; i < 4; i++) idxC.push(base, base + i, base + i + 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(posC, 3));
      g.setIndex(idxC);
      g.computeVertexNormals();
      return g;
    })();
    const clover = new THREE.InstancedMesh(cloverGeo, new THREE.MeshStandardMaterial({
      color: 0x5f7d43, roughness: 1, side: THREE.DoubleSide,
    }), 3000);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 3000; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 18;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      dummy.position.set(x, heightAt(x, z) + 0.015, z);
      dummy.rotation.set(-Math.PI / 2 + rr(-0.2, 0.2), 0, rr(0, 6.28));
      dummy.scale.setScalar(rr(0.02, 0.05));
      dummy.updateMatrix();
      clover.setMatrixAt(i, dummy.matrix);
    }
    clover.receiveShadow = true;
    clover.frustumCulled = false;
    group.add(clover);

    const flowerGeo = new THREE.IcosahedronGeometry(0.012, 0);
    const wild = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), 1500);
    const c = new THREE.Color();
    for (let i = 0; i < 1500; i++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 16;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      dummy.position.set(x, heightAt(x, z) + rr(0.02, 0.06), z);
      dummy.rotation.set(rr(0, 3), rr(0, 3), rr(0, 3));
      dummy.scale.setScalar(rr(0.6, 1.5));
      dummy.updateMatrix();
      wild.setMatrixAt(i, dummy.matrix);
      c.setHex(rand() < 0.5 ? 0xfff2d9 : 0xffd9e8);
      wild.setColorAt(i, c);
    }
    wild.instanceColor.needsUpdate = true;
    wild.frustumCulled = false;
    group.add(wild);
  }

  /* ---------------------------------------------------------------- */
  /*  stepping-stone path                                              */
  /* ---------------------------------------------------------------- */
  {
    const stoneGeos = [];
    for (let v = 0; v < 3; v++) {
      const g = new THREE.CylinderGeometry(1, 1.08, 1, 9, 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const n = fbm(x * 2 + v * 9, z * 2, 3) - 0.5;
        p.setX(i, x * (1 + n * 0.5));
        p.setZ(i, z * (1 + n * 0.5));
        p.setY(i, y + n * 0.25);
      }
      g.computeVertexNormals();
      stoneGeos.push(g);
    }
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8f8c86, roughness: 0.95, flatShading: true });
    const len = pathCurve.getLength();
    let dist = 0.3;
    while (dist < len - 0.3) {
      const t = dist / len;
      const p = pathCurve.getPoint(t);
      const tan = pathCurve.getTangent(t);
      const side = new THREE.Vector3(-tan.z, 0, tan.x).multiplyScalar(rr(-0.16, 0.16));
      const px = p.x + side.x, pz = p.z + side.z;
      if (pondSDF(px, pz) >= 1.2) {
        const r = rr(0.15, 0.3);
        const m = addMesh(group, stoneGeos[Math.floor(rand() * stoneGeos.length)], stoneMat,
          px, heightAt(px, pz) + 0.012, pz, { cast: false });
        m.scale.set(r * rr(0.8, 1.25), rr(0.05, 0.09), r * rr(0.7, 1.1));
        m.rotation.y = Math.atan2(tan.x, tan.z) + rr(-0.2, 0.2);
      }
      dist += rr(0.5, 0.72);
    }
    const mossGeo = new THREE.SphereGeometry(1, 8, 6);
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4f6339, roughness: 1, flatShading: true });
    for (let i = 0; i < 160; i++) {
      const t = rand();
      const p = pathCurve.getPoint(t);
      if (pondSDF(p.x, p.z) < 1.2) continue;
      const m = addMesh(group, mossGeo, mossMat,
        p.x + rr(-0.35, 0.35), heightAt(p.x, p.z) + 0.01, p.z + rr(-0.35, 0.35), { cast: false });
      m.scale.set(rr(0.05, 0.14), rr(0.012, 0.03), rr(0.05, 0.12));
    }
  }

  /* ---------------------------------------------------------------- */
  /*  fallen petal drifts                                              */
  /* ---------------------------------------------------------------- */
  {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.5);
    shape.bezierCurveTo(0.35, 0.28, 0.3, -0.28, 0, -0.5);
    shape.bezierCurveTo(-0.3, -0.28, -0.35, 0.28, 0, 0.5);
    const petalGeo = new THREE.ShapeGeometry(shape, 4);
    petalGeo.scale(0.022, 0.022, 0.022);
    const palette = [0xffd1dc, 0xffb7c5, 0xff9fbb, 0xf78fb3, 0xffe3ea];
    const count = 1200;
    const inst = new THREE.InstancedMesh(petalGeo, new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide,
    }), count);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    const clusterCenters = [];
    for (const tr of trees) clusterCenters.push([tr.x + rr(-1, 1), tr.z + rr(-1, 1), rr(1.5, 3.2)]);
    for (let i = 0; i < 5; i++) {
      const t = rr(0.1, 0.9);
      const p = pathCurve.getPoint(t);
      clusterCenters.push([p.x + rr(-0.4, 0.4), p.z + rr(-0.4, 0.4), rr(0.6, 1.4)]);
    }
    for (let i = 0; i < 8; i++) {
      const a = rr(0, Math.PI * 2);
      let f = 1.1;
      while (pondSDF(Math.cos(a) * f, Math.sin(a) * f) < 0.1 && f < 9) f += 0.2;
      clusterCenters.push([Math.cos(a) * f, Math.sin(a) * f, rr(0.5, 1.2)]);
    }
    for (let i = 0; i < count; i++) {
      const [cxp, czp, cr] = clusterCenters[Math.floor(rand() * clusterCenters.length)];
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * cr;
      const x = cxp + Math.cos(a) * r, z = czp + Math.sin(a) * r;
      dummy.position.set(x, heightAt(x, z) + 0.012, z);
      dummy.rotation.set(-Math.PI / 2 + rr(-0.15, 0.15), 0, rr(0, 6.28));
      dummy.scale.setScalar(rr(0.8, 1.6));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      c.setHex(palette[Math.floor(rand() * palette.length)]).offsetHSL(0, 0, rr(-0.04, 0.05));
      inst.setColorAt(i, c);
    }
    inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    inst.frustumCulled = false;
    group.add(inst);
  }

  return {
    group,
    heightAt,
    update(t) {
      grassUniforms.uTime.value = t;
    },
  };
}

function distanceToCurve(curve, x, z) {
  const samples = curve._samples || (curve._samples = curve.getPoints(120));
  let best = Infinity;
  for (const p of samples) best = Math.min(best, Math.hypot(p.x - x, p.z - z));
  return best;
}