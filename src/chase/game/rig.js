import * as THREE from 'three';

// Poses a skinned character. All rotations are given in the character's own axes (x front, y up, z right) and
// relative to the rest pose, so nothing depends on how the exporter oriented the bones.
const STRAIGHT = 0.999; // part of a limb's length that is used at most

export const nameOf = (node) => (node.userData.name ?? node.name).replace(/\.\d+$/, '');

export class Rig {
  // model: clone of one character, not yet added to anything; sole: see measureSole
  constructor(model, sole) {
    this.sole = sole;
    this.bones = [];
    model.updateMatrixWorld(true);
    model.traverse((node) => {
      if (!node.isBone) return;
      const parent = this.bones.find((b) => b.node === node.parent) ?? null;
      const at = node.getWorldPosition(new THREE.Vector3());
      const bone = { node, parent, at, offset: at.clone(), rest: node.getWorldQuaternion(new THREE.Quaternion()), turn: new THREE.Quaternion(), world: new THREE.Quaternion() };
      if (parent) bone.offset.sub(parent.at);
      this.bones.push(bone);
      this[nameOf(node)] = bone;
    });
    const { parent } = this.hips.node;
    this.toArmature = parent.matrixWorld.clone().invert();
    this.armature = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    this.rest = { hips: this.hips.at.clone(), ankle: this.footL.at.y, shoulder: this.upperArmL.at.y - this.hips.at.y };
    this.arms = [limb(this.upperArmL, this.foreArmL, this.handL, -1), limb(this.upperArmR, this.foreArmR, this.handR, -1)];
    this.legs = [limb(this.thighL, this.shinL, this.footL, 1), limb(this.thighR, this.shinR, this.footR, 1)];
  }

  // Rotation of one bone; its parent has to be posed already
  turn(bone, q) {
    bone.turn.copy(q);
    return this.place(bone);
  }

  place(bone) {
    if (bone.parent) bone.at.copy(bone.offset).applyQuaternion(bone.parent.turn).add(bone.parent.at);
    return bone;
  }

  // Two-bone IK: the end joint goes to `target` or as near as it gets, the middle joint points towards `pole`
  reach({ upper, lower, end, fold, a, b }, target, pole) {
    this.place(upper);
    N.subVectors(target, upper.at);
    const d = THREE.MathUtils.clamp(N.length(), Math.abs(a - b) + 0.01, (a + b) * STRAIGHT);
    N.normalize();
    P.copy(pole).addScaledVector(N, -pole.dot(N)).normalize();
    const cos = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
    HINGE.crossVectors(N, P).multiplyScalar(fold);
    DIR.copy(N).multiplyScalar(cos).addScaledVector(P, Math.sqrt(1 - cos * cos));
    upper.turn.copy(frame(DIR, HINGE)).multiply(upper.unframe);
    this.place(lower);
    DIR.multiplyScalar(-a).addScaledVector(N, d).normalize();
    lower.turn.copy(frame(DIR, HINGE)).multiply(lower.unframe);
    this.place(end);
  }

  write() {
    this.hips.node.position.copy(this.hips.at).applyMatrix4(this.toArmature);
    for (const bone of this.bones) {
      bone.world.copy(bone.turn).multiply(bone.rest);
      bone.node.quaternion.copy(bone.parent ? Q.copy(bone.parent.world).conjugate() : this.armature).multiply(bone.world);
    }
  }

  // Ankle above a foothold: the sole rolls over the floor from heel to toe without slipping. pitch > 0 = toes up.
  // Returns [forward from the foothold, height]
  roll(pitch) {
    const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
    let low = Infinity;
    let forward = 0;
    for (const { x, y, ground } of this.sole) {
      const height = x * s + y * c;
      if (height < low) { low = height; forward = ground - (x * c - y * s); }
    }
    OUT[0] = forward;
    OUT[1] = -low;
    return OUT;
  }
}

const OUT = [0, 0];
const [N, P, DIR, HINGE, THIRD] = Array.from({ length: 5 }, () => new THREE.Vector3());
const Q = new THREE.Quaternion();
const F = new THREE.Quaternion();
const M = new THREE.Matrix4();

// Orientation with x along `dir` and y along `hinge` (made perpendicular)
function frame(dir, hinge) {
  THIRD.crossVectors(dir, hinge).normalize();
  return F.setFromRotationMatrix(M.makeBasis(dir, HINGE.crossVectors(THIRD, dir), THIRD));
}

