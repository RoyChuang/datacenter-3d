import * as THREE from 'three';

// One material per mesh of rider.glb, by name. They carry their own reflections, so the hero looks the same in a scene without any
export function materials(envMap) {
  const set = (Type, o) => new Type({ envMap, envMapIntensity: 0.6, ...o }), two = { side: THREE.DoubleSide };
  const eyes = hexagons(0xffa408);
  return thin({
    paint: set(THREE.MeshPhysicalMaterial, { vertexColors: true, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.18, ...two }),
    suit: set(THREE.MeshPhysicalMaterial, { color: 0x0f0d0e, roughness: 0.62, clearcoat: 0.12, clearcoatRoughness: 0.18 }),
    metal: set(THREE.MeshStandardMaterial, { color: 0xd9992f, metalness: 0.85, roughness: 0.28, envMapIntensity: 0.8 }),
    eye: set(THREE.MeshPhysicalMaterial, { map: eyes, emissiveMap: eyes, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05 }),
    lamp: set(THREE.MeshStandardMaterial, { color: 0xffd36b, emissive: 0xffa21a, emissiveIntensity: 1.6 }),
    belt: set(THREE.MeshStandardMaterial, { color: 0x2f7bff, emissive: 0x1f6bff, emissiveIntensity: 1.1 }),
    scarf: set(THREE.MeshPhysicalMaterial, { vertexColors: true, roughness: 0.8, sheen: 0.35, sheenColor: new THREE.Color(0xff6a5a), sheenRoughness: 0.5, ...two }),
    wing: set(THREE.MeshPhysicalMaterial, { map: veins(), transparent: true, depthWrite: false, roughness: 0.25, clearcoat: 0.6, ...two }),
  });
}

// fade 1: solid, 0: gone. Leaves out more and more dots, so nothing has to be sorted as real transparency would need
function thin(all) {
  const fade = { value: 1 };
  for (const m of Object.values(all)) m.onBeforeCompile = (shader) => {
    shader.uniforms.fade = fade;
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float fade;\nvoid main() {\n  if (fade < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= fade) discard;');
  };
  return { ...all, fade };
}

function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = true; return t;
}

function hexagons(hex) { // facets of the compound eye, dark above and pale below
  const base = new THREE.Color(hex), tone = (k, white = 0) => `#${base.clone().multiplyScalar(k).lerp(new THREE.Color(0xffffff), white).getHexString()}`;
  return canvas(1024, 512, (g) => {
    const shade = g.createLinearGradient(0, 90, 0, 420); shade.addColorStop(0, tone(0.45)); shade.addColorStop(0.45, tone(1)); shade.addColorStop(1, tone(1, 0.35));
    g.fillStyle = shade; g.fillRect(0, 0, 1024, 512); g.strokeStyle = tone(0.16); g.lineWidth = 3.4;
    const r = 15;
    for (let y = 0, row = 0; y < 540; y += r * 1.5, row++) for (let x = (row % 2) * r * 0.866; x < 1050; x += r * 1.732) { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(x + r * Math.sin((i * Math.PI) / 3), y + r * Math.cos((i * Math.PI) / 3)); g.closePath(); g.stroke(); }
  });
}

function veins() {
  return canvas(512, 512, (g) => {
    g.fillStyle = 'rgba(255,170,70,0.5)'; g.fillRect(0, 0, 512, 512); g.strokeStyle = 'rgba(120,58,20,0.85)';
    for (let i = 0; i <= 11; i++) { g.lineWidth = i % 3 ? 2.5 : 6; g.beginPath(); g.moveTo((i / 11) * 512, 0); g.lineTo((i / 11) * 512, 512); g.stroke(); }
    g.lineWidth = 2;
    for (let j = 1; j < 16; j++) for (let i = 0; i < 11; i++) { const y = (j + ((i * 7) % 5) / 5) * 32; g.beginPath(); g.moveTo((i / 11) * 512, y); g.lineTo(((i + 1) / 11) * 512, y + 6); g.stroke(); }
  });
}
