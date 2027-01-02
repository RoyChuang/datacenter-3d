import { Quaternion } from 'three';
import { BONES as BODY, D, V, frame } from './body.js';

// The rival stands on the skeleton of the rider and has four more legs on its back. The build (scripts/rider/rival) and the
// animation share this file. A leg is a line of five points in the frame of the chest: root, knee, second knee, heel, tip.
// In this order: front left, front right, hind left, hind right.
export const LEGS = ['legAL', 'legAR', 'legBL', 'legBR'], LINKS = 4;
export const BONES = [...BODY.filter((n) => !/^(antenna|case|wing|reel)/.test(n)), ...LEGS.flatMap((n) => Array.from({ length: LINKS }, (_, i) => n + i))];

const ROOT = [[0.045, 0.035, -0.105], [0.05, -0.055, -0.115]];
const pair = (front, hind, frontR = front, hindR = hind) => [[front, 1, 0], [frontR, -1, 0], [hind, 1, 1], [hindR, -1, 1]].map(([points, side, k]) => [ROOT[k], ...points].map(([x, y, z]) => V(side * x, y, z)));
export const REST_LEGS = pair([[0.17, 0.28, -0.2], [0.255, 0.36, -0.19], [0.44, 0.16, -0.1], [0.505, -0.11, 0.04]], [[0.23, 0.05, -0.22], [0.315, 0.065, -0.215], [0.42, -0.24, -0.16], [0.42, -0.49, -0.07]]);
const SIZE = REST_LEGS.map((l) => l.slice(1).map((p, i) => p.distanceTo(l[i])));

// How it holds them
export const HOLD = {
  stand: REST_LEGS,
  stance: pair([[0.2, 0.27, -0.2], [0.3, 0.335, -0.19], [0.5, 0.09, -0.08], [0.575, -0.18, 0.12]], [[0.25, 0.07, -0.23], [0.335, 0.085, -0.215], [0.455, -0.22, -0.14], [0.47, -0.47, -0.01]], [[0.17, 0.3, -0.17], [0.255, 0.385, -0.14], [0.47, 0.24, 0.03], [0.575, 0.015, 0.22]], [[0.26, 0.06, -0.2], [0.345, 0.085, -0.175], [0.5, -0.16, -0.06], [0.53, -0.4, 0.11]]),
  run: pair([[0.18, 0.24, -0.25], [0.26, 0.3, -0.28], [0.42, 0.1, -0.33], [0.47, -0.14, -0.33]], [[0.22, 0.02, -0.27], [0.3, 0.02, -0.3], [0.4, -0.22, -0.4], [0.4, -0.46, -0.42]]),
  back: pair([[0.22, 0.24, -0.24], [0.32, 0.28, -0.25], [0.52, 0.06, -0.3], [0.59, -0.17, -0.25]], [[0.22, 0, -0.26], [0.31, 0, -0.28], [0.43, -0.26, -0.34], [0.44, -0.49, -0.32]]),
  // out to the sides and down to whatever it crawls on
  spread: pair([[0.2, 0.22, -0.19], [0.28, 0.3, -0.17], [0.42, 0.44, 0.02], [0.55, 0.56, 0.085]], [[0.26, -0.06, -0.2], [0.35, -0.07, -0.17], [0.52, -0.14, 0.02], [0.65, -0.2, 0.085]], [[0.22, 0.16, -0.19], [0.31, 0.21, -0.17], [0.48, 0.28, 0.02], [0.62, 0.34, 0.085]], [[0.24, -0.16, -0.2], [0.32, -0.22, -0.17], [0.46, -0.36, 0.02], [0.57, -0.48, 0.085]]),
  // the front ones drawn back to stab, and out
  raise: pair([[0.17, 0.3, -0.18], [0.24, 0.39, -0.2], [0.34, 0.56, 0.04], [0.28, 0.5, 0.3]], [[0.25, 0.1, -0.22], [0.33, 0.13, -0.2], [0.46, -0.16, -0.08], [0.47, -0.42, 0.06]]),
  left: pair([[0.19, 0.24, -0.03], [0.215, 0.255, 0.06], [0.14, 0.14, 0.4], [0.05, 0, 0.66]], [[0.25, 0.1, -0.22], [0.33, 0.13, -0.2], [0.46, -0.16, -0.08], [0.47, -0.42, 0.06]], [[0.17, 0.3, -0.18], [0.24, 0.39, -0.2], [0.34, 0.56, 0.04], [0.28, 0.5, 0.3]]),
  right: pair([[0.17, 0.3, -0.18], [0.24, 0.39, -0.2], [0.34, 0.56, 0.04], [0.28, 0.5, 0.3]], [[0.25, 0.1, -0.22], [0.33, 0.13, -0.2], [0.46, -0.16, -0.08], [0.47, -0.42, 0.06]], [[0.19, 0.24, -0.03], [0.215, 0.255, 0.06], [0.14, 0.14, 0.4], [0.05, 0, 0.66]]),
  // all four ahead, round what it jumps at
  grab: pair([[0.2, 0.26, -0.05], [0.25, 0.3, 0.03], [0.3, 0.26, 0.36], [0.16, 0.1, 0.58]], [[0.25, 0, -0.14], [0.33, -0.01, -0.07], [0.38, -0.1, 0.26], [0.22, -0.16, 0.5]]),
  // folded over it
  shut: pair([[0.16, 0.2, -0.2], [0.21, 0.22, -0.13], [0.24, 0, 0.08], [0.14, -0.14, 0.22]], [[0.2, -0.05, -0.22], [0.25, -0.08, -0.17], [0.27, -0.28, 0.02], [0.16, -0.42, 0.14]]),
};

const at = V(), to = V(), across = V(), up = V();
// Where the links are: points → [{ p, q }] in the same frame, each as long as it was built
export function links(points, k) {
  const out = []; at.copy(points[0]); across.subVectors(points[1], points[0]).cross(up.subVectors(points[3], points[1])).normalize();
  for (let i = 0; i < LINKS; i++) { to.subVectors(points[i + 1], points[i]).setLength(SIZE[k][i]).add(at); out.push({ p: at.clone(), q: frame(at, to, across) }); at.copy(to); }
  return out;
}

// The pose the model is built in. body: that of the rider, see skeleton.mjs
export function rest(body) {
  const all = { ...body }, { p, q } = body.chest;
  LEGS.forEach((name, k) => links(REST_LEGS[k], k).forEach((l, i) => { all[name + i] = { p: l.p.applyQuaternion(q).add(p), q: new Quaternion().copy(q).multiply(l.q) }; }));
  return all;
}
export { D };
