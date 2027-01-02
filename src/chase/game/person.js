import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DEPTH, DESK_H, PITCH } from '../../office/layout.js';
import placements from '../../office/assets/placements.json';
import url from '../assets/people.glb?url';
import { PARTS } from './parts.js';
import { DESKS } from './place.js';
import { FORE, GRIP, MUZZLE, POLE as LONG, buildTools } from './tools.js';
import { Skin, measureSkin } from './skin.js';
import { Rig, atHand, facing, follow, handTurn, measureSole, rotation, spring } from './rig.js';

// Draws one Guard: reads what it does and moves the joints. The guard alone decides where the person is, which way they
// face and when they strike; the feet are planted where that will take them.
// Axes of a person: x front, y up, z right. Their compass direction `yaw` is a quarter turn behind the one of the guard.
const { clamp, damp, lerp, smoothstep, degToRad } = THREE.MathUtils, QUARTER = Math.PI / 2;

// ---------------- looks ----------------
// model: man with shirt, man with polo shirt, woman with jumper, woman with T-shirt; the trousers of the second and the
// last have the seams of jeans. Nobody looks like one of the others
const LOOKS = [
  { model: 0, shirt: '#c9d4de', pants: '#23262d', hair: '#16120f', skin: '#e2b08c', shoes: '#2b211b', sole: '#1d1512', mouth: '#b87866' },
  { model: 2, shirt: '#8c4a45', pants: '#3a3430', hair: '#2a1e18', skin: '#edc2a0', shoes: '#1a1918', sole: '#2a211c', mouth: '#c9736a' },
  { model: 1, shirt: '#3d5a5a', pants: '#2b3a55', hair: '#0f0f11', skin: '#cb9069', shoes: '#d9d6d0', sole: '#efede8', mouth: '#a9695a' },
  { model: 3, shirt: '#d8c3a5', pants: '#5a6e8a', hair: '#3a281d', skin: '#e6b898', shoes: '#ece9e4', sole: '#f4f2ee', mouth: '#c27568' },
  { model: 0, shirt: '#8a7a5c', pants: '#4a4f58', hair: '#4a3526', skin: '#cb9069', shoes: '#5a3d2a', sole: '#1d1512', mouth: '#a9695a' },
  { model: 2, shirt: '#a9b7a4', pants: '#6e6250', hair: '#0f0f11', skin: '#d9a27c', shoes: '#5a3d2a', sole: '#2a211c', mouth: '#b5685c' },
  { model: 1, shirt: '#e9e6df', pants: '#222a38', hair: '#3a281d', skin: '#e2b08c', shoes: '#3b3f47', sole: '#d9d6d0', mouth: '#b87866' },
  { model: 3, shirt: '#4d6480', pants: '#2b3a55', hair: '#16120f', skin: '#d9a27c', shoes: '#8c4a45', sole: '#efede8', mouth: '#b5685c' },
  { model: 0, shirt: '#b88a8a', pants: '#3a3430', hair: '#2a1e18', skin: '#edc2a0', shoes: '#1a1918', sole: '#1d1512', mouth: '#c9736a' },
  { model: 2, shirt: '#3f4a63', pants: '#8a8478', hair: '#4a3526', skin: '#e6b898', shoes: '#ece9e4', sole: '#f4f2ee', mouth: '#c27568' },
  { model: 1, shirt: '#7c4a3a', pants: '#4b5160', hair: '#16120f', skin: '#d9a27c', shoes: '#2b211b', sole: '#1d1512', mouth: '#b5685c' },
  { model: 3, shirt: '#b9667a', pants: '#39424f', hair: '#0f0f11', skin: '#edc2a0', shoes: '#d9d6d0', sole: '#efede8', mouth: '#c9736a' },
  { model: 0, shirt: '#5c7a63', pants: '#2b2f38', hair: '#8b8680', skin: '#e2b08c', shoes: '#3b3f47', sole: '#d9d6d0', mouth: '#b87866' },
];
// The rest of a full office, put together from these
const CLOTHES = ['#6f86a6', '#9c6b4f', '#4a6b5d', '#c7b7c9', '#a33f3f', '#e3d3b0', '#54506b', '#7fa0a8', '#c98f5a', '#2f4858', '#a8a39a', '#8d5a7a', '#6b7a45', '#dfe3e6', '#b56a52', '#3c3f45', '#93a8c9', '#c4a24e', '#58705a', '#d6a5a0'], TROUSERS = ['#23262d', '#3a3430', '#2b3a55', '#6e6250', '#4a4f58', '#5a6e8a', '#39424f'], HAIR = ['#16120f', '#2a1e18', '#0f0f11', '#3a281d', '#4a3526'], SKIN = [['#e2b08c', '#b87866'], ['#edc2a0', '#c9736a'], ['#cb9069', '#a9695a'], ['#e6b898', '#c27568'], ['#d9a27c', '#b5685c']], SHOES = [['#2b211b', '#1d1512'], ['#d9d6d0', '#efede8'], ['#3b3f47', '#d9d6d0'], ['#5a3d2a', '#2a211c']];
CLOTHES.forEach((shirt, i) => { const [skin, mouth] = SKIN[(i * 2) % 5], [shoes, sole] = SHOES[(i * 3 + 1) % 4]; LOOKS.push({ model: (i * 3 + 1) % 4, shirt, pants: TROUSERS[(i * 4) % 7], hair: HAIR[(i * 3 + 2) % 5], skin, shoes, sole, mouth }); });
// The three who come in through the main door, see STAFF in rules.js
const ROLES = {
  cleaner: { model: 4, shirt: '#b59ccb', pants: '#3a3f4c', hair: '#2b2523', skin: '#e0ae88', shoes: '#e9e6df', sole: '#efede8', mouth: '#c2483f' },
  manager: { model: 5, shirt: '#eef0f2', pants: '#262a33', hair: '#1b1918', skin: '#dca583', shoes: '#15110f', sole: '#141110', mouth: '#a9695a' },
  expert: { model: 6, shirt: '#d8a024', pants: '#d8a024', hair: '#16120f', skin: '#d9a27c', shoes: '#151617', sole: '#0e0e0f', mouth: '#a9604f' },
};
const PLAIN = { detail: '#ffffff', eye: '#f4f1ec', iris: '#4a2c18' };
const GLOSS = { eye: 0.85, iris: 1, mouth: 0.3, shoes: 0.2, detail: 0.2, hair: 0.025, skin: 0.05 };

// Lamps on the ceiling and the window, mirrored in eyes and shoes; less light near the floor and below the desks
function polish(shader) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
    .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
    .replace('#include <opaque_fragment>', `
      float row = mod(vPlace.x, ${PITCH.toFixed(3)});
      float desk = smoothstep(0.78, 0.5, row) * smoothstep(${(DEPTH + 0.1).toFixed(2)}, ${(DEPTH - 0.2).toFixed(2)}, abs(vPlace.z)) * step(0.0, vPlace.x) * smoothstep(${DESK_H.toFixed(2)}, ${(DESK_H - 0.15).toFixed(2)}, vPlace.y);
      outgoingLight *= mix(mix(0.72, 1.0, smoothstep(0.0, 0.5, vPlace.y)), 0.34, desk);
      vec3 mirrored = reflect(-normalize(vViewPosition), normal);
      float lamps = 0.55 * smoothstep(0.72, 0.86, dot(mirrored, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)) + pow(max(0.0, dot(mirrored, (viewMatrix * vec4(0.379, 0.758, -0.531, 0.0)).xyz)), 30.0);
      outgoingLight += vColor.a * (1.0 - desk) * 0.75 * lamps;
      #include <opaque_fragment>`);
}

export async function loadPeople(slipper) {
  const { scene } = await new GLTFLoader().loadAsync(url), material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = polish;
  return { models: scene.children.map((root) => ({ root, sole: measureSole(root), limbs: measureSkin(root) })), material, clothes: new Map(), phone: phone(), tools: { slipper, ...buildTools() } };
}

// A coloured geometry per look; the shape is shared by all who have the same model
function clothe({ clothes, models }, look) {
  if (clothes.has(look)) return clothes.get(look);
  const { attributes, index } = models[look.model].root.getObjectByProperty('isSkinnedMesh', true).geometry, shade = attributes.color, n = shade.count, colors = new Uint16Array(n * 4);
  const dyes = PARTS.map((name) => new THREE.Color(look[name] ?? PLAIN[name]));
  for (let i = 0; i < n; i++) {
    const part = Math.round(shade.getW(i) * 255), { r, g, b } = dyes[part];
    [r * shade.getX(i) ** 2, g * shade.getY(i) ** 2, b * shade.getZ(i) ** 2, GLOSS[PARTS[part]] ?? 0].forEach((v, k) => { colors[i * 4 + k] = Math.round(v * 65535); });
  }
  const geometry = new THREE.BufferGeometry().setIndex(index).setAttribute('color', new THREE.BufferAttribute(colors, 4, true));
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) geometry.setAttribute(name, attributes[name]);
  clothes.set(look, geometry);
  return geometry;
}

// Screen towards +y, upper end towards +x
function phone() {
  const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count; return g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3)); };
  const geometry = mergeGeometries([paint(new THREE.BoxGeometry(0.15, 0.008, 0.073), '#16171a'), paint(new THREE.PlaneGeometry(0.138, 0.066).rotateX(-QUARTER).translate(0, 0.0045, 0), '#bcd6f2')]);
  return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
}

