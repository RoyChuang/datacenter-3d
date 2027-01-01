import * as THREE from 'three';

// Signed distance primitives: { d(x, y, z), lo, hi }
export function cone(a, b, ra, rb = ra) {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, l = bx * bx + by * by + bz * bz || 1e-9, r = Math.max(ra, rb);
  return {
    lo: [Math.min(a.x, b.x) - r, Math.min(a.y, b.y) - r, Math.min(a.z, b.z) - r],
    hi: [Math.max(a.x, b.x) + r, Math.max(a.y, b.y) + r, Math.max(a.z, b.z) + r],
    d(x, y, z) {
      const px = x - a.x, py = y - a.y, pz = z - a.z;
      const h = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l));
      return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
    },
  };
}
export function ell(c, r, q = new THREE.Quaternion()) {
  const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q)).elements, R = Math.max(...r);
  return {
    lo: [c.x - R, c.y - R, c.z - R], hi: [c.x + R, c.y + R, c.z + R],
    d(x, y, z) {
      const a = x - c.x, b = y - c.y, e = z - c.z;
      const u = (m[0] * a + m[1] * b + m[2] * e) / r[0], v = (m[3] * a + m[4] * b + m[5] * e) / r[1], w = (m[6] * a + m[7] * b + m[8] * e) / r[2];
      const k0 = Math.hypot(u, v, w), k1 = Math.hypot(u / r[0], v / r[1], w / r[2]);
      return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
    },
  };
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export function union(prims, k = 0.03) {
  return box(prims, (x, y, z) => { let d = 1e9; for (const p of prims) d = smin(d, p.d(x, y, z), k); return d; });
}
// Each limb melts into the core at its root only, never where it merely passes by
export function body(core, limbs, k) {
  return box([core, ...limbs.flatMap((l) => [l.root, l.rest])], (x, y, z) => {
    const c = core.d(x, y, z); let d = c;
    for (const l of limbs) d = Math.min(d, smin(c, l.root.d(x, y, z), k), l.rest.d(x, y, z));
    return d;
  });
}
export function carve(a, b, k = 0.01) { return { lo: a.lo, hi: a.hi, d: (x, y, z) => -smin(-a.d(x, y, z), b.d(x, y, z), k) }; }
function box(list, d) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of list) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.lo[i]); hi[i] = Math.max(hi[i], p.hi[i]); }
  return { lo, hi, d };
}

// Surface nets, with the vertices pulled onto the surface afterwards
export function mesh(f, cell = 0.012, color) {
  const B = 4, lo = f.lo.map((v) => v - 3 * cell), n = f.hi.map((v, i) => Math.ceil((v + 3 * cell - lo[i]) / cell / B) * B + 1);
  const [nx, ny, nz] = n, at = (i, j, k) => i + nx * (j + ny * k), val = new Float32Array(nx * ny * nz).fill(1);
  const done = new Uint8Array(val.length), reach = B * cell * 0.87 * 1.7 + 0.02;
  const live = [];
  for (let k = 0; k < nz - 1; k += B) for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < nx - 1; i += B) {
    const h = B / 2;
    const d = f.d(lo[0] + (i + h) * cell, lo[1] + (j + h) * cell, lo[2] + (k + h) * cell);
    if (Math.abs(d) > reach) { if (d < 0) for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) for (let a = 0; a <= B; a++) { const q = at(i + a, j + b, k + c); if (!done[q]) val[q] = -1; } continue; }
    live.push([i, j, k]);
    for (let c = 0; c <= B; c++) for (let b = 0; b <= B; b++) for (let a = 0; a <= B; a++) {
      const q = at(i + a, j + b, k + c);
      if (!done[q]) { done[q] = 1; val[q] = f.d(lo[0] + (i + a) * cell, lo[1] + (j + b) * cell, lo[2] + (k + c) * cell); }
    }
  }
  const pos = [], id = new Int32Array(val.length).fill(-1), idx = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8), cells = [];
  for (const [bi, bj, bk] of live) for (let c = 0; c < B; c++) for (let b = 0; b < B; b++) for (let a = 0; a < B; a++) {
    const i = bi + a, j = bj + b, k = bk + c; let s = 0;
    for (let e = 0; e < 8; e++) { v[e] = val[at(i + (e & 1), j + ((e >> 1) & 1), k + (e >> 2))]; if (v[e] < 0) s++; }
    if (!s || s === 8) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [p, q] of E) if ((v[p] < 0) !== (v[q] < 0)) {
      const t = v[p] / (v[p] - v[q]); m++;
      x += (p & 1) + ((q & 1) - (p & 1)) * t; y += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t; z += (p >> 2) + ((q >> 2) - (p >> 2)) * t;
    }
    id[at(i, j, k)] = pos.length / 3; cells.push([i, j, k]);
    pos.push(lo[0] + (i + x / m) * cell, lo[1] + (j + y / m) * cell, lo[2] + (k + z / m) * cell);
  }
  const quad = (a, b, c, d, flip) => { if (Math.min(a, b, c, d) < 0) return; flip ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (const [i, j, k] of cells) {
    const s = val[at(i, j, k)] < 0;
    if (j && k && s !== val[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (i && k && s !== val[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (i && j && s !== val[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const nor = new Float32Array(pos.length), col = color && new Float32Array(pos.length), e = 0.002, c = new THREE.Color();
  for (let q = 0; q < pos.length; q += 3) {
    let gx, gy, gz;
    for (let it = 0; it < 3; it++) {
      const [x, y, z] = [pos[q], pos[q + 1], pos[q + 2]], d = f.d(x, y, z);
      gx = f.d(x + e, y, z) - f.d(x - e, y, z); gy = f.d(x, y + e, z) - f.d(x, y - e, z); gz = f.d(x, y, z + e) - f.d(x, y, z - e);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      if (it < 2) { const s = Math.max(-cell, Math.min(cell, d)) * 0.8; pos[q] -= gx * s; pos[q + 1] -= gy * s; pos[q + 2] -= gz * s; }
    }
    nor.set([gx, gy, gz], q);
    if (color) { color(c, pos[q], pos[q + 1], pos[q + 2]); col.set([c.r, c.g, c.b], q); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (color) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
// Box of half size h with rounded edges
export function rbox(c, h, r, q = new THREE.Quaternion()) {
  const m = new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q)).elements, R = Math.hypot(...h);
  return {
    lo: [c.x - R, c.y - R, c.z - R], hi: [c.x + R, c.y + R, c.z + R],
    d(x, y, z) {
      const a = x - c.x, b = y - c.y, e = z - c.z;
      const u = Math.abs(m[0] * a + m[1] * b + m[2] * e) - h[0] + r, v = Math.abs(m[3] * a + m[4] * b + m[5] * e) - h[1] + r, w = Math.abs(m[6] * a + m[7] * b + m[8] * e) - h[2] + r;
      return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)) + Math.min(0, Math.max(u, v, w)) - r;
    },
  };
}
