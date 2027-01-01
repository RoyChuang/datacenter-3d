import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';

// Proportions and joints of the rider. The build (scripts/rider) and the animation share this file, so a pose means
// the same to both. One unit is about the height of the rider; y is up from the ground it stands on, z is ahead.
export const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
export const Q = (x = 0, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));
const { lerp } = MathUtils;

export const D = {
  height: 0.98, head: [0.094, 0.112, 0.108], chest: 0.122, waist: 0.064, hipY: 0.5, spine: 0.18, neck: 0.085, headUp: 0.092,
  shoulder: 0.14, hip: 0.062, leg: [0.235, 0.225], arm: [0.16, 0.15], foot: 0.05, hand: 0.035,
  legR: [0.044, 0.033, 0.028], armR: [0.034, 0.026, 0.023], wingCase: 0.5, antenna: 0.56, scarf: 0.52,
};
export const LEG = D.leg[0] + D.leg[1], ARM = D.arm[0] + D.arm[1], SIDES = [1, -1]; // the left side comes first: +x
export const KNUCKLE = [0.9, 1.34]; // where the fingers fold, in palm lengths

// Chains that trail behind: points in the frame of the head, or of the chest for the scarf
const bezier = (p, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return V().addScaledVector(p[0], u * u * u).addScaledVector(p[1], 3 * u * u * t).addScaledVector(p[2], 3 * u * t * t).addScaledVector(p[3], t * t * t); });
const A = D.antenna;
export const CHAINS = {
  antennaL: { on: 'head', points: antenna(1) }, antennaR: { on: 'head', points: antenna(-1) },
  scarf: { on: 'chest', points: bezier([V(0.03, 0.073, -0.112), V(0.035, 0.05, -0.2), V(0.05, -0.1, -0.24), V(0.08, 0.073 - D.scarf * 0.82, -0.27)], 10) },
};
function antenna(s) {
  const a = V(s * 0.3 * D.head[0], 1.04 * D.head[1], 0.68 * D.head[2]), at = (x, y, z) => a.clone().add(V(s * x, y, z).multiplyScalar(A));
  return bezier([a, at(0.13, 0.38, 0.14), at(0.3, 0.78, -0.06), at(0.58, 0.64, -0.5)], 8);
}

const limb = (s) => ['thigh', 'knee', 'shin', 'foot', 'upper', 'elbow', 'fore', 'hand', 'finger', 'tip', 'thumb', 'pauldron', 'case', 'wing', 'jaw'].map((n) => n + (s > 0 ? 'L' : 'R'));
export const BONES = ['hip', 'spine', 'chest', 'neck', 'head', 'band0', 'band1', 'band2', 'band3', ...limb(1), ...limb(-1), ...Object.entries(CHAINS).flatMap(([n, c]) => c.points.slice(1).map((_, i) => n + i))];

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
export function solve(c, { beat = 0 } = {}) {
  const b = trunk(c), { hip, spine, chest, head } = b, C = D.chest;
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.35) / 4, p = t > 0.5 ? spine.p.clone().lerp(hip.p, (t - 0.5) * 1.25) : chest.p.clone().lerp(spine.p, Math.min(1, 0.45 + t * 1.1)), q = chest.q.clone().slerp(hip.q, t);
    b[`band${i}`] = { p: p.add(V(0, 0, D.waist * (0.62 + 0.04 * i)).applyQuaternion(q)), q };
  }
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
    const level = frame(el, sh, V(0, 0, 1).applyQuaternion(chest.q));
    b['pauldron' + n] = { p: sh.clone().add(V(s * C * 0.12, C * 0.12, 0).applyQuaternion(chest.q)), q: chest.q.clone().slerp(level, 0.5) };

    const W = c.wings;
    b['case' + n] = { p: on(chest, 0, C * 0.42, -C * 0.16), q: chest.q.clone().multiply(Q(W * 0.75 + 0.06 + c.flutter * 0.5 + c.cape, 0, s * (W * 1.15 + 0.03 + c.flutter))) };
    // Folded flat under the cases until they open
    b['wing' + n] = { p: on(chest, s * C * 0.25, C * 0.3, -C * 0.85), q: chest.q.clone().multiply(Q(0.35 * W, s * 0.35 * W, s * (lerp(-1.1, 0.35, MathUtils.smoothstep(W, 0, 0.5)) + beat))), s: MathUtils.smoothstep(W, 0.12, 0.6) };
    b['jaw' + n] = { p: on(head, s * 0.66 * D.head[0], -0.4 * D.head[1], 0.4 * D.head[2]), q: head.q.clone().multiply(Q(0, s * 0.3 * c.jaw, s * 0.45 * c.jaw)) };
  });
  return b;
}

// The pose the model is built in: limbs apart, so that the suit does not melt together
export const REST = resolve({
  hip: [0, 0.985, 0], hipR: [0, 0, 0], chestR: [0, 0, 0], headR: [0, 0, 0],
  feet: SIDES.map((s) => ({ p: [s * 0.14, 0, 0] })), hands: SIDES.map((s) => ({ v: [s * 0.7, -0.7, 0], pole: [s * 0.1, 0, -1], palm: [0, 0, 1], curl: 0 })),
});
