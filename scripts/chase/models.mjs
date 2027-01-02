// node scripts/chase/models.mjs — the colleagues, the slipper, the food and the plug: modelled in Blender (people.py,
// things.py), then made light enough for phones:
//   src/chase/assets/people.glb   one mesh per person; the alpha of its colours is the number of the part, see PARTS
//   src/chase/assets/things.glb
// With the name of a folder that has people.glb and things.glb from Blender, only the second half is done.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js';
import { findBlender } from '../office/blender.mjs';
import { PARTS } from '../../src/chase/game/parts.js';

const here = import.meta.dirname, out = path.resolve(here, '../../src/chase/assets');
const KEEP = { people: [0.42, 0.0016], things: [0.6, 0.00012] }; // share of the triangles, and m by which the surface may move
await S.ready;
let work = process.argv[2];
if (!work) {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'chase-models-'));
  for (const name of ['people', 'things']) {
    const { status, error } = spawnSync(findBlender(), ['-b', '--factory-startup', '--python-exit-code', '1', '-P', path.join(here, `${name}.py`), '--', path.join(work, `${name}.glb`)], { stdio: 'inherit' });
    if (error) console.error(`無法執行 Blender：${error.message}。請安裝 Blender，或用環境變數 BLENDER 指定執行檔位置`);
    if (status !== 0) process.exit(status ?? 1);
  }
}
for (const name of ['people', 'things']) lighten(name);

