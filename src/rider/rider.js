import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARM, CHAINS, D, Q, V, mix, resolve, solve } from './body.js';
import * as P from './poses.js';
import { Chain } from './chain.js';
import { materials } from './materials.js';
import url from './assets/rider.glb?url';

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
     sun: null, glow: 0,             // 'sunGather' and then 'sun': both hands open beside the face; glow 0..1: eyes and belt shine
     line: null,                     // Vector3: where the cable is attached
     look: null,                     // [yaw, pitch] to look at something; otherwise it looks around by itself
   });
   rider.play('henshin');            // once
   rider.armour = 3;                 // 2, 1, 0: a shoulder, the other one and the wing cases are gone
   rider.hand(target)                // world position the cable starts at */

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const SAME = ['idle', 'henshin', 'henshinSweep', 'henshinEnd', 'rise', 'fall', 'fly', 'hover', 'tuck', 'kick', 'land', 'swingDown', 'swingUp', 'hit', 'dead', 'sunGather', 'sun'];
const FIXED = Object.fromEntries(SAME.map((k) => [k, resolve(P[k])]));
const QUICK = { dead: 22, rise: 30, tuck: 34, kick: 26, land: 30, hit: 40, henshinSweep: 20, henshinEnd: 26, sunGather: 16, sun: 30 }; // how fast a pose takes over, per second
const HENSHIN = 1.9; // s
const STEPS = 5.5; // cycles per second at most: a tiny hero covers many body lengths per second

class Spring {
  constructor(stiffness, damping) { this.x = 0; this.v = 0; this.k = stiffness; this.d = damping; }
  step(target, dt) { this.v += ((target - this.x) * this.k - this.v * this.d) * dt; this.x += this.v * dt; return this.x; }
}

export async function loadRider({ renderer, height = 1, envMap } = {}) {
  const gltf = await new GLTFLoader().loadAsync(url);
  if (!envMap) { const g = new THREE.PMREMGenerator(renderer); envMap = g.fromScene(new RoomEnvironment(), 0.03).texture; g.dispose(); }
  return new Rider(gltf.scene, materials(envMap), height);
}

