import * as THREE from 'three';
import { makeRng, fbm, normalMapFromHeight, heightCanvas, sweepTube } from './util.js';

export function buildStructures(scene, { heightAt, boundary }) {
  const { rand, rr } = makeRng(555123);
  const group = new THREE.Group();
  scene.add(group);
  const flickers = [];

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

  /* ---------------- torii (Myojin style, 4.2 m) ---------------- */
  const toriiGroup = new THREE.Group();
  toriiGroup.name = 'torii';
  toriiGroup.position.set(0, heightAt(0, -8.4), -8.4);
  group.add(toriiGroup);
  {
    const redMat = new THREE.MeshStandardMaterial({ color: 0xbb3520, roughness: 0.62 });
    const blackMat = new THREE.MeshStandardMaterial({ color: 0x26201d, roughness: 0.7 });

    for (const s of [-1, 1]) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.28, 10), darkStoneMat);
      base.position.set(s * 1.72, 0.14, 0);
      base.castShadow = base.receiveShadow = true;
      toriiGroup.add(base);
    }
    for (const s of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 3.3, 14), redMat);
      col.position.set(s * 1.68, 1.9, 0);
      col.rotation.z = s * 0.02;
      col.castShadow = col.receiveShadow = true;
      toriiGroup.add(col);
    }
    const nuki = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.24, 0.22), redMat);
    nuki.position.set(0, 2.72, 0);
    nuki.castShadow = true;
    toriiGroup.add(nuki);
    for (const s of [-1, 1]) {
      const wedge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.26), redMat);
      wedge.position.set(s * 1.93, 2.72, 0);
      wedge.castShadow = true;
      toriiGroup.add(wedge);
    }
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.1), blackMat);
    plaque.position.set(0, 3.12, 0.02);
    plaque.castShadow = true;
    toriiGroup.add(plaque);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.02), new THREE.MeshStandardMaterial({ color: 0xb08a3e, metalness: 0.7, roughness: 0.4 }));
    frame.position.set(0, 3.12, 0.075);
    toriiGroup.add(frame);

    const kasagiMain = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.26, 0.34), redMat);
    kasagiMain.position.set(0, 3.62, 0);
    kasagiMain.castShadow = true;
    toriiGroup.add(kasagiMain);
    for (const s of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.24, 0.33), redMat);
      end.position.set(s * 2.5, 3.68, 0);
      end.rotation.z = s * -0.16;
      end.castShadow = true;
      toriiGroup.add(end);
    }
    const shimaki = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.14, 0.38), blackMat);
    shimaki.position.set(0, 3.8, 0);
    shimaki.castShadow = true;
    toriiGroup.add(shimaki);
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.13, 0.37), blackMat);
      cap.position.set(s * 2.55, 3.87, 0);
      cap.rotation.z = s * -0.16;
      cap.castShadow = true;
      toriiGroup.add(cap);
    }
  }
  // normalise to the real 4.2 m
  {
    const box = new THREE.Box3().setFromObject(toriiGroup);
    const current = box.max.y - toriiGroup.position.y;
    toriiGroup.scale.setScalar(4.2 / current);
  }
  const toriiHeight = new THREE.Box3().setFromObject(toriiGroup).max.y - toriiGroup.position.y;

  /* ---------------- ishidoro stone lanterns ---------------- */
  // hex kasa: concave hip roof with upswept corners
  function kasaGeometry(radius, height, lift, sides = 6, rings = 6, segPerSide = 5) {
    const total = sides * segPerSide;
    const pos = [], idx = [];
    for (let ri = 0; ri <= rings; ri++) {
      const t = ri / rings;
      const r = radius * Math.pow(t, 0.72);
      const y = height * (1 - t) - Math.pow(t, 3) * height * 0.35;
      for (let s = 0; s <= total; s++) {
        const a = (s / total) * Math.PI * 2;
        const corner = Math.pow(Math.max(0, Math.cos(a * sides)), 4) * lift * t * t;
        pos.push(Math.cos(a) * r, y + corner, Math.sin(a) * r);
      }
    }
    for (let ri = 0; ri < rings; ri++) {
      for (let s = 0; s < total; s++) {
        const a = ri * (total + 1) + s;
        const b = a + total + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  function buildLantern(scale = 1) {
    const l = new THREE.Group();

    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * scale, 0.4 * scale, 0.16 * scale, 6), graniteMat);
    base1.position.y = 0.08 * scale;
    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * scale, 0.32 * scale, 0.12 * scale, 6), graniteMat);
    base2.position.y = 0.22 * scale;
    l.add(base1, base2);

    const prof = [];
    const H = 0.6 * scale;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const r = (0.075 + 0.03 * Math.sin(t * Math.PI * 0.9) - t * 0.02) * scale;
      prof.push(new THREE.Vector2(Math.max(0.02, r), 0.28 * scale + t * H));
    }
    l.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 12), graniteMat));

    const naka = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * scale, 0.14 * scale, 0.1 * scale, 6), graniteMat);
    naka.position.y = 0.93 * scale;
    l.add(naka);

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

    const kasa = new THREE.Mesh(kasaGeometry(0.5 * scale, 0.3 * scale, 0.06 * scale), graniteMat);
    kasa.position.y = 1.27 * scale;
    kasa.castShadow = true;
    l.add(kasa);
    const eave = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * scale, 0.52 * scale, 0.05 * scale, 24, 1, true), graniteMat);
    eave.position.y = 1.27 * scale;
    l.add(eave);
    // upswept hip ridges
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const pts = [
        new THREE.Vector3(0, 1.56 * scale, 0),
        new THREE.Vector3(Math.cos(a) * 0.26 * scale, 1.42 * scale, Math.sin(a) * 0.26 * scale),
        new THREE.Vector3(Math.cos(a) * 0.5 * scale, 1.29 * scale, Math.sin(a) * 0.5 * scale),
      ];
      const ridge = new THREE.Mesh(sweepTube(pts, [0.014 * scale, 0.012 * scale, 0.01 * scale], 5), graniteMat);
      l.add(ridge);
    }

    const jewel = new THREE.Mesh(new THREE.SphereGeometry(0.07 * scale, 12, 10), graniteMat);
    jewel.position.y = 1.68 * scale;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.05 * scale, 0.08 * scale, 8), graniteMat);
    flame.position.y = 1.61 * scale;
    flame.rotation.x = Math.PI;
    l.add(jewel, flame);

    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), mossMat);
      const a = rr(0, Math.PI * 2);
      m.position.set(Math.cos(a) * rr(0.1, 0.3) * scale, rr(0.03, 0.25) * scale, Math.sin(a) * rr(0.1, 0.3) * scale);
      m.scale.set(rr(0.05, 0.13) * scale, rr(0.015, 0.04) * scale, rr(0.04, 0.1) * scale);
      l.add(m);
    }

    const light = new THREE.PointLight(0xffb46b, 3.2 * scale, 5 * scale, 2);
    light.position.y = 1.1 * scale;
    l.add(light);
    flickers.push({ light, base: light.intensity, phase: rr(0, 6.28) });

    l.name = 'lantern';
    l.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return l;
  }

  const largeHeights = [];
  for (const [x, z] of [[-4.6, 3.2], [6.8, -0.8], [-1.5, -6.0]]) {
    const l = buildLantern(1.6 / 1.75);
    l.position.set(x, heightAt(x, z), z);
    l.rotation.y = rr(0, Math.PI * 2);
    group.add(l);
    largeHeights.push(new THREE.Box3().setFromObject(l).max.y - l.position.y);
  }

  // small 0.5 m lanterns sitting on the pond rim rocks
  const smallHeights = [];
  for (const th of [0.8, 3.6, 5.3]) {
    const b = boundary(th);
    const f = 1.06;
    const x = b.x * f, z = b.y * f;
    const l = buildLantern(0.5 / 1.75);
    l.position.set(x, heightAt(x, z) + 0.02, z);
    l.rotation.y = rr(0, Math.PI * 2);
    group.add(l);
    smallHeights.push(new THREE.Box3().setFromObject(l).max.y - l.position.y);
  }

  function update(t, dt) {
    for (const f of flickers) {
      f.light.intensity = f.base * (0.9 + 0.1 * Math.sin(t * 7.3 + f.phase) * Math.sin(t * 3.1 + f.phase * 2.0));
    }
  }

  return {
    group,
    update,
    toriiHeight: +toriiHeight.toFixed(2),
    largeLanternHeight: +largeHeights[0].toFixed(2),
    smallLanternHeight: +smallHeights[0].toFixed(2),
  };
}