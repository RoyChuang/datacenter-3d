// node scripts/chase/people.mjs — models a colleague (src/chase/demo/figure.js) → src/chase/assets/people.glb
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { Q, V, frame } from '../../src/rider/body.js';
import { B, NAMES, SIDE, SLOT } from '../../src/chase/demo/figure.js';
import { cone, ell, mesh, rbox, union } from '../rider/sdf.js';

globalThis.FileReader ??= class { readAsArrayBuffer(blob) { blob.arrayBuffer().then((b) => { this.result = b; this.onloadend(); }); } };
await MeshoptSimplifier.ready;
const { smoothstep } = THREE.MathUtils, up = V(0, 1, 0), front = V(0, 0, 1);

// ---------------- the pose it is modelled in: arms held away from the body ----------------
const R = { hip: { p: V(0, B.hip, 0), q: Q() } };
R.spine = { p: V(0, B.hip + B.spine, 0), q: Q() }; R.chest = { p: V(0, R.spine.p.y + B.chest, 0), q: Q() };
R.neck = { p: V(0, R.chest.p.y + B.neck, -0.01), q: Q() }; R.head = { p: V(0, R.neck.p.y + B.head, 0.012), q: Q() };
for (const [n, s] of SIDE) {
  const a = R.chest.p.clone().add(V(s * B.shoulder[0], B.shoulder[1], 0)), d = V(s * 0.55, -0.83, 0.05).normalize(), e = a.clone().addScaledVector(d, B.arm[0]), w = e.clone().addScaledVector(d, B.arm[1]), q = frame(a, e, front);
  R['upper' + n] = { p: a, q }; R['fore' + n] = { p: e, q }; R['hand' + n] = { p: w, q };
  const h = V(s * B.hipX, B.hip - 0.01, 0), k = h.clone().add(V(s * 0.012, -B.leg[0], 0.004)), f = V(k.x + s * 0.006, B.ankle, -0.01);
  R['thigh' + n] = { p: h, q: frame(h, k, front) }; R['shin' + n] = { p: k, q: frame(k, f, front) }; R['foot' + n] = { p: f, q: Q() }; R['slip' + n] = { p: V(f.x, 0, f.z), q: Q() };
  R['brow' + n] = { p: R.head.p.clone().add(V(s * 0.037, 0.148, 0.098)), q: Q() };
}
R.mouth = { p: R.head.p.clone().add(V(0, 0.042, 0.1)), q: Q() }; R.phone = { p: V(0.5, 1.3, 0.4), q: Q() };
const on = (bone, x, y, z) => V(x, y, z).applyQuaternion(R[bone].q).add(R[bone].p);

const pieces = {};
const add = (shape, cell, slot, weights, { to = 'body', error = 0.0012 } = {}) => {
  const g = mesh(shape, cell), [index] = MeshoptSimplifier.simplify(new Uint32Array(g.index.array), new Float32Array(g.attributes.position.array), 3, 0, error, ['ErrorAbsolute']);
  const o = (pieces[to] ??= { position: [], normal: [], slot: [], joint: [], weight: [], index: [] }), map = new Map(), { position, normal } = g.attributes;
  for (const i of index) {
    if (!map.has(i)) {
      map.set(i, o.position.length / 3);
      const p = V().fromBufferAttribute(position, i), w = (typeof weights === 'string' ? [[weights, 1]] : weights(p)).filter(([, a]) => a > 0.01).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = w.reduce((a, [, b]) => a + b, 0);
      o.position.push(p.x, p.y, p.z); o.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i)); o.slot.push(slot);
      let left = 255; for (let k = 3; k >= 0; k--) { const a = k ? Math.round(((w[k]?.[1] ?? 0) / sum) * 255) : left; left -= a; o.joint[map.get(i) * 4 + k] = w[k] ? NAMES.indexOf(w[k][0]) : 0; o.weight[map.get(i) * 4 + k] = a; }
    }
    o.index.push(map.get(i));
  }
};
// Share of what comes after a joint: 0 before it, 1 behind it
const past = (bone, p, soft) => smoothstep(p.clone().sub(R[bone].p).dot(up.clone().applyQuaternion(R[bone].q)), -soft, soft);

