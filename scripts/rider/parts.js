import * as THREE from 'three';
import { cone, ell, rbox, union, body, mesh } from './sdf.js';
import { ARM, CHAINS, D, KNUCKLE, LEG, Q, SIDES, V } from '../../src/rider/body.js';

// Every piece of the rider as { bone, geometry in the frame of that bone, material, color }. Signed distance shapes
// (sdf.js) are meshed finely here and thinned out by build.mjs.
const { lerp, smoothstep } = THREE.MathUtils;
const C = (hex) => new THREE.Color(hex);
const COLOR = { shell: C(0x32130a), plate: C(0x4a1c0d), cream: C(0xd9992f), dark: C(0x120d0c), trim: C(0xe2a23a), blue: C(0x2463d6) };
const c = D.chest, n = (s) => (s > 0 ? 'L' : 'R');

export function parts(rest) {
  const list = [];
  const add = (bone, geometry, { scale = 1, at = V(), q = new THREE.Quaternion(), color = null, material = 'paint', error = 0.0007, weights } = {}) => {
    const g = geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(at, q, typeof scale === 'number' ? V(scale, scale, scale) : scale));
    if (typeof scale !== 'number' && scale.x * scale.y * scale.z < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]]; }
    list.push({ bone, geometry: g, color, material, error, weights });
  };
  helmet(add); chest(add); belt(add); limbs(add); wings(add); suit(add, rest); trailing(add, rest);
  return list;
}

function helmet(add) {
  const scale = V(...D.head), put = (shape, cell, o) => add('head', shape.isBufferGeometry ? shape : mesh(shape, cell), { scale, ...o });
  const shell = { color: COLOR.shell }, metal = { material: 'metal' };
  put(union([ell(V(0, 0.08, -0.06), [0.97, 0.98, 1.03]), ell(V(0, -0.34, -0.2), [0.8, 0.66, 0.84])], 0.2), 0.05, shell);
  put(ell(V(0, -0.2, 0.16), [0.76, 0.76, 0.9]), 0.05, { color: COLOR.dark });
  // Compound eyes in gold rims, brow ridges meeting in a V, a crest along the top
  const eye = { p: [0.4, 0.02, 0.66], r: [0.3, 0.5, 0.27], q: [-0.12, 0.5, -0.52] }, ball = new THREE.SphereGeometry(1, 30, 20).rotateY(-Math.PI / 2);
  for (const s of SIDES) {
    const q = Q(eye.q[0], s * eye.q[1], s * eye.q[2]), g = ball.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(V(s * eye.p[0], eye.p[1], eye.p[2]), q, V(...eye.r)));
    put(g, 0, { material: 'eye', error: 0 });
    put(ell(V(s * eye.p[0], eye.p[1], eye.p[2] - 0.05), [eye.r[0] * 1.14, eye.r[1] * 1.14, eye.r[2]], q), 0.035, metal);
  }
  put(union([...SIDES.map((s) => cone(V(s * 0.03, 0.2, 1.06), V(s * 0.84, 0.86, 0.34), 0.085, 0.03)), cone(V(0, 0.34, 1.0), V(0, -0.2, 1.06), 0.075, 0.05)], 0.06), 0.03, shell);
  put(union([cone(V(0, 0.55, 0.98), V(0, 1.16, 0.2), 0.07, 0.07), cone(V(0, 1.16, 0.2), V(0, 1.0, -0.95), 0.07, 0.02)], 0.1), 0.03, metal);
  // The mouth plate with its slits, between a pair of roach mandibles that open
  const jaw = ell(V(0, -0.62, 0.55), [0.4, 0.32, 0.46]);
  put(jaw, 0.035, metal);
  for (const y of [-0.52, -0.64, -0.76]) put({ lo: [-0.3, y - 0.05, 0.6], hi: [0.3, y + 0.05, 1.05], d: (a, b, z) => Math.max(jaw.d(a, b, z) - 0.006, Math.abs(b - y) - 0.026, Math.abs(a) - 0.25 - 0.3 * (y + 0.64), 0.6 - z) }, 0.014, { color: COLOR.dark, error: 0.0003 });
  for (const s of SIDES) {
    const at = (x, y, z) => V(s * (x - 0.66), y + 0.4, z - 0.4);
    add('jaw' + n(s), mesh(union([cone(at(0.66, -0.42, 0.42), at(0.56, -0.78, 0.72), 0.13, 0.11), cone(at(0.56, -0.78, 0.72), at(0.2, -0.95, 0.98), 0.1, 0.03)], 0.05), 0.03), { scale, color: COLOR.cream });
    put(ell(V(s * 0.95, -0.12, -0.04), [0.1, 0.25, 0.25]), 0.035, metal);
    put(cone(V(s * 0.24, 0.66, 0.66), V(s * 0.32, 1.06, 0.68), 0.1, 0.055), 0.03, { color: COLOR.dark });
  }
  put(ell(V(0, 0.5, 1.0), [0.09, 0.12, 0.08]), 0.025, { material: 'lamp' });
}

