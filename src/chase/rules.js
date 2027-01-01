// Every number the chase is tuned with. Metres, seconds, radians.
const deg = (a) => (a * Math.PI) / 180;

// What people notice. The field of view is narrow sideways and deep downwards: a roach right in front of the feet is in
// plain view, although it is far below where the eyes point.
export const SIGHT = {
  aside: deg(22), edge: deg(55), // half angles sideways: sharp, and the corner of the eye
  down: deg(72), up: deg(38), // below and above the gaze
  reach: 5.5, fade: 0.8,
  time: 0.75, near: 1.8, falloff: 1.04, closest: 0.6, quickest: 0.55, // s to be discovered at `near`, walking, in full light
  border: 0.7, margin: [0.3, 0.1], low: 0.5, // shares at `aside`, in the corner of the eye, and at `down`
  close: 1.2, wide: deg(80), closeTime: 1, // this near and in front of them, they notice in any case,
  desk: 0.7, // or only this near while they are busy at their desk
  walk: 0.3, moving: 0.05, still: 0.4, run: 1.7, // motion: a roach that keeps still is found later, not never
  dark: 0.35, dead: 0.05,
  forget: 0.2, curious: 0.22, alert: 1.7, // the gauge: lost per second; turns the head; filled faster while hunting
  check: 0.07,
};

export const NOISE = { dash: 1.5, fly: 2.0, land: 1.4, kick: 2.6, escape: 3.5, swing: 1.2, busy: 0.4 }; // how far it is heard; busy: share of that at a desk

export const STARS = {
  top: (day) => Math.min(3, day + 1), // the first day is kind
  hunters: [0, 1, 2, 4], // how many people are after the roach
  rise: [0, 0.1, 0.07, 0], // heat per second in plain view
  crime: { eat: 0.35, kick: 1, escape: 0.5, witness: 0.5 },
  cool: [0, 6, 9, 13], // s out of sight until they give up
  hidden: 1.7, outside: 1.5, dead: 2.2, // faster under cover, outside the searched area, playing dead
  area: [0, 1.6, 2.3, 3.1], grow: 0.1, // radius of the searched area
  bonus: [1, 1.5, 2, 3], // what food is worth
};

export const PEOPLE = {
  walk: 1.05, search: 1.15, chase: [0, 1.45, 1.75, 1.95], turn: 5.5, look: 7, // m/s, rad/s
  eye: { stand: 1.56, sit: 1.16, crouch: 0.5 },
  reach: 0.92, high: 2.15, // what a hand with a slipper gets to
  suspect: 3.2, pause: [1.2, 3],
  work: [6, 16], raise: [1, 2.2], // s that seated people look at their work, and round
};

// An attack shows its shadow first, follows the roach until `lock` before it lands, then stays where it is
export const STRIKE = {
  slap: { wind: [0, 1.0, 0.85, 0.75], lock: 0.3, radius: 0.085, rest: 0.85 },
  throw: { wind: [0, 1.2, 1.05, 0.95], lock: 0.42, radius: 0.075, rest: 2.4, from: 0.9, to: 3.6 },
  cup: { wind: [0, 1.15, 1.0, 0.85], lock: 0.3, radius: 0.06, rest: 0.9, within: 1.5 },
  spray: { wind: [0, 0.8, 0.8, 0.8], lock: 0.1, radius: 0.34, rest: 1.2, every: 6, to: 2.4, lasts: 4.5, harm: 1.5 },
  lead: [0, 0.7, 0.9, 1], // share of the roach's movement that is foreseen: running straight on gets it hit, a turn saves it
};

export const HERO = { armour: 3, stun: 1.2, safe: 1.6 }; // the cup comes just after the stun: one star leaves time to run, three do not. s without control after a hit, s nothing can hurt it afterwards

// Under the cup: tap to get out, each time there is less time
export const CUP = { tap: 0.09, drop: 0.2, time: 5.5, less: 0.9, least: 2.8 };
