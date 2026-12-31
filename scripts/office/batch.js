import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Drawn with their own brightness at runtime, so they take no baked light
const UNLIT = /^(slab|cut|glow|louver|louverOff|glass|frosted|screen_.*|pic_exit|daylight|hallGlow)$/;

// Collects thousands of small static parts, merged per layer and material. `layer` decides which lightmap
// a part goes into; chairs, bags, clothes, computers, cups and the like are only placed here and modelled in Blender.
export class Batch {
  constructor() {
    this.layer = 'arch';
    this.parts = new Map();
    this.placements = [];
    this.stack = [new THREE.Matrix4()];
  }

  get matrix() { return this.stack[this.stack.length - 1]; }

  // Everything added inside fn is placed relative to `local`
  within(local, fn) {
    this.stack.push(this.matrix.clone().multiply(local));
    fn();
    this.stack.pop();
  }

  // Puts a Blender-made model here, front facing local +x. Mirrored seats only keep the facing direction.
  place(model, color = 0xffffff, scale = 1) {
    const e = this.matrix.elements;
    const s = Math.hypot(e[0], e[1], e[2]);
    this.placements.push({ model, position: [e[12], e[13], e[14]], yaw: Math.atan2(-e[2], e[0]), scale: s * scale, color });
  }

  withLayer(layer, fn) {
    const before = this.layer;
    this.layer = layer;
    fn();
    this.layer = before;
  }

  add(geometry, material, color = 0xffffff, position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    const m = this.matrix.clone().multiply(new THREE.Matrix4().compose(
      new THREE.Vector3(...position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation)), new THREE.Vector3(...scale)));
    geo.applyMatrix4(m);
    if (m.determinant() < 0) mirror(geo);
    for (const name of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name);
    const c = new THREE.Color(color);
    const n = geo.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const key = `${UNLIT.test(material) ? 'unlit' : this.layer}/${material}`;
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(geo);
  }

  // [{ layer, material, geometry }] with shared vertices
  merged() {
    return [...this.parts].map(([key, list]) => {
      const [layer, material] = key.split('/');
      return { layer, material, geometry: mergeVertices(mergeGeometries(list), 1e-5) };
    });
  }
}

// Seats on opposite sides of the spine are mirror images: flip the triangle winding back to front-facing,
// and flip u so pictures and writing do not come out reversed.
function mirror(geo) {
  for (const { array, itemSize } of Object.values(geo.attributes)) {
    for (let i = 0; i < array.length; i += itemSize * 3) {
      for (let k = 0; k < itemSize; k++) {
        const a = i + itemSize + k;
        const b = i + itemSize * 2 + k;
        [array[a], array[b]] = [array[b], array[a]];
      }
    }
  }
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
}
