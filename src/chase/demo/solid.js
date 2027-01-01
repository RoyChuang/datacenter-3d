// The office as triangles in a tree: what the roach crawls on and what blocks the view
const LEAF = 4;
export class Solid {
  constructor({ lo, span }, { points, faces }) {
    const n = faces.length / 3, k = span / 65535, P = (this.p = new Float32Array(points.length)), F = (this.f = faces);
    for (let i = 0; i < points.length; i++) P[i] = lo[i % 3] + points[i] * k;
    const box = new Float32Array(n * 6), mid = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { const x = P[F[i * 3] * 3 + a], y = P[F[i * 3 + 1] * 3 + a], z = P[F[i * 3 + 2] * 3 + a]; box[i * 6 + a] = Math.min(x, y, z); box[i * 6 + 3 + a] = Math.max(x, y, z); mid[i * 3 + a] = (box[i * 6 + a] + box[i * 6 + 3 + a]) / 2; }
    const order = (this.order = Uint32Array.from({ length: n }, (_, i) => i)), most = n * 2;
    this.b = new Float32Array(most * 6); this.child = new Int32Array(most); this.count = new Int32Array(most); this.nodes = 1;
    const todo = [[0, 0, n]], B = 12, bins = new Float64Array(B * 7);
    while (todo.length) {
      const [id, from, to] = todo.pop(), b = this.b, lo6 = id * 6;
      for (let a = 0; a < 3; a++) { b[lo6 + a] = 1e9; b[lo6 + 3 + a] = -1e9; }
      const c0 = [1e9, 1e9, 1e9], c1 = [-1e9, -1e9, -1e9];
      for (let i = from; i < to; i++) { const t = order[i]; for (let a = 0; a < 3; a++) { b[lo6 + a] = Math.min(b[lo6 + a], box[t * 6 + a]); b[lo6 + 3 + a] = Math.max(b[lo6 + 3 + a], box[t * 6 + 3 + a]); const m = mid[t * 3 + a]; if (m < c0[a]) c0[a] = m; if (m > c1[a]) c1[a] = m; } }
      let split = from;
      if (to - from > LEAF) {
        let best = 1e18, axis = 0, cut = 0;
        for (let a = 0; a < 3; a++) {
          const w = c1[a] - c0[a]; if (w < 1e-6) continue;
          for (let i = 0; i < B; i++) { bins[i * 7] = 0; for (let q = 0; q < 3; q++) { bins[i * 7 + 1 + q] = 1e9; bins[i * 7 + 4 + q] = -1e9; } }
          for (let i = from; i < to; i++) { const t = order[i], s = Math.min(B - 1, Math.floor(((mid[t * 3 + a] - c0[a]) / w) * B)) * 7; bins[s]++; for (let q = 0; q < 3; q++) { bins[s + 1 + q] = Math.min(bins[s + 1 + q], box[t * 6 + q]); bins[s + 4 + q] = Math.max(bins[s + 4 + q], box[t * 6 + 3 + q]); } }
          const area = (l, h) => { const x = Math.max(0, h[0] - l[0]), y = Math.max(0, h[1] - l[1]), z = Math.max(0, h[2] - l[2]); return x * y + y * z + z * x; }, right = [];
          let l = [1e9, 1e9, 1e9], h = [-1e9, -1e9, -1e9], m = 0;
          const grow = (i) => { const s = i * 7; m += bins[s]; for (let q = 0; q < 3; q++) { l[q] = Math.min(l[q], bins[s + 1 + q]); h[q] = Math.max(h[q], bins[s + 4 + q]); } return m * area(l, h); };
          for (let i = B - 1; i > 0; i--) right[i] = grow(i);
          l = [1e9, 1e9, 1e9]; h = [-1e9, -1e9, -1e9]; m = 0;
          for (let i = 0; i < B - 1; i++) { const cost = grow(i) + right[i + 1]; if (cost < best && m && m < to - from) { best = cost; axis = a; cut = c0[a] + (w * (i + 1)) / B; } }
        }
        if (best < 1e18) { let i = from, j = to - 1; while (i <= j) { if (mid[order[i] * 3 + axis] < cut) i++; else { const t = order[i]; order[i] = order[j]; order[j--] = t; } } split = i; }
        if (split === from || split === to) split = (from + to) >> 1;
      }
      if (split === from) { this.child[id] = from; this.count[id] = to - from; continue; }
      const at = this.nodes; this.nodes += 2; this.child[id] = at; this.count[id] = 0;
      todo.push([at, from, split], [at + 1, split, to]);
    }
    this.stack = new Int32Array(128);
  }

