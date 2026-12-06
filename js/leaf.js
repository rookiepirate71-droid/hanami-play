import * as THREE from 'three';

/* Sakura leaf - procedural blade, veins and colour maps.
   Ported from the standalone "Sakura Leaf (Three.js)" viewer (three r128)
   to the project's three.js r186 module build.

   1 unit = 10 cm. Leaf blade is 9 cm long. */

export const LEAF_PRESETS = {
  mature: { c1: [0.13, 0.29, 0.08], c2: [0.30, 0.50, 0.17], vc: [0.58, 0.74, 0.36], ed: [0.35, 0.18, 0.08], edA: 0.25, cm: [0.5, 0.55, 0.15], mot: 0 },
  young: { c1: [0.34, 0.19, 0.07], c2: [0.56, 0.33, 0.13], vc: [0.78, 0.52, 0.26], ed: [0.50, 0.12, 0.07], edA: 0.50, cm: [0.5, 0.40, 0.12], mot: 0.15 },
  autumn: { c1: [0.62, 0.13, 0.06], c2: [0.90, 0.48, 0.09], vc: [0.72, 0.64, 0.20], ed: [0.45, 0.07, 0.05], edA: 0.45, cm: [0.62, 0.62, 0.14], mot: 0.7 },
};

const L = 0.9;
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a + (b - a) * t;

