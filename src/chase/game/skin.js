import { Quaternion, Vector3 } from 'three';
import { nameOf } from './rig.js';

// The outside of a person, for the roach that crawls on them: a tube round every bone whose radius is measured on the
// model, clothes included. A place on it stays where it is on the body, whatever the body does.
// kind: what a place on it is for the rules, see RIDE in rules.js; side: 0 left, 1 right, -1 neither
const ROUND = 24, CAP = 4, LONG = 10, ROWS = 2 * CAP + LONG + 1; // directions round the bone; rows over each end of it and along it
const GRAIN = 0.01; // m between the samples
const FOLD = 0.012; // m below the outermost layer that still counts
const SHARE = 0.3; // of its weight a triangle has to have from a bone to belong to it
const INSIDE = -0.002; // m: no deeper in another limb than this, and a bit more with every try, for the folds at the joints
const QUARTER = Math.PI / 2;

function limbs(at) {
  const v = (x, y, z = 0) => new Vector3(x, y, z), to = (a, b) => at[b].clone().sub(at[a]);
  const list = [
    { kind: 'trunk', side: -1, bone: 'hips', bones: ['hips', 'spine'], from: v(0, -0.03), to: to('hips', 'chest') },
    { kind: 'trunk', side: -1, bone: 'chest', bones: ['chest', 'shoulderL', 'shoulderR'], from: v(0, 0), to: v(0, 0.17) },
    { kind: 'neck', side: -1, bone: 'neck', bones: ['neck'], from: v(0, 0), to: to('neck', 'head') },
    { kind: 'head', side: -1, bone: 'head', bones: ['head', 'eyeL', 'eyeR'], from: v(0.01, 0.05), to: v(0.01, 0.12) },
  ];
  ['L', 'R'].forEach((s, side) => {
    const tips = to(`foreArm${s}`, `hand${s}`).normalize().multiplyScalar(0.13);
    list.push(
      { kind: 'arm', side, bone: `upperArm${s}`, bones: [`upperArm${s}`], from: v(0, 0), to: to(`upperArm${s}`, `foreArm${s}`) },
      { kind: 'arm', side, bone: `foreArm${s}`, bones: [`foreArm${s}`], from: v(0, 0), to: to(`foreArm${s}`, `hand${s}`) },
      { kind: 'arm', side, bone: `hand${s}`, bones: [`hand${s}`], from: tips.clone().multiplyScalar(0.1), to: tips },
      { kind: 'thigh', side, bone: `thigh${s}`, bones: [`thigh${s}`], from: v(0, 0), to: to(`thigh${s}`, `shin${s}`) },
      { kind: 'shin', side, bone: `shin${s}`, bones: [`shin${s}`], from: v(0, 0), to: to(`shin${s}`, `foot${s}`) },
      { kind: 'shin', side, bone: `foot${s}`, bones: [`foot${s}`], from: v(-0.02, -0.055), to: v(0.13, -0.06) },
    );
  });
  for (const limb of list) {
    limb.axis = limb.to.clone().sub(limb.from); limb.length = limb.axis.length(); limb.axis.divideScalar(limb.length);
    limb.front = Math.abs(limb.axis.x) > 0.8 ? v(0, 1) : v(1, 0); limb.front.addScaledVector(limb.axis, -limb.front.dot(limb.axis)).normalize();
    limb.aside = new Vector3().crossVectors(limb.axis, limb.front);
    limb.next = list.findIndex((l) => l.bone === limb.bone.replace(/^(upperArm|foreArm|hand|thigh|shin|foot)/, (name) => ({ upperArm: 'chest', foreArm: 'upperArm', hand: 'foreArm', thigh: 'hips', shin: 'thigh', foot: 'shin' })[name]).replace(/^(chest|hips)[LR]$/, '$1'));
  }
  return list;
}

