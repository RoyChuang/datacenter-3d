import { Vector3 } from 'three';
import { CEILING, ROOM } from '../../office/layout.js';
import { PLAY } from './place.js';
import { place as somewhere } from './skin.js';

// What moves the roach through the air besides falling: a network cable that works as winch and pendulum, and its wings.
// The crawler owns position, velocity and collisions; everything here only changes the velocity it is about to move with.
export const GRAVITY = 9.81;
export const TOP_SPEED = 4.5; // m/s on the line

// Where a line goes: where one aims, and no further than the roach's `range`. Just beside it will do as well, in rings round the middle:
// rad and how many, wider while there is no time to aim
const NEAREST = 0.15;
const RINGS = [[0, 1], [0.05, 6], [0.1, 8]];
const IN_AIR = 1.5;
const ASTRAY = 10; // what a radian beside the middle costs,
const LURE = { person: 0.8, thing: 0.6 }; // what these are worth,
const STICKY = [0.25, 0.3]; // and what is at most so many m from the last target, so that the aim does not flicker
const LIFT = 1.145, LIFTS = [0.1, 1.35]; // rad above the horizontal without a camera, less by how far the view looks down

// Winch
const PULL = 2.5; // m/s,
const DART = [0.45, 0.3]; // and this much more at first, for so many s,
const PULL_TO = 3.6; // and to a person, who may be walking away
const BELOW = 0.35; // m: to what is not higher than that it goes straight, there is nothing to swing on
const ROUND = 0.5; // steered this much aside, it swings round a person instead
const STRAIGHT = 0.75; // share of the gravity that is taken off at full pull
const ASIDE = 5; // 1/s: how fast it stops drifting aside on the straight way to a wall
const CREEP = [0.15, 1.1], HURRY = [1.8, 3.2], STEERED = 0.5; // m/s that it always winds in: a swing lasts for so many s, then it goes up to where the line sticks, not as fast when steered
const AT_END = 0.05; // m from there, or so many s in which it gets nowhere: the line has done its work
const STALLED = [0.06, 0.5, 0.01]; // m/s, s, m that it has to get closer in that time on the straight way
const SPARE = 1.3; // the free end may get this much longer than it was when shot, for a deeper swing
const GIVE = 5; // 1/s: how fast that runs out,
const GIVE_MOST = 2; // m/s
const SMOOTH = 0.06; // s in which the winch changes its speed
const CLEAR = 0.3; // m to keep above whatever the swing passes over
const LOOK_AHEAD = [0.2, 0.45]; // s
const STEER = 2; // m/s^2
const BEND = 1.8; // 1/s: how fast the swing turns to the way it is steered
const FADE = 0.1; // 1/s, when nobody steers,
const EXCESS = 0.6; // or when it would pass the lowest point with more than the top speed
const RESTRAIN = 30; // 1/s: how fast more than the top speed is lost

// Bends
const MAX_POINTS = 12;
const OFF_EDGE = [0.003, 0.006, 0.012]; // m between the line and the edge it bends round
const AT_ANCHOR = 0.005; // m

// Wings
const CRUISE = 1.4; // m/s
const CLIMB = 0.62;
const SINK = -0.5;
const LAST = 2.6; // s of full strength
const REST = 1.6; // s on a surface to recover
const REST_SWINGING = 7;
const TIRED = 0.12; // below this strength the climb turns into a glide

const UP = new Vector3(0, 1, 0);
const beam = new Vector3(), aside = new Vector3(), radial = new Vector3(), want = new Vector3(), free = new Vector3(), cut = new Vector3(), edge = new Vector3(), out = new Vector3(), above = new Vector3(), eye = new Vector3(), n1 = new Vector3(), n2 = new Vector3();
const hit = {}, found = {};
const clamp = (v, low, high) => Math.min(Math.max(v, low), high);
const ease = (h, time) => 1 - Math.exp(-h / time);

const inside = ({ x, z }) => x > PLAY.x[0] && x < ROOM.far + 0.1 && z < ROOM.door + 0.05 && z > (x < -0.3 ? ROOM.annexWindow : ROOM.window) - 0.15;

