import { Vector3 } from 'three';
import { route } from './route.js';

// For two thumbs: one taps where the roach should go and it does the rest. On the ground it stands on it walks there; to
// anything else it shoots a line and holds it until it has arrived. Where neither gets it, and to food, it flies round what is
// in the way. Food close by it walks up to by itself.
// It only presses the keys for the player: everything it does can be done by hand as well.
const LEVEL = 0.03; // m up or down that still are the same ground
const THERE = 0.015; // m
const SLOW = 0.12; // m before it, from which on it walks
const STUCK = 0.5; // s without getting any closer
const HANGS = 1.1; // the same on a line, which may have to go round something
const SMELL = { calm: 0.25, hunted: 0.12 }; // m to food that it walks up to when nobody steers
const EDGE = 0.13; // m: a wall that ends so close above what has been tapped is climbed to the top
const FLIES = 4; // m, at most
const UPRIGHT = 0.055; // m
const AGAIN = 2; // times that it looks for another way when it has got stuck
const ABOVE = 0.03; // m above the place, at which it ends
const EATS = 0.05; // m, a little less than where it starts to eat
const d = new Vector3(), p = new Vector3(), e = new Vector3(), hit = {};

// From where `hero` is to m above a place, round what is in the way: the points to fly along, or null
export function flight(hero, world, { x, y, z }, above = ABOVE) {
  // From the middle of a gap, if it is in one, and low enough under a table top to stand upright
  const { centre: o, hold: n } = hero, room = world.raycast(o.x, o.y, o.z, n.x, n.y, n.z, 2 * ABOVE, hit) ? hit.t / 2 : ABOVE, start = o.clone().addScaledVector(n, hero.grounded ? room : 0);
  if (world.raycast(start.x, start.y, start.z, 0, 1, 0, UPRIGHT, hit)) start.y -= Math.min(UPRIGHT - hit.t, world.raycast(start.x, start.y, start.z, 0, -1, 0, UPRIGHT, hit) ? hit.t / 2 : UPRIGHT);
  const path = route(world, start, e.set(x, y + above, z));
  return path && [start, ...path];
}

export class Pilot {
  constructor(hero, world, camera) {
    Object.assign(this, { hero, world, camera });
    this.sight = { from: new Vector3(), way: new Vector3() };
    this.goal = new Vector3();
    this.mark = { x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0 }; // what has been tapped, to show it
    this.lost = null; // why the last tap led nowhere: 'far' or 'shut'
    this.next = null; // a second place to go to from there
    this.stop();
  }

  stop() { this.walks = this.pulls = this.fresh = this.climbs = false; this.best = Infinity; this.still = this.shown = this.tries = 0; this.next = null; if (this.flies) this.hero.path = null; this.flies = false; }

  // x, y: -1..1 in the picture
  tap(x, y) {
    const { hero, camera, sight: { from, way } } = this;
    from.copy(camera.position); way.set(x, y, 0.5).unproject(camera).sub(from).normalize();
    this.stop();
    const start = Math.max(0, d.subVectors(hero.centre, from).dot(way)); // not what is between the camera and the roach
    // The ground beside it or behind it, seen from above
    const beside = hero.grounded && !hero.climbing && !hero.host && way.y < 0 ? (from.y - hero.position.y) / -way.y : Infinity;
    if (beside < start && this.world.raycast(from.x + way.x * beside, hero.position.y + LEVEL, from.z + way.z * beside, 0, -1, 0, 2 * LEVEL, hit) && hit.ny > 0.7) { this.walk(); return; }
    p.copy(from).addScaledVector(way, start);
    const far = hero.bodies.reach(p, way, hero.range, hero.host).t, solid = this.world.raycast(p.x, p.y, p.z, way.x, way.y, way.z, hero.range, hit);
    if (solid && hit.t < far && hit.ny > 0.7 && hero.grounded && !hero.climbing && !hero.host && Math.abs(hit.y - hero.position.y) < LEVEL) this.walk();
    else { this.pulls = this.fresh = true; this.place = solid && hit.t < far && hit.ny > 0.7 ? { x: hit.x, y: hit.y, z: hit.z } : null; }
  }

  show({ x, y, z, nx = 0, ny = 1, nz = 0 }) { Object.assign(this.mark, { x, y, z, nx, ny, nz }); this.goal.set(x, y, z); this.shown = 1; }
  walk() { this.walks = true; this.show(hit); }

  // To a place one can stand on, food for one, that need not be in sight; then on to its `next`, if it has one
  reach(place) {
    const { hero, world } = this, level = hero.grounded && !hero.climbing && !hero.host && Math.abs(place.y - hero.position.y) < LEVEL, far = hero.position.distanceTo(p.set(place.x, place.y, place.z));
    this.stop(); this.show(place); this.next = place.next ?? null;
    if (level && !world.blocked(hero.position.x, hero.position.y + 0.02, hero.position.z, place.x, place.y + 0.02, place.z)) this.walks = true;
    else if (far > FLIES) this.lost = 'far';
    else if (!this.fly(place)) { if (level) this.walks = true; else this.lost = 'shut'; } // perhaps there is a gap below
  }

