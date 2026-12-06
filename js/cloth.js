import * as THREE from 'three';

/**
 * ClothLeaf - a petal-shaped cloth simulated with XPBD.
 *
 * This is the same incremental-potential idea NEDO optimizes (implicit Euler ->
 * minimize inertia + elastic energy + contacts each step), solved here with
 * constraint projection instead of a learned graph optimizer:
 *   - stretch / shear / bending constraints with rest lengths
 *   - pinned stem vertices
 *   - contact projection against the water surface and the ground
 *   - damping, gravity, wind and pointer forces
 */
export class ClothLeaf {
  constructor({
    width = 1.0,
    height = 0.85,
    nx = 14,
    ny = 10,
    pin,                 // THREE.Vector3 the stem hangs from
    color = 0xffb7c5,
    mass = 1,
  }) {
    this.nx = nx;
    this.ny = ny;
    this.count = (nx + 1) * (ny + 1);
    this.pin = pin.clone();
    this.pinBase = pin.clone();
    this.color = new THREE.Color(color);

    this.pos = new Float32Array(this.count * 3);
    this.prev = new Float32Array(this.count * 3);
    this.vel = new Float32Array(this.count * 3);
    this.invMass = new Float32Array(this.count).fill(1 / mass);

    this.rest = this._buildRest(width, height);
    for (let i = 0; i < this.count; i++) {
      this.pos[i * 3] = this.pin.x + this.rest[i * 3];
      this.pos[i * 3 + 1] = this.pin.y + this.rest[i * 3 + 1];
      this.pos[i * 3 + 2] = this.pin.z + this.rest[i * 3 + 2];
      this.prev.set(this.pos.subarray(i * 3, i * 3 + 3), i * 3);
    }

    // stem pin: the single top-centre vertex
    this.pinIndex = 0;
    this.invMass[this.pinIndex] = 0;

    this.constraints = this._buildConstraints();
    this.grab = -1;
    this.grabTarget = new THREE.Vector3();
    this.grabPrev = new THREE.Vector3();
    this.grabVel = new THREE.Vector3();
    this.splashCooldown = 0;

    this._buildMesh();
    this.reset();
  }

