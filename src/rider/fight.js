// Blows, in the notation of poses.js. +x is the left side, +z ahead. What the two of them share comes first, then the rival's own
const fists = (left = [0.02, -0.06, 0.66], right = [0.2, 0.02, 0.4]) => [{ v: left, pole: [0.7, -1, -0.1], palm: [-1, 0, 0] }, { v: right, pole: [-0.7, -1, -0.1], palm: [1, 0, 0] }];
const flat = (s, x, z) => ({ v: [s * x, 0, z], w: true, flat: [s * 0.25, 0, 1], pole: [s, 0.6, -0.5], curl: 0 });

export const guard = {
  hip: [0.02, 0.9, 0], hipR: [0.1, -0.42, 0], chestR: [0.12, 0.16, 0], headR: [-0.12, 0.26, 0],
  feet: [{ p: [0.06, 0, 0.3], r: [0, 0.1, 0] }, { p: [-0.12, 0, -0.34], r: [0, -0.75, 0] }], hands: fists(),
};
// Three kicks in a row: straight with the right leg, round with the left one, and out of a turn with the right one
export const kick1 = {
  hip: [0, 0.96, 0.1], hipR: [-0.34, 0.3, 0], chestR: [0.42, -0.2, 0], headR: [0, -0.1, 0], stretch: 1.03,
  feet: [{ p: [0, 0, 0.02], r: [0, 0.4, 0] }, { rel: [0.04, -0.14, 0.97], r: [-0.5, 0, 0] }], hands: fists([0.5, -0.4, 0.1], [0.1, -0.1, 0.45]), cape: 0.2,
};
export const kick2 = {
  hip: [0, 0.95, 0.1], hipR: [0, -1.25, 0.5], chestR: [0.06, 0.42, -0.34], headR: [0, 0.72, 0], stretch: 1.03,
  feet: [{ rel: [0.95, 0.02, 0.16], r: [0.9, 0.2, -1.1], pole: [0, 0.3, 1] }, { p: [0, 0, 0], r: [0, -1.7, 0] }], hands: fists([0.72, -0.1, 0.2], [0.16, 0.02, 0.44]), flutter: 0.12, cape: 0.3,
};
export const kick3 = {
  hip: [0, 1, 0.12], hipR: [0, 1.3, -0.62], chestR: [0.06, -0.46, 0.4], headR: [0, -0.74, 0], stretch: 1.06,
  feet: [{ p: [0, 0.03, 0], r: [0.35, 1.8, 0] }, { rel: [-0.96, 0.1, 0.16], r: [0.9, -0.2, 1.1], pole: [0, 0.3, 1] }], hands: fists([0.1, 0.1, 0.5], [0.74, 0.1, 0.1]), flutter: 0.25, cape: 0.5,
};
// Leg drawn up, before each of them
export const cock = {
  hip: [0, 0.93, -0.02], hipR: [0.06, 0.1, 0], chestR: [0.2, -0.1, 0], headR: [-0.12, 0, 0],
  feet: [{ p: [0.02, 0, 0.04], r: [0, 0.3, 0] }, { rel: [-0.02, -0.34, 0.5], r: [0.5, 0, 0] }], hands: fists(),
};
// Hit, thrown through the air, and down
export const struck = {
  hip: [0, 0.88, -0.14], hipR: [-0.3, 0.3, 0.1], chestR: [-0.34, 0.26, 0.06], headR: [0.4, 0.3, 0.12],
  feet: [{ p: [0.16, 0, 0.36], r: [-0.2, 0.3, 0] }, { p: [-0.2, 0, -0.3], r: [0.3, -0.4, 0] }],
  hands: [{ v: [0.74, 0.02, 0.56], pole: [0.5, -1, -0.3], palm: [0, -1, 0], curl: 0 }, { v: [-0.8, 0.1, 0.44], pole: [-0.5, -1, -0.3], palm: [0, -1, 0], curl: 0 }], flutter: 0.2,
};
export const thrown = {
  hip: [0, 0.9, 0], hipR: [-1.0, 0.2, 0.12], chestR: [0.52, 0, 0], headR: [0.3, 0, 0], stretch: 1.04,
  feet: [{ rel: [0.16, -0.74, 0.54], r: [0.5, 0, 0] }, { rel: [-0.14, -0.86, 0.3], r: [0.6, 0, 0] }],
  hands: [{ v: [0.42, 0.24, 0.8], pole: [0.8, -0.6, 0], palm: [-0.5, -1, 0], curl: 0 }, { v: [-0.5, 0.3, 0.7], pole: [-0.8, -0.6, 0], palm: [0.5, -1, 0], curl: 0 }], flutter: 0.3, cape: 0.3,
};
export const down = {
  hip: [0, 0.2, -0.26], hipR: [-1.48, 0.14, 0.05], chestR: [0.1, 0, 0.05], headR: [-0.05, 0.4, 0],
  feet: [{ rel: [0.2, -0.9, 0.16], r: [0.4, 0.4, 0] }, { rel: [-0.16, -0.66, 0.42], r: [0.5, -0.3, 0], pole: [-0.3, 0, 1] }],
  hands: [{ v: [0.86, -0.3, -0.06], pole: [0.3, 0, 1], palm: [0, 0, 1], curl: 0 }, { v: [-0.8, 0.36, -0.04], pole: [-0.3, 0, 1], palm: [0, 0, 1], curl: 0 }], flutter: 0.1,
};
// Arm out behind the line that pulls something here
export const haul = {
  hip: [0, 0.84, -0.1], hipR: [-0.1, 0.4, 0], chestR: [-0.12, 0.3, 0], headR: [0.06, -0.6, 0],
  feet: [{ p: [0.1, 0, 0.4], r: [0, 0.2, 0] }, { p: [-0.2, 0, -0.34], r: [0, -0.7, 0] }], hands: fists([0.1, -0.2, 0.5], [-0.1, -0.3, 0.2]), flutter: 0.1,
};
export const won = {
  hip: [0, 0.97, 0], hipR: [-0.04, 0.16, 0], chestR: [-0.12, 0, 0], headR: [-0.1, -0.1, 0],
  feet: [{ p: [0.26, 0, 0.04], r: [0, 0.5, 0] }, { p: [-0.26, 0, 0.02], r: [0, -0.4, 0] }],
  hands: [{ v: [0.5, -0.56, 0.1], pole: [1, 0, -0.5], palm: [-1, 0, 0] }, { v: [-0.2, 0.96, 0.1], pole: [-1, 0, 0.2], palm: [0, 0, 1] }], flutter: 0.08, cape: 0.1,
};

