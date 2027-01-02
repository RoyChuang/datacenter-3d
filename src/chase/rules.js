// Every number the chase is tuned with. Metres, seconds, radians.
const deg = (a) => (a * Math.PI) / 180;

// What people notice. The field of view is narrow sideways and deep downwards: a roach right in front of the feet is in
// plain view, although it is far below where the eyes point.
export const SIGHT = {
  aside: deg(22), edge: deg(55), // half angles sideways: sharp, and the corner of the eye
  down: deg(72), up: deg(38), // below and above the gaze
  reach: 5.5, fade: 0.8,
  high: 1.25, far: 8, // m: on top of something that high, with nothing above it, it stands out from further away
  time: 0.75, near: 1.8, falloff: 1.04, closest: 0.6, quickest: 0.55, // s to be discovered at `near`, walking, in full light
  border: 0.7, margin: [0.3, 0.1], low: 0.5, // shares at `aside`, in the corner of the eye, and at `down`
  close: 1.2, wide: deg(80), closeTime: 1, // this near and in front of them, they notice in any case,
  desk: 0.7, // or only this near while they are busy at their desk
  walk: 0.3, moving: 0.05, still: 0.4, run: 1.7, // motion: a roach that keeps still is found later, not never
  dark: 0.35, dead: 0.05,
  forget: 0.2, curious: 0.22, alert: 1.7, // the gauge: lost per second; turns the head; filled faster while hunting
  check: 0.07,
};

export const NOISE = { dash: 1.5, fly: 2.0, land: 1.4, kick: 2.6, escape: 3.5, swing: 1.2, busy: 0.4, knock: 1.6, smash: 3 }; // how far it is heard; busy: share of that at a desk; knock, smash: something falls, or breaks
export const SHOUT = { reach: 3, every: 4, delay: [0.25, 0.8] }; // whoever spots the roach cries out: m around them others look up, also from their work; s until it has that effect again; s until they react

export const STARS = {
  top: 5, // from the first day on: few play for long, and nobody should miss half of it
  hunters: [0, 1, 2, 3, 4, Infinity], keeps: 8, // how many people are after the roach at least, see STAFF and GEAR; whoever sees it joins in besides, until s after the last look; with the last star everybody, up from their desks as well
  rise: [0, 0.035, 0.033, 0.03, 0.028, 0], // heat per second in plain view
  least: 15, // s from one star to the next, whatever it does: time to get to know who has come with it
  crime: { eat: 0.2, kick: 0.4, escape: 0.3, witness: 0.06, head: 0.4, scream: 0.05, dodge: 0.04 }, // head: whoever it sits on screams; scream: each one that sets off
  cool: [0, 16, 12, 12, 12, 12], // s under cover until one star goes, and with the first one the hunt is over: 16 s with one, 64 with five
  open: 0.5, home: 1.6, dead: 1.25, feint: 4, // times as fast where nothing covers it, in the nest, playing dead, and when they have seen it die
  area: [0, 1.6, 2, 2.4, 2.8, 3.1], grow: 0.1, // radius of the searched area
  bonus: [1, 1.5, 2, 2.5, 3, 4], // what mischief is worth, see FEAR
};

// When everybody is after it: they get up one after the other, `wave` s later per m; the first `close` crowd in on it, each of
// the others keeps `step` m further away, so that there is a way out between them; they look for the way again every `again` s. Is it on
// top of something, only those `close` ones go there; the others look for a place from where they see it: one of those `posts` m apart, `view` m away
export const CROWD = { wave: 0.14, close: 5, step: 0.11, again: 0.9, posts: 0.7, view: [1.5, 6] };

// Nobody has to look for trouble: so many s out of the nest with nobody after it, and somebody who walks about comes to see,
// again every `every` s, and `rest` s later than that after a hunt; how long they keep at it, at which pace (m/s) from afar and from 3 m on, and how near they come (m)
export const LULL = { first: 3, every: 5, rest: 7, lasts: 12, pace: [1.7, 1.1], near: 1 };

