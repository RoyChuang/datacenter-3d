import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';

// Collision and sight queries against the office. Everything that stands still is merged into one tree in room
// coordinates; each modelled object gets its own tree, and a small tree on top holds the places it stands at. Those can be
// taken away and put down somewhere else, see loose.js.
// Trees are flat typed arrays, 8 numbers per node: min xyz, link, max xyz, count (count 0: link = first of two
// neighbouring child nodes; otherwise link = first triangle of the leaf).
const VIEW_ONLY = /^(outside|leaves|hall|hallGlow|daylight)$/;
const SEE_THROUGH = /^(glass|wire|m_film|m_weave)$/;
export const SCREENS = /^(monitor|laptop)$/, PANE = /^screen/; // objects with a picture, and its material
const BINS = 12;
const LEAF = 4;
const SAME_SIDE = Math.cos(0.3); // contacts closer together than this angle count as one
export const MAX_CONTACTS = 12;

// What scripts/chase/build.mjs wrote into office.bin: [{ object, material, atlas, geometry, places }]. `places` is null for
// what is in room coordinates, otherwise the matrices at which the object stands. `atlas` names the lightmap that `uv1`
// belongs to, or is null
export function unpackOffice({ meta, arrays }) {
  const places = new Map();
  return meta.meshes.map((m, id) => {
    const packed = arrays[`${id}p`], light = arrays[`${id}l`], position = new Float32Array(packed.length), step = m.scale / 65535;
    for (let i = 0; i < packed.length; i++) position[i] = m.lo[i % 3] + packed[i] * step;
    const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(position, 3)).setIndex(new BufferAttribute(arrays[`${id}i`], 1));
    if (light) geometry.setAttribute('uv1', new BufferAttribute(light, 2, true));
    if (m.places && !places.has(m.layer)) places.set(m.layer, m.places.map(([x, y, z, yaw, size]) => new Matrix4().makeRotationY(yaw).scale(new Vector3(size, size, size)).setPosition(x, y, z)));
    return { object: m.layer, material: m.material, atlas: !light ? null : m.places ? 'models' : m.layer, geometry, places: m.places ? places.get(m.layer) : null };
  });
}

export function buildWorld(parts) {
  const solid = parts.filter((p) => !VIEW_ONLY.test(p.material)).map((p) => ({ ...p, seeThrough: SEE_THROUGH.test(p.material) }));
  const places = [{ tree: buildTree(solid.filter((p) => !p.places)), to: null, from: null, scale: 1 }];
  const objects = new Map();
  for (const part of solid) if (part.places) objects.set(part.object, [...(objects.get(part.object) ?? []), part]);
  for (const object of objects.values()) {
    const tree = buildTree(object);
    // panes: the triangles of the room that are the picture on this screen
    object[0].places.forEach((m, k) => places.push({ tree, object: object[0].object, key: `${object[0].object}:${k}`, home: m.clone(), to: m.clone().elements, from: m.clone().invert().elements, scale: m.getMaxScaleOnAxis(), panes: [], there: true }));
  }
  findPanes(places);
  return new World(places);
}

// Pictures on screens are part of the room: which screen does each belong to?
function findPanes([{ tree }, ...objects]) {
  const screens = objects.filter((o) => SCREENS.test(o.object)), { corners: c } = tree;
  for (let i = 0; i < tree.part.length; i++) {
    if (!PANE.test(tree.parts[tree.part[i]].material)) continue;
    const o = i * 9, x = c[o] + (c[o + 3] + c[o + 6]) / 3, y = c[o + 1] + (c[o + 4] + c[o + 7]) / 3, z = c[o + 2] + (c[o + 5] + c[o + 8]) / 3;
    screens.find(({ from: m, tree: { nodes } }) => [0, 1, 2].every((k) => { const v = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]; return v > nodes[k] - 0.01 && v < nodes[4 + k] + 0.01; }))?.panes.push({ tri: i, part: tree.part[i], face: tree.face[i], corners: c.slice(o, o + 9) });
  }
}