// The same for who has no camera: `look` is horizontal
export function ahead(from, look, tilt) {
  const lift = clamp(LIFT - tilt, ...LIFTS);
  return { from, way: eye.copy(look).multiplyScalar(Math.cos(lift)).addScaledVector(UP, Math.sin(lift)) };
}

// Where a line shot now would stick, into `target` (which holds the last one); false when there is nothing.
// sight: { from, way }, from the camera to what one aims at; the line itself starts at the roach, which may have something else before it
export function findAnchor({ world, bodies, centre, position, hold, grounded, host, lures, range }, { from, way }, target) {
  aside.crossVectors(way, UP);
  if (aside.lengthSq() < 1e-6) aside.set(1, 0, 0);
  above.crossVectors(aside.normalize(), way);
  const start = Math.max(0, free.subVectors(centre, from).dot(way)); // not what is between the camera and the roach
  let best = -Infinity;
  for (const [ring, count] of RINGS) {
    const off = ring * (grounded ? 1 : IN_AIR);
    if (best >= LURE.person + STICKY[1] - ASTRAY * off) break;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.PI / 2;
      beam.copy(way).addScaledVector(aside, Math.tan(off) * Math.cos(a)).addScaledVector(above, Math.tan(off) * Math.sin(a)).normalize();
      cut.copy(from).addScaledVector(beam, start);
      let t = world.raycast(cut.x, cut.y, cut.z, beam.x, beam.y, beam.z, range, hit) ? hit.t : Infinity;
      t = Math.min(t, bodies?.reach(cut, beam, Math.min(t, range), host).t ?? Infinity);
      if (t === Infinity) continue;
      beam.subVectors(cut.addScaledVector(beam, t), centre);
      const length = Math.min(beam.length() + 0.03, range);
      beam.normalize();
      const solid = world.raycast(centre.x, centre.y, centre.z, beam.x, beam.y, beam.z, length, hit), by = bodies?.reach(centre, beam, solid ? hit.t : length, host), person = by?.person ?? null;
      if (!person && (!solid || !inside(hit))) continue;
      t = person ? by.t : hit.t;
      if (t < NEAREST) continue;
      edge.copy(centre).addScaledVector(beam, t);
      // Not along the ground it stands on
      if (!person && grounded && hit.nx * hold.x + hit.ny * hold.y + hit.nz * hold.z > 0.7 && Math.abs(out.subVectors(edge, position).dot(hold)) < 0.02) continue;
      const object = person ? null : hit.object;
      let score = (person ? LURE.person : object && lures?.(object) ? LURE.thing : 0) - ASTRAY * off;
      if (Math.hypot(edge.x - target.x, edge.y - target.y, edge.z - target.z) < STICKY[0]) score += STICKY[1];
      if (score <= best) continue;
      best = score;
      n1.copy(edge); n2.set(hit.nx, hit.ny, hit.nz);
      found.person = person; found.object = object;
    }
  }
  if (best === -Infinity) return false;
  target.person = target.object = target.seat = null;
  if (found.person) {
    const seat = somewhere();
    if (!found.person.surface.settle(n1, null, seat)) return false;
    target.person = found.person; target.seat = seat; n1.copy(seat.spot); n2.copy(seat.normal);
  } else target.object = found.object;
  target.x = n1.x; target.y = n1.y; target.z = n1.z;
  target.nx = n2.x; target.ny = n2.y; target.nz = n2.z;
  return true;
}

// Where a line ends that finds nothing
export function astray({ world, centre, range }, { from, way }) {
  beam.copy(from).addScaledVector(way, range).sub(centre).normalize();
  const t = world.raycast(centre.x, centre.y, centre.z, beam.x, beam.y, beam.z, range, hit) ? hit.t : range;
  return new Vector3().copy(centre).addScaledVector(beam, t);
}

