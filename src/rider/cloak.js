import * as THREE from 'three';

/* The torn cloak: a net of points that falls, trails in the wind and slides off the body, drawn as a smooth sheet.
   Everything is measured in body heights and lives in the world, as the antennae do (chain.js), so it follows whatever the
   game does. The texture (scripts/rider/bake.py) tears the hem; rider.js picks how badly. */
const COLS = 19, ROWS = 15, FINE = 3; // points from edge to edge and from neck to hem; drawn: so many times finer
const STEP = 1 / 120, ROUNDS = 4; // s; how often the threads are pulled straight in a step
const WEIGHT = 9, AIR = 3.2, BREEZE = 0.5; // pull downwards; how much the air holds it back, per second; idle stirring
const LONG = 0.7; // from the neck to the hem
const { sin, cos, PI, min, max, sqrt, exp, floor } = Math;
const hypot = (x, y, z) => sqrt(x * x + y * y + z * z); // the one of Math is many times slower

// Through the points (x, y) without overshooting
function curve(xs, ys) {
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i])), m = xs.map((_, i) => (i === 0 ? d[0] : i === d.length ? d[i - 1] : d[i] * d[i - 1] > 0 ? (2 * d[i] * d[i - 1]) / (d[i] + d[i - 1]) : 0));
  return (x) => { let i = 0; while (i < d.length - 1 && x > xs[i + 1]) i++; const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, u = 1 - t; return (1 + 2 * t) * u * u * ys[i] + t * u * u * h * m[i] + t * t * (3 - 2 * t) * ys[i + 1] - t * t * u * h * m[i + 1]; };
}
// How it would stand round the body, in the frame of the chest: the cut of the cloth, and where it is drawn back to
const AT = [0, 0.1, 0.22, 0.4, 1], WIDTH = curve(AT, [0.084, 0.15, 0.228, 0.27, 0.37]), DEPTH = curve(AT, [0.062, 0.1, 0.137, 0.18, 0.29]), HEIGHT = curve(AT, [0.096, 0.094, 0.04, -0.088, 0.076 - LONG]);
// Half of one, over the right shoulder only, from the front to the middle of the back: u -1..1
export function half(u, t) {
  const k = t * 0.6 * (0.72 + 0.28 * min(1, max(0, (u + 0.8) / 1.3))), a = -((104 + 62 * u) * PI) / 180 * (1 - 0.1 * k), c = cos(a);
  return [WIDTH(k) * 1.04 * sin(a), HEIGHT(k) + 0.045 * sin(a) ** 2 * exp(-(((k - 0.1) / 0.12) ** 2)) + (1 - k) * (0.012 * max(0, -c) - 0.03 * max(0, c)), -0.004 + DEPTH(k) * c];
}
function cut(u, t) { // closed round the shoulders, open below them: u -1..1 from the left edge round the back to the right one, t 0..1 down to the hem
  const a = PI + (u * (138 - 48 * min(1, max(0, t - 0.16) / 0.5)) * PI) / 180, c = cos(a);
  return [WIDTH(t) * sin(a), HEIGHT(t) + 0.045 * sin(a) ** 2 * exp(-(((t - 0.1) / 0.12) ** 2)) + (1 - t) * (0.012 * max(0, -c) - 0.03 * max(0, c)), -0.004 + DEPTH(t) * c];
}

const N = COLS * ROWS, WEFT = (COLS - 1) * FINE + 1, WARP = (ROWS - 1) * FINE + 1, a = new THREE.Vector3(), q = new THREE.Quaternion();