function buildTree(parts) {
  const count = (g) => (g.index ?? g.attributes.position).count / 3;
  const total = parts.reduce((n, { geometry }) => n + count(geometry), 0);
  const raw = new Float32Array(total * 9); // corner a, edges a->b and a->c
  const box = new Float32Array(total * 6);
  const rawPart = new Uint8Array(total);
  const rawFace = new Uint32Array(total);
  const v = new Float64Array(9);
  let n = 0;
  parts.forEach(({ geometry }, p) => {
    const { index, attributes: { position } } = geometry;
    for (let face = 0, faces = count(geometry); face < faces; face++) {
      for (let k = 0; k < 3; k++) {
        const i = index ? index.getX(face * 3 + k) : face * 3 + k;
        v[k * 3] = position.getX(i); v[k * 3 + 1] = position.getY(i); v[k * 3 + 2] = position.getZ(i);
      }
      const o = n * 9;
      for (let k = 0; k < 3; k++) {
        raw[o + k] = v[k]; raw[o + 3 + k] = v[3 + k] - v[k]; raw[o + 6 + k] = v[6 + k] - v[k];
        box[n * 6 + k] = Math.min(v[k], v[3 + k], v[6 + k]);
        box[n * 6 + 3 + k] = Math.max(v[k], v[3 + k], v[6 + k]);
      }
      const nx = raw[o + 4] * raw[o + 8] - raw[o + 5] * raw[o + 7], ny = raw[o + 5] * raw[o + 6] - raw[o + 3] * raw[o + 8], nz = raw[o + 3] * raw[o + 7] - raw[o + 4] * raw[o + 6];
      if (nx * nx + ny * ny + nz * nz < 1e-22) continue; // no area
      rawPart[n] = p; rawFace[n] = face;
      n++;
    }
  });
  const { nodes, links, order } = buildNodes(box, n, LEAF);
  const corners = new Float32Array(n * 9), part = new Uint8Array(n), face = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    const s = order[i];
    for (let k = 0; k < 9; k++) corners[i * 9 + k] = raw[s * 9 + k];
    part[i] = rawPart[s]; face[i] = rawFace[s];
  }
  return { nodes, links, corners, part, face, parts };
}