function mb(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSakuraLeaf({ seed = 7, preset = 'mature', mapSize = 1024, maxAnisotropy = 4 } = {}) {
  const C = LEAF_PRESETS[preset] ?? LEAF_PRESETS.mature;

  /* ---------- deterministic noise ---------- */
  function hash(x, y) {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }
  function vn(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return mix(mix(hash(xi, yi), hash(xi + 1, yi), u), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
  }
  function fbm(x, y, o) {
    let a = 0.5, s = 0;
    for (let i = 0; i < o; i++) { s += a * vn(x, y); x *= 2.03; y *= 2.03; a *= 0.5; }
    return s;
  }

  /* ---------- leaf shape parameters ---------- */
  const P = (() => {
    const r = mb(seed * 977 + 13);
    return {
      W: 0.215 + r() * 0.035, skew: 0.66 + r() * 0.1, teeth: 24 + Math.floor(r() * 6),
      tAmp: 0.12 + r() * 0.04, ph: r() * 6, fold: 0.28 + r() * 0.12, droop: 0.22 + r() * 0.1,
      wave: 0.012 + r() * 0.008, waveF: 20 + r() * 10, twist: (r() - 0.5) * 0.5,
      sp: 0.056 + r() * 0.012, vo: r() * 0.06,
    };
  })();

  // ovate blade, widest near 40 %, drawn out into an acuminate tip
  function width(v) {
    const s = Math.sin(Math.PI * Math.pow(v, P.skew));
    return P.W * Math.pow(Math.max(s, 0), 1.1) * (1 - 0.3 * sm(0.7, 1, v));
  }
  // forward-pointing double serration (large teeth plus small secondary teeth)
  function teeth(v) {
    const f = v * P.teeth + P.ph, s = f - Math.floor(f);
    const g = v * P.teeth * 2 + P.ph * 2, s2 = g - Math.floor(g);
    const a = sm(0.05, 0.2, v) * (1 - 0.6 * sm(0.88, 1, v));
    return 1 + P.tAmp * a * (s - 0.5) + P.tAmp * 0.3 * a * (s2 - 0.5);
  }
  function pos(u, v) {
    const au = Math.abs(u), w0 = width(v), w = w0 * (1 + (teeth(v) - 1) * Math.pow(au, 4));
    const x = u * w, y = L * v * (1 - 0.04 * v * v);
    const z = au * w0 * P.fold * (1 - 0.3 * v)
            - P.droop * v * v * L * 0.8
            + P.wave * au * au * (0.4 + v) * Math.sin(v * P.waveF + (u < 0 ? 2.1 : 0) + P.ph)
            + P.twist * x * v;
    return [x, y, z];
  }
  function buildBlade() {
    const nv = 220, nu = 26, pa = [], ua = [], ix = [];
    for (let i = 0; i <= nv; i++) {
      const v = i / nv;
      for (let j = 0; j <= nu; j++) {
        const u = (j / nu) * 2 - 1;
        pa.push(...pos(u, v));
        ua.push(j / nu, v);
      }
    }
    for (let i = 0; i < nv; i++) {
      for (let j = 0; j < nu; j++) {
        const a = i * (nu + 1) + j, b = a + 1, c = a + nu + 1, d = c + 1;
        ix.push(a, b, d, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pa, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(ua, 2));
    g.setIndex(ix);
    g.computeVertexNormals();
    return g;
  }

  /* ---------- procedural colour + normal maps ---------- */
  function makeMaps() {
    const TW = mapSize, TH = mapSize, N = TW * TH;
    const h = new Float32Array(N);
    const cd = new Uint8ClampedArray(N * 4);
    for (let py = 0; py < TH; py++) {
      const v = 1 - py / (TH - 1), w = width(v) + 1e-4;
      for (let px = 0; px < TW; px++) {
        const u = (px / (TW - 1)) * 2 - 1;
        const x = u * w, y = v * L, ax = Math.abs(x), au = Math.abs(u);
        const i = py * TW + px;
        // pinnate lateral veins curving toward the tip
        const sp = P.sp;
        const s = y - ax * 1.05 - ax * ax * 4.5 - (x < 0 ? sp * 0.5 : 0) + P.vo;
        const slope = 1.05 + 9 * ax;
        const f = s / sp, fr = f - Math.floor(f), pk = Math.min(fr, 1 - fr) * 2;
        const d = Math.min(fr, 1 - fr) * sp / Math.sqrt(1 + slope * slope);
        const vw = 0.0042 * (1 - 0.55 * au);
        let ve = 1 - sm(vw * 0.4, vw * 1.4, d);
        ve *= (1 - sm(0.9, 1, au)) * (1 - sm(0.9, 1, v)) * sm(0.02, 0.08, v);
        const mw = 0.011 * (1 - 0.8 * v) + 0.0015, mid = 1 - sm(mw * 0.5, mw * 1.2, ax);
        const r1 = 1 - Math.abs(vn(x * 190, y * 190) * 2 - 1);
        const net = Math.pow(r1, 12) * (1 - ve) * (1 - mid);
        h[i] = Math.min(1, Math.max(0, 0.5 + 0.28 * pk * (1 - mid) - 0.5 * ve - 0.5 * mid - 0.14 * net + 0.06 * fbm(x * 120, y * 120, 2)));
        const n = fbm(x * 40 + 3, y * 40, 4), n2 = fbm(x * 8 + 5, y * 8, 3);
        let c = [
          mix(C.c1[0], C.c2[0], Math.min(1, n * 1.5)),
          mix(C.c1[1], C.c2[1], Math.min(1, n * 1.5)),
          mix(C.c1[2], C.c2[2], Math.min(1, n * 1.5)),
        ];
        const tone = 0.85 + 0.3 * n2;
        const mt = sm(0.45, 0.65, fbm(x * 14 + 9, y * 14, 3)) * C.mot;
        c = c.map((k, q) => mix(k, C.cm[q], mt));
        const lum = (0.84 + 0.2 * pk) * (1 - 0.12 * net) * tone;
        c = c.map((k, q) => {
          let t = k * lum;
          t = mix(t, C.vc[q], Math.max(ve * 0.8, mid) * 0.9);
          t = mix(t, C.ed[q], sm(0.8, 1, au) * C.edA);
          return t;
        });
        cd[i * 4] = c[0] * 255; cd[i * 4 + 1] = c[1] * 255; cd[i * 4 + 2] = c[2] * 255; cd[i * 4 + 3] = 255;
      }
    }
    const nd = new Uint8ClampedArray(N * 4), S = 5.5;
    for (let py = 0; py < TH; py++) {
      for (let px = 0; px < TW; px++) {
        const i = py * TW + px;
        const l = h[py * TW + Math.max(px - 1, 0)], r = h[py * TW + Math.min(px + 1, TW - 1)];
        const up = h[Math.max(py - 1, 0) * TW + px], dn = h[Math.min(py + 1, TH - 1) * TW + px];
        let nx = -(r - l) * S, ny = (dn - up) * S, nz = 1;
        const ln = Math.hypot(nx, ny, nz);
        nx /= ln; ny /= ln; nz /= ln;
        nd[i * 4] = (nx * 0.5 + 0.5) * 255; nd[i * 4 + 1] = (ny * 0.5 + 0.5) * 255; nd[i * 4 + 2] = (nz * 0.5 + 0.5) * 255; nd[i * 4 + 3] = 255;
      }
    }
    const mk = (data, srgb) => {
      const cv = document.createElement('canvas');
      cv.width = TW; cv.height = TH;
      cv.getContext('2d').putImageData(new ImageData(data, TW, TH), 0, 0);
      const t = new THREE.CanvasTexture(cv);
      t.anisotropy = maxAnisotropy;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    return { map: mk(cd, true), normal: mk(nd, false) };
  }

  /* ---------- petiole / midrib tubes ---------- */
  function taperTube(pts, r0, r1, c0, c1, seg, rad) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, seg, 1, rad, false);
    const p = g.attributes.position, n = g.attributes.normal;
    const col = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) {
      const t = Math.floor(k / (rad + 1)) / seg;
      const r = mix(r0, r1, t);
      const c = curve.getPointAt(Math.min(t, 1));
      p.setXYZ(k, c.x + n.getX(k) * r, c.y + n.getY(k) * r, c.z + n.getZ(k) * r);
      col[k * 3] = mix(c0[0], c1[0], t);
      col[k * 3 + 1] = mix(c0[1], c1[1], t);
      col[k * 3 + 2] = mix(c0[2], c1[2], t);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  /* ---------- assemble ---------- */
  const leafG = new THREE.Group();
  {
    const maps = makeMaps();
    const geo = buildBlade();
    const front = new THREE.MeshStandardMaterial({
      map: maps.map, normalMap: maps.normal, normalScale: new THREE.Vector2(1, 1), roughness: 0.48,
      emissive: 0xffffff, emissiveMap: maps.map, emissiveIntensity: 0.1, envMapIntensity: 0.8,
    });
    const back = new THREE.MeshStandardMaterial({
      map: maps.map, normalMap: maps.normal, color: 0xe2eac0, roughness: 0.7, side: THREE.BackSide,
      emissive: 0xffffff, emissiveMap: maps.map, emissiveIntensity: 0.24, envMapIntensity: 0.5,
    });
    const m1 = new THREE.Mesh(geo, front);
    m1.castShadow = true;
    leafG.add(m1);
    const m2 = new THREE.Mesh(geo, back);
    m2.castShadow = true;
    leafG.add(m2);

    // underside midrib
    const rp = [];
    for (let i = 0; i <= 12; i++) {
      const q = pos(0, (i / 12) * 0.97);
      rp.push(new THREE.Vector3(q[0], q[1], q[2] - 0.004));
    }
    const vcol = [mix(C.vc[0], 0.9, 0.2), mix(C.vc[1], 0.9, 0.2), mix(C.vc[2], 0.8, 0.2)];
    const ribMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
    const rib = new THREE.Mesh(taperTube(rp, 0.009, 0.0008, vcol, vcol, 40, 8), ribMat);
    rib.castShadow = true;
    leafG.add(rib);

    // petiole: reddish at the twig end, greener toward the blade
    const pp = [[0, -0.30, 0.05], [0.004, -0.2, 0.032], [0, -0.1, 0.012], [0, 0, -0.002]].map((a) => new THREE.Vector3(...a));
    const pet = new THREE.Mesh(taperTube(pp, 0.0145, 0.0095, [0.46, 0.22, 0.12], [0.50, 0.58, 0.26], 30, 10), ribMat);
    pet.castShadow = true;
    leafG.add(pet);

    // pair of red nectar glands at the blade base
    const glandMat = new THREE.MeshStandardMaterial({ color: 0x9b2a18, roughness: 0.3 });
    [-1, 1].forEach((s) => {
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.011, 14, 10), glandMat);
      g.scale.set(1, 1.5, 0.8);
      g.position.set(s * 0.02, 0.028, 0.002);
      leafG.add(g);
    });
  }

  return { group: leafG, params: P };
}