// From a model as it was loaded: the limbs, each with the distance from its bone to the skin in every direction
export function measureSkin(root) {
  root.updateMatrixWorld(true);
  const mesh = root.getObjectByProperty('isSkinnedMesh', true), { position, skinIndex, skinWeight } = mesh.geometry.attributes, { index } = mesh.geometry, { bones } = mesh.skeleton;
  const at = {}; for (const b of bones) at[nameOf(b)] = b.getWorldPosition(new Vector3());
  const list = limbs(at), of = bones.map((b) => list.findIndex((l) => l.bones.includes(nameOf(b))));
  const points = Array.from({ length: position.count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)), found = list.map(() => Array.from({ length: ROWS * ROUND }, () => []));
  const weight = new Float64Array(list.length), local = new Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => index.getX(t + k)); weight.fill(0);
    for (const i of [a, b, c]) for (let k = 0; k < 4; k++) { const l = of[skinIndex.getComponent(i, k)]; if (l >= 0) weight[l] += skinWeight.getComponent(i, k) / 3; }
    const [A, B, C] = [points[a], points[b], points[c]], n = Math.max(1, Math.ceil(Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)) / GRAIN));
    list.forEach((limb, l) => {
      if (weight[l] < SHARE) return;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        local.copy(A).multiplyScalar(1 - (i + j) / n).addScaledVector(B, i / n).addScaledVector(C, j / n).sub(at[limb.bone]);
        const o = locate(limb, local, 1, PLACE), [row, turn] = grid(limb, o.t, o.dir);
        found[l][Math.round(row) * ROUND + (Math.round(turn) % ROUND)].push(o.distance);
      }
    });
  }
  list.forEach((limb, l) => { limb.radius = fill(found[l].map((d) => { if (!d.length) return NaN; const top = Math.max(...d) - FOLD, outer = d.filter((x) => x >= top); return outer.reduce((s, x) => s + x, 0) / outer.length; }), limb.kind === 'trunk' ? 2 : 1.4); });
  return list;
}

// Where the model has nothing, another limb begins: from the neighbours round the bone, or else a bit less than the row before
// most: times the middle of a row; what is further out belongs to another limb
function fill(radius, most) {
  const row = (r) => radius.slice(r * ROUND, (r + 1) * ROUND), rows = Array.from({ length: ROWS }, (_, r) => row(r)), known = (r) => r.filter((x) => !Number.isNaN(x));
  const middle = (ROWS - 1) / 2, order = [...rows.keys()].sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  for (const r of order) {
    const all = known(rows[r]).sort((a, b) => a - b), middling = all[all.length >> 1]; rows[r] = rows[r].map((x) => (x > most * middling ? NaN : x));
    const have = known(rows[r]), inner = rows[r + Math.sign(middle - r)] ?? rows[r], edge = r < CAP || r > CAP + LONG;
    if (have.length < ROUND / 3) { rows[r] = rows[r].map((x, i) => (Number.isNaN(x) ? (Number.isNaN(inner[i]) ? 0.05 : inner[i] * (edge ? 0.88 : 1)) : x)); continue; }
    rows[r] = rows[r].map((x, i, all) => {
      if (!Number.isNaN(x)) return x;
      let [a, b] = [1, 1]; while (Number.isNaN(all[(i + a) % ROUND])) a++; while (Number.isNaN(all[(i - b + ROUND) % ROUND])) b++;
      return (all[(i + a) % ROUND] * b + all[(i - b + ROUND) % ROUND] * a) / (a + b);
    });
  }
  // At the very ends all directions meet
  for (const r of [0, ROWS - 1]) rows[r].fill(rows[r].reduce((s, x) => s + x, 0) / ROUND);
  return Float32Array.from(rows.flatMap((now, r) => now.map((x, i) => 0.5 * x + 0.125 * (now[(i + 1) % ROUND] + now[(i - 1 + ROUND) % ROUND] + rows[Math.max(0, r - 1)][i] + rows[Math.min(ROWS - 1, r + 1)][i]))));
}