  fly(place) {
    const path = flight(this.hero, this.world, place);
    if (!path) return false;
    this.hero.soar(path); this.walks = false; this.flies = true; this.best = Infinity; this.still = 0;
    return true;
  }

  // On a wall, a little below where the line went: up to there, or over the edge above it
  climb() {
    const { hero, goal, world } = this, { hold } = hero; this.climbs = true; this.best = Infinity; this.still = 0;
    this.high = world.raycast(goal.x + hold.x * 0.03, goal.y + EDGE, goal.z + hold.z * 0.03, -hold.x, 0, -hold.z, 0.06, hit) ? goal.y : Infinity;
  }

  // Does it get closer? `left` in m
  stalls(left, dt, most) {
    if (left < this.best - 0.004) { this.best = left; this.still = 0; } else this.still += dt;
    return this.still > most;
  }

  // What the player does, c as read() of input.js returns it, and what follows from the last tap. meal: it is eating
  steer(dt, c, { meals, meal, calm, stuck }) {
    const { hero } = this, by = Math.hypot(c.x, c.y) > 0.2;
    this.shown -= dt; this.lost = null;
    if (stuck) { this.stop(); return c; }
    if (c.tap?.place) this.reach(c.tap.place); else if (c.tap) this.tap(c.tap.x, c.tap.y);
    if (c.jump || c.kick) this.stop();
    if (this.flies) {
      const stuck = !!hero.path && this.stalls(hero.path.length * 10 + hero.centre.distanceTo(hero.path[0]), dt, STUCK);
      if (by || stuck || !hero.path) { hero.path = null; this.flies = false; }
      if (stuck && !by && !(this.tries++ < AGAIN && this.fly(this.goal))) this.lost = 'shut';
      return c;
    }
    if (this.pulls) {
      if (this.fresh) { if (hero.line) hero.letGo(); hero.pulling = this.fresh = false; return { ...c, line: true }; }
      const { line } = hero; if (line) { this.goal.copy(line.points[0]); this.zips = line.zip && !line.person; }
      if (!line || (line.zip && this.stalls(hero.centre.distanceTo(line.points[0]), dt, HANGS))) this.pulls = false;
      if (hero.missed && !(this.place && this.fly(this.place))) this.lost = 'shut';
      if (!line && this.zips && !by && hero.climbing && !hero.host) this.climb();
      this.zips &&= !!line;
      return { ...c, line: this.pulls };
    }
    if (by) { this.walks = this.climbs = false; this.next = null; return c; }
    if (this.next && !this.walks && hero.grounded && hero.position.distanceTo(this.goal) < 0.12) this.reach(this.next);
    if (this.climbs) {
      const { hold, look, position: { y } } = hero;
      if (!hero.climbing || y >= this.high || this.stalls(-y, dt, STUCK)) this.climbs = false; else return { ...c, x: hold.x * look.z - hold.z * look.x, y: -hold.x * look.x - hold.z * look.z };
    }
    if (!hero.grounded || hero.climbing || hero.host || meal || c.lie) { this.walks &&= !meal && !hero.climbing; return c; }
    if (!this.walks) {
      // Food within reach
      const near = calm ? SMELL.calm : SMELL.hunted, at = hero.position; let least = near, food = null;
      for (const f of meals) if (f.left > 0 && f !== this.given && Math.abs(f.y - at.y) < LEVEL) { const l = Math.hypot(f.x - at.x, f.z - at.z); if (l < least) { least = l; food = f; } }
      if (!food) { this.food = null; return c; }
      if (food !== this.food) { this.food = food; this.best = Infinity; this.still = 0; }
      if (this.stalls(least, dt, STUCK)) this.given = food; // something is in the way
      return this.to(c, food, EATS);
    }
    this.given = null;
    if (this.stalls(Math.hypot(this.goal.x - hero.position.x, this.goal.z - hero.position.z), dt, STUCK)) { this.walks = false; if (hero.position.distanceTo(this.goal) > 0.1 && !this.fly(this.goal)) this.lost = 'shut'; return c; }
    const o = this.to(c, this.goal, THERE); if (o === c) this.walks = false;
    return o;
  }

  // The stick that leads there
  to(c, { x, z }, near) {
    const { look, position } = this.hero; d.set(x - position.x, 0, z - position.z); const l = d.length(); if (l < near) return c;
    d.multiplyScalar((l < SLOW ? 0.5 : 1) / l);
    return { ...c, x: d.z * look.x - d.x * look.z, y: d.x * look.x + d.z * look.z };
  }
}
