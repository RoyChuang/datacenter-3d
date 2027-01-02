import { Quaternion, Vector3 } from 'three';
import { CEILING, ROOM } from '../../office/layout.js';
import { MAX_CONTACTS } from './world.js';
import { GRAVITY, Line, ahead, astray, beat, findAnchor, tire } from './aerial.js';
import { MOST } from './bodies.js';
import { PLAY } from './place.js';
import { place as somewhere } from './skin.js';

// The roach walks upright like a person. It steps over what is lower than its knees, it goes down on all fours under what
// ends above the floor (most partitions), it climbs what is higher once it is
// pushed against it, it stands up again at the top, and where the ground ends it falls. Nothing holds it from below.
// Its feet are a ball of 7.5 mm, and two more above it are its body. They are only ever moved as far as they are free to go
// (cast), so it cannot get through anything. `centre` is the ball of the feet, `hold` the direction in which the surface faces, `position` and `normal` are what is
// shown. Directions are those of the view (`look`), which is always level: towards a wall is up, away from it down.
// On a person it is not the ball that counts but a place on their skin (skin.js), which goes where the body goes; it walks
// from one such place to the next, until it jumps off, gets down to the floor or is scraped off.
// In the air the ball is swept along its velocity; a line, the wings (aerial.js) or a kick change that velocity.
export const PACE = { walk: 0.26, run: 0.52, dash: 1.15 }; // m/s
const SKIN = 1e-4; // m kept free around the balls
const BODY = [0.018, 0.036]; // m from the feet, above them,
const HEAD = 0.024;
const LOW = 0.006; // the same on all fours: 2.1 cm in all, most partitions end 3.7 cm above the floor
const UNDER = 0.02; // m that have to be free ahead for that
const GET_UP = 0.12; // s with room above before it stands up again
const LOOKS_UP = -0.1; // rad: who looks up at a wall wants to climb it
const BACK = 0.012; // and off the wall when it climbs, the head further up
const STEP = [0.03, 0.015]; // m that it gets over without climbing: on the ground, on a wall
const CARRIES = 0.35; // ground has to face up at least this much,
const WALL = 0.5; // and a wall at most
const STAND = 0.7; // from here on a wall is ground
const HIGH = [0.035, 0.05]; // m above its feet, where there is a wall or not: some begin above the floor
const WIDE = 0.025; // m to at least one side that a wall goes on
const DEEP = 0.014; // m: less is not a place to stand on
const LIP = 0.08; // m: as far as it reaches round an edge above
const AGAINST = 0.1; // s it pushes against a wall before it climbs
const GRAB = 0.35; // m/s with which it has to hit a wall in the air to hold on to it, unless it is steered there
const LOOSE = 0.25; // s after a jump off a wall in which it does not
const AIR_PACE = 0.75, AIR_GRIP = 1.8; // m/s and 1/s: steering in a jump
const PICK_UP = 0.05; // s to reach the wanted speed
const HOP = 1.83; // m/s: 17 cm high
const WALL_HOP = [0.9, 1.5]; // m/s away from the wall and up
export const KICK = { rise: 0.12, aim: 0.34, last: 1.4, speed: 2.4 }; // s after the hop, s in which it turns to what it goes for, s in all, m/s
const RECOIL = [0.8, 1.5]; // m/s back and up
const SETTLE = 0.06; // s in which the posture follows from the ground to a wall and back,
const SMOOTH = 0.045; // and the height a step
const MAX_TURN = 16; // rad/s
const BODY_TURN = 0.06; // s in which the body turns to the way it goes
const PUSH_OFF = 0.6; // m/s away from the surface when a line pulls it off
const GRAZE = Math.sin(0.436); // on the line, flatter hits than this are slid along
const WEDGED = 0.25; // s in which it lies still on somebody, who gives no hold, before it slips through,
const PERCH = 0.08; // before it makes itself thin, and before it stands on what is too steep to stand on
const SLIP = 0.12; // s in which a new line gets it off the surface it stood on
const DART = [1.75, 0.55]; // m/s aside and up, out of the way of a blow: 20 cm
const UNFOLD = 0.16; // s after a hop before the wings open, so that a tap is just a hop
const UPSWING = 0.12; // s in which it weighs half as much after letting go of the line in the forward upswing
const THERE = 0.012; // m from the end of a line, at which it gets hold of the person
const FLICK = { miss: 0.1, tug: 0.28 }; // s that a line is out which finds nothing, or has hold of something light
const HANG = 0.87; // rad: how far it leans towards the line
const AIR_TURN = 0.1; // s in which the posture changes in the air
const SKY = [[0, 1, 0], [0.5, 0.87, 0], [-0.5, 0.87, 0], [0, 0.87, 0.5], [0, 0.87, -0.5]]; // where it looks for cover,
const COVER = 0.9; // m high
const SOAR = 1.4, SWERVE = 16, TURNS = 0.02; // m/s along a path, 1/s in which it turns to it, and m from a corner at which it goes on to the next one
const SHUN = 0.4; // s after which it gets hold of a person again
const BELOW = -0.6; // it does not walk to where a body faces down more than this,
const HOLDS = -0.7; // and gets no hold there
const STEEP = [0.5, 0.66]; // below the first a body is a wall, above the second it is ground
const UNDERSIDE = -0.3; // the same for the next limb on the way up
const CROSS = [0.005, 0.01, 0.016, 0.024], REACH = 0.028; // m: a fold at a joint that it steps over
const BEND = 4; // rad/s at which it goes round a limb at most, or the view could not follow
const CARRIED = 2.5; // m/s it keeps at most of the speed of who it was on
const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);