function lighten(name) {
  const data = fs.readFileSync(path.join(work, `${name}.glb`)), size = data.readUInt32LE(12), doc = JSON.parse(data.subarray(20, 20 + size)), binary = data.subarray(28 + size);
  const views = [], accessors = [], chunks = []; let length = 0, before = 0, after = 0;
  const KIND = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const read = (i) => { const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], at = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), n = a.count * WIDTH[a.type], K = KIND[a.componentType]; return new K(binary.buffer.slice(binary.byteOffset + at, binary.byteOffset + at + n * K.BYTES_PER_ELEMENT)); };
  // stride: bytes per element, a multiple of four
  const write = (array, type, count, { stride, target, ...more } = {}) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), fill = -bytes.length & 3;
    views.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...(stride && { byteStride: stride }), ...(target && { target }) });
    chunks.push(bytes, Buffer.alloc(fill)); length += bytes.length + fill;
    accessors.push({ bufferView: views.length - 1, componentType: Number(Object.keys(KIND).find((k) => KIND[k] === array.constructor)), count, type, ...more });
    return accessors.length - 1;
  };
  const [share, error] = KEEP[name];

  for (const mesh of doc.meshes) {
    const pieces = mesh.primitives.map((p) => {
      const at = p.attributes, position = read(at.POSITION), normal = read(at.NORMAL), n = position.length / 3, color = read(at.COLOR_0), wide = color.length / n, most = color instanceof Float32Array ? 1 : color instanceof Uint16Array ? 65535 : 255;
      const index = Uint32Array.from(read(p.indices)), attributes = new Float32Array(n * 6);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { attributes[i * 6 + k] = normal[i * 3 + k]; attributes[i * 6 + 3 + k] = color[i * wide + k] / most; }
      const unit = name === 'people' ? 0.02 : 0.0012; // m that a completely different normal counts as
      // Where two colours meet on what somebody wears, the line stays as it is
      const lock = new Uint8Array(n); let lines = 0;
      if (name === 'people' && doc.materials[p.material].name.startsWith('detail')) for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = index.subarray(i, i + 3); let most = 0; for (let k = 3; k < 6; k++) { const v = [a, b, c].map((j) => attributes[j * 6 + k]); most = Math.max(most, Math.max(...v) - Math.min(...v)); }
        if (most > 0.2) { lock[a] = lock[b] = lock[c] = 1; lines++; }
      }
      const wanted = lines + Math.max(120, Math.round((index.length / 3 - lines) * share));
      const [kept] = S.simplifyWithAttributes(index, position, 3, attributes, 6, [0.5, 0.5, 0.5, 1, 1, 1].map((w) => w * unit), lines ? lock : null, Math.min(index.length, wanted * 3), error, ['ErrorAbsolute']);
      before += index.length / 3; after += kept.length / 3;
      return { material: p.material, name: doc.materials[p.material].name.replace(/\.\d+$/, ''), position, attributes, kept, joints: at.JOINTS_0 === undefined ? null : read(at.JOINTS_0), weights: at.WEIGHTS_0 === undefined ? null : read(at.WEIGHTS_0) };
    });
    // A person is one mesh with one material
    mesh.primitives = (name === 'people' ? [pieces] : pieces.map((p) => [p])).map((group) => {
      const corners = [], index = []; // [piece, vertex]
      for (const piece of group) { const map = new Map(); for (const i of piece.kept) { if (!map.has(i)) { map.set(i, corners.length); corners.push([piece, i]); } index.push(map.get(i)); } }
      const n = corners.length, position = new Float32Array(n * 3), normal = new Int8Array(n * 4), color = new Uint8Array(n * 4);
      corners.forEach(([p, i], k) => {
        position.set(p.position.subarray(i * 3, i * 3 + 3), k * 3);
        for (let c = 0; c < 3; c++) { normal[k * 4 + c] = Math.round(Math.min(1, Math.max(-1, p.attributes[i * 6 + c])) * 127); color[k * 4 + c] = Math.round(Math.min(1, Math.sqrt(p.attributes[i * 6 + 3 + c])) * 255); } // square root: more steps for the dark
        color[k * 4 + 3] = name === 'people' ? PARTS.indexOf(p.name) : 255;
        if (name === 'people' && !PARTS.includes(p.name)) throw new Error(`PARTS has no ${p.name}`);
      });
      const range = [0, 1, 2].map((c) => { let lo = Infinity, hi = -Infinity; for (let i = c; i < n * 3; i += 3) { lo = Math.min(lo, position[i]); hi = Math.max(hi, position[i]); } return [lo, hi]; });
      const target = 34962, attributes = { POSITION: write(position, 'VEC3', n, { target, min: range.map(([lo]) => lo), max: range.map(([, hi]) => hi) }), NORMAL: write(normal, 'VEC3', n, { target, stride: 4, normalized: true }), COLOR_0: write(color, 'VEC4', n, { target, normalized: true }) };
      if (group[0].joints) { attributes.JOINTS_0 = write(Uint8Array.from(corners.flatMap(([p, i]) => [...p.joints.subarray(i * 4, i * 4 + 4)])), 'VEC4', n, { target }); attributes.WEIGHTS_0 = write(Uint8Array.from(corners.flatMap(([p, i]) => [...p.weights.subarray(i * 4, i * 4 + 4)])), 'VEC4', n, { target, normalized: true }); }
      return { attributes, indices: write(Uint16Array.from(index), 'SCALAR', index.length, { target: 34963 }), material: group[0].material };
    });
  }
  for (const skin of doc.skins ?? []) { const a = read(skin.inverseBindMatrices); skin.inverseBindMatrices = write(a, 'MAT4', a.length / 16); }
  const used = [...new Set(doc.meshes.flatMap((m) => m.primitives.map((p) => p.material)))];
  doc.materials = used.map((i) => doc.materials[i]); for (const m of doc.meshes) for (const p of m.primitives) p.material = used.indexOf(p.material);
  Object.assign(doc, { accessors, bufferViews: views, buffers: [{ byteLength: length }], extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'] });
  let head = Buffer.from(JSON.stringify(doc)); head = Buffer.concat([head, Buffer.alloc(-head.length & 3, 32)]);
  const part = (kind, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.write(kind, 4, 'latin1'); return Buffer.concat([h, body]); };
  const body = Buffer.concat([part('JSON', head), part('BIN\0', Buffer.concat(chunks))]), start = Buffer.alloc(12); start.write('glTF'); start.writeUInt32LE(2, 4); start.writeUInt32LE(12 + body.length, 8);
  fs.writeFileSync(path.join(out, `${name}.glb`), Buffer.concat([start, body]));
  console.log(`${name}.glb: ${Math.round(after)} of ${before} triangles, ${Math.round((12 + body.length) / 1024)} KB`);
}
