import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

// Proportions and joints of the rider. The build (scripts/rider) and the animation share this file, so a pose means
// the same to both. One unit is about the height of the rider; y is up from the ground it stands on, z is ahead.
export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const Q = (x = 0, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const { lerp } = MathUtils;

export const D = {
  height: 0.98, head: [0.072, 0.086, 0.086], chest: 0.108, waist: 0.07, hipY: 0.518, spine: 0.19, neck: 0.088, headUp: 0.066,
  shoulder: 0.122, hip: 0.056, leg: [0.242, 0.236], arm: [0.158, 0.146], foot: 0.046, hand: 0.036,
  wingCase: 0.47, wing: 0.5, antenna: 0.5, reel: [0.118, -0.013, -0.012], muzzle: [0.0149, 0.0405, 0.0511],
};
export const LEG = D.leg[0] + D.leg[1], ARM = D.arm[0] + D.arm[1], SIDES = [1, -1]; // the left side comes first: +x
export const KNUCKLE = [0.9, 1.34]; // where the fingers fold, in palm lengths

// The antennae, which trail behind: points in the frame of the head
const bezier = (p, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return V().addScaledVector(p[0], u * u * u).addScaledVector(p[1], 3 * u * u * t).addScaledVector(p[2], 3 * u * t * t).addScaledVector(p[3], t * t * t); });
const A = D.antenna;
export const CHAINS = {
  antennaL: { on: 'head', points: antenna(1) }, antennaR: { on: 'head', points: antenna(-1) },
};
function antenna(s) {
  const a = V(s * 0.0207, 0.0414, 0.0682), at = (x, y, z) => a.clone().add(V(s * x, y, z).multiplyScalar(A));
  return bezier([a, at(0.1, 0.42, 0.2), at(0.26, 0.84, 0.06), at(0.52, 0.66, -0.44)], 8);
}

const limb = (s) => ['thigh', 'knee', 'shin', 'foot', 'upper', 'elbow', 'fore', 'hand', 'finger', 'tip', 'thumb', 'reel', 'case', 'wing', 'jaw'].map((n) => n + (s > 0 ? 'L' : 'R'));
export const BONES = ['hip', 'spine', 'chest', 'neck', 'head', ...limb(1), ...limb(-1), ...Object.entries(CHAINS).flatMap(([n, c]) => c.points.slice(1).map((_, i) => n + i))];

// y along a → b, z towards `front`
const M = new Matrix4();
export function frame(a, b, front) {
  const y = b.clone().sub(a).normalize(), x = y.clone().cross(front);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  return new Quaternion().setFromRotationMatrix(M.makeBasis(x, y, x.clone().cross(y)));
}
// Two bones from a towards a target, bent towards the pole: [joint, end]
export function bend(a, target, [l1, l2], pole) {
  const n = target.clone().sub(a), L = MathUtils.clamp(n.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.995);
  n.normalize();
  const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = pole.clone().addScaledVector(n, -pole.dot(n)).normalize();
  return [a.clone().addScaledVector(n, x).addScaledVector(side, h), a.clone().addScaledVector(n, L)];
}
const on = (b, x, y, z) => V(x, y, z).applyQuaternion(b.q).add(b.p);

/* A pose as written in poses.js, turned into one that can be mixed with others.
   hip: [x, y, z], x and z in leg lengths, y as a share of the standing height; hipR, chestR, headR: Euler angles
   feet: p = from the ground below the hip, or rel = from the hip joint in the frame of the hips, in leg lengths; r = Euler
   hands: v = from the shoulder in the frame of the chest, in arm lengths; with w, from the root in leg lengths;
          palm = where the palm faces, point = where the fingers point (else on from the forearm), or flat = where the fingers point on the ground; curl 0 (open) to 1 (fist) */
