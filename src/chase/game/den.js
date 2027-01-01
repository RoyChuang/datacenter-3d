import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { COLUMNS } from '../../office/layout.js';
import { NEST } from './place.js';

// The home of the roach: a hole gnawed through the skirting into the hollow column, and a furnished room behind it that
// one can walk into. What lies in the way is cut out of the office, so that legs, eyes and camera all go through.
// Room coordinates in metres; the light of its lamp is worked out once and painted onto the corners
const X = NEST.x, COLUMN = COLUMNS[0], WALL = COLUMN.z[0], SKIRT = WALL - 0.012, TOP = 0.101; // the skirting stands out from the column up to this height
const HALF = 0.165, NEAR = 2.727, FAR = 3.06, SIDE = 0.1, HIGH = 0.19, FLOOR = 0.0015; // the room: half its width, from, to, where the vault starts, its top
const DOOR = { half: 0.053, side: 0.064, high: 0.116 }, STEPS = 48; // the hole, and points along its edge
const LAMP = new THREE.Vector3(X - 0.035, 0.122, 2.915);

export const inDen = (p) => p.z > WALL && p.z < FAR + 0.01 && Math.abs(p.x - X) < HALF + 0.01 && p.y < HIGH;
// Squeezed through the wall of the room into the hollow of the column, from where there is no way out
export const astray = (p) => p.x > COLUMN.x[0] + 0.012 && p.x < COLUMN.x[1] - 0.012 && p.z > WALL + 0.012 && p.z < COLUMN.z[1] - 0.012 && !inDen(p);

const sat = (v) => Math.min(1, Math.max(0, v)), mix = (a, b, t) => a + (b - a) * t, rgb = (hex) => new THREE.Color(hex);
const wave = (t, a, b) => Math.sin(t * 61 + a) * 0.5 + Math.sin(t * 97 + b) * 0.35 + Math.sin(t * 173 + a + b) * 0.15;
// From the foot on the one side over the top to the foot on the other, t 0..1: upright sides and half an ellipse
function arch(t, half, side, high, more = 0) {
  const k = 0.3, s = t < k ? t / k : t > 1 - k ? (1 - t) / k : 1, a = Math.PI * (1 - sat((t - k) / (1 - 2 * k)));
  return s < 1 ? [(t < 0.5 ? -1 : 1) * (half + more), side * s] : [Math.cos(a) * (half + more), side + Math.sin(a) * (high - side + more)];
}
const room = (t) => arch(t, HALF, SIDE, HIGH), door = (t, more) => arch(t, DOOR.half, DOOR.side, DOOR.high, more);

// Takes the hole out of skirting and column and adds the room to `parts` (see world.js); returns what there is to draw
export function dig(parts) {
  const edge = []; for (let i = 0; i <= 24; i++) edge.push(door(i / 24, 0)); // convex, bottom left over the top to bottom right
  const sides = edge.map((a, i) => { const b = edge[(i + 1) % edge.length], nx = a[1] - b[1], ny = b[0] - a[0], l = Math.hypot(nx, ny); return [nx / l, ny / l, 0, (nx * (X + a[0]) + ny * a[1]) / l]; }).filter((p) => p.every(Number.isFinite) && !(p[1] < -0.99));
  sides.push([0, 0, -1, -(SKIRT - 0.01)], [0, 0, 1, WALL + 0.01]); // outside of a plane: n·p > d
  const within = [[1, 0, 0, X + HALF + 0.004], [-1, 0, 0, HALF + 0.004 - X], [0, -1, 0, -0.01], [0, 1, 0, 0.2], [0, 0, -1, -SKIRT - 0.006], [0, 0, 1, FAR + 0.004]]; // the top of the skirting runs on through the column
  for (const part of parts) if (!part.places && part.object === 'arch' && part.material === 'matte') { cut(part.geometry, sides, 0.06, WALL + 0.01); cut(part.geometry, within, HALF + 0.004, FAR + 0.004, TOP); }
  const build = furnish(), solid = new THREE.BufferGeometry(); solid.setAttribute('position', new THREE.Float32BufferAttribute(build.solid, 3));
  parts.push({ object: 'den', material: 'den', atlas: null, geometry: solid, places: null });
  return build;
}

