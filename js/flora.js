import * as THREE from 'three';
import { makeRng, fbm, canvasTex, normalMapFromHeight, heightCanvas, mergeGeometries, sweepTube } from './util.js';

export const TREE_LAYOUT = [
  { x: -7.5, z: -3.5, s: 1.4, kind: 'hero' },
  { x: 8.5, z: -5.5, s: 1.05, kind: 'normal' },
  { x: -8.5, z: 4.5, s: 0.9, kind: 'normal' },
  { x: 7.5, z: 5.0, s: 0.82, kind: 'weeping' },
  { x: 2.5, z: -11.0, s: 0.95, kind: 'normal' },
  { x: -4.0, z: 9.0, s: 0.75, kind: 'normal' },
];

const FLOWER_PALETTE = [0xfbe9ee, 0xf9dbe4, 0xf4b6c8, 0xf0a5bc, 0xe07a9f, 0xfff2f5];

export function buildTrees(scene, { heightAt }) {
  const { rand, rr } = makeRng(777001);
  const group = new THREE.Group();
  scene.add(group);

  /* ---------------- bark ---------------- */
  const barkHeight = heightCanvas(256, (ctx, s) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
    // vertical fissures
    for (let i = 0; i < 120; i++) {
      const x = rand() * s;
      const v = Math.floor(rr(30, 90));
      ctx.strokeStyle = `rgba(${v},${v},${v},${rr(0.35, 0.8)})`;
      ctx.lineWidth = rr(0.8, 3);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + rr(-8, 8), s * 0.33, x + rr(-8, 8), s * 0.66, x + rr(-6, 6), s);
      ctx.stroke();
    }
    // horizontal lenticels (cherry bark)
    for (let i = 0; i < 260; i++) {
      const x = rand() * s, y = rand() * s, w = rr(3, 14);
      const v = Math.floor(rr(120, 190));
      ctx.fillStyle = `rgba(${v},${v},${v},${rr(0.3, 0.7)})`;
      ctx.fillRect(x, y, w, rr(0.8, 1.8));
      ctx.fillStyle = 'rgba(40,40,40,0.5)';
      ctx.fillRect(x, y + 1.6, w, 0.7);
    }
  });
  const barkNormal = normalMapFromHeight(barkHeight, 2.4);
  const barkColor = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#5d4b42'; ctx.fillRect(0, 0, s, s);
    const src = barkHeight.getContext('2d').getImageData(0, 0, s, s).data;
    const img = ctx.getImageData(0, 0, s, s);
    for (let i = 0; i < s * s; i++) {
      const v = src[i * 4] / 255;
      img.data[i * 4] = 70 + v * 80;
      img.data[i * 4 + 1] = 56 + v * 62;
      img.data[i * 4 + 2] = 46 + v * 50;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (let i = 0; i < 70; i++) {
      ctx.fillStyle = `rgba(120,125,80,${rr(0.04, 0.12)})`;
      ctx.beginPath();
      ctx.ellipse(rand() * s, rand() * s, rr(3, 14), rr(2, 6), rand() * 3, 0, 6.3);
      ctx.fill();
    }
  });
  const barkMat = new THREE.MeshStandardMaterial({
    map: barkColor, normalMap: barkNormal, normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.9, color: 0xffffff,
  });

  /* ---------------- one five-petal flower ---------------- */
  function makeFlowerGeometry() {
    const pos = [], col = [], idx = [];
    const center = new THREE.Color(0xffe7a8);
    const petalIn = new THREE.Color(0xffffff);
    const petalOut = new THREE.Color(0xfff0f4);
    let vi = 0;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const px = -sa, py = ca; // perpendicular
      const pts = [
        [0.03, 0],
        [0.16, 0.10], [0.27, 0.085], [0.33, 0.035],
        [0.30, 0], [0.33, -0.035], [0.27, -0.085], [0.16, -0.10],
      ];
      for (const [d, w] of pts) {
        const x = ca * d + px * w;
        const y = sa * d + py * w;
        pos.push(x, y, 0.012 * Math.sin(Math.min(1, d / 0.33) * Math.PI) + Math.abs(w) * 0.06);
        const c = d < 0.1 ? center : petalIn.clone().lerp(petalOut, Math.min(1, d / 0.33 * 0.7));
        col.push(c.r, c.g, c.b);
      }
      // fan from the base point
      for (let i = 1; i < 7; i++) idx.push(vi, vi + i, vi + i + 1);
      vi += 8;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const flowerGeo = makeFlowerGeometry();

  /* ---------------- per tree ---------------- */
  const flowerInstances = [];
  const budInstances = [];

  for (const [ti, def] of TREE_LAYOUT.entries()) {
    const { rand: trand, rr: trr } = makeRng(9000 + ti * 313);
    const S = def.s;
    const baseY = heightAt(def.x, def.z);
    const base = new THREE.Vector3(def.x, baseY, def.z);
    const tubes = [];
    const tips = [];

    function branch(start, dir, len, radius, depth, maxDepth) {
      const n = depth >= maxDepth - 1 ? 6 : 4;
      const pts = [start.clone()];
      const d = dir.clone();
      let p = start.clone();
      for (let i = 1; i <= n; i++) {
        const f = i / n;
        d.x += trr(-0.32, 0.32) * (depth < maxDepth - 1 ? 1 : 0.6);
        d.z += trr(-0.32, 0.32) * (depth < maxDepth - 1 ? 1 : 0.6);
        d.y += trr(-0.14, 0.2);
        if (def.kind === 'weeping' && depth <= 2) d.y -= trr(0.2, 0.5);
        if (depth <= 1) d.y -= 0.06;
        d.normalize();
        p = p.clone().addScaledVector(d, len / n);
        pts.push(p.clone());
      }
      const radii = [];
      for (let i = 0; i <= n; i++) {
        radii.push(Math.max(0.006, radius * Math.pow(1 - i / n, 0.9) + radius * 0.05));
      }
      tubes.push({ points: pts, radii });

      if (depth === 0) {
        tips.push(pts[n].clone());
        return;
      }
      const kids = depth >= 4 ? 3 : depth >= 2 ? (trand() < 0.5 ? 3 : 2) : 2;
      for (let c = 0; c < kids; c++) {
        const nd = d.clone();
        nd.x += trr(-1.0, 1.0);
        nd.z += trr(-1.0, 1.0);
        nd.y = def.kind === 'weeping' && depth <= 2 ? trr(-0.7, 0.05) : Math.max(0.05, nd.y + trr(-0.28, 0.42));
        nd.normalize();
        branch(pts[n].clone(), nd, len * trr(0.62, 0.78), Math.max(0.01, radii[n] * 0.64), depth - 1, maxDepth);
      }
    }

    const trunkR = (def.kind === 'hero' ? 0.55 : 0.34) * S;
    const trunkLen = (def.kind === 'hero' ? 2.8 : 2.2) * S;
    branch(
      base.clone().add(new THREE.Vector3(0, -0.3, 0)),
      new THREE.Vector3(trr(-0.18, 0.18), 1, trr(-0.18, 0.18)).normalize(),
      trunkLen, trunkR, 5, 5,
    );

    // root flare / buttresses
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + trr(-0.35, 0.35);
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const top = base.clone().add(new THREE.Vector3(0, 0.7 * S, 0)).addScaledVector(out, trunkR * 0.5);
      const pts = [
        top,
        top.clone().addScaledVector(out, 0.3 * S).add(new THREE.Vector3(0, 0.02 * S, 0)),
        top.clone().addScaledVector(out, 0.62 * S).add(new THREE.Vector3(0, -0.24 * S, 0)),
        top.clone().addScaledVector(out, 0.95 * S).add(new THREE.Vector3(0, -0.5 * S, 0)),
      ];
      tubes.push({ points: pts, radii: [trunkR * 0.5, trunkR * 0.34, trunkR * 0.16, 0.004] });
    }

    // canopy volume estimate from tips
    const crown = new THREE.Vector3();
    for (const tp of tips) crown.add(tp);
    crown.divideScalar(Math.max(1, tips.length));
    let crownR = 0;
    for (const tp of tips) crownR = Math.max(crownR, tp.distanceTo(crown));
    crownR = Math.max(crownR, 1.2 * S);

    // flowers clustered at tips and along the outer branches
    for (const tp of tips) {
      const n = 6 + Math.floor(trand() * 4);
      for (let k = 0; k < n; k++) {
        flowerInstances.push({
          p: tp.clone().add(new THREE.Vector3(trr(-0.22, 0.22), trr(-0.16, 0.16), trr(-0.22, 0.22)).multiplyScalar(S)),
          s: trr(0.016, 0.03),
          color: FLOWER_PALETTE[Math.floor(trand() * FLOWER_PALETTE.length)],
          spin: trr(0, 6.28),
        });
      }
      for (let k = 0; k < 2; k++) {
        budInstances.push({
          p: tp.clone().add(new THREE.Vector3(trr(-0.2, 0.2), trr(-0.1, 0.2), trr(-0.2, 0.2))),
          s: trr(0.01, 0.02),
        });
      }
    }
    for (let k = 0; k < Math.floor(60 * S); k++) {
      const dirv = new THREE.Vector3(trr(-1, 1), trr(-0.5, 0.8), trr(-1, 1)).normalize();
      flowerInstances.push({
        p: crown.clone().addScaledVector(dirv, trr(0.4, 1.0) * crownR),
        s: trr(0.014, 0.026),
        color: FLOWER_PALETTE[Math.floor(trand() * FLOWER_PALETTE.length)],
        spin: trr(0, 6.28),
      });
    }

    // merge bark tubes
    const geos = tubes.map((tb) => sweepTube(tb.points, tb.radii, 8, 1.6));
    const merged = mergeGeometries(geos);
    const trunkMesh = new THREE.Mesh(merged, barkMat);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh);

    // soft canopy underlay so the crown reads as a mass, then flowers add detail
    {
      const blobGeos = [];
      const c = new THREE.Color();
      const nBlobs = def.kind === 'weeping' ? 16 : 14;
      for (let i = 0; i < nBlobs; i++) {
        const g = new THREE.IcosahedronGeometry(1, 1);
        const p = g.attributes.position;
        const jitterSeed = trr(0, 100);
        for (let v = 0; v < p.count; v++) {
          const x = p.getX(v), y = p.getY(v), z = p.getZ(v);
          const n = 1 + (fbm(x * 2 + jitterSeed, z * 2 + y, 2) - 0.5) * 0.5;
          p.setXYZ(v, x * n, y * n, z * n);
        }
        const dirv = new THREE.Vector3(trr(-1, 1), trr(-0.4, 0.9), trr(-1, 1)).normalize();
        const center = crown.clone().addScaledVector(dirv, trr(0.1, 0.85) * crownR);
        const sc = trr(0.5, 1.0) * crownR * (def.kind === 'weeping' ? 0.55 : 0.45);
        g.scale(sc * trr(0.8, 1.3), sc * trr(0.5, 0.8) * (def.kind === 'weeping' ? 1.3 : 1), sc * trr(0.8, 1.3));
        g.translate(center.x, center.y, center.z);
        blobGeos.push(g);
      }
      const mergedBlobs = mergeGeometries(blobGeos.map((g) => {
        if (!g.attributes.uv) {
          const count = g.attributes.position.count;
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        return g;
      }));
      const canopy = new THREE.Mesh(mergedBlobs, new THREE.MeshStandardMaterial({
        color: 0xf3bccb, roughness: 0.95, flatShading: true,
        emissive: 0x6e2b42, emissiveIntensity: 0.12,
      }));
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      group.add(canopy);
    }

    // contact AO at the base
    {
      const ao = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({
        color: 0x1a130f, transparent: true, opacity: 0.28, depthWrite: false,
      }));
      ao.rotation.x = -Math.PI / 2;
      ao.position.set(def.x, baseY + 0.015, def.z);
      ao.scale.setScalar(1.6 * S);
      group.add(ao);
    }
  }

  /* flowers + buds as global instanced meshes */
  {
    const flowerMesh = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: 0.85,
      emissive: 0x8a2b45, emissiveIntensity: 0.16,
    }), flowerInstances.length);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    flowerInstances.forEach((f, i) => {
      dummy.position.copy(f.p);
      dummy.rotation.set(trrLike(rand, -1.2, 0.6), f.spin, trrLike(rand, -1.2, 1.2));
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      flowerMesh.setMatrixAt(i, dummy.matrix);
      c.setHex(f.color);
      flowerMesh.setColorAt(i, c);
    });
    flowerMesh.instanceColor.needsUpdate = true;
    flowerMesh.castShadow = true;
    flowerMesh.frustumCulled = false;
    group.add(flowerMesh);

    const budGeo = new THREE.IcosahedronGeometry(1, 0);
    const budMesh = new THREE.InstancedMesh(budGeo, new THREE.MeshStandardMaterial({ color: 0xb34a6b, roughness: 0.7, flatShading: true }), budInstances.length);
    budInstances.forEach((b, i) => {
      dummy.position.copy(b.p);
      dummy.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      dummy.scale.set(b.s * 0.8, b.s, b.s * 0.8);
      dummy.updateMatrix();
      budMesh.setMatrixAt(i, dummy.matrix);
    });
    budMesh.castShadow = true;
    budMesh.frustumCulled = false;
    group.add(budMesh);
  }

  return { group };
}

function trrLike(rand, a, b) { return a + (b - a) * rand(); }