export function resolve(pose) {
  const hip = V(pose.hip[0] * LEG, pose.hip[1] * D.hipY, pose.hip[2] * LEG), hipQ = Q(...pose.hipR), chestQ = Q(...pose.chestR), headQ = Q(...pose.headR);
  const c = { hip, hipQ, chestQ, headQ, stretch: pose.stretch ?? 1, wings: pose.wings ?? 0, cape: pose.cape ?? 0, flutter: pose.flutter ?? 0, jaw: pose.jaw ?? 0 };
  const t = trunk(c), back = t.chest.q.clone().invert();
  c.feet = SIDES.map((s, i) => {
    const f = pose.feet[i], r = Q(...(f.r ?? [0, 0, 0])), pole = V(...(f.pole ?? [s * 0.18, 0, 1]));
    if (f.rel) return { p: on(t.hip, s * D.hip + f.rel[0] * LEG, -0.02 + f.rel[1] * LEG, f.rel[2] * LEG), q: hipQ.clone().multiply(r), pole: pole.applyQuaternion(hipQ) };
    return { p: V(f.p[0] * LEG + s * D.hip, f.p[1] * LEG + D.foot * 1.02, f.p[2] * LEG), q: r, pole };
  });
  c.hands = SIDES.map((s, i) => {
    const h = pose.hands[i], pole = V(...(h.pole ?? [s * 0.5, -0.4, -1])), local = (a) => (h.w ? V(...a).applyQuaternion(back) : V(...a));
    const p = h.w ? V(h.v[0] * LEG, h.v[1] * LEG + 0.02, h.v[2] * LEG).sub(on(t.chest, s * D.shoulder, D.chest * 0.42, 0)).applyQuaternion(back) : V(...h.v).multiplyScalar(ARM);
    if (h.w) pole.applyQuaternion(back);
    const [el, w] = bend(V(), p, D.arm, pole);
    const q = h.flat ? back.clone().multiply(frame(V(), V(...h.flat), V(0, 1, 0))) : frame(...(h.point ? [V(), local(h.point)] : [el, w]), h.palm ? local(h.palm).negate() : pole.clone().negate());
    return { p, q, pole, curl: h.curl ?? 1 };
  });
  return c;
}

const VECTORS = (c) => [c.hip, ...c.feet.flatMap((f) => [f.p, f.pole]), ...c.hands.flatMap((h) => [h.p, h.pole])];
const TURNS = (c) => [c.hipQ, c.chestQ, c.headQ, ...c.feet.map((f) => f.q), ...c.hands.map((h) => h.q)];
// list: [[resolved pose, weight], ...]
export function mix(list) {
  const sum = list.reduce((a, [, w]) => a + w, 0), first = list[0][0];
  const out = { ...first, feet: SIDES.map(() => ({ p: V(), q: new Quaternion(), pole: V() })), hands: SIDES.map(() => ({ p: V(), q: new Quaternion(), pole: V(), curl: 0 })), hip: V(), hipQ: new Quaternion(), chestQ: new Quaternion(), headQ: new Quaternion() };
  const v = VECTORS(out), q = TURNS(out), q0 = TURNS(first);
  for (const a of q) a.set(0, 0, 0, 0);
  for (const k of ['stretch', 'wings', 'cape', 'flutter', 'jaw']) out[k] = 0;
  for (const [c, weight] of list) {
    const w = weight / sum;
    VECTORS(c).forEach((a, i) => v[i].addScaledVector(a, w));
    TURNS(c).forEach((a, i) => { const k = a.dot(q0[i]) < 0 ? -w : w, b = q[i]; b.set(b.x + a.x * k, b.y + a.y * k, b.z + a.z * k, b.w + a.w * k); });
    for (const k of ['stretch', 'wings', 'cape', 'flutter', 'jaw']) out[k] += c[k] * w;
    out.hands.forEach((h, i) => { h.curl += c.hands[i].curl * w; });
  }
  for (const a of q) a.normalize();
  return out;
}

function trunk(c) {
  const hipQ = c.hipQ, chestQ = hipQ.clone().multiply(c.chestQ), half = D.spine * 0.5 * c.stretch, part = (t) => hipQ.clone().slerp(chestQ, t);
  const hip = { p: c.hip, q: hipQ }, spine = { p: V(0, half, 0).applyQuaternion(part(0.2)).add(c.hip), q: part(0.5) };
  const chest = { p: V(0, half, 0).applyQuaternion(part(0.8)).add(spine.p), q: chestQ }, headQ = chestQ.clone().multiply(c.headQ);
  const neck = { p: on(chest, 0, D.neck * c.stretch, -0.005), q: chestQ.clone().slerp(headQ, 0.5) };
  return { hip, spine, chest, neck, head: { p: V(0, D.headUp, D.head[2] * 0.16).applyQuaternion(headQ).add(neck.p), q: headQ } };
}