export class Line {
  // target: see findAnchor()
  constructor(world, { x, y, z, nx, nz, person = null, seat = null, object = null }, centre, velocity, heading, winch = 1) {
    this.world = world;
    this.person = person; this.seat = seat; this.object = object; // what it sticks to, if that can move
    this.winch = winch * (person ? PULL_TO : PULL);
    this.points = [new Vector3(x, y, z)]; // the anchor, then the bends
    this.sides = [null]; // for every bend the direction away from the edge
    this.direct = heading.x * nx + heading.z * nz < -0.5 || y - centre.y < BELOW; // straight to a wall ahead instead of swinging into it
    this.zip = this.direct || !!person;
    this.gravity = GRAVITY; // less while it is pulled in quickly, for a straight way up
    this.age = 0;
    this.length = centre.distanceTo(this.points[0]);
    this.reach = this.length * SPARE; // how long its free end may get
    this.end = this.length; // the same with regard to what lies below
    this.rate = radial.subVectors(centre, this.points[0]).divideScalar(this.length).dot(velocity); // m/s at which that end may grow
    this.taut = false;
    this.stalled = 0; this.best = Infinity; // s; how near it has got on the straight way
    this.energy = 0;
    this.before = new Vector3();
  }

  get pivot() { return this.points[this.points.length - 1]; }

  // Before the move: steers, and turns `velocity` so that the free end keeps to the length the winch allows
  pull(h, centre, velocity, steer) {
    const p = this.pivot, wish = steer.length();
    this.age += h;
    if (this.person) {
      // It goes where they go
      this.points[0].copy(this.person.surface.place(this.seat).spot);
      const round = wish > 0 && Math.abs((centre.x - p.x) * steer.z - (centre.z - p.z) * steer.x) > ROUND * Math.hypot(centre.x - p.x, centre.z - p.z);
      if (round && this.zip) this.reach = centre.distanceTo(p);
      this.zip = !round;
    }
    if (wish > 0) {
      const speed = Math.hypot(velocity.x, velocity.z), along = (velocity.x * steer.x + velocity.z * steer.z) / wish;
      const due = (velocity.lengthSq() + 2 * GRAVITY * (centre.y - p.y + this.end)) / TOP_SPEED ** 2; // kinetic energy at the lowest point, 1 = top speed
      velocity.addScaledVector(steer, STEER * h * (along < 0 ? 1 : Math.max(0, 1 - due)));
      if (due > 1) velocity.multiplyScalar(1 - EXCESS * h);
      if (along > 0 && speed > 0.1) {
        const k = ease(h, 1 / BEND) * wish;
        const x = velocity.x + (steer.x / wish * along - velocity.x) * k, z = velocity.z + (steer.z / wish * along - velocity.z) * k;
        const keep = Math.hypot(velocity.x, velocity.z) / Math.hypot(x, z);
        velocity.x = x * keep; velocity.z = z * keep;
      }
    } else velocity.multiplyScalar(1 - FADE * h);
    this.energy = velocity.lengthSq() + 2 * GRAVITY * centre.y;
    this.gravity = GRAVITY * (1 - STRAIGHT * clamp(-this.rate / this.winch, 0, 1));
    velocity.y -= this.gravity * h / 2;

    const d = radial.subVectors(centre, p).length();
    // It gets longer on the way down only
    if (radial.x * velocity.x + radial.z * velocity.z > 0) this.reach = Math.min(this.reach, d);
    const creep = CREEP[0] + (CREEP[1] - CREEP[0]) * clamp((this.age - HURRY[0]) / (HURRY[1] - HURRY[0]), 0, 1) * (wish > 0 ? STEERED : 1);
    this.reach = Math.max(this.reach - creep * h, 0);
    this.end = this.zip ? 0 : Math.min(this.reach, this.clearance(centre, velocity));
    const spare = this.end - d, most = this.winch * (1 + DART[0] * Math.max(0, 1 - this.age / DART[1]));
    const rate = spare < 0 ? -Math.min(most, creep - spare * 6) : Math.min(spare * GIVE, GIVE_MOST);
    this.rate += (rate - this.rate) * ease(h, SMOOTH);

    this.before.copy(centre);
    const limit = Math.max(d + this.rate * h, 0);
    want.copy(radial).addScaledVector(velocity, h);
    const length = want.length();
    this.taut = length > limit;
    if (this.taut) velocity.subVectors(want.multiplyScalar(limit / length), radial).divideScalar(h);
  }

