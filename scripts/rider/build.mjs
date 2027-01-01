// node scripts/rider/build.mjs — models the rider in Blender (model.py), bakes its textures (bake.py) and writes
// src/rider/assets: rider.glb, one skinned mesh per material on a flat skeleton (src/rider/body.js), and the pictures.
// About two minutes. Run it again after editing body.js or the two scripts; with `cloak` it only draws the cloak anew.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { BONES } from '../../src/rider/body.js';
import { findBlender } from '../office/blender.mjs';
import { OUT, rest, write } from './skeleton.mjs';

globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); }); } };

const started = Date.now(), only = process.argv.slice(2), assets = path.resolve(import.meta.dirname, '../../src/rider/assets');
const blender = (script) => execFileSync(findBlender(), ['-b', '--factory-startup', '--python-exit-code', '1', '-P', path.join(import.meta.dirname, script), '--', OUT, ...only], { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 });
const done = (what) => console.log(what, `${((Date.now() - started) / 1000).toFixed(0)} s`);

fs.mkdirSync(assets, { recursive: true });
if (!only.includes('glb')) {
  if (!only.length) { write(); blender('model.py'); done('modelled'); }
  blender('bake.py'); done('baked');
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.webp')) fs.copyFileSync(path.join(OUT, f), path.join(assets, f));
}

const at = rest(), bones = BONES.map((name) => { const b = new THREE.Bone(); b.name = name; b.position.copy(at[name].p); b.quaternion.copy(at[name].q); return b; });
const scene = new THREE.Scene(), root = new THREE.Group();
root.name = 'rider'; scene.add(root); root.add(...bones); root.updateMatrixWorld(true);
const skeleton = new THREE.Skeleton(bones), bin = fs.readFileSync(path.join(OUT, 'body.bin')), meta = JSON.parse(fs.readFileSync(path.join(OUT, 'body.json'), 'utf8'));
let triangles = 0;
for (const [name, parts] of Object.entries(meta)) {
  const read = (key, Type) => { const [from, count] = parts[key]; return new Type(bin.buffer.slice(bin.byteOffset + from, bin.byteOffset + from + count * Type.BYTES_PER_ELEMENT)); };
  const g = new THREE.BufferGeometry(), index = read('index', Uint32Array), position = read('position', Float32Array);
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Int16BufferAttribute(read('normal', Float32Array).map((v) => Math.round(v * 32767)), 3, true));
  g.setAttribute('uv', new THREE.Uint16BufferAttribute(read('uv', Float32Array).map((v) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 65535)), 2, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(read('skinIndex', Uint8Array), 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(read('skinWeight', Uint8Array), 4, true));
  g.setIndex(new THREE.BufferAttribute(position.length / 3 > 65535 ? index : new Uint16Array(index), 1));
  const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ name }));
  mesh.name = name; root.add(mesh); mesh.bind(skeleton, new THREE.Matrix4());
  triangles += index.length / 3;
}
const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
fs.writeFileSync(path.join(assets, 'rider.glb'), Buffer.from(glb));
console.log(`rider.glb ${Math.round(glb.byteLength / 1024)} KB, ${triangles} triangles, ${BONES.length} bones; pictures ${fs.readdirSync(assets).filter((f) => f.endsWith('.webp')).map((f) => `${f} ${Math.round(fs.statSync(path.join(assets, f)).size / 1024)}`).join(', ')} KB`); done('all');