// Under the furniture. Who knows that it went there gets down on one knee beside it and looks beneath; who finds it there
// pulls out a stick, and keeps that for the rest of the hunt
export const STOOP = {
  above: 1.25, low: 0.85, // m up to which something has to be over a place, and how high a place may be, for that to help
  from: [0.6, 1.5], apart: 0.7, // m from the knee to the place; between two who kneel
  most: 3, chance: 0.7, hunch: 0.3, // how many go straight to where it vanished; how often one who searches looks under something, and how often just where it really is
  look: 2.6, sweep: 0.5, down: 2.4, keep: 0.5, again: 0.45, // s, rad; 1/s; s it may be out again before they get up; s until they look for a better place
  stare: 0.85, anew: 7, // s in which they only look it in the face; s until they are surprised like that again
};

// What the colleagues who take part bring along, in the order in which they join. All have a slipper as well
export const GEAR = ['slipper', 'trap', 'bomb'];

// Three who are not there in the morning. Each comes in through the main door with the `star`, is from then on among the
// first after the roach, and brings something of their own; the racket takes the place of the slipper. pace: times as fast as the
// others; worth: times as much fear when it frightens them. Once in, they stay until the last star is gone, then all three leave
export const STAFF = {
  cleaner: { star: 2, gear: 'spray', brave: true }, // nothing frightens her: she only gets angry
  manager: { star: 4, gear: 'zap', pace: 1.12, worth: 2, drops: 12 }, // s without the racket after that
  expert: { star: 5, gear: 'gun', pace: 0.55, worth: 3, drops: 12 }, // from the pest control company. A fright takes one star, and for these s his gun and his sight through things
};
// The exterminator never runs, but nothing hides the roach from his goggles: within `reach` he sees it through desks, panels
// and people, and only who gets further away than that is rid of him. The nest is the one place they do not look into.
// He has the biggest weapon, a gun full of poison: it reaches across the room, up walls and to the ceiling, and leaves a
// puddle of fog where it hits, but it needs a clear line. He shoots several times in a row, each shot to be dodged, and has to
// pump it up again then. And he calls: everybody near throws a slipper at the same moment, all around the roach, so that one
// leap is enough for all of them. The crowd makes room for him: nobody stands in his line, and all but the closest step back
// behind him
export const EXPERT = {
  reach: 8, finds: [0.8, 3.2], // m all around him, half the office; s until he is sure of what he sees through something, close by and at `reach`
  shots: 3, wind: 0.68, gap: 0.14, near: 1.6, tired: 2.8, // how many; s of all but the first, and between two; m up to which he walks closer; s he pumps
  over: [1.2, 2.2], arc: [0.12, 0.28], // m from which on he holds the gun overhead if an edge is in the way of his eyes, and how high that is; the shot comes down in an arc, from so far before the place and above it: no cabinet is a safe one
  hurry: 0.85, lane: 0.45, behind: 0.5, gives: 0.35, // times as fast as the others until he has come near; m to both sides of his line that are kept clear; m further away than he, for all but the closest; so much nearer than that and they step back
  knee: [0.6, 2.4], nozzle: 0.12, // like STOOP.from, his gun gets further than a stick; m above the floor: how low he holds the gun to get it in under a desk
  detour: [1.3, 2], // times the straight line, and m more than that: for a longer way he stays and shoots from where he is
  rounds: 2.5, covers: 4.5, again: 25, look: [0.9, 0.7], // while it is lost he goes through the whole office and never gives up: m between the places he goes to, m around him that are done then, s until he looks there again; s he stays, at least and how much more
  aside: [0.5, 0.85], shove: 1.7, // nobody holds him up: m the others keep from him, and in front of him when he walks; m/s
  call: 15, first: 4, helpers: 2, most: 7, hears: 5, volley: 1.3, ring: [0.2, 0.55], // s from one call to the next, and to the first; how many it takes, and how many throw at most; m from which; s until the slippers land, and how far around it (m)
};

export const PEOPLE = {
  walk: 1.05, door: 1.25, search: 1.15, chase: [0, 1.45, 1.6, 1.75, 1.85, 1.95], turn: 5.5, look: 7, // m/s, rad/s
  eye: { stand: 1.56, sit: 1.16, crouch: 0.5 },
  reach: 0.92, high: 2.15, // what a hand with a slipper gets to
  suspect: 3.2, pause: [1.2, 3],
  work: [6, 16], raise: [1, 2.2], // s that seated people look at their work, and round
};

