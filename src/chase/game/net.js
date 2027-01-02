import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The network: a box on the wall with its lamps, and the cable that comes down to the floor, where the roach can get at it;
// and what every screen in the office shows once that is bitten through
const V = (x, y, z) => new THREE.Vector3(x, y, z), CABLE = 0.0045, AT = 0.055; // m: half as thick as it is; how far from the wall it lies
const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count; return g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3)); };
const tube = (...points) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 8, CABLE, 7);

export class Net {
  constructor(scene, office, boxes) {
    const solid = new THREE.MeshBasicMaterial({ vertexColors: true }), blue = '#2f7de0', shade = '#1d5cb0';
    const box = mergeGeometries([
      paint(new THREE.BoxGeometry(0.2, 0.12, 0.036).translate(0, 0.17, 0.018), '#dfe2e0'), paint(new THREE.BoxGeometry(0.184, 0.03, 0.002).translate(0, 0.137, 0.0365), '#23262b'),
      ...[-3, -2, -1, 0, 1, 2, 3].map((k) => paint(new THREE.BoxGeometry(0.016, 0.014, 0.002).translate(k * 0.0245, 0.137, 0.038), k === 1 ? blue : '#4a5058')),
      paint(tube(V(0.0245, 0.137, 0.04), V(0.026, 0.11, 0.062), V(0.01, 0.05, 0.05), V(-0.03, CABLE, AT)), blue), paint(tube(V(0.03, CABLE, AT), V(0.09, CABLE, 0.06), V(0.15, CABLE, 0.045), V(0.19, 0.02, 0.003)), shade),
      paint(tube(V(-0.0735, 0.137, 0.04), V(-0.08, 0.1, 0.05), V(-0.1, 0.05, 0.03), V(-0.105, 0.01, 0.006)), '#c9ccd0'),
    ].map((g) => g.toNonIndexed())), middle = paint(tube(V(-0.032, CABLE, AT), V(0, CABLE + 0.003, AT + 0.004), V(0.032, CABLE, AT)), '#3f93ff'), lamp = new THREE.BoxGeometry(0.007, 0.005, 0.003);
    const soft = document.createElement('canvas'); soft.width = soft.height = 64; const g = soft.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const glow = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(soft), color: 0x4aa3ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), lamps = [0, 1, 2].map(() => new THREE.MeshBasicMaterial({ color: 0x45e07a }));
    this.glow = glow; this.lamps = lamps;
    this.boxes = boxes.map((b) => {
      const o = new THREE.Group(); o.position.set(b.x, b.y, b.z); o.rotation.y = Math.atan2(b.nx, b.nz);
      const whole = new THREE.Mesh(middle, solid), halo = new THREE.Sprite(glow); halo.position.set(0, 0.03, AT + 0.01); halo.scale.setScalar(0.17); o.add(new THREE.Mesh(box, solid), whole, halo);
      for (let k = 0; k < 7; k++) { const l = new THREE.Mesh(lamp, lamps[k % 3]); l.position.set((k - 3) * 0.0245, 0.158, 0.037); o.add(l); }
      scene.add(o); return { whole, halo };
    });
    this.screens = [...new Set(office.children.map((o) => o.material).filter((m) => m.name.startsWith('screen_')))].map((m) => ({ m, map: m.map })); this.off = offline();
  }

  // Once a frame. net: as Chase has it
  show({ wait, left }, time) {
    const off = left > 0, ready = wait <= 0;
    this.boxes.forEach(({ whole, halo }) => { whole.visible = halo.visible = ready; }); this.glow.opacity = 0.5 + 0.28 * Math.sin(time * 4);
    this.lamps.forEach((m, k) => m.color.set(off ? (Math.sin(time * 14) > 0 ? 0xff3b28 : 0x401512) : Math.sin(time * (9 + 5 * k) + k * 2) > -0.3 ? 0x45e07a : 0x12401f));
    if (off === this.dark) return; this.dark = off; for (const { m, map } of this.screens) m.map = off ? this.off : map;
  }
}

function offline() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#f4f6f8'; g.fillRect(0, 0, 512, 320); g.textAlign = 'center';
  g.strokeStyle = '#8a929b'; g.lineWidth = 11; g.lineCap = 'round'; for (const r of [24, 46, 68]) { g.beginPath(); g.arc(256, 130, r, -2.3, -0.84); g.stroke(); } g.fillStyle = '#8a929b'; g.beginPath(); g.arc(256, 126, 8, 0, 7); g.fill();
  g.strokeStyle = '#e5322d'; g.lineWidth = 12; g.beginPath(); g.moveTo(204, 52); g.lineTo(308, 142); g.stroke();
  const font = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif"; g.fillStyle = '#23272d'; g.font = `900 52px ${font}`; g.fillText('沒有網路', 256, 214); g.fillStyle = '#6a727b'; g.font = `700 25px ${font}`; g.fillText('線好像被什麼東西咬斷了', 256, 262);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t;
}
