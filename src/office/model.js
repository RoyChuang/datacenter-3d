import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import dracoJs from 'three/addons/libs/draco/gltf/draco_wasm_wrapper.js?url';
import dracoWasm from 'three/addons/libs/draco/gltf/draco_decoder.wasm?url';
import officeUrl from './assets/office.glb?url';
import archLight from './assets/light_arch.webp?url';
import propsLight from './assets/light_props.webp?url';
import modelsLight from './assets/light_models.webp?url';
import outsideColors from './assets/outside.webp?url';
import placements from './assets/placements.json';
import { createMaterial, loadScreens } from './materials.js';

// Everything under assets/ comes from `npm run office` (scripts/office). The glb holds two merged layers of
// measured geometry (arch, props), the parts that glow by themselves (unlit), the buildings and trees outside
// the window, and one copy of each modelled object, which is instanced here at every place it stands.
const EXPOSURE = 1.4;

export async function loadOffice() {
  const draco = new DRACOLoader().setDecoderPath({ js: dracoJs, wasm: dracoWasm });
  const textures = new THREE.TextureLoader();
  const lightmap = async (url) => {
    const t = await textures.loadAsync(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.channel = 1;
    t.anisotropy = 4;
    return t;
  };
  const [gltf, arch, props, models, outside] = await Promise.all([
    new GLTFLoader().setDRACOLoader(draco).loadAsync(officeUrl), lightmap(archLight), lightmap(propsLight), lightmap(modelsLight), lightmap(outsideColors), loadScreens(textures)]);
  draco.dispose();

  const intensity = placements.lightScale * Math.PI * EXPOSURE;
  const lights = { arch, props, unlit: null, outside, outsideLeaves: null };
  const cache = new Map();
  const materialFor = (mesh, layer) => {
    const name = mesh.material.name.replace(/\.\d+$/, ''); // Blender numbers repeated names
    const light = layer in lights ? lights[layer] : models;
    const key = `${layer in lights ? layer : 'models'}/${name}`;
    if (!cache.has(key)) cache.set(key, createMaterial(name, { source: mesh.material, light, intensity }));
    return cache.get(key);
  };

  const office = new THREE.Group();
  const spots = Map.groupBy(placements.models, ([model]) => model);
  for (const node of [...gltf.scene.children]) {
    const meshes = [];
    node.traverse((o) => { if (o.isMesh) meshes.push(o); });
    for (const mesh of meshes) {
      const material = materialFor(mesh, node.name);
      const places = spots.get(node.name);
      office.add(places ? instances(mesh.geometry, material, places) : new THREE.Mesh(mesh.geometry, material));
    }
  }
  lookOut(office, false);
  return office;
}

// Seen from above, the neighbouring buildings and the corridor would stand in the way: there the window is just a bright pane
export function lookOut(office, on) {
  for (const o of office.children) {
    if (/^(outside|leaves|hall|hallGlow)$/.test(o.material.name)) o.visible = on;
    if (o.material.name === 'daylight') o.visible = !on;
  }
}

function instances(geometry, material, places) {
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  const tinted = /^m_(tint|pouch|film)$/.test(material.name);
  const [m, p, q, s, up, c] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0), new THREE.Color()];
  places.forEach(([, x, y, z, yaw, scale, color], i) => {
    mesh.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromAxisAngle(up, yaw), s.setScalar(scale)));
    if (tinted) mesh.setColorAt(i, c.set(color).addScalar(0.02)); // black cloth is never fully black
  });
  return mesh;
}
