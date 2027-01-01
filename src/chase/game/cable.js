import * as THREE from 'three';

// The steel wire the roach swings on: shoots out in curls, goes taut, bends round edges and is reeled in when let go
const SHOOT = 0.07, REEL = 0.13; // s
const RINGS = 110, SIDES = 6, RADIUS = 0.0004, CURL = 0.02; // m
const THIN = 0.0009, THICK = 0.0015; // radius for every metre from the eye: a hair at least, never a rope in front of the camera
const ROUND = Array.from({ length: SIDES }, (_, i) => [Math.cos((i / SIDES) * Math.PI * 2), Math.sin((i / SIDES) * Math.PI * 2)]);
const [P, T, D, U, B, SIDE] = Array.from({ length: 6 }, () => new THREE.Vector3()), M = new THREE.Matrix4();

export class Cable {
  constructor(plug) {
    const attribute = () => new THREE.BufferAttribute(new Float32Array((RINGS + 1) * SIDES * 3), 3).setUsage(THREE.DynamicDrawUsage), index = [];
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) { const a = i * SIDES + j, b = i * SIDES + ((j + 1) % SIDES); index.push(a, a + SIDES, b, b, a + SIDES, b + SIDES); }
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', attribute()).setAttribute('normal', attribute()).setIndex(index), new THREE.MeshLambertMaterial({ color: 0x8b9299 }));
    this.mesh.frustumCulled = false; this.plug = plug; plug.scale.setScalar(0.5); this.group = new THREE.Group().add(this.mesh, plug); this.group.visible = false;
    this.path = [new THREE.Vector3()]; this.count = 0; this.lengths = []; this.line = null; this.out = this.age = 0; // path: anchor, bends, body
  }

  // line: { points: [anchor, ...bends] }, another object for every shot, or null; from: where it leaves the body;
  // off: m to the right of the anchor that it goes in; eye: where it is seen from
  update(dt, line, from, off, eye) {
    if (line && line !== this.line) this.age = 0;
    this.line = line;
    if (line) {
      this.age += dt; this.out = Math.min(1, this.age / SHOOT); this.count = line.points.length;
      line.points.forEach((p, i) => { (this.path[i] ??= new THREE.Vector3()).copy(p); });
      if (off) { const [p, q] = [line.points[0], line.points[1] ?? from], x = p.z - q.z, z = q.x - p.x, l = Math.hypot(x, z); if (l > 1e-3) { this.path[0].x -= (x / l) * off; this.path[0].z -= (z / l) * off; } }
    } else this.out = Math.max(0, this.out - dt / REEL);
    this.group.visible = this.out > 0;
    if (!this.group.visible) return;
    (this.path[this.count] ??= new THREE.Vector3()).copy(from);
    this.draw(1 - this.out + (line ? 0.05 * Math.exp(-this.age * 9) * Math.sin(this.age * 90) : 0), eye);
  }

  // The point this far from the body
  at(from, out) {
    const { path, lengths } = this; let i = this.count - 1;
    while (i > 0 && from > lengths[i]) from -= lengths[i--];
    return out.lerpVectors(path[i + 1], path[i], Math.min(1, from / (lengths[i] || 1)));
  }

  // Rings from the body towards the anchor, as far as the cable is out
  draw(curl, eye) {
    const { position, normal } = this.mesh.geometry.attributes, at = position.array, up = normal.array; let total = 0, o = 0;
    for (let i = 0; i < this.count; i++) total += this.lengths[i] = this.path[i].distanceTo(this.path[i + 1]);
    for (let i = 0; i <= RINGS; i++) {
      const k = i / RINGS, far = k * total * this.out, wave = CURL * curl * Math.sin(k * Math.PI);
      this.at(far, P); this.at(Math.min(far + 0.004, total), T);
      if (T.distanceToSquared(P) > 1e-9) D.subVectors(T, P).normalize(); // at the very end as just before it
      U.set(D.z, 0, -D.x); if (U.lengthSq() < 1e-4) U.set(1, 0, 0); U.normalize(); B.crossVectors(D, U);
      P.addScaledVector(U, Math.cos(k * 34) * wave).addScaledVector(B, Math.sin(k * 34) * wave);
      const away = P.distanceTo(eye), r = Math.min(Math.max(RADIUS, THIN * away), THICK * away);
      for (const [c, s] of ROUND) {
        const x = U.x * c + B.x * s, y = U.y * c + B.y * s, z = U.z * c + B.z * s;
        up[o] = x; at[o++] = P.x + x * r; up[o] = y; at[o++] = P.y + y * r; up[o] = z; at[o++] = P.z + z * r;
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
    this.plug.position.copy(P); U.set(0, 1, 0); if (Math.abs(D.y) > 0.95) U.set(1, 0, 0);
    frame(D, U.addScaledVector(D, -U.dot(D)).normalize(), this.plug.quaternion);
  }
}

// Rotation that puts a model's front (+x) along `forward` and its top (+y) along `up`
function frame(forward, up, target) { SIDE.crossVectors(forward, up).normalize(); return target.setFromRotationMatrix(M.makeBasis(forward, up, SIDE)); }