// ---------------- clothes ----------------
const trunk = (p) => { const a = smoothstep(p.y, R.spine.p.y - 0.09, R.spine.p.y + 0.07), b = smoothstep(p.y, R.chest.p.y - 0.09, R.chest.p.y + 0.08); return [['hip', 1 - a], ['spine', a * (1 - b)], ['chest', a * b]]; };
const shoulders = (p) => { const n = p.x > 0 ? 'L' : 'R', q = p.clone().sub(R['upper' + n].p), d = up.clone().applyQuaternion(R['upper' + n].q), off = q.addScaledVector(d, -q.dot(d)).length(), k = past('upper' + n, p, 0.055) * smoothstep(Math.abs(p.x), 0.13, 0.2) * (1 - smoothstep(off, 0.07, 0.12)); return [...trunk(p).map(([b, w]) => [b, w * (1 - k)]), ['upper' + n, k]]; };
const C = R.chest.p.y, sleeve = ([n]) => cone(R['upper' + n].p, on('upper' + n, 0, 0.19, 0), 0.066, 0.06);
const cut = (a, y) => ({ lo: [a.lo[0], Math.max(a.lo[1], y - 0.03), a.lo[2]], hi: a.hi, d: (x, Y, z) => Math.max(a.d(x, Y, z), y - Y) }); // tucked in: nothing of the shirt below the belt
add(cut(union([ell(V(0, C + 0.035, 0.002), [0.168, 0.185, 0.108]), ell(V(0, C + 0.1, -0.012), [0.196, 0.095, 0.094]), ell(V(0, C - 0.15, 0.012), [0.152, 0.17, 0.112]), cone(V(0.12, B.hip + 0.03, 0), V(-0.12, B.hip + 0.03, 0), 0.085, 0.085), ...SIDE.map(sleeve)], 0.07), B.hip + 0.035), 0.016, SLOT.shirt, shoulders);
for (const e of SIDE) add({ ...cone(on('upper' + e[0], 0, 0.178, 0), on('upper' + e[0], 0, 0.196, 0), 0.0635), }, 0.012, SLOT.shirt, 'upper' + e[0]);
add(union([cone(V(0.045, R.neck.p.y - 0.012, 0.045), V(0.07, R.neck.p.y - 0.006, -0.03), 0.014), cone(V(-0.045, R.neck.p.y - 0.012, 0.045), V(-0.07, R.neck.p.y - 0.006, -0.03), 0.014), cone(V(0.07, R.neck.p.y - 0.006, -0.03), V(-0.07, R.neck.p.y - 0.006, -0.03), 0.014), cone(V(0.045, R.neck.p.y - 0.012, 0.045), V(0.012, R.neck.p.y - 0.05, 0.088), 0.013), cone(V(-0.045, R.neck.p.y - 0.012, 0.045), V(-0.012, R.neck.p.y - 0.05, 0.088), 0.013)], 0.02), 0.008, SLOT.white, 'chest');
const leg = (p) => { const n = p.x > 0 ? 'L' : 'R', k = past('shin' + n, p, 0.06), t = (1 - smoothstep(p.y, B.hip - 0.09, B.hip + 0.05)) * smoothstep(Math.abs(p.x), 0.0, 0.06); return [['hip', 1 - t], ['thigh' + n, t * (1 - k)], ['shin' + n, t * k]]; };
add(union([cone(V(0.07, B.hip - 0.01, 0), V(-0.07, B.hip - 0.01, 0), 0.105, 0.105), ell(V(0, B.hip - 0.02, -0.035), [0.155, 0.11, 0.105])], 0.05), 0.016, SLOT.pants, (p) => { const n = p.x > 0 ? 'L' : 'R', t = (1 - smoothstep(p.y, B.hip - 0.13, B.hip - 0.02)) * smoothstep(Math.abs(p.x), 0.01, 0.07); return [['hip', 1 - t], ['thigh' + n, t]]; });
for (const [n, s] of SIDE) { const k = R['shin' + n].p, f = R['foot' + n].p; add(union([cone(R['thigh' + n].p, k, 0.086, 0.062), cone(k, V(f.x, 0.1, f.z), 0.061, 0.058)], 0.03), 0.015, SLOT.pants, (p) => (Math.sign(p.x) === s ? leg(p) : [['thigh' + n, 1]])); }
add({ ...rbox(V(0, B.hip + 0.045, 0.004), [0.158, 0.02, 0.112], 0.02) }, 0.01, SLOT.dark, 'hip');

