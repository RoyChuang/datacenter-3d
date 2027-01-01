import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Q, V, bend, frame } from '../../rider/body.js';
import { B, NAMES, SIDE, SLOT } from './figure.js';
import url from '../assets/people.glb?url';

// Draws one Guard: reads what it does and moves the joints
const { clamp, damp, lerp, smoothstep } = THREE.MathUtils, FRONT = V(0, 0, 1), UP = V(0, 1, 0), ease = (t) => t * t * (3 - 2 * t), ARM = B.arm[0] + B.arm[1];
const LOOKS = [
  { shirt: 0x3f6fa8, pants: 0x3b4048, hair: 0x15110f, skin: 0xd9a582, style: 'hair0', glasses: true },
  { shirt: 0xd8d2c4, pants: 0x2e3f5c, hair: 0x241812, skin: 0xe3b492, style: 'hair1', glasses: false },
  { shirt: 0xb8433c, pants: 0x4a4339, hair: 0x1a1513, skin: 0xcf9670, style: 'hair0', glasses: false },
  { shirt: 0x5f8f6b, pants: 0x34383f, hair: 0x2d1d14, skin: 0xe0ad89, style: 'hair2', glasses: true },
  { shirt: 0x6e5a8f, pants: 0x3d4650, hair: 0x120f0e, skin: 0xd5a07c, style: 'hair1', glasses: true },
  { shirt: 0xe0a33a, pants: 0x3a3f4a, hair: 0x1c1411, skin: 0xdba986, style: 'hair0', glasses: false },
  { shirt: 0x4a5560, pants: 0x6b6152, hair: 0x3a3634, skin: 0xd09b78, style: 'hair2', glasses: false },
];
const PLAIN = { sock: 0xe9e6de, dark: 0x17181b, white: 0xf7f6f2, lip: 0x8f4a42, blue: 0x2a62c8, strap: 0x2a6ad8, badge: 0xfafafa };

export async function loadPeople() {
  const { scene } = await new GLTFLoader().loadAsync(url), meshes = {}; let bones;
  scene.traverse((o) => { if (o.isSkinnedMesh) { meshes[o.name] = o.geometry; bones ??= { inverses: o.skeleton.boneInverses, names: o.skeleton.bones.map((b) => b.name) }; } });
  return { meshes, bones, material: new THREE.MeshLambertMaterial({ vertexColors: true }) };
}

const geometries = new Map();
function dressed({ meshes }, name, look, i) {
  const key = `${name}/${i}`;
  if (!geometries.has(key)) {
    const g = meshes[name].clone(), slot = g.attributes.uv, colors = new Float32Array(slot.count * 3), of = Object.fromEntries(Object.entries(SLOT).map(([k, n]) => [n, new THREE.Color(look[k] ?? PLAIN[k])]));
    for (let k = 0; k < slot.count; k++) of[Math.round(slot.getX(k))].toArray(colors, k * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3)); g.deleteAttribute('uv'); geometries.set(key, g);
  }
  return geometries.get(key);
}

export class Person {
  constructor(model, guard) {
    const i = guard.id % LOOKS.length, look = LOOKS[i];
    this.guard = guard; this.object = new THREE.Group(); this.bones = {};
    const list = model.bones.names.map((n) => { const b = new THREE.Bone(); b.name = n; this.bones[n] = b; return b; }), skeleton = new THREE.Skeleton(list, model.bones.inverses);
    this.object.add(...list);
    this.meshes = ['body', look.style, ...(look.glasses ? ['glasses'] : [])].map((n) => { const m = new THREE.SkinnedMesh(dressed(model, n, look, i), model.material); m.frustumCulled = false; m.bind(skeleton, new THREE.Matrix4()); this.object.add(m); return m; });
    this.phase = Math.random(); this.pace = 0; this.time = Math.random() * 9; this.up = 0; this.stoop = 0; this.armed = 0; this.hands = SIDE.map(() => V()); this.fresh = true; this.angry = 0; this.held = V();
  }

