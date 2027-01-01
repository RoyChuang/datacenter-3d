import { Vector3 } from 'three';
import { CEILING, ROOM } from '../../office/layout.js';
import { MAX_CONTACTS } from './world.js';
import { GRAVITY, Line, beat, findAnchor, tire } from './aerial.js';
import { MOST } from './bodies.js';
import { PLAY } from './place.js';

// The roach is a ball of 7.5 mm that always touches the surface. After every short step it is pushed out of whatever it
// sank into and pulled back to what it left, so it can neither tunnel nor lose its hold, it rolls around edges by
// itself and it stays out of gaps that are too low for the body. Running into something steep means climbing it, and it
// keeps to the upright plane in which it came (`right`), so it crosses things instead of circling them. What is shown
// (normal, position) is a second, smoothed frame that also looks half a body ahead and behind; `look` and `forward`
// live in that frame and turn with it.
// In the air the same ball is swept along its velocity; a line, the wings (aerial.js) or a kick change that velocity.
export const PACE = { walk: 0.26, run: 0.52, dash: 1.15 }; // m/s
const PICK_UP = 0.05; // s to reach the wanted speed
const HOP = 1.83; // m/s along the normal: 17 cm high
const KICK = { rise: 0.12, aim: 0.34, last: 1.4, speed: 2.4 }; // s after the hop, s in which it turns to what it goes for, s in all, m/s
const RECOIL = [0.8, 1.5]; // m/s back and up
const DROP = 0.06; // m: a lower edge this close above a floor is left for the floor instead of being rounded
const SETTLE = 0.05; // s in which the posture follows the surface,
const SETTLE_WAY = 0.04; // or m of way, whichever comes first
const MAX_TURN = [14, 12]; // rad/s, at rest and added per m/s
const BODY_TURN = 0.06; // s in which the body turns to the way it goes
const MAX_PITCH = 0.9;
const SLIDE = Math.cos(0.5); // steep obstacles met at a flatter angle are passed along, not climbed
const MEMORY = 0.25; // m of way over which it forgets the direction in which it set out
const LOOK_TURN = 5; // rad/s, at most
const TURN_BACK = 7; // rad/s, out of a dead end
const LOOK_BACK = 0.15; // s in which the view turns to the remembered direction
const UNWIND = 0.35; // m of way over which it forgets how far it has wound around something
const FULL = 4.5; // rad wound after which it starts to turn off along the thing
const LOST = 0.6; // m of way in that state after which it lets go: it only runs around something small
const PUSH_OFF = 0.6; // m/s away from the surface when a line pulls it off
const GRAZE = Math.sin(0.436); // on the line, flatter hits than this are slid along
const WEDGED = 0.25; // s in which it lies still on somebody, who gives no hold, before it slips through
const SLIP = 0.12; // s in which a new line gets it off the surface it stood on
const UNFOLD = 0.16; // s after a hop before the wings open, so that a tap is just a hop
const UPSWING = 0.12; // s in which it weighs half as much after letting go of the line in the forward upswing
const HANG = 0.87; // rad: how far it leans towards the line
const AIR_TURN = 0.1; // s in which the posture changes in the air
const TOUCHING = 1.04; // radii from the centre within which a surface counts as touched
const TALL = 0.056; // m: less room above and it goes on all fours
const SKY = [[0, 1, 0], [0.5, 0.87, 0], [-0.5, 0.87, 0], [0, 0.87, 0.5], [0, 0.87, -0.5]]; // where it looks for cover,
const COVER = 0.9; // m high
const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);

const a = new Vector3(), b = new Vector3(), course = new Vector3(), ahead = new Vector3(), next = new Vector3(), axis = new Vector3(), aim = new Vector3(), side = new Vector3(), from = new Vector3(), heading = new Vector3(), spare = new Vector3(), was = new Vector3();
const clamp = (v, low, high) => Math.min(Math.max(v, low), high);

// Turns v by the shortest rotation that takes the unit vector `from` to `to`
function carry(v, from, to) {
  const c = 1 + from.dot(to);
  if (c < 1e-4) return v.negate();
  const k = (from.dot(v) + to.dot(v)) / c, l = 2 * from.dot(v);
  return v.set(v.x + l * to.x - k * (from.x + to.x), v.y + l * to.y - k * (from.y + to.y), v.z + l * to.z - k * (from.z + to.z));
}

// The horizontal direction in which a tangent of the surface with this normal leads; straight up or down a wall it is the
// way off the wall
function level(v, normal, out) {
  const steep = Math.max(0, 0.6 - Math.hypot(v.x, v.z));
  out.set(v.x + normal.x * steep, 0, v.z + normal.z * steep);
  return out.lengthSq() > 1e-6 ? out.normalize() : out.set(1, 0, 0);
}
// The other way round: the tangent that leads in this horizontal direction, on a surface that is not too steep
const rise = (v, normal) => v.setY(-(v.x * normal.x + v.z * normal.z) / normal.y).normalize();

