// A draft of the rival, a huntsman spider on the skeleton of the rider. Nothing in the game uses it yet.
// node scripts/rider/rival/pose.mjs, then with a Python that has bpy: spider.py [part ...], and shot.py (see there)
// Writes node_modules/.cache/rival: skeleton.json (rest) and poses.json, where every bone is in each pose
import fs from 'node:fs';
import path from 'node:path';
import { BONES, D, REST, SIDES, resolve, solve } from '../../../src/rider/body.js';
import * as P from '../../../src/rider/poses.js';
import { rest } from '../skeleton.mjs';
import { BONES as GAME, REST_LEGS, rest as whole } from '../../../src/rider/rival-body.js';
const OUT = path.resolve(import.meta.dirname, '../../../node_modules/.cache/rival'); fs.mkdirSync(OUT, { recursive: true });
const dump = (all) => Object.fromEntries(BONES.filter((n) => all[n]).map((n) => [n, [all[n].p.toArray(), all[n].q.toArray(), all[n].s ?? 1]]));
const all = rest();
const game = whole(all); // those the game has
fs.writeFileSync(path.join(OUT, 'skeleton.json'), JSON.stringify({ D, rest: dump(all), chains: {}, parts: Object.keys(dump(all)), bones: GAME, legs: REST_LEGS.map((l) => l.map((p) => p.toArray())) }));
const poses = {
  rest: REST,
  // low and wide, one claw ahead, the other drawn back
  stance: resolve({ hip: [-0.04, 0.80, -0.04], hipR: [0.16, 0.34, -0.03], chestR: [0.14, 0.06, 0.05], headR: [-0.20, -0.34, 0.06],
    feet: [{ p: [0.42, 0, 0.34], r: [0, 0.55, 0] }, { p: [-0.42, 0, -0.30], r: [0, -0.5, 0] }],
    hands: [{ v: [0.34, -0.20, 0.72], pole: [0.9, -0.7, -0.3], palm: [-0.5, -0.5, 0.6], point: [0.05, 0.75, 0.65], curl: 0 }, { v: [-0.62, -0.62, -0.08], pole: [-0.9, 0.1, -0.8], palm: [0.8, 0, 0.5], curl: 1 }] }),
  stand: resolve({ hip: [-0.03, 0.965, 0], hipR: [0, 0.12, -0.05], chestR: [-0.05, -0.06, 0.06], headR: [0.06, -0.06, -0.02],
    feet: [{ p: [0.26, 0, 0.10], r: [0, 0.45, 0] }, { p: [-0.16, 0, -0.08], r: [0, -0.35, 0] }],
    hands: [{ v: [0.50, -0.80, 0.10], pole: [0.9, 0, -0.8], palm: [-1, 0, -0.2], curl: 0 }, { v: [-0.50, -0.80, 0.06], pole: [-0.9, 0, -0.8], palm: [1, 0, -0.2], curl: 1 }] }),
  // both guards up, the legs on its back do the stabbing
  stab: resolve({ hip: [0.02, 0.84, 0.05], hipR: [0.26, -0.30, 0.02], chestR: [0.16, -0.10, -0.03], headR: [-0.34, 0.34, 0], feet: [{ p: [0.30, 0, -0.36], r: [0, 0.6, 0] }, { p: [-0.30, 0, 0.40], r: [0, -0.15, 0] }],
    hands: [{ v: [0.36, -0.42, 0.42], pole: [0.9, -0.5, -0.4], palm: [-0.7, 0, 0.3], curl: 1 }, { v: [-0.34, -0.30, 0.48], pole: [-0.9, -0.5, -0.4], palm: [0.7, 0, 0.3], curl: 1 }] }),
  kick: resolve(P.kick), run: resolve(P.run(0.12, 0.6)), crawl: resolve(P.crawl(0.2)), swing: resolve(P.swingUp),
};
fs.writeFileSync(path.join(OUT, 'poses.json'), JSON.stringify(Object.fromEntries(Object.entries(poses).map(([k, c]) => [k, dump(solve(c))]))));
console.log(Object.keys(poses), BONES.length);
