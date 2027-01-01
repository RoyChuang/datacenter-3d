import { Matrix4, Quaternion, Vector3 } from 'three';

// What stands about on desks and floors and can be kicked over, pushed off and broken. An object keeps its place in the
// collision world (world.js) until something hits it hard enough; then it is taken out, falls as a box or a cylinder whose
// corners are held up by the world, and is put back in where it comes to rest. Nothing here is drawn.
const GRAVITY = 8; // m/s2: a bit less than real, one is supposed to see it
const STEP = 1 / 120; // s
const BUSY = 14; // objects that fall at a time; the others wait for their turn
const REST = { v: 0.05, w: 0.5, time: 0.25 }; // m/s, rad/s; s below both until it lies still
const LONGEST = 7; // s after which it does so in any case
const GRIP = 0.45; // friction
const MARGIN = 0.0015; // m by which corners sink in, or contacts would flicker
const TOP = 2.6; // m/s that a blow gives at most
const YOU = -1; // whose fault: the roach's, or the id of a colleague
const ROCK = 0.45; // s that something heavy rocks after a kick that was not enough

// kg, m/s at which it breaks, how it breaks, what it sounds like; roll: it is round.
//   shards: nothing but pieces is left; dark: the picture is gone; bits: something comes off; null: it cannot break
export const KINDS = {
  mug: [0.35, 1.5, 'shards', 'china', true], jug: [0.6, 1.5, 'shards', 'china', true], cup: [0.25, 2.2, 'shards', 'plastic', true],
  can: [0.3, 9, null, 'tin', true], foodTin: [0.35, 9, null, 'tin', true], flask: [0.5, 9, null, 'tin', true], tumbler: [0.4, 9, null, 'tin', true], tumblerOpen: [0.35, 9, null, 'tin', true],
  monitor: [3.6, 1.2, 'dark', 'machine'], laptop: [1.4, 1.5, 'dark', 'machine'], tower: [5, 2.2, 'bits', 'machine'], laptopStand: [0.6, 9, null, 'plastic'],
  keyboard: [0.7, 1.9, 'bits', 'plastic'], mouse: [0.12, 2.2, 'bits', 'plastic'], headphones: [0.25, 2.2, 'bits', 'plastic'],
  fan: [0.9, 1.7, 'bits', 'plastic'], fanDark: [0.9, 1.7, 'bits', 'plastic'], purifier: [2.2, 1.9, 'bits', 'machine'], airCooler: [2, 1.9, 'bits', 'machine'],
  backpack: [2.5, 9, null, 'soft'], bagFlat: [1.6, 9, null, 'soft'], briefcase: [2, 9, null, 'soft'], clothBag: [0.6, 9, null, 'soft'], clothPile: [0.8, 9, null, 'soft'], neckPillow: [0.25, 9, null, 'soft'],
  paperBag: [0.4, 9, null, 'soft'], paperBagMarks: [0.4, 9, null, 'soft'], paperBagStripes: [0.4, 9, null, 'soft'], plasticBag: [0.4, 9, null, 'soft'], shopBag: [0.5, 9, null, 'soft'], tote: [0.7, 9, null, 'soft'],
  snackBag: [0.12, 9, null, 'soft'], kuaikuai: [0.12, 9, null, 'soft'], tissuePack: [0.3, 9, null, 'soft'], tornPack: [0.5, 9, null, 'soft'],
};

const box = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]];
const barrel = [1, -1].flatMap((y) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [Math.cos((k * Math.PI) / 4), y, Math.sin((k * Math.PI) / 4)]));