// Binned surface-area splits over boxes (6 numbers each)
function buildNodes(box, n, leaf) {
  const order = Uint32Array.from({ length: n }, (_, i) => i);
  const data = new ArrayBuffer(Math.max(2 * n - 1, 1) * 32);
  const nodes = new Float32Array(data), links = new Int32Array(data);
  const bin = new Float64Array(BINS * 6), size = new Int32Array(BINS), rightArea = new Float64Array(BINS);
  const half = (w, h, d) => w * h + h * d + d * w;
  const acc = new Float64Array(6);
  const clear = (a, o) => { a[o] = a[o + 1] = a[o + 2] = Infinity; a[o + 3] = a[o + 4] = a[o + 5] = -Infinity; };
  const grow = (a, o, b, i) => {
    if (b[i] < a[o]) a[o] = b[i]; if (b[i + 1] < a[o + 1]) a[o + 1] = b[i + 1]; if (b[i + 2] < a[o + 2]) a[o + 2] = b[i + 2];
    if (b[i + 3] > a[o + 3]) a[o + 3] = b[i + 3]; if (b[i + 4] > a[o + 4]) a[o + 4] = b[i + 4]; if (b[i + 5] > a[o + 5]) a[o + 5] = b[i + 5];
  };
  let used = 1;
  links[7] = n;
  const todo = [0, 0];
  while (todo.length) {
    const depth = todo.pop(), node = todo.pop();
    const start = links[node + 3], count = links[node + 7], end = start + count;
    clear(acc, 0);
    let c0 = Infinity, c1 = Infinity, c2 = Infinity, d0 = -Infinity, d1 = -Infinity, d2 = -Infinity; // range of the centres, doubled
    for (let i = start; i < end; i++) {
      const o = order[i] * 6;
      grow(acc, 0, box, o);
      const x = box[o] + box[o + 3], y = box[o + 1] + box[o + 4], z = box[o + 2] + box[o + 5];
      if (x < c0) c0 = x; if (x > d0) d0 = x; if (y < c1) c1 = y; if (y > d1) d1 = y; if (z < c2) c2 = z; if (z > d2) d2 = z;
    }
    for (let k = 0; k < 3; k++) { nodes[node + k] = acc[k]; nodes[node + 4 + k] = acc[k + 3]; }
    if (count <= 1 || depth > 60) continue;

    const area = half(acc[3] - acc[0], acc[4] - acc[1], acc[5] - acc[2]);
    let best = count <= leaf ? area * (count - 1) : Infinity, axis = -1, split = 0;
    for (let k = 0; k < 3; k++) {
      const low = k === 0 ? c0 : k === 1 ? c1 : c2, range = (k === 0 ? d0 : k === 1 ? d1 : d2) - low;
      if (!(range > 1e-9)) continue;
      const scale = BINS * 0.999999 / range;
      size.fill(0);
      for (let b = 0; b < BINS; b++) clear(bin, b * 6);
      for (let i = start; i < end; i++) {
        const o = order[i] * 6, b = ((box[o + k] + box[o + k + 3] - low) * scale) | 0;
        size[b]++;
        grow(bin, b * 6, box, o);
      }
      clear(acc, 0);
      for (let b = BINS - 1, m = 0; b > 0; b--) {
        m += size[b];
        grow(acc, 0, bin, b * 6);
        rightArea[b] = m ? m * half(acc[3] - acc[0], acc[4] - acc[1], acc[5] - acc[2]) : Infinity;
      }
      clear(acc, 0);
      for (let b = 0, m = 0; b < BINS - 1; b++) {
        m += size[b];
        grow(acc, 0, bin, b * 6);
        if (!m) continue;
        const cost = m * half(acc[3] - acc[0], acc[4] - acc[1], acc[5] - acc[2]) + rightArea[b + 1];
        if (cost < best) { best = cost; axis = k; split = b; }
      }
    }
    if (axis < 0 && count <= leaf) continue;
    let mid = start;
    if (axis >= 0) {
      const low = axis === 0 ? c0 : axis === 1 ? c1 : c2, scale = BINS * 0.999999 / ((axis === 0 ? d0 : axis === 1 ? d1 : d2) - low);
      for (let i = start; i < end; i++) {
        const o = order[i] * 6;
        if ((((box[o + axis] + box[o + axis + 3] - low) * scale) | 0) <= split) { const s = order[i]; order[i] = order[mid]; order[mid++] = s; }
      }
    } else mid = start + (count >> 1); // all centres in one spot
    const left = used * 8;
    used += 2;
    links[left + 3] = start; links[left + 7] = mid - start;
    links[left + 11] = mid; links[left + 15] = end - mid;
    links[node + 3] = left; links[node + 7] = 0;
    todo.push(left, depth + 1, left + 8, depth + 1);
  }
  return { nodes: nodes.slice(0, used * 8), links: links.slice(0, used * 8), order };
}

// Scratch of the running query, so that no query allocates
const stack = new Int32Array(160); // the upper tree uses the bottom, the tree of an object the rest
const UPPER = 64;
let tHit = 0;
const near = new Float64Array(4); // nearest point of a triangle and its squared distance

const sphereBox = (nodes, o, x, y, z) => {
  const dx = x < nodes[o] ? nodes[o] - x : x > nodes[o + 4] ? x - nodes[o + 4] : 0;
  const dy = y < nodes[o + 1] ? nodes[o + 1] - y : y > nodes[o + 5] ? y - nodes[o + 5] : 0;
  const dz = z < nodes[o + 2] ? nodes[o + 2] - z : z > nodes[o + 6] ? z - nodes[o + 6] : 0;
  return dx * dx + dy * dy + dz * dz;
};

