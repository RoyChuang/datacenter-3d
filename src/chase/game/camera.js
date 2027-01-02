import * as THREE from 'three';

// Follows right behind the roach and always stays level, also where the roach climbs. Speed in the air pulls the camera
// back and widens the view.
// Where it looks is up to the player alone. What stands behind only brings it closer, or a little to the side, and right
// behind the roach it looks over the head. With a finger that is too much to ask: there the view follows by itself, and where
// there is no room it looks through what is in the way (`cut`, `planes`).
const DISTANCE = { open: 0.3, hidden: 0.22, cup: 0.42 }; // m
const PITCH = [-0.12, 1.25]; // rad round the roach: on the ground it cannot get below it
const LOOK_UP = -0.65; // rad, in the air and on walls. On the ground the view goes as far up, but the camera stays
const OVER = [0.034, 0.05, 0.16]; // m above the chest when it is as close as the second, none from the third on
const OFF_WALL = 1.3; // rad between the view and a wall that it climbs, at most
const ROUND_BODY = 0.8; // the same on a person while it walks round them: an arm is soon gone round
const LEAD = [3.2, 5.5]; // rad/s at which the view turns along at most, towards the body on top of an arm or a leg, and round a limb
const BY_HAND = 0.35; // rad turned by hand on a limb, from which on it is left alone there
const RIDE = 9; // 1/s in which the view follows the swing of the leg it rides on
const FAST = 4.5; // m/s
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const FOV = 56;
const AIM = 0.26; // rad above the middle
const SLIPS = [[0, 0.17], [0.17, 0], [-0.17, 0], [0, -0.17], [0, 0.35], [0.35, 0], [-0.35, 0], [0, -0.35]]; // rad round the roach, and up
const CLEAR = 0.007; // kept free behind the camera
const AHEAD = [0.06, 0.13, 0.2]; // s: the camera comes closer before the roach is under an edge, or the view behind one, not at once
// On a touch screen: s without turning after which the view follows, 1/s in which it gets behind the way it goes, in front of a
// wall, and towards where a line or a flight ends; rad that count for it at most; and where it looks up or down to after so many s, on the ground and on a wall
const FREE = 0.4, FOLLOW = { go: 1.3, wall: 4, line: 3, most: 1.3 }, REST = { after: 2, rate: 0.9, ground: 0.3, wall: 0.12 };
const STARE = [5, 10], UP_THERE = [-0.22, -0.42]; // 1/s in which the view turns to a face that looks under the table, and how far up, so that the floor stays in sight; the second once that has found it
// Somebody that the view keeps to, `firm` while they are locked on: then the hand only turns it aside a little, and it comes back; rad, 1/s. Otherwise: s without turning by hand, 1/s, with a mouse and with a finger; rad/s; rad aside up to which it does so while one walks: who runs away looks where that goes.
// The closer the two are, the more from the side and from above it looks, or the roach would be in front of the other: m, rad aside, rad down; and it comes closer itself
const RIVAL = { swing: 0.9, back: 1.6, firm: 6, near: 0.55, wall: 0.6, wait: [0.45, 0.25], rate: [3, 4.5], most: 6, sees: 1.5, still: 0.008, from: [0.09, 0.55, 1.1], aside: [0.85, 0.3], down: [0.4, 0.24], distance: [0.235, 0.3] };
const THROUGH = [0.1, 0.17]; // m of room behind, below which it looks through what is there, and above which no longer
const KEEPS = [0.012, 0.004, 0.05]; // m: what it cuts away begins so far behind the roach, and above its feet; on a wall so far below them
const ROUND = [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, 2.8, -2.8];
const RISE = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2]; // rad, under a cup: looks down more steeply where there is no room behind

