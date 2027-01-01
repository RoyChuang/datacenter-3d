import * as THREE from 'three';
import { PLAY } from './place.js';

// A stand-in for the game's own movement, for a roach of 5 cm on any surface of the office: a small ball that rolls
// over the triangles and carries the hero's feet. All in metres.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), { clamp, damp } = THREE.MathUtils;
const R = 0.01, TALL = 0.056, G = 4.6, STEP = 0.004;
export const PACE = { walk: 0.26, run: 0.52, dash: 1.15, fly: 1.3, wings: 2.6 };

export class Crawler {
  constructor(solid) {
    this.solid = solid; this.c = V(); this.up = UP.clone(); this.ahead = V(0, 0, 1); this.facing = new THREE.Quaternion(); this.smooth = UP.clone(); this.vel = V(); this.at = V();
    this.near = []; this.light = 1; this.beam = 0; this.place(0, 0, 0);
  }

  place(x, y, z, yaw = 0) {
    Object.assign(this, { on: 'floor', speed: 0, kicking: -1, wait: -1, flying: false, line: null, rope: 0, free: 0, wings: PACE.wings, low: false, yaw, hidden: false, tired: false });
    this.up.copy(UP); this.smooth.copy(UP); this.ahead.set(Math.sin(yaw), 0, Math.cos(yaw)); this.vel.set(0, 0, 0);
    const hit = this.solid.ray(x, y + 0.03, z, x, y - 3, z); this.c.set(x, (hit?.y ?? 0) + R, z); this.settle(1);
  }

