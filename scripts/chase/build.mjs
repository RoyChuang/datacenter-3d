// node scripts/chase/build.mjs — prepares the office (npm run office) for the chase prototype:
//   src/chase/assets/office.bin  a light version of the model for phones, lightmap coordinates kept
//   src/chase/assets/world.bin   the surfaces to crawl on and to hide behind, and the map people walk by
// Both are gzipped containers, see src/chase/demo/pack.js.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { MeshoptSimplifier as S } from 'three/addons/libs/meshopt_simplifier.module.js';
import { PLAY } from '../../src/chase/demo/place.js';
import { readOffice } from './office.mjs';

const out = path.resolve(import.meta.dirname, '../../src/chase/assets'), started = Date.now();
fs.mkdirSync(out, { recursive: true });
await S.ready;
const office = await readOffice();

// ---------------- container ----------------
// u32 length of the JSON, JSON, then every array at a multiple of four
function pack(file, meta, arrays) {
  const list = [], chunks = []; let at = 0;
  for (const [key, a] of Object.entries(arrays)) { const bytes = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (bytes.length % 4)) % 4; list.push([key, a.constructor.name, at, a.length]); chunks.push(bytes, Buffer.alloc(pad)); at += bytes.length + pad; }
  let head = Buffer.from(JSON.stringify({ ...meta, arrays: list })); head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)]);
  const size = Buffer.alloc(4); size.writeUInt32LE(head.length);
  const whole = Buffer.concat([size, head, ...chunks]), gz = zlib.gzipSync(whole, { level: 9 });
  fs.writeFileSync(path.join(out, file), gz);
  console.log(file, `${Math.round(whole.length / 1024)} KB, ${Math.round(gz.length / 1024)} KB gzipped`);
}
const LO = [-10.8, -0.3, -4.1], SPAN = 27.6; // one scale for all axes, 0.4 mm steps
const place = (v, k) => Math.round(((v - LO[k]) / SPAN) * 65535);