  // hold: { p, got } while this person presses the cup down; returns where the right hand is, in the world
  update(dt, hold = null) {
    const g = this.guard, o = this.object, a = g.action, b = this.bones;
    this.time += dt; const t = this.time;
    o.position.set(g.at.x, 0, g.at.z); o.rotation.y = g.yaw; o.updateMatrixWorld();
    const local = (p) => o.worldToLocal(V(p.x, p.y, p.z));
    this.pace = damp(this.pace, g.speed, 10, dt);
    const go = smoothstep(this.pace, 0.05, 0.6), run = smoothstep(this.pace, 1.2, 1.9), stride = lerp(1.25, 1.75, run);
    this.phase = (this.phase + (this.pace * dt) / stride) % 1;
    this.armed = damp(this.armed, g.hunting && g.stagger <= 0 ? 1 : 0, 8, dt); this.angry = damp(this.angry, g.mark === '!' ? 1 : g.mark === '?' ? 0.4 : 0, 8, dt);

    // What the right hand is up to
    const f = this.phase, TAU = Math.PI * 2, swing = Math.cos(TAU * f), sit = ease(g.sit), goal = { reach: null, blend: 0 };
    let tool = this.armed > 0.3 ? 'slipper' : null, fly = null;
    if (hold) { const p = local(hold.p); goal.reach = V(p.x, p.y + 0.19 + 0.004 * Math.sin(t * 50) * (hold.shake ?? 0), p.z); goal.blend = 1; tool = 'cup'; } else if (a) {
      const p = local(a.p), left = a.wind - a.t, n = V(a.n.x, a.n.y, a.n.z).applyAxisAngle(UP, -g.yaw);
      if (a.kind === 'spray') { const d = p.clone().sub(V(-0.18, 1.38, 0)).normalize(); goal.reach = V(-0.18, 1.38, 0).addScaledVector(d, 0.5); goal.blend = ease(clamp(a.t / 0.35, 0, 1)); tool = 'can'; } else {
        const back = a.kind === 'cup' ? 0.24 : 0.17, hit = a.kind === 'cup' ? p.clone().add(V(0, 0.19, 0)) : p.clone().addScaledVector(n, 0.055).addScaledVector(V(p.x, 0, p.z).normalize(), n.y > 0.5 ? -back : 0).add(V(0, n.y > 0.5 ? 0 : -back * 0.6, 0));
        const high = V(-0.27, a.kind === 'cup' ? 1.5 : 1.86, a.kind === 'cup' ? 0.35 : 0.02), throwing = a.kind === 'throw', from = throwing ? 0.42 : a.kind === 'cup' ? 0.34 : 0.24, s = clamp(1 - left / from, 0, 1);
        const raised = ease(clamp(a.t / (a.wind * 0.45), 0, 1));
        if (throwing) { goal.reach = high.clone().lerp(V(-0.2, 1.45, 0.5), ease(clamp(s * 3, 0, 1))); goal.blend = raised; if (s > 0.3) { fly = clamp((s - 0.3) / 0.7, 0, 1); this.target = { p, n }; } } else { goal.reach = high.lerp(hit, s * s); goal.blend = raised; goal.low = Math.max(0.45 * raised * smoothstep(1.2 - p.y, 0, 1), s); }
        if (a.kind === 'cup') tool = 'cup';
      }
    }
    if (g.stagger > 0) tool = null;

    // Trunk: height of the hips and how far it bends, deep enough for the arm to reach
    const stagger = clamp(g.stagger / 0.5, 0, 1), crouch = ease(g.crouch);
    let want = 0;
    if (goal.reach && (goal.low || hold)) { const low = goal.low ?? 1; for (want = 0; want < 1; want += 0.05) { const [hy, pitch] = bendDown(want); if (V(-B.shoulder[0], hy + Math.cos(pitch) * 0.5, Math.sin(pitch) * 0.5 - want * 0.1).distanceTo(goal.reach) < ARM * 0.96) break; } want *= low; }
    this.stoop = damp(this.stoop, want, want > this.stoop ? (a ? 34 : 16) : 7, dt);
    const [low, lean] = bendDown(this.stoop), bob = (0.02 + 0.02 * run) * go * Math.cos(2 * TAU * (f - 0.3)) - 0.015 * go;
    let hipY = low + bob + 0.004 * Math.sin(t * 1.7); hipY = lerp(hipY, 0.5, sit); hipY = lerp(hipY, 0.4, crouch);
    const pitch = lerp(lerp(lean + 0.03 * go + 0.16 * run, 0.06, sit), 0.72, crouch) - 0.25 * stagger, hip = V(0.012 * Math.sin(TAU * f) * go, hipY, -this.stoop * 0.1 - 0.06 * crouch);
    const look = clamp(wrap(g.gaze.yaw - g.yaw), -1.45, 1.45), twist = look * 0.3 + (goal.reach && !hold ? -0.18 * goal.blend : 0) + 0.12 * swing * go;
    const pose = {}, set = (n, p, q, s = 1) => { pose[n] = [p, q, s]; };
    const hipQ = Q(pitch * 0.55, -0.1 * swing * go, 0.035 * Math.sin(TAU * f) * go), spineQ = Q(pitch * 0.8, twist * 0.5, 0), chestQ = Q(pitch, twist, 0.05 * Math.sin(t * 14) * stagger), add = (p, q, x, y, z) => V(x, y, z).applyQuaternion(q).add(p);
    set('hip', hip, hipQ); const spine = add(hip, hipQ, 0, B.spine, 0), chest = add(spine, spineQ, 0, B.chest, 0); set('spine', spine, spineQ); set('chest', chest, chestQ);
    const headQ = Q(-g.gaze.pitch * 0.85 + 0.05 * Math.sin(t * 13) * stagger, look * 0.95, 0), neckQ = chestQ.clone().slerp(headQ, 0.5), neck = add(chest, chestQ, 0, B.neck, -0.01), head = add(neck, neckQ, 0, B.head, 0.022);
    set('neck', neck, neckQ); set('head', head, headQ);
    for (const [n, s] of SIDE) set('brow' + n, add(head, headQ, s * 0.037, 0.148 + 0.007 * (this.angry < 0.5 ? this.angry : 0) - 0.009 * Math.max(0, this.angry - 0.5) + 0.012 * stagger, 0.099), headQ.clone().multiply(Q(0, 0, s * 0.42 * Math.max(0, this.angry * 1.6 - 0.6) - s * 0.3 * stagger)));
    const shout = Math.max(stagger, this.angry > 0.8 ? 0.35 + 0.35 * Math.max(0, Math.sin(t * 9)) : 0); set('mouth', add(head, headQ, 0, 0.042, 0.1), headQ, 1 + shout * 2.2);

    // Legs
    SIDE.forEach(([n, s], i) => {
      const j = add(hip, hipQ, s * B.hipX, -0.01, 0), st = step(f + (i ? 0.5 : 0), stride, run), wide = 0.01 + 0.07 * this.stoop + 0.05 * crouch;
      const foot = V(s * (B.hipX + wide), B.ankle + st[1] * go, st[0] * go + 0.02 * (1 - go) * s + (i ? -0.22 : 0.24) * Math.max(this.stoop * (1 - go), crouch)); let q = Q(st[2] * go, s * 0.12, 0);
      if (crouch > 0.01 && i) { foot.y += 0.03 * crouch; q = Q(0.7 * crouch, s * 0.1, 0); }
      if (sit > 0.001) { foot.lerp(V(s * 0.13, B.ankle, 0.4), sit); }
      if (stagger > 0 && i) { foot.y += 0.16 * stagger * Math.abs(Math.sin(t * 9)); foot.z += 0.08 * stagger; }
      const [k, e] = bend(j, foot, B.leg, V(s * 0.12, 0, 1)); set('thigh' + n, j, frame(j, k, FRONT)); set('shin' + n, k, frame(k, e, FRONT)); set('foot' + n, e, q);
      set('slip' + n, e.clone().sub(V(0, B.ankle, 0).applyQuaternion(q)), q);
    });

    // Arms
    let hand = null;
    SIDE.forEach(([n, s], i) => {
      const sh = add(chest, chestQ, s * B.shoulder[0], B.shoulder[1], 0), a0 = i ? swing : -swing;
      let to = sh.clone().add(V(s * (0.07 - 0.02 * run), lerp(-0.5, -0.3, run) * 1, 0.03 + lerp(0.14, 0.3, run) * a0 * go + 0.1 * run).applyQuaternion(Q(pitch * 0.4, 0, 0))), pole = V(s * 0.35, -0.2, -1);
      if (sit > 0.01) to.lerp(V(s * 0.13 + 0.006 * Math.sin(t * 11 + i * 2), 0.79 + 0.006 * Math.sin(t * 17 + i), 0.44), sit);
      if (i && this.armed > 0.01 && !goal.reach) to.lerp(V(-0.3, 1.25 + 0.03 * Math.sin(t * 8) + 0.1 * run, 0.24), this.armed * 0.9);
      if (!i && g.phone && g.wait > 0 && g.state === 'patrol') this.up = damp(this.up, 1, 6, dt); else if (!i) this.up = damp(this.up, 0, 8, dt);
      if (!i && this.up > 0.01) to.lerp(V(0.07, 1.2, 0.3), ease(this.up));
      if (!i && (this.stoop > 0.2 || crouch > 0.1)) to.lerp(add(pose.shinL[0], pose.shinL[1], 0, -0.02, 0.07), Math.max(smoothstep(this.stoop, 0.2, 0.6), crouch));
      if (i && crouch > 0.1 && !goal.reach) to.lerp(V(-0.2, 0.08, 0.45), crouch);
      if (i && goal.reach) { to.lerp(goal.reach, goal.blend); pole = V(-0.8, hold || goal.low > 0.6 ? 0.3 : -0.3, -0.5); }
      if (stagger > 0) { to.lerp(V(s * (0.52 + 0.05 * Math.sin(t * 15 + i)), 1.5 + 0.16 * Math.sin(t * 13 + i * 2), 0.1), stagger); pole = V(s * 0.3, -1, -0.5); }
      const k = 1 - Math.exp(-(goal.blend && i ? 60 : 18) * dt); if (this.fresh) this.hands[i].copy(to); else this.hands[i].lerp(to, k); to = this.hands[i];
      const [e, w] = bend(sh, to, B.arm, pole), upper = frame(sh, e, FRONT), fore = frame(e, w, FRONT);
      set('upper' + n, sh, upper); set('fore' + n, e, fore);
      let q = fore;
      if (sit > 0.5) q = frame(w, w.clone().add(V(-s * 0.1, -0.15, 1)), V(-s, 0, 0)); else if (!i && this.up > 0.3) q = fore.clone().slerp(frame(w, w.clone().add(V(-0.3, 1, 0.2)), V(1, 0, 0)), this.up);
      else if (i && tool === 'cup') q = frame(w, w.clone().add(V(0.15, -1, 0.1)), FRONT);
      set('hand' + n, w, q); if (i) hand = [w, q];
      if (!i) set('phone', add(w, q, -0.03, 0.09, 0.0), q.clone().multiply(Q(0, Math.PI / 2, 0)), this.up > 0.4 ? 1 : 0.001);
    });
    this.fresh = false;

    // The right slipper is on the foot, in the hand, or on its way
    if (fly !== null) { const from = hand[0], { p, n } = this.target, at = from.clone().lerp(p.clone().addScaledVector(n, 0.012), fly); at.y += Math.sin(Math.PI * fly) * 0.18; const q1 = onto(n, V(p.x, 0, p.z)); set('slipR', at, q1.multiply(Q((1 - fly) * 11, 0, 0))); } else if (a?.kind === 'throw' && a.done) { const { p, n } = this.target; set('slipR', p.clone().addScaledVector(n, 0.004), onto(n, V(p.x, 0, p.z))); } else if (tool === 'slipper') {
      // Held by the heel, the sole towards the floor when it comes down
      const s = a?.kind === 'slap' ? clamp(1 - (a.wind - a.t) / 0.24, 0, 1) : 0, rest = hand[1].clone().multiply(Q(-Math.PI / 2, 0, 0)).multiply(Q(0, 0, Math.PI / 2)); let q = rest, at = add(hand[0], hand[1], -0.02, 0.08, 0).add(V(0, 0, 0.09).applyQuaternion(rest));
      if (s > 0) { const n = V(a.n.x, a.n.y, a.n.z).applyAxisAngle(UP, -g.yaw), p = local(a.p); q = rest.clone().slerp(onto(n, V(p.x, 0, p.z)), s); at = at.lerp(p.addScaledVector(n, 0.004).sub(V(0, 0, 0.045).applyQuaternion(q)), s * s); }
      set('slipR', at, q);
    }
    for (const n of NAMES) { const [p, q, s] = pose[n], bone = b[n]; bone.position.copy(p); bone.quaternion.copy(q); if (n === 'mouth') bone.scale.set(1 + (s - 1) * 0.1, s, 1); else bone.scale.setScalar(s); }
    this.tool = tool; this.held.copy(hand[0]).add(V(0, 0.08, 0).applyQuaternion(hand[1])).applyMatrix4(o.matrixWorld); this.grip = hand[1].clone().premultiply(o.quaternion);
    return this.held;
  }