  // The stick as a direction on the surface, for a camera that looks along yaw + PI
  steer(x, y, yaw, out = V()) {
    const cx = V(Math.cos(yaw), 0, -Math.sin(yaw)), cz = V(-Math.sin(yaw), 0, -Math.cos(yaw)), n = this.up, right = cx.clone().addScaledVector(n, -cx.dot(n)), front = cz.clone().addScaledVector(n, -cz.dot(n));
    if (Math.abs(n.y) > 0.5 || right.length() > front.length()) { right.normalize(); front.copy(n).cross(right); } else { front.normalize(); right.copy(front).cross(n); }
    return out.set(0, 0, 0).addScaledVector(right, x).addScaledVector(front, y).clampLength(0, 1);
  }
  turnTo(d, rate, dt) {
    const a = Math.atan2(this.up.dot(this.ahead.clone().cross(d)), this.ahead.dot(d)), b = clamp(a * (1 - Math.exp(-rate * dt)), -12 * dt, 12 * dt);
    this.ahead.applyAxisAngle(this.up, b).addScaledVector(this.up, -this.ahead.dot(this.up)).normalize();
    return b / Math.max(dt, 1e-4);
  }
  stick(n) { // stands on a surface with another normal; the way ahead bends with it
    this.ahead.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(this.up, n)); this.up.copy(n); this.ahead.addScaledVector(n, -this.ahead.dot(n)).normalize();
  }

  touch(p, r) { const list = this.near; list.length = 0; this.solid.touch(p.x, p.y, p.z, r, (d, x, y, z) => { if (d > 1e-6) list.push({ d, n: V(p.x - x, p.y - y, p.z - z).divideScalar(d), q: V(x, y, z) }); }); return list; }

  roll(s) { // one small step; false when there is nothing left to stand on
    const p = this.c.clone().addScaledVector(this.ahead, s); let climb = null, best = null, score = 1e9;
    for (const k of this.touch(p, R * 2.2)) {
      if (k.d < R * 0.999 && k.n.dot(this.ahead) < -0.5 && k.n.dot(this.up) < 0.7 && (!climb || k.n.dot(this.ahead) < climb.n.dot(this.ahead))) climb = k;
      const v = k.d - 0.4 * R * k.n.dot(this.up); if (k.n.dot(this.up) > -0.3 && v < score) { score = v; best = k; }
    }
    const k = climb ?? best;
    if (!k) return false;
    this.stick(k.n); this.c.copy(k.q).addScaledVector(k.n, R);
    this.push(k); return true;
  }
  push(but) { for (let i = 0; i < 2; i++) for (const k of this.touch(this.c, R * 0.97)) if (!but || k.n.dot(but.n) < 0.95) this.c.addScaledVector(k.n, R - k.d); }

  grab(anchor) { this.line = anchor; this.rope = anchor.distanceTo(this.c); this.base = this.c.y - R; this.on = 'line'; this.kicking = this.wait = -1; this.flying = false; }
  shoot(d) { // where the cable sticks: up and ahead
    for (const tilt of [0.95, 1.2, 1.5]) { const a = V(d.x * Math.cos(tilt), Math.sin(tilt), d.z * Math.cos(tilt)).multiplyScalar(3.6).add(this.c), hit = this.solid.ray(this.c.x, this.c.y, this.c.z, a.x, a.y, a.z); if (hit && hit.t > 0.12 && hit.y > this.c.y + 0.35) return V(hit.x, hit.y, hit.z); }
    return null;
  }
  leave() { this.on = 'air'; this.free = 0; this.flying = false; if (this.up.y < 0.9) { const d = this.up.y < -0.5 ? this.ahead.clone() : this.up.clone(); d.y = 0; if (d.lengthSq() < 0.01) d.set(0, 0, 1); this.up.copy(UP); this.ahead.copy(d.normalize()); } }

  // c: { x, y, dash, jump, held, kick, line, eat, lie, aim }; aim: Vector3 the kick homes in on
  step(dt, c, yaw) {
    let turn = 0, rise = 0;
    const w = this.steer(c.x, c.y, yaw), push = c.lie || c.eat ? 0 : w.length(), v = this.vel, ground = this.on === 'floor' || this.on === 'wall';
    if (c.line && !this.line && !this.roped) {
      const d = push > 0.1 && this.up.y > 0.5 ? w.clone().normalize() : this.ahead.clone(); d.y = 0; if (d.lengthSq() < 0.01) d.copy(this.up).setY(0); if (d.lengthSq() < 0.01) d.set(0, 0, 1); d.normalize();
      const to = this.shoot(d); this.roped = true;
      if (to) { if (ground) { v.copy(d).multiplyScalar(Math.max(this.speed, 1.3)).addScaledVector(this.up, 0.5); v.y += 0.6; this.leave(); } this.ahead.copy(d); this.grab(to); }
    }
    if (!c.line) { this.roped = false; if (this.line) { this.line = null; if (this.on === 'line') { this.on = 'air'; this.free = 0; v.multiplyScalar(1.1); v.y += 0.35; } } }

    if (this.on === 'floor' || this.on === 'wall') {
      const top = push < 0.55 ? PACE.walk * Math.max(0.35, push / 0.55) : c.dash ? PACE.dash : PACE.run;
      this.speed = damp(this.speed, push > 0.08 ? top * (this.on === 'wall' ? 0.85 : 1) : 0, push > 0.08 ? 9 : 14, dt);
      if (push > 0.08) turn = this.turnTo(w.clone().normalize(), 13, dt);
      let way = this.speed * dt; const before = this.c.clone();
      while (way > 1e-6) { const s = Math.min(STEP, way); way -= s; if (!this.roll(s)) { v.copy(this.ahead).multiplyScalar(this.speed); this.leave(); break; } }
      if (this.c.x < PLAY.x[0] + 0.05) { this.c.copy(before); this.speed = 0; this.edge = true; } else this.edge = false;
      this.wings = Math.min(PACE.wings, this.wings + dt * 1.6); if (this.wings > PACE.wings * 0.3) this.tired = false;
      if (this.on !== 'air') {
        v.copy(this.ahead).multiplyScalar(this.speed);
        const head = this.solid.ray(this.c.x, this.c.y, this.c.z, this.c.x + this.up.x * TALL, this.c.y + this.up.y * TALL, this.c.z + this.up.z * TALL, true);
        this.low = head === true; this.on = this.up.y > 0.72 && !this.low ? 'floor' : 'wall';
        if (c.jump || c.kick) {
          const floor = this.up.y > 0.5; v.copy(this.ahead).multiplyScalar(floor ? this.speed : 0).addScaledVector(this.up, floor ? 1.05 : 0.7); if (!floor && this.up.y > -0.5) v.y += 0.6;
          this.c.addScaledVector(this.up, 0.003); this.leave(); this.kicking = -1; if (c.kick) { v.y = Math.max(v.y, 1.15); this.wait = 0.12; }
        }
      }
    } else if (this.on === 'line') {
      v.y -= 6.5 * dt; v.addScaledVector(this.flat(w), 2.6 * dt).clampLength(0, 4.2);
      this.rope = damp(this.rope, Math.min(this.rope, Math.max(0.5, this.line.y - this.base - 0.2)), 5, dt); // off the ground
      this.drift(dt, (k) => { const into = v.dot(k.n); if (into < 0) v.addScaledVector(k.n, -into * 1.15); this.c.addScaledVector(k.n, R - k.d); });
      const r = this.c.clone().sub(this.line), l = r.length();
      if (l > this.rope) { r.divideScalar(l); this.c.addScaledVector(r, this.rope - l); v.addScaledVector(r, -Math.max(0, v.dot(r))); }
      if (v.x ** 2 + v.z ** 2 > 0.1) turn = this.turnTo(V(v.x, 0, v.z).normalize(), 3, dt);
      this.push();
    } else {
      this.free += dt; rise = v.y;
      if (this.wait >= 0 && (this.wait -= dt) < 0) this.kicking = 0;
      if (c.kick && this.kicking < 0 && this.wait < 0) this.kicking = 0;
      this.flying = this.kicking < 0 && c.held && this.free > 0.2 && !this.tired;
      if (this.flying) { this.wings -= dt; if (this.wings <= 0) this.tired = true; }
      if (this.kicking >= 0) {
        this.kicking += dt;
        if (this.kicking < 0.34) v.y = damp(v.y, 0.3, 8, dt);
        else { const d = c.aim ? c.aim.clone().sub(this.c).normalize() : this.ahead.clone().multiplyScalar(0.8).add(V(0, -0.6, 0)); if (c.aim) this.turnTo(V(d.x, 0, d.z).normalize(), 20, dt); v.lerp(d.multiplyScalar(2.1), 1 - Math.exp(-16 * dt)); }
        if (this.kicking > 1.4) this.kicking = -1;
      } else {
        const d = this.flat(w), reach = this.flying ? PACE.fly : 0.75, rate = this.flying ? 4.5 : 1.8;
        if (push > 0.1 || this.flying) { v.x = damp(v.x, d.x * reach, rate, dt); v.z = damp(v.z, d.z * reach, rate, dt); }
        v.y = this.flying ? damp(v.y, 0.62, 6, dt) : Math.max(-3.5, v.y - G * dt);
        if (push > 0.1) turn = this.turnTo(d.normalize(), 8, dt);
      }
      this.drift(dt, (k) => this.land(k));
      this.speed = this.on === 'air' ? Math.hypot(v.x, v.z) : this.speed;
    }
    this.c.x = clamp(this.c.x, PLAY.x[0] + 0.04, PLAY.x[1] - R); this.c.y = clamp(this.c.y, R * 0.5, 2.6); this.c.z = clamp(this.c.z, PLAY.z[0] + R * 0.5, PLAY.z[1] - R * 0.5);
    this.settle(dt); this.shade(dt);
    return { on: this.on, speed: this.on === 'line' ? 0 : this.speed, turn, rise, fly: this.flying, kick: this.kicking >= 0, eat: !!c.eat && ground, line: this.line };
  }
  flat(w) { const d = V(w.x, 0, w.z); return d.lengthSq() > 1 ? d.normalize() : d; }

  drift(dt, hit) { // through the air in steps smaller than the ball
    const way = this.vel.length() * dt, n = Math.max(1, Math.ceil(way / (R * 0.7))), was = this.on;
    for (let i = 0; i < n; i++) { this.c.addScaledVector(this.vel, dt / n); for (const k of [...this.touch(this.c, R)].sort((a, b) => a.d - b.d)) { hit(k); if (this.on !== was) return; } }
  }
  land(k) {
    const v = this.vel, n = k.n, into = v.dot(n);
    if (into > 0.02) { return; }
    if (n.y < -0.5 && !this.flying) { v.addScaledVector(n, -into); this.c.addScaledVector(n, R - k.d); return; }
    const kicked = this.kicking >= 0; this.c.copy(k.q).addScaledVector(n, R);
    if (n.y > 0.72) { this.up.copy(UP); this.stick(n); this.on = 'floor'; this.speed = kicked ? 0.3 : Math.min(Math.hypot(v.x, v.z), PACE.run); } else { this.stick(n); if (Math.abs(n.y) < 0.5) { this.ahead.copy(UP).addScaledVector(n, -n.y).normalize(); } this.on = 'wall'; this.speed = 0; }
    this.kicking = this.wait = -1; this.flying = false; v.set(0, 0, 0);
  }

  settle(dt) { // what the eye sees follows softly over edges and corners
    this.smooth.lerp(this.up, 1 - Math.exp(-(this.on === 'air' || this.on === 'line' ? 9 : 20) * dt)); if (this.smooth.lengthSq() < 0.01) this.smooth.copy(this.up); this.smooth.normalize();
    const z = this.ahead.clone().addScaledVector(this.smooth, -this.ahead.dot(this.smooth)); if (z.lengthSq() < 1e-4) z.copy(this.ahead); z.normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(this.smooth.clone().cross(z), this.smooth, z));
    this.facing.slerp(q, 1 - Math.exp(-22 * dt)); this.at.copy(this.c).addScaledVector(this.smooth, -R);
    if (Math.abs(this.up.y) > 0.7) this.yaw = Math.atan2(this.ahead.x, this.ahead.z);
  }

  shade(dt) { // one look upwards per step: how open is it above?
    const SKY = [[0, 1, 0], [0.5, 0.87, 0], [-0.5, 0.87, 0], [0, 0.87, 0.5], [0, 0.87, -0.5]], i = (this.beam = (this.beam + 1) % SKY.length), [x, y, z] = SKY[i], o = this.c, s = o.y > 2.3 ? 0 : 0.9;
    const shut = s > 0 && this.solid.blocked(o.x, o.y + 0.012, o.z, o.x + x * s, o.y + 0.012 + y * s, o.z + z * s);
    (this.sky ??= [0, 0, 0, 0, 0])[i] = shut ? 1 : 0;
    const closed = this.sky.reduce((a, b) => a + b, 0) / 5; this.light = damp(this.light, 1 - closed, 8, dt); this.hidden = closed >= 0.6;
  }
}