  // Whether the roach is under the ceiling where the line goes, or gets no further. `way`: m in the last h seconds. On the
  // straight way to a wall it gets hold of that by itself
  there(h, centre, way, size) {
    const on = this.zip ? this.length < this.best - STALLED[2] : way > STALLED[0] * h; if (on || !this.zip) this.best = this.length;
    this.stalled = on ? 0 : this.stalled + h;
    return this.stalled > STALLED[1] || (!this.zip && this.points.length === 1 && centre.distanceTo(this.points[0]) < size + AT_END);
  }

  // The longest free end with which the swing clears what lies below it
  clearance(centre, velocity) {
    const p = this.pivot, vv = velocity.x * velocity.x + velocity.z * velocity.z;
    const lowest = vv > 0.01 ? clamp(((p.x - centre.x) * velocity.x + (p.z - centre.z) * velocity.z) / vv, 0, 1.5) : 0;
    let length = Infinity;
    for (let i = 0; i < 3; i++) {
      const t = i < 2 ? LOOK_AHEAD[i] : lowest, x = centre.x + velocity.x * t, z = centre.z + velocity.z * t;
      if (!this.world.raycast(x, p.y - 0.01, z, 0, -1, 0, p.y + 0.1, hit)) continue;
      const room = p.y - hit.y;
      if (room > 0.25) length = Math.min(length, Math.hypot(room - Math.min(CLEAR, room * 0.4), x - p.x, z - p.z));
    }
    return length;
  }

  // After the move. `bumped`: it ran into something on the way. False when the line is lost
  follow(h, centre, velocity, bumped) {
    velocity.y -= this.gravity * h / 2;
    radial.subVectors(centre, this.pivot).normalize();
    const growing = velocity.dot(radial);
    if (this.taut && growing > this.rate) velocity.addScaledVector(radial, this.rate - growing);
    if (this.zip) velocity.lerp(out.copy(radial).multiplyScalar(velocity.dot(radial)), 1 - Math.exp(-ASIDE * h));
    else if (this.taut && !bumped) {
      // The line turns the roach round but never slows it down
      const r = velocity.dot(radial), across = velocity.lengthSq() - r * r, due = this.energy - 2 * GRAVITY * centre.y - r * r;
      if (across > 1e-4 && due > across) velocity.addScaledVector(radial, -r).multiplyScalar(Math.min(Math.sqrt(due / across), 1 + 10 * h)).addScaledVector(radial, r);
    }
    const speed = velocity.length();
    if (speed > TOP_SPEED) velocity.multiplyScalar((TOP_SPEED + (speed - TOP_SPEED) * Math.exp(-RESTRAIN * h)) / speed);

    const held = this.bend(centre);
    this.length = 0;
    for (let i = 0; i < this.points.length; i++) this.length += this.points[i].distanceTo(this.points[i + 1] ?? centre);
    return held;
  }

  // Something between the last point and `to`? The hit nearest to `to` is left in `hit`
  crossed(p, to) {
    const length = beam.subVectors(p, to).length() - (p === this.points[0] ? AT_ANCHOR : 1e-3);
    if (length <= 0) return false;
    beam.normalize();
    return this.world.raycast(to.x, to.y, to.z, beam.x, beam.y, beam.z, length, hit);
  }

  // Lays the line round edges that came between, and off those it has left again. False when that is impossible
  bend(centre) {
    const { points, sides } = this;
    while (points.length > 1) {
      const q = this.pivot, p = points[points.length - 2];
      // While it bends, both ends pull the line on to the edge
      const press = edge.subVectors(p, q).normalize().dot(sides.at(-1)) + out.subVectors(centre, q).normalize().dot(sides.at(-1));
      if (press < 0 || this.crossed(p, centre)) break;
      this.reach += p.distanceTo(q);
      points.pop();
      sides.pop();
    }
    free.copy(this.before);
    for (let tries = 0; this.crossed(this.pivot, centre); tries++) {
      if (tries === 4 || points.length === MAX_POINTS || !this.catchEdge(centre)) return false;
    }
    return true;
  }