export class Cloak {
  // cut: (u, t) => where the cloth would stand round the chest, see above
  constructor(material, shape = cut) {
    this.rest = new Float64Array(N * 3); this.now = new Float64Array(N * 3); this.was = new Float64Array(N * 3); this.goal = new Float64Array(N * 3); this.from = new Float64Array(N * 3); this.local = new Float32Array(N * 3); this.slid = new Uint8Array(N); this.started = false; this.left = 0;
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) this.rest.set(shape((i / (COLS - 1)) * 2 - 1, j / (ROWS - 1)), (j * COLS + i) * 3);
    // Threads: along, across and aslant, and to the next but one, which only keeps it from folding flat
    const far = (p, r) => hypot(this.rest[p * 3] - this.rest[r * 3], this.rest[p * 3 + 1] - this.rest[r * 3 + 1], this.rest[p * 3 + 2] - this.rest[r * 3 + 2]), threads = [], stiff = [];
    for (const [di, dj, k] of [[0, 1, 1], [1, 0, 0.9], [1, 1, 0.35], [-1, 1, 0.35], [0, 2, 0.25], [2, 0, 0.12]]) for (let j = 0; j + dj < ROWS; j++) for (let i = max(0, -di); i + max(0, di) < COLS; i++) { const p = j * COLS + i, r = p + dj * COLS + di; threads.push(p * 3, r * 3); stiff.push(far(p, r), k); }
    this.threads = new Uint16Array(threads); this.stiff = new Float64Array(stiff);
    this.reach = Float64Array.from({ length: N }, (_, p) => { let d = 0; for (let r = p; r >= COLS; r -= COLS) d += far(r, r - COLS); return d; }); // it never hangs further from the collar than that