function chest(add) {
  // Flat plates overlapping like those of an insect, gold ridges in a V
  const slab = (x, y, w, h, pitch, roll) => union(SIDES.map((s) => rbox(V(s * x, y, 0.6), [w, h, 0.17], 0.14, Q(pitch, s * 0.42, s * roll))), 0.01), on = { scale: c };
  add('chest', mesh(slab(0.44, 0.24, 0.44, 0.33, -0.16, 0.2), 0.035), { ...on, color: COLOR.plate });
  add('chest', mesh(slab(0.37, -0.2, 0.37, 0.25, 0.12, 0.34), 0.035), { ...on, color: COLOR.shell });
  add('chest', mesh(union(SIDES.map((s) => cone(V(s * 0.03, -0.14, 0.9), V(s * 0.86, 0.42, 0.56), 0.05, 0.04)), 0.03), 0.025), { ...on, material: 'metal' });
  add('chest', mesh(ell(V(0, 0.24, 0.82), [0.12, 0.2, 0.1]), 0.025), { ...on, material: 'lamp' });
  // The shield behind a roach's head: pale rim, two dark blotches
  const blotch = C(0x1a0a06), pattern = (o, x, y) => {
    const b = Math.min(...SIDES.map((s) => Math.hypot((x - s * 0.38) / 0.4, (y - 0.02) / 0.46))), edge = Math.hypot(x, (y + 0.02) / 0.63);
    o.copy(COLOR.cream).lerp(COLOR.plate, smoothstep(1.02 - edge, 0, 0.16)).lerp(blotch, 1 - smoothstep(b, 0.84, 1.0));
  };
  add('chest', mesh(union([ell(V(), [1.12, 0.74, 0.25]), ell(V(0, 0.1, 0.06), [0.9, 0.5, 0.34])], 0.1), 0.045, pattern), { scale: c, at: V(0, c * 0.52, -c * 0.72), q: Q(0.42), error: 0.0001 });
  for (const s of SIDES) {
    const scale = V(c * s, c, c), bone = 'pauldron' + n(s);
    add(bone, mesh(union([ell(V(), [0.44, 0.34, 0.46]), cone(V(0.1, 0.12, 0), V(0.66, 0.44, -0.1), 0.17, 0.015)], 0.12), 0.035), { scale, color: COLOR.shell });
    add(bone, mesh(cone(V(-0.1, 0.08, 0.44), V(0.36, 0.06, 0.3), 0.05, 0.02), 0.025), { scale, material: 'metal' });
  }
  for (let i = 0; i < 4; i++) add(`band${i}`, mesh(ell(V(0, 0, -0.12), [0.72, 0.17, 0.5]), 0.035), { scale: c * lerp(1, 0.74, (i + 0.35) / 4), color: COLOR.cream });
}

const ring = (rx, rz, y, r, k) => Array.from({ length: k }, (_, i) => { const p = (j) => V(rx * Math.sin((j / k) * 2 * Math.PI), y, rz * Math.cos((j / k) * 2 * Math.PI)); return cone(p(i), p(i + 1), r); });
const block = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

function belt(add) { // with a network socket for a buckle
  const o = { scale: Math.max(D.waist * 1.04, D.hip + 0.012), at: V(0, D.waist * 0.5, 0) }, metal = { ...o, material: 'metal' }, dark = { ...o, color: COLOR.dark, error: 0 };
  add('hip', mesh(union([...ring(1, 0.86, 0.05, 0.1, 24), ...ring(1, 0.86, -0.07, 0.1, 24)], 0.02), 0.05), metal);
  add('hip', mesh(rbox(V(0, 0, 0.98), [0.53, 0.37, 0.1], 0.05), 0.035), metal);
  add('hip', block(0.84, 0.54, 0.06, 0, 0, 1.07), { ...o, material: 'belt', error: 0 });
  add('hip', block(0.66, 0.32, 0.05, 0, -0.04, 1.1), dark);
  add('hip', block(0.3, 0.12, 0.05, 0, 0.17, 1.1), dark);
  for (let i = 0; i < 6; i++) add('hip', block(0.045, 0.14, 0.03, -0.25 + i * 0.1, -0.12, 1.125), { ...metal, error: 0 });
  add('hip', new THREE.TorusGeometry(0.24, 0.1, 10, 24).rotateY(Math.PI / 2).translate(-1.1, -0.16, 0.05), { ...o, color: COLOR.blue, error: 0 });
}