// The same for a box of six numbers
const distanceToBox = (box, o, x, y, z) => Math.max(box[o] - x, 0, x - box[o + 3]) ** 2 + Math.max(box[o + 1] - y, 0, y - box[o + 4]) ** 2 + Math.max(box[o + 2] - z, 0, z - box[o + 5]) ** 2;

// Where a ray enters a box, Infinity when it misses. (ix, iy, iz) = 1 / direction
const rayBox = (nodes, o, x, y, z, ix, iy, iz, limit) => {
  const ax = (nodes[o] - x) * ix, bx = (nodes[o + 4] - x) * ix;
  const ay = (nodes[o + 1] - y) * iy, by = (nodes[o + 5] - y) * iy;
  const az = (nodes[o + 2] - z) * iz, bz = (nodes[o + 6] - z) * iz;
  let t = ax < bx ? ax : bx, far = ax < bx ? bx : ax;
  const ty = ay < by ? ay : by, fy = ay < by ? by : ay, tz = az < bz ? az : bz, fz = az < bz ? bz : az;
  if (ty > t) t = ty; if (tz > t) t = tz; if (t < 0) t = 0;
  if (fy < far) far = fy; if (fz < far) far = fz;
  return t <= far * 1.0000001 && t < limit ? t : Infinity;
};
const inverse = (d) => (d > 1e-12 || d < -1e-12 ? 1 / d : 1e12);

// Nearest triangle before `limit` (its distance goes to tHit) or -1. With `sight` any opaque triangle will do.
function castTree(tree, x, y, z, dx, dy, dz, limit, sight) {
  const { nodes, links, corners } = tree;
  const ix = inverse(dx), iy = inverse(dy), iz = inverse(dz);
  let found = -1, top = UPPER, node = 0;
  tHit = limit;
  if (rayBox(nodes, 0, x, y, z, ix, iy, iz, tHit) === Infinity) return -1;
  for (;;) {
    const count = links[node + 7];
    if (count) {
      for (let i = links[node + 3], end = i + count; i < end; i++) {
        const o = i * 9;
        const ux = corners[o + 3], uy = corners[o + 4], uz = corners[o + 5], vx = corners[o + 6], vy = corners[o + 7], vz = corners[o + 8];
        const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx;
        const det = ux * px + uy * py + uz * pz;
        if (det === 0) continue;
        const inv = 1 / det, sx = x - corners[o], sy = y - corners[o + 1], sz = z - corners[o + 2];
        const a = (sx * px + sy * py + sz * pz) * inv;
        if (a < -1e-5 || a > 1.00001) continue; // a little wider, so that no ray slips through a seam
        const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
        const b = (dx * qx + dy * qy + dz * qz) * inv;
        if (b < -1e-5 || a + b > 1.00001) continue;
        const t = (vx * qx + vy * qy + vz * qz) * inv;
        if (t < 0 || t >= tHit) continue;
        if (sight) {
          if (tree.parts[tree.part[i]].seeThrough) continue;
          return i;
        }
        tHit = t;
        found = i;
      }
    } else {
      const left = links[node + 3], right = left + 8;
      const tl = rayBox(nodes, left, x, y, z, ix, iy, iz, tHit), tr = rayBox(nodes, right, x, y, z, ix, iy, iz, tHit);
      if (tl < Infinity || tr < Infinity) {
        if (tl <= tr) { node = left; if (tr < Infinity) stack[top++] = right; } else { node = right; if (tl < Infinity) stack[top++] = left; }
        continue;
      }
    }
    do {
      if (top === UPPER) return found;
      node = stack[--top];
    } while (!sight && rayBox(nodes, node, x, y, z, ix, iy, iz, tHit) === Infinity);
  }
}