    const g = new THREE.BufferGeometry(), count = WEFT * WARP, uv = new Float32Array(count * 2), index = [];
    for (let j = 0; j < WARP; j++) for (let i = 0; i < WEFT; i++) { const p = j * WEFT + i; uv[p * 2] = i / (WEFT - 1); uv[p * 2 + 1] = 1 - j / (WARP - 1); if (i < WEFT - 1 && j < WARP - 1) index.push(p, p + WEFT, p + 1, p + 1, p + WEFT, p + WEFT + 1); }
    for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, material); this.mesh.name = 'cloak'; this.mesh.frustumCulled = false;
    this.rows = new Float32Array(ROWS * WEFT * 3);
  }

  // Everything by so much, without a wind from it
  shift(d) { for (const set of [this.now, this.was, this.goal]) for (let k = 0; k < set.length; k += 3) { set[k] += d.x; set[k + 1] += d.y; set[k + 2] += d.z; } }

  // chest: { p, q }; solid: [[from, to, radius, radius], ...] round bars of the body; ground: [point, normal] or null;
  // wind: Vector3, body heights per second; pull: Vector3, where its weight draws it; all in the world
  update(chest, solid, ground, wind, pull, dt, time) {
    const { now, was, goal, from, rest } = this;
    from.set(goal);
    for (let k = 0; k < rest.length; k += 3) { a.set(rest[k], rest[k + 1], rest[k + 2]).applyQuaternion(chest.q).add(chest.p); goal[k] = a.x; goal[k + 1] = a.y; goal[k + 2] = a.z; }
    if (!this.started) { now.set(goal); was.set(goal); from.set(goal); this.started = true; }
    this.left = min(this.left + dt, 0.05);
    const count = floor(this.left / STEP); this.left -= count * STEP;
    for (let s = 1; s <= count; s++) this.step(s / count, solid, ground, wind, pull, time + s * STEP);
    if (!count) for (let k = 0; k < goal.length; k++) { const d = goal[k] - from[k]; now[k] += d; was[k] += d; }
  }

  step(f, solid, ground, wind, pull, time) {
    const { now, was, goal, from, threads, stiff, reach } = this, keep = exp(-AIR * STEP), blow = 1 - keep, hh = STEP * STEP, gx = pull.x * WEIGHT * hh, gy = pull.y * WEIGHT * hh, gz = pull.z * WEIGHT * hh, windy = wind.length();
    for (let j = 1; j < ROWS; j++) {
      const t = j / (ROWS - 1), home = (j === 1 ? 900 : 46 * (1 - t) ** 2 + 2.5 + 700 * max(0, 1 - t / 0.4) ** 2) * hh; // cut to lie on the shoulders, loose below them
      for (let i = 0; i < COLS; i++) {
        const k = (j * COLS + i) * 3, u = i / (COLS - 1);
        let x = now[k] - was[k], y = now[k + 1] - was[k + 1], z = now[k + 2] - was[k + 2];
        const pace = min(1.4, hypot(x, y, z) / STEP / 4 + windy / 4), w = (BREEZE + 16 * pace) * t * hh; // it flaps more the faster it goes
        x = x * keep + wind.x * STEP * blow + gx + w * sin(time * 11 - t * 7 + u * 4); y = y * keep + wind.y * STEP * blow + gy + w * 0.8 * sin(time * 13 - t * 9 - u * 5 + 1); z = z * keep + wind.z * STEP * blow + gz + w * cos(time * 10 - t * 8 + u * 6);
        was[k] = now[k]; was[k + 1] = now[k + 1]; was[k + 2] = now[k + 2];
        now[k] += x + (from[k] + (goal[k] - from[k]) * f - now[k]) * home; now[k + 1] += y + (from[k + 1] + (goal[k + 1] - from[k + 1]) * f - now[k + 1]) * home; now[k + 2] += z + (from[k + 2] + (goal[k + 2] - from[k + 2]) * f - now[k + 2]) * home;
      }
    }
    // Slid off a shoulder, it would hang behind the arm for good: in a calm it may pass the arm and lie down again
    const calm = windy < 1.5;
    for (let p = COLS; p < N; p++) { const k = p * 3, t = floor(p / COLS) / (ROWS - 1); this.slid[p] = +(calm && t < 0.45 && hypot(goal[k] - now[k], goal[k + 1] - now[k + 1], goal[k + 2] - now[k + 2]) > 0.05 + 0.1 * t); }
    for (let k = 0; k < COLS * 3; k++) { was[k] = now[k]; now[k] = from[k] + (goal[k] - from[k]) * f; } // sewn to the collar
    for (let round = 0; round < ROUNDS; round++) {
      for (let c = 0; c < stiff.length; c += 2) {
        const p = threads[c], r = threads[c + 1], x = now[r] - now[p], y = now[r + 1] - now[p + 1], z = now[r + 2] - now[p + 2], l = hypot(x, y, z) || 1e-6, soft = stiff[c + 1] < 0.3;
        if (soft && l > stiff[c]) continue;
        const fixed = p < COLS * 3, k = ((l - stiff[c]) / l) * stiff[c + 1] * (fixed ? 1 : 0.5);
        if (r < COLS * 3) continue;
        if (!fixed) { now[p] += x * k; now[p + 1] += y * k; now[p + 2] += z * k; }
        now[r] -= x * k; now[r + 1] -= y * k; now[r + 2] -= z * k;
      }
      if (round % 2) this.clear(solid, ground);
    }
    for (let p = COLS; p < N; p++) { const k = p * 3, o = (p % COLS) * 3, x = now[k] - now[o], y = now[k + 1] - now[o + 1], z = now[k + 2] - now[o + 2], l = hypot(x, y, z), m = reach[p] * 1.03; if (l > m) { const s = m / l; now[k] = now[o] + x * s; now[k + 1] = now[o + 1] + y * s; now[k + 2] = now[o + 2] + z * s; } }
  }

  // Out of the body and off the ground; what touches is held back a little
  clear(solid, ground) {
    const { now, was } = this;
    for (let k = COLS * 3; k < now.length; k += 3) {
      if (!this.slid[k / 3]) for (const s of solid) {
        const x = now[k] - s[0], y = now[k + 1] - s[1], z = now[k + 2] - s[2], t = min(1, max(0, (x * s[3] + y * s[4] + z * s[5]) * s[6])), dx = x - s[3] * t, dy = y - s[4] * t, dz = z - s[5] * t, r = s[7] + (s[8] - s[7]) * t, d2 = dx * dx + dy * dy + dz * dz;
        if (s.length > 9) { // kept on one side of it
          const o = dx * s[9] + dy * s[10] + dz * s[11], wide = r * r - d2 + o * o;
          if (wide <= 0 || o < -0.16) continue;
          const out = Math.sqrt(wide) - o; if (out <= 0) continue;
          now[k] += s[9] * out; now[k + 1] += s[10] * out; now[k + 2] += s[11] * out;
        } else {
          if (d2 >= r * r || d2 < 1e-12) continue;
          const d = Math.sqrt(d2), out = (r - d) / d;
          now[k] += dx * out; now[k + 1] += dy * out; now[k + 2] += dz * out;
        }
        for (let c = 0; c < 3; c++) was[k + c] += (now[k + c] - was[k + c]) * 0.12;
      }
      if (ground) { const [p, n] = ground, d = (now[k] - p.x) * n.x + (now[k + 1] - p.y) * n.y + (now[k + 2] - p.z) * n.z - 0.01; if (d < 0) { now[k] -= n.x * d; now[k + 1] -= n.y * d; now[k + 2] -= n.z * d; for (let c = 0; c < 3; c++) was[k + c] += (now[k + c] - was[k + c]) * 0.25; } }
    }
  }

  // Into the frame of the mesh: inverse of its matrix, and the size of a body height in the world
  draw(inverse, scale) {
    const { now, local, rows } = this, { position, normal } = this.mesh.geometry.attributes, P = position.array, M = normal.array;
    for (let k = 0; k < now.length; k += 3) { a.set(now[k] * scale, now[k + 1] * scale, now[k + 2] * scale).applyMatrix4(inverse); local[k] = a.x; local[k + 1] = a.y; local[k + 2] = a.z; }
    for (let j = 0; j < ROWS; j++) smooth(local, j * COLS * 3, 3, COLS, rows, j * WEFT * 3, 3);
    for (let i = 0; i < WEFT; i++) smooth(rows, i * 3, WEFT * 3, ROWS, P, i * 3, WEFT * 3);
    for (let j = 0; j < WARP; j++) for (let i = 0; i < WEFT; i++) {
      const k = (j * WEFT + i) * 3, l = i ? k - 3 : k, r = i < WEFT - 1 ? k + 3 : k, t = j ? k - WEFT * 3 : k, b = j < WARP - 1 ? k + WEFT * 3 : k;
      const ux = P[r] - P[l], uy = P[r + 1] - P[l + 1], uz = P[r + 2] - P[l + 2], vx = P[b] - P[t], vy = P[b + 1] - P[t + 1], vz = P[b + 2] - P[t + 2], x = uz * vy - uy * vz, y = ux * vz - uz * vx, z = uy * vx - ux * vy, d = hypot(x, y, z) || 1;
      M[k] = x / d; M[k + 1] = y / d; M[k + 2] = z / d;
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}

// Points between those of a line, on a soft curve that runs close by them
const TAPS = Array.from({ length: FINE }, (_, s) => { const t = s / FINE, u = 1 - t; return [(u * u * u) / 6, (3 * t * t * t - 6 * t * t + 4) / 6, (-3 * t * t * t + 3 * t * t + 3 * t + 1) / 6, (t * t * t) / 6]; });
function smooth(src, from, by, n, out, to, step) {
  for (let i = 0; i < n; i++) for (let s = 0; s < (i < n - 1 ? FINE : 1); s++) {
    const [w0, w1, w2, w3] = TAPS[s], k1 = from + i * by, k2 = from + min(n - 1, i + 1) * by, o = to + (i * FINE + s) * step;
    for (let c = 0; c < 3; c++) {
      const p1 = src[k1 + c], p2 = src[k2 + c], p0 = i > 0 ? src[k1 - by + c] : 2 * p1 - src[from + by + c], p3 = i < n - 2 ? src[k1 + 2 * by + c] : i < n - 1 ? 2 * p2 - p1 : 2 * p1 - src[k1 - by + c];
      out[o + c] = i === n - 1 ? p1 : w0 * p0 + w1 * p1 + w2 * p2 + w3 * p3;
    }
  }
}

// A round bar for update(): from, to, radii; out: the cloth stays on that side of it, however fast it is hit
export const bar = (p, r, ra, rb = ra, out = null) => { const x = r.x - p.x, y = r.y - p.y, z = r.z - p.z; return [p.x, p.y, p.z, x, y, z, 1 / (x * x + y * y + z * z || 1), ra, rb, ...(out ? [out.x, out.y, out.z] : [])]; };
