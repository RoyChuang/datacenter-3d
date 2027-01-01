import { PITCH, ROOM } from '../../office/layout.js';

// The part of the office the chase takes place in; beyond it only empty desks were reconstructed
export const PLAY = { x: [-2.9, ROOM.far], z: [ROOM.window, ROOM.door] };
export const NEST = { x: 8.35, y: 0, z: 2.64 }; // a hole at the foot of the column

// Seat k of a row: the chair stands with its back to the next partition, people look towards -x. x, z: where the block starts and its middle
const seat = (k, side, { x, z } = { x: 0, z: 0 }) => ({ x: x + k * PITCH + 1.0, z: z + side * 0.93, yaw: -Math.PI / 2, gap: { x: x + k * PITCH + 1.17, z: z + side * 1.6 }, away: side > 0 ? 0 : Math.PI });
const SEATS = [seat(1, 1), seat(6, -1), seat(8, 1), seat(3, -1), seat(2, 1), seat(8, -1), seat(6, 1), seat(1, -1), seat(9, -1), seat(4, -1), seat(0, 1), seat(7, 1)];
const BACK = { x: -0.43, z: 4.06 }, FULL = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => (k === 5 ? [seat(k, 1, BACK)] : [seat(k, -1, BACK), seat(k, 1, BACK)])); // the block behind the nest: every chair is taken; the column stands in place 5
const ROUTES = [
  [[-1.6, 2.0], [4.5, 2.1], [10.5, 1.9], [15.6, 1.0], [15.2, -1.8], [9, -1.8], [3, -1.8], [-1.2, -1.6]],
  [[11.3, 5.9], [5.5, 5.9], [-1.7, 5.8], [-1.8, 2.1], [6.5, 1.9], [11.4, 2.1]],
  [[3, -1.8], [-1.4, -1.5], [-1.5, 2], [7, 2], [15.5, 1.5], [15.4, -1.8]],
  [[12.2, -2.2], [6.4, -1.8], [0.4, -2], [-1.8, 0.2], [0.8, -1.8], [7, -2.1]], // along the windows
  [[14.6, -1.8], [16, 0], [15.2, 1.9], [12.4, 1.8], [16, -0.4], [11, -2]], // round the far end
  [[13.6, 3.3], [13.4, 2.1], [10, 1.8], [4.2, 2.2], [11.8, 2.2]], // from the meeting room
];

// How many sit in the block in the middle and how many walk about on each day, and how much food there is: what it takes
// to be full, and what lies around in all. From the last day on it stays the same
const DAYS = [
  { sit: 5, walk: 3, need: 5, food: 10 },
  { sit: 6, walk: 4, need: 6, food: 12 },
  { sit: 7, walk: 4, need: 8, food: 14 },
  { sit: 8, walk: 5, need: 9, food: 15 },
  { sit: 9, walk: 5, need: 10, food: 16 },
];
export const plan = (day) => DAYS[Math.min(day, DAYS.length) - 1];
export const MOST = { people: FULL.length + Math.max(...DAYS.map((d) => d.sit + d.walk)), food: Math.max(...DAYS.map((d) => d.food)) };

// The people of a day: some at their desks, some walking about
export function crowd(day, nav) {
  const { sit, walk } = plan(day);
  const seated = [...SEATS.slice(0, sit), ...FULL].map((s) => ({ seat: { ...s, out: nav.stand(s.gap.x, s.gap.z) } }));
  const walkers = ROUTES.slice(0, walk).map((r) => { const route = r.map(([x, z]) => nav.stand(x, z)); return { route, at: route[0], yaw: 1.57 }; });
  return [...seated, ...walkers].map((g, id) => ({ id, ...g }));
}

const APART = 1.35; // m between two pieces of food
// Places for food on desk tops and on the floor beside them, not under the hands of the `people` who sit there
export function larder(solid, random, count, people = []) {
  const found = [], tries = count * 150, hands = people.filter((p) => p.seat).map(({ seat }) => ({ x: seat.x - 0.47, z: seat.z }));
  for (let i = 0; i < tries && found.length < count; i++) {
    const k = Math.floor(random() * 10), side = random() < 0.5 ? 1 : -1, low = found.length % 3 === 2, x = k * PITCH + (low ? 0.9 + random() * 0.6 : 0.3 + random() * 1.1), z = side * (low ? 1.5 + random() * 0.9 : 0.12 + random() * 0.9), top = low ? 0.4 : 1.1;
    const hit = solid.ray(x, top, z, x, -0.1, z);
    if (!hit || hit.ny < 0.98 || Math.abs(hit.y - (low ? 0 : 0.751)) > 0.008) continue;
    if ([[0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].some(([a, b]) => Math.abs((solid.ray(x + a, top, z + b, x + a, -0.1, z + b)?.y ?? 9) - hit.y) > 0.004)) continue;
    if (found.some((f) => Math.hypot(f.x - x, f.z - z) < APART) || Math.hypot(x - NEST.x, z - NEST.z) < 1.2) continue;
    if (!low && hands.some((h) => Math.abs(h.x - x) < 0.3 && Math.abs(h.z - z) < 0.32)) continue;
    found.push({ x, y: hit.y, z });
  }
  return found;
}