class Item {
  constructor(o) {
    const [mass, tough, breaks, sound, round = false] = KINDS[o.object], { nodes } = o.tree;
    Object.assign(this, { o, key: o.key, kind: o.object, mass, tough, breaks, sound, round });
    this.half = new Vector3(nodes[4] - nodes[0], nodes[5] - nodes[1], nodes[6] - nodes[2]).multiplyScalar(o.scale / 2);
    if (round) this.half.x = this.half.z = Math.min(this.half.x, this.half.z); // not the handle
    this.middle = new Vector3(round ? (nodes[0] + nodes[0] + (2 * this.half.x) / o.scale) / 2 : (nodes[0] + nodes[4]) / 2, (nodes[1] + nodes[5]) / 2, (nodes[2] + nodes[6]) / 2); // in the axes of the model
    const long = Math.max(this.half.x, this.half.y, this.half.z), points = round ? barrel : box;
    this.points = points.map(([x, y, z]) => new Vector3(x, y, z).multiply(this.half));
    if (!round) for (const k of ['x', 'y', 'z']) if (this.half[k] === long) this.points.push(...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => { const [u, v] = ['x', 'y', 'z'].filter((n) => n !== k), p = new Vector3(); p[u] = a * this.half[u]; p[v] = b * this.half[v]; return p; }));
    const { x, y, z } = this.half; this.ease = new Vector3(3 / (y * y + z * z), 3 / (x * x + z * z), 3 / (x * x + y * y)).divideScalar(mass); // 1 / inertia
    this.at = new Vector3(); this.turn = new Quaternion(); this.v = new Vector3(); this.w = new Vector3(); this.matrix = new Matrix4(); this.size = new Vector3().setScalar(o.scale);
    this.reset();
  }

  reset() {
    this.o.home.decompose(this.at, this.turn, V); this.at.copy(this.middle).applyMatrix4(this.o.home);
    this.v.set(0, 0, 0); this.w.set(0, 0, 0); this.state = 'set'; this.broken = this.moved = false; this.knocks = this.still = this.time = this.rock = this.hits = 0; this.lean = new Vector3(); this.ground = null; this.by = YOU;
    this.matrix.copy(this.o.home);
  }

  // Is this point inside the box around it?
  holds(p, more = 0.01) { V.subVectors(p, this.at).applyQuaternion(Q.copy(this.turn).conjugate()); return Math.abs(V.x) < this.half.x + more && Math.abs(V.y) < this.half.y + more && Math.abs(V.z) < this.half.z + more; }

  // From where it is to the matrix of the model
  frame() { return this.matrix.compose(V.copy(this.middle).multiplyScalar(-this.o.scale).applyQuaternion(this.turn).add(this.at), this.turn, this.size); }
}

export class Loose {
  constructor(world, random = Math.random) {
    Object.assign(this, { world, random });
    this.items = world.objects.filter((o) => KINDS[o.object]).map((o) => new Item(o));
    this.of = new Map(this.items.map((i) => [i.o, i]));
    this.moving = []; this.moved = []; this.rocking = []; this.waiting = []; this.events = []; this.rest = 0; this.sorted = true;
  }

  emit(type, item, data = {}) { this.events.push({ type, item, p: item.at.clone(), ...data }); }

  reset() {
    for (const i of this.items) i.reset();
    this.moving.length = this.moved.length = this.rocking.length = this.waiting.length = this.events.length = 0; this.world.restore(); this.sorted = true;
  }

  // ---------------- what sets it going ----------------
  // A blow in this direction, in kg m/s, at a point: what is too heavy for it only rocks, but remembers it. by: whose fault it is
  push(item, way, power, at = item.at, by = YOU) {
    if (item.state === 'gone') return;
    const gives = item.hits + power / item.mass, tall = item.mass > 0.8 && item.half.y > 0.12; item.by = by;
    if (item.state !== 'moving' && gives < 0.62) { item.hits = gives; item.rock = ROCK; item.lean.copy(way); if (!this.rocking.includes(item)) this.rocking.push(item); this.emit('rock', item); return; }
    const speed = Math.min(TOP, Math.max(tall ? 0.95 : 0.62, power / item.mass)) * (0.85 + 0.3 * this.random());
    this.free(item); this.tidy();
    // Something tall with a wall behind it swings back, and falls over the other way
    V.set(way.x, 0, way.z).normalize();
    if (tall && this.world.raycast(item.at.x, item.at.y, item.at.z, V.x, 0, V.z, 0.24, HIT)) way = W3.set(-way.x, Math.max(0, way.y), -way.z);
 item.v.addScaledVector(way, speed).clampLength(0, TOP);
    // Turned as by a blow at that point, and over the edge that it stands on
    V.subVectors(at, item.at).clampLength(0, item.half.length()); item.w.add(V.cross(W.copy(way).multiplyScalar((speed * 1.6) / Math.max(0.05, item.half.length()) ** 2)).clampLength(0, 9));
    item.w.addScaledVector(W.set(way.z, 0, -way.x), Math.min(7, (speed * 0.9) / Math.max(0.06, item.half.y))).clampLength(0, 14);
    this.emit('off', item);
  }

  // Out of the world. What stood on it goes as well
  free(item) {
    item.time = item.still = 0;
    if (item.state === 'moving') return;
    const { o } = item, { boxes } = this.world, b = boxes.subarray(o.id * 6, o.id * 6 + 6), on = [];
    item.state = 'moving'; if (!item.moved) this.moved.push(item); item.moved = true; item.hits = item.rock = 0; this.world.take(o); this.sorted = false; this.moving.push(item); this.rocking = this.rocking.filter((i) => i !== item);
    for (const other of this.items) {
      if (!other.o.there) continue;
      const c = boxes.subarray(other.o.id * 6, other.o.id * 6 + 6);
      if (Math.abs(c[1] - b[4]) < 0.025 && c[0] < b[3] && c[3] > b[0] && c[2] < b[5] && c[5] > b[2]) on.push(other);
    }
    for (const other of on) { other.by = item.by; this.free(other); }
  }