  // The line was free with the roach at `free` and is not with it at `centre`: adds the edge it met in between
  catchEdge(centre) {
    const p = this.pivot;
    if (this.crossed(p, free)) return false;
    cut.copy(centre);
    for (let i = 0; i < 12; i++) {
      edge.lerpVectors(free, cut, 0.5);
      (this.crossed(p, edge) ? cut : free).copy(edge);
    }
    // Just short of being free it touches nothing but the edge, seen from either end
    this.crossed(p, cut);
    edge.set(hit.x, hit.y, hit.z);
    n1.set(hit.nx, hit.ny, hit.nz);
    beam.subVectors(cut, p).normalize();
    if (this.world.raycast(p.x + beam.x * AT_ANCHOR, p.y + beam.y * AT_ANCHOR, p.z + beam.z * AT_ANCHOR, beam.x, beam.y, beam.z, p.distanceTo(cut), hit)) {
      n2.set(hit.nx, hit.ny, hit.nz);
      if (edge.distanceTo(cut) > 0.02 && Math.hypot(hit.x - edge.x, hit.y - edge.y, hit.z - edge.z) < 0.01) edge.lerp(out.set(hit.x, hit.y, hit.z), 0.5);
    } else n2.copy(n1);
    const swept = aside.subVectors(free, centre);
    swept.addScaledVector(beam, -swept.dot(beam));
    // Away from both faces; for the edge of a sheet, or where that leads nowhere, back to where the line came from
    for (let way = 0; way < 3; way++) {
      if (way === 0) out.addVectors(n1, n2);
      else out.copy(swept).addScaledVector(n1, way === 1 ? -swept.dot(n1) : 0);
      out.addScaledVector(beam, -out.dot(beam));
      if (out.lengthSq() < (way ? 1e-12 : 0.1) || out.dot(swept) < 0) continue;
      out.normalize();
      for (const gap of OFF_EDGE) {
        const q = edge.clone().addScaledVector(out, gap);
        if (this.crossed(p, q) || this.crossed(q, free)) continue;
        this.points.push(q);
        this.sides.push(out.clone());
        this.reach = Math.max(this.reach - p.distanceTo(q), 0);
        return true;
      }
    }
    return false;
  }

  // The up of someone who hangs on the line, at most `most` from upright
  lean(centre, most, target) {
    beam.subVectors(this.pivot, centre).normalize();
    const angle = Math.acos(clamp(beam.y, -1, 1)), side = Math.hypot(beam.x, beam.z);
    if (side < 1e-4) return target.copy(UP);
    const lean = Math.min(angle, most, (Math.PI - angle) * most / (Math.PI / 2));
    return target.set(beam.x / side * Math.sin(lean), Math.cos(lean), beam.z / side * Math.sin(lean));
  }
}

// One step on the wings; `steer` is horizontal, its length 0..1. Without it the roach hovers
export function beat(velocity, steer, strength, h) {
  const fresh = clamp(strength / TIRED, 0, 1), climb = SINK + (CLIMB - SINK) * fresh;
  velocity.y += clamp((climb - velocity.y) * 12, -GRAVITY, 18) * h;
  const wish = steer.length();
  if (!wish) {
    const keep = Math.exp(-0.7 * h);
    velocity.x *= keep; velocity.z *= keep;
    return;
  }
  const x = steer.x / wish, z = steer.z / wish, along = velocity.x * x + velocity.z * z, goal = CRUISE * wish;
  const next = along + (goal - along) * ease(h, along > goal ? 1.4 : 0.2), rest = Math.exp(-4 * h);
  velocity.x = x * next + (velocity.x - x * along) * rest;
  velocity.z = z * next + (velocity.z - z * along) * rest;
}

// Strength of the wings after `h` seconds of 'fly', 'swing' or 'rest'
export const tire = (strength, h, doing) => clamp(strength + h * { fly: -1 / LAST, swing: 1 / REST_SWINGING, rest: 1 / REST }[doing], 0, 1);
