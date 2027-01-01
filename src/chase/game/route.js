import { Vector3 } from 'three';
import { CEILING } from '../../office/layout.js';

// A way through the air to somewhere close by that is out of sight: aside, up, across and down again. That gets it out from
// under a desk and round the edge, and over a partition or a screen.
const OVER = [0.08, 0.25, 0.5, 0.9, 1.35]; // m above the higher end,
const ASIDE = [0, 0.1, 0.18, 0.28, 0.4, 0.55, 0.75, 1, 1.3], ROUND = 16; // and m to the side, in so many directions
const ROOM = [[0.024, 0.044], [0.01, 0.044], [0.01, 0.02]]; // m that have to be free all round, and above for the body; the next where there is no such way, out of the gap between a partition and a cabinet
const TRIES = 150;
const way = new Vector3(), one = new Vector3(), two = new Vector3(), hit = {};
let [wide, tall] = ROOM[0];

function clear(world, a, b) {
  const l = way.subVectors(b, a).length(); if (l < 1e-4) return true;
  way.divideScalar(l);
  const free = (ox, oy, oz) => !world.raycast(a.x + ox, a.y + oy, a.z + oz, way.x, way.y, way.z, l, hit);
  if (!free(0, 0, 0)) return false;
  one.set(0, 1, 0); if (Math.abs(way.y) > 0.9) one.set(1, 0, 0);
  one.cross(way).normalize().multiplyScalar(wide); two.crossVectors(way, one);
  return free(one.x, one.y, one.z) && free(-one.x, -one.y, -one.z) && free(two.x, two.y, two.z) && free(-two.x, -two.y, -two.z) && (Math.abs(way.y) > 0.9 || free(0, tall, 0));
}

// Where one gets away from `p` sideways: [{ at, long }], the nearest first
function exits(world, p) {
  const list = [];
  for (const aside of ASIDE) for (let k = 0; k < (aside ? ROUND : 1); k++) {
    const a = (k / ROUND) * Math.PI * 2, at = new Vector3(p.x + Math.cos(a) * aside, p.y, p.z + Math.sin(a) * aside);
    if (clear(world, p, at)) list.push({ at, long: aside });
  }
  return list;
}

// Points from `from` to `to`, both in the air, without the first; null when there is none
export function route(world, from, to) {
  for ([wide, tall] of ROOM) { const path = find(world, from, to); if (path) return path; }
  return null;
}

function find(world, from, to) {
  if (clear(world, from, to)) return [to.clone()];
  const ends = [exits(world, from), exits(world, to)], high = Math.max(from.y, to.y); let best = null, least = Infinity;
  for (const over of OVER) {
    const y = Math.min(high + over, CEILING - 0.06), rise = 2 * y - from.y - to.y, [a, b] = ends.map((list) => list.filter((o) => clear(world, o.at, o.top = new Vector3(o.at.x, y, o.at.z)))), pairs = [];
    for (const s of a) for (const e of b) pairs.push({ s, e, long: s.long + e.long + rise + s.top.distanceTo(e.top) });
    pairs.sort((p, q) => p.long - q.long);
    for (const { s, e, long } of pairs.slice(0, TRIES)) {
      if (long >= least) break;
      if (clear(world, s.top, e.top)) { least = long; best = [s.at, s.top, e.top, e.at, to.clone()]; }
    }
  }
  return best;
}