const flatten = (v, normal) => v.addScaledVector(normal, -v.dot(normal)).normalize();
// Angle from one tangent to another, positive to the left
const between = (v, w, normal) => Math.atan2(spare.crossVectors(v, w).dot(normal), v.dot(w));

export class Crawler {
  constructor(world, { length = 0.05 } = {}) {
    this.world = world;
    this.bodies = null; // people and food, see bodies.js
    this.radius = length * 0.15;
    this.reach = length * 0.44; // from the middle to either end
    this.position = new Vector3();
    this.normal = new Vector3(0, 1, 0);
    this.forward = new Vector3(1, 0, 0);
    this.look = new Vector3(1, 0, 0);
    this.speed = 0;
    this.grounded = false;

    this.centre = new Vector3(); // of the ball
    this.hold = new Vector3(0, 1, 0); // unsmoothed normal at the surface it holds on to
    this.lean = new Vector3(0, 1, 0); // the same, but between both surfaces when it follows a corner
    this.velocity = new Vector3(); // in the air
    this.pace = 0;
    this.heading = 0; // of the last walk, from `look` to the left
    this.walking = false;
    this.right = new Vector3(1, 0, 0); // right-hand side of the way it goes
    this.lift = 0;
    this.dodge = 1; // the side to which it turns when both are as good
    this.flow = new Vector3(); // mean velocity of the last moments
    this.effort = 0; // and the speed it should have had
    this.wound = 0; // rad it has lately turned over along its way, round a leg for example
    this.contacts = new Float64Array((MAX_CONTACTS + 6 + MOST) * 7); // as world.touch() gives them, then the fences
    this.solid = 0;
    this.all = 0;
    this.ways = new Float64Array(4 * 8);
    this.hit = {};
    this.end = [0, 0];

    this.line = null;
    this.target = null; // where a line would stick, after seek()
    this.aimed = {};
    this.missed = false; // the button was pressed in this step, but there was nothing to shoot at
    this.pulling = false; // the button is held
    this.wings = 1;
    this.flying = false;
    this.aloft = false; // in the air by more than a hop
    this.folded = 0; // s until the wings may open
    this.buoyant = 0; // s of the upswing left
    this.bearing = new Vector3(1, 0, 0); // horizontal direction of the view in the air
    this.steer = new Vector3(); // horizontal, length 0..1
    this.roll = false; // it landed upside down and still has to turn over
    this.wedged = 0; // s
    this.sunk = false; // nobody stops it until it has landed
    this.kicking = -1; // s since the kick began
    this.delay = 0; // s until the hop becomes a kick
    this.spent = 0; // s until it bounces off what it has kicked
    this.aim = null; // Vector3 the kick goes for
    this.turning = 0; // rad/s, to the left
    this.low = false;
    this.light = 1; // 0 under something .. 1 in the open
    this.hidden = false;
    this.sky = [0, 0, 0, 0, 0];
    this.beam = 0;
  }

  // How it moves, in the words of the rider
  get on() { return this.grounded ? (this.hold.y > 0.72 && !this.low ? 'floor' : 'wall') : this.line ? 'line' : 'air'; }

  place(position, normal, forward) {
    this.normal.copy(normal).normalize();
    this.look.copy(flatten(a.copy(forward), this.normal));
    this.forward.copy(this.look);
    this.centre.copy(position).addScaledVector(this.normal, this.radius);
    this.velocity.set(0, 0, 0);
    this.line = null;
    this.flying = this.aloft = this.roll = this.sunk = false;
    this.wedged = this.delay = this.spent = this.turning = 0;
    this.kicking = -1;
    this.wings = 1;
    this.pace = this.speed = this.lift = this.heading = this.wound = this.lost = this.effort = 0;
    this.flow.set(0, 0, 0);
    this.grounded = this.settle(this.centre, this.radius, this.normal);
    this.hold.copy(this.normal);
    if (this.grounded) this.grip(this.normal);
    this.lean.copy(this.hold);
    this.right.crossVectors(this.look, this.normal);
    this.show();
  }

  turn(angle) {
    flatten(this.look.applyAxisAngle(this.normal, angle), this.normal);
    this.right.applyAxisAngle(this.normal, angle);
    this.bearing.applyAxisAngle(UP, angle);
  }

