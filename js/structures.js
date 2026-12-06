import * as THREE from 'three';
import { makeRng, fbm, canvasTex, normalMapFromHeight, heightCanvas, mergeGeometries } from './util.js';

export function buildStructures(scene, { heightAt, waterLevelAt }) {
  const { rand, rr } = makeRng(555123);
  const group = new THREE.Group();
  scene.add(group);
  const flickers = [];
  const floaters = [];

  /* ---------------- shared stone material ---------------- */
  const graniteHeight = heightCanvas(256, (ctx, s) => {
    const img = ctx.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const v = 110 + (fbm(x * 0.08, y * 0.08, 4) - 0.5) * 120 + (fbm(x * 0.45, y * 0.45, 2) - 0.5) * 45;
      const i = (y * s + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v));
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  });
  const graniteNormal = normalMapFromHeight(graniteHeight, 1.4);
  const graniteMat = new THREE.MeshStandardMaterial({
    color: 0x948f88, roughness: 0.92, normalMap: graniteNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.9 });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x53663c, roughness: 1, flatShading: true });

  /* ---------------- torii (Myojin style, ~4.2 m) ---------------- */
  {
    const torii = new THREE.Group();
    torii.position.set(0, heightAt(0, -8.4), -8.4);
    group.add(torii);

    const redMat = new THREE.MeshStandardMaterial({ color: 0xbb3520, roughness: 0.62 });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x26201d, roughness: 0.7 });

    // kamebara base stones
    for (const s of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.28, 10), darkStoneMat);
      base.position.set(s * 1.72, 0.14, 0);
      base.castShadow = base.receiveShadow = true;
      torii.add(base);
    }
    // columns, tapering, tilted slightly inward
    for (const s of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 3.3, 14), redMat);
      col.position.set(s * 1.68, 1.9, 0);
      col.rotation.z = s * 0.02;
      col.castShadow = col.receiveShadow = true;
      torii.add(col);
    }
    // nuki (tie beam) extending past the columns + kusabi wedges
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.24, 0.22), redMat);
    nuki.position.set(0, 2.72, 0);
    nuki.castShadow = true;
    torii.add(nuki);
    for (const s of [-1, 1]) {
      const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.26), redMat);
      wedge.position.set(s * 1.93, 2.72, 0);
      wedge.castShadow = true;
      torii.add(wedge);
    }
    // gakuzuka plaque
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.1), blackMat);
    plaque.position.set(0, 3.12, 0.02);
    plaque.castShadow = true;
    torii.add(plaque);
    addGoldFrame(torii, 0.34, 0.44, 3.12, 0.075);
    // kasagi: curved top beam (main + upturned ends) with a black shimaki cap
    const kasagiMain = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.26, 0.34), redMat);
    kasagiMain.position.set(0, 3.62, 0);
    kasagiMain.castShadow = true;
    torii.add(kasagiMain);
    for (const s of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.24, 0.33), redMat);
      end.position.set(s * 2.5, 3.68, 0);
      end.rotation.z = s * -0.16;
      end.castShadow = true;
      torii.add(end);
    }
    const shimaki = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.14, 0.38), blackMat);
    shimaki.position.set(0, 3.8, 0);
    shimaki.castShadow = true;
    torii.add(shimaki);
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.13, 0.37), blackMat);
      cap.position.set(s * 2.55, 3.87, 0);
      cap.rotation.z = s * -0.16;
      cap.castShadow = true;
      torii.add(cap);
    }

    function addGoldFrame(parent, w, h, y, z) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, 0.02),
        new THREE.MeshStandardMaterial({ color: 0xb08a3e, metalness: 0.7, roughness: 0.4 }));
      frame.position.set(0, y, z);
      parent.add(frame);
    }
  }

  /* ---------------- ishidoro stone lanterns ---------------- */
  function buildLantern(scale = 1) {
    const l = new THREE.Group();

    // kiso: stepped base
    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * scale, 0.4 * scale, 0.16 * scale, 6), graniteMat);
    base1.position.y = 0.08 * scale;
    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * scale, 0.32 * scale, 0.12 * scale, 6), graniteMat);
    base2.position.y = 0.22 * scale;
    l.add(base1, base2);

    // sao: shaft with entasis (lathe profile)
    const prof = [];
    const H = 0.6 * scale;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const r = (0.075 + 0.03 * Math.sin(t * Math.PI * 0.9) - t * 0.02) * scale;
      prof.push(new THREE.Vector2(Math.max(0.02, r), 0.28 * scale + t * H));
    }
    const sao = new THREE.Mesh(new THREE.LatheGeometry(prof, 10), graniteMat);
    l.add(sao);

    // nakadai cushion
    const naka = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.14 * scale, 0.1 * scale, 6), graniteMat);
    naka.position.y = 0.93 * scale;
    l.add(naka);

    // hibukuro firebox: posts + plates + emissive inner paper
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.13 * scale, 0.13 * scale, 0.2 * scale, 12),
      new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffa040, emissiveIntensity: 1.4, roughness: 0.8 }));
    inner.position.y = 1.1 * scale;
    l.add(inner);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.045 * scale, 0.24 * scale, 0.045 * scale), graniteMat);
      post.position.set(Math.cos(a) * 0.16 * scale, 1.1 * scale, Math.sin(a) * 0.16 * scale);
      post.castShadow = true;
      l.add(post);
    }
    const plateTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.18 * scale, 0.05 * scale, 6), graniteMat);
    plateTop.position.y = 1.24 * scale;
    const plateBot = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale, 0.2 * scale, 0.05 * scale, 6), graniteMat);
    plateBot.position.y = 0.97 * scale;
    l.add(plateTop, plateBot);

    // kasa roof with upswept ridges
    const kasa = new THREE.Mesh(new THREE.ConeGeometry(0.46 * scale, 0.26 * scale, 6), graniteMat);
    kasa.position.y = 1.38 * scale;
    kasa.castShadow = true;
    l.add(kasa);
    const eave = new THREE.Mesh(new THREE.CylinderGeometry(0.46 * scale, 0.5 * scale, 0.05 * scale, 6), graniteMat);
    eave.position.y = 1.27 * scale;
    l.add(eave);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.03 * scale, 0.3 * scale, 0.05 * scale), graniteMat);
      ridge.position.set(Math.cos(a) * 0.34 * scale, 1.44 * scale, Math.sin(a) * 0.34 * scale);
      ridge.rotation.set(Math.sin(a) * 0.5, -a, Math.cos(a) * 0.5);
      l.add(ridge);
    }

    // hoju finial
    const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.07 * scale, 12, 10), graniteMat);
    jewel.position.y = 1.6 * scale;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.05 * scale, 0.08 * scale, 8), graniteMat);
    flame.position.y = 1.53 * scale;
    l.add(jewel, flame);

    // moss on the lower north faces
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mossMat);
      const a = rr(0, Math.PI * 2);
      m.position.set(Math.cos(a) * rr(0.1, 0.3) * scale, rr(0.05, 0.3) * scale, Math.sin(a) * rr(0.1, 0.3) * scale);
      m.scale.set(rr(0.05, 0.13) * scale, rr(0.015, 0.04) * scale, rr(0.04, 0.1) * scale);
      l.add(m);
    }

    // real warm light
    const light = new THREE.PointLight(0xffb46b, 3.2 * scale, 5 * scale, 2);
    light.position.y = 1.1 * scale;
    l.add(light);
    flickers.push({ light, base: light.intensity, phase: rr(0, 6.28) });

    l.traverse((o) => { if (o.isMesh) { o.castShadow = o.castShadow ?? true; o.receiveShadow = true; } });
    return l;
  }

  for (const [x, z, s] of [[-4.6, 3.2, 1.0], [6.8, -0.8, 1.0], [-1.5, -6.0, 0.9]]) {
    const l = buildLantern(s);
    l.position.set(x, heightAt(x, z), z);
    l.rotation.y = rr(0, Math.PI * 2);
    group.add(l);
  }

  /* ---------------- floating paper lanterns ---------------- */
  for (const [x, z] of [[1.8, 1.4], [-2.4, -0.8], [0.6, -2.2]]) {
    const l = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.06, 8),
      new THREE.MeshStandardMaterial({ color: 0x5a4130, roughness: 0.9 }));
    l.add(base);
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xffe0b0, emissive: 0xffa040, emissiveIntensity: 1.3, roughness: 0.85 }));
    paper.position.y = 0.14;
    l.add(paper);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.1, 4),
      new THREE.MeshStandardMaterial({ color: 0x5a4130, roughness: 0.9 }));
    cap.position.y = 0.3;
    cap.rotation.y = Math.PI / 4;
    l.add(cap);
    const light = new THREE.PointLight(0xffb35c, 1.4, 3, 2);
    light.position.y = 0.14;
    l.add(light);
    flickers.push({ light, base: light.intensity, phase: rr(0, 6.28) });
    l.position.set(x, waterLevelAt ? waterLevelAt(x, z) ?? -0.16 : -0.16, z);
    group.add(l);
    floaters.push({ l, x, z, phase: rr(0, 6.28) });
  }

  function update(t, dt, water) {
    for (const f of flickers) {
      f.light.intensity = f.base * (0.9 + 0.1 * Math.sin(t * 7.3 + f.phase) * Math.sin(t * 3.1 + f.phase * 2.0));
    }
    for (const f of floaters) {
      const h = water ? water.heightAt(f.x, f.z) : null;
      if (h !== null) f.l.position.y = h + Math.sin(t * 1.1 + f.phase) * 0.012;
    }
  }

  return { group, update };
}