const a = new Vector3(), b = new Vector3(), q = new Vector3(), d = new Vector3(), next = new Vector3(), met = new Vector3(), axis = new Vector3(), aim = new Vector3(), side = new Vector3(), rise = new Vector3(), from = new Vector3(), spare = new Vector3(), was = new Vector3(), part = new Vector3(), Q = new Quaternion();
const clamp = (v, low, high) => Math.min(Math.max(v, low), high);
const flatten = (v, normal) => v.addScaledVector(normal, -v.dot(normal)).normalize();
const level = (v, out) => out.set(v.x, 0, v.z).normalize();
// Angle from one tangent to another, positive to the left
const between = (v, w, normal) => Math.atan2(spare.crossVectors(v, w).dot(normal), v.dot(w));

export class Crawler {
  constructor(world, { length = 0.05 } = {}) {
    this.world = world;
    this.bodies = null; // people and food, see bodies.js
    this.radius = length * 0.15;
    this.position = new Vector3();
    this.normal = new Vector3(0, 1, 0);
    this.forward = new Vector3(1, 0, 0);
    this.look = new Vector3(1, 0, 0); // of the view, horizontal
    this.speed = 0;
    this.grounded = false;
    this.climbing = false; // on a wall
    this.thin = false; // it squeezes through somewhere: only the feet count
    this.low = false; // on all fours, under something
    this.room = 0; // s for which it could have stood up

    this.centre = new Vector3(); // of the ball
    this.hold = new Vector3(0, 1, 0);
    this.velocity = new Vector3(); // in the air
    this.pace = 0;
    this.heading = 0; // of the last walk, from `look` to the left
    this.walking = false;
    this.steer = new Vector3(); // horizontal, length 0..1
    this.way = new Vector3(1, 0, 0); // the way it goes, along the surface
    this.slack = new Vector3(); // by which the picture lags behind a step
    this.against = 0; // s pushed against a wall
    this.range = this.winch = this.sprint = 1; // what it has learnt, see upgrades.js: m that its line gets; how much faster that pulls; and it dashes
    this.blocked = false; // by a wall, in this step,
    this.barrier = new Vector3(); // which faces there
    this.perched = false; // it stands where nobody could, because it cannot fall either
    this.contacts = new Float64Array((MAX_CONTACTS * 3 + 6 + MOST) * 7); // as world.touch() gives them: of the feet, of the body, then the fences
    this.more = new Float64Array(MAX_CONTACTS * 7);
    this.solid = 0; // how many of them are those of the feet,
    this.upper = 0; // and with those of the body
    this.all = 0;
    this.hit = {};
    this.met = false; // what cast() ran into: whether, which way it faces, whether one can stand on it
    this.facing = new Vector3();
    this.firm = false;

    this.host = null; // the person it is on,
    this.seat = somewhere(); // and where
    this.other = somewhere();
    this.turned = new Quaternion(); // the limb, when it was last looked at
    this.drift = new Vector3(); // m/s at which it is carried
    this.round = 0; // the side on which it goes round a limb
    this.led = true; // ahead is towards the shoulders on top of an arm or a leg too, and not the way one looks
    this.scraped = false; // off the body by something, in this step
    this.shun = 0; // s until it gets hold of somebody again

    this.line = null;
    this.target = null; // where a line would stick, after seek()
    this.aimed = {};
    this.sight = null; // { from, way }: where one aims, see camera.js
    this.lures = this.tug = null; // (object) => whether the line pulls it here, instead of the roach there; (target) => pulls it, returns the Vector3 that it is at
    this.path = null; // [Vector3, ...] that it flies along by itself, see pilot.js
    this.swift = SOAR; // m/s at which it does
    this.eyeing = null; // Vector3 that it keeps facing on the ground, whatever way it goes
    this.tame = null; // (centre) => whether the walls there are not for climbing
    this.flick = null; // a line that does not hold: { points, left }, s until it is reeled in again
    this.missed = false; // the button was pressed in this step, but there was nothing to shoot at
    this.pulling = false; // the button is held
    this.wings = 1;
    this.flying = false;
    this.folded = 0; // s until the wings may open
    this.loose = 0; // s until it holds on to a wall again
    this.buoyant = 0; // s of the upswing left
    this.wedged = 0; // s
    this.sunk = false; // nobody stops it until it has landed
    this.kicking = -1; // s since the kick began
    this.delay = 0; // s until the hop becomes a kick
    this.spent = 0; // s until it bounces off what it has kicked
    this.aim = null; // Vector3 the kick goes for
    this.turning = 0; // rad/s, to the left
    this.light = 1; // 0 under something .. 1 in the open
    this.hidden = false;
    this.sky = [0, 0, 0, 0, 0];
    this.beam = 0;
  }

  // How it moves, in the words of the rider
  get on() { return this.grounded ? (this.climbing ? 'wall' : 'floor') : this.line ? 'line' : 'air'; }

  place(position, normal, forward) {
    this.climbing = normal.y < STAND;
    this.hold.copy(this.climbing ? normal : UP).normalize();
    this.normal.copy(this.hold);
    flatten(this.forward.copy(forward), this.normal);
    if (Math.hypot(forward.x, forward.z) > 0.1) level(forward, this.look);
    this.way.copy(this.forward);
    this.centre.copy(position).addScaledVector(this.hold, this.radius + SKIN);
    this.velocity.set(0, 0, 0);
    this.slack.set(0, 0, 0);
    this.line = this.host = this.flick = this.path = null;
    this.drift.set(0, 0, 0);
    this.shun = 0;
    this.flying = this.sunk = this.perched = this.walking = this.thin = this.low = false;
    this.wedged = this.delay = this.spent = this.turning = this.against = this.loose = 0;
    this.kicking = -1;
    this.wings = 1;
    this.pace = this.speed = this.heading = 0;
    this.unstick();
    const way = this.cast(this.centre, a.copy(this.hold).negate(), STEP[0]);
    this.grounded = this.met && this.firm;
    if (this.grounded) this.centre.addScaledVector(a, way);
    this.show();
  }

