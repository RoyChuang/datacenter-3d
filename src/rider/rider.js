import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CHAINS, D, Q, V, mix, resolve, solve } from './body.js';
import * as P from './poses.js';
import * as F from './fight.js';
import { Chain } from './chain.js';
import { Cloak, bar } from './cloak.js';
import { materials } from './materials.js';
import url from './assets/rider.glb?url';
import colour from './assets/colour.webp?url';
import relief from './assets/relief.webp?url';
import surface from './assets/surface.webp?url';
import cloakColour from './assets/cloak-colour.webp?url';
import cloakRelief from './assets/cloak-relief.webp?url';
import cloakWear from './assets/cloak-wear.webp?url';

/* The hero. The game owns where it is; this file owns how it moves.

   const rider = await loadRider({ renderer, height: 0.053 });
   scene.add(rider.object);          // origin on the ground between the feet, +y away from the surface, +z ahead
   rider.update(dt, {
     on: 'floor',                    // 'floor' upright, 'wall' crawling (any surface), 'air', 'line' swinging
     speed: 0.4,                     // along the surface, scene units per second
     turn: 0,                        // radians per second, to the left
     rise: 0,                        // speed upwards, in the air
     fly: false, kick: false, eat: false, hit: false,
     dead: false,                    // plays dead
     sun: null, glow: 0,             // 'sunGather' and then 'sun': both hands open beside the face; glow 0..1: how much it shines
     line: null,                     // Vector3: where the cables are attached
     glide: false,                   // in the air, has just let go of them: keeps its arms spread as long as it is fast
     wind: null,                     // Vector3 that blows through the cloak, scene units per second
     look: null,                     // [yaw, pitch] to look at something; otherwise it looks around by itself
     stand: 'idle',                  // how it stands: a pose of fight.js while somebody is near
     act: null, whirl: 0,            // a blow, one of fight.js; rad that the body has turned in it
     aside: 0,                       // rad from where it faces to where it goes, to the left: it steps sideways, or back
   });
   rider.play('henshin');            // once
   rider.armour = 3;                 // 2, 1, 0: the cloak is torn, in rags, gone
   rider.waist(side, target, towards) // world position where a cable leaves its reel: 1 left, -1 right; 0: the gas bottles
                                     // on the back; towards: where it leads, to turn the reel there */

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const SAME = ['idle', 'henshin', 'henshinSweep', 'henshinEnd', 'rise', 'fall', 'fly', 'hover', 'tuck', 'kick', 'land', 'swingDown', 'swingUp', 'hit', 'dead', 'sunGather', 'sun'];
const FIXED = { ...Object.fromEntries(SAME.map((k) => [k, resolve(P[k])])), ...Object.fromEntries(Object.entries(F).map(([k, p]) => [k, resolve(p)])) };
const QUICK = { dead: 22, rise: 30, tuck: 34, kick: 26, land: 30, hit: 40, henshinSweep: 20, henshinEnd: 26, sunGather: 16, sun: 30, kick1: 46, kick2: 46, kick3: 46, cock: 34, struck: 46, thrown: 30, down: 24, bite: 40, cast: 36, leap: 34, block: 36, scythe: 30 }; // how fast a pose takes over, per second
const HENSHIN = 1.9; // s
const STEPS = 5.5; // cycles per second at most: a tiny hero covers many body lengths per second

class Spring {
  constructor(stiffness, damping) { this.x = 0; this.v = 0; this.k = stiffness; this.d = damping; }
  step(target, dt) { this.v += ((target - this.x) * this.k - this.v * this.d) * dt; this.x += this.v * dt; return this.x; }
}

export async function loadRider({ renderer, height = 1, envMap } = {}) {
  const pictures = Object.entries({ colour, relief, surface, cloakColour, cloakRelief, cloakWear }), loader = new THREE.TextureLoader();
  const [gltf, ...maps] = await Promise.all([new GLTFLoader().loadAsync(url), ...pictures.map(([, u]) => loader.loadAsync(u))]);
  if (!envMap) { const g = new THREE.PMREMGenerator(renderer); envMap = g.fromScene(new RoomEnvironment(), 0.03).texture; g.dispose(); }
  return new Rider(gltf.scene, materials(envMap, Object.fromEntries(pictures.map(([k], i) => [k, maps[i]]))), height);
}

