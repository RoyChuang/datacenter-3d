// The bones of the rider as Blender needs them: src/rider/body.js → skeleton.json
import fs from 'node:fs';
import path from 'node:path';
import { BONES, CHAINS, D, REST, solve } from '../../src/rider/body.js';

export const OUT = path.resolve(import.meta.dirname, '../../node_modules/.cache/rider');

// Where every bone is in the pose the model is built in, the antennae too
export function rest() {
  const all = solve(REST);
  for (const [name, { on, points }] of Object.entries(CHAINS)) points.slice(0, -1).forEach((p, i) => { all[name + i] = { p: p.clone().applyQuaternion(all[on].q).add(all[on].p), q: all[on].q }; });
  for (const [n, s] of [['palmL', 1], ['palmR', -1]]) all[n] = { ...all[n], p: all[n].p.clone().setX(all[n].p.x + s * 0.3) }; // the open hands beside the fists, or each would be baked with the shade of the other
  return all;
}

export function write() {
  const all = rest();
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'skeleton.json'), JSON.stringify({
    D, rest: Object.fromEntries(BONES.map((n) => [n, [all[n].p.toArray(), all[n].q.toArray()]])),
    chains: Object.fromEntries(Object.entries(CHAINS).map(([n, c]) => [n, c.points.map((p) => p.clone().applyQuaternion(all[c.on].q).add(all[c.on].p).toArray())])),
  }));
}