// The nearest place on the bone, 0..1 along it, the direction away from it, and how far that is. p: from the joint, in the axes of the rest pose
function locate(limb, p, size, out) {
  out.t = Math.min(1, Math.max(0, V.copy(p).addScaledVector(limb.from, -size).dot(limb.axis) / (limb.length * size)));
  out.dir.copy(p).addScaledVector(limb.from, -size).addScaledVector(limb.axis, -out.t * limb.length * size);
  out.distance = out.dir.length(); if (out.distance < 1e-6) out.dir.copy(limb.front); else out.dir.divideScalar(out.distance);
  return out;
}

const smooth = (v, from, to) => { const x = Math.min(1, Math.max(0, (v - from) / (to - from))); return x * x * (3 - 2 * x); };
const GRID = [0, 0];
function grid(limb, t, dir) {
  const tip = Math.min(1, Math.max(-1, dir.dot(limb.axis))), turn = Math.atan2(dir.dot(limb.aside), dir.dot(limb.front)) / (2 * Math.PI);
  GRID[0] = t <= 0 ? CAP * (1 - Math.asin(Math.max(0, -tip)) / QUARTER) : t >= 1 ? CAP + LONG + (CAP * Math.asin(Math.max(0, tip))) / QUARTER : CAP + LONG * t;
  GRID[1] = (turn - Math.floor(turn)) * ROUND;
  return GRID;
}

function read({ radius }, row, turn) {
  row = Math.min(ROWS - 1, Math.max(0, row)); turn = ((turn % ROUND) + ROUND) % ROUND;
  const r = Math.min(ROWS - 2, Math.floor(row)), i = Math.floor(turn) % ROUND, j = (i + 1) % ROUND, a = row - r, b = turn - Math.floor(turn);
  return (1 - a) * ((1 - b) * radius[r * ROUND + i] + b * radius[r * ROUND + j]) + a * ((1 - b) * radius[(r + 1) * ROUND + i] + b * radius[(r + 1) * ROUND + j]);
}

// A point of the surface by row and direction, in the axes of the limb
function point(limb, row, turn, out) {
  const t = Math.min(1, Math.max(0, (row - CAP) / LONG)), tip = row < CAP ? -(1 - row / CAP) * QUARTER : row > CAP + LONG ? ((row - CAP - LONG) / CAP) * QUARTER : 0, angle = (turn / ROUND) * 2 * Math.PI, r = read(limb, row, turn), c = Math.cos(tip) * r;
  return out.copy(limb.from).addScaledVector(limb.axis, t * limb.length + Math.sin(tip) * r).addScaledVector(limb.front, Math.cos(angle) * c).addScaledVector(limb.aside, Math.sin(angle) * c);
}

// Away from the surface, over about the width of the roach
function slope(limb, t, dir, out) {
  const [row, turn] = grid(limb, t, dir), low = Math.max(0.15, row - 0.7), high = Math.min(ROWS - 1.15, row + 0.7);
  point(limb, high, turn, A).sub(point(limb, low, turn, B)); point(limb, row, turn + 1, C).sub(point(limb, row, turn - 1, B));
  out.crossVectors(C, A); if (out.lengthSq() < 1e-14) return out.copy(dir);
  out.normalize(); return out.dot(dir) < 0 ? out.negate() : out;
}

// A place on a person. spot, normal: in the world, as of the last settle() or place()
export const place = () => ({ limb: null, t: 0, dir: new Vector3(), spot: new Vector3(), normal: new Vector3() });

export class Skin {
  // person: see person.js; limbs: what measureSkin() gives for the model
  constructor(person, list) {
    this.person = person;
    this.limbs = list.map((limb) => ({ ...limb, joint: person.rig[limb.bone] }));
  }

  local(limb, p, out) { return this.person.toSelf(p, out).sub(limb.joint.at).applyQuaternion(Q.copy(limb.joint.turn).conjugate()); }

  // How the limb is turned in the world
  turn(limb, out) { return out.setFromAxisAngle(UP, this.person.yaw).multiply(limb.joint.turn); }

