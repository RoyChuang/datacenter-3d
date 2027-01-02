import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); }); } };

// body.json and body.bin of bake.py in `folder` → one skinned mesh per material on a flat skeleton. bones: names; at: where
// each of them is in the pose the model is built in. Returns { glb, triangles }
export async function pack(folder, name, bones, at) {
  const list = bones.map((n) => { const b = new THREE.Bone(); b.name = n; b.position.copy(at[n].p); b.quaternion.copy(at[n].q); return b; }), scene = new THREE.Scene(), root = new THREE.Group();
  root.name = name; scene.add(root); root.add(...list); root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list), bin = fs.readFileSync(path.join(folder, 'body.bin')), meta = JSON.parse(fs.readFileSync(path.join(folder, 'body.json'), 'utf8'));
  let triangles = 0;
  for (const [part, parts] of Object.entries(meta)) {
    const read = (key, Type) => { const [from, count] = parts[key]; return new Type(bin.buffer.slice(bin.byteOffset + from, bin.byteOffset + from + count * Type.BYTES_PER_ELEMENT)); };
    const g = new THREE.BufferGeometry(), index = read('index', Uint32Array), position = read('position', Float32Array);
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Int16BufferAttribute(read('normal', Float32Array).map((v) => Math.round(v * 32767)), 3, true));
    g.setAttribute('uv', new THREE.Uint16BufferAttribute(read('uv', Float32Array).map((v) => Math.round(THREE.MathUtils.clamp(v, 0, 1) * 65535)), 2, true));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(read('skinIndex', Uint8Array), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(read('skinWeight', Uint8Array), 4, true));
    g.setIndex(new THREE.BufferAttribute(position.length / 3 > 65535 ? index : new Uint16Array(index), 1));
    const mesh = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ name: part }));
    mesh.name = part; root.add(mesh); mesh.bind(skeleton, new THREE.Matrix4());
    triangles += index.length / 3;
  }
  return { glb: Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true })), triangles };
}