  // First thing hit from a towards b: { t 0..1, x, y, z, nx, ny, nz } with the normal towards a; any = the first found will do
  ray(ax, ay, az, bx, by, bz, any = false) {
    const { b, child, count, order, f, p, stack } = this, dx = bx - ax, dy = by - ay, dz = bz - az, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12);
    let best = 1, hit = -1, top = 1; stack[0] = 0;
    while (top) {
      const id = stack[--top], o = id * 6;
      let t0 = (b[o] - ax) * ix, t1 = (b[o + 3] - ax) * ix, lo = Math.min(t0, t1), hi = Math.max(t0, t1);
      t0 = (b[o + 1] - ay) * iy; t1 = (b[o + 4] - ay) * iy; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      t0 = (b[o + 2] - az) * iz; t1 = (b[o + 5] - az) * iz; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
      if (hi < Math.max(lo, 0) || lo > best) continue;
      if (!count[id]) { stack[top++] = child[id]; stack[top++] = child[id] + 1; continue; }
      for (let i = child[id]; i < child[id] + count[id]; i++) {
        const t = order[i] * 3, A = f[t] * 3, B = f[t + 1] * 3, C = f[t + 2] * 3, ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
        const hx = dy * vz - dz * vy, hy = dz * vx - dx * vz, hz = dx * vy - dy * vx, det = ux * hx + uy * hy + uz * hz;
        if (Math.abs(det) < 1e-12) continue;
        const s = 1 / det, sx = ax - p[A], sy = ay - p[A + 1], sz = az - p[A + 2], u = s * (sx * hx + sy * hy + sz * hz);
        if (u < 0 || u > 1) continue;
        const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = s * (dx * qx + dy * qy + dz * qz);
        if (v < 0 || u + v > 1) continue;
        const d = s * (vx * qx + vy * qy + vz * qz);
        if (d > 1e-5 && d < best) { best = d; hit = t; if (any) return true; }
      }
    }
    if (hit < 0) return null;
    const A = f[hit] * 3, B = f[hit + 1] * 3, C = f[hit + 2] * 3, ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) * (nx * dx + ny * dy + nz * dz > 0 ? -1 : 1); nx /= l; ny /= l; nz /= l;
    return { t: best, x: ax + dx * best, y: ay + dy * best, z: az + dz * best, nx, ny, nz };
  }
  blocked(ax, ay, az, bx, by, bz) { return this.ray(ax, ay, az, bx, by, bz, true) === true; }

  // Closest points of all faces within r of a point: fn(distance, x, y, z)
  touch(cx, cy, cz, r, fn) {
    const { b, child, count, order, f, p, stack } = this, rr = r * r; let top = 1; stack[0] = 0;
    while (top) {
      const id = stack[--top], o = id * 6, ex = Math.max(b[o] - cx, 0, cx - b[o + 3]), ey = Math.max(b[o + 1] - cy, 0, cy - b[o + 4]), ez = Math.max(b[o + 2] - cz, 0, cz - b[o + 5]);
      if (ex * ex + ey * ey + ez * ez > rr) continue;
      if (!count[id]) { stack[top++] = child[id]; stack[top++] = child[id] + 1; continue; }
      for (let i = child[id]; i < child[id] + count[id]; i++) {
        const t = order[i] * 3, q = closest(cx, cy, cz, p, f[t] * 3, f[t + 1] * 3, f[t + 2] * 3), dx = cx - q[0], dy = cy - q[1], dz = cz - q[2], d = dx * dx + dy * dy + dz * dz;
        if (d <= rr) fn(Math.sqrt(d), q[0], q[1], q[2]);
      }
    }
  }
}

// Ericson, Real-Time Collision Detection
const Q = [0, 0, 0];
function closest(x, y, z, p, A, B, C) {
  const ax = p[A], ay = p[A + 1], az = p[A + 2], ux = p[B] - ax, uy = p[B + 1] - ay, uz = p[B + 2] - az, vx = p[C] - ax, vy = p[C + 1] - ay, vz = p[C + 2] - az;
  const set = (s, t) => { Q[0] = ax + ux * s + vx * t; Q[1] = ay + uy * s + vy * t; Q[2] = az + uz * s + vz * t; return Q; };
  const px = x - ax, py = y - ay, pz = z - az, d1 = ux * px + uy * py + uz * pz, d2 = vx * px + vy * py + vz * pz; if (d1 <= 0 && d2 <= 0) return set(0, 0);
  const bx = px - ux, by = py - uy, bz = pz - uz, d3 = ux * bx + uy * by + uz * bz, d4 = vx * bx + vy * by + vz * bz; if (d3 >= 0 && d4 <= d3) return set(1, 0);
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return set(d1 / (d1 - d3), 0);
  const cx = px - vx, cy = py - vy, cz = pz - vz, d5 = ux * cx + uy * cy + uz * cz, d6 = vx * cx + vy * cy + vz * cz; if (d6 >= 0 && d5 <= d6) return set(0, 1);
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return set(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return set(1 - w, w); }
  const s = 1 / (va + vb + vc); return set(vb * s, vc * s);
}
