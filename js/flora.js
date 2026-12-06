import * as THREE from 'three';
import { makeRng, fbm, canvasTex, normalMapFromHeight, heightCanvas, mergeGeometries, sweepTube } from './util.js';

/* trees frame the pond and the torii without hiding them */
export const TREE_LAYOUT = [
  { x: -11.0, z: 0.0, s: 1.45, kind: 'hero' },
  { x: -10.0, z: -8.0, s: 1.15, kind: 'normal' },
  { x: 11.0, z: -6.0, s: 1.05, kind: 'normal' },
  { x: 13.0, z: 4.0, s: 0.95, kind: 'weeping' },
  { x: 4.0, z: -14.0, s: 1.2, kind: 'normal' },
  { x: -5.0, z: 12.0, s: 1.0, kind: 'normal' },
];

const FLOWER_PALETTE = [0xfbe9ee, 0xfbe9ee, 0xf9dbe4, 0xf4b6c8, 0xf4b6c8, 0xf0a5bc, 0xe07a9f, 0xfff2f5];

export function buildTrees(scene, { heightAt }) {
  const { rand, rr } = makeRng(777001);
  const group = new THREE.Group();
  scene.add(group);

  /* ---------------- bark: cherry lenticels + fissures ---------------- */
  const barkHeight = heightCanvas(256, (ctx, s) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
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
      img.data[i * 4] = 74 + v * 78;
      img.data[i * 4 + 1] = 60 + v * 60;
      img.data[i * 4 + 2] = 50 + v * 48;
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

  /* ---------------- five-petal blossom ---------------- */
  function makeFlowerGeometry() {
    const pos = [], col = [], idx = [];
    const center = new THREE.Color(0xd96a8c);
    const petalIn = new THREE.Color(0xffffff);
    const petalOut = new THREE.Color(0xffeef3);
    let vi = 0;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const px = -sa, py = ca;
      const pts = [
        [0.04, 0],
        [0.2, 0.085], [0.32, 0.03],
        [0.29, 0], [0.32, -0.03], [0.2, -0.085],
      ];
      for (const [d, w] of pts) {
        const x = ca * d + px * w;
        const y = sa * d + py * w;
        pos.push(x, y, 0.01 * Math.sin(Math.min(1, d / 0.32) * Math.PI) + Math.abs(w) * 0.05);
        const c = d < 0.1 ? center : petalIn.clone().lerp(petalOut, Math.min(1, (d / 0.32) * 0.7));
        col.push(c.r, c.g, c.b);
      }
      for (let i = 1; i < 5; i++) idx.push(vi, vi + i, vi + i + 1);
      vi += 6;
    }
    // stamens: a tiny fan of yellow rays
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const base = vi;
      pos.push(0, 0, 0.012, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.02, Math.cos(a + 0.35) * 0.05, Math.sin(a + 0.35) * 0.05, 0.02);
      for (let q = 0; q < 3; q++) col.push(0.95, 0.8, 0.25);
      idx.push(base, base + 1, base + 2);
      vi += 3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  const flowerGeo = makeFlowerGeometry();

  /* ---------------- cluster card texture (15-25 flowers) ---------------- */
  const cardTex = canvasTex(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const r2 = makeRng(9911);
    for (let i = 0; i < 20; i++) {
      const x = r2.rr(0.12, 0.88) * s, y = r2.rr(0.12, 0.88) * s;
      const r = r2.rr(9, 20);
      const hue = r2.rr(0.9, 0.98);
      const light = r2.rr(0.86, 0.95);
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + r2.rr(-0.2, 0.2);
        ctx.fillStyle = `hsla(${hue * 360}, ${r2.rr(45, 70)}%, ${light * 100}%, ${r2.rr(0.75, 1)})`;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.5, r * 0.36, a, 0, 6.3);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(214, 130, 158, ${r2.rr(0.5, 0.9)})`;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.22, 0, 6.3);
      ctx.fill();
    }
  });
  cardTex.wrapS = cardTex.wrapT = THREE.ClampToEdgeWrapping;

  /* ---------------- per-tree growth ---------------- */
  const flowerInstances = [];
  const budInstances = [];
  const cardInstances = [];
  const treeHeights = [];

  for (const [ti, def] of TREE_LAYOUT.entries()) {
    const { rand: trand, rr: trr } = makeRng(9000 + ti * 313);
    const S = def.s;
    const baseY = heightAt(def.x, def.z);
    const base = new THREE.Vector3(def.x, baseY, def.z);
    const tubes = [];
    const tips = [];

    function branch(start, dir, len, radius, depth, maxDepth) {
      const n = depth >= maxDepth - 1 ? 7 : 5;
      const pts = [start.clone()];
      const d = dir.clone();
      let p = start.clone();
      for (let i = 1; i <= n; i++) {
        d.x += trr(-0.3, 0.3) * (depth < maxDepth - 1 ? 1 : 0.55);
        d.z += trr(-0.3, 0.3) * (depth < maxDepth - 1 ? 1 : 0.55);
        d.y += trr(-0.12, 0.18);
        if (def.kind === 'weeping' && depth <= 2) d.y -= trr(0.2, 0.5);
        d.normalize();
        p = p.clone().addScaledVector(d, len / n);
        pts.push(p.clone());
      }
      const radii = [];
      for (let i = 0; i <= n; i++) {
        radii.push(Math.max(0.006, radius * Math.pow(1 - i / n, 1.1) + radius * 0.04));
      }
      const isTrunk = tubes.length === 0;
      tubes.push({ points: pts, radii, isTrunk });

      if (depth === 0) {
        tips.push(pts[n].clone());
        return;
      }
      const kids = depth >= maxDepth - 1 ? (def.kind === 'hero' ? 4 : 3)
                : depth >= 3 ? 3
                : 2;
      for (let c = 0; c < kids; c++) {
        const nd = d.clone();
        nd.x += trr(-0.95, 0.95);
        nd.z += trr(-0.95, 0.95);
        nd.y = def.kind === 'weeping' && depth <= 2 ? trr(-0.7, 0.05) : Math.max(0.05, nd.y + trr(-0.25, 0.4));
        nd.normalize();
        branch(pts[n].clone(), nd, len * trr(0.62, 0.76), Math.max(0.008, radii[n] * 0.62), depth - 1, maxDepth);
      }
    }

    const trunkR = (def.kind === 'hero' ? 0.5 : 0.38) * (0.9 + S * 0.10);
    const trunkLen = Math.min(2.2, Math.max(1.7, trr(1.8, 2.2)));
    const limbLen = 1.35 * S;
    branch(
      base.clone().add(new THREE.Vector3(0, -0.1, 0)),
      new THREE.Vector3(trr(-0.12, 0.12), 1, trr(-0.12, 0.12)).normalize(),
      trunkLen, trunkR, 5, 5,
    );

    // root flare is part of the trunk radius profile (no separate root meshes)
    const geos = tubes.map((tb) => {
      if (!tb.isTrunk) return sweepTube(tb.points, tb.radii, 9, 1.6);
      return sweepTube(tb.points, tb.radii, 12, 1.6, (ring, angle, point) => {
        const y = point.y - baseY;
        const flare = 1 + 0.8 * Math.exp(-Math.max(0, y) / 0.25);
        const lobes = Math.sin(angle * 5 + ti * 1.7) * 0.22 + Math.sin(angle * 9 + ti * 3.1) * 0.1;
        return flare * (1 + lobes * Math.exp(-Math.max(0, y) / 0.8));
      });
    });
    const merged = mergeGeometries(geos);
    const trunkMesh = new THREE.Mesh(merged, barkMat);
    trunkMesh.name = 'tree-trunk';
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    group.add(trunkMesh);

    const bbox = new THREE.Box3().setFromObject(trunkMesh);
    treeHeights.push(bbox.max.y - baseY);

    // flowers anchored on the twigs (every instance within 10 cm of a branch)
    for (const tp of tips) {
      const nF = 48 + Math.floor(trand() * 12);
      for (let k = 0; k < nF; k++) {
        flowerInstances.push({
          p: tp.clone().add(new THREE.Vector3(trr(-0.09, 0.09), trr(-0.09, 0.06), trr(-0.09, 0.09))),
          s: trr(0.042, 0.06),
          color: FLOWER_PALETTE[Math.floor(trand() * FLOWER_PALETTE.length)],
          spin: trr(0, 6.28),
        });
      }
      if (trand() < 0.4) {
        cardInstances.push({ p: tp.clone().add(new THREE.Vector3(trr(-0.06, 0.06), trr(-0.05, 0.05), trr(-0.06, 0.06))), s: trr(0.3, 0.55), spin: trr(0, 6.28) });
      }
    }
    // clusters along the last branch levels, always within 10 cm of a twig point
    for (const tb of tubes) {
      if (tb.radii[0] > 0.06) continue;
      for (let i = 1; i < tb.points.length - 1; i++) {
        if (trand() < 0.5) continue;
        const anchor = tb.points[i];
        const nF = 4 + Math.floor(trand() * 4);
        for (let k = 0; k < nF; k++) {
          flowerInstances.push({
            p: anchor.clone().add(new THREE.Vector3(trr(-0.09, 0.09), trr(-0.09, 0.09), trr(-0.09, 0.09))),
            s: trr(0.04, 0.056),
            color: FLOWER_PALETTE[Math.floor(trand() * FLOWER_PALETTE.length)],
            spin: trr(0, 6.28),
          });
        }
      }
    }
    // a few dark buds
    for (let k = 0; k < 40; k++) {
      const tp = tips[Math.floor(trand() * tips.length)];
      budInstances.push({ p: tp.clone().add(new THREE.Vector3(trr(-0.08, 0.08), trr(-0.06, 0.08), trr(-0.08, 0.08))), s: trr(0.008, 0.016) });
    }

    // contact AO at the base
    {
      const ao = new THREE.Mesh(new THREE.CircleGeometry(1, 28), new THREE.MeshBasicMaterial({
        color: 0x1a130f, transparent: true, opacity: 0.3, depthWrite: false,
      }));
      ao.rotation.x = -Math.PI / 2;
      ao.position.set(def.x, baseY + 0.015, def.z);
      ao.scale.setScalar(1.8 * S);
      group.add(ao);
    }
  }

  /* ---------------- instanced flowers, buds, cluster cards ---------------- */
  {
    const flowerMesh = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, roughness: 0.85,
      emissive: 0x9a3350, emissiveIntensity: 0.2,
    }), flowerInstances.length);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    flowerInstances.forEach((f, i) => {
      dummy.position.copy(f.p);
      dummy.rotation.set(rr(-1.2, 0.6), f.spin, rr(-1.2, 1.2));
      dummy.scale.setScalar(f.s);
      dummy.updateMatrix();
      flowerMesh.setMatrixAt(i, dummy.matrix);
      c.setHex(f.color);
      flowerMesh.setColorAt(i, c);
    });
    flowerMesh.name = 'flowers';
    flowerMesh.instanceColor.needsUpdate = true;
    flowerMesh.castShadow = true;
    flowerMesh.frustumCulled = false;
    group.add(flowerMesh);

    const budGeo = (() => {
      const prof = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6;
        prof.push(new THREE.Vector2(Math.sin(t * Math.PI) * 0.5 + 0.02, t));
      }
      return new THREE.LatheGeometry(prof, 7);
    })();
    const budMesh = new THREE.InstancedMesh(budGeo, new THREE.MeshStandardMaterial({
      color: 0xb34a6b, roughness: 0.7,
    }), budInstances.length);
    budInstances.forEach((b, i) => {
      dummy.position.copy(b.p);
      dummy.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      dummy.scale.set(b.s * 0.8, b.s, b.s * 0.8);
      dummy.updateMatrix();
      budMesh.setMatrixAt(i, dummy.matrix);
    });
    budMesh.frustumCulled = false;
    group.add(budMesh);

    // crossed cluster cards for density at distance
    const cardGeo = (() => {
      const pos = [], uv = [], idx = [];
      for (let q = 0; q < 2; q++) {
        const a = q * Math.PI / 2;
        const cxx = Math.cos(a), szz = Math.sin(a);
        const b = pos.length / 3;
        pos.push(-cxx * 0.5, -0.5, -szz * 0.5, cxx * 0.5, -0.5, szz * 0.5, cxx * 0.5, 0.5, szz * 0.5, -cxx * 0.5, 0.5, -szz * 0.5);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    })();
    const cardMesh = new THREE.InstancedMesh(cardGeo, new THREE.MeshStandardMaterial({
      map: cardTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.9,
      emissive: 0x9a3350, emissiveIntensity: 0.12,
    }), cardInstances.length);
    cardInstances.forEach((card, i) => {
      dummy.position.copy(card.p);
      dummy.rotation.set(rr(-0.5, 0.5), card.spin, rr(-0.5, 0.5));
      dummy.scale.setScalar(card.s);
      dummy.updateMatrix();
      cardMesh.setMatrixAt(i, dummy.matrix);
    });
    cardMesh.name = 'flower-cards';
    cardMesh.frustumCulled = false;
    group.add(cardMesh);
  }

  return { group, treeHeights };
}