  // pace: m/s at full deflection; aim: Vector3 a kick goes for, or null
  step(dt, { ahead: along = 0, side: across = 0, pace = PACE.run, jump = false, fly = false, line = false, kick = false, aim: goal = null, tilt } = {}) {
    was.copy(this.forward);
    this.aim = goal;
    const wish = Math.min(Math.hypot(along, across), 1);
    if (wish > 0) {
      const heading = Math.atan2(-across, along);
      if (!this.walking) this.right.copy(this.look).applyAxisAngle(this.normal, heading).cross(this.normal);
      else if (heading !== this.heading) this.right.applyAxisAngle(this.normal, heading - this.heading);
      this.heading = heading;
    }
    this.walking = wish > 0;
    (this.aloft ? this.steer.copy(this.bearing) : level(this.look, this.normal, this.steer)).applyAxisAngle(UP, this.heading).multiplyScalar(wish);
    let path = 0;
    this.missed = line && !this.pulling && !this.shoot(tilt);
    if (!line && this.line) this.letGo();
    this.pulling = line;
    if (this.grounded && jump) this.leap();
    if (kick) this.kick();
    if (this.grounded) this.makeWay();
    const time = Math.min(dt, 0.1);
    for (let left = time; left > 1e-6;) {
      let h;
      if (this.grounded) {
        // At an edge the posture has to come round before the roach runs on
        const slow = clamp((this.normal.dot(this.hold) + 0.5) / 1.2, 0, 1);
        const target = wish * pace;
        const v = this.pace * slow;
        h = Math.min(left, 1 / 120, v > 0 ? 0.4 * this.radius / v : 1);
        this.pace += (target - this.pace) * (1 - Math.exp(-h / PICK_UP));
        if (this.pace < 1e-3) this.pace = 0;
        this.wings = tire(this.wings, h, 'rest');
        if (this.roll) this.right.copy(flatten(a.copy(this.look), this.hold)).applyAxisAngle(this.hold, this.heading).cross(this.hold);
        from.copy(this.centre);
        const beside = this.hold.y > -0.5;
        const moved = this.crawl(this.pace * slow * h);
        path += moved;
        this.stand(h, moved);
        // Running on the spot? Then this is a dead end
        const k = 1 - Math.exp(-h / 0.1);
        this.flow.lerp(a.subVectors(this.centre, from).divideScalar(h), k);
        this.effort += (this.pace * slow - this.effort) * k;
        if (wish > 0 && this.flow.length() < 0.2 * this.effort) this.turnBack(h);
        if (this.lost > LOST) {
          this.lost = this.wound = 0;
          level(this.look, this.normal, this.bearing);
          this.wayOn(this.hold, this.velocity).multiplyScalar(this.pace).addScaledVector(this.hold, PUSH_OFF);
          this.grounded = false;
        } else if (beside && this.hold.y <= -0.5 && this.forward.y < -0.5 && this.ray(this.centre, DOWN, DROP) && this.hit.ny > 0.7) { // most partitions end 3 cm above the floor
          this.velocity.set(0, -this.pace, 0);
          this.grounded = false;
        }
      } else {
        h = Math.min(left, 1 / 120);
        path += this.velocity.length() * h;
        this.fly(h, fly);
      }
      left -= h;
    }
    this.speed = time > 0 ? path / time : 0;
    this.turning = time > 0 ? between(flatten(was, this.normal), this.forward, this.normal) / time : 0;
    this.low = this.grounded && this.ray(this.centre, this.hold, TALL);
    this.shade(time);
    this.show();
  }

  // The way to go on a surface that faces `n`, into `out`. The roach keeps to the upright plane in which it came, as far as
  // that cuts the surface: a caster or a cup hit off-centre would otherwise send it round and round.
  wayOn(n, out) {
    out.crossVectors(n, this.right);
    const slack = 0.5 - out.length();
    if (slack > 0) out.addScaledVector(carry(spare.copy(this.look).applyAxisAngle(this.normal, this.heading), this.normal, n), slack * 2);
    return flatten(out, n);
  }

  // Nothing goes on here (a crevice, the open door): turn away from what stands in the way
  turnBack(h) {
    const { contacts, normal } = this;
    this.sense(this.centre, this.radius * 1.45);
    this.wayOn(normal, course);
    a.copy(course).multiplyScalar(-0.1);
    for (let o = 0; o < this.all * 7; o += 7) a.add(b.fromArray(contacts, o + 1));
    flatten(a, normal);
    let angle = between(course, a, normal);
    if (Math.abs(angle) > 2.5 || Math.abs(angle) < 0.3) angle = this.dodge * Math.PI;
    this.turn(clamp(angle, -TURN_BACK * h, TURN_BACK * h));
  }

  show() {
    this.position.copy(this.centre).addScaledVector(this.normal, this.lift - this.radius);
  }

  // ---------------- surface ----------------