function limbs(add) {
  const spikes = (k, r, up) => union(Array.from({ length: k }, (_, i) => { const y = lerp(0.3, 0.8, i / (k - 1)); return cone(V(0, y, -r * 0.8), V(0, y + 0.06 * up, -r - 0.17), 0.045, 0.006); }), 0.01);
  const g = 0.215, h = 0.21;
  const fore = [[mesh(cone(V(0, 0.34, 0), V(0, 0.9, 0), g * 0.9, g * 0.98), 0.04), { color: COLOR.shell }], [mesh(union(ring(g * 0.98, g * 0.98, 0.93, 0.05, 28), 0.004), 0.025), { color: COLOR.cream }], [mesh(spikes(3, g * 0.85, -1), 0.022), { color: COLOR.cream, error: 0.0003 }]];
  const shin = [[mesh(union([cone(V(0, 0.16, 0.01), V(0, 0.45, -0.01), h * 0.95, h * 1.02), cone(V(0, 0.45, -0.01), V(0, 1, 0), h * 1.02, h * 0.78)], 0.08), 0.035), { color: COLOR.shell }], [mesh(ell(V(0, 0.06, h * 0.7), [h * 0.72, 0.13, h * 0.55]), 0.025), { color: COLOR.cream }], [mesh(spikes(4, h * 0.9, 1), 0.022), { color: COLOR.cream, error: 0.0003 }], [mesh(cone(V(0, 0.1, h * 1.1), V(0, 0.92, h * 0.72), 0.035, 0.02), 0.02), { material: 'metal' }]];
  // Ankle at the origin, toes towards +z, sole at -1, a pair of claws in front
  const sole = cone(V(0, -0.94, -0.3), V(0, -0.94, 1.3), 0.5, 0.56);
  const foot = [[mesh(union([ell(V(0, -0.45, 0.15), [0.62, 0.6, 0.8]), ell(V(0, -0.62, 0.95), [0.66, 0.42, 0.82]), cone(V(0, 0.1, -0.05), V(0, -0.4, -0.1), 0.58, 0.6)], 0.25), 0.06), { color: COLOR.shell }], [mesh({ ...sole, d: (x, y, z) => Math.max(sole.d(x, y, z), Math.abs(y + 0.9) - 0.1) }, 0.05), { color: COLOR.dark }], [mesh(union(SIDES.map((s) => cone(V(s * 0.26, -0.55, 1.6), V(s * 0.42, -0.84, 2.05), 0.15, 0.02)), 0.02), 0.04), { color: COLOR.cream, error: 0.0003 }]];
  // Flat hand, fingers towards +y, palm facing -z; the fingers fold at two joints
  const palm = [ell(V(0, 0.45, 0), [0.68, 0.64, 0.38])], [k1, k2] = KNUCKLE;
  for (let i = 0; i < 4; i++) { const x = -0.48 + i * 0.32; palm.push(cone(V(x, 0.8, 0), V(x * 1.12, k2, -0.02), 0.19, 0.17), cone(V(x * 1.12, k2, -0.02), V(x * 1.16, 1.7, -0.06), 0.17, 0.13)); }
  const hand = mesh(union([...palm, cone(V(0.5, 0.3, -0.08), V(0.98, 0.72, -0.2), 0.21, 0.16)], 0.07), 0.05);
  for (const s of SIDES) {
    const k = n(s), scale = V(s, 1, 1);
    for (const [geo, o] of fore) add('fore' + k, geo, { ...o, scale: scale.clone().multiplyScalar(D.arm[1]) });
    for (const [geo, o] of shin) add('shin' + k, geo, { ...o, scale: scale.clone().multiplyScalar(D.leg[1]) });
    for (const [geo, o] of foot) add('foot' + k, geo, { ...o, scale: scale.clone().multiplyScalar(D.foot) });
    add('hand' + k, hand, {
      scale: scale.clone().multiplyScalar(D.hand), color: COLOR.cream, error: 0.0003,
      weights(x, y, z) { // in the frame of the hand
        x *= s / D.hand; y /= D.hand; z /= D.hand;
        const thumb = smoothstep(x - 0.45 * y, 0.34, 0.6) * smoothstep(y, 0.15, 0.4) * (1 - smoothstep(y, 0.98, 1.1)), f = smoothstep(y, k1 - 0.16, k1 + 0.16), t = smoothstep(y, k2 - 0.14, k2 + 0.14);
        return [['thumb' + k, thumb], ['tip' + k, (1 - thumb) * t], ['finger' + k, (1 - thumb) * (f - t)], ['hand' + k, (1 - thumb) * (1 - f)]];
      },
    });
  }
  const u = D.arm[1]; // the cable shooter, on the right wrist
  add('foreR', mesh(rbox(V(-0.16, 0.62, 0.17), [0.09, 0.17, 0.11], 0.03, Q(0, -0.8)), 0.025), { scale: u, material: 'metal' });
  add('foreR', mesh(rbox(V(-0.17, 0.86, 0.18), [0.055, 0.1, 0.07], 0.015, Q(0, -0.8)), 0.02), { scale: u, color: COLOR.blue });
}