// Nearest point on the triangle at corners[o] to (x, y, z), into `near`
function nearestOn(corners, o, x, y, z) {
  const ax = corners[o], ay = corners[o + 1], az = corners[o + 2];
  const ux = corners[o + 3], uy = corners[o + 4], uz = corners[o + 5], vx = corners[o + 6], vy = corners[o + 7], vz = corners[o + 8];
  const px = x - ax, py = y - ay, pz = z - az;
  const d1 = ux * px + uy * py + uz * pz, d2 = vx * px + vy * py + vz * pz;
  let s = 0, t = 0;
  if (d1 > 0 || d2 > 0) {
    const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
    const d3 = d1 - uu, d4 = d2 - uv, d5 = d1 - uv, d6 = d2 - vv;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) s = 1;
    else if (d6 >= 0 && d5 <= d6) t = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) s = d1 / uu;
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) t = d2 / vv;
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { t = (d4 - d3) / (d4 - d3 + d5 - d6); s = 1 - t; } else { const k = 1 / (va + vb + vc); s = vb * k; t = vc * k; }
  }
  near[0] = ax + ux * s + vx * t; near[1] = ay + uy * s + vy * t; near[2] = az + uz * s + vz * t;
  const ex = x - near[0], ey = y - near[1], ez = z - near[2];
  near[3] = ex * ex + ey * ey + ez * ez;
}

const M = new Matrix4(), FOUND = new Float64Array(7 * MAX_CONTACTS);

class World {
  constructor(places) {
    this.places = places;
    this.objects = places.slice(1);
    this.boxes = new Float32Array(this.objects.length * 6);
    this.objects.forEach((o, id) => { o.id = id; this.enclose(o); });
    this.screens = new Map(this.objects.flatMap((o) => o.panes.map(({ tri }) => [tri, o]))); // whose picture is this triangle of the room
    this.sort();
  }

  // The room itself is always searched; only the objects standing in it go into the upper tree
  sort() {
    const there = this.objects.filter((o) => o.there), boxes = new Float32Array(there.length * 6);
    there.forEach(({ id }, i) => boxes.set(this.boxes.subarray(id * 6, id * 6 + 6), i * 6));
    Object.assign(this, buildNodes(boxes, there.length, 1));
    this.order.forEach((i, k) => { this.order[k] = there[i].id; });
  }

  enclose({ id, tree: { nodes }, to }) {
    for (let k = 0; k < 3; k++) {
      let low = to[12 + k], high = low;
      for (let a = 0; a < 3; a++) {
        const p = to[a * 4 + k] * nodes[a], q = to[a * 4 + k] * nodes[a + 4];
        low += Math.min(p, q); high += Math.max(p, q);
      }
      this.boxes[id * 6 + k] = low - 1e-4; this.boxes[id * 6 + 3 + k] = high + 1e-4;
    }
  }

  // Nothing touches or sees this object any more, until it is put down. Call sort() after either
  take(o) {
    const { corners } = this.places[0].tree;
    o.there = false;
    for (const { tri } of o.panes) corners.fill(0, tri * 9 + 3, tri * 9 + 9).fill(1e6, tri * 9, tri * 9 + 3);
  }

  put(o, matrix) {
    matrix.toArray(o.to); M.copy(matrix).invert().toArray(o.from);
    o.there = true;
    this.enclose(o);
  }

  // Everything back to where it was
  restore() {
    const { corners } = this.places[0].tree;
    for (const o of this.objects) { this.put(o, o.home); for (const p of o.panes) corners.set(p.corners, p.tri * 9); }
    this.sort();
  }

  // Objects with a surface within `radius` of a point, each with how far away it is: [{ o, d, x, y, z }], the point on it that is closest
  around(x, y, z, radius) {
    const found = [];
    for (const o of this.objects) {
      if (!o.there || distanceToBox(this.boxes, o.id * 6, x, y, z) > radius * radius) continue;
      const n = touchTree(o, x, y, z, radius, FOUND, 0); let best = -1;
      for (let i = 0; i < n; i++) if (best < 0 || FOUND[i * 7] < FOUND[best * 7]) best = i;
      if (best >= 0) found.push({ o, d: FOUND[best * 7], x: FOUND[best * 7 + 4], y: FOUND[best * 7 + 5], z: FOUND[best * 7 + 6] });
    }
    return found;
  }

