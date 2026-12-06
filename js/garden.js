import * as THREE from 'three';

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createGarden(scene, renderer) {
  const rand = mulberry32(20261208);
  const rr = (a, b) => a + (b - a) * rand();

  function canvasTex(size, draw, { srgb = true } = {}) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }

  /* ---------------- sky, sun, stars, clouds ---------------- */
  const cTop = new THREE.Color(0x1b2145), cMid = new THREE.Color(0x776a99);
  const cHor = new THREE.Color(0xf7b9c6), cBot = new THREE.Color(0x2a2138);
  function makeSkyMesh(radius) {
    const geo = new THREE.SphereGeometry(radius, 64, 40);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();
    const sm = THREE.MathUtils.smoothstep;
    for (let i = 0; i < pos.count; i++) {
      const h = pos.getY(i) / radius;
      if (h < 0) tmp.copy(cHor).lerp(cBot, sm(-h, 0, 0.5));
      else { tmp.copy(cHor).lerp(cMid, sm(h, 0.02, 0.35)).lerp(cTop, sm(h, 0.3, 0.85)); }
      colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
    }));
  }
  scene.add(makeSkyMesh(85));

  const sunDir = new THREE.Vector3(-0.45, 0.28, -0.85).normalize();
  {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(makeSkyMesh(50));
    const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(5, 24), new THREE.MeshBasicMaterial({ color: 0xffe6d2 }));
    sunDisc.position.copy(sunDir).multiplyScalar(42);
    sunDisc.lookAt(0, 0, 0);
    envScene.add(sunDisc);
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.55;
    pmrem.dispose();
  }

  const glowTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.25, 'rgba(255,236,244,0.55)');
    grad.addColorStop(0.6, 'rgba(255,215,230,0.14)');
    grad.addColorStop(1, 'rgba(255,215,230,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();

  const sun = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xffd9c0, transparent: true, opacity: 0.85,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  sun.position.copy(sunDir).multiplyScalar(60);
  sun.scale.setScalar(24);
  scene.add(sun);
  const sunCore = new THREE.Sprite(sun.material.clone());
  sunCore.material.opacity = 0.9;
  sunCore.scale.setScalar(7);
  sunCore.position.copy(sun.position);
  scene.add(sunCore);

  {
    const n = 320;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rr(-1, 1), rr(0.15, 1), rr(-1, 1)).normalize().multiplyScalar(rr(55, 75));
      pos.set([v.x, v.y, v.z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xfff0fa, size: 0.32, transparent: true, opacity: 0.7,
      depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    })));
  }

  const cloudGroup = new THREE.Group();
  scene.add(cloudGroup);
  {
    const cloudGeo = new THREE.SphereGeometry(1, 20, 14);
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xf7dbe4, transparent: true, opacity: 0.09, depthWrite: false, fog: false });
    for (let c = 0; c < 12; c++) {
      const cl = new THREE.Group();
      const n = 3 + Math.floor(rand() * 3);
      for (let i = 0; i < n; i++) {
        const p = new THREE.Mesh(cloudGeo, cloudMat);
        p.position.set(rr(-1.6, 1.6), rr(-0.3, 0.3), rr(-0.8, 0.8));
        p.scale.set(rr(1.4, 3), rr(0.35, 0.7), rr(1, 1.8));
        cl.add(p);
      }
      const a = rr(0, Math.PI * 2), r = rr(16, 28);
      cl.position.set(Math.cos(a) * r, rr(-3, 7), Math.sin(a) * r);
      cl.lookAt(0, cl.position.y, 0);
      cloudGroup.add(cl);
    }
  }

  /* ---------------- lights ---------------- */
  scene.add(new THREE.HemisphereLight(0xbcd2ff, 0x5a4a66, 0.5));
  const key = new THREE.DirectionalLight(0xffd9b8, 2.4);
  key.position.set(6, 10, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -11; key.shadow.camera.right = 11;
  key.shadow.camera.top = 11; key.shadow.camera.bottom = -11;
  key.shadow.camera.near = 1; key.shadow.camera.far = 32;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff9ec0, 0.9);
  rim.position.set(-7, 4, -6);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x9fb8ff, 0.25);
  fill.position.set(-3, -3, 5);
  scene.add(fill);

  /* ---------------- ground with a pond cut-out ---------------- */
  const POND = { w: 4.8, d: 3.4 };
  const grassTex = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#71905f'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 4200; i++) {
      ctx.fillStyle = `rgba(${Math.floor(rr(58, 118))},${Math.floor(rr(108, 158))},${Math.floor(rr(48, 88))},${rr(0.2, 0.6)})`;
      ctx.fillRect(rand() * s, rand() * s, rr(1, 2.5), rr(1, 4));
    }
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(238,170,192,${rr(0.25, 0.55)})`;
      ctx.fillRect(rand() * s, rand() * s, rr(1.5, 3), rr(1, 2));
    }
  });
  grassTex.repeat.set(0.22, 0.22);
  const grassBump = canvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 2600; i++) {
      const v = Math.floor(rr(70, 190));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(rand() * s, rand() * s, rr(0.6, 2.2), rr(1.5, 5));
    }
  }, { srgb: false });
  grassBump.repeat.set(0.22, 0.22);

  {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 14, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.moveTo(-POND.w / 2, -POND.d / 2);
    hole.lineTo(POND.w / 2, -POND.d / 2);
    hole.lineTo(POND.w / 2, POND.d / 2);
    hole.lineTo(-POND.w / 2, POND.d / 2);
    hole.closePath();
    shape.holes.push(hole);
    const geo = new THREE.ShapeGeometry(shape, 48);
    geo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      map: grassTex, bumpMap: grassBump, bumpScale: 1.2, roughness: 1, color: 0xffffff,
    }));
    ground.receiveShadow = true;
    scene.add(ground);
  }

  // pond basin: walls + bottom
  {
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x3d4a52, roughness: 1 });
    const wallT = 0.16, depth = 0.95;
    const mk = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
      m.position.set(x, y, z);
      m.receiveShadow = true;
      scene.add(m);
    };
    mk(POND.w + wallT * 2, depth, wallT, 0, -depth / 2, -POND.d / 2 - wallT / 2);
    mk(POND.w + wallT * 2, depth, wallT, 0, -depth / 2, POND.d / 2 + wallT / 2);
    mk(wallT, depth, POND.d, -POND.w / 2 - wallT / 2, -depth / 2, 0);
    mk(wallT, depth, POND.d, POND.w / 2 + wallT / 2, -depth / 2, 0);
    mk(POND.w + wallT * 2, 0.1, POND.d + wallT * 2, 0, -depth + 0.05, 0);
  }

  // stone rim
  {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const stones = [];
    const inset = 0.0;
    for (let x = -POND.w / 2; x <= POND.w / 2; x += 0.22) {
      stones.push([x + rr(-0.05, 0.05), rr(-0.02, 0.05), -POND.d / 2 - 0.05 + rr(-0.04, 0.04)]);
      stones.push([x + rr(-0.05, 0.05), rr(-0.02, 0.05), POND.d / 2 + 0.05 + rr(-0.04, 0.04)]);
    }
    for (let z = -POND.d / 2; z <= POND.d / 2; z += 0.22) {
      stones.push([-POND.w / 2 - 0.05 + rr(-0.04, 0.04), rr(-0.02, 0.05), z + rr(-0.05, 0.05)]);
      stones.push([POND.w / 2 + 0.05 + rr(-0.04, 0.04), rr(-0.02, 0.05), z + rr(-0.05, 0.05)]);
    }
    const inst = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), stones.length);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    stones.forEach(([x, y, z], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rr(0, 3), rr(0, 3), rr(0, 3));
      dummy.scale.set(rr(0.07, 0.16), rr(0.05, 0.1), rr(0.07, 0.16));
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      c.setHSL(0.66, 0.05, rr(0.4, 0.6));
      inst.setColorAt(i, c);
    });
    inst.instanceColor.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    scene.add(inst);
  }

  /* ---------------- sakura trees ---------------- */
  const branchSegs = [];
  const leaves = [];
  const blossomPalette = [0xffd1dc, 0xffb7c5, 0xff9fbb, 0xf78fb3, 0xffe3ea];
  function growBranch(start, dir, len, radius, depth) {
    const end = start.clone().addScaledVector(dir, len);
    branchSegs.push({ a: start.clone(), b: end.clone(), r: radius });
    if (depth <= 0) {
      const spread = len * 0.8;
      for (let k = 0; k < 8; k++) {
        leaves.push({
          p: end.clone().add(new THREE.Vector3(rr(-spread, spread), rr(-0.4, 0.6) * spread, rr(-spread, spread))),
          s: rr(0.075, 0.15),
        });
      }
      return;
    }
    const n = depth >= 3 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const d = dir.clone();
      d.x += rr(-0.75, 0.75);
      d.z += rr(-0.75, 0.75);
      d.y = Math.max(0.25, d.y + rr(-0.15, 0.35));
      d.normalize();
      growBranch(end, d, len * rr(0.6, 0.78), radius * 0.64, depth - 1);
    }
  }
  const treeDefs = [
    { x: -4.8, z: 0.6, s: 1.25, lean: [0.18, -0.06] },
    { x: 4.6, z: -2.4, s: 1.05, lean: [-0.14, 0.08] },
    { x: 0.9, z: 5.4, s: 0.9, lean: [0.08, -0.12] },
    { x: -3.2, z: -4.8, s: 0.85, lean: [-0.1, 0.06] },
    { x: 5.6, z: 3.0, s: 0.7, lean: [0.12, 0.04] },
  ];
  treeDefs.forEach((def) => {
    const base = new THREE.Vector3(def.x, 0, def.z);
    const dir = new THREE.Vector3(def.lean[0], 1, def.lean[1]).normalize();
    growBranch(base, dir, 0.95 * def.s, 0.1 * def.s, 5);
    const crown = base.clone().addScaledVector(dir, 1.0 * def.s);
    for (let i = 0; i < 26; i++) {
      leaves.push({
        p: crown.clone().add(new THREE.Vector3(rr(-0.55, 0.55), rr(-0.08, 0.5), rr(-0.55, 0.55)).multiplyScalar(def.s)),
        s: rr(0.09, 0.16) * def.s + 0.02,
      });
    }
  });
  {
    const segGeo = new THREE.CylinderGeometry(1, 0.72, 1, 8);
    const segMesh = new THREE.InstancedMesh(segGeo, new THREE.MeshStandardMaterial({ color: 0x5a4136, roughness: 1 }), branchSegs.length);
    const dummy = new THREE.Object3D();
    const up = new THREE.Vector3(0, 1, 0);
    branchSegs.forEach((seg, i) => {
      const dir = seg.b.clone().sub(seg.a);
      const len = dir.length();
      dummy.position.copy(seg.a).add(seg.b).multiplyScalar(0.5);
      dummy.quaternion.setFromUnitVectors(up, dir.normalize());
      dummy.scale.set(seg.r, len, seg.r);
      dummy.updateMatrix();
      segMesh.setMatrixAt(i, dummy.matrix);
    });
    segMesh.castShadow = segMesh.receiveShadow = true;
    segMesh.frustumCulled = false;
    scene.add(segMesh);
  }
  {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.55);
    shape.bezierCurveTo(0.4, 0.3, 0.32, -0.3, 0, -0.55);
    shape.bezierCurveTo(-0.32, -0.3, -0.4, 0.3, 0, 0.55);
    const leafGeo = new THREE.ShapeGeometry(shape, 12);
    const p = leafGeo.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 0.055;
      const k = 1 - Math.min(1, Math.abs(y)) * 0.3;
      col[i * 3] = k; col[i * 3 + 1] = k * 0.9; col[i * 3 + 2] = k * 0.95;
    }
    leafGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const leafMesh = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.72, side: THREE.DoubleSide, vertexColors: true,
      emissive: 0x5c2436, emissiveIntensity: 0.1,
    }), leaves.length);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    const greens = [0x9fbf8f, 0x7da86f, 0xb7cfa2];
    leaves.forEach((b, i) => {
      dummy.position.copy(b.p);
      dummy.rotation.set(rr(0, 6.28), rr(0, 6.28), rr(0, 6.28));
      dummy.scale.setScalar(b.s * rr(0.9, 1.25));
      dummy.updateMatrix();
      leafMesh.setMatrixAt(i, dummy.matrix);
      if (rand() < 0.18) c.setHex(greens[Math.floor(rand() * greens.length)]);
      else c.setHex(blossomPalette[Math.floor(rand() * blossomPalette.length)]);
      leafMesh.setColorAt(i, c);
    });
    leafMesh.instanceColor.needsUpdate = true;
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    leafMesh.frustumCulled = false;
    scene.add(leafMesh);
  }

  /* ---------------- pagoda tower ---------------- */
  {
    const tmatCache = {};
    const tmat = (color, opts = {}) => {
      const k = color + JSON.stringify(opts);
      if (!tmatCache[k]) tmatCache[k] = new THREE.MeshStandardMaterial({
        color, roughness: opts.roughness ?? 0.9, metalness: opts.metalness ?? 0,
        flatShading: opts.flat ?? false, transparent: opts.transparent ?? false,
        opacity: opts.opacity ?? 1, emissive: opts.emissive ?? 0x000000,
        emissiveIntensity: opts.emissiveIntensity ?? 1, side: opts.side ?? THREE.FrontSide,
      });
      return tmatCache[k];
    };

    /* textures: hongawara tiles, shikkui plaster, lacquered wood, shoji paper */
    const tileTex = canvasTex(256, (ctx, s) => {
      ctx.fillStyle = '#39415a'; ctx.fillRect(0, 0, s, s);
      const rows = 8, cols = 8;
      for (let r = 0; r < rows; r++) {
        const y = (r / rows) * s, h = s / rows;
        for (let c = 0; c < cols; c++) {
          const x = ((c + (r % 2) * 0.5) / cols) * s, w = s / cols;
          const g = ctx.createLinearGradient(x, 0, x + w, 0);
          g.addColorStop(0, '#262b40'); g.addColorStop(0.35, '#4a5372');
          g.addColorStop(0.55, '#5a6386'); g.addColorStop(0.75, '#3a4260'); g.addColorStop(1, '#232838');
          ctx.fillStyle = g; ctx.fillRect(x, y, w, h * 0.92);
          ctx.strokeStyle = 'rgba(8,10,18,0.65)'; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x, y + h * 0.08); ctx.lineTo(x, y + h * 0.94); ctx.stroke();
        }
        ctx.fillStyle = 'rgba(6,8,16,0.8)'; ctx.fillRect(0, y + h * 0.93, s, h * 0.08);
      }
    });
    const tileBump = canvasTex(256, (ctx, s) => {
      ctx.fillStyle = '#555'; ctx.fillRect(0, 0, s, s);
      const rows = 8, cols = 8;
      for (let r = 0; r < rows; r++) {
        const y = (r / rows) * s, h = s / rows;
        for (let c = 0; c < cols; c++) {
          const x = ((c + (r % 2) * 0.5) / cols) * s, w = s / cols;
          const g = ctx.createLinearGradient(x, 0, x + w, 0);
          g.addColorStop(0, '#1a1a1a'); g.addColorStop(0.5, '#e0e0e0'); g.addColorStop(1, '#1a1a1a');
          ctx.fillStyle = g; ctx.fillRect(x, y, w, h * 0.9);
        }
        ctx.fillStyle = '#0d0d0d'; ctx.fillRect(0, y + h * 0.9, s, h * 0.1);
      }
    }, { srgb: false });
    const plasterTex = canvasTex(128, (ctx, s) => {
      ctx.fillStyle = '#f2e9d6'; ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        const v = Math.floor(rr(198, 244));
        ctx.fillStyle = `rgba(${v},${v - 8},${v - 24},0.22)`;
        ctx.fillRect(rand() * s, rand() * s, rr(1, 3), rr(1, 3));
      }
      ctx.fillStyle = 'rgba(118,98,68,0.10)'; ctx.fillRect(0, s * 0.86, s, s * 0.14);
    });
    const redWoodTex = canvasTex(128, (ctx, s) => {
      ctx.fillStyle = '#a63d2b'; ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 60; i++) {
        const x = rand() * s;
        ctx.strokeStyle = `rgba(${Math.floor(rr(88, 148))},${Math.floor(rr(28, 58))},${Math.floor(rr(18, 38))},${rr(0.16, 0.4)})`;
        ctx.lineWidth = rr(0.5, 2.5);
        ctx.beginPath(); ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + rr(-6, 6), s * 0.33, x + rr(-6, 6), s * 0.66, x + rr(-4, 4), s);
        ctx.stroke();
      }
    });
    const darkWoodTex = canvasTex(128, (ctx, s) => {
      ctx.fillStyle = '#4a3426'; ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 70; i++) {
        const x = rand() * s;
        ctx.strokeStyle = `rgba(${Math.floor(rr(18, 48))},${Math.floor(rr(12, 28))},${Math.floor(rr(8, 20))},${rr(0.2, 0.5)})`;
        ctx.lineWidth = rr(0.5, 2);
        ctx.beginPath(); ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + rr(-5, 5), s * 0.3, x + rr(-5, 5), s * 0.7, x + rr(-3, 3), s);
        ctx.stroke();
      }
    });
    const shojiTex = canvasTex(128, (ctx, s) => {
      ctx.fillStyle = '#f6d59a'; ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(255,255,255,${rr(0.03, 0.1)})`;
        ctx.fillRect(rand() * s, rand() * s, rr(2, 6), rr(2, 6));
      }
      ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 3;
      for (let i = 0; i <= 4; i++) {
        ctx.beginPath(); ctx.moveTo((i / 4) * s, 0); ctx.lineTo((i / 4) * s, s); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, (i / 4) * s); ctx.lineTo(s, (i / 4) * s); ctx.stroke();
      }
    });

    /* curved hip roof with upturned corners */
    function roofGeometry(half, height, lift, seg = 18) {
      const positions = [], uvs = [], indices = [];
      for (let i = 0; i <= seg; i++) {
        const u = (i / seg) * 2 - 1;
        for (let j = 0; j <= seg; j++) {
          const v = (j / seg) * 2 - 1;
          const m = Math.max(Math.abs(u), Math.abs(v));
          const h = Math.pow(1 - m, 1.7) * height;
          const corner = Math.pow(Math.abs(u) * Math.abs(v), 4) * lift;
          positions.push(u * half, h + corner, v * half);
          uvs.push((u + 1) / 2, (v + 1) / 2);
        }
      }
      for (let i = 0; i < seg; i++) {
        for (let j = 0; j < seg; j++) {
          const a = i * (seg + 1) + j;
          const b = a + seg + 1;
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    }
    function roofRim(half, lift) {
      const pts = [];
      const n = 10;
      for (let side = 0; side < 4; side++) {
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          let u, v;
          if (side === 0) { u = t * 2 - 1; v = 1; }
          else if (side === 1) { u = 1; v = 1 - t * 2; }
          else if (side === 2) { u = 1 - t * 2; v = -1; }
          else { u = -1; v = t * 2 - 1; }
          pts.push(new THREE.Vector3(u * half, Math.pow(Math.abs(u) * Math.abs(v), 4) * lift, v * half));
        }
      }
      return new THREE.CatmullRomCurve3(pts, true);
    }

    const temple = new THREE.Group();
    temple.position.set(-4.8, 0, -3.0);
    temple.rotation.y = 0.85;
    temple.scale.setScalar(1.6);
    scene.add(temple);

    const gold = 0xd9a44a;
    const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.95 });
    const redWoodMat = new THREE.MeshStandardMaterial({ map: redWoodTex, roughness: 0.72 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ map: darkWoodTex, roughness: 0.85 });
    const shojiMat = new THREE.MeshStandardMaterial({ map: shojiTex, emissive: 0xffa040, emissiveIntensity: 0.5, roughness: 0.9 });

    function tileMaterial(repeat) {
      const map = tileTex.clone();
      map.repeat.set(repeat, repeat * 0.7); map.needsUpdate = true;
      const bump = tileBump.clone();
      bump.repeat.copy(map.repeat); bump.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.82, side: THREE.DoubleSide });
    }
    function addRoof(half, height, lift, y, repeat) {
      const roof = new THREE.Mesh(roofGeometry(half, height, lift), tileMaterial(repeat));
      roof.position.y = y;
      roof.castShadow = roof.receiveShadow = true;
      temple.add(roof);
      const rim = new THREE.Mesh(new THREE.TubeGeometry(roofRim(half, lift), 90, 0.016, 5, true), tmat(0x252a3e, { roughness: 0.7 }));
      rim.position.y = y;
      temple.add(rim);
      for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        addMesh(temple, new THREE.ConeGeometry(0.022, 0.1, 4), 0x252a3e, sx * half, y + lift + 0.03, sz * half, { flat: true, roughness: 0.7 });
      }
    }
    function addShoji(x, y, z, w, h, ry = 0) {
      const frame = new THREE.Group();
      frame.position.set(x, y, z);
      frame.rotation.y = ry;
      frame.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), shojiMat));
      for (let i = 1; i < 3; i++) addMesh(frame, new THREE.BoxGeometry(0.007, h, 0.007), 0x4a3426, -w / 2 + (i / 3) * w, 0, 0.005);
      addMesh(frame, new THREE.BoxGeometry(w + 0.025, 0.014, 0.012), 0x4a3426, 0, h / 2, 0.005);
      addMesh(frame, new THREE.BoxGeometry(w + 0.025, 0.014, 0.012), 0x4a3426, 0, -h / 2, 0.005);
      temple.add(frame);
      return frame;
    }

    /* stone plinth + steps */
    addMesh(temple, new THREE.BoxGeometry(1.5, 0.16, 1.5), 0x8d8a99, 0, 0.08, 0, { roughness: 1 });
    addMesh(temple, new THREE.BoxGeometry(0.6, 0.07, 0.22), 0x8d8a99, 0, 0.035, 0.84, { roughness: 1 });
    addMesh(temple, new THREE.BoxGeometry(0.9, 0.07, 0.18), 0x8d8a99, 0, 0.105, 0.76, { roughness: 1 });

    /* veranda deck */
    addMesh(temple, new THREE.BoxGeometry(1.18, 0.06, 1.18), 0x4a3426, 0, 0.2, 0, { material: darkWoodMat });

    /* first storey */
    addMesh(temple, new THREE.BoxGeometry(0.82, 0.5, 0.82), 0xf2e9d6, 0, 0.5, 0, { material: plasterMat });
    const pillarGeo = new THREE.CylinderGeometry(0.042, 0.05, 0.55, 10);
    for (const [px, pz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42], [0, 0.42], [0, -0.42]]) {
      addMesh(temple, pillarGeo, 0xb8402f, px, 0.5, pz, { material: redWoodMat });
    }
    addMesh(temple, new THREE.BoxGeometry(0.3, 0.32, 0.03), 0x3a2a20, 0, 0.44, 0.425, { material: darkWoodMat });
    for (const [sx, sy] of [[-0.07, 0.38], [0.07, 0.38], [-0.07, 0.5], [0.07, 0.5]]) {
      addMesh(temple, new THREE.SphereGeometry(0.012, 8, 6), gold, sx, sy, 0.445, { metalness: 0.8, roughness: 0.3 });
    }
    addShoji(-0.415, 0.5, 0, 0.26, 0.28, -Math.PI / 2);
    addShoji(0.415, 0.5, 0, 0.26, 0.28, Math.PI / 2);
    addShoji(0, 0.5, -0.415, 0.26, 0.28, Math.PI);

    /* bracket layer */
    addMesh(temple, new THREE.BoxGeometry(0.94, 0.05, 0.94), 0xb8402f, 0, 0.8, 0, { material: redWoodMat });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      addMesh(temple, new THREE.BoxGeometry(0.06, 0.05, 0.05), 0xd8c9a8, Math.cos(a) * 0.44, 0.845, Math.sin(a) * 0.44);
    }
    addRoof(0.95, 0.26, 0.085, 0.88, 3);

    /* eave bells */
    for (const s of [-1, 1]) {
      const bell = new THREE.Group();
      bell.position.set(s * 0.62, 0.78, 0.62);
      addMesh(bell, new THREE.CylinderGeometry(0.004, 0.004, 0.07, 4), gold, 0, -0.035, 0, { metalness: 0.8, roughness: 0.4 });
      addMesh(bell, new THREE.ConeGeometry(0.028, 0.05, 8), gold, 0, -0.09, 0, { metalness: 0.8, roughness: 0.35 });
      temple.add(bell);
    }

    /* second storey + balcony */
    addMesh(temple, new THREE.BoxGeometry(0.78, 0.04, 0.78), 0x4a3426, 0, 0.99, 0, { material: darkWoodMat });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      addMesh(temple, new THREE.BoxGeometry(0.018, 0.1, 0.018), 0xb8402f, Math.cos(a) * 0.37, 1.04, Math.sin(a) * 0.37, { material: redWoodMat });
    }
    addMesh(temple, new THREE.BoxGeometry(0.76, 0.015, 0.02), 0xb8402f, 0, 1.1, 0.37, { material: redWoodMat });
    addMesh(temple, new THREE.BoxGeometry(0.76, 0.015, 0.02), 0xb8402f, 0, 1.1, -0.37, { material: redWoodMat });
    addMesh(temple, new THREE.BoxGeometry(0.02, 0.015, 0.76), 0xb8402f, 0.37, 1.1, 0, { material: redWoodMat });
    addMesh(temple, new THREE.BoxGeometry(0.02, 0.015, 0.76), 0xb8402f, -0.37, 1.1, 0, { material: redWoodMat });
    addMesh(temple, new THREE.BoxGeometry(0.5, 0.34, 0.5), 0xf2e9d6, 0, 1.17, 0, { material: plasterMat });
    for (const [px, pz] of [[-0.26, -0.26], [0.26, -0.26], [-0.26, 0.26], [0.26, 0.26]]) {
      addMesh(temple, new THREE.CylinderGeometry(0.028, 0.032, 0.38, 8), 0xb8402f, px, 1.17, pz, { material: redWoodMat });
    }
    addShoji(0, 1.17, 0.255, 0.2, 0.18);
    addShoji(0, 1.17, -0.255, 0.2, 0.18, Math.PI);
    addMesh(temple, new THREE.BoxGeometry(0.58, 0.04, 0.58), 0xb8402f, 0, 1.34, 0, { material: redWoodMat });
    addRoof(0.72, 0.2, 0.06, 1.36, 2.2);

    /* third storey */
    addMesh(temple, new THREE.BoxGeometry(0.36, 0.24, 0.36), 0xf2e9d6, 0, 1.52, 0, { material: plasterMat });
    for (const [px, pz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
      addMesh(temple, new THREE.CylinderGeometry(0.02, 0.024, 0.28, 6), 0xb8402f, px, 1.52, pz, { material: redWoodMat });
    }
    addMesh(temple, new THREE.BoxGeometry(0.44, 0.035, 0.44), 0xb8402f, 0, 1.63, 0, { material: redWoodMat });
    addRoof(0.52, 0.16, 0.045, 1.66, 1.5);

    /* sorin finial */
    addMesh(temple, new THREE.BoxGeometry(0.1, 0.05, 0.1), 0x2a2f44, 0, 1.83, 0, { roughness: 0.7 });
    addMesh(temple, new THREE.CylinderGeometry(0.012, 0.014, 0.36, 6), gold, 0, 2.02, 0, { metalness: 0.8, roughness: 0.3 });
    for (let i = 0; i < 3; i++) {
      const ring = addMesh(temple, new THREE.TorusGeometry(0.052 - i * 0.012, 0.008, 6, 16), gold, 0, 1.94 + i * 0.05, 0, { metalness: 0.8, roughness: 0.3 });
      ring.rotation.x = Math.PI / 2;
    }
    addMesh(temple, new THREE.ConeGeometry(0.03, 0.08, 8), gold, 0, 2.14, 0, { metalness: 0.8, roughness: 0.3 });
    addMesh(temple, new THREE.SphereGeometry(0.035, 10, 8), gold, 0, 2.21, 0, { metalness: 0.8, roughness: 0.3 });

    const warm = new THREE.PointLight(0xffb46b, 2.4, 3.0, 2);
    warm.position.set(0, 0.5, 0.35);
    temple.add(warm);
    const warm2 = new THREE.PointLight(0xffa860, 1.2, 2.2, 2);
    warm2.position.set(0, 1.25, 0.4);
    temple.add(warm2);
  }
  /* ---------------- torii + lanterns ---------------- */
  {
    const t = new THREE.Group();
    t.position.set(0, 0, -3.9);
    scene.add(t);
    const red = 0xb8402f;
    for (const s of [-1, 1]) addMesh(t, new THREE.CylinderGeometry(0.09, 0.12, 1.5, 10), red, s * 0.62, 0.75, 0);
    addMesh(t, new THREE.BoxGeometry(1.85, 0.12, 0.16), red, 0, 1.52, 0);
    addMesh(t, new THREE.BoxGeometry(1.5, 0.08, 0.12), red, 0, 1.24, 0);
    addMesh(t, new THREE.BoxGeometry(0.16, 0.2, 0.06), 0x2a2030, 0, 1.38, 0.03, { cast: false });
    for (const s of [-1, 1]) {
      const end = addMesh(t, new THREE.BoxGeometry(0.22, 0.09, 0.14), red, s * 1.02, 1.56, 0);
      end.rotation.z = s * -0.18;
    }
  }
  function makeLantern(x, z) {
    const l = new THREE.Group();
    l.position.set(x, 0, z);
    scene.add(l);
    const stone = 0x8d8a99;
    addMesh(l, new THREE.CylinderGeometry(0.18, 0.24, 0.14, 6), stone, 0, 0.07, 0, { flat: true, roughness: 1 });
    addMesh(l, new THREE.CylinderGeometry(0.07, 0.09, 0.36, 6), stone, 0, 0.32, 0, { roughness: 1 });
    addMesh(l, new THREE.BoxGeometry(0.26, 0.06, 0.26), stone, 0, 0.53, 0, { roughness: 1 });
    addMesh(l, new THREE.BoxGeometry(0.18, 0.18, 0.18), 0xffd9a0, 0, 0.65, 0, { emissive: 0xff9a40, emissiveIntensity: 0.9, cast: false });
    const cap = addMesh(l, new THREE.ConeGeometry(0.22, 0.14, 4), stone, 0, 0.81, 0, { flat: true, roughness: 1 });
    cap.rotation.y = Math.PI / 4;
    addMesh(l, new THREE.SphereGeometry(0.045, 10, 8), stone, 0, 0.92, 0);
    const lamp = new THREE.PointLight(0xffb35c, 3.2, 4.5, 2);
    lamp.position.set(0, 0.65, 0);
    l.add(lamp);
    return l;
  }
  makeLantern(-3.3, 2.1);
  makeLantern(3.5, 0.6);

  /* ---------------- koi under the water ---------------- */
  const kois = [];
  {
    const defs = [
      { body: 0xff7a3d, fin: 0xffe6d6, r: 1.5, speed: 0.35, dir: 1, off: 0 },
      { body: 0xfff3ea, fin: 0xff8a4a, r: 1.05, speed: 0.45, dir: -1, off: 2.1 },
      { body: 0xffc04d, fin: 0xfff0c0, r: 0.7, speed: 0.55, dir: 1, off: 4.2 },
    ];
    for (const d of defs) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshStandardMaterial({ color: d.body, roughness: 0.5 }));
      body.scale.set(0.22, 0.07, 0.1);
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: d.fin, roughness: 0.5 }));
      head.scale.set(0.09, 0.05, 0.065);
      head.position.x = 0.16;
      g.add(head);
      const tailMat = new THREE.MeshStandardMaterial({ color: d.fin, roughness: 0.65, side: THREE.DoubleSide });
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.15, 8), tailMat);
      tail.rotation.z = Math.PI / 2;
      tail.position.x = -0.25;
      tail.scale.z = 0.35;
      g.add(tail);
      g.position.y = -0.55;
      scene.add(g);
      kois.push({ g, tail, r: d.r, speed: d.speed, dir: d.dir, phase: rr(0, 6.28), off: d.off });
    }
  }

  /* ---------------- lily pads + floating lanterns ---------------- */
  const pads = [];
  {
    const padMat = new THREE.MeshStandardMaterial({ color: 0x5f8f52, roughness: 0.85 });
    const padGeo = new THREE.CircleGeometry(1, 32, 0.35, 5.5);
    const spots = [[-1.3, 0.7, 0.24], [1.4, -0.9, 0.2], [0.3, 1.1, 0.17], [-0.9, -1.0, 0.15], [1.7, 0.8, 0.13]];
    for (const [x, z, r] of spots) {
      const m = new THREE.Mesh(padGeo, padMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = rr(0, 6.28);
      m.scale.setScalar(r);
      m.position.set(x, -0.15, z);
      m.receiveShadow = true;
      scene.add(m);
      pads.push({ m, x, z });
    }
    // a lotus on one pad
    const lotus = new THREE.Group();
    for (let k = 0; k < 7; k++) {
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.09, 8),
        new THREE.MeshStandardMaterial({ color: 0xffb7cd, roughness: 0.7, emissive: 0x552233, emissiveIntensity: 0.3 }));
      const a = (k / 7) * Math.PI * 2;
      petal.position.set(-1.3 + Math.cos(a) * 0.035, -0.1, 0.7 + Math.sin(a) * 0.035);
      petal.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      lotus.add(petal);
    }
    scene.add(lotus);
  }

  const pondPetals = [];
  {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.5);
    shape.bezierCurveTo(0.35, 0.28, 0.3, -0.28, 0, -0.5);
    shape.bezierCurveTo(-0.3, -0.28, -0.35, 0.28, 0, 0.5);
    const geo = new THREE.ShapeGeometry(shape, 6);
    geo.scale(0.05, 0.05, 0.05);
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: blossomPalette[i % blossomPalette.length], side: THREE.DoubleSide, roughness: 0.9,
      }));
      m.rotation.x = -Math.PI / 2 + rr(-0.1, 0.1);
      scene.add(m);
      pondPetals.push({ m, a: rr(0, 6.28), rx: rr(0.4, 2.0), rz: rr(0.3, 1.3), speed: rr(0.01, 0.04) * (rand() < 0.5 ? -1 : 1) });
    }
  }

  const floatLanterns = [];
  {
    for (const [x, z] of [[-1.8, -0.6], [1.9, 0.2]]) {
      const l = new THREE.Group();
      addMesh(l, new THREE.CylinderGeometry(0.09, 0.11, 0.05, 6), 0x6b4a33, 0, 0, 0);
      addMesh(l, new THREE.BoxGeometry(0.11, 0.12, 0.11), 0xffe0b0, 0, 0.08, 0, { emissive: 0xffa040, emissiveIntensity: 1.1, cast: false });
      const cap = addMesh(l, new THREE.ConeGeometry(0.1, 0.07, 4), 0x6b4a33, 0, 0.17, 0);
      cap.rotation.y = Math.PI / 4;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffc070, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
      glow.scale.setScalar(0.5);
      glow.position.y = 0.08;
      l.add(glow);
      l.position.set(x, -0.14, z);
      scene.add(l);
      floatLanterns.push({ l, x, z, phase: rr(0, 6.28) });
    }
  }

  /* ---------------- falling petals: an endless loop ---------------- */
  const PETALS = 420;
  const petals = [];
  let petalMesh;
  const petalDummy = new THREE.Object3D();
  function spawnPetal(p, anywhere = false) {
    if (rand() < 0.72) {
      const tree = treeDefs[Math.floor(rand() * treeDefs.length)];
      p.x = tree.x + rr(-1.6, 1.6);
      p.z = tree.z + rr(-1.6, 1.6);
      p.y = anywhere ? rr(0, 6.5) : rr(2.4, 5.0);
    } else {
      const a = rr(0, Math.PI * 2), r = rr(3, 11);
      p.x = Math.cos(a) * r;
      p.z = Math.sin(a) * r;
      p.y = anywhere ? rr(0, 7) : rr(4.5, 7);
    }
  }
  {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.55);
    shape.bezierCurveTo(0.4, 0.3, 0.32, -0.3, 0, -0.55);
    shape.bezierCurveTo(-0.32, -0.3, -0.4, 0.3, 0, 0.55);
    const geo = new THREE.ShapeGeometry(shape, 8);
    geo.scale(0.06, 0.06, 0.06);
    petalMesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide, emissive: 0x8a3a55, emissiveIntensity: 0.16,
    }), PETALS);
    const c = new THREE.Color();
    for (let i = 0; i < PETALS; i++) {
      const p = {
        x: 0, z: 0, y: rr(0, 7),
        fall: rr(0.35, 0.75), sway: rr(0.15, 0.55), freq: rr(0.4, 1.1),
        phase: rr(0, 6.28), spin: rr(-1.8, 1.8), spin2: rr(-1.8, 1.8), size: rr(0.5, 1.0),
      };
      spawnPetal(p, true);
      petals.push(p);
      c.setHex(blossomPalette[i % blossomPalette.length]);
      petalMesh.setColorAt(i, c);
    }
    petalMesh.instanceColor.needsUpdate = true;
    petalMesh.frustumCulled = false;
    scene.add(petalMesh);
  }

  /* ---------------- motes ---------------- */
  const MOTES = 80;
  const moteData = [];
  let motePoints;
  {
    for (let i = 0; i < MOTES; i++) {
      moteData.push({ x: rr(-9, 9), z: rr(-9, 9), y0: rr(0, 7), speed: rr(0.06, 0.2), phase: rr(0, 6.28), sway: rr(0.15, 0.5) });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
    motePoints = new THREE.Points(geo, new THREE.PointsMaterial({
      map: glowTex, color: 0xffd7e8, size: 0.18, transparent: true, opacity: 0.55,
      depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
    motePoints.frustumCulled = false;
    scene.add(motePoints);
  }

  /* ---------------- per-frame ---------------- */
  function update(t, dt, water) {
    for (const k of kois) {
      k.phase += dt * k.speed * k.dir;
      const a = k.phase;
      k.g.position.x = Math.cos(a) * k.r;
      k.g.position.z = Math.sin(a) * k.r * 0.62;
      const vx = -Math.sin(a) * k.r * k.dir;
      const vz = Math.cos(a) * k.r * 0.62 * k.dir;
      k.g.rotation.y = Math.atan2(-vz, vx);
      k.tail.rotation.y = Math.sin(t * 9 + k.off) * 0.5;
    }
    if (water) {
      for (const p of pads) {
        const h = water.heightAt(p.x, p.z);
        if (h !== null) p.m.position.y = h + 0.012;
      }
      for (const f of floatLanterns) {
        const h = water.heightAt(f.x, f.z);
        if (h !== null) f.l.position.y = h + Math.sin(t * 1.1 + f.phase) * 0.01;
      }
    }
    for (let i = 0; i < petals.length; i++) {
      const p = petals[i];
      p.y -= p.fall * dt;
      if (p.y < -0.55) spawnPetal(p);
      const swayX = Math.sin(t * p.freq + p.phase) * p.sway;
      const swayZ = Math.cos(t * p.freq * 0.8 + p.phase) * p.sway;
      petalDummy.position.set(p.x + swayX, p.y, p.z + swayZ);
      petalDummy.rotation.set(t * p.spin * 0.8 + p.phase, t * p.spin2 + p.phase, Math.sin(t * p.freq + p.phase) * 1.4);
      petalDummy.scale.setScalar(p.size);
      petalDummy.updateMatrix();
      petalMesh.setMatrixAt(i, petalDummy.matrix);
    }
    petalMesh.instanceMatrix.needsUpdate = true;
    for (const p of pondPetals) {
      p.a += p.speed * dt;
      const x = Math.cos(p.a) * p.rx, z = Math.sin(p.a) * p.rz;
      p.m.position.x = x;
      p.m.position.z = z;
      const h = water ? water.heightAt(x, z) : null;
      if (h !== null) p.m.position.y = h + 0.012;
      p.m.rotation.z += p.speed * dt;
    }
    const arr = motePoints.geometry.attributes.position.array;
    for (let i = 0; i < MOTES; i++) {
      const m = moteData[i];
      arr[i * 3] = m.x + Math.sin(t * 0.4 + m.phase) * m.sway;
      arr[i * 3 + 1] = ((m.y0 + t * m.speed) % 7) - 3;
      arr[i * 3 + 2] = m.z + Math.cos(t * 0.33 + m.phase) * m.sway;
    }
    motePoints.geometry.attributes.position.needsUpdate = true;
    cloudGroup.rotation.y = t * 0.005;
  }

  return { update, POND };
}

function addMesh(parent, geo, color, x, y, z, opts = {}) {
  const m = new THREE.Mesh(geo, opts.material ?? new THREE.MeshStandardMaterial({
    color, roughness: opts.roughness ?? 0.9, metalness: opts.metalness ?? 0,
    flatShading: opts.flat ?? false, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.emissiveIntensity ?? 1,
  }));
  m.position.set(x, y, z);
  m.castShadow = opts.cast ?? true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}