  // All contacts within `radius`: first the solid ones, then the fences around the building (an open door, say) and the
  // people, which stop the roach but give no hold
  sense(p, radius) {
    const out = this.contacts;
    let n = this.solid = this.world.touch(p.x, p.y, p.z, radius, out);
    const fence = (gap, x, y, z) => {
      const d = gap + this.radius;
      if (d >= radius) return;
      const o = n++ * 7;
      out[o] = d; out[o + 1] = x; out[o + 2] = y; out[o + 3] = z;
    };
    fence(p.x - PLAY.x[0], 1, 0, 0);
    fence(ROOM.far + 0.2 - p.x, -1, 0, 0);
    fence(p.y + 0.05, 0, 1, 0);
    fence(CEILING + 0.05 - p.y, 0, -1, 0);
    fence(p.z - (p.x < -0.3 ? ROOM.annexWindow : ROOM.window) + 0.2, 0, 0, 1);
    fence(ROOM.door + 0.001 - this.radius - p.z, 0, 0, -1);
    this.all = this.bodies && !this.sunk ? this.bodies.touch(p, radius, out, n, this.grounded) : n;
  }

  // A foot comes down where it stands, or it has landed on its dinner
  makeWay() {
    const { centre, hold, radius } = this;
    if (!this.bodies?.touch(centre, radius * 0.9, this.contacts, 0, true)) return;
    if (!this.settle(next.copy(centre), radius, hold)) return;
    const moved = a.subVectors(next, centre).length();
    if (moved < 1e-5 || this.ray(centre, a.divideScalar(moved), moved)) return;
    centre.copy(next);
    this.grip(hold);
  }

  // Moves p to where the ball touches the surface without sinking in; false when there is no room for it. It stays on the
  // surface that faces like `follow` if it can. `fit`: how close surfaces may come, in radii
  settle(p, pull, follow, fit = 0.98) {
    const r = this.radius, { contacts } = this;
    for (let round = 0; round < 6; round++) {
      this.sense(p, r + pull);
      if (!this.solid) return false;
      let nearest = 0, held = 0, best = Infinity, least = Infinity;
      for (let i = 0; i < this.all; i++) {
        const d = contacts[i * 7];
        least = Math.min(least, d);
        if (i >= this.solid) continue;
        if (d < contacts[nearest * 7]) nearest = i;
        const cost = d - r * 0.5 * follow.dot(a.fromArray(contacts, i * 7 + 1));
        if (cost < best) { best = cost; held = i; }
      }
      if (least > r * fit) {
        if (!this.reachable(held, fit)) held = nearest;
        p.addScaledVector(a.fromArray(contacts, held * 7 + 1), Math.min(r - contacts[held * 7], 0));
        return true;
      }
      // Out of all of them in turn
      b.copy(p);
      for (let turn = 0; turn < 10; turn++) {
        let worst = 0;
        for (let o = 0; o < this.all * 7; o += 7) {
          if (contacts[o] > r * 1.5) continue;
          a.fromArray(contacts, o + 1);
          const sunk = r - contacts[o] - (p.x - b.x) * a.x - (p.y - b.y) * a.y - (p.z - b.z) * a.z;
          if (sunk <= 0) continue;
          p.addScaledVector(a, sunk);
          worst = Math.max(worst, sunk);
        }
        if (worst < r * 0.005) break;
      }
    }
    return false;
  }

  // Whether the ball can move up to contact `i` without running into another one
  reachable(i, fit) {
    const { contacts, radius } = this, gap = contacts[i * 7] - radius;
    a.fromArray(contacts, i * 7 + 1);
    for (let o = 0; o < this.all * 7; o += 7) if (contacts[o] - gap * a.dot(b.fromArray(contacts, o + 1)) < radius * fit) return false;
    return true;
  }

  // Takes hold of the touched surface that faces most like `normal`
  grip(normal) {
    const { contacts, radius } = this;
    this.sense(this.centre, radius * 1.45);
    let best = -2, from = -1;
    for (let o = 0; o < this.solid * 7; o += 7) {
      if (contacts[o] > radius * TOUCHING) continue;
      const dot = normal.x * contacts[o + 1] + normal.y * contacts[o + 2] + normal.z * contacts[o + 3];
      if (dot > best) { best = dot; from = o; }
    }
    if (from >= 0) this.hold.fromArray(contacts, from + 1);
  }

  // One step of less than half a radius; returns how far it came
  crawl(length) {
    if (!length) return 0;
    const { centre, contacts, radius, ways } = this;
    this.sense(centre, radius * 1.45);
    // A tight spot may not get much tighter
    let room = radius;
    for (let o = 0; o < this.all * 7; o += 7) room = Math.min(room, contacts[o]);
    room /= radius;
    const fit = room < 0.9 ? room * 0.9999 : clamp(room - 0.002, 0.9, 0.98);

    const found = this.findWays();
    for (let o = 0; o < found * 8; o += 8) {
      const moved = this.go(ahead.fromArray(ways, o + 1), axis.fromArray(ways, o + 4), ways[o + 7], length, fit);
      if (moved) return moved;
    }
    return 0;
  }

