import * as THREE from 'three';

// Materials by the names of the meshes in rider.glb. They carry their own reflections, so the hero looks the same in a
// scene without any. maps: the pictures that scripts/rider/bake.py makes
export function materials(envMap, maps) {
  const set = (Type, o) => new Type({ envMap, envMapIntensity: 0.6, ...o }), two = { side: THREE.DoubleSide };
  const baked = { map: maps.colour, normalMap: maps.relief, roughnessMap: maps.surface, metalnessMap: maps.surface, aoMap: maps.surface, roughness: 1, metalness: 1 }, eyes = facets(0xff3a12);
  for (const k of ['colour', 'cloakColour']) maps[k].colorSpace = THREE.SRGBColorSpace;
  for (const k in maps) maps[k].anisotropy = 4;
  const worn = { wear: { value: maps.cloakWear }, worn: { value: new THREE.Vector3(1, 0, 0) } };
  const all = {
    body: set(THREE.MeshStandardMaterial, { ...baked, emissiveMap: maps.colour, emissive: 0xffe2b0, emissiveIntensity: 0 }),
    eye: set(THREE.MeshPhysicalMaterial, { map: eyes, emissiveMap: eyes, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 }),
    wing: set(THREE.MeshPhysicalMaterial, { map: veins(), transparent: true, depthWrite: false, roughness: 0.25, clearcoat: 0.6, ...two }),
    cloak: set(THREE.MeshStandardMaterial, { map: maps.cloakColour, normalMap: maps.cloakRelief, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.92, envMapIntensity: 0.45, ...two }),
  };
  const fade = thin(all, { cloak: [worn, 'uniform sampler2D wear;\nuniform vec3 worn;\n', '  if (dot(texture2D(wear, vMapUv).rgb, worn) < 0.5) discard;\n'] });
  return { ...all, fade, worn: worn.worn.value };
}

// The same for the rival. Its hair is one picture of tones, and its eyes glow more the higher on theirs
export function rivalMaterials(envMap, maps) {
  const set = (Type, o) => new Type({ envMap, envMapIntensity: 0.6, ...o }); for (const k of ['colour', 'cape']) maps[k].colorSpace = THREE.SRGBColorSpace; for (const k in maps) maps[k].anisotropy = 4;
  const tones = canvas(4, 64, (g) => { const r = g.createLinearGradient(0, 64, 0, 0); r.addColorStop(0, '#0e0a08'); r.addColorStop(0.5, '#5b4a3a'); r.addColorStop(1, '#d9ccb0'); g.fillStyle = r; g.fillRect(0, 0, 4, 64); });
  const glow = canvas(128, 4, (g) => { const r = g.createLinearGradient(0, 0, 128, 0); r.addColorStop(0, '#04262c'); r.addColorStop(0.55, '#06525e'); r.addColorStop(0.9, '#5fe0d4'); r.addColorStop(1, '#b6fff4'); g.fillStyle = r; g.fillRect(0, 0, 128, 4); });
  const all = {
    body: set(THREE.MeshStandardMaterial, { map: maps.colour, normalMap: maps.relief, roughnessMap: maps.surface, metalnessMap: maps.surface, aoMap: maps.surface, roughness: 1, metalness: 1, emissiveMap: maps.colour, emissive: 0xffe2b0, emissiveIntensity: 0 }),
    fur: set(THREE.MeshStandardMaterial, { map: tones, roughness: 0.8, envMapIntensity: 0.4 }),
    eye: set(THREE.MeshPhysicalMaterial, { color: 0x05080a, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 1, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 }),
    cloak: set(THREE.MeshStandardMaterial, { map: maps.cape, roughness: 0.92, envMapIntensity: 0.45, alphaTest: 0.5, side: THREE.DoubleSide }),
  };
  return { ...all, fade: thin(all, {}), worn: new THREE.Vector3() };
}

// fade 1: solid, 0: gone. Leaves out more and more dots, so nothing has to be sorted as real transparency would need.
// more: { material: [uniforms, declarations, code] } that goes in front as well
function thin(all, more) {
  const fade = { value: 1 };
  for (const [name, m] of Object.entries(all)) {
    const [uniforms, declared, code] = more[name] ?? [{}, '', ''];
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, { fade });
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', `uniform float fade;\n${declared}void main() {\n  if (fade < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= fade) discard;\n${code}`);
    };
    m.customProgramCacheKey = () => `rider ${declared ? name : ''}`;
  }
  return fade;
}

function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = true; return t;
}

function facets(hex) { // of the compound eye, which is seen from its front: dark above and at the rim
  const base = new THREE.Color(hex), tone = (k, white = 0) => `#${base.clone().multiplyScalar(k).lerp(new THREE.Color(0xffc9a0), white).getHexString()}`;
  return canvas(512, 512, (g) => {
    const shade = g.createRadialGradient(256, 290, 30, 256, 256, 250); shade.addColorStop(0, tone(1, 0.3)); shade.addColorStop(0.45, tone(0.85)); shade.addColorStop(1, tone(0.12));
    g.fillStyle = shade; g.fillRect(0, 0, 512, 512); g.strokeStyle = tone(0.1); g.lineWidth = 2.6;
    const r = 11;
    for (let y = 0, row = 0; y < 540; y += r * 1.5, row++) for (let x = (row % 2) * r * 0.866; x < 540; x += r * 1.732) { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(x + r * Math.sin((i * Math.PI) / 3), y + r * Math.cos((i * Math.PI) / 3)); g.closePath(); g.stroke(); }
  });
}

function veins() { // u across the wing, v along it from the tip
  return canvas(256, 512, (g) => {
    g.fillStyle = 'rgba(214,138,52,0.55)'; g.fillRect(0, 0, 256, 512); g.strokeStyle = 'rgba(86,40,14,0.85)';
    for (let i = 0; i <= 9; i++) { g.lineWidth = i % 3 ? 2 : 4.5; g.beginPath(); g.moveTo((i / 9) * 256, 0); g.lineTo((i / 9) * 256, 512); g.stroke(); }
    g.lineWidth = 1.4;
    for (let j = 0; j < 22; j++) for (let i = 0; i < 9; i++) { const y = (j + ((i * 7) % 5) / 5) * 24; g.beginPath(); g.moveTo((i / 9) * 256, y); g.lineTo(((i + 1) / 9) * 256, y + 4); g.stroke(); }
  });
}