function surface(U, N, at) { // at(u, t) → { p, uv, color }
  const pos = [], uv = [], col = [], idx = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= U; i++) { const o = at(i / U, j / N); pos.push(...o.p); uv.push(i / U, j / N); if (o.color) col.push(o.color.r, o.color.g, o.color.b); }
  for (let j = 0; j < N; j++) for (let i = 0; i < U; i++) { const a = j * (U + 1) + i, b = a + U + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function wings(add) {
  const len = D.wingCase;
  for (const s of SIDES) {
    // A case wrapped round the back, ribbed, with a gold edge
    add('case' + n(s), surface(26, 34, (u, t) => {
      const prof = Math.pow(1 - Math.pow(t, 2.2), 0.8), a = u * 1.35 * prof + 0.1 * t, r = c * (lerp(0.86, 0.72, t) + 0.14 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.014 * Math.cos(u * 12 * Math.PI) * Math.min(1, t * 6) * prof);
      const gold = Math.min(u * 11, (1 - u) * 12, (1 - t) * 18) < 1;
      return { p: [s * r * Math.sin(a) * 1.12, -t * len, -r * Math.cos(a) + 0.2 * c], color: gold ? COLOR.trim : COLOR.plate.clone().multiplyScalar(0.9).lerp(COLOR.shell, 0.55 * t) };
    }), { error: 0 });
    add('wing' + n(s), surface(12, 12, (u, t) => { const a = lerp(0.12, 1.25, u), r = t * len * 1.15 * (0.72 + 0.28 * Math.sin(Math.PI * (0.25 + 0.6 * u))); return { p: [s * r * Math.cos(a), -r * Math.sin(a) + 0.03 * t, -0.02 * Math.sin(u * 9) * t] }; }), { material: 'wing', error: 0 });
  }
}

// The black suit: one skin from the neck to the ankles and wrists
function suit(add, rest) {
  const { hip, spine, chest: top, neck, head } = rest, limb = (a, k, b, r) => {
    const at = [], m = 5, soft = 0.22;
    for (let i = 0; i <= 2 * m; i++) { const t = i / m, p = t < 1 ? a.clone().lerp(k, t) : k.clone().lerp(b, t - 1), e = Math.max(0, 1 - Math.abs(t - 1) / 0.4); p.lerp(a.clone().lerp(k, 0.8).lerp(k.clone().lerp(b, 0.2), 0.5), e * soft); at.push([p, t < 1 ? lerp(r[0], r[1], t) : lerp(r[1], r[2], t - 1)]); }
    const seg = at.slice(1).map(([p, q], i) => cone(at[i][0], p, at[i][1], q));
    return { root: union(seg.slice(0, 3), 0.002), rest: union(seg.slice(2), 0.002) };
  };
  const all = SIDES.flatMap((s) => { const k = n(s); return [
    { names: ['thigh', 'knee', 'shin'].map((b) => b + k), pts: [rest['thigh' + k].p, rest['shin' + k].p, rest['foot' + k].p], r: D.legR, from: 'hip', blend: 0.34 },
    { names: ['upper', 'elbow', 'fore'].map((b) => b + k), pts: [rest['upper' + k].p, rest['fore' + k].p, rest['hand' + k].p], r: D.armR, from: 'chest', blend: 0.3 }]; });
  for (const l of all) l.shape = limb(...l.pts, l.r);
  const core = union([ell(top.p, [c, c * 0.95, c * 0.74], top.q), ell(spine.p, [D.waist, D.spine * 0.42 + 0.02, D.waist * 0.8], spine.q), ell(hip.p, [D.hip + D.legR[0] * 0.78, D.waist * 0.82, D.waist * 0.86], hip.q), cone(top.p, neck.p, c * 0.5, D.head[0] * 0.5), cone(neck.p, head.p, D.head[0] * 0.48, D.head[0] * 0.5)], 0.045);
  const line = [hip, spine, top, neck, head], names = ['hip', 'spine', 'chest', 'neck', 'head'];
  const weights = (x, y, z) => {
    const p = V(x, y, z), out = [], dc = core.d(x, y, z);
    let free = 1;
    for (const l of all) {
      const d = Math.min(l.shape.root.d(x, y, z), l.shape.rest.d(x, y, z));
      if (d > 0.02) continue;
      const [a, k, b] = l.pts, L1 = a.distanceTo(k), L2 = k.distanceTo(b), u1 = p.clone().sub(a).dot(k.clone().sub(a)) / (L1 * L1), u2 = p.clone().sub(k).dot(b.clone().sub(k)) / (L2 * L2);
      const own = smoothstep(u1, -0.06, l.blend) * smoothstep(dc - d, -0.03, 0.012), t = u2 > 0 && u1 > 0.5 ? u2 * L2 : (u1 - 1) * L1; // along the limb, 0 at the joint
      const w = own * free, lo = 1 - smoothstep(t, -0.055, 0), hi = smoothstep(t, 0, 0.055);
      out.push([l.names[0], w * lo], [l.names[1], w * (1 - lo - hi)], [l.names[2], w * hi]); free -= w;
    }
    for (let i = 0; i < 4; i++) { const a = line[i].p.y, b = line[i + 1].p.y; if (i === 0 && y <= a) { out.push(['hip', free]); break; } if (y <= b || i === 3) { const t = smoothstep(y, a, b); out.push([names[i], free * (1 - t)], [names[i + 1], free * t]); break; } }
    return out;
  };
  add(null, mesh(body(core, all.map((l) => l.shape), 0.035), 0.011), { material: 'suit', weights, error: 0.0004 });
}

function trailing(add, rest) {
  for (const s of SIDES) {
    const name = 'antenna' + n(s), pts = CHAINS[name].points.map((p) => p.clone().applyQuaternion(rest.head.q).add(rest.head.p)), curve = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(curve, 56, 1, 7), p = g.attributes.position, col = [], o = V(), v = V(), k = new THREE.Color(), dark = C(0x35150b), along = [];
    for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 8) / 56; curve.getPointAt(t, o); v.fromBufferAttribute(p, i).sub(o).multiplyScalar(lerp(0.0088, 0.0024, t) * (1 + 0.07 * Math.cos(t * 56 * Math.PI))).add(o); p.setXYZ(i, v.x, v.y, v.z); k.copy(dark).lerp(COLOR.cream, t); col.push(k.r, k.g, k.b); along.push(curve.getUtoTmapping(t) * 8); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    add(null, g, { error: 0, weights: chained(name, 8, along) });
  }
  const r = Math.max(c * 0.62, D.head[0] * 0.56), at = V(0, -0.004, 0);
  for (const [k, y, w] of [[1, 0, 0.03], [1.08, -0.024, 0.021]]) add('neck', mesh(union(ring(r * k, r * k * 0.92, y, w, 20), 0.008), 0.011), { material: 'scarf', color: C(0xb3161d), at, q: Q(0.16) });
  const curve = new THREE.CatmullRomCurve3(CHAINS.scarf.points.map((p) => p.clone().applyQuaternion(rest.chest.q).add(rest.chest.p))), along = [], red = C(0xb3161d), pale = C(0xfff4e6), U = 6, N = 40;
  const g = surface(U, N, (u, t) => {
    const p = curve.getPointAt(t), T = curve.getTangentAt(t), x = V(1, 0, 0).addScaledVector(T, -T.x).normalize(), out = x.clone().cross(T), s = u * 2 - 1, w = c * 0.62 * lerp(0.5, 1.15, Math.min(1, t * 1.6));
    along.push(curve.getUtoTmapping(t) * 10);
    return { p: p.addScaledVector(x, s * w * 0.5).addScaledVector(out, 0.1 * w * Math.cos(s * 3 + t * 9)).toArray(), color: (t > 0.84 && t < 0.89) || (t > 0.93 && t < 0.97) ? pale : red };
  });
  add(null, g, { material: 'scarf', error: 0, weights: chained('scarf', 10, along) });
}
// Along a chain every vertex follows the two nearest links
function chained(name, count, along) {
  return (x, y, z, i) => { const t = Math.min(count - 1, Math.max(0, along[i] - 0.5)), a = Math.floor(t), f = t - a; return [[name + a, 1 - f], [name + Math.min(count - 1, a + 1), f]]; };
}