  // What is shown is on all fours
  get prone() { return this.grounded && !this.climbing && (this.low || this.thin); }

  turn(angle) { this.look.applyAxisAngle(UP, angle); }

  // pace: m/s at full deflection; aim: Vector3 a kick goes for, or null
  step(dt, { ahead: along = 0, side: across = 0, pace = PACE.run, jump = false, fly = false, line = false, kick = false, aim: goal = null, tilt } = {}) {
    was.copy(this.forward);
    this.aim = goal;
    const wish = Math.min(Math.hypot(along, across), 1);
    this.walking = wish > 0;
    if (wish > 0) this.heading = Math.atan2(-across, along);
    this.steer.copy(this.look).applyAxisAngle(UP, this.heading).multiplyScalar(wish);
    let path = 0;
    this.up = tilt !== undefined && tilt < LOOKS_UP;
    if (this.low) {
      const free = this.roomy();
      if (!free) jump = kick = false;
      this.room = free ? this.room + dt : 0;
      if (this.room > GET_UP || (free && jump)) this.low = false;
    }
    this.arrived = false; // it has just been under the ceiling, and the line has come off
    this.missed = line && !this.pulling && !this.shoot(tilt);
    if (!line && this.line) this.letGo();
    this.pulling = line;
    if (this.grounded && jump) this.leap();
    if (kick) this.kick();
    const time = Math.min(dt, 0.1);
    this.shun -= time;
    if (this.flick && (this.flick.left -= time) <= 0) this.flick = null;
    if (this.thin) this.thin = !this.roomy();
    for (let left = time; left > 1e-6;) {
      const h = Math.min(left, 1 / 120);
      if (this.grounded) {
        this.pace += (wish * pace - this.pace) * (1 - Math.exp(-h / PICK_UP));
        if (this.pace < 1e-3) this.pace = 0;
        this.wings = tire(this.wings, h, 'rest');
        from.copy(this.centre);
        if (this.host) this.crawl(h);
        else {
          this.unstick();
          if (this.climbing) this.climb(h); else this.walk(h);
        }
        path += from.distanceTo(this.centre);
        this.stand(h);
      } else {
        path += this.velocity.length() * h;
        this.fly(h, fly);
      }
      left -= h;
    }
    this.speed = time > 0 ? path / time : 0;
    this.turning = time > 0 ? between(flatten(was, this.normal), this.forward, this.normal) / time : 0;
    this.shade(time);
    this.show();
  }

  show() { this.position.copy(this.centre).addScaledVector(this.normal, -this.radius).add(this.slack); }

  // ---------------- collision ----------------

  ray(from, direction, length) {
    return this.world.raycast(from.x, from.y, from.z, direction.x, direction.y, direction.z, length, this.hit);
  }

  // All contacts within `radius`: of the feet, of the body, then the fences around the building (an open door, say) and the
  // people, which stop the roach but give no hold
  sense(p, radius) {
    const { contacts: out, more, hold, world } = this;
    let n = this.solid = world.touch(p.x, p.y, p.z, radius, out);
    if (!this.thin) for (const far of this.low && !this.climbing ? [LOW] : BODY) {
      if (!this.climbing) part.set(0, far, 0);
      else if (far === BODY[0]) part.copy(hold).multiplyScalar(BACK);
      else part.addScaledVector(flatten(spare.copy(UP), hold), HEAD);
      const found = world.touch(p.x + part.x, p.y + part.y, p.z + part.z, radius, more);
      for (let o = 0; o < found * 7; o++) out[n * 7 + o] = more[o];
      n += found;
    }
    this.upper = n;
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
    this.fenced = n;
    this.all = this.bodies && !this.sunk ? this.bodies.touch(p, radius, out, n, this.grounded) : n;
  }

  // Whether one can stand on contact i, or hold on to it
  bears(i) { return i < this.solid || (i < this.upper && Math.abs(this.contacts[i * 7 + 2]) < WALL); }

  // Is there room for the body again?
  roomy() {
    const need = this.radius + (this.grounded ? -1e-3 : 4e-3), { low } = this;
    this.thin = this.low = false;
    this.sense(this.centre, need);
    this.low = low;
    for (let i = this.solid; i < this.upper; i++) if (this.contacts[i * 7] < need) return false;
    return !this.ray(this.centre, this.climbing ? this.hold : UP, this.climbing ? BACK : BODY[1]);
  }

  // How far the ball can go from p in this direction; what stops it is left in `met`, `facing` and `firm`
  cast(p, way, length) {
    const { contacts, radius } = this;
    this.met = false;
    q.copy(p);
    let t = 0;
    for (let round = 0; round < 24; round++) {
      const room = Math.min(length - t, 0.012);
      this.sense(q, radius + room + SKIN);
      // Each thing lies behind the plane through its nearest point, so this far the way is free for certain
      let free = room, by = -1;
      for (let i = 0; i < this.all; i++) {
        const o = i * 7, closing = -(way.x * contacts[o + 1] + way.y * contacts[o + 2] + way.z * contacts[o + 3]), gap = contacts[o] - radius;
        if (closing < 0.01 || (i >= this.upper && gap < -1e-3)) continue;
        // What it only just passes may come closer than the skin
        const passes = contacts[o] * Math.sqrt(1 - Math.min(closing * closing, 1)) > radius;
        const until = Math.max(0, (gap - (passes ? 0 : SKIN)) / closing);
        if (until < free) { free = until; by = i; }
      }
      t += free;
      q.addScaledVector(way, free);
      if (by >= 0 && free < 5e-5) {
        this.met = true;
        this.facing.fromArray(contacts, by * 7 + 1);
        this.firm = this.bears(by);
        return t;
      }
      if (t >= length - 1e-7) return length;
    }
    return t;
  }

