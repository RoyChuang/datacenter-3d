import { DESK_H, PITCH, ROOM } from '../../office/layout.js';

// The part of the office the chase takes place in: all of it. nav.bin is made for this area, see scripts/chase/build.mjs
export const PLAY = { x: [ROOM.annexFar, ROOM.far], z: [ROOM.annexWindow - 0.02, ROOM.door] };
export const NEST = { x: 8.35, y: 0, z: 2.64 }; // a hole at the foot of the column
// From the corridor through the open wing of the main door
export const GATE = [{ x: -1.85, z: 7.45 }, { x: -2.5, z: 7.3 }, { x: -2.62, z: 6.3 }, { x: -2.45, z: 5.5 }];
// Boxes of the network on the walls, where the cable comes down to the floor. nx, nz: away from the wall
export const BOXES = [{ x: 3.1, y: 0, z: 6.5, nx: 0, nz: -1 }, { x: -10.49, y: 0, z: 1.9, nx: 1, nz: 0 }, { x: 16.39, y: 0, z: 2, nx: -1, nz: 0 }, { x: 6, y: 0, z: -3.06, nx: 0, nz: 1 }];

// Seat k of a row: the chair stands with its back to the next partition, people look towards -x. x, z: where the block starts and its middle
const seat = (k, side, { x, z } = { x: 0, z: 0 }) => ({ x: x + k * PITCH + 1.0, z: z + side * 0.93, yaw: -Math.PI / 2, gap: { x: x + k * PITCH + 1.17, z: z + side * 1.6 }, away: side > 0 ? 0 : Math.PI });
const SEATS = [seat(1, 1), seat(6, -1), seat(8, 1), seat(3, -1), seat(2, 1), seat(8, -1), seat(6, 1), seat(1, -1), seat(9, -1), seat(4, -1), seat(0, 1), seat(7, 1)];
const BACK = { x: -0.43, z: 4.06 }, FULL = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => (k === 5 ? [seat(k, 1, BACK)] : [seat(k, -1, BACK), seat(k, 1, BACK)])); // the block behind the nest: every chair is taken; the column stands in place 5
// Across the entrance the desks stand the other way round: place k counts towards the far wall, people look towards +x. z: the middle of the block
const ACROSS = { x: -2.95, blocks: [{ z: 0.07, sides: [1, -1], places: 4 }, { z: -3.8, sides: [1], places: 4 }, { x: -3.63, z: 4.06, sides: [1, -1], places: 2 }] };
const over = (k, side, { x = ACROSS.x, z }) => ({ x: x - k * PITCH - 1.0, z: z + side * 0.93, yaw: Math.PI / 2, gap: { x: x - k * PITCH - 1.17, z: z + side * 1.6 }, away: side > 0 ? 0 : Math.PI });
const [MIDDLE, WINDOW, DOOR] = ACROSS.blocks, FAR = [over(1, 1, MIDDLE), over(0, -1, DOOR), over(2, -1, MIDDLE), over(1, 1, WINDOW)];

// Desks that stand empty in the office, but where somebody works in the game: each gets one of these sets. [model, from the
// partition towards the chair, from the middle of the block towards the aisle, turned towards the aisle, { size, color }]
const SETS = [
  [['monitor', 0.24, 0.9, 0], ['keyboard', 0.55, 0.9, 0], ['mouse', 0.57, 1.18, 0], ['mug', 0.5, 0.54, 0, { color: 0xf0eee6 }]],
  [['laptop', 0.5, 0.93, 0], ['mouse', 0.55, 1.2, 0], ['tumbler', 0.36, 0.56, 0, { color: 0x3d5a80 }]],
  [['monitor', 0.25, 0.52, 0.25, { size: 0.92 }], ['monitor', 0.25, 1.1, -0.2, { size: 0.92 }], ['keyboard', 0.56, 0.86, 0, { color: 0xe8e8e6 }], ['mouse', 0.58, 1.14, 0]],
  [['laptop', 0.5, 0.98, -0.05], ['monitor', 0.24, 0.5, 0.3, { size: 0.96 }], ['mouse', 0.56, 1.25, 0], ['mug', 0.66, 0.5, 0, { color: 0x9ccf4a }]],
];
const SHOWN = ['code', 'browser', 'desktop', 'code2', 'wallpaper'], COLOR = { monitor: 0x18191b, laptop: 0xb9bdc2, keyboard: 0x1d1e21, mouse: 0x1c1d20 };
const BARE = [...[0, 1, 2, 3, 4].map((k) => seat(k, -1, BACK)), ...[1, 2, 3].map((k) => seat(k, 1, BACK)), ...FAR.slice(1)];
// [model, x, y, z, yaw, size, colour, picture on the screen], as in placements.json
let shown = 0;
export const DESKS = BARE.flatMap((s, i) => SETS[i % SETS.length].map(([model, u, v, turn, { size = 1, color = COLOR[model] } = {}]) => {
  const way = -Math.sin(s.yaw), side = s.away ? -1 : 1; // along the row, and which side of the block
  return [model, s.x + way * (u - 1), DESK_H, s.z + side * (v - 0.93), way > 0 ? -turn * side : Math.PI + turn * side, size, color, /^(monitor|laptop)$/.test(model) ? SHOWN[shown++ % SHOWN.length] : null];
}));
const ROUTES = [
  [[-1.6, 2.0], [4.5, 2.1], [10.5, 1.9], [15.6, 1.0], [15.2, -1.8], [9, -1.8], [3, -1.8], [-1.2, -1.6]],
  [[11.3, 5.9], [5.5, 5.9], [-1.7, 5.8], [-1.8, 2.1], [6.5, 1.9], [11.4, 2.1]],
  [[-9.6, 2], [-5.5, 2.1], [-2, 1.9], [-2.2, -1.7], [-6, -1.7], [-9.7, -1.5]], // round the desks across the entrance
  [[3, -1.8], [-1.4, -1.5], [-1.5, 2], [7, 2], [15.5, 1.5], [15.4, -1.8]],
  [[12.2, -2.2], [6.4, -1.8], [0.4, -2], [-1.8, 0.2], [0.8, -1.8], [7, -2.1]], // along the windows
  [[14.6, -1.8], [16, 0], [15.2, 1.9], [12.4, 1.8], [16, -0.4], [11, -2]], // round the far end
  [[13.6, 3.3], [13.4, 2.1], [10, 1.8], [4.2, 2.2], [11.8, 2.2]], // from the meeting room
];
const ROUNDS = { cleaner: [[-1.7, 3.5], [2.5, 2], [7.5, 1.9], [13, 2], [8, -1.9], [1, -1.8]], manager: [[-1.6, 1], [5, -1.8], [11, -1.8], [12, 2], [5, 2.1], [3, 5.8]], expert: [[-2.45, 5.5]] };

