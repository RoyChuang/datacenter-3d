import * as THREE from 'three';

// What is solid but moves: people, and food while it lasts. Capsules; they stop the roach and the camera. Who jumps at a
// person gets hold of them, see crawler.js and skin.js
const NEAR = 1.8; // m, people further away do not matter
const STRIDE = 7; // numbers per capsule: both ends of its axis, radius
export const MOST = 8; // contacts at a time
const FOOD = 0.026; // m, radius
const ARM = 0.95; // m from the middle of a person that they reach
const FIRST = { t: Infinity, person: null };

export class Bodies {
  constructor() {
    this.people = [];
    this.food = [];
    this.owners = []; // who each capsule of `people` belongs to
    this.crowd = []; this.solid = new Map(); // everybody, and the capsules of those somebody has aimed at in this frame
    this.met = []; // the people that the last touch() found, in the order of their contacts
  }

  update(people, meals, focus) {
    this.people.length = this.food.length = this.owners.length = 0;
    this.crowd = people; this.solid.clear();
    for (const person of people) if (Math.hypot(person.object.position.x - focus.x, person.object.position.z - focus.z) < NEAR) { person.solid(this.people); while (this.owners.length * STRIDE < this.people.length) this.owners.push(person); }
    for (const { x, y, z, left } of meals) if (left > 0) this.food.push(x, y, z, x, y + 0.01, z, FOOD * (0.35 + 0.65 * left));
  }

  // Appends contacts within `radius` of p in the form of world.touch(): distance, direction away from the body
  // Food is only in the way of who walks: nobody gets stuck on top of a cookie
  touch(p, radius, out, n, walking) {
    const last = n + MOST;
    this.met.length = 0;
    for (const list of walking ? [this.people, this.food] : [this.people]) for (let i = 0; i < list.length && n < last; i += STRIDE) {
      const r = list[i + 6];
      nearest(list, i, p, V).subVectors(p, V);
      const d = V.length();
      if (d - r >= radius) continue;
      if (d < 1e-6) V.set(1, 0, 0); else V.divideScalar(d);
      if (list === this.people) this.met.push(this.owners[i / STRIDE]);
      const o = n++ * 7;
      out[o] = d - r; out[o + 1] = V.x; out[o + 2] = V.y; out[o + 3] = V.z;
    }
    return n;
  }

  // The first person along a ray, however far away: { t, person }, or t Infinity. Not `but`
  reach(from, direction, reach, but) {
    FIRST.t = Infinity; FIRST.person = null;
    for (const person of this.crowd) {
      const { x, z } = person.object.position, k = Math.max(0, Math.min(reach, ((x - from.x) * direction.x + (z - from.z) * direction.z) / (direction.x ** 2 + direction.z ** 2 || 1)));
      if (person === but || Math.hypot(from.x + direction.x * k - x, from.z + direction.z * k - z) > ARM) continue;
      let list = this.solid.get(person);
      if (!list) { this.solid.set(person, list = []); person.solid(list); }
      for (let i = 0; i < list.length; i += STRIDE) {
        const t = enter(list, i, from, direction);
        if (t >= 0 && t < Math.min(reach, FIRST.t)) { FIRST.t = t; FIRST.person = person; }
      }
    }
    return FIRST;
  }

  // Way to the first person along a ray that starts outside of them
  raycast(from, direction, reach) {
    for (let i = 0; i < this.people.length; i += STRIDE) {
      const t = enter(this.people, i, from, direction);
      if (t >= 0 && t < reach) reach = t;
    }
    return reach;
  }
}

function nearest(list, i, p, out) {
  A.fromArray(list, i);
  B.fromArray(list, i + 3).sub(A);
  const k = THREE.MathUtils.clamp(out.subVectors(p, A).dot(B) / (B.lengthSq() || 1), 0, 1);
  return out.copy(A).addScaledVector(B, k);
}

// Distance at which the ray enters the capsule, -1 if it does not
function enter(list, i, from, direction) {
  const r2 = list[i + 6] ** 2;
  A.fromArray(list, i);
  B.fromArray(list, i + 3).sub(A);
  C.subVectors(from, A);
  const [bb, bd, bc] = [B.lengthSq(), B.dot(direction), B.dot(C)];
  const [dc, cc] = [direction.dot(C), C.lengthSq()];
  const a = bb - bd * bd;
  if (a > 1e-9) {
    const b = bb * dc - bc * bd;
    const h = b * b - a * (bb * cc - bc * bc - r2 * bb);
    if (h < 0) return -1;
    const t = (-b - Math.sqrt(h)) / a;
    const y = bc + t * bd;
    if (y > 0 && y < bb) return t;
    if (y >= bb) C.sub(B);
  } else if (bd < 0) C.sub(B);
  const b = direction.dot(C);
  const h = b * b - C.lengthSq() + r2;
  return h < 0 ? -1 : -b - Math.sqrt(h);
}

const [A, B, C, V] = Array.from({ length: 4 }, () => new THREE.Vector3());