  // Out of whatever it touches: a foot that comes down on it, or the last rounding error
  unstick() {
    const { centre, contacts, radius } = this;
    for (let round = 0; round < 6; round++) {
      this.sense(centre, radius + SKIN);
      let worst = 2e-6, by = -1;
      for (let i = 0; i < this.all; i++) {
        const sunk = radius + SKIN * 0.5 - contacts[i * 7];
        if (sunk <= worst || (i >= this.upper && this.ray(centre, a.fromArray(contacts, i * 7 + 1), sunk + radius))) continue;
        worst = sunk; by = i;
      }
      if (by < 0) return;
      a.fromArray(contacts, by * 7 + 1);
      centre.addScaledVector(a, this.cast(centre, a, worst));
    }
  }

  // Moves the ball along a surface that faces `up`: over what is lower than `height`, and along what is not
  go(way, up, length, height) {
    const { centre } = this;
    this.blocked = false;
    d.copy(way);
    for (let round = 0, left = length; round < 4 && left > 1e-6; round++) {
      const t = this.cast(centre, d, left);
      centre.addScaledVector(d, t);
      left -= t;
      if (!this.met) return;
      const firm = this.firm, slope = met.copy(this.facing).dot(up);
      if (firm && slope < STAND && this.over(up, left, height)) return;
      if (slope < WALL) {
        if ((firm || met.y > STAND) && met.dot(way) < -0.5) { this.blocked = true; this.barrier.copy(met); }
        if (Math.abs(slope) > 0.98) return;
        met.addScaledVector(up, -slope).normalize(); // too steep to get up on it
      }
      d.addScaledVector(met, -d.dot(met));
      const rest = d.length();
      if (rest < 0.02) return;
      d.divideScalar(rest);
      left *= rest;
    }
  }

  // One step up, on and down again
  over(up, length, height) {
    const { centre } = this, lift = this.cast(centre, up, height), far = Math.max(length, 2e-3);
    if (lift < 2e-3) return false;
    next.copy(centre).addScaledVector(up, lift);
    const t = this.cast(next, d, far);
    if (t < far * 0.6) return false;
    next.addScaledVector(d, t);
    const down = this.cast(next, b.copy(up).negate(), lift);
    next.addScaledVector(up, -down);
    this.slack.addScaledVector(up, down - lift);
    centre.copy(next);
    return true;
  }

  // Whether what faces this way is a wall, and not just a thing in the way: a cup, a cable, the leg of a chair
  climbable(n) {
    if (n.y > WALL || n.y < -0.25 || this.tame?.(this.centre)) return false;
    level(n, a).negate();
    for (const high of HIGH) {
      if (this.ray(this.centre, UP, high)) return false;
      if (!this.ray(q.copy(this.centre).addScaledVector(UP, high), a, this.radius + 0.02)) continue;
      for (const s of [-WIDE, WIDE]) {
        spare.set(q.x + a.z * s, q.y, q.z - a.x * s);
        if (this.ray(spare, a, this.radius + 0.03) && this.hit.nx * a.x + this.hit.nz * a.z < -0.85) return true;
      }
      return false;
    }
    return false;
  }

  // ---------------- ground and walls ----------------

  walk(h) {
    const { centre, way, slack } = this, length = this.pace * h;
    if (this.walking) way.copy(this.steer).normalize();
    this.blocked = false;
    if (length > 1e-6) {
      this.go(way, UP, length, STEP[0]);
      if (this.walking && !this.low && !this.thin && !this.up && spare.subVectors(centre, from).dot(way) < length * 0.5 && this.duck(way)) this.blocked = false;
    }
    if (this.walking && this.blocked && this.climbable(this.barrier)) {
      if ((this.against += h) > AGAINST && this.hang(this.barrier)) return;
    } else this.against = 0;
    const drop = this.cast(centre, DOWN, STEP[0]), steep = this.facing.y < CARRIES;
    if (this.met && this.firm && (!steep || (this.perched && drop < 1e-3))) {
      centre.y -= drop;
      this.perched = steep;
      if (drop > length * 1.2 + 1e-4) slack.y += drop;
      return;
    }
    // Here the ground ends
    this.leave(this.velocity.copy(way).multiplyScalar(this.pace));
  }

  // Down on all fours, if that is enough to get on
  duck(way) {
    this.low = true;
    this.room = 0;
    return this.low = this.cast(this.centre, way, UNDER) > UNDER - 1e-6;
  }

  // On to a wall that faces this way, with the feet at the height at which it begins (partitions end above the floor)
  hang(n) {
    const { centre, hold, slack, way } = this;
    level(n, b).negate();
    for (let up = 0; up < 0.065; up += 0.01) {
      if (up && this.cast(centre, UP, up) < up - 1e-6) return false;
      const gap = this.cast(next.copy(centre).addScaledVector(UP, up), b, 0.02);
      if (!this.met || !this.firm || Math.abs(this.facing.y) > WALL) continue;
      const feet = this.ray(next, b, gap + this.radius * 1.6);
      if (!feet) continue;
      next.addScaledVector(b, gap);
      slack.add(centre).sub(next);
      centre.copy(next);
      level(n, hold);
      this.lean();
      this.grounded = this.climbing = true;
      this.against = 0;
      this.perched = this.low = false;
      flatten(way.copy(UP), hold);
      return true;
    }
    return false;
  }

  // Its feet are flat on the face in front of them, whatever edge they touch. It does not turn with a trim or a rounded joint
  lean() {
    const { centre, hold, hit } = this;
    if (this.ray(centre, a.copy(hold).negate(), this.radius * 2.5) && Math.abs(hit.ny) < WALL && hit.nx * hold.x + hit.ny * hold.y + hit.nz * hold.z > 0.8) hold.set(hit.nx, hit.ny, hit.nz).normalize();
  }