  // From p on an arm or a leg towards the body: to the far end of the next limb
  home(limb, p, out) {
    const next = this.limbs[limb.next], trunk = next.kind === 'trunk';
    return this.person.toWorld(out.copy(trunk ? next.to : next.from).multiplyScalar(this.person.size).applyQuaternion(next.joint.turn).add(next.joint.at), out).sub(p).normalize();
  }

  // The way from a place to the shoulders, not yet along the surface: on an arm or a leg towards the body, on the trunk up.
  // Round what has no way on: the hollow of a bent knee, where the underside of the thigh begins, and the armpit
  lead({ limb, t, dir, spot, normal }, out) {
    const { kind, bone, joint } = limb;
    if (kind === 'trunk') {
      const aside = dir.dot(limb.aside), front = dir.dot(limb.front), high = bone === 'chest' ? 1 : smooth(t, 0.35, 0.9);
      return out.copy(limb.front).multiplyScalar((front < 0 ? -1 : 1) * 1.6 * high * smooth(Math.abs(aside), 0.55, 0.95)).applyQuaternion(this.turn(limb, Q)).add(UP);
    }
    if (kind === 'neck' || kind === 'head') return out.copy(UP);
    if (bone.startsWith('foot')) return this.person.toWorld(V.copy(joint.at), out).sub(spot).normalize().addScaledVector(UP, 0.5);
    out.copy(limb.axis).negate().applyQuaternion(this.turn(limb, Q));
    if (!bone.startsWith('shin')) return out.addScaledVector(UP, 0.8);
    this.home(limb, this.person.toWorld(V.copy(joint.at), V), A); A.addScaledVector(out, -A.dot(out)); // to the side of the thigh, as far as the knee is bent
    const behind = normal.dot(A), top = smooth(normal.y, 0.3, 0.7);
    return out.addScaledVector(UP, 0.4).multiplyScalar(1 - 0.8 * top).addScaledVector(A, smooth(t, 0.75, 0.25) * (1.2 * Math.max(top, smooth(behind, 0.2, -0.3)) - 1.5 * (1 - top) * smooth(behind, 0.1, 0.6)));
  }

  // Where a place is now that the body has moved
  place(at) {
    const { limb, t, dir, spot, normal } = at, { size } = this.person, [row, turn] = grid(limb, t, dir);
    spot.copy(limb.from).addScaledVector(limb.axis, t * limb.length).addScaledVector(dir, read(limb, row, turn)).multiplyScalar(size);
    this.person.toWorld(spot.applyQuaternion(limb.joint.turn).add(limb.joint.at), spot);
    slope(limb, t, dir, normal).applyQuaternion(this.turn(limb, Q)).normalize();
    return at;
  }

  // m from p to the surface of a limb, < 0 inside; PLACE: where on it
  depth(limb, p) { const { size } = this.person, o = locate(limb, this.local(limb, p, L), size, PLACE), [row, turn] = grid(limb, o.t, o.dir); return o.distance - read(limb, row, turn) * size; }

  // The place on the surface next to p, which is on `limb` if it is not inside another one. False if there is none that is free
  settle(p, limb, out) {
    const spot = S.copy(p);
    if (!limb) { let best = Infinity; for (const l of this.limbs) { const d = this.depth(l, spot); if (d < best) [best, limb] = [d, l]; } }
    for (let round = 0; round < 7; round++) {
      this.depth(limb, spot); out.limb = limb; out.t = PLACE.t; out.dir.copy(PLACE.dir);
      spot.copy(this.place(out).spot);
      let deepest = INSIDE * (1 + 0.7 * round), by = null;
      for (const l of this.limbs) if (l !== limb) { const d = this.depth(l, spot); if (d < deepest) [deepest, by] = [d, l]; }
      if (!by) return true;
      limb = by;
    }
    return false;
  }
}

const UP = new Vector3(0, 1, 0), Q = new Quaternion(), PLACE = { t: 0, dir: new Vector3(), distance: 0 };
const [V, A, B, C, L, S] = Array.from({ length: 6 }, () => new Vector3());
