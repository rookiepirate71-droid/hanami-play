import * as THREE from 'three';

/**
 * WaterPond - a damped 2D wave equation on a heightfield.
 *
 * The water is simulated as a grid of heights and rendered as a displaced
 * plane. Pointer drags and petal impacts inject impulses; the surface then
 * propagates and decays the ripples.
 */
export class WaterPond {
  constructor({
    width = 4.8,
    depth = 3.4,
    segX = 72,
    segY = 52,
    center = new THREE.Vector3(0, -0.16, 0),
  } = {}) {
    this.width = width;
    this.depth = depth;
    this.segX = segX;
    this.segY = segY;
    this.center = center.clone();

    const W = segX + 1;
    const count = W * (segY + 1);
    this.cur = new Float32Array(count);
    this.prev = new Float32Array(count);
    this.next = new Float32Array(count);

    const geo = new THREE.PlaneGeometry(width, depth, segX, segY);
    geo.rotateX(-Math.PI / 2);
    this.geometry = geo;
    this.base = Float32Array.from(geo.attributes.position.array);

    this.material = new THREE.MeshPhysicalMaterial({
      color: 0x6aa7b4,
      roughness: 0.08,
      metalness: 0.2,
      transparent: true,
      opacity: 0.55,
      clearcoat: 1,
      clearcoatRoughness: 0.1,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.copy(this.center);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  _index(i, j) { return j * (this.segX + 1) + i; }

  /** height of the water surface in world space, or null outside the pond */
  heightAt(x, z) {
    const u = (x - this.center.x) / this.width + 0.5;
    const v = (z - this.center.z) / this.depth + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    const fx = u * this.segX, fy = v * this.segY;
    const i0 = Math.min(this.segX - 1, Math.floor(fx)), j0 = Math.min(this.segY - 1, Math.floor(fy));
    const tx = fx - i0, ty = fy - j0;
    const h00 = this.cur[this._index(i0, j0)], h10 = this.cur[this._index(i0 + 1, j0)];
    const h01 = this.cur[this._index(i0, j0 + 1)], h11 = this.cur[this._index(i0 + 1, j0 + 1)];
    const h = (h00 * (1 - tx) + h10 * tx) * (1 - ty) + (h01 * (1 - tx) + h11 * tx) * ty;
    return this.center.y + h;
  }

  /** drop an impulse into the surface (world space) */
  stir(x, z, strength = 1) {
    const u = (x - this.center.x) / this.width + 0.5;
    const v = (z - this.center.z) / this.depth + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return false;
    const cx = u * this.segX, cy = v * this.segY;
    const radius = 3.2;
    for (let j = Math.max(1, Math.floor(cy - radius)); j <= Math.min(this.segY - 1, Math.ceil(cy + radius)); j++) {
      for (let i = Math.max(1, Math.floor(cx - radius)); i <= Math.min(this.segX - 1, Math.ceil(cx + radius)); i++) {
        const d = Math.hypot(i - cx, j - cy);
        const w = Math.exp(-(d * d) / (radius * 0.55));
        this.cur[this._index(i, j)] += strength * w * 0.05;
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

  update(dt) {
    const steps = 2;
    const h = Math.min(dt, 0.05) / steps;
    for (let s = 0; s < steps; s++) this._wave(h);
    this._sync();
  }

  _wave() {
    const { segX, segY, cur, prev, next } = this;
    const W = segX + 1;
    const c2 = 0.24;
    const damp = 0.986;
    for (let j = 1; j < segY; j++) {
      for (let i = 1; i < segX; i++) {
        const k = j * W + i;
        const lap = cur[k - 1] + cur[k + 1] + cur[k - W] + cur[k + W] - 4 * cur[k];
        next[k] = (2 * cur[k] - prev[k] + c2 * lap) * damp;
      }
    }
    // absorbing boundary
    for (let i = 0; i <= segX; i++) {
      next[i] = cur[i] * 0.6;
      next[segY * W + i] = cur[segY * W + i] * 0.6;
    }
    for (let j = 0; j <= segY; j++) {
      next[j * W] = cur[j * W] * 0.6;
      next[j * W + segX] = cur[j * W + segX] * 0.6;
    }
    // rotate buffers
    this.prev = cur;
    this.cur = next;
    this.next = prev;
  }

  _sync() {
    const attr = this.geometry.attributes.position;
    const arr = attr.array;
    for (let k = 0; k < this.cur.length; k++) {
      arr[k * 3 + 1] = Math.max(-0.32, Math.min(0.32, this.cur[k]));
    }
    attr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }
}