  go(way, follow, corner, length, fit) {
    const { centre, contacts, hold, lean, radius } = this;
    next.copy(centre).addScaledVector(way, length);
    if (!this.settle(next, length * 2, follow, fit)) return 0;
    const moved = next.distanceTo(centre);
    if (moved < Math.min(length * 0.25, 1e-4)) return 0;
    // The space within one radius of the centre is known to be empty; only a longer correction could cross a sheet
    if (moved > radius * 0.85 && this.ray(centre, a.subVectors(next, centre).divideScalar(moved), moved)) return 0;
    centre.copy(next);
    this.grip(follow);
    lean.copy(hold);
    if (corner) {
      // In a corner the back points away from both surfaces
      for (let o = 0; o < this.solid * 7; o += 7) if (contacts[o] < radius * TOUCHING) lean.add(a.fromArray(contacts, o + 1));
      if (lean.lengthSq() > 0.3) lean.normalize(); else lean.copy(hold);
    }
    return moved;
  }

  // Fills `ways` with up to four directions worth trying, the best first: [score, direction, normal of the surface, corner]
  findWays() {
    const { contacts, hold, radius, solid } = this;
    const touching = radius * TOUCHING;
    let found = 0, current = -1, best = -2;
    for (let i = 0; i < solid; i++) {
      const o = i * 7, dot = hold.x * contacts[o + 1] + hold.y * contacts[o + 2] + hold.z * contacts[o + 3];
      if (contacts[o] < touching && dot > best) { best = dot; current = i; }
    }
    if (current < 0) return 0;
    const onward = this.wayOn(a.fromArray(contacts, current * 7 + 1), b);

    const add = (score, v, from, corner) => {
      for (let o = 0; o < this.all * 7; o += 7) {
        const into = v.x * contacts[o + 1] + v.y * contacts[o + 2] + v.z * contacts[o + 3];
        if (into < -0.04 && contacts[o] < touching) return;
      }
      const { ways } = this;
      let at = Math.min(found, 3);
      if (found === 4 && ways[24] >= score) return;
      for (; at > 0 && ways[(at - 1) * 8] < score; at--) ways.copyWithin(at * 8, (at - 1) * 8, at * 8);
      const o = at * 8;
      ways[o] = score; ways[o + 1] = v.x; ways[o + 2] = v.y; ways[o + 3] = v.z;
      for (let k = 0; k < 3; k++) ways[o + 4 + k] = contacts[from * 7 + 1 + k];
      ways[o + 7] = corner;
      found = Math.min(found + 1, 4);
    };

    for (let i = 0; i < solid; i++) {
      if (contacts[i * 7] > touching) continue;
      this.wayOn(axis.fromArray(contacts, i * 7 + 1), ahead);
      add(i === current ? 4 : 2 + ahead.dot(onward), ahead, i, 0);
    }
    if (found && this.ways[0] === 4) return found;
    // Along the corner between two surfaces, unless that hardly leads the right way
    for (let i = 0; i < solid; i++) {
      if (contacts[i * 7] > touching) continue;
      for (let j = i + 1; j < this.all; j++) {
        if (contacts[j * 7] > touching) continue;
        const n = axis.fromArray(contacts, i * 7 + 1), m = a.fromArray(contacts, j * 7 + 1), steep = n.dot(m) < 0.5;
        ahead.crossVectors(n, m);
        if (ahead.lengthSq() < 0.01) continue;
        ahead.normalize();
        const along = ahead.dot(onward);
        if (steep && Math.abs(along) > SLIDE && (i === current || j === current) && Math.abs(this.wound) < FULL) {
          if (along < 0) ahead.negate();
          add(5, ahead, current, 0);
          continue;
        }
        let gain = this.wayOn(n, side).dot(ahead);
        if (j < solid) gain = (gain + this.wayOn(m, side).dot(ahead)) / 2;
        if (gain < 0) ahead.negate();
        if (Math.abs(gain) > 0.15) add(Math.abs(gain), ahead, j === current ? j : i, 1);
      }
    }
    return found;
  }

  // ---------------- posture ----------------

