import { D, LEG } from './body.js';

// Poses in the notation of resolve() in body.js. Cycles take f = 0..1 for two steps; the left foot (+x) lands at 0.
const { sin, cos, PI, max, min, pow } = Math, TAU = PI * 2;
const lerp = (a, b, t) => a + (b - a) * t, ease = (t) => t * t * (3 - 2 * t), wrap = (t) => ((t % 1) + 1) % 1;
const open = 0.12;

// A foot on the ground moves back at a steady speed, so it does not slide: [stance share, reach ahead, reach behind]
const GAIT = { walk: [0.6, 0.46, 0.5], run: [0.36, 0.46, 0.56], crawl: [0.58, 0.36, 0.36] };
export const STRIDE = Object.fromEntries(Object.entries(GAIT).map(([k, [share, a, b]]) => [k, ((a + b) / share) * LEG])); // distance of a whole cycle

function step([share, a, b], s, { lift, heel, toe, flick }) { // → [z, height, pitch]
  s = wrap(s);
  if (s < share) { const t = s / share; return [lerp(a, -b, t), 0, lerp(-toe, 0, min(1, t * 5)) + heel * pow(max(0, (t - 0.55) / 0.45), 1.5)]; }
  const t = (s - share) / (1 - share);
  // leaves and meets the ground at the speed of the ground
  const v = (-(a + b) / share) * (1 - share), t2 = t * t, t3 = t2 * t;
  return [-b * (2 * t3 - 3 * t2 + 1) + v * (t3 - 2 * t2 + t) + a * (3 * t2 - 2 * t3) + v * (t3 - t2), lift * sin(PI * pow(t, 0.75)) * (1 - 0.3 * t), lerp(heel, -toe, ease(t)) + flick * sin(PI * min(1, t * 1.5))];
}

export function walk(f) {
  const foot = (s, side) => { const [z, y, r] = step(GAIT.walk, s, { lift: 0.17, heel: 0.6, toe: 0.32, flick: 0.25 }); return { p: [-side * 0.03, y, z], r: [r, side * 0.14, 0] }; };
  const y = cos(2 * TAU * (f - 0.3)), yaw = cos(TAU * f), sway = sin(TAU * f);
  const hand = (s, a) => ({ v: [s * (0.24 - 0.06 * a), -0.86 + 0.1 * a * a + 0.06 * max(0, a), 0.06 + 0.42 * a], pole: [s * 0.45, -0.1, -1], palm: [-s, 0, 0.2], curl: 0.55 });
  return {
    hip: [0.07 * sway, 0.962 + 0.02 * y, 0], stretch: 1 + 0.012 * y, hipR: [0.05, -0.2 * yaw, 0.075 * sway], chestR: [0.0 - 0.02 * y, 0.36 * yaw, -0.11 * sway], headR: [-0.03 + 0.03 * cos(2 * TAU * (f - 0.4)), -0.16 * yaw, 0.03 * sway],
    feet: [foot(f, 1), foot(f + 0.5, -1)], hands: [hand(1, -cos(TAU * (f - 0.04))), hand(-1, cos(TAU * (f - 0.04)))], flutter: 0.015 + 0.015 * cos(2 * TAU * (f - 0.1)), cape: 0.05,
  };
}

// hurry 0..1: leans further forward and lifts the knees higher
export function run(f, hurry = 0) {
  const foot = (s, side) => { const [z, y, r] = step(GAIT.run, s, { lift: 0.5 + 0.14 * hurry, heel: 0.8, toe: 0.28, flick: 0.75 }); return { p: [-side * 0.06, y, z], r: [r, 0, 0] }; };
  const y = -cos(2 * TAU * (f - 0.17)), yaw = cos(TAU * (f - 0.02)), sway = sin(TAU * f), swing = cos(TAU * (f - 0.06));
  const hand = (s, a) => ({ v: [s * (0.2 - 0.12 * max(0, a)), -0.56 + 0.42 * max(0, a) + 0.1 * max(0, -a), 0.1 + 0.56 * a], pole: [s * 0.55, -0.5, -1], palm: [-s, 0, 0], curl: 0.9 });
  return {
    hip: [0.03 * sway, 0.905 + 0.05 * y, 0], stretch: 1 + 0.035 * y, hipR: [0.2 + 0.1 * hurry, -0.3 * yaw, 0.07 * sway], chestR: [0.2 + 0.1 * hurry - 0.05 * y, 0.62 * yaw, -0.1 * sway], headR: [-0.3 - 0.17 * hurry + 0.08 * cos(2 * TAU * (f - 0.28)), -0.34 * yaw, 0],
    feet: [foot(f, 1), foot(f + 0.5, -1)], hands: [hand(1, -swing), hand(-1, swing)], cape: 0.2 + 0.1 * cos(2 * TAU * (f - 0.3)), flutter: 0.05 + 0.04 * cos(2 * TAU * (f - 0.35)),
  };
}

