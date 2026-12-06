import * as THREE from 'three';
import { canvasTex, makeRng } from './util.js';

/* the pagoda tower: curved tiled roofs, plaster walls, lacquered wood, shoji windows */
export function buildPagoda(scene, { heightAt, x = 0, z = 0, rotation = 0, scale = 1.6 }) {
  const { rand, rr } = makeRng(24680);
  const addMesh = (parent, geo, color, px, py, pz, opts = {}) => {
    const m = new THREE.Mesh(geo, opts.material ?? new THREE.MeshStandardMaterial({
      color, roughness: opts.roughness ?? 0.9, metalness: opts.metalness ?? 0,
      flatShading: opts.flat ?? false, emissive: opts.emissive ?? 0x000000,
      emissiveIntensity: opts.emissiveIntensity ?? 1,
    }));
    m.position.set(px, py, pz);
    m.castShadow = opts.cast ?? true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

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
}
