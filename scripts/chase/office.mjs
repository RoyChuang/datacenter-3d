// Reads the finished office (src/office/assets) as plain arrays: [{ name, layer, material, position, normal, uv, light, color, index, places }]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(import.meta.dirname, '../..'), draco = path.join(root, 'node_modules/three/examples/jsm/libs/draco/draco_decoder.js');

export async function readOffice() {
  const module = { exports: {} };
  new Function('module', 'exports', 'require', '__dirname', fs.readFileSync(draco, 'utf8'))(module, module.exports, createRequire(import.meta.url), path.dirname(draco));
  const D = await module.exports();
  const file = fs.readFileSync(path.join(root, 'src/office/assets/office.glb')), size = file.readUInt32LE(12), json = JSON.parse(file.subarray(20, 20 + size)), bin = file.subarray(28 + size);
  const places = Map.groupBy(JSON.parse(fs.readFileSync(path.join(root, 'src/office/assets/placements.json'))).models, ([model]) => model);
  const decoder = new D.Decoder(), out = [];
  const read = (mesh, id, n) => {
    const a = decoder.GetAttributeByUniqueId(mesh, id), v = new D.DracoFloat32Array();
    decoder.GetAttributeFloatForAllPoints(mesh, a, v);
    const r = new Float32Array(mesh.num_points() * n), have = a.num_components();
    for (let i = 0; i < mesh.num_points(); i++) for (let k = 0; k < n; k++) r[i * n + k] = v.GetValue(i * have + k);
    D.destroy(v);
    return r;
  };
  const walk = (k, name) => {
    const node = json.nodes[k];
    for (const p of node.mesh === undefined ? [] : json.meshes[node.mesh].primitives) {
      const ext = p.extensions.KHR_draco_mesh_compression, view = json.bufferViews[ext.bufferView], bytes = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
      const buffer = new D.DecoderBuffer(); buffer.Init(new Int8Array(bytes), bytes.length);
      const mesh = new D.Mesh(); decoder.DecodeBufferToMesh(buffer, mesh);
      const index = new Uint32Array(mesh.num_faces() * 3), face = new D.DracoInt32Array();
      for (let i = 0; i < mesh.num_faces(); i++) { decoder.GetFaceFromMesh(mesh, i, face); for (let c = 0; c < 3; c++) index[i * 3 + c] = face.GetValue(c); }
      const a = ext.attributes, get = (id, n) => (a[id] === undefined ? null : read(mesh, a[id], n)), material = json.materials[p.material];
      const color = get('COLOR_0', 3), type = json.accessors[p.attributes.COLOR_0 ?? 0]?.componentType;
      if (color && type !== 5126 && Math.max(...color.subarray(0, 300)) > 1.5) { const s = type === 5121 ? 255 : 65535; for (let i = 0; i < color.length; i++) color[i] /= s; }
      out.push({ name, material: material.name.replace(/\.\d+$/, ''), source: material, position: get('POSITION', 3), normal: get('NORMAL', 3), uv: get('TEXCOORD_0', 2), light: get('TEXCOORD_1', 2), color, index, places: places.get(name) ?? null });
      D.destroy(mesh); D.destroy(buffer); D.destroy(face);
    }
    for (const c of node.children ?? []) walk(c, name);
  };
  for (const k of json.scenes[0].nodes) walk(k, json.nodes[k].name);
  return out;
}