// An attack shows its shadow first, follows the roach until `lock` before it lands, then stays where it is
export const STRIKE = {
  slap: { wind: [0, 1.0, 0.92, 0.86, 0.8, 0.75], lock: 0.36, radius: 0.085, rest: 0.85, harm: 50 },
  stomp: { wind: [0, 1.05, 0.96, 0.9, 0.84, 0.78], lock: 0.36, radius: 0.1, rest: 0.6, to: 0.95, leg: 0.5, harm: 50, share: 0.5 }, // on the floor, `share` of the times instead of the slipper; leg: how far the foot gets, until then they run on
  throw: { wind: [0, 1.2, 1.12, 1.05, 1, 0.95], lock: 0.42, radius: 0.075, rest: 2.4, from: 0.9, to: 3.6, high: 6.5, back: 1.1, harm: 40 }, // high: m they throw over the desks when it is on top of something; also at a roach that hangs on its line, which is no place to hide; back: m they stay away from below it, to have room for that
  cup: { wind: [0, 1.15, 1.08, 1, 0.92, 0.85], lock: 0.36, radius: 0.06, rest: 0.9, within: 1.5 },
  spray: { wind: 0.9, lock: 0.1, radius: 0.34, rest: 1.2, every: 6.5, to: 2.4, lasts: 4.5, grow: 1.1, drain: 8, row: [0, -0.45, 0.45] }, // clouds side by side, m: s they stay, their growth, what they take per s
  trap: { wind: 1, lock: 0.45, radius: 0.15, rest: 1.4, every: 7, from: 0.8, to: 3.4, lasts: 24, most: 4, half: [0.13, 0.085], tap: 0.18, drop: 0.25 }, // a sheet of glue that stays on the floor; half its sides; what a tap does to get off, and what is lost per s
  zap: { wind: [0, 1.05, 1, 0.95, 0.92, 0.9], lock: 0.36, radius: 0.15, rest: 2.4, reach: 1.25, lunge: 0.8, harm: 70, shock: 0.4 }, // a racket under current: wide, and the only thing that hits in the air; m he runs at it meanwhile; s longer without control
  gun: { wind: 1, lock: 0.4, radius: 0.16, rest: 0.8, to: 8, low: 2.6, harm: 65, lasts: 3.2, grow: 1.6, drain: 10, pool: 0.24 }, // low: from one knee; pool: radius of the fog it leaves
  bomb: { wind: 1.15, lock: 0.42, radius: 0.9, rest: 2, every: 18, from: 0.9, to: 3.6, lasts: 7.5, grow: 0.25, drain: 8 }, // a can of fog: slow to spread, but far
  poke: { wind: [0, 1.1, 1.02, 0.95, 0.88, 0.82], lock: 0.38, radius: 0.07, rest: 0.8, reach: 1.62, from: 0.4, upright: 1.35, harm: 40 }, // the stick, see STOOP: on one knee, and as far as `upright` on their feet
  pat: { wind: 0.95, lock: 0.36, radius: 0.07, harm: 20 }, // by the one it crawls on, see RIDE
  shake: { wind: 1.1, lock: 0, radius: 0 }, // the leg
  call: { wind: 1.1, lock: 0, radius: 0, rest: 1.6 }, // for the others, see EXPERT
  lead: [0, 0.7, 0.78, 0.86, 0.93, 1], // share of the roach's movement that is foreseen: running straight on gets it hit, a turn saves it
};

// The thrill of it. Once the ring is red, the blow comes down there, and who is in it has `time` s to get out: nobody reacts
// within its `lock`, so the world slows down until that much has passed. One leap aside then always saves it; a blow that was
// meant for the roach and missed counts as dodged, however it got away. Hits in a row that missed are a chain, which one hit breaks
export const DODGE = {
  kinds: ['slap', 'stomp', 'throw', 'zap', 'gun', 'cup', 'poke', 'pat'], near: 0.012, // m round the ring that still count as in it
  time: [0, 1, 0.88, 0.78, 0.7, 0.62], // s, real ones, by stars
  lasts: 0.2, // s in which nothing hits it, at least
  late: 0.45, // share of the time that is left, below which it is a close shave, worth `shave` times as much
  shave: 2,
  sun: 0.05, // what it gives to the great light
};

