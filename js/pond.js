import * as THREE from 'three';
import { makeRng, fbm, canvasTex, normalMapFromHeight, heightCanvas, mergeGeometries } from './util.js';

export function buildPond(scene, { boundary, heightAt, waterLevel, water }) {
  const { rand, rr } = makeRng(424242);
  const group = new THREE.Group();
  scene.add(group);
  const kois = [];
  const pads = [];

  const SECTORS = 96;
  const profile = [
    [1.0, 0.04], [0.985, -0.14], [0.95, -0.38], [0.9, -0.62],
    [0.8, -0.84], [0.6, -0.98], [0.3, -1.06], [0.0, -1.1],
  ];

  /* ---------------- basin (sloped banks, wet rim, silt bottom) ---------------- */
  {
    const pos = [], col = [], idx = [];
    const cRim = new THREE.Color(0x3c3228);
    const cBank = new THREE.Color(0x55503f);
    const cSilt = new THREE.Color(0x2c3a30);
    const tmp = new THREE.Color();
    const rings = profile.length;
    for (let r = 0; r < rings; r++) {
      const [f, y] = profile[r];
      for (let s = 0; s <= SECTORS; s++) {
        const th = (s / SECTORS) * Math.PI * 2;
        const b = boundary(th);
        pos.push(b.x * f, y, b.y * f);
        tmp.copy(r === 0 ? cRim : cBank).lerp(cSilt, THREE.MathUtils.smoothstep(-y, 0.2, 1.0));
        tmp.multiplyScalar(0.85 + fbm(Math.cos(th) * 3, r * 1.7, 2) * 0.3);
        col.push(tmp.r, tmp.g, tmp.b);
      }
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let s = 0; s < SECTORS; s++) {
        const a = r * (SECTORS + 1) + s;
        const b = a + SECTORS + 1;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const basin = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 1, side: THREE.DoubleSide,
    }));
    basin.receiveShadow = true;
    group.add(basin);
  }

  /* ---------------- caustics on the bottom ---------------- */
  {
    const causticTex = canvasTex(512, (ctx, s) => {
      const img = ctx.createImageData(s, s);
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const n = fbm(x * 0.03, y * 0.03, 4);
        const v = Math.pow(THREE.MathUtils.smoothstep(n, 0.52, 0.72), 2) * 255;
        const i = (y * s + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    });
    causticTex.repeat.set(2, 2);
    const geo = new THREE.CircleGeometry(1, 64);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: causticTex, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = -1.02;
    m.scale.set(4.4, 3.0, 1);
    m.userData.tex = causticTex;
    group.add(m);
    group.userData.caustics = m;
  }

  /* ---------------- pebbles on the bank + bottom ---------------- */
  {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const count = 700;
    const inst = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true, color: 0xffffff }), count);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const th = rand() * Math.PI * 2;
      const b = boundary(th);
      const atBank = rand() < 0.55;
      const f = atBank ? rr(0.93, 1.03) : rr(0.1, 0.85);
      let y;
      if (atBank) y = rr(-0.12, 0.03);
      else {
        const rf = Math.min(1, f);
        y = -0.1 - (1 - rf) * 0.95 + rr(-0.02, 0.02);
      }
      dummy.position.set(b.x * f + rr(-0.05, 0.05), y, b.y * f + rr(-0.05, 0.05));
      dummy.rotation.set(rr(0, 3), rr(0, 3), rr(0, 3));
      const sc = atBank ? rr(0.03, 0.09) : rr(0.02, 0.06);
      dummy.scale.set(sc * rr(0.8, 1.4), sc * rr(0.5, 0.9), sc * rr(0.8, 1.4));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      c.setHSL(0.1, rr(0.03, 0.09), rr(0.35, 0.55));
      inst.setColorAt(i, c);
    }
    inst.instanceColor.needsUpdate = true;
    inst.receiveShadow = true;
    group.add(inst);
  }

  /* ---------------- shoreline rocks: three tiers ---------------- */
  function rockGeometry(seed) {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + (fbm(x * 2 + seed, z * 2 + y * 2, 3) - 0.5) * 0.55;
      p.setXYZ(i, x * n, y * n, z * n);
    }
    g.computeVertexNormals();
    return g;
  }
  const rockGeos = [rockGeometry(1.3), rockGeometry(7.7), rockGeometry(13.1)];
  const rockMats = [
    new THREE.MeshStandardMaterial({ color: 0x8a857c, roughness: 0.95, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x767068, roughness: 0.95, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x958e84, roughness: 0.95, flatShading: true }),
  ];
  const mossGeo = new THREE.SphereGeometry(1, 8, 6);
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x4f6339, roughness: 1, flatShading: true });

  function placeRock(th, f, size, sink) {
    const b = boundary(th);
    const x = b.x * f, z = b.y * f;
    const y = Math.max(heightAt(x, z), -0.05) * 0 + (f >= 1 ? 0 : -0.05) - sink;
    const m = new THREE.Mesh(rockGeos[Math.floor(rand() * rockGeos.length)], rockMats[Math.floor(rand() * rockMats.length)]);
    m.position.set(x, y, z);
    m.rotation.set(rr(-0.3, 0.3), rr(0, Math.PI * 2), rr(-0.3, 0.3));
    m.scale.set(size * rr(0.8, 1.3), size * rr(0.5, 0.8), size * rr(0.8, 1.3));
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    if (size > 0.2 && rand() < 0.8) {
      const moss = new THREE.Mesh(mossGeo, mossMat);
      moss.position.set(x + rr(-0.1, 0.1), y + size * 0.35, z + rr(-0.1, 0.1));
      moss.scale.set(size * rr(0.4, 0.7), size * rr(0.08, 0.15), size * rr(0.4, 0.7));
      moss.receiveShadow = true;
      group.add(moss);
    }
    return m;
  }
  // large accents at bends/corners
  for (const th of [0.3, 1.5, 2.6, 3.8, 5.1, 6.0]) placeRock(th + rr(-0.15, 0.15), rr(0.97, 1.02), rr(0.4, 0.7), rr(0.12, 0.25));
  // medium clusters
  for (let i = 0; i < 26; i++) {
    const base = rand() * Math.PI * 2;
    const n = 2 + Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) placeRock(base + rr(-0.1, 0.1), rr(0.98, 1.04), rr(0.18, 0.32), rr(0.08, 0.16));
  }
  // gravel
  for (let i = 0; i < 90; i++) placeRock(rand() * Math.PI * 2, rr(0.99, 1.05), rr(0.04, 0.1), rr(0.02, 0.06));

  // wet mud strip between rocks and water
  {
    const pos = [], idx = [];
    for (let s = 0; s <= SECTORS; s++) {
      const th = (s / SECTORS) * Math.PI * 2;
      const b = boundary(th);
      pos.push(b.x * 0.965, 0.01, b.y * 0.965);
      pos.push(b.x * 1.045, 0.03, b.y * 1.045);
    }
    for (let s = 0; s < SECTORS; s++) {
      const a = s * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mud = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x3b3026, roughness: 0.65 }));
    mud.receiveShadow = true;
    group.add(mud);
  }

  /* ---------------- lily pads + lotus blooms ---------------- */
  {
    const padTex = canvasTex(128, (ctx, s) => {
      ctx.fillStyle = '#4b6b3a'; ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(30,50,24,0.8)';
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(s / 2, s / 2);
        ctx.lineTo(s / 2 + Math.cos(a) * s / 2, s / 2 + Math.sin(a) * s / 2);
        ctx.stroke();
      }
      const grad = ctx.createRadialGradient(s / 2, s / 2, s * 0.2, s / 2, s / 2, s * 0.5);
      grad.addColorStop(0, 'rgba(90,120,60,0)');
      grad.addColorStop(1, 'rgba(60,90,40,0.55)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, s, s);
    });
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.55, side: THREE.DoubleSide });
    const spots = [];
    for (let i = 0; i < 6; i++) {
      const th = rr(0, Math.PI * 2);
      const r = rr(0.25, 0.7);
      const n = 2 + Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) spots.push([th, r, k]);
    }
    for (const [th, rf] of spots) {
      const b = boundary(th);
      const x = b.x * rf + rr(-0.3, 0.3), z = b.y * rf + rr(-0.3, 0.3);
      const r = rr(0.1, 0.2);
      const g = new THREE.CircleGeometry(r, 26, 0.4, Math.PI * 2 - 0.4);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i), py = p.getY(i);
        const d = Math.hypot(px, py) / r;
        p.setZ(i, d * d * r * 0.18);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, padMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rr(0, 6.28);
      m.position.set(x, waterLevel + 0.015, z);
      m.receiveShadow = true;
      group.add(m);
      pads.push({ m, x, z, phase: rr(0, 6.28) });
    }

    // lotus blooms
    const bloomMat = new THREE.MeshStandardMaterial({ color: 0xffc4d8, roughness: 0.65, side: THREE.DoubleSide, emissive: 0x4a1a2a, emissiveIntensity: 0.2 });
    const bloomMatInner = new THREE.MeshStandardMaterial({ color: 0xfff0f4, roughness: 0.6, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const th = rr(0, Math.PI * 2);
      const b = boundary(th);
      const x = b.x * rr(0.2, 0.6), z = b.y * rr(0.2, 0.6);
      const bloom = new THREE.Group();
      bloom.position.set(x, waterLevel + 0.02, z);
      for (let ring = 0; ring < 2; ring++) {
        const n = ring === 0 ? 8 : 6;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + ring * 0.4;
          const petal = new THREE.Mesh(new THREE.ConeGeometry(0.035, ring === 0 ? 0.13 : 0.09, 4), ring === 0 ? bloomMat : bloomMatInner);
          petal.position.set(Math.cos(a) * 0.05 * (1 - ring * 0.4), ring * 0.03, Math.sin(a) * 0.05 * (1 - ring * 0.4));
          petal.rotation.set(Math.sin(a) * (ring === 0 ? 0.9 : 0.5), 0, -Math.cos(a) * (ring === 0 ? 0.9 : 0.5));
          bloom.add(petal);
        }
      }
      group.add(bloom);
    }
  }

  /* ---------------- koi ---------------- */
  const K = { length: 1 }; // parametric fish space
  function bodyWidth(t) {
    const s = Math.sin(Math.PI * Math.min(1, t * 1.06));
    return 0.02 + Math.pow(s, 0.75) * 0.14 * (1 - t * 0.62);
  }
  function bodyHeight(t) {
    const s = Math.sin(Math.PI * Math.pow(Math.min(1, t), 0.78));
    return 0.012 + Math.pow(s, 1.1) * 0.075 * (1 - t * 0.35);
  }
  const RINGS = 24, RADIAL = 12;

  function koiPatternTex(kind, seed) {
    const { rand: prand, rr: prr } = makeRng(seed);
    return canvasTex(256, (ctx, s) => {
      ctx.fillStyle = kind === 'showa' ? '#2b2624' : '#f6f0e8';
      ctx.fillRect(0, 0, s, s);
      const patch = (color, n, size) => {
        for (let i = 0; i < n; i++) {
          ctx.fillStyle = color;
          ctx.beginPath();
          const cx = prand() * s, cy = prand() * s;
          const r = prr(size * 0.4, size);
          for (let k = 0; k < 7; k++) {
            const a = (k / 7) * Math.PI * 2;
            const rr2 = r * prr(0.5, 1);
            ctx.ellipse(cx + Math.cos(a) * r * 0.4, cy + Math.sin(a) * r * 0.5, rr2 * 0.6, rr2 * 0.45, a, 0, 6.3);
          }
          ctx.fill();
        }
      };
      if (kind !== 'showa') patch('#e8622c', 5, 40);
      else { patch('#f0e8dc', 4, 40); patch('#e8622c', 3, 30); }
      if (kind !== 'kohaku') patch('#2b2624', 3, 28);
      // belly gradient
      const grad = ctx.createLinearGradient(0, 0, s, 0);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, s, s);
    });
  }
  const scaleHeight = heightCanvas(128, (ctx, s) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
    ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = 1;
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 14; col++) {
        const x = col * 10 + (row % 2) * 5, y = row * 10;
        ctx.beginPath();
        ctx.arc(x, y, 6, 0.2, Math.PI - 0.2);
        ctx.stroke();
      }
    }
  });
  const scaleNormal = normalMapFromHeight(scaleHeight, 1.2);

  function makeKoi({ kind, size, seed, speed, dir }) {
    const g = new THREE.Group();
    const base = { rings: RINGS, radial: RADIAL, t: [], w: [], h: [] };
    const positions = new Float32Array(RINGS * (RADIAL + 1) * 3);
    const uvs = new Float32Array(RINGS * (RADIAL + 1) * 2);
    const indices = [];
    for (let i = 0; i < RINGS; i++) {
      const t = i / (RINGS - 1);
      base.t.push(t); base.w.push(bodyWidth(t)); base.h.push(bodyHeight(t));
      for (let j = 0; j <= RADIAL; j++) {
        uvs[(i * (RADIAL + 1) + j) * 2] = j / RADIAL;
        uvs[(i * (RADIAL + 1) + j) * 2 + 1] = t;
      }
    }
    for (let i = 0; i < RINGS - 1; i++) {
      for (let j = 0; j < RADIAL; j++) {
        const a = i * (RADIAL + 1) + j;
        const b = a + RADIAL + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    const bodyMat = new THREE.MeshStandardMaterial({
      map: koiPatternTex(kind, seed), normalMap: scaleNormal, roughness: 0.32, metalness: 0.08,
    });
    const body = new THREE.Mesh(geo, bodyMat);
    body.castShadow = true;
    g.add(body);

    const finMat = new THREE.MeshStandardMaterial({
      color: kind === 'showa' ? 0x2b2624 : 0xf2c9b0, transparent: true, opacity: 0.66,
      side: THREE.DoubleSide, roughness: 0.5, depthWrite: false,
    });
    function finShape(points) {
      const pos = [], idx = [];
      points.forEach(([x, y]) => pos.push(x, y, 0));
      for (let i = 1; i < points.length - 1; i++) idx.push(0, i, i + 1);
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      gg.setIndex(idx);
      gg.computeVertexNormals();
      return gg;
    }
    const tail = new THREE.Mesh(finShape([[0, 0], [-0.16, 0.1], [-0.24, 0.16], [-0.2, 0.02], [-0.24, -0.16], [-0.16, -0.1]]), finMat);
    tail.position.x = -0.5;
    tail.rotation.x = -Math.PI / 2;
    g.add(tail);
    const dorsal = new THREE.Mesh(finShape([[0, 0], [-0.18, 0.06], [-0.3, 0.02], [-0.2, 0]]), finMat);
    dorsal.position.set(0.18, 0.075, 0);
    dorsal.rotation.y = Math.PI / 2;
    g.add(dorsal);
    const pectorals = [];
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(finShape([[0, 0], [-0.1, 0.05], [-0.06, -0.02]]), finMat);
      p.position.set(0.28, -0.01, s * 0.1);
      p.rotation.set(s * 0.6, 0, 0);
      g.add(p);
      pectorals.push(p);
    }
    const barbels = [];
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.004, 0.05, 4), bodyMat);
      b.position.set(0.5, -0.012, s * 0.018);
      b.rotation.z = Math.PI / 2 - 0.3;
      b.rotation.y = s * 0.4;
      g.add(b);
      barbels.push(b);
    }

    const group = new THREE.Group();
    group.add(g);
    group.scale.setScalar(size);
    scene.add(group);

    kois.push({
      group, g, geo, base, body, tail, pectorals, speed, dir,
      phase: rr(0, Math.PI * 2), radius: rr(0.55, 0.8), off: rr(0, 10),
      depth: rr(-0.42, -0.18), size,
    });
  }
  [
    { kind: 'kohaku', size: 0.72, speed: 0.22, dir: 1 },
    { kind: 'sanke', size: 0.58, speed: 0.28, dir: -1 },
    { kind: 'showa', size: 0.5, speed: 0.32, dir: 1 },
    { kind: 'kohaku', size: 0.4, speed: 0.4, dir: 1 },
    { kind: 'sanke', size: 0.36, speed: 0.36, dir: -1 },
    { kind: 'kohaku', size: 0.62, speed: 0.24, dir: -1 },
    { kind: 'showa', size: 0.44, speed: 0.3, dir: 1 },
  ].forEach((d, i) => makeKoi({ ...d, seed: 7000 + i * 97 }));

  function updateKoi(t, dt, waterSim) {
    for (const k of kois) {
      k.phase += dt * k.speed * k.dir;
      const a = k.phase;
      const b = boundary(a);
      const rr2 = k.radius;
      const x = Math.cos(a) * b.x * 0 + b.x * rr2;
      const z = b.y * rr2;
      k.group.position.set(x, k.depth + Math.sin(t * 0.8 + k.off) * 0.04, z);
      const vx = -Math.sin(a) * rr2 * k.dir;
      const vz = Math.cos(a) * k.dir * rr2 * 0.75;
      k.group.rotation.y = Math.atan2(-vz, vx);

      // traveling spine wave
      const pos = k.geo.attributes.position.array;
      const phase = t * 9 + k.off;
      for (let i = 0; i < k.base.t.length; i++) {
        const tt = k.base.t[i];
        const lat = Math.sin(tt * 5.5 - phase) * 0.055 * Math.pow(tt, 1.8);
        const w = k.base.w[i], hh = k.base.h[i];
        for (let j = 0; j <= RADIAL; j++) {
          const ang = (j / RADIAL) * Math.PI * 2;
          const vi = (i * (RADIAL + 1) + j) * 3;
          pos[vi] = 0.5 - tt;
          pos[vi + 1] = Math.cos(ang) * hh;
          pos[vi + 2] = Math.sin(ang) * w + lat;
        }
      }
      k.geo.attributes.position.needsUpdate = true;
      k.geo.computeVertexNormals();
      k.tail.rotation.z = Math.sin(phase * 1.4) * 0.5;
      for (const [pi, fin] of k.pectorals.entries()) {
        fin.rotation.z = Math.sin(phase * 1.7 + pi) * 0.3;
      }
      // surface ripple
      if (k.depth > -0.22 && waterSim && rand() < 0.004) {
        waterSim.stir(x, z, 0.5);
      }
    }
  }

  function update(t, dt, waterSim) {
    updateKoi(t, dt, waterSim);
    const caus = group.userData.caustics;
    if (caus) {
      caus.userData.tex.offset.set(t * 0.02, t * 0.013);
      caus.material.opacity = 0.13 + Math.sin(t * 0.4) * 0.03;
    }
    for (const p of pads) {
      const h = waterSim ? waterSim.heightAt(p.x, p.z) : null;
      if (h !== null) p.m.position.y = h + 0.012;
    }
  }

  return { group, update, kois };
}