import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import url from '../assets/things.glb?url';

// { slipper, plug, food_cookie, food_donut, ... }: each an Object3D to clone. In metres, standing on y = 0, the front
// of the slipper and the contacts of the plug towards +x
export async function loadThings() {
  const { scene } = await new GLTFLoader().loadAsync(url), things = {};
  for (const o of [...scene.children]) {
    o.removeFromParent();
    o.traverse((m) => { if (m.isMesh) { m.geometry.setAttribute('color', linear(m.geometry.attributes.color)); m.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: m.material.side, transparent: m.material.opacity < 1, opacity: m.material.opacity }); } });
    things[o.name] = o;
  }
  return things;
}

// scripts/chase/models.mjs stores the square roots
export const linear = (packed) => { const out = new Float32Array(packed.count * 3); for (let i = 0; i < out.length; i++) out[i] = packed.getComponent(Math.floor(i / 3), i % 3) ** 2; return new THREE.BufferAttribute(out, 3); };