export class Rider {
  // cut: see cloak.js; feelers: whether it has any
  constructor(model, mats, height, { cut, feelers = true } = {}) {
    this.object = new THREE.Group();
    this.object.scale.setScalar(height / D.height);
    this.materials = mats; this.fade = mats.fade; // .value 0..1: how solid it is, for a camera right behind it
    this.body = new THREE.Group(); // turns in somersaults and on the line, without the game's object noticing
    this.object.add(this.body);
    this.bones = {};
    const meshes = [];
    model.traverse((o) => { if (o.isBone) this.bones[o.name] = o; else if (o.isSkinnedMesh) meshes.push(o); });
    const list = meshes[0].skeleton.bones, skeleton = new THREE.Skeleton(list, meshes[0].skeleton.boneInverses);
    this.body.add(...list);
    for (const m of meshes) {
      m.material = mats[m.name];
      m.castShadow = m.name !== 'wing'; m.receiveShadow = m.name === 'body';
      m.frustumCulled = false; // the bounds do not follow the bones
      this.body.add(m);
      m.bind(skeleton, new THREE.Matrix4());
      if (m.name === 'wing') this.wings = m;
    }
    this.chains = !feelers ? {} : {
      antennaL: new Chain(CHAINS.antennaL.points, { stiff: [1700, 420], drag: 8, inner: [52, 30], weight: 1.2 }), antennaR: new Chain(CHAINS.antennaR.points, { stiff: [1700, 420], drag: 8, inner: [52, 30], weight: 1.2 }),
    };
    this.cloak = new Cloak(mats.cloak, cut); this.cloak.mesh.castShadow = this.cloak.mesh.receiveShadow = true; this.body.add(this.cloak.mesh);
    this.wind = V(); this.pull = V(0, -1, 0);
    this.reel = [0, 0]; this.drawn = [null, null]; // how far the reels are turned, and where a cable wants them
    this.weights = { idle: 1 };
    this.armour = 3;
    this.time = 0; this.phase = 0; this.aside = 0; this.speed = 0; this.was = 'floor'; this.rise = 0; this.airborne = 0;
    this.kicking = -1; this.landing = 9; this.scene = -1; this.beat = 0; this.flat = 0;
    this.squash = new Spring(260, 17); this.lean = new Spring(120, 15); this.pitch = new Spring(110, 13); this.trail = new Spring(90, 11); this.gaze = [new Spring(260, 26), new Spring(260, 26)];
    this.next = 1.5; this.aim = [0, 0]; this.twitch = [new Spring(140, 12), new Spring(140, 12)]; this.feel = [0, 0];
    this.tilt = new THREE.Quaternion(); this.bank = new Spring(70, 12); // of the whole body, on the line and after it
    this.last = null;
    this.update(1 / 60, {});
  }

  play(name) { if (name === 'henshin') this.scene = 0; }