  rise() {
    this.hold.copy(UP);
    this.climbing = false;
    this.against = 0;
    if (Math.hypot(this.way.x, this.way.z) > 0.1) level(this.way, this.way); else level(a.copy(this.normal).multiplyScalar(-Math.sign(this.way.y) || 1), this.way);
  }

  leave(velocity) {
    this.velocity.copy(velocity);
    if (this.low) this.thin = true; // until there is room for more
    this.grounded = this.climbing = this.perched = this.low = false;
    this.against = 0;
    if (!this.host) return;
    this.velocity.addScaledVector(this.drift, Math.min(1, CARRIED / (this.drift.length() || 1)));
    this.host = null;
    this.shun = SHUN;
  }

  climb(h) {
    const { centre, hold, steer, way } = this;
    let length = this.pace * h;
    if (length < 1e-6) return;
    flatten(rise.copy(UP), hold);
    side.crossVectors(rise, hold); // to the right, for who faces the wall
    if (this.walking) {
      level(hold, a);
      const wish = steer.length(), into = -steer.dot(a) / wish;
      let along = steer.dot(side) / wish;
      // It does not go round the edge of a wall
      if (Math.abs(along) > 0.05 && !this.goesOn(Math.sign(along))) along = 0;
      way.copy(rise).multiplyScalar(into).addScaledVector(side, along);
      const share = way.length();
      if (share < 0.1) return;
      way.divideScalar(share);
      length *= Math.min(1, share);
    } else flatten(way, hold);
    const goal = way.y;
    this.go(way, hold, length, STEP[1]);
    if (this.blocked && this.barrier.y > STAND) { this.rise(); return; } // the ground below
    if (this.blocked && this.walking && this.climbable(this.barrier)) { // another wall in the corner
      if ((this.against += h) > AGAINST && this.hang(this.barrier)) return;
    } else this.against = 0;
    if (this.blocked && this.barrier.y < -WALL && way.y > 0.5 && this.lip()) return;
    const gap = this.cast(centre, b.copy(hold).negate(), STEP[1] + 0.005);
    if (this.met && this.firm) {
      centre.addScaledVector(b, gap);
      if (this.facing.y > STAND && this.ledge()) this.rise(); else this.lean();
      return;
    }
    if (goal > 0.3 && this.mount()) return;
    if (goal < -0.3) this.leave(a.set(0, 0, 0)); // most partitions end 3 cm above the floor
    else centre.copy(from);
  }

  // Out from under an edge above, a table top, say, and up on to it
  lip() {
    const { centre, hold, slack } = this;
    level(hold, side);
    from.copy(centre);
    let out = 0;
    centre.y -= this.cast(centre, DOWN, 1e-3);
    while (out < LIP) {
      const far = this.cast(centre, side, 0.006);
      centre.addScaledVector(side, far);
      out += far;
      if (far < 0.006 - 1e-6) break;
      const up = this.cast(centre, UP, LIP);
      if (up < 0.012) continue;
      // Either it comes out above the edge, or there is something to hold on to
      next.copy(centre);
      for (let high = 0.006; high <= up; high += 0.006) {
        centre.copy(next).addScaledVector(UP, high);
        const back = this.cast(centre, b.copy(side).negate(), 0.012);
        if (this.met && this.firm && Math.abs(this.facing.y) < WALL) {
          centre.addScaledVector(b, back);
          hold.copy(side);
          this.lean();
          slack.add(from).sub(centre);
          return true;
        }
        if (!this.met && this.mount()) { slack.add(from).sub(next); return true; }
      }
      centre.copy(next);
    }
    centre.copy(from);
    return false;
  }

  // Is there more of the wall on this side? Gaps between two panels do not count
  goesOn(sign) {
    const { centre, hold } = this;
    b.copy(side).multiplyScalar(sign);
    if (this.ray(centre, b, 0.018)) return true;
    for (const far of [0.008, 0.017]) if (this.ray(q.copy(centre).addScaledVector(b, far), a.copy(hold).negate(), 0.03)) return true;
    return false;
  }

  // Is what it touches deep enough to stand on, and not just a groove or a rim?
  ledge() {
    return this.cast(met.copy(this.centre).addScaledVector(UP, 1e-3), level(this.hold, side).negate(), DEEP) > DEEP - 1e-6;
  }

  // The wall has ended: on to what is behind its edge, if there is room to stand
  mount() {
    const { centre, hold, slack } = this;
    level(hold, b).negate();
    this.climbing = false;
    const room = this.cast(centre, b, 3 * this.radius);
    if (room > DEEP) for (const far of [1, 2, 3]) {
      if (room < far * this.radius - 1e-6) break;
      next.copy(centre).addScaledVector(b, far * this.radius);
      const drop = this.cast(next, DOWN, STEP[0]);
      if (!this.met || !this.firm || this.facing.y < WALL) continue;
      next.y -= drop;
      slack.add(centre).sub(next);
      centre.copy(next);
      this.rise();
      return true;
    }
    this.climbing = true;
    return false;
  }

  // ---------------- on somebody ----------------

  // Gets hold of this person, who is in the way
  board(person) {
    const { centre, velocity, seat, slack } = this;
    if (person.wild) return false; // not for riding
    if (!person.surface.settle(centre, null, seat) || seat.normal.y < HOLDS) return false;
    next.copy(seat.spot).addScaledVector(seat.normal, this.radius + SKIN);
    const far = b.subVectors(next, centre).length();
    if (far > 1e-5 && this.ray(centre, b.divideScalar(far), far)) return false;
    slack.add(centre).sub(next);
    centre.copy(next);
    this.pace = clamp(velocity.y, 0, PACE.run);
    velocity.set(0, 0, 0);
    this.host = person;
    this.line = null;
    this.flying = this.sunk = this.perched = this.thin = this.low = false;
    this.kicking = -1;
    this.delay = this.spent = this.wedged = this.against = 0;
    this.grounded = true;
    person.surface.turn(seat.limb, this.turned);
    this.cling(seat.normal);
    flatten(this.way.copy(this.climbing ? UP : this.forward), this.hold);
    return true;
  }