// The lenses of the goggles that see through walls: two discs that shine, with a glow around each. Green, and red for what
// they have found. Fixed to the head, in front of the eyes of a model in its rest pose
const LENS = { ahead: 0.0512, aside: 0.0072, r: 0.0268, glow: 0.15, calm: new THREE.Color(0x4dff8a), found: new THREE.Color(0xff3020) }; // m from the eyeball
let shine = null;
function goggles(rig) {
  if (!shine) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 0, 32, 32, 32); f.addColorStop(0, 'rgba(255,255,255,0.9)'); f.addColorStop(0.3, 'rgba(255,255,255,0.32)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); shine = new THREE.CanvasTexture(c); }
  const head = rig.head.node, back = head.matrixWorld.clone().invert(), glass = new THREE.MeshBasicMaterial({ toneMapped: false }), halo = new THREE.SpriteMaterial({ map: shine, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }), group = new THREE.Group();
  for (const [eye, side] of [[rig.eyeL.node, -1], [rig.eyeR.node, 1]]) {
    const at = eye.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(LENS.ahead, 0, side * LENS.aside)), disc = new THREE.Mesh(new THREE.CircleGeometry(LENS.r, 20), glass), glow = new THREE.Sprite(halo);
    disc.applyMatrix4(back.clone().multiply(new THREE.Matrix4().makeRotationY(QUARTER - side * 0.1).setPosition(at))); glow.position.copy(at).x += 0.012; glow.position.applyMatrix4(back); glow.scale.setScalar(LENS.glow / head.getWorldScale(new THREE.Vector3()).x); group.add(disc, glow);
  }
  head.add(group); return { glass, halo, heat: 0 };
}

// ---------------- a place to sit ----------------
// What the chair and the desk leave room for, in the axes of who sits there
function measure(world, { x, z, yaw }) {
  const c = Math.cos(yaw - QUARTER), s = Math.sin(yaw - QUARTER);
  const down = (px, pz, from, depth) => (world.raycast(x + px * c + pz * s, from, z - px * s + pz * c, 0, -1, 0, depth, HIT) ? HIT.y : 0);
  const ahead = (px, y, pz, way, reach) => (world.raycast(x + px * c + pz * s, y, z - px * s + pz * c, way * c, 0, -way * s, reach, HIT) ? HIT.t : reach);
  const height = down(0, 0, DESK_H - 0.03, 0.5), back = -Math.min(...[0.1, 0.2].map((up) => ahead(0, height + up, 0, -1, 0.35)));
  const room = [-1, 1].map((side) => 0.15 + Math.min(...[[0.06, 0.06], [0.06, 0.11], [0.06, 0.17], [0.1, 0.24], [0.3, 0.11], [0.3, 0.17], [0.52, 0.11]].map(([y, out]) => ahead(0.15, y, side * out, 1, 1))));
  const edge = 0.15 + ahead(0.15, DESK_H - 0.015, 0, 1, 0.6), top = (px, pz) => new THREE.Vector3(px, down(px, pz, DESK_H + 0.1, 0.2), pz);
  const keys = [...placements.models, ...DESKS].filter(([name, , y]) => /^(keyboard|laptop)$/.test(name) && Math.abs(y - DESK_H) < 0.02).map(([, px, , pz]) => [(px - x) * c - (pz - z) * s, (px - x) * s + (pz - z) * c])
    .filter(([px, pz]) => px > 0.2 && px < 0.62 && Math.abs(pz) < 0.3).sort((p, q) => Math.hypot(...p) - Math.hypot(...q))[0];
  return { height, back, room, desk: [-1, 1].map((side) => top(edge + 0.1, side * 0.17)), keys: keys && [-1, 1].map((side) => top(keys[0], keys[1] + side * 0.075)) };
}
// How long, and how far they lean back
const ACTS = { type: { time: [6, 14], lean: -0.05 }, read: { time: [4, 8], lean: -0.1 }, rest: { time: [4, 9], lean: 0.18 }, stretch: { time: [2.8, 3.4], lean: 0.24 } };

// ---------------- numbers ----------------
// Gait, in steps: the left foot lands at even numbers, the right one at odd ones
const STRIDE = { cadence: [1.35, 0.47, 0.5], stance: [1.24, 0.3, 0.42] }; // steps per s standing still, more per m/s, more when running; how many steps a foot stays down, longer when slow, shorter when running
const QUICK = 3.3; // steps per s on the spot, when it has to be fast
const HEEL = degToRad(20), TOE = degToRad(48); // toes up when the heel lands, heel up when the toes leave the floor
const WIDTH = [0.1, 0.055], OUT = degToRad(6), BEHIND = 0.045; // ankle beside the middle line standing and walking; feet point outwards; the body passes over the foot a bit before the middle of its stance
const STRETCH = 0.995; // part of a leg's length that may be used
const HEAD = { yaw: degToRad(75), up: degToRad(35), down: degToRad(60) }, EYES = { yaw: degToRad(32), pitch: degToRad(24) }, TWIST = degToRad(32); // limits of the head against the upper body, of the eyes against the head, and of the upper body
const HIP = 0.125, SEAT = 0.1, FINGERS = 0.17; // hip joint to the back of the trousers and to the chair; wrist to finger tips
const KICKED = 1.7; // s a kick is felt, see chase.js

// Ways to hold things in the right hand
const PALM = atHand(1, 0.09, 0.042); // middle of what is held
const TIPS = atHand(1, 0.15, 0.045), HEEL_END = new THREE.Vector3(-0.08, 0.02, 0); // the heel of the slipper lies under the finger tips
const SLOPE = 0.32; // the fingers point down to the slipper by this angle
const FLAT = handTurn(1, new THREE.Vector3(Math.cos(SLOPE), -Math.sin(SLOPE), 0), new THREE.Vector3(-Math.sin(SLOPE), -Math.cos(SLOPE), 0), new THREE.Quaternion()), HELD = FLAT.clone().invert(); // hand for a slipper that lies flat and points ahead
const CAN = facing(atHand(1, 0, 1), atHand(1, 0, 0, 1), new THREE.Quaternion()); // y towards the thumb

// How each thing is held: a place on it, and where that is at the hand. What is thrown; which blow looks like which other
const HOLD = { slipper: [HEEL_END, TIPS], racket: [new THREE.Vector3(GRIP, 0, 0), PALM], sheet: [new THREE.Vector3(-0.1, 0, 0), TIPS], fogger: [new THREE.Vector3(0, 0.037, 0), PALM], stick: [new THREE.Vector3(), PALM], gun: [new THREE.Vector3(), PALM] }, UNDER = atHand(0, 0.09, 0.03); // the other hand below the gun
const TOSS = { throw: 'slipper', trap: 'sheet', bomb: 'fogger' }, LIKE = { trap: 'throw', bomb: 'throw', zap: 'slap' };

const TREAD = { up: 0.62, down: 0.13, lift: 0.3, toe: 0.45 }; // s before the end at which the foot goes up, and comes down; m; rad that the toes point up
const SWING = { gun: 0.2, poke: 0.2, slap: 0.24, cup: 0.32, throw: 0.42 }, RELEASE = 0.3; // s the last movement takes; share of it after which the slipper leaves the hand
const SOLID = { thigh: 0.072, shin: 0.05, upper: 0.045, fore: 0.038, trunk: 0.125, head: 0.105, shoe: 0.04 };

export class Person {
  // world: what buildWorld() gives, to find the seat, room for a step and what is in the way of a blow
  constructor(library, guard, world) {
    this.level = { k: 0, pump: 0, over: 0, at: new THREE.Vector3(), to: new THREE.Vector3(1, 0, 0), lie: new THREE.Quaternion(), turn: new THREE.Quaternion() }; this.muzzle = new THREE.Vector3(); // the gun: see aim()
    this.tread = this.raised = this.treading = 0; this.trod = null; this.tip = new THREE.Vector3();
    const look = ROLES[guard.role] ?? LOOKS[guard.id % LOOKS.length], { root, sole, limbs } = library.models[look.model], size = 0.975 + 0.05 * ((guard.id * 0.618) % 1), model = clone(root), skin = model.getObjectByProperty('isSkinnedMesh', true);
    model.scale.multiplyScalar(size);
    skin.geometry = clothe(library, look); skin.material = library.material; skin.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6);
    Object.assign(this, { guard, world, size, skin, rig: new Rig(model, sole.map(({ x, y, ground }) => ({ x: x * size, y: y * size, ground: ground * size }))) });
    this.surface = new Skin(this, limbs); // for who crawls on them
    this.goggles = guard.role === 'expert' ? goggles(this.rig) : null;
    this.body = new THREE.Group().add(model); this.library = library; this.things = {}; this.own = 'slipper'; this.phone = library.phone.clone();
    this.object = new THREE.Group().add(this.body, this.phone);

    // What others read
    this.tool = null; this.phase = 0; this.held = new THREE.Vector3(); this.grip = new THREE.Quaternion(); this.feet = [new THREE.Vector3(), new THREE.Vector3()];

    this.time = Math.random() * 100;
    this.at = new THREE.Vector3(guard.at.x, 0, guard.at.z); this.yaw = guard.yaw - QUARTER; this.eye = new THREE.Vector3(guard.at.x, 1.5, guard.at.z);
    this.track = { x: still(guard.at.x), z: still(guard.at.z), yaw: still(this.yaw) };
    this.sat = guard.sit; this.crouch = guard.crouch; this.down = guard.sit > 0; this.fall = new THREE.Vector3();
    Object.assign(this, { effort: 0, run: 0, armed: 0, up: 0, anger: 0, press: 0, shock: 0, glare: 0, calling: 0, winded: 0, pat: 0, shake: 0, panic: 0, itch: 0, patting: 1, slapped: 0, kicked: false, aim: still(0), nod: still(0), twist: still(0), eyes: { yaw: 0, pitch: 0 } });
    this.hips = new THREE.Vector3(); this.pelvis = new THREE.Quaternion(); this.chest = new THREE.Quaternion();
    this.hands = [0, 1].map(() => ({ at: new THREE.Vector3(), pole: new THREE.Vector3(), turn: new THREE.Quaternion(), hold: 0 })); // hold 0: the hand just follows the forearm
    this.soles = [0, 1].map(() => ({ at: new THREE.Vector3(), pole: new THREE.Vector3(), yaw: 0, pitch: 0 }));
    this.blow = { kind: null, of: null, thing: null, weight: 0, down: 0, bend: 0, yaw: 0, far: 0, drop: 0, swing: 0, at: new THREE.Vector3(), n: new THREE.Vector3(0, 1, 0), dir: new THREE.Vector3(1, 0, 0), low: false, tip: new THREE.Vector3(), lie: new THREE.Quaternion(), goal: new THREE.Vector3(), turn: new THREE.Quaternion(), shift: new THREE.Vector3(), cut: null, from: new THREE.Vector3(), flown: false, slip: 0, last: new THREE.Vector3(), way: new THREE.Quaternion() };