  // Nearest place hit by the ray, or null; the distance is left in tHit
  cast(x, y, z, dx, dy, dz, limit, sight) {
    const { places, nodes, links, order } = this;
    let place = null, tri = castTree(places[0].tree, x, y, z, dx, dy, dz, limit, sight), t = tHit;
    if (tri >= 0) { place = places[0]; if (sight) return place; }
    const ix = inverse(dx), iy = inverse(dy), iz = inverse(dz);
    let top = 0;
    if (order.length) stack[top++] = 0;
    while (top) {
      const node = stack[--top];
      if (rayBox(nodes, node, x, y, z, ix, iy, iz, t) === Infinity) continue;
      if (!links[node + 7]) { stack[top++] = links[node + 3]; stack[top++] = links[node + 3] + 8; continue; }
      const p = places[order[links[node + 3]] + 1], m = p.from; // the room comes first
      const i = castTree(p.tree, m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14],
        m[0] * dx + m[4] * dy + m[8] * dz, m[1] * dx + m[5] * dy + m[9] * dz, m[2] * dx + m[6] * dy + m[10] * dz, t, sight);
      if (i < 0) continue;
      place = p; tri = i; t = tHit;
      if (sight) return place;
    }
    tHit = t;
    this.tri = tri;
    return place;
  }

  raycast(x, y, z, dx, dy, dz, maxDistance, hit) {
    const place = this.cast(x, y, z, dx, dy, dz, maxDistance, false);
    if (!place) return false;
    const { tree, from } = place, { corners } = tree, { tri } = this, o = tri * 9, t = tHit;
    hit.t = t; hit.x = x + dx * t; hit.y = y + dy * t; hit.z = z + dz * t;

    const ux = corners[o + 3], uy = corners[o + 4], uz = corners[o + 5], vx = corners[o + 6], vy = corners[o + 7], vz = corners[o + 8];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let px = hit.x, py = hit.y, pz = hit.z;
    const ax = nx, ay = ny, az = nz, aa = ax * ax + ay * ay + az * az;
    if (from) {
      px = from[0] * hit.x + from[4] * hit.y + from[8] * hit.z + from[12];
      py = from[1] * hit.x + from[5] * hit.y + from[9] * hit.z + from[13];
      pz = from[2] * hit.x + from[6] * hit.y + from[10] * hit.z + from[14];
      nx = from[0] * ax + from[1] * ay + from[2] * az;
      ny = from[4] * ax + from[5] * ay + from[6] * az;
      nz = from[8] * ax + from[9] * ay + from[10] * az;
    }
    const k = (nx * dx + ny * dy + nz * dz > 0 ? -1 : 1) / Math.sqrt(nx * nx + ny * ny + nz * nz);
    hit.nx = nx * k; hit.ny = ny * k; hit.nz = nz * k;

    const part = tree.parts[tree.part[tri]], { index, attributes: { uv1 } } = part.geometry;
    hit.material = part.material;
    hit.object = from ? place : this.screens.get(tri) ?? null;
    hit.atlas = part.atlas;
    hit.u = hit.v = 0;
    if (part.atlas && uv1) {
      px -= corners[o]; py -= corners[o + 1]; pz -= corners[o + 2];
      const b = ((py * vz - pz * vy) * ax + (pz * vx - px * vz) * ay + (px * vy - py * vx) * az) / aa;
      const c = ((uy * pz - uz * py) * ax + (uz * px - ux * pz) * ay + (ux * py - uy * px) * az) / aa;
      const f = tree.face[tri] * 3, i = index ? index.getX(f) : f, j = index ? index.getX(f + 1) : f + 1, l = index ? index.getX(f + 2) : f + 2;
      hit.u = uv1.getX(i) * (1 - b - c) + uv1.getX(j) * b + uv1.getX(l) * c;
      hit.v = uv1.getY(i) * (1 - b - c) + uv1.getY(j) * b + uv1.getY(l) * c;
    }
    return true;
  }

  // From one point to another: what is in between first, { t 0..1, x, y, z, nx, ny, nz }, or null
  ray(ax, ay, az, bx, by, bz) {
    const x = bx - ax, y = by - ay, z = bz - az, d = Math.hypot(x, y, z), hit = {};
    if (!d || !this.raycast(ax, ay, az, x / d, y / d, z / d, d, hit)) return null;
    hit.t /= d;
    return hit;
  }

  // The last millimetre at either end is open, so a point on a surface does not hide itself
  blocked(ax, ay, az, bx, by, bz) {
    const x = bx - ax, y = by - ay, z = bz - az, d = Math.hypot(x, y, z);
    if (d <= 0.002) return false;
    const dx = x / d, dy = y / d, dz = z / d;
    return this.cast(ax + dx * 0.001, ay + dy * 0.001, az + dz * 0.001, dx, dy, dz, d - 0.002, true) !== null;
  }

  // Everything a ball of this radius would touch: for each side it is touched from the nearest point, 7 numbers:
  // distance, direction from the surface to the centre, point. Returns the number of contacts (at most MAX_CONTACTS).
  touch(x, y, z, radius, out) {
    const { places, nodes, links, order } = this;
    let n = touchTree(places[0], x, y, z, radius, out, 0);
    const r2 = radius * radius;
    let top = 0;
    if (order.length) stack[top++] = 0;
    while (top) {
      const node = stack[--top];
      if (sphereBox(nodes, node, x, y, z) > r2) continue;
      if (links[node + 7]) n = touchTree(places[order[links[node + 3]] + 1], x, y, z, radius, out, n);
      else { stack[top++] = links[node + 3]; stack[top++] = links[node + 3] + 8; }
    }
    return n;
  }
}