  cling(normal) {
    this.hold.copy(normal);
    this.climbing = normal.y < STEEP[this.climbing ? 1 : 0];
  }

  // Where the body is steep, ahead is up, whatever the view: it follows round the limb. On top of an arm or a leg it is on
  // towards the shoulders, until somebody turns the view by hand there (led); then, and on the shoulders, the way one looks
  crawl(h) {
    const { centre, host, hold, way, seat, other, look } = this;
    let length = this.pace * h;
    if (length < 1e-6) return;
    const limbed = !/trunk|neck|head/.test(seat.limb.kind), led = this.walking && Math.abs(this.heading) < 1 && (this.climbing || (limbed && this.led));
    if (led) {
      host.surface.lead(seat, way); way.addScaledVector(hold, -way.dot(hold));
      if (way.lengthSq() < 1e-3) flatten(way.copy(UP), hold); else way.normalize();
      way.applyAxisAngle(hold, this.heading);
    } else if (this.walking) {
      if (this.climbing) level(hold, way).negate().applyAxisAngle(UP, this.heading); else way.copy(this.steer).normalize();
      way.applyQuaternion(Q.setFromUnitVectors(UP, hold));
    } else flatten(way, hold);
    const free = (homeward = false) => {
      if (!host.surface.settle(d.copy(seat.spot).addScaledVector(way, length), seat.limb, other)) return false;
      const { y } = other.normal;
      if (y < (homeward && other.limb !== seat.limb ? UNDERSIDE : BELOW) && y < hold.y) return false;
      // Not over the top and down where it could not be seen any more
      return homeward || y > STEEP[1] || y > hold.y || other.limb !== seat.limb || other.normal.dot(look) < 0.35;
    };
    if ((led && limbed && this.cross()) || free(led && limbed)) this.round = 0;
    else {
      // Ahead is a shoe's other side, the hollow of a knee, the underside of a thigh: on towards the body, or else round
      // the limb until the way up is open
      if (!this.walking || Math.abs(this.heading) > 1 || seat.limb.kind === 'head' || (!limbed && !this.climbing)) return;
      const round = (sign) => { this.round = sign; flatten(way.copy(UP), hold).applyAxisAngle(hold, sign * 1.45); return free(); };
      host.surface.home(seat.limb, seat.spot, way);
      const level = seat.limb.kind !== 'neck' && Math.abs(way.dot(hold)) < 0.95;
      if (hold.y > STEEP[0]) this.round = 0;
      if (this.round || !level || !(flatten(way, hold), free(true))) {
        if (hold.y > STEEP[0]) return;
        const first = this.round || (side.crossVectors(hold, UP).dot(look) < 0 ? 1 : -1);
        if (!round(first) && !round(-first)) return;
      }
    }
    const bend = other.normal.angleTo(hold);
    if (other.limb === seat.limb && bend > BEND * h) {
      length *= (BEND * h) / bend;
      if (!free(true)) return;
    }
    next.copy(other.spot).addScaledVector(other.normal, this.radius + SKIN);
    const far = b.subVectors(next, centre).length();
    if (far < 1e-7) return;
    if (this.ray(centre, b.divideScalar(far), far + this.radius)) {
      // Down to the floor, or over to a table
      if (this.hit.ny > STAND) this.alight();
      return;
    }
    if (far > 0.004) this.slack.add(centre).sub(next); // over a fold
    centre.copy(next);
    if (other.limb !== seat.limb) host.surface.turn(other.limb, this.turned);
    [this.seat, this.other] = [other, seat];
    this.cling(other.normal);
  }

  // At a joint: over the fold to the next limb towards the body, as soon as that is within reach
  cross() {
    const { seat: { limb, t, spot }, other, host: { surface } } = this, next = surface.limbs[limb.next];
    if (t > (limb.bone.startsWith('foot') ? 0.5 : 0.25)) return false;
    surface.home(limb, spot, axis).addScaledVector(UP, 0.6).normalize();
    for (const far of CROSS) if (surface.settle(d.copy(spot).addScaledVector(axis, far), next, other) && other.limb === next && other.normal.y > UNDERSIDE && other.spot.distanceTo(spot) < Math.min(2.5 * far, REACH)) return true;
    return false;
  }

  alight() {
    this.host = null;
    this.shun = SHUN;
    this.rise();
  }

  // To be called when the person has moved: goes along, and comes off where there is no room for it
  carried(dt) {
    const { host, centre, seat, drift } = this;
    this.scraped = false;
    if (!host) { drift.set(0, 0, 0); return; }
    host.surface.place(seat);
    next.copy(seat.spot).addScaledVector(seat.normal, this.radius + SKIN);
    const far = b.subVectors(next, centre).length();
    drift.lerp(a.copy(b).divideScalar(Math.max(dt, 1e-3)), 1 - Math.exp(-dt / 0.06));
    if (far > 1e-5 && this.ray(centre, b.divideScalar(far), far)) {
      this.scraped = true;
      this.leave(a.set(0, 0, 0));
      return;
    }
    centre.copy(next);
    Q.copy(this.turned).conjugate().premultiply(host.surface.turn(seat.limb, this.turned));
    for (const v of [this.normal, this.forward, this.way, this.slack]) v.applyQuaternion(Q);
    this.cling(seat.normal);
    this.show();
  }

  // Thrown off: away from the body
  shed(out = 0.7, up = 0.7) { if (this.host) this.leave(level(this.hold, a).multiplyScalar(out).addScaledVector(UP, up)); }

  // ---------------- posture ----------------