  stand(h, moved) {
    const { forward, lean, look, normal, right } = this;
    // Where the two ends of the body would be if it lay along the surface
    const nose = flatten(carry(ahead.copy(forward), normal, lean), lean);
    this.probe(nose, 1);
    const [x1, y1] = this.end;
    this.probe(nose, -1);
    const [x0, y0] = this.end;
    const span = Math.max(x1 - x0, this.reach * 0.2);
    const pitch = clamp(Math.atan2(y1 - y0, span), -MAX_PITCH, MAX_PITCH);
    aim.copy(lean).multiplyScalar(Math.cos(pitch)).addScaledVector(nose, -Math.sin(pitch));
    // In an inner corner the body bridges the corner instead of lying in it
    let lift = clamp((y0 - (y1 - y0) * x0 / span) * Math.cos(pitch), 0, this.reach * 0.4);
    if (lift > 0 && this.ray(this.centre, lean, this.radius + lift)) lift = Math.max(0, this.hit.t - this.radius);
    this.lift += (lift - this.lift) * (1 - Math.exp(-h / SETTLE));

    this.wayOn(normal, course);
    if (this.roll) this.roll = this.overhead(aim);
    this.turnTo(aim, h, h / SETTLE + moved / SETTLE_WAY, this.roll ? this.look : a.crossVectors(course, normal), this.roll);
    if (!this.walking || this.roll) return;
    // `normal` now leans towards the old way by the angle it has tipped over
    const tipped = Math.asin(clamp(normal.dot(course), -1, 1));
    this.wound = this.wound * Math.exp(-moved / UNWIND) + tipped;
    // Once around a chair leg (or inside a cup) is enough: turn off along it, rather up than down
    const excess = Math.min(Math.abs(this.wound) - FULL, 2.5);
    this.lost = excess > 0 ? this.lost + moved : 0;
    if (excess > 0) {
      if (Math.abs(right.y) > 0.2) this.dodge = -Math.sign(right.y);
      right.applyAxisAngle(normal, this.dodge * excess * Math.abs(tipped) * 0.7);
    }
    this.wayOn(normal, course);
    right.lerp(a.crossVectors(course, normal), excess > 0 ? 1 : 1 - Math.exp(-moved / MEMORY)).normalize();
    // The view and the body turn to the way
    const view = between(a.copy(look).applyAxisAngle(normal, this.heading), course, normal) * (1 - Math.exp(-h / LOOK_BACK));
    flatten(look.applyAxisAngle(normal, clamp(view, -LOOK_TURN * h, LOOK_TURN * h)), normal);
    flatten(forward.applyAxisAngle(normal, between(forward, course, normal) * (1 - Math.exp(-h / BODY_TURN))), normal);
  }

  ray(from, direction, length) {
    return this.world.raycast(from.x, from.y, from.z, direction.x, direction.y, direction.z, length, this.hit);
  }

  // Where one end of the body (sign 1 = front) gets when it follows the surface: distance along `nose` and height, in `end`
  probe(nose, sign) {
    const { centre, lean, reach, radius, hit, end } = this;
    const way = next.copy(nose).multiplyScalar(sign);
    let x = reach, y;
    if (this.ray(centre, way, reach + radius)) {
      const wall = b.set(hit.nx, hit.ny, hit.nz);
      const free = clamp(hit.t - radius / Math.max(-wall.dot(way), 0.3), 0, reach);
      carry(axis.copy(way), lean, wall);
      x = free + (reach - free) * axis.dot(way);
      y = (reach - free) * axis.dot(lean);
    } else {
      b.copy(centre).addScaledVector(way, reach);
      axis.copy(lean).negate();
      if (this.ray(b, axis, reach + radius)) y = radius - hit.t;
      else {
        // Past an edge: feel back under it
        x = this.ray(b.addScaledVector(axis, radius * 1.6), way.negate(), reach) ? reach - hit.t : reach / 2;
        y = x - reach;
      }
    }
    end[0] = x * sign;
    end[1] = y;
  }

  // Turns the whole visible frame so that the normal approaches `target`. `ease`: 1 = two thirds of the way; `over`: axis
  // for a complete turn-over, or with `roll` for the whole turn
  turnTo(target, h, ease, over, roll = false) {
    const { normal, look, forward } = this;
    const dot = clamp(normal.dot(target), -1, 1);
    if (dot > 0.9999999) return;
    axis.crossVectors(normal, target);
    if (roll) axis.copy(over).multiplyScalar(axis.dot(over) < 0 ? -1 : 1);
    else if (dot < -0.98) axis.copy(over);
    axis.normalize();
    const angle = Math.acos(dot);
    const part = Math.min(angle * (1 - Math.exp(-ease)), (MAX_TURN[0] + MAX_TURN[1] * this.pace) * h);
    normal.applyAxisAngle(axis, part).normalize();
    flatten(look.applyAxisAngle(axis, part), normal);
    flatten(forward.applyAxisAngle(axis, part), normal);
  }

  // Turns to something near it while it stands
  attend(point, h) {
    flatten(a.subVectors(point, this.centre), this.normal);
    flatten(this.forward.applyAxisAngle(this.normal, between(this.forward, a, this.normal) * (1 - Math.exp(-h * 8))), this.normal);
  }