// Fear is what it is all about: mischief spreads it, and only what the roach brings home is its own. All of it counts times
// STARS.bonus and times the chain of dodges, `step` more for each of them up to `top`: it pays best with everybody behind it
export const FEAR = {
  scream: 80, // somebody it frightens. That sets off those around, `hop` s later each, and they others; how far and how many: upgrades.js
  face: 0.3, hop: 0.26, // m from the eyes at which it can frighten whoever it sits on
  top: 30, // up on a head, once a day for everybody
  dodge: 20, meal: 40, wreck: 10, price: 200, // something breaks: and one more for so many NT$
  step: 0.1, chain: 10,
  home: 150, // for every star that it brings home with it
};

// Blows (`harm` above) go to the armour first, and only what is left of them to the health; fog creeps under the armour.
// A `meal` gives some health back, never armour
export const HERO = { health: 100, armour: 100, low: 30, meal: 15, stun: 1.2, daze: 0.55, safe: 1.6 }; // s without control after a hit, `daze` while there is armour left, and s nothing can hurt it afterwards. The cup only comes once the armour is gone, just after the stun: one star leaves time to run, three do not

// On somebody's body. They neither see nor feel it there, wherever it climbs; those around them see it well. Once one of
// these has called out, and for `knows` s after the last look, it itches: they pat the place, or shake the leg if it is below
// the knee, or scream if it is on the head. Blows of the others that miss it hit the one it sits on.
export const RIDE = {
  itch: 3, less: 0.85, least: 1.5, calm: 0.15, // s until it itches, times that each time, not below; s regained per s without it
  fast: { shin: 1, thigh: 1, back: 1, arm: 1.3, front: 1.7, neck: 1.7, head: 1.7 }, // how much faster in front than on the back
  told: 0.75, knows: 5, // how far it itches at least once somebody has called out that it is there; s
  seen: 2.4, wide: deg(125), glance: 0.34, calmly: 0.6, // others this near (m) notice it there from the corner of the eye, unless the body is in between: half angle; gauges per s while it moves; share of that while it keeps still, and again at their work
  head: 0.45, panic: 3.6, again: 14, pace: 1.7, loud: 4.5, // s on the head until they scream; s they run about then, s until they do that again; m/s; m from which the others look
  oops: 0.36, sorry: 2, // m round the middle of who is hit instead; s in which the one who did it does not strike
};

// Something breaks. What is dearer than `dear` (NT$) raises the wanted level, by `least` up to `most` stars at `top`; done
// unseen it is remembered, no more than `blame`, and counts as soon as the roach is found
export const DAMAGE = { dear: 2500, least: 0.15, most: 0.6, top: 30000, blame: 0.9 };
// Whose it was gets up, looks there, and is the first after the roach, besides those who would be anyway. s it lasts; s they
// look round; m from which they notice; how much faster they run; how many more that makes
export const ANGER = { lasts: 25, look: 6, hears: 6, pace: 1.12, more: 1 };

// The great light: nobody sees anything for `blind` s. Ready at the start of a day, then it fills again in `wait` s, and by `meal` with everything eaten
export const SUN = { blind: 5, wait: 75, meal: 0.1 };

// The cable of the network: there are boxes with one on the walls. Bitten through, which takes `bite` s on the spot, everybody who
// works here stands still for `lasts` s; let go of before, it goes on from there within `keeps` s; not the three of STAFF. Mended after `wait` s. fear: for each of them; heat: stars
export const NET = { bite: 1.5, keeps: 8, near: 0.16, lasts: 9, wait: 50, fear: 15, heat: 0.4, comes: 6 }; // m; comes: m from which somebody goes to see what is wrong with it afterwards

// Under the cup: tap to get out, each time there is less time
export const CUP = { tap: 0.09, drop: 0.2, time: 5.5, less: 0.9, least: 2.8 };
