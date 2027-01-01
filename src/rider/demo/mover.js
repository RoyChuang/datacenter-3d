import * as THREE from 'three';
import { ROOM } from './desk.js';

// A stand-in for the game's own movement: walking on any face of a box, jumping, flying, the kick and the cable
const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), { clamp, damp } = THREE.MathUtils, G = 12;

export function createMover(solids) {
  const m = { at: V(0, 0, 0), up: UP.clone(), ahead: V(0, 0, 1), facing: new THREE.Quaternion(), yaw: 0, shown: V(0, 0, 0), move, clear, reset };
  let on = 'floor', speed = 0, vel = V(0, 0, 0), kicking = -1, wait = -1, flying = false, line = null, rope = 0, free = 0;
  const shift = V(0, 0, 0); // what is left of a hop from one face to the next, faded out in `shown`
  const wish = V(0, 0, 0), right = V(0, 0, 0), front = V(0, 0, 0);
  function clear() { wait = -1; line = null; }
  function reset(x, y, z) { clear(); on = 'floor'; speed = 0; kicking = -1; flying = false; vel.set(0, 0, 0); shift.set(0, 0, 0); m.up.copy(UP); m.ahead.set(0, 0, 1); m.facing.identity(); m.yaw = 0; m.at.set(x, y, z); m.shown.copy(m.at); }

  function steer(x, y, yaw) { // the stick as a direction on the surface
    const cx = V(-Math.cos(yaw + Math.PI), 0, Math.sin(yaw + Math.PI)), cz = V(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.copy(cx).addScaledVector(m.up, -cx.dot(m.up)); front.copy(cz).addScaledVector(m.up, -cz.dot(m.up));
    if (right.length() > front.length() || Math.abs(m.up.y) > 0.5) { right.normalize(); front.copy(m.up).cross(right); } else { front.normalize(); right.copy(front).cross(m.up); }
    return wish.set(0, 0, 0).addScaledVector(right, x).addScaledVector(front, y).clampLength(0, 1);
  }
  const turnTo = (d, rate, dt) => { // returns the turn made, to the left
    const a = Math.atan2(m.up.dot(front.copy(m.ahead).cross(d)), m.ahead.dot(d)), b = clamp(a * (1 - Math.exp(-rate * dt)), -11 * dt, 11 * dt);
    m.ahead.applyAxisAngle(m.up, b).addScaledVector(m.up, -m.ahead.dot(m.up)).normalize(); return b;
  };
  const stick = (n) => { m.ahead.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(m.up, n)); m.up.copy(n); m.ahead.addScaledVector(n, -m.ahead.dot(n)).normalize(); };
  const leave = () => { on = 'air'; free = 0; if (m.up.y < 0.9) { const d = m.up.y < -0.5 ? m.ahead.clone() : m.up.clone(); d.y = 0; if (d.lengthSq() < 0.01) d.set(0, 0, 1); m.up.copy(UP); m.ahead.copy(d.normalize()); } };
  const walls = [[V(1, 0, 0), 'x', -ROOM.x], [V(-1, 0, 0), 'x', ROOM.x], [V(0, 0, 1), 'z', -ROOM.z], [V(0, 0, -1), 'z', ROOM.z], [V(0, 1, 0), 'y', 0], [V(0, -1, 0), 'y', ROOM.y]];
  const beyond = ([n, k, at], early = 0) => (m.at[k] - at) * n[k] < early;

  function move(dt, c, yaw) {
    let turn = 0, rise = 0;
    const w = steer(c.x, c.y, yaw), push = w.length();
    if (c.line && !line && on !== 'line') {
      const d = push > 0.1 && m.up.y > 0.5 ? w.clone().normalize() : m.ahead.clone().setY(0);
      if (on !== 'air') { vel.copy(d).multiplyScalar(Math.max(speed, 3)); vel.y = 4.5; leave(); }
      if (d.lengthSq() > 0.01) m.ahead.copy(d.setY(0).normalize());
      line = m.at.clone().addScaledVector(m.ahead, 3.4); line.y = ROOM.y; line.x = clamp(line.x, -ROOM.x + 0.5, ROOM.x - 0.5); line.z = clamp(line.z, -ROOM.z + 0.5, ROOM.z - 0.5);
      rope = line.distanceTo(chest()); on = 'line'; kicking = wait = -1;
    }
    if (!c.line && line) { line = null; if (on === 'line') { on = 'air'; free = 0; vel.multiplyScalar(1.12); vel.y += 1.5; } }

    if (on === 'floor' || on === 'wall') {
      const top = c.eat ? 0 : on === 'wall' ? 2.6 : push < 0.55 ? 1.5 * (push / 0.55) : c.dash ? 7.5 : 4.6;
      speed = damp(speed, push > 0.08 ? Math.max(top, 0.5) * (c.eat ? 0 : 1) : 0, push > 0.08 ? 7 : 11, dt);
      if (push > 0.08 && !c.eat) turn = turnTo(w.clone().normalize(), 11, dt) / Math.max(dt, 1e-4);
      m.at.addScaledVector(m.ahead, speed * dt);
      // A crawling body reaches ahead of its middle, so it changes faces before it would dip into the next one
      for (const s of walls) if (Math.abs(s[0].dot(m.up)) < 0.5 && m.ahead.dot(s[0]) < -0.05 && beyond(s, on === 'wall' ? 0.46 : 0.24)) {
        const old = m.at.clone(); m.at[s[1]] = s[2]; m.at.addScaledVector(m.up, s[0].y > 0.5 ? 0.3 : 0.46); stick(s[0]); shift.add(old.sub(m.at)); on = m.up.y > 0.7 ? 'floor' : 'wall'; break;
      }
      for (const s of walls) if (Math.abs(s[0].dot(m.up)) < 0.5) m.at[s[1]] = s[0].x + s[0].y + s[0].z > 0 ? Math.max(m.at[s[1]], s[2] + 0.2) : Math.min(m.at[s[1]], s[2] - 0.2);
      if (on === 'floor') collide();
      on = m.up.y > 0.7 ? 'floor' : 'wall';
      if (c.jump || c.kick) { vel.copy(m.ahead).multiplyScalar(on === 'wall' ? 0 : speed).addScaledVector(m.up, m.up.y > 0.5 ? 5 : 3.4); if (on === 'wall' && m.up.y > -0.5) vel.y += 3; leave(); kicking = -1; if (c.kick) { vel.y = Math.max(vel.y, 5.4); wait = 0.2; } flying = false; }
    } else if (on === 'line') {
      vel.y -= G * dt; vel.addScaledVector(w, 3 * dt);
      rope = damp(rope, Math.min(rope, ROOM.y - 1.35), 5, dt);
      m.at.addScaledVector(vel, dt);
      const r = chest().sub(line), l = r.length();
      if (l > rope) { r.divideScalar(l); m.at.addScaledVector(r, rope - l); vel.addScaledVector(r, -Math.max(0, vel.dot(r))); }
      if (vel.x ** 2 + vel.z ** 2 > 6 && m.ahead.dot(vel) > 0) turnTo(V(vel.x, 0, vel.z).normalize(), 2, dt);
      m.at.y = Math.max(0.02, m.at.y); m.at.x = clamp(m.at.x, -ROOM.x + 0.4, ROOM.x - 0.4); m.at.z = clamp(m.at.z, -ROOM.z + 0.4, ROOM.z - 0.4);
    } else {
      free += dt;
      if (wait >= 0 && (wait -= dt) < 0) kicking = 0;
      if (c.kick && kicking < 0 && wait < 0) kicking = 0;
      flying = kicking < 0 && c.held && free > 0.28;
      if (kicking >= 0) { kicking += dt; if (kicking < 0.38) { vel.y = damp(vel.y, 1.2, 8, dt); } else { const d = m.ahead.clone().multiplyScalar(8.5); vel.x = damp(vel.x, d.x, 14, dt); vel.z = damp(vel.z, d.z, 14, dt); vel.y = damp(vel.y, -6.5, 9, dt); } }
      else {
        const reach = flying ? 5 : 4.2; vel.x = damp(vel.x, w.x * reach, flying ? 2.5 : 1.6, dt); vel.z = damp(vel.z, w.z * reach, flying ? 2.5 : 1.6, dt);
        vel.y = flying ? damp(vel.y, 1.3, 4, dt) : vel.y - G * dt;
        if (push > 0.1) turn = turnTo(w.clone().normalize(), 6, dt) / Math.max(dt, 1e-4);
      }
      m.at.addScaledVector(vel, dt); collide();
      rise = vel.y; speed = Math.hypot(vel.x, vel.z);
      for (const s of walls) if (beyond(s)) {
        m.at[s[1]] = s[2];
        if (s[0].y < 0 && !flying) { vel.y = Math.min(0, vel.y); continue; } // only bumps its head
        if (s[0].y > 0) { on = 'floor'; speed = kicking >= 0 ? 1.5 : Math.min(speed, 4.6); } else { stick(s[0]); if (Math.abs(s[0].y) < 0.5) { m.ahead.copy(UP); m.at.y = clamp(m.at.y, 0.46, ROOM.y - 0.5); } on = 'wall'; speed = 0; }
        kicking = wait = -1; flying = false; vel.set(0, 0, 0); break;
      }
    }
    const z = m.ahead, x = m.up.clone().cross(z), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, m.up, z));
    m.facing.slerp(q, 1 - Math.exp(-(on === 'floor' || on === 'wall' ? 16 : 10) * dt));
    if (Math.abs(m.up.y) > 0.7) m.yaw = Math.atan2(z.x, z.z);
    shift.multiplyScalar(Math.exp(-10 * dt)); m.shown.copy(m.at).add(shift);
    return { on, speed: on === 'line' ? 0 : speed, turn, rise, fly: flying, kick: kicking >= 0, eat: c.eat && on === 'floor', line };
  }
  const chest = () => m.at.clone().addScaledVector(UP, 0.68);
  function collide() { for (const [x, z, r, h] of solids) { const dx = m.at.x - x, dz = m.at.z - z, d = Math.hypot(dx, dz); if (m.at.y < h && d < r + 0.2) { m.at.x = x + (dx / d) * (r + 0.2); m.at.z = z + (dz / d) * (r + 0.2); } } }
  return m;
}