function touchTree({ tree, to, from, scale }, wx, wy, wz, radius, out, n) {
  const { nodes, links, corners } = tree;
  let x = wx, y = wy, z = wz, r2 = radius * radius;
  if (from) {
    x = from[0] * wx + from[4] * wy + from[8] * wz + from[12];
    y = from[1] * wx + from[5] * wy + from[9] * wz + from[13];
    z = from[2] * wx + from[6] * wy + from[10] * wz + from[14];
    r2 /= scale * scale;
  }
  let top = UPPER;
  stack[top++] = 0;
  while (top > UPPER) {
    const node = stack[--top];
    if (sphereBox(nodes, node, x, y, z) > r2) continue;
    const count = links[node + 7];
    if (!count) { stack[top++] = links[node + 3]; stack[top++] = links[node + 3] + 8; continue; }
    for (let i = links[node + 3], end = i + count; i < end; i++) {
      nearestOn(corners, i * 9, x, y, z);
      if (near[3] > r2) continue;
      const a = near[0], b = near[1], c = near[2];
      let px = a, py = b, pz = c;
      if (to) {
        px = to[0] * a + to[4] * b + to[8] * c + to[12]; py = to[1] * a + to[5] * b + to[9] * c + to[13]; pz = to[2] * a + to[6] * b + to[10] * c + to[14];
      }
      n = addContact(out, n, wx - px, wy - py, wz - pz, px, py, pz);
    }
  }
  return n;
}

function addContact(out, n, dx, dy, dz, px, py, pz) {
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-9) return n;
  dx /= d; dy /= d; dz /= d;
  let slot = n;
  for (let i = 0; i < n; i++) {
    const o = i * 7;
    if (out[o + 1] * dx + out[o + 2] * dy + out[o + 3] * dz < SAME_SIDE) continue;
    if (out[o] <= d) return n;
    slot = i;
    break;
  }
  if (slot === MAX_CONTACTS) {
    slot = 0;
    for (let i = 1; i < n; i++) if (out[i * 7] > out[slot * 7]) slot = i;
    if (out[slot * 7] <= d) return n;
  }
  const o = slot * 7;
  out[o] = d; out[o + 1] = dx; out[o + 2] = dy; out[o + 3] = dz; out[o + 4] = px; out[o + 5] = py; out[o + 6] = pz;
  return slot === n ? n + 1 : n;
}