// ---------------- what is drawn ----------------
const SEEN_FROM_ABOVE = /^(slab|cut|daylight)$/, MAPPED = /^(floor|ceiling|vent|wire|louver|louverOff|pic_.*|screen_.*|m_pic|m_snack|m_pouch|m_weave|outside)$/;
const arrays = {}, meshes = []; let drawn = 0, kept = 0;
for (const p of office) {
  if (SEEN_FROM_ABOVE.test(p.material)) continue;
  const n = p.position.length / 3, parts = [['normal', 3, 0.5], ['uv', 2, 0.2], ['light', 2, 12], ['color', 3, 0.5]].filter(([k]) => p[k]), stride = parts.reduce((s, [, c]) => s + c, 0);
  const attributes = new Float32Array(n * stride), weights = []; let at = 0;
  for (const [k, c, w] of parts) { for (let i = 0; i < n; i++) for (let j = 0; j < c; j++) attributes[i * stride + at + j] = p[k][i * c + j]; for (let j = 0; j < c; j++) weights.push(w); at += c; }
  const flat = p.material === 'leaves' || p.material === 'outside' || p.index.length < 300;
  // A collapse across a seam of the lightmap shows as stripes, all the more on things as small as the hero
  let size = 0; for (let k = 0; k < 3; k++) { let lo = 1e9, hi = -1e9; for (let i = k; i < p.position.length; i += 3) { lo = Math.min(lo, p.position[i]); hi = Math.max(hi, p.position[i]); } size = Math.max(size, hi - lo); }
  const index = flat ? p.index : S.simplifyWithAttributes(p.index, p.position, 3, attributes, stride, weights, null, 0, Math.min(p.places ? 0.004 : 0.005, size * 0.02), ['ErrorAbsolute', 'Permissive', 'Prune'])[0];
  // Merged layers are cut into slices along the room, so that what is behind the camera can be skipped
  const slices = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const x = (p.position[index[i] * 3] + p.position[index[i + 1] * 3] + p.position[index[i + 2] * 3]) / 3, s = p.places || p.material === 'floor' || p.material === 'ceiling' ? 0 : Math.floor((x - LO[0]) / 4.6);
    if (!slices.has(s)) slices.set(s, []);
    slices.get(s).push(index[i], index[i + 1], index[i + 2]);
  }
  for (const [, list] of slices) {
    const map = new Map(), order = [];
    const idx = list.map((i) => { if (!map.has(i)) { map.set(i, order.length); order.push(i); } return map.get(i); });
    const id = meshes.length, m = order.length, scale = p.places ? 2 : SPAN, lo = p.places ? [-1, -0.2, -1] : LO;
    if (m > 65535) throw new Error(`${p.name}/${p.material}: ${m} vertices in one slice`);
    arrays[`${id}p`] = Uint16Array.from({ length: m * 3 }, (_, i) => Math.round(Math.min(1, Math.max(0, (p.position[order[(i / 3) | 0] * 3 + (i % 3)] - lo[i % 3]) / scale)) * 65535));
    if (p.normal && !p.places) { /* the light is baked: normals are not needed for anything but reflections */ }
    if (p.uv && MAPPED.test(p.material)) arrays[`${id}u`] = Float32Array.from({ length: m * 2 }, (_, i) => p.uv[order[i >> 1] * 2 + (i & 1)]);
    if (p.light) arrays[`${id}l`] = Uint16Array.from({ length: m * 2 }, (_, i) => Math.round(Math.min(1, Math.max(0, p.light[order[i >> 1] * 2 + (i & 1)])) * 65535));
    if (p.color) arrays[`${id}c`] = Uint8Array.from({ length: m * 3 }, (_, i) => Math.round(Math.sqrt(Math.min(1, Math.max(0, p.color[order[(i / 3) | 0] * 3 + (i % 3)]))) * 255)); // square root: more steps for the dark
    arrays[`${id}i`] = Uint16Array.from(idx);
    meshes.push({ layer: p.name, material: p.material, color: p.source.pbrMetallicRoughness?.baseColorFactor?.slice(0, 3) ?? [1, 1, 1], lo, scale, places: p.places?.map(([, ...v]) => v) });
  }
  drawn += (p.index.length / 3) * (p.places?.length ?? 1); kept += (index.length / 3) * (p.places?.length ?? 1);
}
console.log(`drawn: ${Math.round(kept / 1000)}k triangles of ${Math.round(drawn / 1000)}k`);
pack('office.bin', { meshes }, arrays);

// ---------------- what is solid ----------------
const IGNORE = /^(slab|cut|daylight|outside|leaves|hall|hallGlow|wire|glow|louver|louverOff|vent|m_film|m_weave)$/, points = [], faces = [], seen = new Map();
const vertex = (x, y, z) => { const a = place(x, 0), b = place(y, 1), c = place(z, 2), key = a * 4294967296 + b * 65536 + c; if (!seen.has(key)) { seen.set(key, points.length / 3); points.push(a, b, c); } return seen.get(key); };
for (const p of office) {
  if (IGNORE.test(p.material)) continue;
  const [index] = S.simplify(p.index, p.position, 3, 0, p.places ? 0.009 : 0.006, ['ErrorAbsolute', 'Prune']);
  for (const [, px, py, pz, yaw, size] of p.places ?? [[0, 0, 0, 0, 0, 1]]) {
    if (p.places && px < PLAY.x[0] - 1) continue;
    const c = Math.cos(yaw) * size, s = Math.sin(yaw) * size;
    for (let i = 0; i < index.length; i += 3) {
      const t = [0, 1, 2].map((k) => { const q = index[i + k] * 3, x = p.position[q], z = p.position[q + 2]; return [px + x * c + z * s, py + p.position[q + 1] * size, pz - x * s + z * c]; });
      if (Math.max(t[0][0], t[1][0], t[2][0]) < PLAY.x[0] - 0.5) continue;
      const f = t.map((v) => vertex(...v));
      if (f[0] !== f[1] && f[1] !== f[2] && f[0] !== f[2]) faces.push(...f);
    }
  }
}