// How many sit in the block in the middle, how many across the entrance and how many walk about on each day; how much
// fear it takes until the nest is open; and how much food lies around at a time, and across the entrance besides. After the
// last day only the fear gets more
const DAYS = [
  { sit: 3, far: 2, walk: 3, need: 800, food: 10, more: 3 },
  { sit: 4, far: 2, walk: 4, need: 1400, food: 12, more: 3 },
  { sit: 4, far: 3, walk: 4, need: 2100, food: 14, more: 3 },
  { sit: 5, far: 3, walk: 5, need: 3000, food: 15, more: 4 },
  { sit: 5, far: 4, walk: 5, need: 4100, food: 16, more: 4 },
];
const MORE = 1100; // a day
export const plan = (day) => { const d = DAYS[Math.min(day, DAYS.length) - 1]; return { ...d, need: d.need + MORE * Math.max(0, day - DAYS.length) }; };
export const MOST = { people: 3 + FULL.length + Math.max(...DAYS.map((d) => d.sit + d.far + d.walk)), food: Math.max(...DAYS.map((d) => d.food + d.more)) };

// The people of a day: some at their desks, some walking about; on the cover only where they do not step on the hero
const ELSEWHERE = [ROUTES[4], ROUTES[2], [...ROUTES[4]].reverse()];
export function crowd(day, nav, poster = false) {
  const { sit, far, walk } = plan(day);
  const seated = [...SEATS.slice(0, sit), ...FAR.slice(0, far), ...FULL].map((s) => ({ seat: { ...s, out: nav.stand(s.gap.x, s.gap.z) } }));
  const walkers = (poster ? ELSEWHERE : ROUTES).slice(0, walk).map((r) => { const route = r.map(([x, z]) => nav.stand(x, z)); return { route, at: route[+(r === ROUTES[0] && !poster)], yaw: 1.57 }; }); // the first one is close to the nest
  return [...seated, ...walkers].map((g, id) => ({ id, ...g }));
}

// The three who only come once there are enough stars, in that order; `first`: the number the next guard gets
export const cast = (nav, first) => ['cleaner', 'manager', 'expert'].map((role, i) => ({ id: first + i, role, door: GATE, at: { ...GATE[0] }, route: ROUNDS[role].map(([x, z]) => nav.stand(x, z)) }));

const APART = 1.35; // m between two pieces of food
// Food stays for a while and then turns up somewhere else: s that it lies there, s until the next one, and how near the
// roach (m) it stays in any case, so that nobody runs for nothing; below `last` s it blinks
export const FRESH = { stay: [35, 80], gap: [1.5, 5], near: 1.8, last: 6 };
// Places for food on desk tops and on the floor beside them, not under the hands of the `people` who sit there; `across`:
// on the other side of the entrance; `taken`: what is there already, also the roach
export function larder(solid, random, count, people = [], across = false, taken = []) {
  const found = [], shift = taken.length ? Math.floor(random() * 3) : 0, tries = count * 150, hands = people.filter((p) => p.seat).map(({ seat }) => ({ x: seat.x + 0.47 * Math.sin(seat.yaw), z: seat.z }));
  for (let i = 0; i < tries && found.length < count; i++) {
    const block = across ? ACROSS.blocks[Math.floor(random() * 3)] : { x: 0, z: 0, sides: [1, -1], places: 10 }, k = Math.floor(random() * block.places), side = random() < 0.5 ? 1 : block.sides.at(-1), low = (found.length + shift) % 3 === 2;
    const along = k * PITCH + (low ? 0.9 + random() * 0.6 : 0.3 + random() * 1.1), x = across ? (block.x ?? ACROSS.x) - along : along, z = block.z + side * (low ? 1.5 + random() * 0.9 : 0.12 + random() * 0.9), top = low ? 0.4 : 1.1;
    const hit = solid.ray(x, top, z, x, -0.1, z);
    if (!hit || hit.ny < 0.98 || Math.abs(hit.y - (low ? 0 : 0.751)) > 0.008) continue;
    if ([[0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].some(([a, b]) => Math.abs((solid.ray(x + a, top, z + b, x + a, -0.1, z + b)?.y ?? 9) - hit.y) > 0.004)) continue;
    if ([...found, ...taken].some((f) => Math.hypot(f.x - x, f.z - z) < APART) || Math.hypot(x - NEST.x, z - NEST.z) < 1.2) continue;
    if (!low && hands.some((h) => Math.abs(h.x - x) < 0.3 && Math.abs(h.z - z) < 0.32)) continue;
    found.push({ x, y: hit.y, z });
  }
  return found;
}
