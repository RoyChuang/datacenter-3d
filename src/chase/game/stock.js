import * as THREE from 'three';
import { Loose } from './loose.js';

// The picture of what loose.js moves about. The office is drawn in a few big meshes (office.js); an object that is touched is
// cut out of them, and from then on it is a mesh of its own. Pieces that fly off, puddles and cracks are made here as well
const SHARDS = 170, PUDDLES = 10;
const upright = (g) => { const { uv } = g.attributes; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); return g; }; // the pictures start at the top, as in a glb
export const PICTURE = { // on a screen: as in scripts/office/props.js
  monitor: upright(new THREE.PlaneGeometry(0.606, 0.341)).rotateY(Math.PI / 2).translate(0.0072, 0.2925, 0),
  laptop: upright(new THREE.PlaneGeometry(0.304, 0.19)).rotateX(-0.3).rotateY(Math.PI / 2).translate(-0.1404, 0.1212, 0),
};
const ASIDE = new THREE.Matrix4().makeScale(0, 0, 0);
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), axis = new THREE.Vector3(), color = new THREE.Color(), turn = new THREE.Euler(), hit = {};

export class Stock {
  constructor() {
    this.pieces = new Map(); // by the key of world.objects: [{ mesh, start, count, part }], where it is in the big meshes, as indices
    this.panes = new Map(); // the same for the picture on its screen: [{ mesh, start, count }]
    this.out = new Map(); // by key: what has been cut out, { group, glass: [mesh], cut: [{ mesh, start, old }] }
  }

  note(key, piece) { if (!this.pieces.has(key)) this.pieces.set(key, []); this.pieces.get(key).push(piece); }
  pane(key, piece) { if (!this.panes.has(key)) this.panes.set(key, []); this.panes.get(key).push(piece); }