// ---------------- skin ----------------
add(cone(V(0, R.neck.p.y - 0.045, -0.008), V(0, R.head.p.y + 0.03, 0.004), 0.053, 0.05), 0.012, SLOT.skin, (p) => { const t = smoothstep(p.y, R.neck.p.y, R.head.p.y); return [['neck', 1 - t], ['head', t]]; });
for (const [n, s] of SIDE) {
  const arm = (p) => { const e = past('fore' + n, p, 0.045), h = past('hand' + n, p, 0.02); return [['upper' + n, 1 - e], ['fore' + n, e * (1 - h)], ['hand' + n, e * h]]; };
  add(union([cone(on('upper' + n, 0, 0.14, 0), R['fore' + n].p, 0.046, 0.04), cone(R['fore' + n].p, on('hand' + n, 0, -0.01, 0), 0.042, 0.028)], 0.02), 0.012, SLOT.skin, arm);
  // A hand that closes round whatever it holds: the thumb side faces ahead
  const H = (x, y, z) => on('hand' + n, x, y, z), fingers = [-0.03, -0.01, 0.01, 0.029].map((z, i) => union([cone(H(0, 0.075, z), H(s * 0.004, 0.118 - Math.abs(i - 1.4) * 0.005, z), 0.0115, 0.0105), cone(H(s * 0.004, 0.118 - Math.abs(i - 1.4) * 0.005, z), H(-s * 0.03, 0.118 - Math.abs(i - 1.4) * 0.005, z), 0.0105, 0.01), cone(H(-s * 0.03, 0.118 - Math.abs(i - 1.4) * 0.005, z), H(-s * 0.042, 0.09, z), 0.01, 0.009)], 0.008));
  add(union([rbox(H(0, 0.045, 0), [0.0155, 0.045, 0.041], 0.014, R['hand' + n].q), ...fingers, cone(H(-s * 0.005, 0.025, 0.035), H(-s * 0.028, 0.068, 0.05), 0.014, 0.011)], 0.012), 0.007, SLOT.skin, 'hand' + n);
}
const HY = R.head.p.y, h = (x, y, z) => V(x, HY + y, 0.012 + z);
add(union([ell(h(0, 0.115, -0.006), [0.084, 0.118, 0.1]), ell(h(0, 0.055, 0.02), [0.068, 0.07, 0.078]), ell(h(0, 0.093, 0.1), [0.013, 0.02, 0.018]), ell(h(0, 0.012, 0.052), [0.04, 0.026, 0.036]), ...SIDE.map(([, s]) => ell(h(s * 0.087, 0.1, -0.01), [0.012, 0.031, 0.021], Q(0, s * 0.35, 0)))], 0.03), 0.0085, SLOT.skin, 'head', { error: 0.0008 });
for (const [n, s] of SIDE) {
  add(ell(h(s * 0.037, 0.116, 0.081), [0.0185, 0.0125, 0.012]), 0.005, SLOT.white, 'head', { error: 0.0004 });
  add(ell(h(s * 0.036, 0.1165, 0.0895), [0.0085, 0.0095, 0.006]), 0.003, SLOT.dark, 'head', { error: 0.0003 });
  add(cone(h(s * 0.018, 0.146, 0.094), h(s * 0.058, 0.15, 0.082), 0.0055, 0.004), 0.004, SLOT.hair, 'brow' + n, { error: 0.0004 });
}
add(ell(h(0, 0.042, 0.092), [0.026, 0.007, 0.012]), 0.004, SLOT.lip, 'mouth', { error: 0.0003 });

// ---------------- hair and glasses, to choose from ----------------
const cap = (r, y, z) => ({ ...ell(h(0, y, z), r) }), less = (a, ...cuts) => ({ lo: a.lo, hi: a.hi, d: (x, y, z) => cuts.reduce((d, c) => Math.max(d, -c.d(x, y, z)), a.d(x, y, z)) });
const face = ell(h(0, 0.062, 0.115), [0.09, 0.088, 0.085]);
add(less(union([cap([0.094, 0.112, 0.108], 0.135, -0.014), cone(h(-0.05, 0.215, 0.055), h(0.055, 0.2, 0.075), 0.03, 0.022)], 0.03), face, ell(h(0, 0.0, 0), [0.2, 0.065, 0.2])), 0.009, SLOT.hair, 'head', { to: 'hair0' });
add(less(union([cap([0.1, 0.125, 0.115], 0.122, -0.016), ...SIDE.map(([, s]) => cone(h(s * 0.075, 0.13, -0.02), h(s * 0.078, -0.03, -0.01), 0.04, 0.034)), cone(h(-0.04, 0.0, -0.06), h(0.04, 0.0, -0.06), 0.06, 0.06)], 0.04), face), 0.0095, SLOT.hair, 'head', { to: 'hair1' });
add(less(union([cap([0.092, 0.11, 0.106], 0.134, -0.014), ell(h(0, 0.2, -0.105), [0.045, 0.045, 0.045])], 0.02), face, ell(h(0, -0.01, 0.03), [0.2, 0.08, 0.2])), 0.009, SLOT.hair, 'head', { to: 'hair2' });
for (const [, s] of SIDE) {
  const ring = { lo: [s * 0.039 - 0.035, HY + 0.085, 0.09], hi: [s * 0.039 + 0.035, HY + 0.15, 0.125], d(x, y, z) { const a = (Math.hypot((x - s * 0.039) / 0.0265, (y - HY - 0.116) / 0.0215) - 1) * 0.023; return Math.hypot(a, z - 0.108 + 0.12 * Math.abs(x)) - 0.0026; } };
  add(ring, 0.0035, SLOT.dark, 'head', { to: 'glasses', error: 0.0004 });
  add(cone(h(s * 0.066, 0.12, 0.084), h(s * 0.09, 0.118, -0.01), 0.0025), 0.003, SLOT.dark, 'head', { to: 'glasses', error: 0.0004 });
}
add(cone(h(-0.013, 0.12, 0.094), h(0.013, 0.12, 0.094), 0.0025), 0.003, SLOT.dark, 'head', { to: 'glasses', error: 0.0004 });