  _buildRest(width, height) {
    const { nx, ny } = this;
    const rest = new Float32Array(this.count * 3);
    for (let iy = 0; iy <= ny; iy++) {
      const u = iy / ny; // along the petal, stem (u=0) to tip
      const profile = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 0.9) * (1 - 0.22 * u);
      const halfW = Math.max(profile * 0.5 * width, 0.02 * width);
      for (let ix = 0; ix <= nx; ix++) {
        const v = (ix / nx) * 2 - 1;
        const idx = (iy * (nx + 1) + ix) * 3;
        rest[idx] = v * halfW;
        rest[idx + 1] = -u * height;
        rest[idx + 2] = Math.sin(u * Math.PI) * 0.06 + Math.abs(v) * Math.abs(v) * halfW * 0.4;
      }
    }
    return rest;
  }

  _buildConstraints() {
    const { nx, ny } = this;
    const idx = (ix, iy) => iy * (nx + 1) + ix;
    const dist = (a, b) => {
      const ax = this.rest[a * 3], ay = this.rest[a * 3 + 1], az = this.rest[a * 3 + 2];
      const bx = this.rest[b * 3], by = this.rest[b * 3 + 1], bz = this.rest[b * 3 + 2];
      return Math.hypot(ax - bx, ay - by, az - bz);
    };
    const out = [];
    const push = (a, b, compliance) => out.push({ i: a, j: b, rest: dist(a, b), compliance, lambda: 0 });

    for (let iy = 0; iy <= ny; iy++) {
      for (let ix = 0; ix <= nx; ix++) {
        if (ix < nx) push(idx(ix, iy), idx(ix + 1, iy), 0);                 // structural
        if (iy < ny) push(idx(ix, iy), idx(ix, iy + 1), 0);
        if (ix < nx && iy < ny) {                                            // shear
          push(idx(ix, iy), idx(ix + 1, iy + 1), 2e-6);
          push(idx(ix + 1, iy), idx(ix, iy + 1), 2e-6);
        }
        if (ix < nx - 1) push(idx(ix, iy), idx(ix + 2, iy), 4e-4);          // bending
        if (iy < ny - 1) push(idx(ix, iy), idx(ix, iy + 2), 4e-4);
      }
    }
    return out;
  }

  _buildMesh() {
    const { nx, ny } = this;
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(this.pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);

    const colors = new Float32Array(this.count * 3);
    for (let iy = 0; iy <= ny; iy++) {
      for (let ix = 0; ix <= nx; ix++) {
        const v = (ix / nx) * 2 - 1;
        const shade = 0.82 + 0.18 * Math.abs(v);
        const k = (iy * (nx + 1) + ix) * 3;
        colors[k] = shade;
        colors[k + 1] = shade * 0.9;
        colors[k + 2] = shade * 0.94;
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const indices = [];
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iy * (nx + 1) + ix;
        const b = a + nx + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    geo.setIndex(indices);
    geo.computeVertexNormals();

    this.geometry = geo;
    this.material = new THREE.MeshStandardMaterial({
      color: this.color,
      vertexColors: true,
      roughness: 0.7,
      side: THREE.DoubleSide,
      emissive: 0x5c2436,
      emissiveIntensity: 0.08,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.userData.cloth = this;
  }

  reset() {
    this.grab = -1;
    for (let i = 0; i < this.count; i++) {
      this.pos[i * 3] = this.pin.x + this.rest[i * 3];
      this.pos[i * 3 + 1] = this.pin.y + this.rest[i * 3 + 1];
      this.pos[i * 3 + 2] = this.pin.z + this.rest[i * 3 + 2];
      this.prev.set(this.pos.subarray(i * 3, i * 3 + 3), i * 3);
      this.vel[i * 3] = this.vel[i * 3 + 1] = this.vel[i * 3 + 2] = 0;
    }
    this.geometry.attributes.position.needsUpdate = true;
  }

  /** nearest particle to a world-space point */
  nearestVertex(point) {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < this.count; i++) {
      const dx = this.pos[i * 3] - point.x;
      const dy = this.pos[i * 3 + 1] - point.y;
      const dz = this.pos[i * 3 + 2] - point.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  startGrab(point) {
    this.grab = this.nearestVertex(point);
    this.grabTarget.copy(point);
    this.grabPrev.copy(point);
    this.grabVel.set(0, 0, 0);
  }

  moveGrab(point, dt) {
    if (this.grab < 0) return;
    if (dt > 0) this.grabVel.copy(point).sub(this.grabPrev).divideScalar(dt).clampLength(0, 24);
    this.grabPrev.copy(point);
    this.grabTarget.copy(point);
  }

  endGrab() {
    if (this.grab < 0) return;
    const g = this.grab;
    const gx = this.pos[g * 3], gy = this.pos[g * 3 + 1], gz = this.pos[g * 3 + 2];
    const vx = this.grabVel.x, vy = this.grabVel.y, vz = this.grabVel.z;
    for (let i = 0; i < this.count; i++) {
      const dx = this.pos[i * 3] - gx, dy = this.pos[i * 3 + 1] - gy, dz = this.pos[i * 3 + 2] - gz;
      const fall = Math.max(0, 1 - Math.hypot(dx, dy, dz) / 0.6);
      this.vel[i * 3] += vx * fall * 0.75;
      this.vel[i * 3 + 1] += vy * fall * 0.75;
      this.vel[i * 3 + 2] += vz * fall * 0.75;
    }
    this.grab = -1;
  }

  step(dt, env) {
    const substeps = env.substeps ?? 4;
    const h = dt / substeps;
    this.splashCooldown = Math.max(0, this.splashCooldown - dt);
    for (let s = 0; s < substeps; s++) this._substep(h, env);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.computeVertexNormals();
    this.geometry.computeBoundingSphere();
  }

  _substep(h, env) {
    const { pos, prev, vel, invMass, count } = this;
    const gravity = env.gravity ?? -5;
    const drag = Math.exp(-(env.airDrag ?? 0.6) * h);
    const t = env.time ?? 0;

    // sway the stem a little in the wind
    this.pin.set(
      this.pinBase.x + Math.sin(t * 0.9) * 0.012,
      this.pinBase.y + Math.sin(t * 1.3 + 1.7) * 0.008,
      this.pinBase.z + Math.cos(t * 0.7) * 0.012,
    );

    for (let i = 0; i < count; i++) {
      if (invMass[i] === 0) continue;
      const k = i * 3;
      vel[k] += (env.wind ? env.wind.x : 0) * h;
      vel[k + 1] += gravity * h;
      vel[k + 2] += (env.wind ? env.wind.z : 0) * h;
      vel[k] *= drag; vel[k + 1] *= drag; vel[k + 2] *= drag;
      prev[k] = pos[k]; prev[k + 1] = pos[k + 1]; prev[k + 2] = pos[k + 2];
      pos[k] += vel[k] * h;
      pos[k + 1] += vel[k + 1] * h;
      pos[k + 2] += vel[k + 2] * h;
    }

    const iterations = env.iterations ?? 6;
    for (const c of this.constraints) c.lambda = 0;
    for (let it = 0; it < iterations; it++) {
      for (const c of this.constraints) {
        const a = c.i * 3, b = c.j * 3;
        const wa = invMass[c.i], wb = invMass[c.j];
        const sum = wa + wb;
        if (sum === 0) continue;
        const dx = pos[b] - pos[a], dy = pos[b + 1] - pos[a + 1], dz = pos[b + 2] - pos[a + 2];
        const len = Math.hypot(dx, dy, dz);
        if (len < 1e-9) continue;
        const C = len - c.rest;
        const alpha = c.compliance / (h * h);
        const dLambda = (-C - alpha * c.lambda) / (sum + alpha);
        c.lambda += dLambda;
        const s = dLambda / len;
        pos[a] -= dx * s * wa; pos[a + 1] -= dy * s * wa; pos[a + 2] -= dz * s * wa;
        pos[b] += dx * s * wb; pos[b + 1] += dy * s * wb; pos[b + 2] += dz * s * wb;
      }
      // pinned stem
      pos[this.pinIndex * 3] = this.pin.x;
      pos[this.pinIndex * 3 + 1] = this.pin.y;
      pos[this.pinIndex * 3 + 2] = this.pin.z;

      // pointer grab acts as a kinematic constraint
      if (this.grab >= 0) {
        pos[this.grab * 3] = this.grabTarget.x;
        pos[this.grab * 3 + 1] = this.grabTarget.y;
        pos[this.grab * 3 + 2] = this.grabTarget.z;
      }
    }

    // contact projection: water surface or ground
    for (let i = 0; i < count; i++) {
      if (invMass[i] === 0) continue;
      const k = i * 3;
      const water = env.waterSurfaceAt ? env.waterSurfaceAt(pos[k], pos[k + 2]) : null;
      const floor = water === null ? (env.groundY ?? 0) : water;
      if (pos[k + 1] < floor) {
        const impact = (prev[k + 1] - pos[k + 1]) / h;
        pos[k + 1] = floor;
        if (water !== null) {
          pos[k] += (prev[k] - pos[k]) * 0.35;
          pos[k + 2] += (prev[k + 2] - pos[k + 2]) * 0.35;
          if (impact > 0.6 && this.splashCooldown <= 0 && env.onSplash) {
            env.onSplash(pos[k], pos[k + 2], Math.min(1.2, impact * 0.25));
            this.splashCooldown = 0.18;
          }
        } else {
          pos[k] = prev[k] + (pos[k] - prev[k]) * 0.25;
          pos[k + 2] = prev[k + 2] + (pos[k + 2] - prev[k + 2]) * 0.25;
        }
      }
    }

    for (let i = 0; i < count; i++) {
      if (invMass[i] === 0) continue;
      const k = i * 3;
      vel[k] = (pos[k] - prev[k]) / h;
      vel[k + 1] = (pos[k + 1] - prev[k + 1]) / h;
      vel[k + 2] = (pos[k + 2] - prev[k + 2]) / h;
    }
  }
}