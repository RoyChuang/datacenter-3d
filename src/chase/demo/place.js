import { PITCH, ROOM } from '../../office/layout.js';

// The part of the office the chase takes place in; beyond it only empty desks were reconstructed
export const PLAY = { x: [-2.9, ROOM.far], z: [ROOM.window, ROOM.door] };
export const NEST = { x: 8.35, y: 0, z: 2.64 }; // a hole at the foot of the column

// Seat k of a row: the chair stands with its back to the next partition, people look towards -x
const seat = (k, side) => ({ x: k * PITCH + 1.0, z: side * 0.93, yaw: -Math.PI / 2, gap: { x: k * PITCH + 1.17, z: side * 1.6 }, away: side > 0 ? 0 : Math.PI });
const SEATS = [seat(1, 1), seat(6, -1), seat(8, 1), seat(3, -1)];
const ROUTES = [
  [[-1.6, 2.0], [4.5, 2.1], [10.5, 1.9], [15.6, 1.0], [15.2, -1.8], [9, -1.8], [3, -1.8], [-1.2, -1.6]],
  [[11.3, 5.9], [5.5, 5.9], [-1.7, 5.8], [-1.8, 2.1], [6.5, 1.9], [11.4, 2.1]],
  [[3, -1.8], [-1.4, -1.5], [-1.5, 2], [7, 2], [15.5, 1.5], [15.4, -1.8]],
];

// The people of a day: some at their desks, some walking about
export function crowd(day, nav) {
  const sit = Math.min(SEATS.length, 2 + (day > 2 ? 1 : 0) + (day > 4 ? 1 : 0)), go = Math.min(ROUTES.length, 2 + (day > 1 ? 1 : 0));
  const seated = SEATS.slice(0, sit).map((s) => ({ seat: { ...s, out: nav.stand(s.gap.x, s.gap.z) } }));
  const walkers = ROUTES.slice(0, go).map((r) => { const route = r.map(([x, z]) => nav.stand(x, z)); return { route, at: route[0], yaw: 1.57 }; });
  return [...seated, ...walkers].map((g, id) => ({ id, ...g }));
}

// Places for food: [x from, x to, z from, z to, height] of desk tops and of the floor below them
export function larder(solid, random, count) {
  const found = [], tries = count * 60;
  for (let i = 0; i < tries && found.length < count; i++) {
    const k = Math.floor(random() * 10), side = random() < 0.5 ? 1 : -1, low = found.length % 3 === 2, x = k * PITCH + (low ? 0.9 + random() * 0.6 : 0.3 + random() * 1.1), z = side * (low ? 1.5 + random() * 0.9 : 0.12 + random() * 0.9), top = low ? 0.4 : 1.1;
    const hit = solid.ray(x, top, z, x, -0.1, z);
    if (!hit || hit.ny < 0.98 || Math.abs(hit.y - (low ? 0 : 0.751)) > 0.008) continue;
    if ([[0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].some(([a, b]) => Math.abs((solid.ray(x + a, top, z + b, x + a, -0.1, z + b)?.y ?? 9) - hit.y) > 0.004)) continue;
    if (found.some((f) => Math.hypot(f.x - x, f.z - z) < 2.2) || Math.hypot(x - NEST.x, z - NEST.z) < 1.5) continue;
    found.push({ x, y: hit.y, z });
  }
  return found;
}