  // office: what office.js draws; the pictures that are part of the room are found by their triangles
  open(scene, office, world) {
    Object.assign(this, { scene, world });
    const drawn = new Map(office.children.map((o) => [o.geometry, o])), { parts } = world.places[0].tree;
    for (const o of world.objects) for (const { part, face } of o.panes) { const mesh = drawn.get(parts[part].geometry); if (mesh) this.pane(o.key, { mesh, start: face * 3, count: 3 }); }
    this.cracked = new THREE.MeshBasicMaterial({ map: picture(256, 160, drawCracks) });
    this.shards = new THREE.InstancedMesh(splinter(), new THREE.MeshLambertMaterial(), SHARDS); this.shards.frustumCulled = false; scene.add(this.shards);
    this.bits = Array.from({ length: SHARDS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), size: new THREE.Vector3(), spin: 0, turn: 0, flies: false })); this.next = 0;
    const wet = picture(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(0.72, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
    this.puddles = Array.from({ length: PUDDLES }, () => { const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: wet, color: 0x4a2c17, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); o.renderOrder = 1; o.visible = false; scene.add(o); return o; }); this.spilt = 0;
    this.clear();
  }

  clear() {
    for (let i = 0; i < SHARDS; i++) { this.shards.setMatrixAt(i, ASIDE); this.shards.setColorAt(i, color.set(0xffffff)); this.bits[i].flies = false; }
    this.shards.instanceMatrix.needsUpdate = this.shards.instanceColor.needsUpdate = true;
    for (const o of this.puddles) o.visible = false;
  }

  reset() {
    for (const { group, cut } of this.out.values()) {
      this.scene.remove(group); for (const o of group.children) o.geometry.dispose();
      for (const { mesh, start, old } of cut) write(mesh, start, old);
    }
    this.out.clear(); this.clear();
  }

  // Cuts an object out of the office, once
  lift({ o: { key, home }, matrix }) {
    if (this.out.has(key)) return this.out.get(key);
    const group = new THREE.Group(), cut = [], glass = [], by = new Map(); group.matrixAutoUpdate = false;
    for (const piece of [...(this.pieces.get(key) ?? []), ...(this.panes.get(key) ?? [])]) {
      const { mesh, start, count } = piece; cut.push({ mesh, start, old: mesh.geometry.index.array.slice(start, start + count) }); write(mesh, start, new Uint32Array(count).fill(mesh.geometry.index.array[start]));
      if (piece.part) { if (!by.has(mesh.material)) by.set(mesh.material, []); by.get(mesh.material).push(piece.part); }
    }
    for (const [material, parts] of by) { const o = new THREE.Mesh(join(parts), material); if (material.transparent) o.renderOrder = 2; group.add(o); }
    // What was on the screen, back from the room to the axes of the model
    const back = m.copy(home).invert().clone();
    for (const [mesh, list] of Map.groupBy(this.panes.get(key) ?? [], (x) => x.mesh)) {
      const at = [], uv = [], { position, uv: from } = mesh.geometry.attributes;
      for (const { start } of list) { const { old } = cut.find((c) => c.mesh === mesh && c.start === start); for (const i of old) { p.fromBufferAttribute(position, i).applyMatrix4(back); at.push(p.x, p.y, p.z); if (from) uv.push(from.getX(i), from.getY(i)); } }
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); if (from) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(at.length).fill(1), 3));
      const pane = new THREE.Mesh(g, mesh.material); glass.push(pane); group.add(pane);
    }
    group.matrix.copy(matrix); group.matrixWorldNeedsUpdate = true; this.scene.add(group);
    const made = { group, glass, cut }; this.out.set(key, made); return made;
  }

  // Once a frame: where everything is now
  show(loose) {
    for (const item of loose.moving) { const { group } = this.lift(item); group.matrix.copy(item.frame()); group.matrixWorldNeedsUpdate = true; }
    for (const item of loose.waiting) { const { group } = this.lift(item); group.matrix.copy(item.matrix); group.matrixWorldNeedsUpdate = true; }
    for (const item of loose.rocking) {
      const { group } = this.lift(item), angle = Loose.rocks(item, axis); p.copy(item.at).y -= item.half.y;
      group.matrix.makeTranslation(p).multiply(m.makeRotationAxis(axis, angle)).multiply(m.makeTranslation(p.negate())).multiply(item.matrix); group.matrixWorldNeedsUpdate = true;
    }
  }

  // Broken: nothing but shards, a dark screen, or something comes off
  wreck(item, v) {
    const { group, glass } = this.lift(item), parts = (this.pieces.get(item.key) ?? []).map((x) => x.part), main = (parts.find((x) => x.tinted) ?? parts.reduce((a, x) => (x.index.length > (a?.index.length ?? 0) ? x : a), null))?.color.getHex() ?? 0xd8d4cc, { at, half } = item, big = Math.cbrt(half.x * half.y * half.z);
    if (item.breaks === 'shards') {
      group.visible = false; this.scatter(at, v, 16, main, 0.014 + big * 0.22, 0.12); if (/^(mug|jug|cup)$/.test(item.kind)) this.spill(at);
    } else if (item.breaks === 'dark') {
      for (const o of glass) o.visible = false;
      group.add(new THREE.Mesh(PICTURE[item.kind].clone().translate(0.0006, 0, 0), this.cracked));
      this.scatter(at, v, 12, 0x15181d, 0.014, 0.1);
    } else this.scatter(at, v, item.kind === 'keyboard' ? 18 : 7, main, item.kind === 'keyboard' ? 0.013 : 0.016, item.kind === 'keyboard' ? 0.55 : 0.3);
  }

  scatter(at, v, count, hex, size, thick) {
    for (let i = 0; i < count; i++) {
      const k = this.next++ % SHARDS, b = this.bits[k], r = size * (0.6 + 0.8 * Math.random()); b.p.set(at.x + (Math.random() - 0.5) * 0.06, at.y, at.z + (Math.random() - 0.5) * 0.06); b.size.set(r, r * thick, r * (0.6 + 0.5 * Math.random()));
      b.v.set(Math.random() - 0.5, 0.35 + Math.random() * 0.7, Math.random() - 0.5).multiplyScalar(1.7).addScaledVector(v, 0.35); b.turn = Math.random() * 6.3; b.spin = 8 + Math.random() * 14; b.flies = true; b.time = 0; this.shards.setColorAt(k, color.set(hex).multiplyScalar(0.85 + 0.3 * Math.random()));
    }
    this.shards.instanceColor.needsUpdate = true;
  }

  spill(at) {
    if (!this.world.raycast(at.x, at.y + 0.02, at.z, 0, -1, 0, 2, hit) || hit.ny < 0.9) return;
    const o = this.puddles[this.spilt++ % PUDDLES]; o.position.set(hit.x, hit.y + 0.0012, hit.z); o.rotation.y = Math.random() * 6.3; o.scale.setScalar(0.01); o.userData.size = 0.13 + 0.07 * Math.random(); o.visible = true;
  }

  step(dt) {
    for (const o of this.puddles) if (o.visible && o.scale.x < o.userData.size) { const k = Math.min(o.userData.size, o.scale.x + dt * 0.22); o.scale.set(k, 1, k * 0.78); }
    let any = false;
    this.bits.forEach((b, i) => {
      if (!b.flies) return;
      any = true; b.time += dt; b.v.y -= 8 * dt; const l = b.v.length() * dt;
      if (l > 1e-6 && this.world.raycast(b.p.x, b.p.y, b.p.z, b.v.x * (dt / l), b.v.y * (dt / l), b.v.z * (dt / l), l + 0.002, hit)) {
        const into = b.v.x * hit.nx + b.v.y * hit.ny + b.v.z * hit.nz; b.v.x -= 1.35 * into * hit.nx; b.v.y -= 1.35 * into * hit.ny; b.v.z -= 1.35 * into * hit.nz; b.v.multiplyScalar(0.6); b.spin *= 0.5;
        if (hit.ny > 0.7 && b.v.length() < 0.25) { b.flies = false; b.spin = 0; b.p.set(hit.x, hit.y + b.size.y / 2 + 0.0004, hit.z); }
      } else b.p.addScaledVector(b.v, dt);
      if (b.time > 4) b.flies = false;
      b.turn += b.spin * dt; q.setFromEuler(b.flies ? turn.set(b.turn, b.turn * 0.7, 0) : turn.set(0, b.turn, 0)); this.shards.setMatrixAt(i, m.compose(b.p, q, s.copy(b.size)));
    });
    if (any) this.shards.instanceMatrix.needsUpdate = true;
  }
}