// Where every bone goes, apart from the chains: { name: { p, q } }
// beat: of the wings; reel: how far the two reels are turned on their axles, to point the muzzle along the line
export function solve(c, { beat = 0, reel = [0, 0] } = {}) {
  const b = trunk(c), { hip, chest, head } = b, C = D.chest;
  SIDES.forEach((s, i) => {
    const n = s > 0 ? 'L' : 'R', f = c.feet[i], h = c.hands[i];
    const a = on(hip, s * D.hip, -0.02, 0), [k, e] = bend(a, f.p, D.leg, f.pole), thigh = frame(a, k, f.pole), shin = frame(k, e, f.pole);
    b['thigh' + n] = { p: a, q: thigh }; b['knee' + n] = { p: k, q: thigh.clone().slerp(shin, 0.5) }; b['shin' + n] = { p: k, q: shin }; b['foot' + n] = { p: e, q: f.q };

    const sh = on(chest, s * D.shoulder, C * 0.42, 0), pole = h.pole.clone().applyQuaternion(chest.q), front = pole.clone().negate();
    const [el, w] = bend(sh, h.p.clone().applyQuaternion(chest.q).add(sh), D.arm, pole), upper = frame(sh, el, front), fore = frame(el, w, front);
    const hand = { p: w, q: chest.q.clone().multiply(h.q) };
    b['upper' + n] = { p: sh, q: upper }; b['elbow' + n] = { p: el, q: upper.clone().slerp(fore, 0.5) }; b['fore' + n] = { p: el, q: fore }; b['hand' + n] = hand;
    const fold = (from, y, z, angle) => ({ p: V(0, y * D.hand, z * D.hand).applyQuaternion(from.q).add(from.p), q: from.q.clone().multiply(Q(angle)) });
    const finger = fold(hand, KNUCKLE[0], 0, -1.5 * h.curl);
    b['finger' + n] = finger; b['tip' + n] = fold(finger, KNUCKLE[1] - KNUCKLE[0], 0, -1.65 * h.curl);
    b['thumb' + n] = { p: V(s * 0.5 * D.hand, 0.3 * D.hand, -0.08 * D.hand).applyQuaternion(hand.q).add(hand.p), q: hand.q.clone().multiply(Q(-0.9 * h.curl, 0, s * 0.95 * h.curl)) };
    b['reel' + n] = { p: on(hip, s * D.reel[0], D.reel[1], D.reel[2]), q: hip.q.clone().multiply(Q(reel[i])) };

    // The cases stay under the cloak. The wings slip out below them: half open they point down and back, open to the sides
    const W = c.wings, half = MathUtils.smoothstep(W, 0, 0.5), wide = MathUtils.smoothstep(W, 0.5, 1);
    b['case' + n] = { p: on(chest, 0, C * 0.42, -C * 0.16), q: chest.q.clone().multiply(Q(0.13 + 0.06 * W + 0.4 * (c.flutter * 0.5 + c.cape), 0, s * (0.03 + 0.12 * W + 0.3 * c.flutter))) };
    b['wing' + n] = { p: on(chest, s * 0.03, -0.06 + 0.05 * wide, -0.105), q: chest.q.clone().multiply(Q(0.42 * half - 0.2 * wide, s * 0.3 * wide, s * (-1 + 0.38 * half + 0.95 * wide + beat))), s: MathUtils.smoothstep(W, 0.1, 0.45) };
    b['jaw' + n] = { p: on(head, s * 0.66 * D.head[0], -0.4 * D.head[1], 0.4 * D.head[2]), q: head.q.clone().multiply(Q(0, s * 0.3 * c.jaw, s * 0.45 * c.jaw)) };
  });
  return b;
}

// The pose the model is built in: limbs apart, so that the suit does not melt together
export const REST = resolve({
  hip: [0, 0.985, 0], hipR: [0, 0, 0], chestR: [0, 0, 0], headR: [0, 0, 0],
  feet: SIDES.map((s) => ({ p: [s * 0.14, 0, 0] })), hands: SIDES.map((s) => ({ v: [s * 0.7, -0.7, 0], pole: [s * 0.1, 0, -1], palm: [0, 0, 1], curl: 0 })),
});