    if (guard.seat) {
      const s = this.seat = { ...guard.seat, ...measure(world, guard.seat) }, knee = s.back + HIP * size + this.rig.legs[0].a, first = Math.random() < 0.5 ? 0 : 1, more = Math.random() * 0.1;
      s.feet = [0, 1].map((side) => ({ x: clamp(knee + (side === first ? more : -0.02), 0.36, s.room[side] - 0.24), z: (side ? 1 : -1) * between(0.1, 0.15), yaw: (side ? -1 : 1) * between(0.05, 0.22) }));
      s.goals = [0, 1].map(() => ({ at: new THREE.Vector3(), turn: new THREE.Quaternion(), pole: new THREE.Vector3(-0.55, -0.6, 0) }));
      s.lean = still(0); s.restless = Math.random() < 0.4; this.busy(s.keys ? 'type' : 'read', true);
    }
    this.clock = 0; this.stepping = false;
    this.steps = [0, 1].map((side) => ({ side, land: side, swing: null, height: 0, pitch: 0, ...this.foothold(side, 0, 1, 1.5, {}) }));
  }

  dispose() { this.skin.skeleton.dispose(); }

  toWorld(p, out) { return out.copy(p).applyAxisAngle(UP, this.yaw).add(this.at); }
  toSelf(p, out) { return out.copy(p).sub(this.at).applyAxisAngle(UP, -this.yaw); }

  // hold: { p, shake } while this person presses the cup down at p. Returns where the right hand holds things
  update(dt, hold = null) {
    this.time += dt;
    this.move(dt); this.strike(dt, hold); this.walk(dt); this.look(dt); this.shape(dt); this.trunk(); this.legs(); this.arms(dt, hold); this.carry(dt, hold);
    if (this.goggles) { const g = this.guard, o = this.goggles; o.heat = damp(o.heat, g.through || g.sure || g.action ? 1 : 0, 9, dt); const on = g.blind <= 0 && g.empty <= 0; o.glass.color.copy(LENS.calm).lerp(LENS.found, o.heat); o.halo.color.copy(o.glass.color); if (!on) o.glass.color.multiplyScalar(0.12); o.halo.opacity = !on ? 0 : 0.36 + 0.3 * o.heat + 0.1 * Math.sin(this.time * (2.2 + 9 * o.heat)); }
    return this.held;
  }

  // ---------------- where ----------------
  move(dt) {
    const g = this.guard, { track, at, fall } = this;
    if (g.sit !== this.sat) { this.down = g.sit > this.sat; this.sat = g.sit; }
    follow(track.x, g.at.x, 2.6, 11, dt); follow(track.z, g.at.z, 2.6, 11, dt); follow(track.yaw, track.yaw.goal + wrap(g.yaw - QUARTER - track.yaw.goal), 6, 12, dt);
    this.yaw = track.yaw.x; at.set(track.x.x, 0, track.z.x);
    // Backwards after a kick, as far as there is room
    const t = KICKED - g.stagger, kicked = g.stagger > 0;
    if (kicked && !this.kicked) { const x = -Math.cos(this.yaw), z = Math.sin(this.yaw), free = g.sit ? 0 : Math.min(...[0.4, 0.73].map((y) => (this.world.raycast(at.x, y, at.z, x, 0, z, 0.7, HIT) ? HIT.t : 0.7))); fall.set(x, 0, z).multiplyScalar(clamp(free - 0.3, 0, 0.32)); }
    this.kicked = kicked; this.shock = kicked ? smoothstep(t, 0, 0.18) * smoothstep(g.stagger, 0, 0.5) : 0;
    if (kicked) at.addScaledVector(fall, smoothstep(t, 0, 0.35) * smoothstep(g.stagger, 0, 0.7));
    const up = g.hunting && g.blind <= 0 && !g.swat && g.panic <= 0 && g.offline <= 0; this.glare = damp(this.glare, g.blind > 0.3 ? 1 : 0, g.blind > 0 ? 13 : 6, dt); // both hands are needed
    // Something crawls on them: a hand goes there, or the leg is shaken; or they run about, arms in the air
    const a = g.swat, rid = a && !a.done ? 1 : 0; if (a && this.of !== a) this.patting = a.limb === 'arm' ? 1 - a.side : this.toSelf(a.p, V).z > 0 ? 1 : 0; this.of = a; if (a) this.shaking = a.side; this.slapped = a?.kind === 'pat' ? smoothstep(a.t, a.wind - 0.14, a.wind) : 0;
    this.pat = damp(this.pat, a?.kind === 'pat' ? 1 : 0, a ? 11 : 6, dt); this.shake = damp(this.shake, a?.kind === 'shake' ? rid : 0, 10, dt); this.panic = damp(this.panic, g.panic > 0 ? 1 : 0, 8, dt); this.itch = damp(this.itch, a || g.panic > 0 ? 0 : smoothstep(g.itch, 0.45, 1), 6, dt);
    this.trample(dt);
    if (!up || this.armed < 1) this.armed = clamp(this.armed + (up ? dt : -dt) / 0.45, 0, 1);
    this.crouch = towards(this.crouch, g.crouch, 2.6 * dt);
    this.up = damp(this.up, (g.offline > 0 && g.sit === 0) || (g.phone && g.wait > 0 && g.state === 'patrol') ? 1 : 0, 6, dt);
    this.calling = damp(this.calling, g.action?.kind === 'call' ? 1 : 0, 9, dt); this.winded = damp(this.winded, g.tired > 0 && !g.going ? 1 : 0, g.tired > 0 ? 7 : 4, dt);
    this.anger = damp(this.anger, g.mark === '!' || g.sign === '怒' ? 1 : g.mark === '?' ? 0.35 : 0, 7, dt);
  }

  // ---------------- blows ----------------
  // The foot goes up over the roach and comes down on it. tread: how much of the leg that has taken over from walking
  trample(dt) {
    const a = this.guard.action?.kind === 'stomp' ? this.guard.action : null, left = a ? a.wind - a.t : 0;
    if (a && left < TREAD.up) {
      if (this.trod !== a) { this.trod = a; this.treading = this.toSelf(V.set(a.p.x, 0, a.p.z), W).z > 0 ? 1 : 0; this.tip.set(a.p.x, 0, a.p.z); }
      this.tip.lerp(V.set(a.p.x, 0, a.p.z), 1 - Math.exp(-22 * dt));
      this.tread = Math.max(damp(this.tread, 0, 7, dt), smoothstep(TREAD.up - left, 0, 0.25)); this.raised = smoothstep(left, 0, TREAD.down) * smoothstep(TREAD.up - left, 0, 0.3);
    } else if (!a) { this.tread = damp(this.tread, 0, 7, dt); this.raised = 0.25 * Math.sin(Math.PI * this.tread); }
  }

  strike(dt, hold) {
    const b = this.blow, a = /^(stomp|call)$/.test(this.guard.action?.kind) ? null : this.guard.action, kind = a && (LIKE[a.kind] ?? a.kind);
    if (a && b.of !== a) { if (b.weight > 0 && b.kind !== kind) { const { at, turn } = this.hands[1]; b.last.copy(at); b.way.copy(turn); b.slip = 1; } Object.assign(b, { of: a, kind, thing: a.kind, low: /^(poke|spray|gun)$/.test(a.kind) && a.low, cut: null, flown: false }); if (b.weight < 0.05) { b.at.copy(a.p); b.n.copy(a.n); b.bend = 0; } }
    if (!a && b.of) { if (b.flown) this.armed = 0; b.of = null; b.flown = false; }
    if (a) {
      const e = this.guard.eye, left = a.wind - a.t, up = a.kind === 'spray' || a.kind === 'gun' ? 0.3 : a.wind * 0.45;
      // What is between the eyes and the place gets hit instead
      if (a.locked && b.cut === null) b.cut = (kind !== 'spray' && !a.over && !a.deep && a.kind !== 'trap' && a.kind !== 'bomb' && this.world.ray(e.x, e.y, e.z, a.p.x + a.n.x * 0.03, a.p.y + a.n.y * 0.03, a.p.z + a.n.z * 0.03)) || false;
      if (b.cut) this.target(b.cut, N.set(b.cut.nx, b.cut.ny, b.cut.nz), dt); else this.target(a.p, a.n, dt);
      b.weight = Math.max(damp(b.weight, 0, 7, dt), ease(clamp(a.t / up, 0, 1)));
      const s = clamp(1 - left / SWING[kind], 0, 1);
      b.swing = s; b.down = Math.max(damp(b.down, 0, 12, dt), kind === 'throw' ? 0 : kind === 'spray' ? 1 : s * s);
    } else if (hold) { this.target(hold.p, b.n, dt); b.kind = 'cup'; b.down = 1; b.weight = damp(b.weight, 1, 9, dt); } else { b.weight = towards(damp(b.weight, 0, 5, dt), 0, dt * 0.2); b.down = damp(b.down, 0, 3, dt); }
    this.press = damp(this.press, hold ? 1 : 0, 8, dt);
    if (b.weight > 0) this.prepare(dt); else b.shift.set(0, 0, 0);
  }

  target(p, n, dt) { const b = this.blow, k = 1 - Math.exp(-26 * dt); b.at.lerp(V.set(p.x, p.y, p.z), k); b.n.lerp(V.set(n.x, n.y, n.z), k).normalize(); }

  // Where the hand has to be in the end, and how far the body bends for that
  prepare(dt) {
    const b = this.blow, { rig, size } = this, arm = rig.arms[1], p = this.toSelf(b.at, P), n = N.copy(b.n).applyAxisAngle(UP, -this.yaw), away = Math.hypot(p.x, p.z);
    b.yaw = clamp(Math.atan2(-p.z, p.x), -1.3, 1.3) * smoothstep(away, 0.06, 0.25);
    const { dir } = b; dir.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
    const along = U.copy(dir).addScaledVector(UP, 0.35); along.addScaledVector(n, -along.dot(n)).normalize(); // on the surface, away from the person
    if (b.kind === 'poke') {
      if (b.low) { b.shift.set(0, 0, 0); b.bend = b.drop = 0; return; } // leans on the other hand already
      const from = V.set(0.05, 1.36 * size, 0.17).sub(p), l = from.length(); b.goal.copy(p).addScaledVector(from, Math.min(LONG, l - 0.3) / l);
    } else if (b.kind === 'slap' || b.kind === 'throw') {
      const wide = b.thing === 'zap', [end, at] = HOLD[wide ? 'racket' : 'slipper'];
      facing(along, n, b.lie);
      b.turn.copy(b.lie).multiply(FLAT);
      b.goal.copy(p).addScaledVector(n, wide ? 0.012 : 0).addScaledVector(along, wide ? 0 : -0.018).add(V.copy(end).applyQuaternion(b.lie)).sub(V.copy(at).applyQuaternion(b.turn));
    } else {
      // The cup stands beside the fingers; pressed down, the palm is on top of it
      const k = ease(this.press), fingers = V.copy(along).multiplyScalar(0.75).addScaledVector(n, lerp(-0.66, -0.2, k)), palm = W.crossVectors(n, along).multiplyScalar(1 - k).addScaledVector(n, -k);
      handTurn(1, fingers, palm, b.turn);
      b.goal.copy(p).addScaledVector(n, lerp(0.1, 0.115, k)).sub(V.copy(PALM).applyQuaternion(b.turn));
    }
    if (b.kind === 'spray' || b.kind === 'gun') { b.shift.set(0, 0, 0); b.bend = b.low ? 0 : damp(b.bend, 0.12, 8, dt); b.drop = 0; return; }
    const reach = (arm.a + arm.b) * 0.97, far = b.goal.dot(dir), aside = b.goal.x * dir.z - b.goal.z * dir.x, wide = rig.shoulderR.offset.z + arm.upper.offset.z, [low, mid, high] = [rig.spine.offset.y, rig.chest.offset.y, rig.shoulderR.offset.y + arm.upper.offset.y];
    let bend = 0;
    b.drop = 0.05 + 0.4 * size * smoothstep(0.75 - b.goal.y, 0, 0.6);
    if (b.kind !== 'throw') for (; bend < 1; bend += 0.04) { // the spine in the plane of the blow, see shape() and trunk()
      const t = this.tilt(bend, far), ahead = low * Math.sin(0.72 * t) + mid * Math.sin(0.86 * t) + high * Math.sin(t) + wide * 0.3 * Math.cos(t), y = low * Math.cos(0.72 * t) + mid * Math.cos(0.86 * t) + high * Math.cos(t) - wide * 0.3 * Math.sin(t);
      if (Math.hypot(LEAN.dot(dir) + ahead - far, rig.rest.hips.y - 0.02 + LEAN.y + y - b.goal.y, wide * 0.95 + aside) < reach) break;
    }
    b.bend = damp(b.bend, bend, 22, dt); b.far = far;
    this.tilt(b.bend, far); b.shift.copy(LEAN).setY(0);
  }

  // Angle of the chest for a bend of 0..1; LEAN: what the hips do meanwhile, forwards for what is far and backwards for what is near
  tilt(bend, far) {
    const { dir, drop } = this.blow, angle = 1.35 * bend;
    LEAN.copy(dir).multiplyScalar(clamp(far - 0.2 - 0.36 * Math.sin(angle), -0.24 * bend, 0.34 * bend)).y = -drop * bend;
    return angle;
  }

  // ---------------- steps ----------------
  // Where a foot belongs `later` seconds from now: half a stance ahead of the body
  foothold(side, later, stance, cadence, out) {
    const g = this.guard, sign = side ? 1 : -1, { at, track, blow: b } = this, speed = g.speed, moving = Math.min(1, speed);
    let x = at.x, z = at.z, yaw = this.yaw, way = yaw, width = sign * lerp(...WIDTH, moving), ahead = 0;
    if (g.sit > 0) {
      const s = this.seat, k = ease(clamp(g.sit + (this.down ? later : -later - stance / 2 / cadence) / 0.8, 0, 1)), turn = s.yaw - QUARTER;
      if (k > 0.5) { const f = s.feet[side]; return put(out, s.x, s.z, turn, f.x, f.z, turn + f.yaw); }
      x = lerp(s.out.x, s.x, k); z = lerp(s.out.z, s.z, k); way = yaw = turn + wrap(s.away - s.yaw) * (1 - k);
    } else {
      let d = speed * (later + (stance / 2) / cadence) - BEHIND * moving; yaw += clamp(track.yaw.v * Math.min(later, 0.25), -1, 1); way = yaw;
      if (!g.path.length) d = Math.min(d, (speed * speed) / 14);
      else for (const p of g.path) {
        const dx = p.x - x, dz = p.z - z, l = Math.hypot(dx, dz);
        if (l > 0.02) way = Math.atan2(-dz, dx);
        if (l >= d) break;
        x = p.x; z = p.z; d = p === g.path.at(-1) ? 0 : d - l;
      }
      x += Math.cos(way) * d; z -= Math.sin(way) * d;
      yaw += wrap(way - yaw) * smoothstep(speed, 0.1, 0.6);
    }
    // On one knee; or in a lunge, with the feet out of the way of the blow
    ahead = this.crouch > 0 ? (side ? -0.34 : 0.24) * ease(this.crouch) : 0; width += sign * 0.03 * this.crouch;
    put(out, x, z, yaw, ahead, width, yaw - sign * OUT);
    if (b.weight > 0.2) {
      // One foot goes forward under the shoulders, the other one keeps the balance
      const d = b.shift.dot(b.dir) * (side ? 1 : 0.35) + (side ? 0.24 : -0.08) * b.bend, c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      out.x += (b.dir.x * c + b.dir.z * s) * d; out.z += (b.dir.z * c - b.dir.x * s) * d;
      const mx = out.x + Math.cos(out.yaw) * 0.06 - b.at.x, mz = out.z - Math.sin(out.yaw) * 0.06 - b.at.z, l = Math.hypot(mx, mz) || 1, off = Math.max(0, 0.23 - l);
      if (b.at.y < 0.2 && b.kind !== 'spray' && b.kind !== 'gun' && b.kind !== 'throw' && b.kind !== 'poke') { out.x += (mx / l) * off; out.z += (mz / l) * off; }
    }
    // Not into a wall
    const dx = out.x + Math.cos(out.yaw) * 0.17 - x, dz = out.z - Math.sin(out.yaw) * 0.17 - z, l = Math.hypot(dx, dz);
    if (this.world.raycast(x, 0.05, z, dx / l, 0, dz / l, l, HIT)) { const k = (l - HIT.t) / l; out.x -= dx * k; out.z -= dz * k; }
    return out;
  }

  walk(dt) {
    const g = this.guard, { steps, rig, size } = this, speed = g.speed, [least, more, fast] = STRIDE.cadence;
    this.run = damp(this.run, smoothstep(speed, 1.5, 1.95), 6, dt); this.effort = damp(this.effort, Math.min(1, speed / 1.05), 8, dt);
    const stance = STRIDE.stance[0] + STRIDE.stance[1] * (1 - Math.min(1, speed)) - STRIDE.stance[2] * this.run;
    let cadence = (least + more * speed + fast * this.run) / size, off = 0;
    for (const foot of steps) if (!foot.swing) {
      this.foothold(foot.side, 0, stance, cadence, TO);
      foot.error = Math.hypot(TO.x - foot.x, TO.z - foot.z) / 0.055 + Math.abs(wrap(TO.yaw - foot.yaw)) / 0.3;
      off = Math.max(off, Math.abs(wrap(TO.yaw - foot.yaw)) - 0.3, speed < 0.4 ? Math.hypot(TO.x - foot.x, TO.z - foot.z) - 0.12 : 0);
      foot.far = Math.hypot(this.at.x - foot.x, this.at.z - foot.z);
    } else foot.error = foot.far = 0;
    const hurried = this.blow.of || g.stagger > 0 || (g.sit > 0 && g.sit < 1) || (this.crouch > 0 && (this.crouch < 1 || steps[0].error > 1 || steps[1].error > 1));
    cadence = Math.max(cadence, hurried ? QUICK : 0) + 2 * clamp(off / 0.6, 0, 1);

    if (!this.stepping && (Math.max(steps[0].error, steps[1].error) > 1 || speed > 0.05)) {
      const first = steps[0].error > steps[1].error ? 0 : 1;
      let land = Math.ceil(this.clock - stance); if ((land & 1) !== first) land++;
      this.clock = land + stance; steps[first].land = land; steps[1 - first].land = land + 1;
      this.stepping = true;
    }
    if (this.stepping) {
      this.clock += cadence * dt;
      // The body is about to leave a foot behind: it does not wait for its turn
      const [next, last] = steps[0].land < steps[1].land ? steps : [steps[1], steps[0]];
      if (!next.swing && !last.swing && Math.max(next.far, last.far) > 0.52) this.clock = Math.max(this.clock, next.land + stance);
      for (const foot of steps) {
        const other = steps[1 - foot.side];
        if (!foot.swing && (!other.swing || stance < 1) && this.clock >= foot.land + stance) {
          if (speed > 0.05 || foot.error > 1) foot.swing = { at: Math.min(this.clock, foot.land + 1.6), x: foot.x, z: foot.z, yaw: foot.yaw, pitch: foot.pitch, to: null };
          else { foot.land += 2; if (other.error <= 1) this.stepping = false; }
        }
        if (!foot.swing) continue;
        const from = foot.swing, u = Math.min(1, (this.clock - from.at) / (foot.land + 2 - from.at)), next = (out) => this.foothold(foot.side, Math.max(0, foot.land + 2 - this.clock) / cadence, stance, cadence, out), to = from.to ??= next({});
        // Softly, a guard may turn round at any time; in the end the foot is committed
        if (u < 0.8) { const { x, z, yaw } = next(TO), k = 1 - Math.exp(-20 * dt); to.x = lerp(to.x, x, k); to.z = lerp(to.z, z, k); to.yaw += wrap(yaw - to.yaw) * k; }
        const k = u * u * (3 - 2 * u) + 0.7 * u * (1 - u) ** 2, lift = lerp(0.03, 0.02, this.effort) + 0.11 * this.run + (hurried ? 0.03 : 0);
        foot.x = lerp(from.x, to.x, k); foot.z = lerp(from.z, to.z, k); foot.yaw = from.yaw + wrap(to.yaw - from.yaw) * k;
        foot.pitch = lerp(from.pitch, HEEL * this.effort * (1 - 0.4 * this.run), smoothstep(u, 0.12, 0.85)) - 0.5 * this.run * Math.sin(Math.PI * u) * (1 - u);
        foot.height = lift * Math.sin(Math.PI * u);
        if (u === 1) { foot.land += 2; foot.swing = null; foot.height = 0; }
      }
      this.phase = (this.clock / 2) % 1;
    }
    const bounce = g.sit === 1 && this.seat.restless && g.state === 'work' && Math.sin(this.time * 0.37) > 0.2 ? 0.16 + 0.05 * Math.sin(this.time * 31) : 0;
    for (const foot of steps) {
      const { side } = foot, sole = this.soles[side], behind = (this.at.x - foot.x) * Math.cos(this.yaw) - (this.at.z - foot.z) * Math.sin(this.yaw), kneel = side * ease(this.crouch) * smoothstep(behind, 0.05, 0.28);
      if (!foot.swing) { const q = clamp((this.clock - foot.land) / stance, 0, 1); foot.pitch = this.stepping ? this.effort * (HEEL * (1 - 0.4 * this.run) * (1 - smoothstep(q, 0, 0.16)) - TOE * clamp((q - 0.5) / 0.5, 0, 1) ** 1.8) : damp(foot.pitch, 0, 12, dt); }
      const pitch = lerp(foot.pitch, -1.05, kneel) - side * bounce, [forward, height] = rig.roll(pitch), c = Math.cos(foot.yaw), s = Math.sin(foot.yaw);
      this.toSelf(V.set(foot.x + c * forward, height + foot.height, foot.z - s * forward), sole.at);
      sole.yaw = wrap(foot.yaw - this.yaw); sole.pitch = pitch; sole.pole.set(Math.cos(sole.yaw), 0, -Math.sin(sole.yaw));
      const wild = this.shake > 0.01 && side === this.shaking ? this.shake : 0, t = this.time; // the leg that is shaken, off the floor
      if (wild) { sole.at.x += wild * (0.05 + 0.032 * Math.sin(t * 27)); sole.at.y += wild * (0.1 + 0.02 * Math.sin(t * 19)); sole.at.z += wild * ((side ? 1 : -1) * 0.04 + 0.025 * Math.sin(t * 23)); sole.pitch += wild * 0.25 * Math.sin(t * 21); }
      this.feet[side].set(foot.x + c * 0.06, foot.height + 0.1 * wild, foot.z - s * 0.06);
      if (this.tread > 0.01 && side === this.treading) {
        const t = this.toSelf(this.tip, V), l = Math.hypot(t.x, t.z) || 1, k = this.tread, toe = TREAD.toe * this.raised, [ahead, tall] = rig.roll(toe), way = Math.atan2(-t.z, t.x), x = t.x - (t.x / l) * (0.06 - ahead), z = t.z - (t.z / l) * (0.06 - ahead);
        sole.at.set(lerp(sole.at.x, x, k), lerp(sole.at.y, tall + TREAD.lift * this.raised, k), lerp(sole.at.z, z, k)); sole.yaw += wrap(way - sole.yaw) * k; sole.pitch = lerp(sole.pitch, toe, k); sole.pole.set(Math.cos(sole.yaw), 0, -Math.sin(sole.yaw));
        this.feet[side].lerp(W.set(this.tip.x, TREAD.lift * this.raised, this.tip.z), k);
      }
    }
  }

  // ---------------- eyes and head ----------------
  // The eyes go first, then the head, and for far angles the upper body
  look(dt) {
    const g = this.guard, { aim, nod, twist, eyes, blow: b } = this; let yaw = wrap(g.gaze.yaw - QUARTER - this.yaw), pitch = g.gaze.pitch;
    if (b.weight > 0.3) { const to = this.toSelf(b.at, V).sub(this.toSelf(this.eye, W)), d = Math.hypot(to.x, to.z), k = smoothstep(b.weight, 0.3, 0.9); yaw = lerp(yaw, d > 0.1 ? clamp(Math.atan2(-to.z, to.x), -1.6, 1.6) : 0, k); pitch = lerp(pitch, Math.atan2(to.y, d), k); }
    if (this.shock) pitch = lerp(pitch, 0.3, this.shock);
    spring(twist, clamp(yaw * 0.25, -TWIST, TWIST), 7, dt); spring(aim, clamp((yaw - twist.x) * 0.92, -HEAD.yaw, HEAD.yaw), 13, dt); spring(nod, clamp(pitch * 0.8, -HEAD.down, HEAD.up), 13, dt);
    const k = 1 - Math.exp(-32 * dt);
    eyes.yaw += (clamp(yaw - twist.x - aim.x, -EYES.yaw, EYES.yaw) - eyes.yaw) * k; eyes.pitch += (clamp(pitch - nod.x, -EYES.pitch, EYES.pitch) - eyes.pitch) * k;
  }

  // ---------------- trunk ----------------
  shape(dt) {
    const g = this.guard, { rig, hips, pelvis, chest, size, blow: b, shock, run, effort: e, time } = this, beat = Math.PI * this.clock, middle = beat - Math.PI * 0.62, idle = (1 - e) * Math.sin(time * 0.55), mad = Math.max(0, this.anger - 0.4) / 0.6;
    this.beat = beat;
    // Standing, walking, running: up and down once per step, swaying once per two
    hips.set(0.012 * e, rig.rest.hips.y - 0.008 - e * (1 - run) * (0.021 + 0.015 * Math.cos(2 * beat - Math.PI * 0.24)) - run * (0.05 + 0.028 * Math.cos(2 * beat - Math.PI * 0.8)), -0.022 * e * Math.cos(middle) + 0.012 * idle);
    rotation(-0.1 * e * Math.cos(beat), -0.06 * run, 0.06 * e * Math.cos(middle) + 0.015 * idle, pelvis);
    rotation(0.1 * e * (1 + run) * Math.cos(beat) + this.twist.x, -0.035 * e - 0.15 * run - 0.1 * mad + 0.006 * Math.sin(time * 1.5), -0.025 * e * Math.cos(middle), chest);
    if (g.sit > 0) {
      const s = this.seat, k = smoothstep(g.sit, 0.5, 1), rise = Math.sin(Math.PI * k); // head first over the feet
      if ((s.left -= dt) < 0) this.busy(s.act === 'type' ? (Math.random() < 0.7 ? 'read' : 'rest') : Math.random() < 0.15 ? 'stretch' : s.keys ? 'type' : 'read');
      spring(s.lean, g.state === 'work' ? ACTS[s.act].lean : -0.06, 3.5, dt);
      const back = s.lean.x + 0.35 * shock;
      hips.lerp(V.set(s.back + HIP * size + Math.max(0, -back) * 0.15, s.height + SEAT * size, 0), k);
      pelvis.slerp(rotation(0, Math.max(0, back) * 0.5 + 0.04 - 0.35 * rise, 0, A), g.sit);
      chest.slerp(rotation(this.twist.x, back + 0.006 * Math.sin(time * 1.5) - 0.6 * rise, this.twist.x * 0.12, A), g.sit);
    }
    if (this.crouch > 0) {
      const k = ease(this.crouch);
      hips.lerp(V.set(-0.06, 0.41 * size, 0.01), k);
      pelvis.slerp(rotation(0.05, -0.7, 0, A), k); chest.slerp(rotation(this.twist.x * 1.3, -1.3, this.twist.x * 0.3, A), k);
    }
    if (b.weight > 0 && b.low) chest.premultiply(rotation((b.yaw * 0.3 + lerp(-0.22, 0.2, b.down)) * b.weight, 0, 0, A)); // the shoulder goes along
    else if (b.weight > 0 && g.sit === 0) {
      const w = b.weight, k = b.bend * lerp(0.5, 1, b.down), angle = this.tilt(k, b.far), twist = b.kind === 'throw' ? lerp(-0.55, 0.5, smoothstep(b.swing, 0, 0.5)) : lerp(-0.3, 0.3, b.down);
      hips.addScaledVector(LEAN, w);
      AXIS.set(b.dir.z, 0, -b.dir.x);
      pelvis.premultiply(A.setFromAxisAngle(AXIS, angle * 0.72 * w));
      chest.slerp(A.setFromAxisAngle(AXIS, angle).multiply(B.setFromAxisAngle(UP, b.yaw * 0.9 + twist)), w);
    }
    if (this.tread > 0.01) { const t = this.toSelf(this.tip, V), k = this.tread; hips.x += 0.3 * k * t.x; hips.z += 0.3 * k * t.z * (1 - this.raised) - 0.05 * k * this.raised * Math.sign(t.z); chest.premultiply(rotation(0, -0.16 * k, 0, A)); }
    if (this.glare > 0.01) { const k = this.glare * (1 - shock), t = time * 1.7 + g.id * 2.3; chest.premultiply(rotation(0.16 * Math.sin(t), -0.2, 0.07 * Math.sin(t * 1.3), A).slerp(NONE, 1 - k)); pelvis.premultiply(rotation(0.05 * Math.sin(t), -0.05, 0, A).slerp(NONE, 1 - k)); hips.y -= 0.03 * k * (1 - g.sit); }
    if (this.winded > 0.01) { const k = this.winded * (this.own === 'gun' ? 0.3 : 1), t = time * 6.5; hips.y -= 0.05 * k; hips.x -= 0.06 * k; chest.premultiply(rotation(0, (-0.62 + 0.07 * Math.sin(t)) * k, 0, A)); pelvis.premultiply(rotation(0, -0.22 * k, 0, A)); } // hands on the knees
    if (this.calling > 0.01) chest.premultiply(rotation(0.1 * Math.sin(time * 9) * this.calling, 0.1 * this.calling, 0, A));
    if (this.itch > 0.01) { const k = this.itch, t = time * 9; chest.premultiply(rotation(0.07 * k * Math.sin(t), 0, 0.05 * k * Math.sin(t * 1.3), A)); pelvis.premultiply(rotation(-0.05 * k * Math.sin(t), 0, 0, A)); } // wriggles
    if (this.pat > 0.01 && g.swat) { const low = smoothstep(0.85 - g.swat.p.y, 0, 0.35) * (1 - g.sit), out = this.patting ? 1 : -1; chest.premultiply(rotation(out * 0.2 * this.pat, -0.75 * low * this.pat, out * 0.16 * this.pat, A)); }
    if (this.panic > 0.01) { const k = this.panic, t = time * 8; chest.premultiply(rotation(0.22 * k * Math.sin(t), 0.1 * k, 0.1 * k * Math.sin(t * 0.7), A)); }
    if (shock) { const wild = Math.sin(time * 9); chest.premultiply(rotation(0.25 * wild, 0.3, 0.16 * Math.sin(time * 7), A).slerp(NONE, 1 - shock)); pelvis.premultiply(rotation(0.1 * wild, 0.1, 0, A).slerp(NONE, 1 - shock)); hips.y -= 0.05 * shock; }
  }

  // Bends the spine and the neck, after the hips went as low as the legs need to reach both feet
  trunk() {
    const { rig, hips, pelvis, chest, aim, nod, twist, eyes } = this, mad = Math.max(0, this.anger - 0.6) / 0.4, loud = mad * (1 - this.blow.weight);
    this.soles.forEach(({ at }, side) => {
      const { swing, land } = this.steps[side], u = swing ? (this.clock - swing.at) / (land + 2 - swing.at) : 0, { upper, a, b } = rig.legs[side]; // a foot in the air does not count: the knee is bent, or will be
      V.copy(upper.offset).applyQuaternion(pelvis).add(hips);
      const flat = Math.hypot(at.x - V.x, at.z - V.z), top = at.y + Math.sqrt(Math.max(0.01, ((a + b) * STRETCH) ** 2 - flat * flat));
      hips.y -= (1 - smoothstep(u, 0, 0.25) + smoothstep(u, 0.45, 1)) * clamp(V.y - top, 0, 0.3);
    });
    rig.hips.at.copy(hips); rig.hips.turn.copy(pelvis);
    rig.turn(rig.spine, A.slerpQuaternions(pelvis, chest, 0.5)); rig.turn(rig.chest, chest);
    // Shouting: the chin goes forward with every word
    const yaw = twist.x + aim.x, pitch = nod.x + loud * 0.07 * Math.sin(this.time * 11) * (0.6 + 0.4 * Math.sin(this.time * 2.3));
    rotation(yaw, pitch, -0.12 * yaw * pitch, B);
    const bend = chest.angleTo(B); if (bend > 1.5) B.slerpQuaternions(chest, B, 1.5 / bend);
    rig.turn(rig.neck, A.slerpQuaternions(chest, B, 0.5).premultiply(C.setFromAxisAngle(Z, -0.22 * mad))); rig.turn(rig.head, B);
    rotation(yaw + eyes.yaw, pitch + eyes.pitch, 0, A); rig.turn(rig.eyeL, A); rig.turn(rig.eyeR, A);
    this.toWorld(V.addVectors(rig.eyeL.at, rig.eyeR.at).multiplyScalar(0.5), this.eye);
    this.shoulder(0, 0); this.shoulder(1, 0);
  }

  shoulder(side, raise) { const { rig } = this; rig.turn(side ? rig.shoulderR : rig.shoulderL, A.copy(this.chest).multiply(B.setFromAxisAngle(X, side ? -raise : raise))); rig.place(rig.arms[side].upper); }

  legs() { const { rig } = this; this.soles.forEach(({ at, pole, yaw, pitch }, side) => { rig.reach(rig.legs[side], at, pole); rotation(yaw, pitch, 0, rig.legs[side].end.turn); }); }

  // ---------------- arms ----------------
  arms(dt, hold) {
    const g = this.guard, { rig, effort: e, run, chest, blow: b, shock, time, size } = this, armed = this.armed, crouch = ease(this.crouch), gun = this.point(dt);
    this.hands.forEach((hand, side) => {
      const out = side ? 1 : -1, arm = rig.arms[side], { upper, lower, end, a, b: fore } = arm, shoulder = upper.at;
      // Hanging down; each arm goes with the other leg
      const swing = out * Math.cos(this.beat), lift = 0.04 + e * (-0.03 + (0.31 + 0.2 * run) * swing), bend = 0.14 + e * (0.1 + 0.1 * swing) + 1.15 * run, tuck = out * 0.19;
      hand.at.copy(upper.axis).applyAxisAngle(X, tuck).applyAxisAngle(Z, lift).multiplyScalar(a).applyQuaternion(chest).add(shoulder);
      hand.at.add(V.copy(lower.axis).applyAxisAngle(X, tuck * 1.1).applyAxisAngle(Z, lift + bend).multiplyScalar(fore).applyQuaternion(chest));
      hand.pole.set(-1, 0, out * 0.25); hand.hold = 0;
      if (g.sit > 0) this.atDesk(hand, side, dt);
      if (!side && this.up > 0.01) { const w = ease(this.up), tap = 0.004 * Math.sin(time * 9) * Math.max(0, Math.sin(time * 1.3)); mix(hand, w, V.set(0.27, 1.13 * size + tap, -0.02), POLE.set(-0.5, -0.8, -0.5)); grip(hand, w, handTurn(0, F.set(0.62, 0.45, 0.5), T.set(-0.55, 0.8, 0.1), A)); }
      if (side && armed > 0) {
        // From behind the hip, where the slipper comes from, up beside the head
        const k = smoothstep(armed, 0.35, 1), shake = 0.018 * Math.sin(time * 9) * this.anger, j = run * 0.05 * Math.cos(2 * this.beat);
        V.copy(rig.hips.at).add(W.set(-0.17, 0.04, 0.2)).lerp(W.set(0.1 + shake, 0.13 + j, 0.14).applyQuaternion(chest).add(shoulder), k).add(W.set(0.2, 0, 0.1).multiplyScalar(Math.sin(Math.PI * k))); // in front of the shoulder
        mix(hand, smoothstep(armed, 0, 0.35), V, POLE.set(-0.35, -0.9, 0.7)); raise(-0.25 + 0.5 * shake, k, A); grip(hand, smoothstep(armed, 0, 0.35), A);
      }
      if (crouch > 0) {
        if (side) { mix(hand, crouch, V.set(0.3, 0.115, 0.3), POLE.set(-0.6, 0.1, 0.9)); grip(hand, crouch, A.setFromAxisAngle(UP, 0.35).multiply(FLAT)); } else { mix(hand, crouch, V.copy(rig.shinL.at).add(W.set(-0.08, 0.12, -0.03)), POLE.set(-0.5, 0.4, -0.9)); grip(hand, crouch, handTurn(0, F.set(0.85, -0.4, 0.35), T.set(-0.2, -1, 0), A)); }
      }
      if (!side && b.weight > 0 && g.sit === 0) {
        if (b.kind === 'throw') mix(hand, b.weight, V.copy(b.dir).multiplyScalar(0.36).add(W.set(0, lerp(0.02, -0.3, b.swing), -0.06)).add(shoulder), POLE.set(-0.2, -0.9, -0.5)); // aims along the other arm
        else if (b.kind !== 'poke') { const w = b.weight * smoothstep(b.bend * lerp(0.5, 1, b.down), 0.15, 0.55); mix(hand, w, V.copy(rig.shinL.at).add(W.set(-0.1, 0.115, -0.03)), POLE.set(-0.5, 0.3, -1)); grip(hand, w, handTurn(0, F.set(0.85, -0.4, 0.35), T.set(-0.2, -1, 0), A)); }
      }
      if (this.winded > 0.01) { const leg = side ? rig.thighR : rig.thighL, k = ease(this.winded); mix(hand, k, V.copy(leg.at).add(W.set(0.27, -0.2, out * 0.03)), POLE.set(-0.3, 0.3, out)); if (!side) grip(hand, k, handTurn(0, F.set(0.5, -0.85, 0.1), T.set(-0.85, -0.5, 0), A)); }
      if (this.calling > 0.01) { // one hand at the mouth, the other one waves the slipper
        const k = ease(this.calling); mix(hand, k, side ? V.set(0.1 + 0.15 * Math.sin(time * 12), 0.42, 0.1).add(shoulder) : V.set(0.15, -0.13, -0.1).applyQuaternion(rig.head.turn).add(rig.head.at), POLE.set(-0.1, -0.8, out)); if (!side) grip(hand, k, handTurn(0, F.set(0.35, 1, 0.2), T.set(0.1, -0.2, 1), A));
      }
      if (gun > 0) {
        const { at, to, turn } = this.level, w = side ? gun : gun * (1 - crouch) * (1 - ease(this.calling)); hand.hold *= 1 - w;
        if (side) { mix(hand, w, V.copy(at).sub(W.copy(PALM).applyQuaternion(turn)), POLE.set(-0.5, -0.85, 0.5)); grip(hand, w, turn); } else { handTurn(0, F.copy(to).multiplyScalar(0.5).add(T.set(to.z, 0, -to.x).multiplyScalar(-0.8)), T.set(0, 1, 0), A); mix(hand, w, V.copy(at).addScaledVector(to, FORE - this.level.pump).sub(W.copy(UNDER).applyQuaternion(A)), POLE.set(-0.3, -0.9, -0.4)); grip(hand, w, A); }
      }
      if (this.glare > 0.01) { // palms over the eyes, elbows down
        const k = ease(this.glare), head = rig.head.turn, rub = 0.006 * Math.sin(time * 11 + side);
        V.addVectors(rig.eyeL.at, rig.eyeR.at).multiplyScalar(0.5).add(W.set(0.078, -0.04 + rub, out * 0.072).applyQuaternion(head));
        mix(hand, k, V, POLE.set(0.35, -1, out * 0.45)); grip(hand, k, handTurn(side, F.set(-0.05, 1, -out * 0.55).applyQuaternion(head), T.set(-1, 0.1, -out * 0.1).applyQuaternion(head), A));
      }
      if (this.panic > 0.01) { const k = ease(this.panic), t = time * 15 + side * 2.4; mix(hand, k, V.set(0.1 + 0.1 * Math.sin(t * 0.7), 0.36 + 0.13 * Math.sin(t), out * (0.1 + 0.09 * Math.cos(t))).add(shoulder), POLE.set(0.1, -0.5, out)); hand.hold *= 1 - k; }
      if (this.pat > 0.01 && side === this.patting) this.slapSelf(hand, side, shoulder);
      if (shock) { const t = time * 13 + side * 2.1; mix(hand, shock, V.set(0.14 + 0.13 * Math.sin(t * 0.8), 0.2 + 0.12 * Math.sin(t), out * (0.3 + 0.08 * Math.cos(t))).add(shoulder), POLE.set(-0.4, -0.8, out * 0.5)); hand.hold *= 1 - 0.6 * shock; }
      if (side && b.weight > 0 && b.kind !== 'gun') this.swingArm(hand, shoulder, hold);
      if (side && b.slip > 0) { const k = ease(b.slip); hand.at.lerp(b.last, k); hand.turn.slerp(b.way, k); b.slip -= 4 * dt; } // from one kind of blow to the next

      this.shoulder(side, 0.45 * smoothstep(hand.at.y - shoulder.y, -0.05, 0.45) + 0.12 * shock);
      rig.reach(arm, hand.at, hand.pole);
      end.turn.copy(lower.turn);
      if (!hand.hold) return;
      end.turn.slerp(hand.turn, hand.hold);
      // The forearm takes half of the hand's twist, otherwise the wrist is wrung out
      A.copy(lower.turn).invert().multiply(end.turn);
      const twist = 2 * Math.atan2(V.set(A.x, A.y, A.z).dot(lower.axis), A.w);
      lower.turn.multiply(A.setFromAxisAngle(lower.axis, 0.5 * Math.atan2(Math.sin(twist), Math.cos(twist))));
    });
    rig.write();
  }

  // Both hands on the gun, in front of the chest; an attack points it at the place. Shooting pushes it back; then it is pumped,
  // and it waves when he calls. How far it is held like that, 0..1
  point(dt) {
    const { level: l, blow: b, time } = this, other = b.kind === 'gun' ? 0 : b.weight, w = this.own === 'gun' && !this.guard.swat ? smoothstep(this.armed, 0.35, 1) * (1 - ease(this.panic)) * (1 - ease(this.glare)) * (1 - this.shock) * (1 - other) : 0;
    l.k = w; if (w === 0) return 0;
    const a = b.of?.kind === 'gun' ? b.of : null, k = b.kind === 'gun' ? ease(b.weight) : 0, tired = ease(this.winded), call = ease(this.calling), shoulder = this.rig.arms[1].upper.at, back = a?.done ? 0.06 * (1 - smoothstep(a.t, a.wind, a.wind + 0.22)) : 0;
    l.to.set(0.95, -0.12 + 0.015 * Math.sin(time * 2), -0.16).lerp(W.set(0.8, 0.5, -0.3), tired).lerp(W.set(0.5, 0.86 + 0.1 * Math.sin(time * 11), 0.1), call);
    l.at.set(0.23, -0.25, -0.05).lerp(W.set(0.2, -0.3, -0.1), tired).lerp(W.set(0.17, 0.3 + 0.05 * Math.sin(time * 11), 0.06), call);
    l.over = damp(l.over, a?.over ? 1 : 0, 7, dt); // above the head
    if (k > 0) { const o = ease(l.over), to = V.copy(this.toSelf(b.at, P)).sub(shoulder).add(W.set(0, lerp(0.03, 0, o), 0.05)).normalize(); l.to.lerp(to, k); l.at.lerp(W.copy(to).multiplyScalar(lerp(0.25, 0.1, o)).add(U.set(0.02, lerp(-0.12, 0.5, o), -0.07)), k); }
    l.to.normalize(); l.at.addScaledVector(l.to, -back).add(shoulder); l.pump = tired * 0.05 * (1 - Math.cos(time * 15));
    facing(W.copy(l.to).addScaledVector(UP, back * 2), UP, l.lie); handTurn(1, l.to, T.set(l.to.z, 0, -l.to.x), l.turn); return w;
  }

  // The flat hand to what crawls on them: two light pats to find it, then a real one
  slapSelf(hand, side, shoulder) {
    const a = this.guard.swat ?? this.last; if (!a) return; this.last = a;
    const p = this.toSelf(a.p, P), n = N.copy(a.n).applyAxisAngle(UP, -this.yaw), off = a.done ? 0.02 + 0.1 * smoothstep(a.t, a.wind + 0.08, a.wind + 0.25) : lerp(0.07 + 0.045 * Math.abs(Math.sin(a.t * 7)), 0.012, this.slapped), out = side ? 1 : -1;
    const along = F.copy(p).sub(shoulder); along.addScaledVector(n, -along.dot(n)); if (along.lengthSq() < 1e-4) along.set(0, -1, 0); along.normalize();
    const k = ease(Math.min(1, this.pat * 1.05)); mix(hand, k, V.copy(p).addScaledVector(n, off + 0.03).addScaledVector(along, -0.09), POLE.set(-0.5, -0.3, out));
    grip(hand, k, handTurn(side, along, T.copy(n).negate(), A));
  }

  swingArm(hand, shoulder, hold) {
    const b = this.blow, w = b.weight, { dir } = b;
    if (b.kind === 'spray') {
      const to = this.toSelf(b.at, P).sub(shoulder).normalize();
      mix(hand, w, V.copy(shoulder).addScaledVector(to, 0.5), POLE.set(-0.2, -0.9, 0.4)); grip(hand, w, handTurn(1, to, T.crossVectors(UP, to), A));
    } else if (b.kind === 'poke') {
      // In line with the arm: drawn back first, then pushed until its end is there. What is near leaves more of it behind the hand
      const { a, b: fore } = this.rig.arms[1], from = U.copy(shoulder).add(W.set(0, -0.15, 0.1).multiplyScalar(b.low ? 1 : 0.3)), to = F.copy(this.toSelf(b.at, P)).sub(from), far = to.length(), back = 0.34 * (1 - b.down); to.divideScalar(far);
      facing(to, UP, b.lie); b.tip.copy(P).addScaledVector(to, -back);
      mix(hand, w, V.copy(from).addScaledVector(to, clamp(far - LONG, 0.3, (a + fore) * 0.97) - back * 0.8).addScaledVector(UP, -0.05 * (1 - b.down)), POLE.set(-0.5, 0.25, 0.9)); grip(hand, w, A.copy(b.lie).multiply(FLAT));
    } else if (b.kind === 'throw') {
      const k = smoothstep(b.swing, 0, RELEASE * 1.4), on = smoothstep(b.swing, RELEASE, 1); // back over the shoulder, past the ear, and down to the other side
      V.copy(dir).multiplyScalar(-0.17).add(W.set(0, 0.24, 0.13)).lerp(W.copy(dir).multiplyScalar(0.46).addScaledVector(UP, 0.2), k).lerp(W.copy(dir).multiplyScalar(0.3).add(U.set(0, -0.36, -0.2)), on).add(shoulder);
      mix(hand, w, V, POLE.set(-0.5, -0.5, 0.8)); raise(lerp(-0.7, 1, k), 1, A).premultiply(B.setFromAxisAngle(UP, b.yaw)); grip(hand, w, A);
    } else {
      const cup = b.kind === 'cup', d = b.down;
      V.copy(dir).multiplyScalar(cup ? 0.2 : -0.05).add(W.set(0, cup ? 0.12 : 0.34, 0.12)).add(shoulder).lerp(b.goal, d).addScaledVector(dir, (cup ? 0.05 : 0.26) * Math.sin(Math.PI * d) * (1 - this.press));
      if (hold?.shake) V.y += 0.005 * hold.shake * Math.sin(this.time * 50);
      mix(hand, w, V, POLE.set(-0.4, lerp(-0.5, 0.35, d), 0.8).applyAxisAngle(UP, b.yaw));
      if (cup) A.copy(b.turn); else raise(-0.5, 1, A).premultiply(B.setFromAxisAngle(UP, b.yaw)).slerp(b.turn, smoothstep(d, 0, 0.85));
      grip(hand, w, A);
    }
  }

  // ---------------- at the desk ----------------
  busy(act, now = false) {
    const s = this.seat, { rig, size } = this, hipsAt = V.set(s.back + HIP * size, s.height + SEAT * size, 0).clone();
    s.act = act; s.left = between(...ACTS[act].time);
    s.goals.forEach((goal, side) => {
      const out = side ? 1 : -1, tips = act === 'type' ? s.keys[side] : act === 'read' ? s.desk[side] : null;
      if (act === 'stretch') { goal.at.set(hipsAt.x - 0.06, hipsAt.y + rig.rest.shoulder + 0.5, out * 0.1); handTurn(side, F.set(0, 1, -out * 0.3), T.set(1, 0, 0), goal.turn); } else if (tips) {
        F.set(1, act === 'type' ? -0.2 : -0.05, -out * (act === 'type' ? 0.28 : 0.5)).normalize();
        goal.at.copy(tips).addScaledVector(F, -FINGERS * size); goal.at.y += act === 'type' ? 0.014 : 0.024; handTurn(side, F, T.set(0, -1, 0), goal.turn);
      } else { const { upper, a, b } = rig.legs[side], slope = (hipsAt.y - rig.rest.ankle - b) / a; goal.at.set(hipsAt.x + 0.2 * size, hipsAt.y + upper.offset.y - 0.2 * slope + 0.13 * size, out * 0.13); handTurn(side, F.set(1, -0.25, -out * 0.25), T.set(0, -1, 0), goal.turn); }
      // Not further than the arm reaches without leaning over
      const { upper, a, b } = rig.arms[side], y = hipsAt.y + rig.rest.shoulder, z = out * upper.offset.length(), reach = Math.sqrt(Math.max(0, ((a + b) * 0.88) ** 2 - (goal.at.y - y) ** 2)), far = Math.hypot(goal.at.x - hipsAt.x, goal.at.z - z);
      if (far > reach) { goal.at.x = lerp(hipsAt.x, goal.at.x, reach / far); goal.at.z = lerp(z, goal.at.z, reach / far); }
      if (now) { goal.now = goal.at.clone(); goal.way = goal.turn.clone(); }
    });
  }

  atDesk(hand, side, dt) {
    const g = this.guard, s = this.seat, goal = s.goals[side], t = this.time + side * 0.43, far = goal.now.distanceTo(goal.at), k = 1 - Math.exp(-5 * dt), w = smoothstep(g.sit, 0.7, 1);
    W.copy(goal.at); W.y += 0.35 * Math.min(0.3, far); goal.now.lerp(W, k); goal.way.slerp(goal.turn, k);
    V.copy(goal.now);
    if (s.act === 'type' && g.state === 'work' && !g.looking && Math.sin(this.time * 0.9) + Math.sin(this.time * 2.3) > -0.9) V.add(W.set(0.008 * Math.sin(t * 5.1), 0.005 * Math.max(0, Math.sin(t * 23)), 0.014 * Math.sin(t * 3.3) * Math.sin(t * 7.7)));
    goal.pole.lerp(s.act === 'stretch' ? POLE.set(-0.3, 0.1, side ? 1 : -1) : POLE.set(-0.55, -0.6, side ? 0.45 : -0.45), k); mix(hand, w, V, goal.pole); grip(hand, w, goal.way);
  }

  // ---------------- what they hold, and the scene ----------------
  thing(name) { return (this.things[name] ??= this.object.add(this.library.tools[name].clone()).children.at(-1)); }
  carry(dt, hold) {
    const { rig, blow: b, object, body, phone } = this, a = this.guard.action, { at, turn } = rig.handR;
    object.position.copy(this.at); body.quaternion.setFromAxisAngle(UP, this.yaw);
    this.toWorld(V.copy(PALM).applyQuaternion(turn).add(at), this.held); this.grip.copy(body.quaternion).multiply(turn).multiply(CAN);

    const other = a ? a.kind === 'cup' || a.kind === 'spray' : b.weight > 0.25 && (b.kind === 'cup' || b.kind === 'spray'), toss = a && TOSS[a.kind], away = !!toss && b.swing >= RELEASE;
    const own = this.guard.gear === 'gun' ? 'gun' : a?.kind === 'poke' || (this.guard.stick && this.guard.gear !== 'zap') ? 'stick' : this.guard.gear === 'zap' ? 'racket' : this.guard.gear === 'spray' && !(a?.kind === 'slap' || (b.weight > 0.1 && /^(slap|throw)$/.test(b.kind))) ? 'can' : 'slipper'; if (this.guard.gear || own === 'stick') { if (own === 'stick' && this.own !== own) this.drawn = 0; this.own = own; }
    this.tool = hold || a?.kind === 'cup' ? 'cup' : a?.kind === 'spray' ? 'can' : away ? null : toss || (this.armed > 0.35 && !other ? this.own : null);
    const shown = away ? (a.done && a.kind !== 'throw' ? null : toss) : HOLD[this.tool] ? this.tool : null; // what has landed and stays is drawn by fx.js
    for (const k in this.things) this.things[k].visible = k === shown;
    if (shown) {
      // In the hand, in the axes of the person
      const thing = this.thing(shown), [end, hand] = HOLD[shown], q = thing.quaternion.copy(turn).multiply(HELD), p = thing.position.copy(hand).applyQuaternion(turn).add(at).sub(V.copy(end).applyQuaternion(q));
      if (shown === 'gun') { q.slerp(this.level.lie, this.level.k); thing.children[1].position.x = -this.level.pump; } else if (shown === 'stick') { // slides out of the sleeve
        thing.scale.x = this.drawn = Math.min(1, this.drawn + dt / 0.3); if (b.kind === 'poke') { const k = smoothstep(b.weight, 0, 0.7); q.slerp(b.lie, k); p.lerp(V.copy(b.tip).addScaledVector(U.set(1, 0, 0).applyQuaternion(b.lie), -LONG), k); }
      } else if (b.weight > 0) {
        const wide = shown === 'racket'; A.setFromAxisAngle(UP, -this.yaw); const lie = this.toSelf(b.at, P).addScaledVector(N.copy(b.n).applyQuaternion(A), wide ? 0.012 : 0.001); if (shown === 'slipper') lie.addScaledVector(V.set(1, 0, 0).applyQuaternion(b.lie), -0.018);
        if (away) {
          if (!b.flown) { b.flown = true; b.from.copy(this.toWorld(p, V)); }
          // What was thrown into the air falls down again
          const k = clamp((b.swing - RELEASE) / (1 - RELEASE), 0, 1);
          p.copy(this.toSelf(b.from, V)).lerp(lie, k).y += 0.14 * Math.sin(Math.PI * k) - (a.done && a.air ? 4.9 * (a.t - a.wind) ** 2 : 0); if (shown === 'slipper') q.copy(b.lie); else q.setFromAxisAngle(UP, (a.yaw ?? 0) - this.yaw); q.multiply(B.setFromAxisAngle(Z, (1 - k) * (shown === 'sheet' ? 3.1 : 9.4)));
        } else if (b.kind === 'slap') { const k = smoothstep(b.down, 0.5, 1) * b.weight; p.lerp(lie, k); q.slerp(b.lie, k); }
      }
      p.applyQuaternion(body.quaternion); q.premultiply(body.quaternion); if (shown === 'gun') this.muzzle.set(MUZZLE, 0.068, 0).applyQuaternion(q).add(p).add(object.position);
    }
    phone.visible = this.up > 0.25;
    if (phone.visible) { const h = rig.handL; facing(V.set(0.35, -1, 0).applyQuaternion(h.turn), W.set(0, 0, 1).applyQuaternion(h.turn), phone.quaternion); phone.position.set(0.01, -0.105, 0.045).applyQuaternion(h.turn).add(h.at).applyQuaternion(body.quaternion); phone.quaternion.premultiply(body.quaternion); }
  }

  // Above the head, for the mark
  top(out) { this.toWorld(this.rig.head.at, out).y += 0.34; return out; }

  // Capsules the roach can bump into: both ends and the radius of each
  solid(out) {
    const { rig } = this, add = (a, b, radius) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, radius);
    rig.legs.forEach(({ upper, lower, end }, side) => {
      add(this.toWorld(upper.at, V), this.toWorld(lower.at, W), SOLID.thigh); add(W, this.toWorld(end.at, V), SOLID.shin);
      const { yaw, pitch } = this.soles[side], along = (d, to) => this.toWorld(P.set(d, -0.064 * this.size, 0).applyQuaternion(rotation(yaw, pitch, 0, A)).add(end.at), to);
      add(along(-0.045, V), along(0.15, W), SOLID.shoe);
    });
    for (const { upper, lower, end } of rig.arms) { add(this.toWorld(upper.at, V), this.toWorld(lower.at, W), SOLID.upper); add(W, this.toWorld(end.at, V), SOLID.fore); }
    this.toWorld(P.addVectors(rig.upperArmL.at, rig.upperArmR.at).multiplyScalar(0.5), V); add(this.toWorld(rig.hips.at, W), V, SOLID.trunk);
    this.toWorld(P.set(0.02, 0.09, 0).applyQuaternion(rig.head.turn).add(rig.head.at), V); add(V, V, SOLID.head);
  }
}