  // ---------------- air ----------------

  leap() {
    const { velocity, normal, hold } = this;
    this.wayOn(normal, course);
    // From a ceiling it just lets go
    velocity.copy(normal).multiplyScalar(normal.y < -0.3 ? HOP * 0.3 : HOP).addScaledVector(course, this.pace);
    velocity.addScaledVector(hold, Math.max(0, 0.5 - velocity.dot(hold)));
    level(this.look, normal, this.bearing);
    this.grounded = false;
    this.folded = UNFOLD;
  }

  kick() {
    if (this.kicking >= 0 || this.delay > 0) return;
    if (this.grounded) {
      this.leap();
      this.delay = KICK.rise;
    } else this.kicking = 0;
    if (this.line) this.letGo();
    this.aloft = true;
  }

  // First it winds up, then it flies straight at what it goes for
  lunge(h) {
    const { velocity, aim: goal, centre, forward } = this;
    this.kicking += h;
    if (this.kicking > KICK.last) this.kicking = -1;
    else if (this.kicking < KICK.aim) velocity.multiplyScalar(Math.exp(-3 * h)).setY(velocity.y + (0.3 - velocity.y) * (1 - Math.exp(-8 * h)));
    else {
      if (goal) a.subVectors(goal, centre).normalize(); else a.set(forward.x, 0, forward.z).normalize().multiplyScalar(0.8).setY(-0.6);
      velocity.lerp(a.multiplyScalar(KICK.speed), 1 - Math.exp(-16 * h));
    }
  }

  recoil() {
    const { velocity } = this, flat = Math.hypot(velocity.x, velocity.z) || 1;
    velocity.set(-velocity.x / flat * RECOIL[0], RECOIL[1], -velocity.z / flat * RECOIL[0]);
    this.kicking = -1;
    this.spent = 0;
  }

  // One look upwards per step: how open is it above?
  shade(dt) {
    const i = this.beam = (this.beam + 1) % SKY.length, { centre: c, sky } = this, [x, y, z] = SKY[i];
    sky[i] = c.y < 2.3 && this.world.blocked(c.x, c.y + 0.01, c.z, c.x + x * COVER, c.y + 0.01 + y * COVER, c.z + z * COVER) ? 1 : 0;
    const closed = (sky[0] + sky[1] + sky[2] + sky[3] + sky[4]) / 5;
    this.light += (1 - closed - this.light) * (1 - Math.exp(-8 * dt));
    this.hidden = closed >= 0.6;
  }

  // Looks for the best place for a line, into `target`
  seek(tilt) {
    const hanging = this.grounded && this.hold.y < -0.5;
    this.target = findAnchor(this.world, this.centre, this.aloft ? this.bearing : level(this.look, this.normal, heading), tilt, hanging, this.aimed) ? this.aimed : null;
    return this.target;
  }

  shoot(tilt) {
    if (!this.seek(tilt)) return false;
    const { velocity, hold } = this;
    if (!this.aloft) level(this.look, this.normal, this.bearing);
    if (this.grounded) {
      this.wayOn(hold, velocity).multiplyScalar(this.pace).addScaledVector(hold, PUSH_OFF);
      this.grounded = false;
    }
    this.line = new Line(this.world, this.target, this.centre, velocity, this.bearing);
    this.kicking = -1;
    this.delay = this.spent = 0;
    this.aloft = true;
    return true;
  }

  letGo() {
    const { velocity, steer, bearing } = this;
    const onward = velocity.dot(bearing) > 0 || velocity.dot(steer) > 0;
    if (velocity.y > 0 && onward) this.buoyant = UPSWING;
    this.line = null;
  }

  fly(h, flap) {
    const { velocity, centre, line, steer } = this;
    this.folded -= h;
    this.buoyant -= h;
    const gravity = this.buoyant > 0 ? GRAVITY / 2 : GRAVITY;
    this.roll = false;
    if (this.delay > 0 && (this.delay -= h) <= 0) this.kicking = 0;
    if (this.spent > 0 && (this.spent -= h) <= 0) this.recoil();
    this.flying = flap && !line && this.folded <= 0 && this.kicking < 0;
    if (line) {
      line.pull(h, centre, velocity, steer);
      this.wings = tire(this.wings, h, 'swing');
    } else if (this.kicking >= 0) this.lunge(h);
    else if (this.flying) {
      beat(velocity, steer, this.wings, h);
      this.wings = tire(this.wings, h, 'fly');
      this.aloft = true;
    } else velocity.y -= gravity * h / 2;

    from.copy(centre);
    const free = this.sweep(h);
    if (this.grounded) return;
    this.wedged = free || line || this.flying || from.distanceTo(centre) > 0.2 * h ? 0 : this.wedged + h;
    if (this.wedged > WEDGED) {
      this.sunk = true;
      velocity.set(0, 0, 0);
    }
    if (line) {
      if (!line.follow(h, centre, velocity, !free)) this.letGo();
    } else if (!this.flying && this.kicking < 0) velocity.y -= gravity * h / 2;
    this.lift *= Math.exp(-h / SETTLE);
    this.poise(h);
  }

