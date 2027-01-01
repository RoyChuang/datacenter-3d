import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createMaterial, loadScreens } from '../../office/materials.js';
import placements from '../../office/assets/placements.json';
import archUrl from '../../office/assets/light_arch.webp?url';
import propsUrl from '../../office/assets/light_props.webp?url';
import modelsUrl from '../../office/assets/light_models.webp?url';
import outsideUrl from '../../office/assets/outside.webp?url';
import officeUrl from '../assets/office.bin?url';
import { load } from './pack.js';
import { DESKS } from './place.js';
import { PICTURE, Stock } from './stock.js';
import { unpackOffice } from './world.js';

// The light version of the office: all light is baked, so everything is drawn without lamps, and all furniture that
// stands in one slice of the room is one mesh. `parts` is the same once more for buildWorld(): one crawls on exactly what
// one sees
const EXPOSURE = 1.4, SLICE = 4.6, LO = -10.8;
const SPECIAL = /^(m_pic|m_snack|m_pouch|m_weave|m_film)$/;

export async function loadOffice(progress) {
  const textures = new THREE.TextureLoader(), light = async (url, channel = 1) => { const t = await textures.loadAsync(url); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.channel = channel; t.anisotropy = 4; return t; };
  const [{ meta, arrays }, arch, props, models, outside] = await Promise.all([load(officeUrl, progress), light(archUrl), light(propsUrl), light(modelsUrl), light(outsideUrl), loadScreens(textures)]);
  const first = new Map(meta.meshes.filter((m) => m.places).map((m) => [m.layer, m.places.length])), stock = new Stock(); // where the added ones start in the list; and what can be cut out again
  for (const m of meta.meshes) if (m.places) for (const [model, ...place] of DESKS) if (model === m.layer) m.places.push(place.slice(0, 6));
  const maps = { arch, props, outside }, intensity = placements.lightScale * Math.PI * EXPOSURE, office = new THREE.Group(), parts = unpackOffice({ meta, arrays }), cache = new Map(), heaps = new Map();

  // The look of a material of the office page, without its reflections: those need more than a phone has to spare
  const plain = (name, layer, color) => {
    const key = `${layer}/${name}`;
    if (!cache.has(key)) {
      const lit = layer === 'arch' || layer === 'props' ? maps[layer] : layer === 'models' ? models : null;
      const m = name === 'furniture' ? null : createMaterial(name, { source: { color: new THREE.Color(...color) }, light: layer === 'outside' ? outside : null, intensity });
      cache.set(key, m?.isMeshBasicMaterial ? m : new THREE.MeshBasicMaterial({ name, color: m?.color ?? 0xffffff, map: m?.map ?? null, vertexColors: m?.vertexColors ?? true, transparent: m?.transparent ?? false, opacity: m?.opacity ?? 1, alphaTest: m?.alphaTest ?? 0, depthWrite: m?.depthWrite ?? true, side: m?.side ?? THREE.DoubleSide, lightMap: lit, lightMapIntensity: intensity }));
    }
    return cache.get(key);
  };

  const c = new THREE.Color(), tint = new THREE.Color();
  meta.meshes.forEach((m, id) => {
    const p = arrays[`${id}p`], n = p.length / 3, k = m.scale / 65535, color = arrays[`${id}c`], l = arrays[`${id}l`], u = arrays[`${id}u`], index = arrays[`${id}i`];
    if (!m.places) {
      const g = parts[id].geometry;
      if (u) g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
      if (color) g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(color, (v) => (v / 255) ** 2), 3));
      g.computeBoundingSphere();
      office.add(new THREE.Mesh(g, plain(m.material, m.layer, m.color)));
      return;
    }
    const own = SPECIAL.test(m.material), tinted = /^m_(tint|pouch|film)$/.test(m.material);
    m.places.forEach(([x, y, z, yaw, size, hex], place) => {
      const key = `${own ? m.material : 'furniture'}/${Math.floor((x - LO) / SLICE)}`;
      if (!heaps.has(key)) heaps.set(key, { name: own ? m.material : 'furniture', color: m.color, parts: [], n: 0, i: 0 });
      const h = heaps.get(key); h.parts.push({ id: `${m.layer}:${place}`, tinted, p, k, lo: m.lo, l, u, index, x, y, z, cos: Math.cos(yaw) * size, sin: Math.sin(yaw) * size, size, color: tinted ? tint.set(hex).addScalar(0.02).clone() : own ? c.set(0xffffff).clone() : c.setRGB(...m.color).clone() }); h.n += n; h.i += index.length;
    });
  });
  for (const h of heaps.values()) {
    const at = new Float32Array(h.n * 3), uv1 = new Uint16Array(h.n * 2), uv = h.parts[0].u ? new Float32Array(h.n * 2) : null, colors = new Uint16Array(h.n * 3), index = new Uint32Array(h.i); let v = 0, i = 0;
    for (const q of h.parts) {
      const n = q.p.length / 3, rgb = [q.color.r, q.color.g, q.color.b].map((a) => Math.round(Math.min(1, a) * 65535));
      for (let j = 0; j < n; j++) { const x = q.lo[0] + q.p[j * 3] * q.k, y = q.lo[1] + q.p[j * 3 + 1] * q.k, z = q.lo[2] + q.p[j * 3 + 2] * q.k, o = (v + j) * 3; at[o] = q.x + x * q.cos + z * q.sin; at[o + 1] = q.y + y * q.size; at[o + 2] = q.z - x * q.sin + z * q.cos; colors[o] = rgb[0]; colors[o + 1] = rgb[1]; colors[o + 2] = rgb[2]; }
      if (q.l) uv1.set(q.l, v * 2); if (uv && q.u) uv.set(q.u, v * 2);
      for (let j = 0; j < q.index.length; j++) index[i + j] = q.index[j] + v;
      q.start = i; v += n; i += q.index.length;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2, true)); g.setAttribute('color', new THREE.BufferAttribute(colors, 3, true)); if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingSphere();
    const mat = plain(h.name, 'models', [1, 1, 1]); mat.vertexColors = true; const mesh = new THREE.Mesh(g, mat); office.add(mesh);
    for (const q of h.parts) stock.note(q.id, { mesh, start: q.start, count: q.index.length, part: q });
  }
  const id = new Map(DESKS.map((d) => { const k = first.get(d[0]); first.set(d[0], k + 1); return [d, `${d[0]}:${k}`]; }));
  for (const [name, list] of Map.groupBy(DESKS.filter((d) => d[7]), (d) => d[7])) {
    const pictures = list.map(([model, x, y, z, yaw, size]) => PICTURE[model].clone().scale(size, size, size).rotateY(yaw).translate(x, y, z));
    const mesh = new THREE.Mesh(mergeGeometries(pictures), plain(`screen_${name}`, 'unlit', [1, 1, 1])); office.add(mesh);
    list.forEach((d, i) => stock.pane(id.get(d), { mesh, start: i * 6, count: 6 }));
  }
  for (const o of office.children) { o.matrixAutoUpdate = false; if (o.material.transparent) o.renderOrder = 2; }
  return { office, parts, stock };
}