  // Top of the head, for the mark above it
  top(out) { return out.copy(this.bones.head.position).applyMatrix4(this.object.matrixWorld).add(V(0, 0.34, 0)); }
}

const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
const bendDown = (k) => [lerp(0.93, 0.44, k), lerp(0.02, 1.42, Math.min(1, k * 1.15))]; // [height of the hips, pitch of the chest]
function onto(n, ahead) { const z = ahead.clone().addScaledVector(n, -ahead.dot(n)); if (z.lengthSq() < 1e-4) z.copy(UP).addScaledVector(n, -UP.dot(n)); z.normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(n.clone().cross(z), n, z)); }
// A foot that stands moves back exactly as fast as the body moves on
function step(s, stride, run) {
  s = ((s % 1) + 1) % 1; const share = lerp(0.6, 0.42, run), half = (stride * share) / 2;
  if (s < share) { const k = s / share; return [lerp(half, -half, k), 0.0 + 0.05 * Math.max(0, k - 0.7) / 0.3, -0.25 * (1 - Math.min(1, k * 5)) + 0.5 * Math.max(0, (k - 0.65) / 0.35)]; }
  const k = (s - share) / (1 - share); return [lerp(-half, half, ease(k)), 0.05 * (1 - k) + Math.sin(Math.PI * k) * lerp(0.07, 0.17, run), lerp(0.5, -0.25, k) + 0.4 * run * Math.sin(Math.PI * k)];
}