// Flat against a surface: the trunk low, hand and opposite foot together, the spine curving from side to side.
// k 0..1 is the size of the steps, 0 = holding still
export function crawl(f, k = 1) {
  const y = sin(TAU * f) * k, g = (s) => { const [z, h] = step(GAIT.crawl, s, { lift: 0.2, heel: 0, toe: 0, flick: 0 }); return [z * lerp(0.35, 1, k), h * k]; };
  const foot = (s, p) => { const [z, h] = g(p); return { p: [s * 0.5, h, -0.56 + z * 0.9], r: [0.1 + h, s * 0.75, 0], pole: [s, 0.75, 0.35] }; };
  const hand = (s, p) => { const [z, h] = g(p); return { v: [(s * (D.shoulder + 0.115)) / LEG, h, (D.spine + 0.135) / LEG + z * 0.9], w: true, flat: [s * 0.25, 0, 1], pole: [s, 0.9, -0.5], curl: 0.05 + h * 0.8 }; };
  return {
    hip: [0.05 * y, (D.waist * 1.15 + 0.045 + 0.006 * k * cos(2 * TAU * f)) / D.hipY, 0], hipR: [1.42, 0, 0.1 * y], chestR: [-0.14, 0, -0.26 * y], headR: [-0.95, 0.2 * y, 0.1 * y],
    feet: [foot(1, f), foot(-1, f + 0.5)], hands: [hand(1, f + 0.5), hand(-1, f)], flutter: 0.05 + 0.02 * y,
  };
}

export const idle = {
  hip: [-0.05, 0.965, 0], hipR: [0, 0.2, -0.08], chestR: [-0.05, -0.12, 0.11], headR: [0.03, -0.08, -0.04],
  feet: [{ p: [0.24, 0, 0.14], r: [0, 0.5, 0] }, { p: [-0.1, 0, -0.08], r: [0, -0.3, 0] }],
  hands: [{ v: [0.3, -0.86, 0.12], pole: [0.7, 0, -1], palm: [-1, 0, 0.2], curl: 0.6 }, { v: [-0.14, -0.62, 0.22], pole: [-1, 0, -0.5], palm: [1, 0, 0] }],
};
// Transformation: a wide stance, one arm sweeping across, then both pulled in
export const henshin = {
  hip: [0, 0.87, 0], hipR: [0.05, 0.3, 0], chestR: [0.02, 0.25, -0.06], headR: [0.02, -0.5, 0.04],
  feet: [{ p: [0.42, 0, 0.26], r: [0, 0.5, 0] }, { p: [-0.42, 0, -0.22], r: [0, -0.55, 0] }],
  hands: [{ v: [0.16, -0.42, 0.18], pole: [0.8, 0, -1], palm: [0, 1, 0] }, { v: [0.62, 0.55, 0.5], pole: [-0.6, -1, 0.3], palm: [0.3, 0, -1], curl: open }], flutter: 0.04,
};
export const henshinSweep = {
  ...henshin, hip: [0, 0.82, 0], chestR: [0.04, -0.35, 0.05], headR: [0, 0.1, 0],
  hands: [{ v: [0.14, -0.46, 0.06], pole: [0.8, 0, -1], palm: [0, 1, 0] }, { v: [-0.8, 0.3, 0.45], pole: [-0.6, -1, -0.3], palm: [0, 0, -1], curl: open }], flutter: 0.1,
};
export const henshinEnd = {
  ...henshin, hip: [0, 0.9, 0], hipR: [-0.02, 0, 0], chestR: [-0.14, 0, 0], headR: [0.06, 0, 0],
  hands: [{ v: [0.42, -0.72, -0.1], pole: [0.9, 0, -0.8], palm: [0, 0, 1] }, { v: [-0.42, -0.72, -0.1], pole: [-0.9, 0, -0.8], palm: [0, 0, 1] }], flutter: 0.22, cape: 0.3,
};