// ---------------- where people can walk ----------------
const CELL = 0.1, nx = Math.ceil((PLAY.x[1] - PLAY.x[0]) / CELL), nz = Math.ceil((PLAY.z[1] - PLAY.z[0]) / CELL), blocked = new Uint8Array(nx * nz), BODY = 0.21;
const real = (i, k) => LO[k] + (points[i * 3 + k] / 65535) * SPAN;
function clip(poly, k, limit, side) { const r = []; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], da = (a[k] - limit) * side, db = (b[k] - limit) * side; if (da >= 0) r.push(a); if (da >= 0 !== db >= 0) { const t = da / (da - db); r.push(a.map((v, j) => v + (b[j] - v) * t)); } }); return r; }
function near(px, pz, poly) { // distance of a point to a flat polygon seen from above
  let inside = true, sign = 0, best = 1e9;
  for (let i = 0; i < poly.length; i++) {
    const [ax, , az] = poly[i], [bx, , bz] = poly[(i + 1) % poly.length], ex = bx - ax, ez = bz - az, wx = px - ax, wz = pz - az, l = ex * ex + ez * ez, t = l ? Math.min(1, Math.max(0, (wx * ex + wz * ez) / l)) : 0, c = ex * wz - ez * wx;
    best = Math.min(best, Math.hypot(wx - ex * t, wz - ez * t));
    if (Math.abs(c) > 1e-9) { if (sign && Math.sign(c) !== sign) inside = false; sign = Math.sign(c); }
  }
  return inside && sign ? 0 : best;
}
for (let f = 0; f < faces.length; f += 3) {
  let poly = [0, 1, 2].map((c) => [0, 1, 2].map((k) => real(faces[f + c], k)));
  poly = clip(poly, 1, 0.14, 1); if (poly.length) poly = clip(poly, 1, 1.8, -1);
  if (poly.length < 2) continue;
  const xs = poly.map((v) => v[0]), zs = poly.map((v) => v[2]), cell = (v, lo) => Math.floor((v - lo) / CELL);
  for (let i = Math.max(0, cell(Math.min(...xs) - BODY, PLAY.x[0])); i <= Math.min(nx - 1, cell(Math.max(...xs) + BODY, PLAY.x[0])); i++) for (let j = Math.max(0, cell(Math.min(...zs) - BODY, PLAY.z[0])); j <= Math.min(nz - 1, cell(Math.max(...zs) + BODY, PLAY.z[0])); j++) {
    if (!blocked[j * nx + i] && near(PLAY.x[0] + (i + 0.5) * CELL, PLAY.z[0] + (j + 0.5) * CELL, poly) < BODY) blocked[j * nx + i] = 1;
  }
}
// Only what hangs together with the aisle counts
const start = Math.floor((1.95 - PLAY.z[0]) / CELL) * nx + Math.floor((5 - PLAY.x[0]) / CELL), open = new Uint8Array(nx * nz), todo = [start]; open[start] = 1;
while (todo.length) { const c = todo.pop(), i = c % nx; for (const [d, ok] of [[1, i < nx - 1], [-1, i > 0], [nx, c < nx * (nz - 1)], [-nx, c >= nx]]) if (ok && !open[c + d] && !blocked[c + d]) { open[c + d] = 1; todo.push(c + d); } }
console.log(`solid: ${faces.length / 3} triangles, ${points.length / 3} points; people can stand in ${open.reduce((a, b) => a + b, 0)} of ${nx * nz} cells`);
pack('world.bin', { lo: LO, span: SPAN, nav: { nx, nz, cell: CELL, x: PLAY.x[0], z: PLAY.z[0] } }, { points: new Uint16Array(points), faces: new Uint32Array(faces), open });
if (process.argv.includes('--map')) for (let j = 0; j < nz; j += 2) console.log(Array.from({ length: nx / 1 | 0 }, (_, i) => (open[j * nx + i] ? '.' : blocked[j * nx + i] ? '#' : 'o')).join(''));
console.log(`${((Date.now() - started) / 1000).toFixed(1)} s`);
