import * as THREE from 'three';
import { makeRng, fbm, canvasTex, normalMapFromHeight, heightCanvas, mergeGeometries, addMesh } from './util.js';

const TERRAIN_SIZE = 400;
const GRASS_COUNT = 120000;
const GRASS_RADIUS = 26;

export function buildTerrain(scene, { trees, isInsidePond, pathCurve }) {
  const group = new THREE.Group();
  scene.add(group);
  const { rand, rr } = makeRng(1234501);

  /* ---------------------------------------------------------------- */
  /*  height field                                                     */
  /* ---------------------------------------------------------------- */
  function heightAt(x, z) {
    const d = Math.hypot(x, z);
    const flat = THREE.MathUtils.smoothstep(d, 13, 34);
    const rolling = (fbm(x * 0.012 + 7.3, z * 0.012 + 2.1, 4) - 0.5) * 3.2
                  + (fbm(x * 0.004, z * 0.004, 3) - 0.5) * 7.0;
    const detail = (fbm(x * 0.09, z * 0.09, 3) - 0.5) * 0.25;
    return rolling * flat + detail * flat;
  }

  const SEG = 220;
  const terrainGeo = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, SEG, SEG);
  terrainGeo.rotateX(-Math.PI / 2);
  {
    const p = terrainGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      p.setY(i, heightAt(p.getX(i), p.getZ(i)));
    }
    terrainGeo.computeVertexNormals();
  }

  /* layered ground colors: grass, dry grass, moss, soil, darkening near trees */
  {
    const p = terrainGeo.attributes.position;
    const nrm = terrainGeo.attributes.normal;
    const colors = new Float32Array(p.count * 3);
    const cGrass = new THREE.Color(0x728a58);
    const cDry = new THREE.Color(0x9c9466);
    const cMoss = new THREE.Color(0x53683f);
    const cSoil = new THREE.Color(0x5e4c3e);
    const tmp = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const n1 = fbm(x * 0.07 + 3, z * 0.07, 4);
      const n2 = fbm(x * 0.21 + 40, z * 0.21, 3);
      tmp.copy(cGrass).lerp(cDry, THREE.MathUtils.smoothstep(n1, 0.45, 0.75));
      tmp.lerp(cMoss, THREE.MathUtils.smoothstep(n2, 0.5, 0.8) * 0.75);
      let treeDark = 0;
      for (const tr of trees) {
        const d = Math.hypot(x - tr.x, z - tr.z);
        treeDark = Math.max(treeDark, THREE.MathUtils.smoothstep(d, 5.5, 1.5));
      }
      tmp.lerp(cSoil, treeDark * 0.5);
      const slope = 1 - nrm.getY(i);
      tmp.multiplyScalar(1 - slope * 1.6);
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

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
  groundNormal.repeat.set(80, 80);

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
  }, { repeat: [90, 90] });

  const ground = new THREE.Mesh(terrainGeo, new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundDetail,
    normalMap: groundNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 1,
  }));
  ground.receiveShadow = true;
  group.add(ground);

  /* distant hills + treeline for depth */
  function hillBand(radius, baseH, varH, colorBottom, colorTop, seed) {
    const segs = 200;
    const pos = [], col = [], idx = [];
    const cb = new THREE.Color(colorBottom), ct = new THREE.Color(colorTop);
    const tops = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      tops.push(baseH + fbm(Math.cos(a) * 2.4 + seed, Math.sin(a) * 2.4 + seed * 1.7, 4) * varH);
    }
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
      pos.push(x, -4, z, x, tops[i], z);
      col.push(cb.r, cb.g, cb.b, ct.r, ct.g, ct.b);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true }));
  }
  group.add(hillBand(190, 2, 24, 0x8a7080, 0x6b5470, 3.7));
  group.add(hillBand(120, 0, 12, 0x6b5570, 0x4a3a55, 9.2));

  /* ---------------------------------------------------------------- */
  /*  instanced grass                                                  */
  /* ---------------------------------------------------------------- */
  const grassUniforms = { uTime: { value: 0 } };
  {
    const rows = [0, 0.33, 0.66, 1];
    const widths = [0.5, 0.34, 0.18, 0.0];
    const bend = [0, 0.06, 0.18, 0.34];
    const pos = [], col = [], idx = [];
    for (let i = 0; i < 4; i++) {
      const y = rows[i], w = widths[i], bx = bend[i];
      pos.push(bx - w, y, 0, bx + w, y, 0);
      const shade = 0.35 + y * 0.65;
      col.push(shade, shade, shade, shade, shade, shade);
    }
    for (let i = 0; i < 3; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const bladeGeo = new THREE.BufferGeometry();
    bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bladeGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    bladeGeo.setIndex(idx);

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
    while (placed < GRASS_COUNT && guard < GRASS_COUNT * 4) {
      guard++;
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * GRASS_RADIUS;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (isInsidePond(x, z, 0.35)) continue;
      if (pathCurve && distanceToCurve(pathCurve, x, z) < 0.4) continue;
      const density = 1 - THREE.MathUtils.smoothstep(r, 8, GRASS_RADIUS);
      if (rand() > 0.25 + density * 0.75) continue;
      let treeBoost = 0;
      for (const tr of trees) {
        const d = Math.hypot(x - tr.x, z - tr.z);
        treeBoost = Math.max(treeBoost, THREE.MathUtils.smoothstep(d, 4, 0.8));
      }
      if (rand() < treeBoost * 0.55) { /* extra chance near trunks */ } else if (rand() < treeBoost * 0.2) continue;
      dummy.position.set(x, heightAt(x, z) - 0.01, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, rr(-0.12, 0.12));
      const h = rr(0.08, 0.25) * (1 + treeBoost * 0.3);
      dummy.scale.set(rr(0.06, 0.12), h, rr(0.6, 1.4));
      dummy.updateMatrix();
      grass.setMatrixAt(placed, dummy.matrix);
      c.setHSL(rr(0.2, 0.27), rr(0.3, 0.48), rr(0.35, 0.55));
      grass.setColorAt(placed, c);
      placed++;
    }
    grass.count = placed;
    grass.instanceColor.needsUpdate = true;
    grass.receiveShadow = true;
    grass.castShadow = false;
    grass.frustumCulled = false;
    group.add(grass);
  }

  /* ---------------------------------------------------------------- */
  /*  winding path of irregular stepping stones                        */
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
    const count = Math.floor(len / 0.42);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const p = pathCurve.getPoint(t);
      const tan = pathCurve.getTangent(t);
      const side = new THREE.Vector3(-tan.z, 0, tan.x).multiplyScalar(rr(-0.12, 0.12));
      const r = rr(0.14, 0.27);
      const m = addMesh(group, stoneGeos[Math.floor(rand() * stoneGeos.length)], stoneMat,
        p.x + side.x, heightAt(p.x, p.z) + 0.015, p.z + side.z, { cast: false });
      m.scale.set(r * rr(0.8, 1.25), rr(0.05, 0.09), r * rr(0.7, 1.1));
      m.rotation.y = Math.atan2(tan.x, tan.z) + rr(-0.2, 0.2);
    }
    // moss in the gaps
    const mossGeo = new THREE.SphereGeometry(1, 8, 6);
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4f6339, roughness: 1, flatShading: true });
    for (let i = 0; i < 160; i++) {
      const t = rand();
      const p = pathCurve.getPoint(t);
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
    const count = 900;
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
    for (let i = 0; i < 6; i++) {
      const a = rr(0, Math.PI * 2);
      let x = Math.cos(a), z = Math.sin(a);
      const k = 1.0;
      while (!isInsidePond(x * k, z * k, -0.2) && k < 8) { x += Math.cos(a) * 0.2; z += Math.sin(a) * 0.2; }
      clusterCenters.push([x, z, rr(0.5, 1.2)]);
    }
    for (let i = 0; i < count; i++) {
      const [cx, cz, cr] = clusterCenters[Math.floor(rand() * clusterCenters.length)];
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * cr;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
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

/* distance from a point to a curve, sampled */
function distanceToCurve(curve, x, z) {
  const samples = curve._samples || (curve._samples = curve.getPoints(120));
  let best = Infinity;
  for (const p of samples) best = Math.min(best, Math.hypot(p.x - x, p.z - z));
  return best;
}