// ---------------- helpers ----------------
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (t) => t * t * (3 - 2 * t), towards = (v, to, step) => (Math.abs(to - v) <= step ? to : v + Math.sign(to - v) * step), between = (a, b) => a + (b - a) * Math.random();
const still = (x) => ({ x, v: 0, goal: x });
const put = (out, x, z, yaw, ahead, aside, turn) => { const c = Math.cos(yaw), s = Math.sin(yaw); out.x = x + ahead * c + aside * s; out.z = z - ahead * s + aside * c; out.yaw = turn; return out; };
const mix = (hand, w, at, pole) => { hand.at.lerp(at, w); hand.pole.lerp(pole, w); };
const grip = (hand, w, turn) => { hand.hold += w * (1 - hand.hold); if (hand.hold > 0) hand.turn.slerp(turn, w / hand.hold); };
// The hand with the slipper up, the sole ahead. back: how far it is tipped, < 0 backwards; k 0: still pointing down
const raise = (back, k, out) => out.setFromAxisAngle(Z, lerp(-QUARTER, QUARTER - back, k)).multiply(FLAT);

const UP = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), NONE = new THREE.Quaternion();
const [V, W, P, N, F, T, AXIS, POLE, LEAN, U] = Array.from({ length: 10 }, () => new THREE.Vector3()), [A, B, C] = Array.from({ length: 3 }, () => new THREE.Quaternion()), HIT = {}, TO = {};
