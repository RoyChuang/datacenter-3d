import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Shared primitive geometries and the small drawing vocabulary the furniture and props are written in.
// Every helper takes the batch first and adds one coloured part at a local position.

const BOX = new THREE.BoxGeometry(1, 1, 1);
const PLANE = new THREE.PlaneGeometry(1, 1);
const cache = new Map();
const cached = (key, make) => cache.get(key) ?? cache.set(key, make()).get(key);

export const at = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(
  new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));

export const box = (b, mat, color, pos, size, rot) => b.add(BOX, mat, color, pos, rot, size);

export const rbox = (b, mat, color, pos, [w, h, d], r = 0.02, rot) =>
  b.add(cached(`r${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r)), mat, color, pos, rot);

// Vertical by default; top radius may differ from the bottom one
export const cyl = (b, mat, color, pos, r, h, { top = r, rot, seg = 16, open = false } = {}) =>
  b.add(cached(`c${r},${top},${h},${seg},${open}`, () => new THREE.CylinderGeometry(top, r, h, seg, 1, open)), mat, color, pos, rot);

// Turned shape; profile = [[radius, height], …] from the bottom up
export const lathe = (b, mat, color, pos, profile, { rot, seg = 18 } = {}) =>
  b.add(cached(`l${profile},${seg}`, () => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg)), mat, color, pos, rot);

export const ball = (b, mat, color, pos, size, rot) =>
  b.add(cached('ball', () => new THREE.SphereGeometry(0.5, 14, 10)), mat, color, pos, rot, size);

export const ring = (b, mat, color, pos, r, tube, rot, arc = Math.PI * 2) =>
  b.add(cached(`t${r},${tube},${arc}`, () => new THREE.TorusGeometry(r, tube, 6, 24, arc)), mat, color, pos, rot);

// Flat picture; faces +z before rotation
export const plane = (b, mat, color, pos, [w, h], rot) => b.add(PLANE, mat, color, pos, rot, [w, h, 1]);

// Superellipsoid: e = 1 is an ellipsoid, smaller is boxier. `lump` adds soft folds for cloth and bags.
export const blob = (b, mat, color, pos, size, { e = 0.55, lump = 0, rot } = {}) =>
  b.add(cached(`b${size},${e},${lump}`, () => {
    const g = new THREE.SphereGeometry(1, 22, 16);
    const p = g.attributes.position;
    const pow = (v) => Math.sign(v) * Math.abs(v) ** e;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = 1 + lump * (Math.sin(x * 7 + y * 4) * Math.cos(z * 6 - y * 3) + 0.5 * Math.sin(z * 13 + x * 9));
      p.setXYZ(i, pow(x) * k * size[0] / 2, pow(y) * k * size[1] / 2, pow(z) * k * size[2] / 2);
    }
    g.computeVertexNormals();
    return g;
  }), mat, color, pos, rot);

export function tube(b, mat, color, points, r = 0.004) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  b.add(new THREE.TubeGeometry(curve, points.length * 6, r, 5), mat, color);
}

// Parallelogram from a corner and two edges; faces edge1 × edge2. uv is in tiles of `tile` metres, or 0..1.
export function quad(b, mat, color, corner, e1, e2, { tile, offset = [0, 0] } = {}) {
  const [o, u, v] = [corner, e1, e2].map((a) => new THREE.Vector3(...a));
  const p = [o, o.clone().add(u), o.clone().add(u).add(v), o.clone().add(v)];
  const n = u.clone().cross(v).normalize();
  const g = new THREE.BufferGeometry();
  const order = [0, 1, 2, 0, 2, 3];
  const uv = tile
    ? [[0, 0], [u.length(), 0], [u.length(), v.length()], [0, v.length()]].map(([a, c]) => [(a + offset[0]) / tile, (c + offset[1]) / tile])
    : [[0, 0], [1, 0], [1, 1], [0, 1]];
  g.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap((i) => p[i].toArray()), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(order.flatMap(() => n.toArray()), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(order.flatMap((i) => uv[i]), 2));
  b.add(g, mat, color);
}