  // Moves the ball along its velocity. False when it ran into something: then it has landed, or it goes on along it
  sweep(h) {
    const { velocity, centre, contacts, radius, line } = this;
    const way = next.copy(velocity).normalize();
    let bumps = 0;
    sweeping: for (let left = velocity.length() * h; left > 1e-6;) {
      const room = Math.min(left, 0.03);
      this.sense(centre, radius + room);
      let free = room;
      for (let i = 0; i < this.all; i++) {
        const gap = contacts[i * 7] - radius;
        const n = a.fromArray(contacts, i * 7 + 1), closing = -n.dot(way);
        if (gap < 1e-4 && closing > (gap < -1e-4 ? 0 : 0.05)) {
          if (i < this.solid && !(line && (closing < GRAZE || line.age < SLIP))) {
            this.land(n);
            return false;
          }
          if (this.kicking > KICK.aim) {
            this.recoil();
            return false;
          }
          const speed = velocity.length();
          velocity.addScaledVector(n, -velocity.dot(n));
          if (++bumps > 8) return false;
          left *= velocity.length() / speed;
          way.copy(velocity).normalize();
          continue sweeping;
        }
        free = Math.min(free, Math.max(gap, 8e-4));
      }
      centre.addScaledVector(way, free);
      left -= free;
    }
    return !bumps;
  }

  // Upright in the air, or leaning towards the line, or turned to what it is going to land on
  poise(h) {
    const { velocity, centre, line, normal, look, forward, hit } = this;
    aim.copy(UP);
    b.copy(centre);
    next.copy(velocity);
    let landing = false;
    for (let i = 0; i < (line ? 1 : 3) && !landing; i++) {
      const length = next.length() * 0.1;
      landing = length > 1e-4 && this.ray(b, a.copy(next).normalize(), length) && !(line && -(a.x * hit.nx + a.y * hit.ny + a.z * hit.nz) < GRAZE);
      if (landing) aim.set(hit.nx, hit.ny, hit.nz);
      b.addScaledVector(next, 0.1);
      if (!this.flying) next.y -= GRAVITY * 0.1;
    }
    if (line && !landing) line.lean(centre, HANG, aim);
    this.turnTo(aim, h, h / AIR_TURN, a.copy(look), this.aloft && this.overhead(aim));
    if (!this.aloft || normal.y < 0.3) return;
    // The view keeps its compass direction, whichever way the body leans; the body turns to where it is going
    if (!landing) this.face(look, b.copy(this.bearing), h, h / 0.04);
    if (Math.hypot(velocity.x, velocity.z) > 0.4) this.face(forward, b.set(velocity.x, 0, velocity.z), h, h / AIR_TURN);
  }

  face(v, course, h, ease) {
    const angle = between(v, rise(course.normalize(), this.normal), this.normal) * (1 - Math.exp(-ease)), most = MAX_TURN[0] * h;
    flatten(v.applyAxisAngle(this.normal, clamp(angle, -most, most)), this.normal);
  }

  // Whether it turns over to this underside: by a roll about the line of sight, which keeps the heading, not by a somersault
  overhead(target) { return target.y < -0.5 && this.normal.dot(target) < -0.2; }

  land(normal) {
    const { velocity, hold, right } = this;
    hold.copy(normal);
    velocity.addScaledVector(hold, -velocity.dot(hold));
    this.pace = Math.min(velocity.length(), PACE.dash);
    if (this.aloft) {
      // On with the heading it had, or where it slides if nobody steers
      this.roll = this.overhead(hold);
      if (this.walking) {
        a.copy(this.look);
        flatten(this.roll ? a : carry(a, this.normal, hold), hold).applyAxisAngle(hold, this.heading);
        this.pace = clamp(velocity.dot(a), 0, PACE.dash);
        right.crossVectors(a, hold);
      } else if (this.pace > 0.05) right.crossVectors(velocity, hold).normalize();
      this.flow.set(0, 0, 0);
      this.effort = this.wound = 0;
    }
    velocity.set(0, 0, 0);
    this.line = null;
    this.flying = this.aloft = false;
    this.kicking = -1;
    this.delay = this.spent = 0;
    this.settle(this.centre, this.radius, hold);
    this.grip(aim.copy(hold));
    this.lean.copy(hold);
    this.grounded = true;
    this.sunk = false;
    this.wedged = 0;
  }
}