  stand(h) {
    const { forward, normal, way, slack } = this;
    slack.multiplyScalar(Math.exp(-h / SMOOTH));
    this.turnTo(this.hold, h, h / SETTLE);
    if (this.eyeing) this.face(a.subVectors(this.eyeing, this.centre), h, h / BODY_TURN);
    else if (this.pace > 0.02) this.face(way, h, h / BODY_TURN);
    else flatten(forward, normal);
  }

  // Turns what is shown so that the normal approaches `target`. `ease`: 1 = two thirds of the way
  turnTo(target, h, ease) {
    const { normal, forward } = this;
    const dot = clamp(normal.dot(target), -1, 1);
    if (dot > 0.9999999) return;
    if (dot < -0.98) axis.crossVectors(normal, forward); else axis.crossVectors(normal, target);
    axis.normalize();
    const angle = Math.acos(dot), part = Math.min(angle * (1 - Math.exp(-ease)), MAX_TURN * h);
    normal.applyAxisAngle(axis, part).normalize();
    flatten(forward.applyAxisAngle(axis, part), normal);
  }

  // Turns the body to this direction
  face(direction, h, ease) {
    const { forward, normal } = this;
    b.copy(direction).addScaledVector(normal, -direction.dot(normal));
    if (b.lengthSq() < 0.05) return;
    const angle = between(forward, b.normalize(), normal) * (1 - Math.exp(-ease)), most = MAX_TURN * 1.5 * h;
    flatten(forward.applyAxisAngle(normal, clamp(angle, -most, most)), normal);
  }

  // Turns to something near it while it stands
  attend(point, h) { this.face(a.subVectors(point, this.centre), h, h * 8); }

  // ---------------- air ----------------

  leap() {
    const { hold, way, pace } = this;
    if (this.climbing) {
      level(hold, a).multiplyScalar(WALL_HOP[0]).addScaledVector(UP, WALL_HOP[1]);
      this.loose = LOOSE;
    } else a.copy(way).multiplyScalar(pace).addScaledVector(UP, HOP);
    this.leave(a);
    this.folded = UNFOLD;
  }

  // Out of the way of a blow, low and fast, whatever it is on. x, z: where to, 1 long
  dodge(x, z) {
    a.set(x, 0, z);
    if (this.grounded && (this.climbing || this.host)) { level(this.hold, b); a.addScaledVector(b, Math.max(0, 0.6 - a.dot(b))); }
    const hangs = this.line && !this.line.zip, below = this.grounded && this.hold.y < -WALL; // it swings aside and keeps hold; under a ceiling
    a.multiplyScalar(DART[0]).setY(hangs ? this.velocity.y : below ? -DART[1] : this.grounded ? DART[1] : Math.max(DART[1], this.velocity.y));
    if (this.line && !hangs) this.letGo();
    if (this.grounded) this.leave(a); else this.velocity.copy(a);
    if (below) this.thin = true; // turning upright its head would be in the ceiling, and hold it up there
    this.path = null;
    this.kicking = -1;
    this.delay = this.spent = 0;
    this.loose = this.shun = LOOSE;
    this.folded = UNFOLD;
  }

  kick() {
    if (this.kicking >= 0 || this.delay > 0) return;
    if (this.grounded) {
      this.leap();
      this.delay = KICK.rise;
    } else this.kicking = 0;
    if (this.line) this.letGo();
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
    const up = Math.min(COVER, (CEILING - 0.1 - c.y) / y); // the ceiling is no cover: on top of a cabinet everybody can see it
    sky[i] = up > 0.05 && this.world.blocked(c.x, c.y + 0.01, c.z, c.x + x * up, c.y + 0.01 + y * up, c.z + z * up) ? 1 : 0;
    const closed = (sky[0] + sky[1] + sky[2] + sky[3] + sky[4]) / 5;
    this.light += (1 - closed - this.light) * (1 - Math.exp(-8 * dt));
    this.hidden = closed >= 0.6;
  }

  // Looks for the best place for a line, into `target`
  seek(tilt) {
    this.target = findAnchor(this, this.sight ?? ahead(this.centre, this.look, tilt), this.aimed) ? this.aimed : null;
    return this.target;
  }

  shoot(tilt) {
    if (!this.seek(tilt)) { this.flick = { points: [astray(this, this.sight ?? ahead(this.centre, this.look, tilt))], left: FLICK.miss }; return false; }
    const thing = this.target.object && this.lures?.(this.target.object) ? this.tug(this.target) : null;
    if (thing) { this.flick = { points: [thing], left: FLICK.tug }; return true; }
    if (this.grounded) this.leave(a.copy(this.way).multiplyScalar(this.pace).addScaledVector(this.hold, PUSH_OFF));
    this.line = new Line(this.world, this.target, this.centre, this.velocity, this.look, this.winch);
    this.kicking = -1;
    this.delay = this.spent = 0;
    return true;
  }

  // Flies along these points, whatever it is on
  soar(path) {
    if (this.grounded) this.leave(a.copy(this.hold).multiplyScalar(PUSH_OFF));
    if (this.line) this.letGo();
    if (!this.roomy()) this.thin = true; // it was flat against a wall, right under a table top
    this.path = path;
    this.kicking = -1;
    this.delay = this.spent = 0;
  }

  // False at the end of it
  along(h) {
    const { path, centre, velocity } = this, last = path.length === 1, far = a.subVectors(path[0], centre).length();
    if (far < (last ? THERE : TURNS)) { path.shift(); return !last; }
    velocity.lerp(a.multiplyScalar((last ? Math.min(this.swift, 0.3 + 4 * far) : this.swift) / far), 1 - Math.exp(-SWERVE * h));
    return true;
  }

  letGo() {
    const { velocity, steer, look } = this;
    if (velocity.y > 0 && (velocity.dot(look) > 0 || velocity.dot(steer) > 0)) this.buoyant = UPSWING;
    this.line = null;
  }