  // The roach runs or flies into something at p, going this way; returns what it has hit. stands: not what it has under its feet
  ram(p, way, power, stands) {
    const near = this.world.around(p.x, p.y + 0.02, p.z, 0.05).filter(({ o, x, y, z }) => this.of.has(o) && (x - p.x) * way.x + (y - p.y - 0.02) * way.y + (z - p.z) * way.z > -0.005 && !(stands && (Math.hypot(x - p.x, y - p.y, z - p.z) < 0.014 || y < p.y + 0.004))).sort((a, b) => a.d - b.d)[0];
    const item = near ? this.of.get(near.o) : stands ? null : this.items.find((i) => i.state === 'set' && i.holds(p)); // over the keys of a laptop it is in the middle of it, and touches nothing
    if (!item) return null;
    this.push(item, V2.copy(way).setY(Math.max(0.15, way.y)).normalize(), power, near ? P.set(near.x, near.y, near.z) : P.copy(p));
    return item;
  }

  // Something comes down at p on a surface that faces n: what it hits breaks, what stands around is thrown about
  blow(p, n, radius, power, by) {
    const hit = [];
    for (const { o, d, x, y, z } of this.world.around(p.x + n.x * 0.02, p.y + n.y * 0.02, p.z + n.z * 0.02, radius + 0.05)) {
      const item = this.of.get(o); if (!item) continue;
      const near = 1 - 0.6 * (d / (radius + 0.05)); V2.subVectors(item.at, p).setY(0); if (V2.lengthSq() < 1e-4) V2.set(this.random() - 0.5, 0, this.random() - 0.5);
      V2.normalize().addScaledVector(W2.set(n.x, 0, n.z), -1.2).setY(0.45).normalize(); // away from there, or backwards when it was hit from the front
      hit.push(item); this.push(item, V2, power * near, P.set(x, y, z), by); if (d < 0.06) this.smash(item, 0.8);
    }
    return hit;
  }

  smash(item, speed) {
    if (item.broken || !item.breaks || item.state === 'gone') return;
    item.broken = true;
    if (item.breaks === 'shards') { this.free(item); item.state = 'gone'; this.moving = this.moving.filter((i) => i !== item); }
    this.emit('break', item, { v: item.v.clone(), speed });
  }

  // ---------------- every frame ----------------
  // hero: where nothing is put down. Returns what has happened: [{ type: 'rock'|'off'|'bump'|'break', item, p, speed }]
  step(dt, hero) {
    for (const i of this.rocking) { i.rock = Math.max(0, i.rock - dt); i.hits = Math.max(0, i.hits - dt * 0.03); }
    this.rocking = this.rocking.filter((i) => i.rock > 0);
    this.tidy(); // or it would run into where it stood itself
    if (this.moving.length || this.rest) {
      this.rest = Math.min(this.rest + dt, 4 * STEP);
      for (; this.rest >= STEP; this.rest -= STEP) for (const item of this.moving.slice(0, BUSY)) { this.fall(item, STEP); this.tidy(); }
      if (!this.moving.length) this.rest = 0;
      for (const item of [...this.moving]) if (item.still > REST.time || item.time > LONGEST) { this.moving.splice(this.moving.indexOf(item), 1); item.state = 'lies'; item.frame(); this.under(item); this.waiting.push(item); }
    }
    for (const item of this.moving) this.under(item);
    // Not on top of the roach, or that would be stuck inside
    for (const item of this.waiting) if (item.state === 'lies' && !item.holds(hero, 0.045)) { this.world.put(item.o, item.matrix); item.state = 'set'; this.sorted = false; }
    this.waiting = this.waiting.filter((i) => i.state === 'lies');
    this.tidy();
    const { events } = this; this.events = []; return events;
  }

  // What is below it, and how far it reaches there, for its shadow: { y, x, z, high: m above it }
  under(item) {
    const { at, half, turn } = item, e = M.makeRotationFromQuaternion(turn).elements, reach = (k) => Math.abs(e[k]) * half.x + Math.abs(e[4 + k]) * half.y + Math.abs(e[8 + k]) * half.z;
    const y = this.world.raycast(at.x, at.y, at.z, 0, -1, 0, 3, HIT) ? HIT.y : 0;
    item.ground = { y, x: reach(0), z: reach(2), high: Math.max(0, at.y - reach(1) - y) };
  }

  tidy() { if (!this.sorted) { this.world.sort(); this.sorted = true; } }