export class ChaseCamera {
  constructor(world) {
    this.world = world;
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.005, 60);
    this.focus = new THREE.Vector3();
    this.pitch = 0.36;
    this.height = 0.04; // m, the point looked at, above the surface
    this.air = 0; // 0..1, eased
    this.free = 0; // the same: how far it may look up, off the ground
    this.rush = 0; // the same for speed in the air
    this.fast = this.lean = 0; // 0..1, see speed.js; rad that the picture tilts into a turn
    this.rise = 0;
    this.aside = 0; // rad that it stands off a wall
    this.distance = DISTANCE.open;
    this.shake = 0; this.stare = this.back = null; this.met = false; // Vector3, see steer(); the pitch it had before; eye to eye
    this.tight = 0; // 0..1: closes in while time goes slowly
    this.idle = 0; // s since the last turn by hand
    this.auto = true; // the view may turn by itself
    this.through = false; // it may look through things,
    this.cut = false; // and does; then what is on the far side of both planes is not to be drawn
    this.planes = [new THREE.Plane(), new THREE.Plane(new THREE.Vector3(0, -1, 0))];
    this.spin = this.nod = 0; // rad/s by hand, eased
    this.slip = [0, 0]; this.chosen = null; // where it stands for want of room: one of SLIPS, eased
    this.stand = this.height; // m from the feet to the point looked at, less under something low
    this.cup = false;
    this.round = this.turned = 0; // rad, to the side from which a cup is watched
    this.led = true; this.hand = 0; this.limb = null; // see crawler.js; rad turned by hand on this limb
    this.firm = false; this.swing = this.tip = 0; this.side = 1; this.bear = 0; this.rival = null; // Vector3 that the view keeps to, as long as it is not turned by hand
    this.host = null; this.base = new THREE.Vector3(); // who the roach is on, and where they were
    this.hit = {};
  }

  resize(aspect) {
    // Keep a usable horizontal field on portrait screens
    const half = Math.tan(THREE.MathUtils.degToRad(FOV) / 2) * Math.max(1, 0.95 / aspect);
    this.fov = this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.min(half, 1.2)));
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  // By hand, or else the view swings round behind the way it goes, and on a wall to face the wall. Returns by how much
  // the roach has to turn along
  steer(dt, turn, tilt, { walking, heading, speed, climbing, hold, look, way, host, seat, line, path, centre, grounded }) {
    this.idle = Math.abs(turn) + Math.abs(tilt) > (this.rival ? RIVAL.still : 0) ? 0 : this.idle + dt;
    const ease = 1 - Math.exp(-14 * dt); this.spin += (THREE.MathUtils.clamp(turn / dt, -7, 7) - this.spin) * ease; this.nod += (THREE.MathUtils.clamp(tilt / dt, -4, 4) - this.nod) * ease;
    const firm = this.firm && this.rival && !host;
    if (firm) { const { clamp } = THREE.MathUtils, k = Math.exp(-RIVAL.back * dt); this.swing = clamp(this.swing * k + turn, -RIVAL.swing, RIVAL.swing); this.tip = clamp(this.tip * k + tilt, -0.4, 0.4); turn = tilt = this.aside = 0; } else this.swing = this.tip = 0;
    if (turn) {
      // From what is seen, and no further than can be seen: or a turn back would have to make up for it first
      turn += this.aside; this.aside = 0;
      if (climbing) { const off = angle(look, hold), most = Math.max(OFF_WALL, Math.abs(off)); turn = off - THREE.MathUtils.clamp(off - turn, -most, most); }
    }
    const limb = host && !/trunk|neck|head/.test(seat.limb.kind) ? seat.limb : null;
    if (limb !== this.limb) { this.limb = limb; this.hand = 0; }
    this.hand += Math.abs(turn); this.led = this.hand < BY_HAND;
    if (host && climbing) {
      const off = angle(look, hold) - turn, most = walking ? ROUND_BODY : OFF_WALL;
      turn += follow(off - THREE.MathUtils.clamp(off, -most, most), 8, LEAD[1], dt);
    } else if (limb) {
      if (this.led && walking && Math.abs(heading) < 1 && way.x ** 2 + way.z ** 2 > 0.1) turn += follow(angle(look, WAY.copy(way).negate()) + heading, 4, LEAD[0], dt);
    } else if (this.rival && !climbing && (firm || this.idle > RIVAL.wait[+this.auto]) && (WAY.subVectors(this.rival, centre), firm || Math.abs(towards(look, WAY)) < RIVAL.sees || !walking)) {
      const rate = firm ? RIVAL.firm : RIVAL.rate[+this.auto], k = 1 - Math.exp(-rate * dt), off = towards(look, WAY), flat = Math.hypot(WAY.x, WAY.z), close = this.close(flat); if (Math.abs(off) > (firm ? 0.9 : 0.12)) this.side = Math.sign(off);
      // Round it without falling behind; and on a narrow picture less from the side
      const bear = Math.atan2(WAY.x, WAY.z), moved = Math.atan2(Math.sin(bear - this.bear), Math.cos(bear - this.bear)); this.bear = bear; if (firm && Math.abs(moved) < 0.3) turn += moved * THREE.MathUtils.smoothstep(flat, 0.05, 0.16);
      const slim = THREE.MathUtils.clamp(this.camera.aspect / 1.3, 0.4, 1);
      turn += follow(off + this.swing - this.side * slim * (THREE.MathUtils.lerp(0, RIVAL.aside[1], 1 - THREE.MathUtils.smoothstep(flat, ...RIVAL.from.slice(1))) + ((firm ? RIVAL.near : RIVAL.aside[0]) - RIVAL.aside[1]) * close), rate, firm ? 2 * RIVAL.most : RIVAL.most, dt);
      this.pitch += (THREE.MathUtils.clamp(THREE.MathUtils.lerp(RIVAL.down[1], RIVAL.down[0], close) - Math.atan2(WAY.y, Math.max(0.15, flat)) * 0.7 + this.tip, LOOK_UP, 0.7) - this.pitch) * k * 0.6;
    } else if (this.rival && climbing && (firm || this.idle > RIVAL.wait[+this.auto])) { // up stays up: only so far away from the wall
      const wall = angle(look, hold), off = towards(look, WAY.subVectors(this.rival, centre)) - wall, aside = THREE.MathUtils.clamp(Math.atan2(Math.sin(off), Math.cos(off)), -RIVAL.wall, RIVAL.wall);
      turn += follow(wall + this.swing + (Math.hypot(WAY.x, WAY.z) > 0.05 ? aside : 0), RIVAL.rate[+this.auto], RIVAL.most, dt); this.pitch += (THREE.MathUtils.clamp(REST.wall - Math.atan2(WAY.y, 0.5) * 0.6 + this.tip, LOOK_UP, 0.7) - this.pitch) * (1 - Math.exp(-2 * dt));
    } else if (this.auto && this.idle > FREE) {
      const { most } = FOLLOW;
      if (climbing) turn += angle(look, hold) * (1 - Math.exp(-FOLLOW.wall * dt)); // or up would not be up
      else if (line || path) { WAY.subVectors(line ? line.points[0] : path.at(-1), centre); if (Math.hypot(WAY.x, WAY.z) > 0.15) turn += Math.atan2(look.z * WAY.x - look.x * WAY.z, look.x * WAY.x + look.z * WAY.z) * (1 - Math.exp(-FOLLOW.line * dt)); }
      else if (walking && speed > 0.1 && Math.abs(heading) < 2.5) turn += THREE.MathUtils.clamp(heading, -most, most) * (1 - Math.exp(-FOLLOW.go * dt));
      if (this.idle > REST.after && grounded && walking) this.pitch += ((climbing ? REST.wall : REST.ground) - this.pitch) * (1 - Math.exp(-REST.rate * dt));
    }
    // Towards something that one cannot help looking at, unless one turns away oneself
    if (!this.stare && this.back !== null && turn === 0 && tilt === 0) { tilt = (this.back - this.pitch) * (1 - Math.exp(-STARE[0] * dt)); if (Math.abs(this.back - this.pitch) < 0.02) this.back = null; } else if (this.idle < dt) this.back = null;
    if (this.stare && this.idle > 0.1) { this.back ??= this.pitch; WAY.subVectors(this.stare, centre); const k = 1 - Math.exp(-STARE[+this.met] * dt), flat = Math.hypot(WAY.x, WAY.z); turn += Math.atan2(look.z * WAY.x - look.x * WAY.z, look.x * WAY.x + look.z * WAY.z) * k; tilt += (THREE.MathUtils.clamp(-Math.atan2(WAY.y, flat) * 0.75, UP_THERE[+this.met], 0.3) - this.pitch) * k; }
    this.pitch = THREE.MathUtils.clamp(this.pitch + tilt, LOOK_UP, PITCH[1]);
    return turn;
  }

  close(flat) { return 1 - THREE.MathUtils.smoothstep(flat, RIVAL.from[0], RIVAL.from[1]); } // 0..1

  snap(crawler) {
    this.focus.copy(crawler.position);
    this.distance = DISTANCE.open;
    this.rise = this.aside = this.air = this.rush = this.free = this.spin = this.nod = 0;
    this.stand = this.height; this.slip = [0, 0]; this.cut = false;
    this.update(0, crawler);
  }

  // orbit turns around the roach
  update(dt, crawler, { distance, pitch = this.pitch, orbit = 0, cup = false } = {}) {
    const { grounded, climbing, normal, position, host } = crawler;
    this.air += ((grounded ? 0 : 1) - this.air) * (1 - Math.exp(-dt * 7));
    this.rush += ((grounded ? 0 : Math.min(1, crawler.speed / FAST)) - this.rush) * (1 - Math.exp(-dt * 4));
    if (this.rival && !cup) distance ??= THREE.MathUtils.lerp(RIVAL.distance[1], RIVAL.distance[0], this.close(this.rival.distanceTo(position))) + 0.08 * this.rush;
    distance ??= cup ? DISTANCE.cup : (crawler.hidden && grounded ? DISTANCE.hidden : DISTANCE.open) + 0.08 * this.rush;
    this.free += ((grounded && !climbing ? 0 : 1) - this.free) * (1 - Math.exp(-dt * 7));
    // On a person it goes along with the body, and softens what the limb does
    if (host && dt) { if (this.host === host) this.focus.add(host.at).sub(this.base); this.base.copy(host.at); }
    this.host = host;
    this.focus.lerp(position, dt ? 1 - Math.exp(-dt * (host ? RIDE : 28 + 55 * this.air)) : 1);
    // At speed the focus lags behind; not behind a partition, though
    FROM.copy(normal).multiplyScalar(0.003).add(position);
    BACK.subVectors(this.focus, position);
    const lag = BACK.length();
    if (lag > 1e-4 && this.cast(FROM, BACK.divideScalar(lag), lag + CLEAR, !host) < lag + CLEAR) this.focus.copy(position);
    const up = Y, look = LOOK.copy(crawler.look);
    // On a wall it keeps to the free side
    let aside = 0;
    if (climbing) {
      const off = angle(look, crawler.hold);
      aside = off - THREE.MathUtils.clamp(off, -OFF_WALL, OFF_WALL);
    }
    this.aside += (aside - this.aside) * (dt ? 1 - Math.exp(-dt * 7) : 1);
    if (Math.abs(this.aside) > 1e-4) look.applyAxisAngle(up, this.aside);

    // It looks at the chest: above the feet, or on a wall in front of it
    const from = FROM.copy(this.focus).addScaledVector(normal, 0.003);
    const roof = this.cast(from, UP.copy(normal).multiplyScalar(this.height).addScaledVector(Y, 0.01).normalize(), this.height + CLEAR);
    const stand = Math.max(0.001, roof - CLEAR);
    this.stand = Math.min(stand, THREE.MathUtils.lerp(this.stand, stand, dt ? 1 - Math.exp(-dt * 9) : 1));
    from.addScaledVector(UP, this.stand);
    const behind = (angle) => BACK.copy(look).multiplyScalar(-Math.cos(angle)).addScaledVector(up, Math.sin(angle));
    // Whoever holds the cup down is in the way: it is watched from where there is room
    if (!cup) this.round = 0;
    else if (!this.cup || this.distance < distance * 0.4) {
      let best = -1;
      const ahead = WAY.copy(look);
      for (const turn of ROUND) {
        look.copy(ahead).applyAxisAngle(up, turn);
        const room = Math.min(...[-0.25, 0, 0.25].map((a) => this.cast(from, behind(pitch + 0.2 + a), distance + CLEAR))) - 0.02 * Math.abs(turn);
        if (room > best) [best, this.round] = [room, turn];
      }
      look.copy(ahead);
    }
    this.cup = cup;
    this.turned += (this.round - this.turned) * (dt ? 1 - Math.exp(-dt * 6) : 1);
    if (orbit || Math.abs(this.turned) > 0.001) look.applyAxisAngle(up, orbit + this.turned);
    let [rise, room] = [0, 0];
    for (const extra of cup ? RISE : []) {
      if (pitch + extra > PITCH[1] + 0.1 || pitch + extra < PITCH[0]) continue;
      const t = this.cast(from, behind(pitch + extra), distance + CLEAR);
      if (t > room * 1.15) [rise, room] = [extra, t];
      if (t > distance * 0.85) break;
    }
    this.rise += (rise - this.rise) * (dt ? 1 - Math.exp(-dt * 5) : 1);
    // No room: it stands a little to the side or higher, which does not turn the view either
    let slip = null;
    if (cup) this.cut = false;
    else {
      const ahead = WAY.copy(look), space = ([round, lift]) => { look.copy(ahead).applyAxisAngle(up, round); return this.cast(from, behind(pitch + lift), distance + CLEAR); };
      let best = space([0, 0]);
      if (best < distance * 0.6) for (const s of SLIPS) { const t = space(s) * (s === this.chosen ? 1.25 : 1); if (t > best * 1.3) [best, slip] = [t, s]; }
      look.copy(ahead);
      this.cut = this.through && best < THROUGH[+this.cut]; if (this.cut) slip = null;
      this.chosen = slip;
    }
    for (const i of [0, 1]) this.slip[i] += ((slip?.[i] ?? 0) - this.slip[i]) * (dt ? 1 - Math.exp(-dt * 6) : 1);
    const tip = pitch + this.rise, low = Math.max(tip, PITCH[0] + (LOOK_UP - PITCH[0]) * this.free), back = behind(low + this.slip[1]).clone().applyAxisAngle(up, this.slip[0]);
    const free = this.cut ? distance : Math.max(0.004, this.cast(from, back, distance + CLEAR) - CLEAR);
    let soon = free;
    if (crawler.speed > 0.05 && !this.cut) {
      const way = grounded ? crawler.forward : WAY.copy(crawler.velocity).normalize();
      const clear = this.cast(from, way, crawler.speed * AHEAD.at(-1));
      for (const t of AHEAD) if (crawler.speed * t < clear - CLEAR) soon = Math.min(soon, Math.max(0.03, this.cast(SOON.copy(from).addScaledVector(way, crawler.speed * t), back, distance + CLEAR) - CLEAR));
    }
    // The same for where the view is turning to
    if (Math.abs(this.spin) + Math.abs(this.nod) > 0.3 && !this.cut) {
      const ahead = WAY.copy(look);
      for (const t of AHEAD) { look.copy(ahead).applyAxisAngle(up, this.spin * t); soon = Math.min(soon, Math.max(0.004, this.cast(from, behind(Math.min(PITCH[1], Math.max(low + this.nod * t, PITCH[0]))), distance + CLEAR) - CLEAR)); }
      look.copy(ahead);
    }
    this.distance = Math.min(free, THREE.MathUtils.lerp(this.distance, soon, dt ? 1 - Math.exp(-dt * (soon < this.distance ? 12 : 4)) : 1));

    const { camera } = this;
    const over = this.cut ? 0 : OVER[0] * (1 - THREE.MathUtils.smoothstep(this.distance, OVER[1], OVER[2]));
    if (over > 1e-4) from.addScaledVector(up, Math.max(0, this.cast(from, up, over + CLEAR) - CLEAR));
    camera.position.copy(from).addScaledVector(back, over > 1e-4 ? Math.min(this.distance, Math.max(0.002, this.cast(from, back, this.distance + CLEAR) - CLEAR)) : this.distance);
    if (this.cut) {
      const [behind, above] = this.planes, chest = SOON.copy(position).addScaledVector(normal, climbing ? 0.03 : 0).addScaledVector(look, -KEEPS[0]);
      behind.setFromNormalAndCoplanarPoint(look, chest); above.constant = Math.max(KEEPS[1], position.y + (climbing ? -KEEPS[2] : KEEPS[1]));
    } else this.keepOut(camera);
    camera.up.copy(up); if (this.lean && !calm) camera.up.applyAxisAngle(look, this.lean);
    // A little above what is straight ahead, and the same however close it is: whatever moves the camera does not turn it
    const down = Math.atan2(DISTANCE.open * Math.sin(tip) - 0.006, DISTANCE.open * Math.cos(tip) + 0.05);
    camera.lookAt(from.copy(camera.position).addScaledVector(look, Math.cos(down)).addScaledVector(up, -Math.sin(down)));
    if (this.shake > 1e-5) {
      if (!calm) camera.position.addScaledVector(up, (Math.random() - 0.5) * this.shake).addScaledVector(look, (Math.random() - 0.5) * this.shake);
      this.shake *= Math.exp(-dt * 11);
    }
    const fov = this.fov * (1 + (calm ? 0 : 0.14 * this.rush + 0.14 * this.fast - 0.09 * this.tight));
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  // The line goes where one aims: a little above the middle of the picture, where the roach is not in the way
  sight({ from, way }) {
    const { elements: e } = this.camera.matrixWorld;
    from.copy(this.camera.position);
    way.set(-e[8], -e[9], -e[10]).multiplyScalar(Math.cos(AIM)).addScaledVector(V.set(e[4], e[5], e[6]), Math.sin(AIM)).normalize();
  }

  // How far down the picture that is, 0..1
  get mark() { return 0.5 - Math.tan(AIM) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) / 2; }

  // No surface may come closer than the corners of the near plane, or the picture shows what is behind it
  keepOut({ position: p, near, fov, aspect }) {
    const h = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const r = near * Math.hypot(1, h, h * aspect) + 0.0004;
    for (let round = 0; round < 4; round++) {
      const n = this.world.touch(p.x, p.y, p.z, r, CONTACTS);
      if (!n) return;
      for (let o = 0; o < n * 7; o += 7) p.addScaledVector(V.fromArray(CONTACTS, o + 1), (r - CONTACTS[o]) / n);
    }
  }

  cast(from, direction, reach, people = true) {
    const t = this.world.raycast(from.x, from.y, from.z, direction.x, direction.y, direction.z, reach, this.hit) ? this.hit.t : reach;
    return (people && this.bodies?.raycast(from, direction, t)) || t;
  }
}

const follow = (off, rate, most, dt) => THREE.MathUtils.clamp(off * (1 - Math.exp(-rate * dt)), -most * dt, most * dt);
// From straight at a wall to the view, to the right
const angle = (look, hold) => Math.atan2(look.x * hold.z - look.z * hold.x, -look.x * hold.x - look.z * hold.z);
// From the view to there, to the left
const towards = (look, way) => Math.atan2(look.z * way.x - look.x * way.z, look.x * way.x + look.z * way.z);
const [V, UP, LOOK, FROM, BACK, WAY, SOON] = Array.from({ length: 7 }, () => new THREE.Vector3());
const CONTACTS = new Float64Array(7 * 2000);
const Y = new THREE.Vector3(0, 1, 0);