export const rise = {
  hip: [0, 1, 0], hipR: [0.16, 0, 0], chestR: [-0.18, 0, 0], headR: [-0.16, 0, 0], stretch: 1.12,
  feet: [{ rel: [0.05, -0.66, 0.36], r: [0.8, 0, 0] }, { rel: [-0.05, -0.97, -0.16], r: [1.0, 0, 0] }],
  hands: [{ v: [0.42, 0.72, 0.3], pole: [1, 0, -0.4], palm: [-1, 0, 0], curl: 0.9 }, { v: [-0.45, -0.66, -0.3], pole: [-1, 0, -0.6], palm: [1, 0, 0], curl: 0.5 }], flutter: 0.06,
};
export const fall = {
  hip: [0, 1, 0], hipR: [0.12, 0, 0], chestR: [0.1, 0.1, 0], headR: [0.12, 0, 0], stretch: 1.03,
  feet: [{ rel: [0.16, -0.74, 0.34], r: [0.25, 0.2, 0] }, { rel: [-0.16, -0.82, -0.06], r: [0.5, -0.2, 0] }],
  hands: [{ v: [0.84, 0.34, -0.04], pole: [0.2, -1, -0.5], palm: [0, -1, 0], curl: open }, { v: [-0.84, 0.3, 0.06], pole: [-0.2, -1, -0.5], palm: [0, -1, 0], curl: open }], flutter: 0.2, cape: 0.35,
};
export const fly = {
  hip: [0, 1, 0], hipR: [0.95, 0, 0], chestR: [-0.14, 0, 0], headR: [-0.76, 0, 0], stretch: 1.05,
  feet: [{ rel: [0.06, -0.97, -0.12], r: [1.1, 0, 0] }, { rel: [-0.05, -0.72, 0.16], r: [1.0, 0, 0] }],
  hands: [{ v: [0.5, -0.66, -0.2], pole: [1, 0, -1], palm: [-1, 0, 0] }, { v: [-0.05, 0.96, 0.22], pole: [-1, 0, -0.3], palm: [0, 0, 1] }], wings: 1,
};
export const hover = {
  ...fly, hipR: [0.3, 0, 0], chestR: [-0.1, 0, 0], headR: [-0.18, 0, 0],
  feet: [{ rel: [0.1, -0.72, 0.3], r: [0.8, 0, 0] }, { rel: [-0.08, -0.92, -0.1], r: [1.0, 0, 0] }],
  hands: [{ v: [0.66, -0.5, 0.2], pole: [0.8, -0.3, -1], palm: [0, -1, 0], curl: 0.3 }, { v: [-0.66, -0.5, 0.2], pole: [-0.8, -0.3, -1], palm: [0, -1, 0], curl: 0.3 }],
};
export const tuck = {
  hip: [0, 1, 0], hipR: [0.5, 0, 0], chestR: [0.75, 0, 0], headR: [0.4, 0, 0], stretch: 0.9,
  feet: [{ rel: [0.05, -0.28, 0.46], r: [0.5, 0, 0] }, { rel: [-0.05, -0.32, 0.4], r: [0.5, 0, 0] }],
  hands: [{ v: [0.05, -0.6, 0.5], pole: [1, 0, -0.5], palm: [-1, 0, 0] }, { v: [-0.05, -0.6, 0.5], pole: [-1, 0, -0.5], palm: [1, 0, 0] }],
};
export const kick = {
  hip: [0, 1, 0], hipR: [-0.72, 0.5, 0.1], chestR: [0.5, 0.15, 0.1], headR: [0.16, -0.5, 0], stretch: 1.04,
  feet: [{ rel: [-0.1, -0.5, 0.2], r: [0.9, 0, 0], pole: [0.15, 0.3, 1] }, { rel: [0.12, -0.98, 0.16], r: [0.12, 0, 0], pole: [0, 0, 1] }],
  hands: [{ v: [0.62, 0.2, -0.42], pole: [0.3, -1, -0.3], palm: [0, -1, 0] }, { v: [-0.3, -0.5, 0.4], pole: [-1, -0.4, -0.5], palm: [1, 0, 0] }], wings: 0.55,
};
export const land = {
  hip: [0, 0.5, -0.05], hipR: [0.3, 0.2, 0], chestR: [0.42, -0.1, 0.1], headR: [-0.5, 0, 0], stretch: 0.88,
  feet: [{ p: [0.3, 0, 0.42], r: [0, 0.3, 0] }, { p: [-0.34, 0.02, -0.36], r: [0.55, -0.5, 0] }],
  hands: [{ v: [0.72, 0.3, -0.52], pole: [0.3, 0.6, -1], palm: [0, -1, 0], curl: open }, { v: [-0.25, -0.9, 0.32], pole: [-1, 0.2, -0.2], palm: [0, 0, 1] }], flutter: 0.1, cape: 0.15,
};
// On the lines, which come from the belt: both arms spread like wings, chest first with the legs folded behind on the way
// there, and still so when it has let go at speed; legs and arms thrown ahead on the way up, where the lines pass behind
const wide = (s, y, z) => ({ v: [s * 0.87, y, z], pole: [s * 0.15, -1, -0.5], palm: [0, -1, 0.15], curl: 0.35 });
export const swingDown = {
  hip: [0, 1, 0], hipR: [-0.05, 0.06, 0.04], chestR: [-0.36, 0.04, 0], headR: [-0.4, -0.06, 0], stretch: 1.06,
  feet: [{ rel: [-0.07, -0.68, -0.44], r: [1.25, 0, 0] }, { rel: [0.07, -0.82, -0.36], r: [1.15, 0, 0] }],
  hands: [wide(1, 0.36, -0.3), wide(-1, 0.3, -0.34)], flutter: 0.24, cape: 0.5,
};
export const swingUp = {
  ...swingDown, hipR: [-0.4, 0.06, 0.04], chestR: [0.14, 0, 0], headR: [0.06, 0, 0],
  feet: [{ rel: [0.06, -0.72, 0.62], r: [0.4, 0, 0] }, { rel: [-0.08, -0.5, 0.5], r: [0.5, 0, 0] }],
  hands: [wide(1, 0.2, 0.4), wide(-1, 0.12, 0.44)], flutter: 0.28, cape: 0.45,
};
export const eat = (t) => { // crouched over the food, both hands bringing it up in turns
  const a = 0.5 + 0.5 * sin(t * 9), b = 1 - a, hand = (s, k) => ({ v: [-s * 0.1, lerp(-0.3, 0.02, k), lerp(0.66, 0.56, k)], pole: [s, -0.5, -0.3], palm: [-s * 0.6, 0.6, -0.5], curl: 0.55 });
  return {
    hip: [0, 0.52, -0.1], hipR: [0.3, 0, 0], chestR: [0.34 + 0.05 * sin(t * 18), 0, 0.04 * sin(t * 9)], headR: [-0.12 + 0.1 * sin(t * 18), 0.06 * sin(t * 4.5), 0],
    feet: [{ p: [0.2, 0, 0.12], r: [0, 0.4, 0] }, { p: [-0.2, 0, 0.04], r: [0, -0.4, 0] }], hands: [hand(1, a), hand(-1, b)], jaw: 0.5 + 0.5 * sin(t * 26), flutter: 0.03,
  };
};
// Playing dead: on its back, everything curled up in the air
export const dead = {
  hip: [0, 0.34, -0.3], hipR: [-1.5, 0.12, 0], chestR: [0.16, 0, 0.06], headR: [-0.12, 0.45, 0.1],
  feet: [{ rel: [0.16, -0.42, 0.46], r: [0.2, 0.3, 0], pole: [0.5, 0.2, 1] }, { rel: [-0.1, -0.3, 0.52], r: [0.5, -0.2, 0], pole: [-0.5, 0.2, 1] }],
  hands: [{ v: [0.28, 0.02, 0.62], pole: [1, -0.3, 0], palm: [-1, 0, 0], curl: 0.75 }, { v: [-0.2, -0.16, 0.56], pole: [-1, -0.3, 0], palm: [1, 0, 0], curl: 0.85 }], flutter: 0.16, cape: 0.1,
};
// The great light: both hands open beside the face. It leans back to gather it, then the face goes forward
const beside = (s, x, y, z, out) => ({ v: [s * x, y, z], pole: [s, -0.8, -0.15], point: [s * out, 1, 0.12], palm: [-s * 0.35, 0, 1], curl: 0 });
export const sunGather = {
  hip: [0, 0.93, -0.06], hipR: [-0.03, 0, 0], chestR: [-0.16, 0, 0], headR: [0.3, 0, 0],
  feet: [{ p: [0.26, 0, 0.1], r: [0, 0.5, 0] }, { p: [-0.26, 0, 0.1], r: [0, -0.5, 0] }], hands: [beside(1, 0.06, 0.16, 0.36, -0.1), beside(-1, 0.06, 0.16, 0.36, -0.1)], flutter: 0.05,
};
export const sun = {
  ...sunGather, hip: [0, 0.86, 0.04], hipR: [0.14, 0, 0], chestR: [0.16, 0, 0], headR: [-0.3, 0, 0], hands: [beside(1, 0.22, 0.34, 0.3, 0.3), beside(-1, 0.22, 0.34, 0.3, 0.3)], flutter: 0.3, cape: 0.4, jaw: 1,
};
// Flattened
export const hit = {
  hip: [0, 0.2, 0], hipR: [1.5, 0, 0], chestR: [-0.1, 0, 0], headR: [-0.35, 0.3, 0.2],
  feet: [{ p: [0.6, 0.02, -0.7], r: [0.3, 1.2, 0], pole: [1, 0.3, 0] }, { p: [-0.7, 0.02, -0.5], r: [0.3, -1.2, 0], pole: [-1, 0.3, 0] }],
  hands: [{ v: [0.9, 0, 0.9], w: true, flat: [0.8, 0, 0.6], pole: [1, 0.3, -1], curl: 0 }, { v: [-1.0, 0, 0.6], w: true, flat: [-1, 0, 0.2], pole: [-1, 0.3, -1], curl: 0 }], flutter: 0.3,
};