// Removes what lies within all of the planes from a mesh, `wide` to both sides and up to z = `deep`; `level`: only what lies flat at that height
function cut(geometry, planes, wide, deep, level) {
  const names = Object.keys(geometry.attributes), sizes = names.map((n) => geometry.attributes[n].itemSize), at = names.indexOf('position'), { index } = geometry, out = [], read = (i) => names.map((n, a) => Array.from({ length: sizes[a] }, (_, c) => geometry.attributes[n].getComponent(i, c)));
  const kept = []; let changed = false;
  const side = (v, [x, y, z, d]) => v[at][0] * x + v[at][1] * y + v[at][2] * z - d, between = (a, b, t) => a.map((values, i) => values.map((v, c) => mix(v, b[i][c], t)));
  const split = (polygon, plane) => { const inner = [], outer = []; polygon.forEach((a, i) => { const b = polygon[(i + 1) % polygon.length], da = side(a, plane), db = side(b, plane); (da > 0 ? outer : inner).push(a); if (da > 0 !== db > 0) { const m = between(a, b, da / (da - db)); inner.push(m); outer.push(m); } }); return [inner, outer]; };
  for (let f = 0; f < index.count; f += 3) {
    const face = [0, 1, 2].map((k) => index.getX(f + k));
    const box = [0, 1, 2].map((c) => face.map((i) => geometry.attributes.position.getComponent(i, c)));
    if (Math.max(...box[0]) < X - wide || Math.min(...box[0]) > X + wide || Math.min(...box[1]) > 0.2 || Math.max(...box[2]) < SKIRT - 0.01 || Math.min(...box[2]) > deep || (level && box[1].some((y) => Math.abs(y - level) > 0.002))) { kept.push(...face); continue; }
    let rest = face.map(read); const pieces = [];
    for (const plane of planes) { const [inner, outer] = split(rest, plane); if (outer.length > 2) pieces.push(outer); rest = inner; if (rest.length < 3) break; }
    if (rest.length < 3) { kept.push(...face); continue; }
    changed = true; for (const p of pieces) for (let k = 1; k < p.length - 1; k++) out.push(p[0], p[k], p[k + 1]);
  }
  if (!changed) return;
  const old = geometry.attributes.position.count;
  names.forEach((n, a) => { const from = geometry.attributes[n], to = new Float32Array((old + out.length) * sizes[a]); for (let i = 0; i < old; i++) for (let c = 0; c < sizes[a]; c++) to[i * sizes[a] + c] = from.getComponent(i, c); out.forEach((v, i) => to.set(v[a], (old + i) * sizes[a])); geometry.setAttribute(n, new THREE.BufferAttribute(to, sizes[a])); });
  geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from([...kept, ...out.map((_, i) => old + i)]), 1));
}