  fly(h, flap) {
    const { velocity, centre, line, steer } = this;
    this.folded -= h;
    this.loose -= h;
    this.buoyant -= h;
    const gravity = this.buoyant > 0 ? GRAVITY / 2 : GRAVITY;
    if (this.delay > 0 && (this.delay -= h) <= 0) this.kicking = 0;
    if (this.spent > 0 && (this.spent -= h) <= 0) this.recoil();
    if (this.path && (line || this.kicking >= 0 || !this.along(h))) this.path = null;
    this.flying = !line && this.kicking < 0 && (!!this.path || (flap && this.folded <= 0));
    if (line) {
      line.pull(h, centre, velocity, steer);
      this.wings = tire(this.wings, h, 'swing');
    } else if (this.kicking >= 0) this.lunge(h);
    else if (this.path) this.wings = tire(this.wings, h, 'fly');
    else if (this.flying) {
      beat(velocity, steer, this.wings, h);
      this.wings = tire(this.wings, h, 'fly');
    } else {
      velocity.y -= gravity * h / 2;
      const fast = Math.hypot(velocity.x, velocity.z);
      if (this.walking && (fast < AIR_PACE || velocity.x * steer.x + velocity.z * steer.z < 0)) {
        const k = 1 - Math.exp(-AIR_GRIP * h);
        velocity.x += (steer.x * AIR_PACE - velocity.x) * k;
        velocity.z += (steer.z * AIR_PACE - velocity.z) * k;
      }
    }

    from.copy(centre);
    const free = this.sweep(h), got = from.distanceTo(centre);
    if (this.grounded) return;
    const still = !free && !line && !this.flying && from.distanceTo(centre) < 0.2 * h;
    this.wedged = still ? this.wedged + h : 0;
    if (this.wedged > PERCH && this.kicking < 0) {
      if (!this.thin) {
        this.thin = true;
        this.wedged = 0;
        return;
      }
      this.cast(centre, DOWN, 1e-3);
      if (this.met && this.firm) {
        this.land(UP);
        this.perched = true;
        return;
      }
    }
    if (this.wedged > WEDGED) {
      this.sunk = true;
      velocity.set(0, 0, 0);
    }
    if (line) {
      if (!line.follow(h, centre, velocity, !free)) this.letGo();
      // There: what one sees of a person may reach further than what is solid of them
      else if (line.person && line.age > SLIP && centre.distanceTo(line.points[0]) < this.radius + THERE && this.board(line.person)) return;
      // From there on it climbs, or falls
      else if (line.there(h, centre, got, this.radius)) { this.letGo(); this.arrived = !line.zip; }
    } else if (!this.flying && this.kicking < 0) velocity.y -= gravity * h / 2;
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
        const n = met.fromArray(contacts, i * 7 + 1), closing = -n.dot(way);
        if (gap < 1e-4 && closing > (gap < -1e-4 ? 0 : 0.05)) {
          const speed = velocity.length();
          if (this.bears(i) && !(line && (closing < GRAZE || line.age < SLIP)) && !(this.path && (this.path.length > 1 || n.y < STAND)) && this.holds(n, closing * speed)) {
            this.land(n);
            return false;
          }
          if (i >= this.fenced && !this.path && !(line && ((closing < GRAZE && line.person !== this.bodies.met[i - this.fenced]) || line.age < SLIP)) && this.clutches(n, closing * speed, this.bodies.met[i - this.fenced])) return false;
          way.copy(velocity).normalize(); // `next` has been used
          if (this.kicking > KICK.aim) {
            this.recoil();
            return false;
          }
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

  // Ground always; a wall when it is steered there or flies against it
  holds(n, impact) {
    if (n.y > WALL) return true;
    if (n.y < -WALL || this.loose > 0) return false;
    return (impact > GRAB || this.steer.dot(level(n, a)) < -0.3) && this.climbable(n) && this.hang(n);
  }

  // A person, in the same way; not when it is there to kick them
  clutches(n, impact, person) {
    if (!person || this.shun > 0 || this.kicking >= 0 || this.delay > 0 || n.y < HOLDS) return false;
    return (n.y > WALL || impact > GRAB || this.line?.person === person || this.steer.dot(level(n, a)) < -0.3) && this.board(person);
  }

  // Upright in the air, or leaning towards the line
  poise(h) {
    const { velocity, steer, slack } = this;
    slack.multiplyScalar(Math.exp(-h / SMOOTH));
    if (this.line) this.line.lean(this.centre, HANG, aim); else aim.copy(UP);
    this.turnTo(aim, h, h / AIR_TURN);
    if (Math.hypot(velocity.x, velocity.z) > 0.4) this.face(a.set(velocity.x, 0, velocity.z).normalize(), h, h / AIR_TURN);
    else if (this.walking) this.face(a.copy(steer).normalize(), h, h / AIR_TURN);
  }

  land(n) {
    const { velocity, way, steer } = this;
    if (n.y > WALL) {
      this.hold.copy(UP);
      this.climbing = false;
      const fast = Math.hypot(velocity.x, velocity.z);
      if (this.walking) this.pace = clamp((velocity.x * steer.x + velocity.z * steer.z) / steer.length(), 0, PACE.dash * this.sprint);
      else {
        this.pace = Math.min(fast, PACE.dash * this.sprint);
        if (fast > 0.05) way.set(velocity.x / fast, 0, velocity.z / fast);
      }
    } else this.pace = clamp(velocity.y, 0, PACE.run);
    velocity.set(0, 0, 0);
    this.line = this.path = null;
    this.flying = this.sunk = this.perched = false;
    this.kicking = -1;
    this.delay = this.spent = this.wedged = this.against = 0;
    this.grounded = true;
  }
}