function write({ geometry: { index } }, start, values) { index.array.set(values, start); index.addUpdateRange(start, values.length); index.needsUpdate = true; }

// One mesh out of the parts of an object, in the axes of its model. part: as office.js packs them
function join(parts) {
  const n = parts.reduce((k, { p }) => k + p.length / 3, 0), at = new Float32Array(n * 3), light = new Uint16Array(n * 2), colors = new Uint16Array(n * 3), uv = parts.some((x) => x.u) ? new Float32Array(n * 2) : null, index = []; let v = 0;
  for (const { p, k, lo, l, u, index: faces, color: c } of parts) {
    for (let i = 0; i < p.length; i++) at[v * 3 + i] = lo[i % 3] + p[i] * k;
    const rgb = [c.r, c.g, c.b].map((a) => Math.round(Math.min(1, a) * 65535)); for (let i = 0; i < p.length; i++) colors[v * 3 + i] = rgb[i % 3];
    if (l) light.set(l, v * 2); if (u && uv) uv.set(u, v * 2); for (const i of faces) index.push(i + v); v += p.length / 3;
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)).setAttribute('uv1', new THREE.BufferAttribute(light, 2, true)).setAttribute('color', new THREE.BufferAttribute(colors, 3, true)); if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g.setIndex(index);
}

// A flat piece with uneven corners, 1 wide
function splinter() {
  const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), { position } = g.attributes, off = { '11': [0, 0], '1-1': [-0.35, 0.1], '-11': [0.1, -0.3], '-1-1': [0.25, 0.15] };
  for (let i = 0; i < position.count; i++) { const x = position.getX(i), z = position.getZ(i), [a, b] = off[`${Math.sign(x)}${Math.sign(z)}`]; position.setX(i, x + a); position.setZ(i, z + b); }
  g.computeVertexNormals(); return g;
}

function picture(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }

// A dead screen: black, a few coloured lines down it, and cracks that run out from where it was hit
function drawCracks(g, w, h) {
  g.fillStyle = '#07080b'; g.fillRect(0, 0, w, h);
  for (const [x, c] of [[0.13, '#1de0c0'], [0.145, '#e63ad0'], [0.71, '#f0f0f0'], [0.73, '#2d6bff'], [0.9, '#3ae06a']]) { g.fillStyle = c; g.fillRect(x * w, 0, 1.6, h); }
  const X = 0.42 * w, Y = 0.45 * h, r = g.createRadialGradient(X, Y, 2, X, Y, 46); r.addColorStop(0, '#5a5f70'); r.addColorStop(1, 'rgba(20,22,30,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(225,232,245,0.85)'; const ends = [];
  for (let i = 0; i < 13; i++) { let a = (i / 13) * 6.283 + Math.random() * 0.3, x = X, y = Y; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y); const way = []; for (let k = 0; k < 7; k++) { a += (Math.random() - 0.5) * 0.5; x += Math.cos(a) * 24; y += Math.sin(a) * 24; g.lineTo(x, y); way.push([x, y]); } g.stroke(); ends.push(way); }
  g.lineWidth = 0.8; for (const k of [0, 1, 3]) { g.beginPath(); ends.forEach((way, i) => g[i ? 'lineTo' : 'moveTo'](...way[k])); g.closePath(); g.stroke(); }
}