// fold: knees bend backwards (1), elbows forwards (-1)
function limb(upper, lower, end, fold) {
  for (const [bone, next] of [[upper, lower], [lower, end]]) {
    bone.axis = next.offset.clone().normalize();
    bone.unframe = frame(bone.axis, HINGE.set(0, 0, 1)).clone().invert();
  }
  return { upper, lower, end, fold, a: lower.offset.length(), b: end.offset.length() };
}

// Side view of the left shoe's underside relative to the ankle: lower convex hull from heel to toe.
// `ground` is where each corner touches the floor when the shoe rolls over it.
export function measureSole(model) {
  const points = [];
  let ankle;
  model.updateMatrixWorld(true);
  model.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const bones = mesh.skeleton.bones;
    const foot = bones.findIndex((b) => nameOf(b) === 'footL');
    ankle = bones[foot].getWorldPosition(new THREE.Vector3());
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      let weight = 0;
      for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === foot) weight += skinWeight.getComponent(i, k);
      if (weight < 0.9) continue;
      const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).sub(ankle);
      points.push({ x: p.x, y: p.y });
    }
  });
  points.sort((p, q) => p.x - q.x || p.y - q.y);
  const hull = [];
  for (const p of points) {
    while (hull.length > 1 && cross(hull.at(-2), hull.at(-1), p) <= 1e-7) hull.pop();
    hull.push(p);
  }
  const flat = hull.reduce((m, p, i) => (p.y < hull[m].y ? i : m), 0);
  hull[flat].ground = hull[flat].x;
  const edge = (i) => Math.hypot(hull[i + 1].x - hull[i].x, hull[i + 1].y - hull[i].y);
  for (let i = flat + 1; i < hull.length; i++) hull[i].ground = hull[i - 1].ground + edge(i - 1);
  for (let i = flat - 1; i >= 0; i--) hull[i].ground = hull[i + 1].ground - edge(i);
  return hull;
}

const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

// ---------------- motion ----------------
// Critically damped, exact for any step
export function spring(s, goal, speed, dt) {
  const d = s.x - goal;
  const c = s.v + speed * d;
  const e = Math.exp(-speed * dt);
  s.x = goal + (d + c * dt) * e;
  s.v = (c - speed * (d + c * dt)) * e;
}

// Keeps up with a moving goal without lagging behind, but with the inertia of a body: sudden changes of its speed, and
// jumps (anything faster than `most`), are caught up with softly. s: { x, v, goal }
export function follow(s, goal, most, speed, dt) {
  const v = THREE.MathUtils.clamp((goal - s.goal) / dt, -most, most);
  OFF.x = s.x - goal + v * dt;
  OFF.v = s.v - v;
  spring(OFF, 0, speed, dt);
  s.goal = goal;
  s.x = goal + OFF.x;
  s.v = v + OFF.v;
}
const OFF = { x: 0, v: 0 };

// ---------------- directions ----------------
const E = new THREE.Euler();
// yaw to the left, then pitch upwards, then roll to the right
export const rotation = (yaw, pitch, roll, out) => out.setFromEuler(E.set(roll, yaw, pitch, 'YZX'));

// Axes x along `ahead`, y along `up` as far as that is at right angles to it
export function facing(ahead, up, out) {
  THIRD.crossVectors(ahead, up).normalize();
  N.copy(ahead).normalize();
  return out.setFromRotationMatrix(M.makeBasis(N, HINGE.crossVectors(THIRD, N), THIRD));
}

// Orientation of a hand: fingers along `fingers`, palm towards `palm`. side 0 = left. In the rest pose the arms hang down
const REST = [-1, 1].map((out) => facing(new THREE.Vector3(0.1, -0.98, 0.1 * out), new THREE.Vector3(0.12, 0, -out), new THREE.Quaternion()));
const UNREST = REST.map((q) => q.clone().invert());
export const handTurn = (side, fingers, palm, out) => facing(fingers, palm, out).multiply(UNREST[side]);
// A place at a hand, from the wrist: along the fingers, out of the palm, and to the left seen from the back of the hand
export const atHand = (side, along, away, aside = 0) => new THREE.Vector3(along, away, aside).applyQuaternion(REST[side]);
