// node scripts/rider/build.mjs — models the rider and writes src/rider/assets/rider.glb: one skinned mesh per
// material on a flat skeleton (src/rider/body.js). Run it again after editing body.js or parts.js.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { BONES, CHAINS, REST, solve } from '../../src/rider/body.js';
import { parts } from './parts.js';

globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); }); } };

const started = Date.now(), rest = solve(REST);
for (const [name, { on, points }] of Object.entries(CHAINS)) points.slice(0, -1).forEach((p, i) => { rest[name + i] = { p: p.clone().applyQuaternion(rest[on].q).add(rest[on].p), q: rest[on].q }; });
const bones = BONES.map((name) => { const b = new THREE.Bone(); b.name = name; b.position.copy(rest[name].p); b.quaternion.copy(rest[name].q); return b; });

await MeshoptSimplifier.ready;
function thin(g, error) {
  if (!error) return g.index.array;
  const [index] = MeshoptSimplifier.simplify(new Uint32Array(g.index.array), new Float32Array(g.attributes.position.array), 3, 0, error, ['ErrorAbsolute']);
  return index;
}

const groups = {}, p = new THREE.Vector3(), q = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
for (const part of parts(rest)) {
  const g = part.geometry, out = (groups[part.material] ??= { position: [], normal: [], color: [], uv: [], joint: [], weight: [], index: [] }), map = new Map();
  const m = part.bone ? new THREE.Matrix4().compose(rest[part.bone].p, rest[part.bone].q, one) : new THREE.Matrix4(), turn = new THREE.Matrix3().setFromMatrix4(m);
  const { position, normal, color, uv } = g.attributes;
  for (const i of thin(g, part.error)) {
    if (!map.has(i)) {
      map.set(i, out.position.length / 3);
      p.fromBufferAttribute(position, i);
      const w = (part.weights ? part.weights(p.x, p.y, p.z, i) : [[part.bone, 1]]).filter(([, a]) => a > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((a, [, b]) => a + b, 0);
      let left = 255;
      for (let k = 3; k >= 0; k--) { const a = k ? Math.round(((w[k]?.[1] ?? 0) / sum) * 255) : left; left -= a; out.joint[map.get(i) * 4 + k] = w[k] ? BONES.indexOf(w[k][0]) : 0; out.weight[map.get(i) * 4 + k] = a; }
      out.position.push(...p.applyMatrix4(m).toArray());
      out.normal.push(...q.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().toArray());
      if (color) out.color.push(color.getX(i), color.getY(i), color.getZ(i)); else { const k = part.color ?? { r: 1, g: 1, b: 1 }; out.color.push(k.r, k.g, k.b); }
      out.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    out.index.push(map.get(i));
  }
}

const scene = new THREE.Scene(), root = new THREE.Group();
root.name = 'rider'; scene.add(root); root.add(...bones); root.updateMatrixWorld(true);
const skeleton = new THREE.Skeleton(bones);
let triangles = 0;
for (const [name, o] of Object.entries(groups)) {
  const g = new THREE.BufferGeometry(), count = o.position.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.position, 3));
  g.setAttribute('normal', new THREE.Int16BufferAttribute(o.normal.map((v) => Math.round(v * 32767)), 3, true));
  if (name === 'paint' || name === 'scarf') g.setAttribute('color', new THREE.Uint16BufferAttribute(o.color.map((v) => Math.round(v * 65535)), 3, true));
  if (name === 'eye' || name === 'wing') g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(o.joint, 4));
  g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(o.weight, 4, true));
  g.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(o.index) : new Uint16Array(o.index), 1));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ name }));
  mesh.name = name; root.add(mesh); mesh.bind(skeleton, new THREE.Matrix4());
  triangles += o.index.length / 3;
  console.log(name.padEnd(6), `${count} vertices, ${o.index.length / 3} triangles`);
}
const file = path.resolve(import.meta.dirname, '../../src/rider/assets/rider.glb');
const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(glb));
console.log(`rider.glb ${Math.round(glb.byteLength / 1024)} KB, ${triangles} triangles, ${BONES.length} bones, ${((Date.now() - started) / 1000).toFixed(1)} s`);