  update(dt, { on = 'floor', speed = 0, turn = 0, rise = 0, fly = false, kick = false, eat = false, hit = false, dead = false, sun = null, glow = 0, line = null, glide = false, wind = null, look = null, stand = 'idle', act = null, whirl = 0, aside = 0 } = {}) {
    if (!(dt > 0)) return; // paused, or two frames at the same moment
    dt = Math.min(dt, 0.1);
    const scale = this.object.scale.x, v = speed / scale, up = rise / scale;
    this.time += dt;
    const pace = damp(this.speed, v, 14, dt), push = (pace - this.speed) / dt;
    this.speed = pace;
    const ground = on === 'floor' || on === 'wall';

    // Events
    if (ground && (this.was === 'air' || this.was === 'line')) {
      const fell = clamp(-this.rise, 0, 16);
      this.squash.v -= 0.35 + fell * 0.2;
      if (on === 'floor' && (fell > 8 || this.kicking >= 0) && this.airborne > 0.25) this.landing = 0;
    }
    if (on === 'air' && this.was !== 'air') this.squash.v += 1.2;
    this.airborne = ground ? 0 : this.airborne + dt;
    if (on === 'air' && kick) { if (this.kicking < 0) this.kicking = 0; else this.kicking += dt; } else this.kicking = -1;
    this.was = on; this.rise = up;
    this.landing += dt;
    if (this.scene >= 0) { this.scene += dt; if (this.scene > HENSHIN || !ground || pace > 1) this.scene = -1; }

    // Steps keep up with the ground; at a dash they get longer instead of ever faster
    const fast = smoothstep(pace, 2.4, 3.6), cycle = on === 'wall' ? P.STRIDE.crawl : lerp(P.STRIDE.walk, P.STRIDE.run, fast), rate = pace / cycle;
    const back = Math.abs(aside) > 1.75; this.aside = damp(this.aside, back ? aside - Math.sign(aside) * Math.PI : aside, 12, dt);
    if (ground) this.phase = (this.phase + (back ? -1 : 1) * STEPS * Math.tanh(rate / STEPS) * dt + 1) % 1;

    // Which poses, and how much of each
    const want = {}, moving = smoothstep(pace, 0.05, 0.7);
    if (act) want[act] = 1;
    else if (hit) want.hit = 1;
    else if (sun) want[sun] = 1;
    else if (dead && ground) want.dead = 1;
    else if (on === 'wall') want.crawl = 1;
    else if (on === 'line') { const d = this.cable(line); want.swingUp = smoothstep(-d.z, -0.35, 0.35); want.swingDown = 1 - want.swingUp; }
    else if (on === 'air') {
      if (this.kicking >= 0) want[this.kicking < SPIN * 0.72 ? 'tuck' : 'kick'] = 1;
      else if (fly) { want.fly = smoothstep(pace, 0.6, 3); want.hover = 1 - want.fly; }
      else { const soar = glide ? smoothstep(pace, 13, 25) : 0; want.swingDown = soar; want.fall = smoothstep(-up, -1.5, 3) * (1 - soar); want.rise = 1 - soar - want.fall; }
    } else if (this.scene >= 0) want[this.scene < 0.55 ? 'henshin' : this.scene < 1.0 ? 'henshinSweep' : 'henshinEnd'] = 1;
    else if (eat && pace < 0.5) want.eat = 1;
    else { want[stand] = 1 - moving; want.walk = moving * (1 - fast); want.run = moving * fast; }
    if (on === 'floor' && !hit && !act && this.landing < 0.5) { const w = 1 - smoothstep(this.landing, 0.16 * (1 - moving * 0.6), 0.5 - 0.2 * moving); for (const k in want) want[k] *= 1 - w; want.land = w; }
    this.glow = glow;
    const list = [];
    for (const k of new Set([...Object.keys(this.weights), ...Object.keys(want)])) {
      const w = damp(this.weights[k] ?? 0, want[k] ?? 0, want[k] ? QUICK[k] ?? 15 : 15, dt);
      if (w < 0.003 && !want[k]) { delete this.weights[k]; continue; }
      this.weights[k] = w;
      if (w > 0.001) list.push([FIXED[k] ?? resolve(k === 'eat' ? P.eat(this.time) : k === 'walk' ? P.walk(this.phase) : k === 'run' ? P.run(this.phase, smoothstep(pace, 5, 11)) : P.crawl(this.phase, smoothstep(pace, 0.02, 1.2))), w]);
    }
    const c = mix(list); if (Math.abs(this.aside) > 0.02 && ground) this.sidle(c, this.aside * Math.min(1, (this.weights.walk ?? 0) + (this.weights.run ?? 0)));

    // On top of the poses: weight, balance, breath, attention
    const calm = this.weights.idle ?? 0, breath = Math.sin(this.time * 2.1), s = this.squash.step(0, dt);
    if (ground) c.hip.y += clamp(s, -0.3, 0.12) * (on === 'wall' ? 0.25 : 1) + 0.0035 * breath * calm;
    c.stretch = clamp(c.stretch * (1 + s * 0.35) + 0.006 * breath * calm, 0.8, 1.2);
    const lean = this.lean.step(clamp(-turn * pace * 0.02, -0.4, 0.4), dt), pitch = this.pitch.step(clamp(push * 0.006, -0.28, 0.28), dt), trail = this.trail.step(clamp(turn * 0.07, -0.35, 0.35), dt);
    const upright = on === 'floor' ? 1 : 0.35;
    c.hipQ.premultiply(Q(pitch * upright, 0, lean * upright)); c.hip.x -= lean * 0.1 * upright;
    c.chestQ.multiply(Q(0.02 * breath * calm - pitch * 0.4 * upright, -trail * 0.6, 0));
    this.next -= dt;
    if (this.next < 0) { const r = Math.random; this.next = 0.5 + r() * 2.6; this.aim = r() < 0.3 ? [0, 0] : [(r() - 0.5) * 1.5, (r() - 0.5) * 0.4]; }
    const curious = look ? 1 : 0.15 + 0.85 * calm, to = look ?? this.aim;
    c.headQ.premultiply(Q(0, this.gaze[0].step(clamp(to[0], -1.1, 1.1) * curious + trail * 1.1, dt), 0).multiply(Q(this.gaze[1].step(-clamp(to[1], -0.6, 0.6) * curious, dt), 0, 0)));

    // The whole body: the somersault into the kick, hanging from the cable, flattened
    const B = this.body, spin = this.kicking >= 0 && this.kicking < SPIN ? 2 * Math.PI * ease(this.kicking / SPIN) : 0, hang = Math.min(1, (this.weights.swingDown ?? 0) + (this.weights.swingUp ?? 0));
    // Along the line, or after it along the way it flies, and into the turn
    const along = on === 'line' && line ? new THREE.Quaternion().setFromUnitVectors(UP, V(0, 1, 0).lerp(this.cable(line), 0.5).normalize()) : on === 'air' && hang > 0.05 ? Q(clamp(1.05 - up * 0.03, 0.4, 1.5) * hang) : Q(0);
    this.tilt.slerp(along, 1 - Math.exp(-(ground ? 25 : 13) * dt));
    const roll = this.bank.step(ground ? 0 : clamp(-turn * 0.1, -0.7, 0.7) * hang, dt);
    B.quaternion.copy(this.tilt).multiply(Q(spin, whirl, roll));
    if (hang > 0.05) { const gust = Math.sin(this.time * 23) + 0.6 * Math.sin(this.time * 37 + 1); c.flutter += 0.05 * gust * hang; c.cape += 0.04 * Math.sin(this.time * 29) * hang; } // the wind under the wing cases
    const centre = V(0, D.hipY, 0);
    B.position.copy(centre).sub(centre.clone().applyQuaternion(B.quaternion));
    this.flat = damp(this.flat, hit ? 1 : 0, hit ? 45 : 8, dt); B.scale.set(1 + 0.25 * this.flat, 1 - 0.72 * this.flat, 1 + 0.12 * this.flat);
    if (ground) for (const f of c.feet) keepAbove(f);

    const open = Math.min(1, (this.weights.sunGather ?? 0) + (this.weights.sun ?? 0)); if (on === 'air') { c.wings = Math.max(c.wings, open); c.cape *= 1 - open; c.flutter *= 1 - 0.8 * open; }
    this.beat += dt * 2 * Math.PI * 17;
    const buzz = Math.sin(this.beat) * 0.42 * c.wings;
    if (c.wings > 0.3) c.hip.y += 0.012 * Math.sin(this.time * 7);
    this.reel = this.reel.map((r, i) => { const d = (this.drawn[i] ?? 0) - r; return r + Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-25 * dt)); }); this.drawn = [null, null];
    const pose = this.more(solve(c, { beat: buzz, reel: this.reel }), dt);
    for (const [name, b] of Object.entries(pose)) { const o = this.bones[name]; if (!o) continue; o.position.copy(b.p); o.quaternion.copy(b.q); if (b.s !== undefined) o.scale.setScalar(Math.max(b.s, 0.001)); }
    this.cloak.mesh.visible = this.armour > 0; this.materials.worn.set(...[3, 2, 1].map((n) => +(this.armour === n)));
    if (this.wings) this.wings.visible = c.wings > 0.1;

    this.object.updateWorldMatrix(true, false); B.updateMatrix(); B.matrixWorld.multiplyMatrices(this.object.matrixWorld, B.matrix);
    this.trailing(pose, scale, dt, wind);
    this.shine(dt);
  }

  // Limbs that only some have, see rival.js
  more(pose) { return pose; }

  // The feet go that way, the hips half of it, and the chest stays
  sidle(c, angle) {
    const yaw = Q(0, angle, 0), half = Q(0, angle * 0.5, 0);
    for (const f of c.feet) { f.p.applyQuaternion(yaw); f.q.premultiply(yaw); f.pole.applyQuaternion(yaw); }
    c.hipQ.premultiply(half); c.chestQ.premultiply(half.conjugate());
  }

  // Antennae and cloak are simulated in the world, measured in body heights, so they follow whatever the game does
  trailing(pose, scale, dt, blowing) {
    const M = this.body.matrixWorld, world = new THREE.Quaternion(), at = V(), inverse = M.clone().invert();
    M.decompose(at, world, V());
    const back = world.clone().invert(), place = (b) => ({ p: b.p.clone().applyMatrix4(M).divideScalar(scale), q: world.clone().multiply(b.q) });
    const head = place(pose.head), chest = place(pose.chest), hip = place(pose.hip), ground = V(0, 1, 0).applyQuaternion(this.object.getWorldQuaternion(new THREE.Quaternion()));
    const foot = this.object.getWorldPosition(V()).divideScalar(scale), floor = this.was === 'floor' || this.was === 'wall' ? [foot, ground] : null;
    const moved = this.last ? chest.p.clone().sub(this.last) : V(), far = moved.length(), limit = 7 * dt;
    const before = this.last; this.last = chest.p.clone();
    const skip = far > limit ? moved.multiplyScalar(1 - limit / far) : null; // a dash must not stretch them to a line
    this.feel[0] -= dt; if (this.feel[0] < 0) { this.feel[0] = 0.15 + Math.random() * 1.1; const t = this.twitch[Math.random() < 0.5 ? 0 : 1]; t.v += (Math.random() - 0.5) * 6; }
    const skull = [V(0, 0.022, 0).applyQuaternion(head.q).add(head.p), 0.07];
    Object.entries(this.chains).forEach(([name, chain], i) => {
      if (skip) chain.shift(skip);
      chain.update(head.p, head.q.clone().multiply(Q(this.twitch[i].step(0, dt) - 0.6 * smoothstep(this.speed, 0.5, 6) + 0.05 * Math.sin(this.time * 2.3 + i * 2), 0, 0.06 * Math.sin(this.time * 1.7 + i))), dt, floor, skull);
      chain.links.forEach((l, k) => { const o = this.bones[name + k]; o.position.copy(l.p).multiplyScalar(scale).applyMatrix4(inverse); o.quaternion.copy(back).multiply(l.q); });
    });

    if (!this.cloak.mesh.visible) { this.cloak.started = false; return; }
    if (skip) this.cloak.shift(skip);
    // It streams behind, but hardly over the head or into the face when it moves feet or back first
    const up = V(0, 1, 0).applyQuaternion(chest.q), ahead = V(0, 0, 1).applyQuaternion(chest.q), pace = this.last.clone().sub(before ?? this.last).add(skip ?? V()).divideScalar(dt), wind = V();
    wind.addScaledVector(up, 0.85 * Math.min(0, pace.dot(up))).addScaledVector(ahead, 0.7 * Math.min(0, pace.dot(ahead)));
    if (blowing) wind.addScaledVector(blowing, 1 / scale);
    this.wind.lerp(wind, 1 - Math.exp(-20 * dt));
    // Crawling on whatever side, it lies on the back
    this.pull.lerp(this.was === 'wall' ? V().addScaledVector(ground, -0.8).addScaledVector(up, -0.7) : V(0, -1, 0), 1 - Math.exp(-8 * dt));
    this.cloak.update(chest, this.solid(pose, M, scale), floor, this.wind, this.pull, dt, this.time);
    this.cloak.draw(inverse, scale);
  }

  // The body as the cloak feels it: round bars, in the world
  solid(pose, M, scale) {
    const at = (name, x = 0, y = 0, z = 0) => { const b = pose[name]; return V(x, y, z).applyQuaternion(b.q).add(b.p).applyMatrix4(M).divideScalar(scale); };
    const behind = at('chest', 0, 0, -1).sub(at('chest')), list = [bar(at('chest', -0.062, 0.032), at('chest', 0.062, 0.032), 0.088), bar(at('hip', -0.042, -0.01), at('hip', 0.042, -0.01), 0.084), bar(at('spine'), at('chest'), 0.09), bar(at('neck'), at('head', 0, 0.01, 0), 0.055, 0.088)];
    for (const [s, n] of [[1, 'L'], [-1, 'R']]) list.push(
      bar(at('chest', s * 0.03, 0.104, -0.012), at('chest', s * 0.13, 0.07, -0.01), 0.066, 0.062),
      bar(at('upper' + n, 0, -0.005), at('upper' + n, 0, 0.05), 0.08, 0.073), bar(at('upper' + n, 0, 0.05), at('fore' + n), 0.07, 0.057), bar(at('fore' + n), at('hand' + n, 0, 0.04), 0.064, 0.05), bar(at('thigh' + n), at('shin' + n), 0.078, 0.06), bar(at('shin' + n), at('foot' + n), 0.062, 0.046),
      bar(at('case' + n, s * 0.04, -0.06, -0.07), at('case' + n, s * 0.03, -0.46, -0.066), 0.06, 0.045, behind), bar(at('hip', s * 0.032, -0.03, -0.1), at('hip', s * 0.045, 0.05, -0.106), 0.028), bar(at('reel' + n, -s * 0.02), at('reel' + n, s * 0.02), 0.056),
    );
    return list;
  }

  shine() {
    const t = this.scene, flash = t < 0 ? 0 : smoothstep(t, 0.95, 1.05) * (1 - smoothstep(t, 1.2, HENSHIN)), charge = t < 0 ? 0 : smoothstep(t, 0, 0.9) * (1 - smoothstep(t, 1.3, HENSHIN));
    this.materials.eye.emissiveIntensity = 0.75 + 2.6 * flash + 3 * this.glow; this.materials.body.emissiveIntensity = 0.25 * charge + 0.5 * flash + 0.7 * this.glow;
  }

  cable(line) { return line ? this.object.worldToLocal(line.clone()).sub(V(0, D.hipY + D.spine, 0)).normalize() : V(0, 1, 0); }
  waist(side = 0, target = V(), towards = null) {
    const { hip, reelL, reelR } = this.bones, b = side > 0 ? reelL : side < 0 ? reelR : hip, [x, y, z] = D.muzzle;
    hip.updateWorldMatrix(true, false);
    if (!side) return target.set(0, -0.05, -0.12).applyMatrix4(hip.matrixWorld);
    if (towards) { // out in front or behind, never straight up: that would be through the shoulder
      hip.worldToLocal(target.copy(towards)).sub(corner.set(side * D.reel[0], D.reel[1], D.reel[2]));
      let a = Math.atan2(target.y, target.z); if (a < -Math.PI / 2) a += 2 * Math.PI; // 0 ahead, a quarter up, half behind
      this.drawn[side > 0 ? 0 : 1] = clamp(-a, 0, 0.6) - 2.3 * smoothstep(a, 1.45, 1.75) - clamp(a - Math.PI, 0, 0.6);
    }
    b.updateWorldMatrix(true, false);
    return target.set(side * x, y, z).applyMatrix4(b.matrixWorld);
  }
}

const UP = V(0, 1, 0), SPIN = 0.38, ease = (t) => t * t * (3 - 2 * t), corner = V();
// A tilted foot rests on its heel or toes, not in the floor
function keepAbove(f) {
  let low = 0;
  for (const z of [-0.5, 1.7]) low = Math.min(low, corner.set(0, -1, z).multiplyScalar(D.foot).applyQuaternion(f.q).add(f.p).y);
  f.p.y -= low;
}
