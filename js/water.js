import * as THREE from 'three';
import { canvasTex, normalMapFromHeight, heightCanvas } from './util.js';

const h2Kick = 0.012;

/**
 * WaterPond - an organic pond surface driven by a damped 2D wave equation.
 *
 * The wave simulation runs on a rectangular grid; the rendered surface is a
 * polar mesh whose outer ring follows the pond's boundary spline, so the water
 * outline is organic while the physics stays simple.
 */
export class WaterPond {
  constructor({
    boundary,
    center = new THREE.Vector3(0, -0.16, 0),
    simHalf = { x: 7.0, z: 5.0 },
    segX = 112,
    segY = 80,
    rings = 48,
    sectors = 192,
  }) {
    this.boundary = boundary;
    this.center = center.clone();
    this.simHalf = simHalf;
    this.segX = segX;
    this.segY = segY;

    const W = segX + 1, H = segY + 1;
    const count = W * H;
    this.cur = new Float32Array(count);
    this.prev = new Float32Array(count);
    this.next = new Float32Array(count);

    /* ---------- rendered surface: polar mesh inside the boundary ---------- */
    const R = rings, S = sectors;
    const verts = 1 + R * S;
    const pos = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    this.baseXZ = new Float32Array(verts * 2);
    const idx = [];
    // center vertex
    this.baseXZ[0] = 0; this.baseXZ[1] = 0;
    uv[0] = 0; uv[1] = 0;
    for (let i = 1; i <= R; i++) {
      const f = (i / R) * (i === R ? 1.012 : 1); // 3-4 cm tucked under the bank, no gap
      for (let s = 0; s < S; s++) {
        const th = (s / S) * Math.PI * 2;
        const b = boundary(th);
        const vi = 1 + (i - 1) * S + s;
        const x = b.x * f, z = b.y * f;
        this.baseXZ[vi * 2] = x;
        this.baseXZ[vi * 2 + 1] = z;
        pos[vi * 3] = x;
        pos[vi * 3 + 2] = z;
        uv[vi * 2] = x * 0.35;
        uv[vi * 2 + 1] = z * 0.35;
      }
    }
    for (let s = 0; s < S; s++) {
      idx.push(0, 1 + ((s + 1) % S), 1 + s);
    }
    for (let i = 1; i < R; i++) {
      for (let s = 0; s < S; s++) {
        const a = 1 + (i - 1) * S + s;
        const b = 1 + (i - 1) * S + ((s + 1) % S);
        const c = a + S;
        const d = b + S;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.geometry = geo;
    this.rings = R;
    this.sectors = S;

    /* ---------- water material ---------- */
    const rippleHeight = heightCanvas(256, (ctx, s) => {
      const img = ctx.createImageData(s, s);
      const n = (x, y) => Math.sin(x * 0.21 + Math.sin(y * 0.13) * 2.0) * 0.5 + Math.sin(y * 0.27 + Math.cos(x * 0.11) * 1.6) * 0.5;
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
        const v = 128 + n(x, y) * 60 + (Math.random() - 0.5) * 18;
        const i = (y * s + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.max(0, Math.min(255, v));
        img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    });
    const rippleNormal = normalMapFromHeight(rippleHeight, 2.5);
    rippleNormal.repeat.set(3, 3);
    this.rippleNormal = rippleNormal;

    this.material = new THREE.MeshPhysicalMaterial({
      color: 0x5e8f98,
      roughness: 0.06,
      metalness: 0.15,
      transparent: true,
      opacity: 0.72,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      normalMap: rippleNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'water';
    this.mesh.position.copy(this.center);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;

    // a second very transparent layer with an opposing normal scroll
    // approximates dual-layer ripple normals without a custom shader
    const ripple2 = rippleNormal.clone();
    ripple2.needsUpdate = true;
    ripple2.repeat.set(5, 4);
    this.rippleNormal2 = ripple2;
    this.material2 = new THREE.MeshPhysicalMaterial({
      color: 0x7fb4bd, roughness: 0.04, metalness: 0.25, transparent: true, opacity: 0.18,
      clearcoat: 1, clearcoatRoughness: 0.05,
      normalMap: ripple2, normalScale: new THREE.Vector2(0.28, 0.28),
      depthWrite: false,
    });
    this.mesh2 = new THREE.Mesh(geo, this.material2);
    this.mesh2.position.copy(this.center).add(new THREE.Vector3(0, 0.004, 0));
    this.mesh2.frustumCulled = false;

    /* ---------- shoreline foam ---------- */
    {
      const p = [], ix = [];
      const foamRings = [0.94, 0.975, 1.0];
      for (let s = 0; s <= S; s++) {
        const th = (s / S) * Math.PI * 2;
        const b = boundary(th);
        for (const f of foamRings) {
          p.push(b.x * f, 0.004 + (1 - f) * 0.0, b.y * f);
        }
      }
      for (let s = 0; s < S; s++) {
        const a = s * 3;
        ix.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
        ix.push(a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setIndex(ix);
      g.computeVertexNormals();
      this.foam = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color: 0xffe8ee, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide,
      }));
      this.foam.position.copy(this.center).add(new THREE.Vector3(0, 0.02, 0));
      this.foam.renderOrder = 2;
    }
  }

  isInside(x, z) {
    const th = Math.atan2(z, x);
    const b = this.boundary(th);
    return Math.hypot(x, z) <= Math.hypot(b.x, b.y) + 0.02;
  }

  heightAt(x, z) {
    if (!this.isInside(x, z)) return null;
    const gx = (x / this.simHalf.x + 0.5) * this.segX;
    const gy = (z / this.simHalf.z + 0.5) * this.segY;
    if (gx < 0 || gy < 0 || gx > this.segX || gy > this.segY) return null;
    const i0 = Math.min(this.segX - 1, Math.floor(gx));
    const j0 = Math.min(this.segY - 1, Math.floor(gy));
    const tx = gx - i0, ty = gy - j0;
    const W = this.segX + 1;
    const h00 = this.cur[j0 * W + i0], h10 = this.cur[j0 * W + i0 + 1];
    const h01 = this.cur[(j0 + 1) * W + i0], h11 = this.cur[(j0 + 1) * W + i0 + 1];
    const h = (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
    return this.center.y + h;
  }

  /* -------- cloth-style grab: pull the surface, let the waves carry it -------- */
  grabAt(point) {
    if (!this.isInside(point.x, point.z)) return false;
    const gx = (point.x / this.simHalf.x + 0.5) * this.segX;
    const gy = (point.z / this.simHalf.z + 0.5) * this.segY;
    this.grabState = {
      cx: gx, cy: gy, lastX: point.x, lastZ: point.z,
      target: Math.max(-0.4, Math.min(0.4, point.y - this.center.y)),
      lastTarget: Math.max(-0.4, Math.min(0.4, point.y - this.center.y)),
      vel: 0,
    };
    return true;
  }

  dragGrab(x, y, z, dt) {
    const st = this.grabState;
    if (!st) return;
    st.cx = (x / this.simHalf.x + 0.5) * this.segX;
    st.cy = (z / this.simHalf.z + 0.5) * this.segY;
    const target = Math.max(-0.4, Math.min(0.4, y - this.center.y));
    if (dt > 0) st.vel = (target - st.lastTarget) / dt;
    st.lastTarget = target;
    st.target = target;
    const speed = Math.hypot(x - st.lastX, z - st.lastZ);
    if (speed > 0.002) this.stir(x, z, Math.min(1.2, speed * 5) * 0.35);
    st.lastX = x;
    st.lastZ = z;
  }

  releaseGrab() {
    const st = this.grabState;
    if (!st) return;
    const W = this.segX + 1;
    const radius = 5;
    for (let j = Math.max(1, Math.floor(st.cy - radius)); j <= Math.min(this.segY - 1, Math.ceil(st.cy + radius)); j++) {
      for (let i = Math.max(1, Math.floor(st.cx - radius)); i <= Math.min(this.segX - 1, Math.ceil(st.cx + radius)); i++) {
        const d = Math.hypot(i - st.cx, j - st.cy);
        const w = Math.exp(-(d * d) / (radius * 0.5));
        // cur - prev is the wave field's velocity term: subtracting from prev launches a wave
        this.prev[j * W + i] -= st.vel * w * h2Kick;
      }
    }
    this.grabState = null;
  }

  stir(x, z, strength = 1) {
    if (!this.isInside(x, z)) return false;
    const gx = (x / this.simHalf.x + 0.5) * this.segX;
    const gy = (z / this.simHalf.z + 0.5) * this.segY;
    const radius = 3.4;
    const W = this.segX + 1;
    for (let j = Math.max(1, Math.floor(gy - radius)); j <= Math.min(this.segY - 1, Math.ceil(gy + radius)); j++) {
      for (let i = Math.max(1, Math.floor(gx - radius)); i <= Math.min(this.segX - 1, Math.ceil(gx + radius)); i++) {
        const d = Math.hypot(i - gx, j - gy);
        const w = Math.exp(-(d * d) / (radius * 0.5));
        this.cur[j * W + i] += strength * w * 0.05;
      }
    }
    return true;
  }

  reset() {
    this.cur.fill(0);
    this.prev.fill(0);
    this.next.fill(0);
    this._sync();
  }

  update(dt, t = 0) {
    const steps = 2;
    const h = Math.min(dt, 0.05) / steps;
    for (let s = 0; s < steps; s++) this._wave();
    if (this.grabState) this._grabPull();
    this._constrain();
    this._sync();
    // drift the ripple normal maps in opposite directions
    this.rippleNormal.offset.set(t * 0.02, t * 0.013);
    this.rippleNormal2.offset.set(-t * 0.016, t * 0.019);
    this.foam.material.opacity = 0.1 + Math.abs(Math.sin(t * 0.7)) * 0.06;
  }

  _grabPull() {
    const st = this.grabState;
    const W = this.segX + 1;
    const radius = 5;
    for (let j = Math.max(1, Math.floor(st.cy - radius)); j <= Math.min(this.segY - 1, Math.ceil(st.cy + radius)); j++) {
      for (let i = Math.max(1, Math.floor(st.cx - radius)); i <= Math.min(this.segX - 1, Math.ceil(st.cx + radius)); i++) {
        const d = Math.hypot(i - st.cx, j - st.cy);
        const w = Math.exp(-(d * d) / (radius * 0.6));
        const k = j * W + i;
        this.cur[k] += (st.target - this.cur[k]) * w * 0.4;
      }
    }
  }

  /* cloth-like coherence: curvature smoothing + a hard slope limit so the
     surface can never pull into thin stringy spikes */
  _constrain() {
    const { segX, segY, cur } = this;
    const W = segX + 1;
    const limit = 0.055;
    for (let j = 1; j < segY; j++) {
      for (let i = 1; i < segX; i++) {
        const k = j * W + i;
        const avg = (cur[k - 1] + cur[k + 1] + cur[k - W] + cur[k + W]) * 0.25;
        cur[k] += (avg - cur[k]) * 0.12;
        for (const n of [k - 1, k + 1, k - W, k + W]) {
          const d = cur[n] - cur[k];
          if (Math.abs(d) > limit) cur[k] += (Math.abs(d) - limit) * Math.sign(d) * 0.5;
        }
      }
    }
  }

  _wave() {
    const { segX, segY, cur, prev, next } = this;
    const W = segX + 1;
    const c2 = 0.22;
    const damp = 0.988;
    for (let j = 1; j < segY; j++) {
      for (let i = 1; i < segX; i++) {
        const k = j * W + i;
        const lap = cur[k - 1] + cur[k + 1] + cur[k - W] + cur[k + W] - 4 * cur[k];
        next[k] = (2 * cur[k] - prev[k] + c2 * lap) * damp;
      }
    }
    for (let i = 0; i <= segX; i++) {
      next[i] = cur[i] * 0.6;
      next[segY * W + i] = cur[segY * W + i] * 0.6;
    }
    for (let j = 0; j <= segY; j++) {
      next[j * W] = cur[j * W] * 0.6;
      next[j * W + segX] = cur[j * W + segX] * 0.6;
    }
    this.prev = cur;
    this.cur = next;
    this.next = prev;
  }

  _sync() {
    const attr = this.geometry.attributes.position;
    const arr = attr.array;
    for (let vi = 0; vi < this.baseXZ.length / 2; vi++) {
      const x = this.baseXZ[vi * 2], z = this.baseXZ[vi * 2 + 1];
      const gx = (x / this.simHalf.x + 0.5) * this.segX;
      const gy = (z / this.simHalf.z + 0.5) * this.segY;
      const i0 = Math.max(0, Math.min(this.segX - 1, Math.floor(gx)));
      const j0 = Math.max(0, Math.min(this.segY - 1, Math.floor(gy)));
      const tx = gx - i0, ty = gy - j0;
      const W = this.segX + 1;
      const h00 = this.cur[j0 * W + i0], h10 = this.cur[j0 * W + i0 + 1];
      const h01 = this.cur[(j0 + 1) * W + i0], h11 = this.cur[(j0 + 1) * W + i0 + 1];
      arr[vi * 3 + 1] = (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
    }
    attr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}