// ---------------- the rival ----------------
// Low and wide, one claw ahead and the other drawn back; upright when nobody is near
export const stance = {
  hip: [-0.04, 0.8, -0.04], hipR: [0.16, 0.34, -0.03], chestR: [0.14, 0.06, 0.05], headR: [-0.2, -0.34, 0.06],
  feet: [{ p: [0.42, 0, 0.34], r: [0, 0.55, 0] }, { p: [-0.42, 0, -0.3], r: [0, -0.5, 0] }],
  hands: [{ v: [0.34, -0.2, 0.72], pole: [0.9, -0.7, -0.3], palm: [-0.5, -0.5, 0.6], point: [0.05, 0.75, 0.65], curl: 0 }, { v: [-0.62, -0.62, -0.08], pole: [-0.9, 0.1, -0.8], palm: [0.8, 0, 0.5], curl: 1 }],
};
export const tall = {
  hip: [-0.03, 0.965, 0], hipR: [0, 0.12, -0.05], chestR: [-0.05, -0.06, 0.06], headR: [0.06, -0.06, -0.02],
  feet: [{ p: [0.26, 0, 0.1], r: [0, 0.45, 0] }, { p: [-0.16, 0, -0.08], r: [0, -0.35, 0] }],
  hands: [{ v: [0.5, -0.8, 0.1], pole: [0.9, 0, -0.8], palm: [-1, 0, -0.2], curl: 0 }, { v: [-0.5, -0.8, 0.06], pole: [-0.9, 0, -0.8], palm: [1, 0, -0.2], curl: 1 }],
};
// Both guards up: the legs on its back do the stabbing
export const stab = {
  hip: [0.02, 0.84, 0.05], hipR: [0.26, -0.3, 0.02], chestR: [0.16, -0.1, -0.03], headR: [-0.34, 0.34, 0], feet: [{ p: [0.3, 0, -0.36], r: [0, 0.6, 0] }, { p: [-0.3, 0, 0.4], r: [0, -0.15, 0] }],
  hands: [{ v: [0.36, -0.42, 0.42], pole: [0.9, -0.5, -0.4], palm: [-0.7, 0, 0.3], curl: 1 }, { v: [-0.34, -0.3, 0.48], pole: [-0.9, -0.5, -0.4], palm: [0.7, 0, 0.3], curl: 1 }],
};
// Down on all fours before the leap, and flat out in it
export const crouch = {
  hip: [0, 0.5, -0.12], hipR: [0.86, 0, 0], chestR: [0.16, 0, 0], headR: [-0.9, 0, 0], stretch: 0.94,
  feet: [{ p: [0.3, 0, -0.12], r: [0.2, 0.6, 0], pole: [0.8, 0.3, 1] }, { p: [-0.3, 0, -0.34], r: [0.5, -0.5, 0], pole: [-0.8, 0.3, 1] }], hands: [flat(1, 0.34, 0.56), flat(-1, 0.38, 0.46)],
};
export const leap = {
  hip: [0, 1, 0], hipR: [1.05, 0, 0], chestR: [-0.24, 0, 0], headR: [-0.72, 0, 0], stretch: 1.1,
  feet: [{ rel: [0.12, -0.95, -0.12], r: [1.1, 0, 0] }, { rel: [-0.14, -0.72, 0.06], r: [1, 0, 0] }],
  hands: [{ v: [0.42, 0.72, 0.46], pole: [1, -0.2, -0.4], palm: [-0.3, 0, 1], curl: 0 }, { v: [-0.42, 0.66, 0.5], pole: [-1, -0.2, -0.4], palm: [0.3, 0, 1], curl: 0 }], cape: 0.3,
};
// The right hand drawn back with the silk, and out
export const wind = {
  hip: [-0.04, 0.86, -0.1], hipR: [0.02, -0.46, 0], chestR: [-0.08, -0.4, 0], headR: [0, 0.8, 0], feet: [{ p: [0.14, 0, 0.36], r: [0, 0.2, 0] }, { p: [-0.3, 0, -0.3], r: [0, -0.9, 0] }],
  hands: [{ v: [0.1, 0, 0.84], pole: [0.8, -0.8, 0], palm: [-0.4, -0.4, 1], point: [0, 0.9, 0.5], curl: 0 }, { v: [-0.66, 0.44, -0.42], pole: [-0.5, -0.8, -0.8], palm: [0, 0, 1], curl: 0 }],
};
export const cast = {
  hip: [0, 0.84, 0.1], hipR: [0.14, 0.4, 0], chestR: [0.14, 0.36, 0], headR: [-0.2, -0.6, 0], feet: [{ p: [0.14, 0, 0.36], r: [0, 0.2, 0] }, { p: [-0.26, 0, -0.34], r: [0.4, -0.6, 0] }],
  hands: [{ v: [0.5, -0.5, -0.1], pole: [0.9, -0.3, -0.9], palm: [-1, 0, 0] }, { v: [0.16, 0.16, 0.96], pole: [-0.8, -0.8, 0], palm: [0, -0.4, 1], point: [0, 0.5, 1], curl: 0 }], cape: 0.1,
};
// Head back, and then down with the fangs
export const gape = {
  hip: [0, 0.94, 0], hipR: [-0.06, 0, 0], chestR: [-0.3, 0, 0], headR: [-0.3, 0, 0], feet: [{ p: [0.2, 0, 0.26], r: [0, 0.3, 0] }, { p: [-0.24, 0, -0.16], r: [0, -0.4, 0] }],
  hands: [{ v: [0.56, 0.2, 0.52], pole: [1, -0.6, -0.3], palm: [-0.6, -0.2, 0.8], curl: 0 }, { v: [-0.56, 0.2, 0.52], pole: [-1, -0.6, -0.3], palm: [0.6, -0.2, 0.8], curl: 0 }], jaw: 1,
};
export const bite = {
  hip: [0, 0.8, 0.14], hipR: [0.5, 0, 0], chestR: [0.42, 0, 0], headR: [0.1, 0, 0], feet: [{ p: [0.2, 0, 0.36], r: [0, 0.3, 0] }, { p: [-0.24, 0, -0.22], r: [0.3, -0.4, 0] }],
  hands: [{ v: [0.2, -0.1, 0.8], pole: [1, -0.4, -0.3], palm: [-1, 0, 0.2], curl: 0 }, { v: [-0.2, -0.1, 0.8], pole: [-1, -0.4, -0.3], palm: [1, 0, 0.2], curl: 0 }],
};
// Low, with everything stretched out, for the turn
export const scythe = {
  hip: [0, 0.6, 0], hipR: [0.3, 0, 0], chestR: [0.1, 0, 0], headR: [-0.3, 0, 0], feet: [{ p: [0.16, 0, 0.1], r: [0, 0.4, 0] }, { p: [-0.5, 0.06, -0.3], r: [0.2, -1, 0] }],
  hands: [{ v: [0.84, -0.2, 0.2], pole: [0, -1, -0.5], palm: [0, -1, 0], curl: 0 }, { v: [-0.84, -0.2, 0.2], pole: [0, -1, -0.5], palm: [0, -1, 0], curl: 0 }], cape: 0.3,
};
// Arms and all four legs crossed in front of it
export const block = {
  hip: [0, 0.78, -0.1], hipR: [0.3, 0.1, 0], chestR: [0.34, 0, 0], headR: [-0.1, 0, 0], stretch: 0.94, feet: [{ p: [0.2, 0, 0.26], r: [0, 0.4, 0] }, { p: [-0.24, 0, -0.34], r: [0, -0.6, 0] }],
  hands: [{ v: [-0.26, 0.2, 0.52], pole: [1, -0.6, 0], palm: [0, 0, -1] }, { v: [0.26, 0.24, 0.6], pole: [-1, -0.6, 0], palm: [0, 0, -1] }],
};
