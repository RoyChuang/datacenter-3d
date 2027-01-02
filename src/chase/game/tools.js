import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STRIKE } from '../rules.js';

// What people use besides the slipper, the cup and the spray. In metres, the front towards +x, y up

const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count; return g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3)); };
const join = (list) => new THREE.Mesh(mergeGeometries(list.map(([g, hex]) => paint(g, hex))), new THREE.MeshLambertMaterial({ vertexColors: true }));
const rod = (from, to, r0, r1 = r0) => new THREE.CylinderGeometry(r1, r0, to - from, 12).rotateZ(-Math.PI / 2).translate((from + to) / 2, 0, 0);

// Lies flat around its middle; the handle points back to -0.38
export const GRIP = -0.29;
function racket() {
  const [a, b] = [0.135, 0.112], wires = [], wire = (w, d, x, z) => wires.push([new THREE.BoxGeometry(w, 0.0012, d).translate(x, 0, z), '#dfe6ea']);
  for (let x = -a + 0.018; x < a; x += 0.018) wire(0.0012, 2 * b * Math.sqrt(1 - (x / a) ** 2), x, 0);
  for (let z = -b + 0.016; z < b; z += 0.016) wire(2 * a * Math.sqrt(1 - (z / b) ** 2), 0.0012, 0, z);
  return join([
    [new THREE.TorusGeometry(1, 0.075, 8, 36).rotateX(Math.PI / 2).scale(a, 0.11, b), '#f08a1d'],
    [new THREE.TorusGeometry(0.9, 0.03, 6, 36).rotateX(Math.PI / 2).scale(a, 0.11, b), '#fff3df'],
    ...wires, [rod(-0.215, -a + 0.004, 0.0165, 0.011), '#f08a1d'], [rod(-0.38, -0.21, 0.0155, 0.0165), '#2b2e35'], [rod(-0.388, -0.378, 0.017), '#f08a1d'],
    [new THREE.BoxGeometry(0.022, 0.006, 0.01).translate(-0.235, 0.016, 0), '#c8372a'],
  ]);
}

function sheet() {
  const [x, z] = STRIKE.trap.half, c = document.createElement('canvas'); c.width = 260; c.height = 170;
  const g = c.getContext('2d'); g.fillStyle = '#f4ead2'; g.fillRect(0, 0, 260, 170); g.fillStyle = '#e3b23a'; g.fillRect(16, 16, 228, 138);
  g.strokeStyle = 'rgba(255,240,190,0.55)'; g.lineWidth = 2; for (let i = 32; i < 244; i += 16) { g.beginPath(); g.moveTo(i, 16); g.lineTo(i, 154); g.stroke(); } for (let i = 32; i < 154; i += 16) { g.beginPath(); g.moveTo(16, i); g.lineTo(244, i); g.stroke(); }
  g.fillStyle = 'rgba(122,62,12,0.8)'; g.font = "900 44px 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('黏蟑紙', 130, 88);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(2 * x, 0.002, 2 * z).translate(0, 0.0012, 0), new THREE.MeshLambertMaterial({ color: 0xcdb88c })), new THREE.Mesh(new THREE.PlaneGeometry(2 * x, 2 * z).rotateX(-Math.PI / 2).translate(0, 0.0026, 0), new THREE.MeshLambertMaterial({ map })));
}

// The handle of a broom, held at 0; its end is at POLE
export const POLE = 0.98;
const stick = () => join([[rod(-0.16, POLE - 0.02, 0.0115, 0.0105), '#c99a5b'], [rod(POLE - 0.03, POLE, 0.0125), '#d8342a'], [rod(-0.17, -0.12, 0.013), '#d8342a'], [rod(-0.06, 0.06, 0.0135), '#2b2e35']]);

// The gun of the exterminator: held at 0, a bottle of poison on top. The second part is what the other hand holds at FORE and pumps with
export const MUZZLE = 0.47, FORE = 0.25;
const along = (from, to, y, r0, r1) => rod(from, to, r0, r1).translate(0, y, 0);
const gun = () => new THREE.Group().add(join([
  [along(-0.17, 0.3, 0.068, 0.033), '#ffb91f'], [along(-0.19, -0.165, 0.068, 0.036), '#2b2e35'], [along(0.29, 0.31, 0.068, 0.037), '#2b2e35'], [along(0.3, 0.44, 0.068, 0.017), '#2b2e35'], [along(0.43, MUZZLE, 0.068, 0.021, 0.029), '#d8342a'],
  [new THREE.CapsuleGeometry(0.056, 0.14, 8, 28).rotateZ(Math.PI / 2).translate(-0.01, 0.166, 0), '#5ad02f'], [new THREE.CylinderGeometry(0.0575, 0.0575, 0.085, 28).rotateZ(-Math.PI / 2).translate(-0.01, 0.166, 0), '#fff3df'], [along(0.1, 0.14, 0.166, 0.024), '#2b2e35'], [new THREE.CylinderGeometry(0.016, 0.02, 0.03, 14).translate(0, 0.106, 0), '#2b2e35'],
  ...[1, -1].map((z) => [new THREE.CylinderGeometry(0.028, 0.028, 0.004, 3).rotateX(Math.PI / 2).translate(-0.01, 0.161, z * 0.058), '#d8342a']), // a warning sign
  [new THREE.BoxGeometry(0.036, 0.11, 0.028).rotateZ(-0.22).translate(-0.01, -0.005, 0), '#2b2e35'], [new THREE.TorusGeometry(0.024, 0.0045, 6, 18).translate(0.04, 0.018, 0), '#2b2e35'],
]), join([[along(FORE - 0.065, FORE + 0.065, 0.022, 0.026), '#d8342a'], ...[-0.04, 0, 0.04].map((x) => [along(FORE + x - 0.006, FORE + x + 0.006, 0.022, 0.0285), '#9c2019'])]));

// A tin that stands on the floor and lets out fog
const fogger = () => join([
  [new THREE.CylinderGeometry(0.036, 0.036, 0.07, 24).translate(0, 0.036, 0), '#c8372a'], [new THREE.CylinderGeometry(0.0363, 0.0363, 0.024, 24, 1, true).translate(0, 0.036, 0), '#fff3df'],
  [new THREE.CylinderGeometry(0.031, 0.037, 0.006, 24).translate(0, 0.073, 0), '#b9bfc4'], [new THREE.CylinderGeometry(0.037, 0.036, 0.004, 24).translate(0, 0.002, 0), '#b9bfc4'], [new THREE.CylinderGeometry(0.006, 0.008, 0.012, 12).translate(0, 0.081, 0), '#2b2e35'],
]);

export const buildTools = () => ({ racket: racket(), sheet: sheet(), fogger: fogger(), stick: stick(), gun: gun() });