// ---------------- lanyard with a badge, socks, slippers, phone ----------------
for (const [, s] of SIDE) add(union([cone(V(s * 0.062, R.neck.p.y - 0.01, 0.02), V(s * 0.055, C + 0.12, 0.101), 0.005), cone(V(s * 0.055, C + 0.12, 0.101), V(s * 0.004, C - 0.065, 0.124), 0.005)], 0.004), 0.006, SLOT.blue, 'chest', { error: 0.0006 });
add(rbox(V(0, C - 0.11, 0.128), [0.03, 0.042, 0.003], 0.003), 0.006, SLOT.badge, 'chest', { error: 0.0005 });
for (const [n] of SIDE) {
  const f = R['foot' + n].p;
  add(union([cone(V(f.x, 0.1, f.z), V(f.x, 0.055, f.z), 0.042, 0.04), cone(V(f.x, 0.052, f.z - 0.035), V(f.x, 0.048, f.z + 0.14), 0.036, 0.032)], 0.03), 0.011, SLOT.sock, 'foot' + n);
  // The blue and white slipper, its sole on y = 0 of its own frame, the heel at z = -0.09
  const S = (x, y, z) => V(f.x + x, y, f.z + z), sole = { lo: [f.x - 0.07, -0.01, f.z - 0.14], hi: [f.x + 0.07, 0.04, f.z + 0.24], d(x, y, z) { const t = Math.min(1, Math.max(0, (z - f.z + 0.045) / 0.18)), d = Math.hypot(x - f.x, z - (f.z - 0.045 + t * 0.18)) - (0.043 + 0.007 * t); return Math.hypot(Math.max(d + 0.004, 0), Math.max(Math.abs(y - 0.012) - 0.007, 0)) + Math.min(0, Math.max(d + 0.004, Math.abs(y - 0.012) - 0.007)) - 0.004; } };
  add(sole, 0.007, SLOT.white, 'slip' + n, { error: 0.0006 });
  const arch = ell(S(0, 0.012, 0.095), [0.055, 0.062, 0.2]);
  add({ lo: [f.x - 0.07, 0.008, f.z + 0.03], hi: [f.x + 0.07, 0.085, f.z + 0.17], d: (x, y, z) => Math.max(Math.abs(arch.d(x, y, z)) - 0.0045, 0.014 - y, Math.abs(z - f.z - 0.095) - 0.05 + 0.25 * Math.abs(x - f.x)) }, 0.006, SLOT.strap, 'slip' + n, { error: 0.0006 });
}
add(rbox(R.phone.p, [0.036, 0.075, 0.0045], 0.004), 0.007, SLOT.dark, 'phone', { error: 0.0005 });

// ---------------- file ----------------
const scene = new THREE.Scene(), root = new THREE.Group(), bones = NAMES.map((name) => { const b = new THREE.Bone(); b.name = name; b.position.copy(R[name].p); b.quaternion.copy(R[name].q); return b; });
root.name = 'person'; scene.add(root); root.add(...bones); root.updateMatrixWorld(true);
const skeleton = new THREE.Skeleton(bones);
for (const [name, o] of Object.entries(pieces)) {
  const g = new THREE.BufferGeometry(), n = o.position.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.position, 3)); g.setAttribute('normal', new THREE.Int16BufferAttribute(o.normal.map((v) => Math.round(v * 32767)), 3, true));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(o.slot.flatMap((s) => [s, 0]), 2)); // the colour number
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(o.joint, 4)); g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(o.weight, 4, true));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(o.index), 1));
  const m = new THREE.SkinnedMesh(g, new THREE.MeshStandardMaterial({ name })); m.name = name; root.add(m); m.bind(skeleton, new THREE.Matrix4());
  console.log(name.padEnd(8), `${n} vertices, ${o.index.length / 3} triangles`);
}
const glb = await new GLTFExporter().parseAsync(scene, { binary: true });
fs.writeFileSync(path.resolve(import.meta.dirname, '../../src/chase/assets/people.glb'), Buffer.from(glb));
console.log(`people.glb ${Math.round(glb.byteLength / 1024)} KB`);