function furnish() {
  const position = [], color = [], solid = [], things = [], shade = []; // shade: boxes that keep the lamp's light off
  const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), m = new THREE.Matrix4(), normal = new THREE.Matrix3();

  // What is painted: geometry with normals, placed by `at` and `turn`; paint: a colour, or what gives one for (x, y, z)
  const put = (geometry, paint, at = [0, 0, 0], { turn = [0, 0, 0], firm = true, glow = 0, outside = false, casts = false } = {}) => {
    m.makeRotationFromEuler(new THREE.Euler(...turn)).setPosition(X + at[0], at[1], at[2]); things.push({ geometry, m: m.clone(), paint, firm, glow, outside });
    if (casts) { geometry.computeBoundingBox(); shade.push(geometry.boundingBox.clone().applyMatrix4(m).expandByScalar(-0.0005)); }
  };
  const box = (x, y, z) => new THREE.BoxGeometry(x, y, z, ...[x, y, z].map((s) => Math.max(1, Math.round(s / 0.008)))), soft = (x, y, z, r) => new RoundedBoxGeometry(x, y, z, 4, r);
  // A sheet between two edges p(t, k), k 0..1, with normals towards `face(x, y, z)`
  const sheet = (p, rows, towards) => {
    const g = new THREE.PlaneGeometry(1, 1, STEPS, rows), a = g.attributes.position;
    for (let r = 0; r <= rows; r++) for (let i = 0; i <= STEPS; i++) a.setXYZ(r * (STEPS + 1) + i, ...p(i / STEPS, r / rows));
    g.computeVertexNormals(); const b = g.attributes.normal;
    for (let i = 0; i < a.count; i++) { const [x, y, z] = towards(a.getX(i), a.getY(i), a.getZ(i)); if (b.getX(i) * x + b.getY(i) * y + b.getZ(i) * z < 0) b.setXYZ(i, -b.getX(i), -b.getY(i), -b.getZ(i)); }
    return g;
  };
  const join = (a, b) => (t, k) => { const p = a(t), q = b(t); return p.map((s, i) => mix(s, q[i], k)); };

  // ---------------- the shell ----------------
  const middle = (x, y, z) => [-x, 0.07 - y, (NEAR + FAR) / 2 - z], dents = (x, y, z) => 0.0016 * Math.sin(x * 90 + z * 40) * Math.sin(y * 110 + z * 70);
  const wall = (t, z) => { const [x, y] = room(t), d = y > 0.001 ? dents(x, y, z) * (1 - sat((z - FAR + 0.02) / 0.02)) * sat((z - NEAR) / 0.02) : 0; return [x * (1 + d * 6), y * (1 + d * 6), z]; };
  const clay = (x, y, z) => c.set(0x9c6a42).multiplyScalar(0.92 + 0.1 * Math.sin(x * 260) * Math.sin(y * 210 + z * 180));
  put(sheet((t, k) => wall(t, mix(NEAR, FAR, k)), 22, middle), clay);
  put(sheet((t, k) => { const [x, y] = room(t); return [x * k, y * k, FAR + dents(x * k, y * k, 1) * (1 - k)]; }, 14, middle), clay);
  // The way in: plaster, chipped all round
  const inner = (z, a) => (t) => [...door(t, -0.0045 + 0.0035 * wave(t, a, a * 2)), z], outer = (t) => { const p = door(t, 0.0065 + 0.0035 * wave(t, 4, 1)); return [...p, (p[1] > TOP ? WALL : SKIRT) - 0.0002]; }, crest = (t) => [...door(t, 0.001 + 0.0018 * wave(t, 2, 5)), SKIRT - 0.0035 - 0.0012 * wave(t, 7, 3)];
  const plaster = (x, y, z) => c.set(0xcdbfa9).multiplyScalar(0.94 + 0.08 * Math.sin(x * 900 + y * 700)), towardsAxis = (x, y) => [-x, 0.05 - y, 0];
  put(sheet(join(outer, crest), 2, () => [0, 0, -1]), plaster, [0, 0, 0], { outside: true }); put(sheet(join(crest, inner(SKIRT + 0.002, 1)), 2, () => [0, 0, -1]), plaster, [0, 0, 0], { outside: true });
  put(sheet(join(inner(SKIRT + 0.002, 1), inner(NEAR, 1.2)), 6, towardsAxis), plaster);
  put(sheet(join(inner(NEAR, 1.2), (t) => wall(t, NEAR)), 8, () => [0, 0, 1]), clay);
  // Floor boards
  put(new THREE.PlaneGeometry(HALF * 2, FAR - SKIRT).rotateX(-Math.PI / 2), 0x140b06, [0, 0.0007, (SKIRT + FAR) / 2], { firm: false });
  const wide = (HALF * 2) / 13;
  for (let i = 0; i < 13; i++) {
    const tone = rgb(0x8a5a34).multiplyScalar(0.8 + 0.35 * Math.abs(Math.sin(i * 4.7))), x = -HALF + wide * (i + 0.5), from = Math.abs(x) < DOOR.half + wide / 2 ? SKIRT - 0.001 : NEAR - 0.004;
    put(new THREE.PlaneGeometry(wide - 0.0011, FAR - from, 3, 30).rotateX(-Math.PI / 2), (px, py, pz) => c.copy(tone).multiplyScalar(0.94 + 0.08 * Math.sin(px * 1500 + Math.sin(pz * 60 + i) * 2)), [x, FLOOR, (from + FAR) / 2], { firm: false });
  }
  put(new THREE.PlaneGeometry(HALF * 2, FAR - NEAR).rotateX(-Math.PI / 2), 0, [0, FLOOR, (NEAR + FAR) / 2], { glow: -1 }); put(new THREE.PlaneGeometry(DOOR.half * 2, NEAR - SKIRT).rotateX(-Math.PI / 2), 0, [0, FLOOR, (NEAR + SKIRT) / 2], { glow: -1 }); // to stand on, not drawn

  // ---------------- things found in the office ----------------
  // A matchbox with a blanket for a bed, along the back wall
  const bed = [0.098, 3.024], card = 0xb9692a;
  put(box(0.096, 0.002, 0.05), card, [bed[0], FLOOR + 0.001, bed[1]]); for (const s of [-1, 1]) { put(box(0.096, 0.017, 0.0016), s < 0 ? (x, y) => c.set(Math.abs(y - 0.01) < 0.005 ? 0x4b2a22 : card) : card, [bed[0], FLOOR + 0.0085, bed[1] + s * 0.0245], { casts: s < 0 }); put(box(0.0016, 0.021, 0.05), card, [bed[0] + s * 0.0475, FLOOR + 0.0105, bed[1]], { casts: true }); }
  put(soft(0.09, 0.016, 0.046, 0.005), 0xe6dac3, [bed[0], FLOOR + 0.011, bed[1]]); put(soft(0.064, 0.0125, 0.0535, 0.005), (x) => c.set(Math.abs(((x - X) * 1000) % 16) < 3 ? 0xe2c9a0 : 0xb03a2c), [bed[0] - 0.0165, FLOOR + 0.0175, bed[1]], { turn: [0, 0.02, 0] }); put(soft(0.019, 0.0085, 0.036, 0.0042), 0xf3ead8, [bed[0] + 0.031, FLOOR + 0.0215, bed[1]], { turn: [0, -0.08, 0.16] });
  // A reel of thread for a table with a thimble on it, a bottle cap for a stool
  const reel = [-0.09, 2.985], lathe = (points) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  put(lathe([[0.019, 0], [0.019, 0.004], [0.012, 0.0055]]), 0xc49a63, [reel[0], FLOOR, reel[1]]); put(lathe(Array.from({ length: 19 }, (_, i) => [0.0148 + 0.0006 * (i % 2), 0.0052 + i * 0.001])), 0x2f7f86, [reel[0], FLOOR, reel[1]]);
  put(lathe([[0.012, 0.0225], [0.019, 0.024], [0.0195, 0.0275], [0.0188, 0.0285], [0.004, 0.0285], [0.0001, 0.0285]]), 0xc49a63, [reel[0], FLOOR, reel[1]]); shade.push(new THREE.Box3(new THREE.Vector3(X + reel[0] - 0.014, 0, reel[1] - 0.014), new THREE.Vector3(X + reel[0] + 0.014, 0.028, reel[1] + 0.014)));
  put(lathe([[0.0001, 0.001], [0.0048, 0.001], [0.0054, 0.01], [0.006, 0.0102], [0.006, 0.0112], [0.0052, 0.0112], [0.0044, 0.003]]), 0xb9bcc2, [reel[0] - 0.005, FLOOR + 0.0285, reel[1] + 0.004]);
  const cap = lathe([[0.0142, 0.0002], [0.0132, 0.0055], [0.0118, 0.0068], [0.0001, 0.0068]]), ca = cap.attributes.position; for (let i = 0; i < ca.count; i++) { const k = 1 + 0.045 * Math.cos(Math.atan2(ca.getZ(i), ca.getX(i)) * 14) * sat((0.0066 - ca.getY(i)) / 0.004); ca.setX(i, ca.getX(i) * k); ca.setZ(i, ca.getZ(i) * k); } cap.computeVertexNormals();
  put(cap, 0xd2a02c, [reel[0] - 0.021, FLOOR, reel[1] - 0.053], { turn: [0, 0.4, 0] });
  // A round mat, a shelf made of a stick, sugar on it, and the notice from the wall outside
  put(new THREE.RingGeometry(0.0005, 0.043, 44, 12).rotateX(-Math.PI / 2), (x, y, z) => c.set([0xa33b2e, 0xe0c79b, 0x2f6f78, 0xe0c79b][Math.floor(Math.hypot(x - X - 0.02, z - 2.885) / 0.0075) % 4]), [0.02, FLOOR + 0.0007, 2.885], { firm: false });
  put(box(0.022, 0.0022, 0.1), 0xd8b27a, [-HALF + 0.011, 0.082, 2.87], { casts: true, firm: false }); for (const [z, y, s] of [[2.845, 0, 0.011], [2.86, 0, 0.011], [2.852, 0.011, 0.01]]) put(box(s, s, s), 0xf4efe6, [-HALF + 0.0115, 0.0831 + y + s / 2, z], { turn: [0, z * 50, 0], firm: false }); put(new THREE.SphereGeometry(0.0075, 14, 10), 0xc07a35, [-HALF + 0.012, 0.0895, 2.895], { firm: false });
  // The lamp on its wire
  const wire = HIGH - LAMP.y; put(new THREE.CylinderGeometry(0.0006, 0.0006, wire, 6), 0x15100c, [LAMP.x - X, LAMP.y + 0.011 + wire / 2, LAMP.z], { firm: false }); put(new THREE.CylinderGeometry(0.0026, 0.0032, 0.0065, 14), 0x2b2724, [LAMP.x - X, LAMP.y + 0.0095, LAMP.z], { firm: false }); put(new THREE.SphereGeometry(0.0068, 18, 14), 0xffe9b8, [LAMP.x - X, LAMP.y, LAMP.z], { firm: false, glow: 1 });

  // ---------------- light ----------------
  const ray = new THREE.Ray(), met = new THREE.Vector3(), warm = rgb(0xffb765), dusk = rgb(0x8d6a58), day = rgb(0xffffff), lit = new THREE.Color();
  function light(p, n, glow, outside) {
    if (glow) return lit.setScalar(1);
    const to = met.subVectors(LAMP, p), d = to.length(); to.divideScalar(d);
    if (outside) return lit.copy(day).multiplyScalar(0.5 + 0.28 * Math.max(0, n.y) + 0.24 * Math.max(0, -n.z));
    let direct = sat((n.dot(to) + 0.12) / 1.12); ray.set(p, to.clone()); ray.origin.addScaledVector(n, 0.0008);
    if (direct > 0) for (const b of shade) { const h = ray.intersectBox(b, met); if (h && h.distanceTo(ray.origin) < d - 0.008 && h.distanceTo(ray.origin) > 0.0005) { direct *= 0.12; break; } }
    const near = (gap, across) => 1 - 0.42 * (1 - sat(gap / 0.035)) * (1 - Math.abs(across)), corner = near(p.y, n.y) * near(HALF - Math.abs(p.x - X), n.x) * near(FAR - p.z, n.z);
    lit.copy(dusk).multiplyScalar(0.42 * corner); const k = (direct * corner * 2.1) / (1 + (d / 0.085) ** 2); lit.r += warm.r * k; lit.g += warm.g * k; lit.b += warm.b * k;
    const open = 0.5 * sat(1 - (p.z - SKIRT) / 0.07) * sat(0.6 - n.z * 0.6); lit.r += open; lit.g += open; lit.b += open; // from the office
    return lit;
  }
  for (const { geometry, m, paint, firm, glow, outside } of things) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, a = g.attributes.position, b = g.attributes.normal; normal.getNormalMatrix(m);
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m); if (firm) solid.push(v.x, v.y, v.z); if (glow < 0) continue;
      n.fromBufferAttribute(b, i).applyMatrix3(normal).normalize(); const tone = typeof paint === 'function' ? paint(v.x, v.y, v.z) : c.set(paint); c.copy(tone).multiply(light(v, n, glow, outside));
      position.push(v.x, v.y, v.z); color.push(c.r, c.g, c.b);
    }
  }
  const object = new THREE.Group(), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  object.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  return { object, solid, lamp: LAMP, notice: { x: X - 0.02, y: 0.098, z: FAR - 0.0035 } };
}