  fall(item, h) {
    const { at, turn, v, w, points, world = this.world } = item, hits = []; item.time += h;
    v.y -= GRAVITY * h; v.multiplyScalar(1 - 0.2 * h); w.multiplyScalar(1 - 0.8 * h);
    // The middle never gets through anything
    const far = v.length() * h; if (far > 1e-5 && world.raycast(at.x, at.y, at.z, v.x / (far / h), v.y / (far / h), v.z / (far / h), far + 0.004, HIT)) { const k = v.x * HIT.nx + v.y * HIT.ny + v.z * HIT.nz; if (k < 0) { this.meet(item, -k, HIT); v.addScaledVector(V.set(HIT.nx, HIT.ny, HIT.nz), -1.2 * k); } }
    at.addScaledVector(v, h); spin(turn, w, h);
    for (const q of points) {
      const r = V.copy(q).applyQuaternion(turn), l = r.length();
      if (!world.raycast(at.x, at.y, at.z, r.x / l, r.y / l, r.z / l, l, HIT)) continue;
      const n = new Vector3(HIT.nx, HIT.ny, HIT.nz), deep = (1 - HIT.t / l) * -n.dot(r); if (deep < 1e-6) continue;
      hits.push({ n, r: r.clone(), deep, o: HIT.object, sum: 0, slip: 0 });
    }
    if (!hits.length) { item.still = 0; if (at.y < -1) { item.state = 'gone'; this.moving = this.moving.filter((i) => i !== item); } return; }
    let worst = 0, by = null;
    for (const c of hits) { c.close = speedAt(item, c.r, A).dot(c.n); if (-c.close > worst) { worst = -c.close; by = c; } }
    const bounce = item.sound === 'soft' ? 0.05 : 0.28;
    for (let round = 0; round < 5; round++) for (const c of hits) {
      const u = speedAt(item, c.r, A), k = give(item, c.r, c.n), want = (c.close < -0.25 ? -bounce * c.close : 0) + Math.max(0, c.deep - MARGIN) * 6;
      const j = Math.max(c.sum + (want - u.dot(c.n)) / k, 0) - c.sum; c.sum += j; kick(item, c.r, B.copy(c.n).multiplyScalar(j));
      speedAt(item, c.r, A); A.addScaledVector(c.n, -A.dot(c.n)); const slide = A.length(); if (slide < 1e-5) continue;
      A.divideScalar(slide); const f = Math.min(slide / give(item, c.r, A), Math.max(0, GRIP * c.sum - c.slip)); c.slip += f; kick(item, c.r, A.multiplyScalar(-f));
    }
    const deepest = hits.reduce((a, c) => (c.deep > a.deep ? c : a)); if (deepest.deep > MARGIN) at.addScaledVector(deepest.n, Math.min(0.01, (deepest.deep - MARGIN) * 0.3));
    if (item.round) w.multiplyScalar(1 - 0.6 * h); // it does not roll for ever
    if (by) this.meet(item, worst, { object: by.o, nx: by.n.x, ny: by.n.y, nz: by.n.z });
    item.still = v.length() < REST.v && w.length() < REST.w ? item.still + h : 0;
  }

  // It has run into something at this speed; what that is may get going as well
  meet(item, speed, { object, nx, ny, nz }) {
    if (speed < 0.35) return;
    if (item.time > (item.bumped ?? -1) + 0.09 || item.time < item.bumped) { item.bumped = item.time; this.emit('bump', item, { speed }); }
    const other = object && this.of.get(object); if (other && other.o.there && Math.abs(ny) < 0.8) this.push(other, W2.set(-nx, 0.2, -nz).normalize(), speed * item.mass * 0.7, undefined, item.by);
    if (speed > item.tough) this.smash(item, speed);
  }

  // How far something rocks just now: rad round an axis, into `axis`
  static rocks(item, axis) { const k = item.rock / ROCK; axis.set(item.lean.z, 0, -item.lean.x).normalize(); return 0.09 * k * Math.sin((1 - k) * 20); }
}

const speedAt = ({ v, w }, r, out) => out.crossVectors(w, r).add(v);
// 1 / kg that it weighs at r in direction n
function give(item, r, n) { const q = C.crossVectors(r, n).applyQuaternion(Q.copy(item.turn).conjugate()); return 1 / item.mass + q.x * q.x * item.ease.x + q.y * q.y * item.ease.y + q.z * q.z * item.ease.z; }
function kick(item, r, j) { item.v.addScaledVector(j, 1 / item.mass); item.w.add(C.crossVectors(r, j).applyQuaternion(Q.copy(item.turn).conjugate()).multiply(item.ease).applyQuaternion(item.turn)); }
function spin(turn, w, h) { const a = w.length() * h; if (a > 1e-7) turn.premultiply(Q.setFromAxisAngle(C.copy(w).normalize(), a)).normalize(); }

const M = new Matrix4(), Q = new Quaternion(), HIT = {}, [V, W, A, B, C, P, V2, W2, W3] = Array.from({ length: 9 }, () => new Vector3());
