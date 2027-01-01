import { Quaternion, Vector3 } from 'three';

// Links that hang from a bone and swing behind it. Each is pulled back to its place in the rest shape, less so towards
// the tip. `drag` is the air, which makes them stream; `inner` is their own stiffness against wobbling.
const STEP = 1 / 120, a = new Vector3(), b = new Vector3(), v = new Vector3(), drift = new Vector3(), turn = new Quaternion();

export class Chain {
  constructor(points, { stiff, drag, inner, weight, flutter = 0 }) {
    Object.assign(this, { stiff, drag, inner, weight, flutter });
    this.root = points[0];
    this.rest = points.slice(1).map((p, i) => p.clone().sub(points[i]));
    this.size = this.rest.map((r) => r.length());
    this.axis = this.rest.map((r) => r.clone().normalize());
    this.at = null; this.left = 0;
    this.curve = points.map(() => new Vector3());
    this.links = this.rest.map(() => ({ p: new Vector3(), q: new Quaternion() }));
  }

  shift(d) { if (this.at) for (const p of this.at) { p.now.add(d); p.was.add(d); } }

  // origin and q: the bone it hangs from. solid: [[centre, radius], ...], floor: [point, normal]
  update(origin, q, dt, time, solid, floor) {
    const from = this.root.clone().applyQuaternion(q).add(origin);
    if (!this.at) { const p = from.clone(); this.at = this.rest.map((r) => { p.add(r.clone().applyQuaternion(q)); return { now: p.clone(), was: p.clone() }; }); this.from = from.clone(); this.q = q.clone(); }
    this.left = Math.min(this.left + dt, 0.1);
    const count = Math.floor(this.left / STEP); this.left -= count * STEP;
    const start = this.from.clone(), startQ = this.q.clone(), n = this.at.length;
    const carry = from.clone().sub(start).divideScalar(Math.max(1, count)); // how far the bone moves in a step
    for (let s = 1; s <= count; s++) this.step(start.clone().lerp(from, s / count), carry, startQ.clone().slerp(q, s / count), time, solid, floor);
    if (count) { this.from.copy(from); this.q.copy(q); }
    // The links start exactly at the bone, whatever part of a step is left over
    const lag = from.clone().sub(this.from), r = q.clone(), line = this.curve;
    line[0].copy(this.from); this.at.forEach((p, i) => line[i + 1].copy(p.now));
    for (let k = 0; k < 2; k++) for (let i = 1, old = a.copy(line[0]); i < n; i++) { b.copy(line[i]); line[i].multiplyScalar(0.5).addScaledVector(old, 0.25).addScaledVector(line[i + 1], 0.25); old.copy(b); } // a bend, not a kink
    for (let i = 0; i < n; i++) {
      const l = this.links[i], tail = line[i];
      l.p.copy(tail).add(lag);
      r.premultiply(turn.setFromUnitVectors(a.copy(this.axis[i]).applyQuaternion(r), b.copy(line[i + 1]).sub(tail).normalize()));
      l.q.copy(r);
    }
  }

  step(from, carry, q, time, solid, floor) {
    const r = q.clone(), n = this.at.length, keep = Math.exp(-this.drag * STEP), held = this.inner.map((c) => 1 - Math.exp(-c * STEP)), base = drift.copy(carry);
    let tail = from;
    for (let i = 0; i < n; i++) {
      const p = this.at[i], t = i / (n - 1), k = this.stiff[0] + (this.stiff[1] - this.stiff[0]) * Math.pow(t, 0.6);
      v.copy(p.now).sub(p.was).multiplyScalar(keep);
      v.lerp(base, held[0] + (held[1] - held[0]) * t);
      const goal = a.copy(this.rest[i]).applyQuaternion(r).add(tail);
      v.addScaledVector(goal.sub(p.now), k * STEP * STEP);
      v.y -= this.weight * STEP * STEP;
      if (this.flutter) { const speed = Math.min(1, v.length() / STEP / 5), w = this.flutter * (0.6 + 9 * speed) * STEP * STEP * 2; v.x += w * Math.sin(time * 9 - i * 0.9); v.y += w * 0.8 * Math.sin(time * 11 - i * 1.1 + 1); v.z += w * Math.cos(time * 8 - i * 0.8); }
      p.was.copy(p.now); p.now.add(v);
      for (const [c, radius] of solid ?? []) { const d = p.now.distanceTo(c); if (d < radius) p.now.sub(c).multiplyScalar(radius / Math.max(d, 1e-4)).add(c); }
      if (floor) { const d = b.copy(p.now).sub(floor[0]).dot(floor[1]) - 0.012; if (d < 0) p.now.addScaledVector(floor[1], -d); }
      p.now.sub(tail).setLength(this.size[i]).add(tail);
      r.premultiply(turn.setFromUnitVectors(a.copy(this.axis[i]).applyQuaternion(r), b.copy(p.now).sub(tail).normalize()));
      tail = p.now; base.copy(p.now).sub(p.was);
    }
  }
}