export class Rider {
  constructor(model, mats, height) {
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
      m.castShadow = m.name !== 'wing'; m.receiveShadow = m.name === 'suit' || m.name === 'paint';
      m.frustumCulled = false; // the bounds do not follow the bones
      this.body.add(m);
      m.bind(skeleton, new THREE.Matrix4());
      if (m.name === 'wing') this.wings = m;
    }
    this.fans = ['L', 'R'].map((side) => { const fan = new THREE.Mesh(spread(), mats.paint); fan.scale.setScalar(0.001); fan.visible = false; this.bones['hand' + side].add(fan); return fan; });
    this.chains = {
      antennaL: new Chain(CHAINS.antennaL.points, { stiff: [1700, 420], drag: 8, inner: [52, 30], weight: 1.2 }), antennaR: new Chain(CHAINS.antennaR.points, { stiff: [1700, 420], drag: 8, inner: [52, 30], weight: 1.2 }),
      scarf: new Chain(CHAINS.scarf.points, { stiff: [70, 6], drag: 6, inner: [14, 7], weight: 8, flutter: 1 }),
    };
    this.weights = { idle: 1 };
    this.armour = 3;
    this.time = 0; this.phase = 0; this.speed = 0; this.was = 'floor'; this.rise = 0; this.airborne = 0;
    this.kicking = -1; this.landing = 9; this.scene = -1; this.beat = 0; this.flat = 0;
    this.squash = new Spring(260, 17); this.lean = new Spring(120, 15); this.pitch = new Spring(110, 13); this.trail = new Spring(90, 11); this.gaze = [new Spring(260, 26), new Spring(260, 26)];
    this.next = 1.5; this.aim = [0, 0]; this.twitch = [new Spring(140, 12), new Spring(140, 12)]; this.feel = [0, 0];
    this.last = null;
    this.update(1 / 60, {});
  }

  play(name) { if (name === 'henshin') this.scene = 0; }

  update(dt, { on = 'floor', speed = 0, turn = 0, rise = 0, fly = false, kick = false, eat = false, hit = false, dead = false, sun = null, glow = 0, line = null, look = null } = {}) {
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
    if (ground) this.phase = (this.phase + STEPS * Math.tanh(rate / STEPS) * dt) % 1;

    // Which poses, and how much of each
    const want = {}, moving = smoothstep(pace, 0.05, 0.7);
    if (hit) want.hit = 1;
    else if (sun) want[sun] = 1;
    else if (dead && ground) want.dead = 1;
    else if (on === 'wall') want.crawl = 1;
    else if (on === 'line') { const d = this.cable(line); want.swingUp = smoothstep(-d.z, -0.35, 0.35); want.swingDown = 1 - want.swingUp; }
    else if (on === 'air') {
      if (this.kicking >= 0) want[this.kicking < SPIN * 0.72 ? 'tuck' : 'kick'] = 1;
      else if (fly) { want.fly = smoothstep(pace, 0.6, 3); want.hover = 1 - want.fly; }
      else { want.fall = smoothstep(-up, -1.5, 3); want.rise = 1 - want.fall; }
    } else if (this.scene >= 0) want[this.scene < 0.55 ? 'henshin' : this.scene < 1.0 ? 'henshinSweep' : 'henshinEnd'] = 1;
    else if (eat && pace < 0.5) want.eat = 1;
    else { want.idle = 1 - moving; want.walk = moving * (1 - fast); want.run = moving * fast; }
    if (on === 'floor' && !hit && this.landing < 0.5) { const w = 1 - smoothstep(this.landing, 0.16 * (1 - moving * 0.6), 0.5 - 0.2 * moving); for (const k in want) want[k] *= 1 - w; want.land = w; }
    this.glow = glow;
    const list = [];
    for (const k of new Set([...Object.keys(this.weights), ...Object.keys(want)])) {
      const w = damp(this.weights[k] ?? 0, want[k] ?? 0, want[k] ? QUICK[k] ?? 15 : 15, dt);
      if (w < 0.003 && !want[k]) { delete this.weights[k]; continue; }
      this.weights[k] = w;
      if (w > 0.001) list.push([FIXED[k] ?? resolve(k === 'eat' ? P.eat(this.time) : k === 'walk' ? P.walk(this.phase) : k === 'run' ? P.run(this.phase, smoothstep(pace, 5, 11)) : P.crawl(this.phase, smoothstep(pace, 0.02, 1.2))), w]);
    }
    const c = mix(list);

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
    const B = this.body, spin = this.kicking >= 0 && this.kicking < SPIN ? 2 * Math.PI * ease(this.kicking / SPIN) : 0, hang = this.weights.swingDown || this.weights.swingUp ? Math.min(1, (this.weights.swingDown ?? 0) + (this.weights.swingUp ?? 0)) : 0;
    B.quaternion.copy(Q(spin));
    if (line && hang > 0) {
      const d = this.cable(line), tilt = new THREE.Quaternion().setFromUnitVectors(UP, V(0, 1, 0).lerp(d, 0.75).normalize());
      B.quaternion.slerp(tilt, hang);
      const pull = d.applyQuaternion(B.quaternion.clone().invert()).applyQuaternion(c.hipQ.clone().multiply(c.chestQ).invert());
      c.hands[1].p.lerp(pull.clone().multiplyScalar(ARM * 0.98), hang);
      c.hands[1].q.slerp(new THREE.Quaternion().setFromUnitVectors(UP, pull), hang);
    }
    const centre = V(0, D.hipY, 0);
    B.position.copy(centre).sub(centre.clone().applyQuaternion(B.quaternion));
    this.flat = damp(this.flat, hit ? 1 : 0, hit ? 45 : 8, dt); B.scale.set(1 + 0.25 * this.flat, 1 - 0.72 * this.flat, 1 + 0.12 * this.flat);
    if (ground) for (const f of c.feet) keepAbove(f);

    const open = Math.min(1, (this.weights.sunGather ?? 0) + (this.weights.sun ?? 0)); if (on === 'air') { c.wings = Math.max(c.wings, open); c.cape *= 1 - open; c.flutter *= 1 - 0.8 * open; }
    this.beat += dt * 2 * Math.PI * 17;
    const buzz = Math.sin(this.beat) * 0.42 * c.wings;
    if (c.wings > 0.3) c.hip.y += 0.012 * Math.sin(this.time * 7);
    const pose = solve(c, { beat: buzz });
    for (const [name, b] of Object.entries(pose)) { const o = this.bones[name]; o.position.copy(b.p); o.quaternion.copy(b.q); if (b.s !== undefined) o.scale.setScalar(Math.max(b.s, 0.001)); }
    // The fingers are one piece that only folds: spread, others take their place
    ['L', 'R'].forEach((side, i) => {
      const k = smoothstep(open, 0.25, 0.7), { ['finger' + side]: finger, ['tip' + side]: tip } = this.bones, fan = this.fans[i];
      fan.visible = k > 0.01; fan.scale.setScalar(Math.max(0.001, k) * D.hand); for (const o of [finger, tip]) o.scale.setScalar(Math.max(0.001, 1 - k)); tip.position.lerp(finger.position, k);
    });
    ['pauldronL', 'pauldronR', 'caseL', 'caseR'].forEach((n, i) => this.bones[n].scale.setScalar(this.armour > [2, 1, 0, 0][i] ? 1 : 0.001));
    this.wings.visible = c.wings > 0.1;

    this.object.updateWorldMatrix(true, false); B.updateMatrix(); B.matrixWorld.multiplyMatrices(this.object.matrixWorld, B.matrix);
    this.trailing(pose, scale, dt);
    this.shine(dt);
  }

  // Antennae and scarf are simulated in the world, measured in body heights, so they follow whatever the game does
  trailing(pose, scale, dt) {
    const M = this.body.matrixWorld, world = new THREE.Quaternion(), at = V(), inverse = M.clone().invert();
    M.decompose(at, world, V());
    const back = world.clone().invert(), place = (b) => ({ p: b.p.clone().applyMatrix4(M).divideScalar(scale), q: world.clone().multiply(b.q) });
    const head = place(pose.head), chest = place(pose.chest), hip = place(pose.hip), ground = V(0, 1, 0).applyQuaternion(this.object.getWorldQuaternion(new THREE.Quaternion()));
    const foot = this.object.getWorldPosition(V()).divideScalar(scale), floor = this.was === 'floor' || this.was === 'wall' ? [foot, ground] : null;
    const moved = this.last ? chest.p.clone().sub(this.last) : V(), far = moved.length(), limit = 7 * dt;
    this.last = chest.p.clone();
    const skip = far > limit ? moved.multiplyScalar(1 - limit / far) : null; // a dash must not stretch them to a line
    this.feel[0] -= dt; if (this.feel[0] < 0) { this.feel[0] = 0.15 + Math.random() * 1.1; const t = this.twitch[Math.random() < 0.5 ? 0 : 1]; t.v += (Math.random() - 0.5) * 6; }
    const solid = [[chest.p, 0.15], [chest.p.clone().lerp(hip.p, 0.5), 0.14], [hip.p, 0.13]];
    Object.entries(this.chains).forEach(([name, chain], i) => {
      if (skip) chain.shift(skip);
      const a = name === 'scarf' ? chest : { p: head.p, q: head.q.clone().multiply(Q(this.twitch[i].step(0, dt) - 0.6 * smoothstep(this.speed, 0.5, 6) + 0.05 * Math.sin(this.time * 2.3 + i * 2), 0, 0.06 * Math.sin(this.time * 1.7 + i))) };
      chain.update(a.p, a.q, dt, this.time, name === 'scarf' ? solid : null, floor);
      chain.links.forEach((l, k) => { const o = this.bones[name + k]; o.position.copy(l.p).multiplyScalar(scale).applyMatrix4(inverse); o.quaternion.copy(back).multiply(l.q); });
    });
  }

  shine() {
    const t = this.scene, flash = t < 0 ? 0 : smoothstep(t, 0.95, 1.05) * (1 - smoothstep(t, 1.2, HENSHIN)), charge = t < 0 ? 0 : smoothstep(t, 0, 0.9) * (1 - smoothstep(t, 1.3, HENSHIN));
    this.materials.eye.emissiveIntensity = 0.75 + 2.6 * flash + 3 * this.glow; this.materials.belt.emissiveIntensity = 1.1 + 3.5 * charge + 3 * this.glow; this.materials.lamp.emissiveIntensity = 1.6 + 3 * flash;
  }

  cable(line) { return line ? this.object.worldToLocal(line.clone()).sub(V(0, D.hipY + D.spine, 0)).normalize() : V(0, 1, 0); }
  hand(target = V()) { const b = this.bones.handR; b.updateWorldMatrix(true, false); return target.set(0, D.hand * 0.6, -D.hand * 0.2).applyMatrix4(b.matrixWorld); }
}

const UP = V(0, 1, 0), SPIN = 0.38, ease = (t) => t * t * (3 - 2 * t), corner = V();
// A tilted foot rests on its heel or toes, not in the floor
function keepAbove(f) {
  let low = 0;
  for (const z of [-0.5, 1.7]) low = Math.min(low, corner.set(0, -1, z).multiplyScalar(D.foot).applyQuaternion(f.q).add(f.p).y);
  f.p.y -= low;
}

// Four fingers like a fan, in palm lengths from the wrist, y along the hand
function spread() {
  const cream = new THREE.Color(0xd9992f), parts = [];
  for (let i = 0; i < 4; i++) {
    const x = -0.5 + i * 0.333, angle = -x * 1.15, long = i === 1 || i === 2 ? 1.05 : 0.92;
    for (const part of [new THREE.CylinderGeometry(0.115, 0.185, long, 10).translate(0, long / 2, 0), new THREE.SphereGeometry(0.115, 10, 6).translate(0, long, 0)]) parts.push(part.rotateZ(angle).translate(x, 0.72, 0));
  }
  const all = mergeGeometries(parts), n = all.attributes.position.count; all.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => cream.toArray()[i % 3]), 3));
  return all;
}
