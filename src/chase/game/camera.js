import * as THREE from 'three';

// Follows right behind the roach and always stays level, also where the roach climbs. Speed in the air pulls the camera
// back and widens the view.
const DISTANCE = { open: 0.3, hidden: 0.22, cup: 0.42 }; // m
const PITCH = [-0.12, 1.25];
const LOOK_UP = -0.65; // rad, in the air and on walls
const OFF_WALL = 1.15; // rad between the view and a wall that it climbs, at most
const FAST = 4.5; // m/s
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const FOV = 56;
const CLEAR = 0.007; // kept free behind the camera
const AHEAD = [0.06, 0.13, 0.2]; // s: the camera comes closer before the roach is under an edge, not at once
const FREE = 0.9; // s without turning after which the view follows the way it goes
const ROUND = [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1, 2.8, -2.8];
const RISE = [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2]; // rad: looks down more steeply where there is no room behind, or up, off the ground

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
    this.rise = 0;
    this.aside = 0; // rad that it stands off a wall
    this.distance = DISTANCE.open;
    this.shake = 0;
    this.idle = 0; // s since the last turn by hand
    this.cup = false;
    this.round = this.turned = 0; // rad, to the side from which a cup is watched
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
  steer(dt, turn, tilt, { walking, heading, speed, climbing, hold, look, way }) {
    this.idle = turn || tilt ? 0 : this.idle + dt;
    if (this.idle > FREE && walking && speed > 0.1) {
      if (climbing) { if (Math.abs(way.y) > 0.7) turn += Math.atan2(look.x * hold.z - look.z * hold.x, -look.x * hold.x - look.z * hold.z) * (1 - Math.exp(-2 * dt)); }
      else if (Math.abs(heading) < 2.5) turn += heading * (1 - Math.exp(-1.2 * dt));
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch + tilt, LOOK_UP * this.free + PITCH[0] * (1 - this.free), PITCH[1]);
    return turn;
  }

  snap(crawler) {
    this.focus.copy(crawler.position);
    this.distance = DISTANCE.open;
    this.rise = this.aside = this.air = this.rush = this.free = 0;
    this.update(0, crawler);
  }

  // orbit turns around the roach
  update(dt, crawler, { distance, pitch = this.pitch, orbit = 0, cup = false } = {}) {
    const { grounded, climbing, normal, position } = crawler;
    this.air += ((grounded ? 0 : 1) - this.air) * (1 - Math.exp(-dt * 7));
    this.rush += ((grounded ? 0 : Math.min(1, crawler.speed / FAST)) - this.rush) * (1 - Math.exp(-dt * 4));
    distance ??= cup ? DISTANCE.cup : (crawler.hidden && grounded ? DISTANCE.hidden : DISTANCE.open) + 0.08 * this.rush;
    this.free += ((grounded && !climbing ? 0 : 1) - this.free) * (1 - Math.exp(-dt * 7));
    this.focus.lerp(position, dt ? 1 - Math.exp(-dt * (28 + 55 * this.air)) : 1);
    // At speed the focus lags behind; not behind a partition, though
    FROM.copy(normal).multiplyScalar(0.003).add(position);
    BACK.subVectors(this.focus, position);
    const lag = BACK.length();
    if (lag > 1e-4 && this.cast(FROM, BACK.divideScalar(lag), lag + CLEAR) < lag + CLEAR) this.focus.copy(position);
    const up = Y, look = LOOK.copy(crawler.look);
    // On a wall it keeps to the free side
    let aside = 0;
    if (climbing) {
      const { hold } = crawler, off = Math.atan2(look.x * hold.z - look.z * hold.x, -look.x * hold.x - look.z * hold.z);
      aside = off - THREE.MathUtils.clamp(off, -OFF_WALL, OFF_WALL);
    }
    this.aside += (aside - this.aside) * (dt ? 1 - Math.exp(-dt * 7) : 1);
    if (Math.abs(this.aside) > 1e-4) look.applyAxisAngle(up, this.aside);

    // It looks at the chest: above the feet, or on a wall in front of it
    const from = FROM.copy(this.focus).addScaledVector(normal, 0.003);
    const roof = this.cast(from, UP.copy(normal).multiplyScalar(this.height).addScaledVector(Y, 0.01).normalize(), this.height + CLEAR);
    from.addScaledVector(UP, Math.max(0.001, roof - CLEAR));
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
    for (const extra of RISE) {
      if (pitch + extra > PITCH[1] + 0.1 || pitch + extra < (grounded && !climbing ? PITCH[0] : LOOK_UP - 0.2)) continue;
      const t = this.cast(from, behind(pitch + extra), distance + CLEAR);
      if (t > room * 1.15) [rise, room] = [extra, t];
      if (t > distance * 0.85) break;
    }
    this.rise += (rise - this.rise) * (dt ? 1 - Math.exp(-dt * 5) : 1);
    const back = behind(pitch + this.rise);
    const free = Math.max(0.004, this.cast(from, back, distance + CLEAR) - CLEAR);
    let soon = free;
    if (crawler.speed > 0.05) {
      const way = grounded ? crawler.forward : WAY.copy(crawler.velocity).normalize();
      const clear = this.cast(from, way, crawler.speed * AHEAD.at(-1));
      for (const t of AHEAD) if (crawler.speed * t < clear - CLEAR) soon = Math.min(soon, Math.max(0.03, this.cast(SOON.copy(from).addScaledVector(way, crawler.speed * t), back, distance + CLEAR) - CLEAR));
    }
    this.distance = Math.min(free, THREE.MathUtils.lerp(this.distance, soon, dt ? 1 - Math.exp(-dt * (soon < this.distance ? 12 : 4)) : 1));

    const { camera } = this;
    camera.position.copy(from).addScaledVector(back, this.distance);
    this.keepOut(camera);
    camera.up.copy(up);
    camera.lookAt(from.addScaledVector(look, 0.05 * Math.min(1, this.distance / 0.2)).addScaledVector(up, 0.006));
    if (this.shake > 1e-5) {
      if (!calm) camera.position.addScaledVector(up, (Math.random() - 0.5) * this.shake).addScaledVector(look, (Math.random() - 0.5) * this.shake);
      this.shake *= Math.exp(-dt * 11);
    }
    const fov = this.fov * (1 + (calm ? 0 : 0.14) * this.rush);
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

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

  cast(from, direction, reach) {
    const t = this.world.raycast(from.x, from.y, from.z, direction.x, direction.y, direction.z, reach, this.hit) ? this.hit.t : reach;
    return this.bodies?.raycast(from, direction, t) ?? t;
  }
}

const [V, UP, LOOK, FROM, BACK, WAY, SOON] = Array.from({ length: 7 }, () => new THREE.Vector3());
const CONTACTS = new Float64Array(7 * 2000);
const Y = new THREE.Vector3(0, 1, 0);
