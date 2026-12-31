// Writes the measured office as plain geometry for Blender (see bake.py):
// <out>/office.json (layers, materials, placements, lights) + <out>/office.bin (float32 / uint32 arrays)
import fs from 'node:fs';
import path from 'node:path';
import { collectOffice } from './room.js';

const out = path.resolve(process.argv[2]);
fs.mkdirSync(out, { recursive: true });

const office = collectOffice();
const chunks = [];
let offset = 0;
const push = (array) => {
  chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
  const at = offset;
  offset += array.byteLength;
  return [at, array.length];
};

const meshes = office.merged().map(({ layer, material, geometry }) => {
  const { position, normal, uv, color } = geometry.attributes;
  return {
    layer, material, triangles: geometry.index.count / 3,
    position: push(new Float32Array(position.array)), normal: push(new Float32Array(normal.array)),
    uv: push(new Float32Array(uv.array)), color: push(new Float32Array(color.array)), index: push(new Uint32Array(geometry.index.array)),
  };
});
fs.writeFileSync(path.join(out, 'office.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(out, 'office.json'), JSON.stringify({ meshes, placements: office.placements }, null, 1));

for (const m of meshes) console.log(`${m.layer}/${m.material}`.padEnd(24), m.triangles);
const count = {};
for (const p of office.placements) count[p.model] = (count[p.model] ?? 0) + 1;
console.log(count, 'triangles', meshes.reduce((n, m) => n + m.triangles, 0));
