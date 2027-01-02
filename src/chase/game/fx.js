import * as THREE from 'three';
import { CEILING } from '../../office/layout.js';
import { STRIKE } from '../rules.js';
import { Cable } from './cable.js';
import { FRESH, MOST, NEST } from './place.js';
import { buildTools } from './tools.js';

// Everything that is neither office, people nor hero: shadows, marks, spray, the cup, food, the nest, the cable
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), FACE = V(0, 0, 1), UP = V(0, 1, 0), { clamp, damp, smoothstep } = THREE.MathUtils;
const draw = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const soft = (inner = 0) => draw(128, 128, (g) => { const r = g.createRadialGradient(64, 64, inner * 64, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.55, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
const ring = (w) => draw(256, 256, (g) => { g.strokeStyle = '#fff'; g.lineWidth = w; g.beginPath(); g.arc(128, 128, 126 - w / 2, 0, 7); g.stroke(); });
const FONT = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif";
const word = (text, color, size = 150) => draw(256, 256, (g) => { g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 26; g.strokeStyle = '#1b130d'; g.strokeText(text, 128, 138); g.fillStyle = color; g.fillText(text, 128, 138); });
const CROWD = MOST.people, MEALS = MOST.food, LITTER = 48, AWAY = new THREE.Matrix4().makeScale(0, 0, 0); // out of the way
const [P, N, D, S] = [V(), V(), V(), V()], m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), color = new THREE.Color(), hit = {};

export function createFx(scene, world, things, den) {
  const flat = new THREE.PlaneGeometry(1, 1), blob = soft(), decal = (map, color, opacity, order = 1) => { const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = order; scene.add(m); return m; };
  const lay = (m, p, n, size, lift = 0.0015) => { m.position.set(p.x + n.x * lift, p.y + n.y * lift, p.z + n.z * lift); m.quaternion.setFromUnitVectors(FACE, N.set(n.x, n.y, n.z)); m.scale.setScalar(size); m.visible = true; };
  const sprite = (map, opacity = 1, depthTest = true) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity, depthWrite: false, depthTest })); s.visible = false; s.renderOrder = 5; scene.add(s); return s; };

  // ---------------- shadows ----------------
  const heroShadow = decal(blob, 0x000000, 0.55), foeShadow = decal(blob, 0x000000, 0.55), foot = decal(ring(16), 0xb58cff, 0.95, 2), pools = createPools(CROWD * 3 + MEALS + LITTER); scene.add(pools.mesh);
  function shade(m, who) { // who: a Crawler
    const c = who.centre; let far = 0;
    if (who.host) m.visible = false; else if (who.grounded) lay(m, who.position, who.normal, 0.055); else if (world.raycast(c.x, c.y, c.z, 0, -1, 0, 3, hit)) { far = hit.t; lay(m, hit, P.set(hit.nx, hit.ny, hit.nz), 0.055 + far * 0.1); } else m.visible = false;
    m.material.opacity = 0.55 * (1 - clamp(far / 1.4, 0, 0.8));
  }
  // locked: on to the rival; then there is a ring under it, that tells where it stands or how far it is from the ground
  function shadows(hero, actors, foe, locked) {
    shade(heroShadow, hero); if (foe) shade(foeShadow, foe); else foeShadow.visible = false;
    foot.visible = foeShadow.visible && !!locked; if (foot.visible) { foot.position.copy(foeShadow.position); foot.quaternion.copy(foeShadow.quaternion); foot.scale.setScalar(0.066); }
    // Under each shoe, fainter as it lifts, and one for the body; seated people are over the baked shadow of their chair
    actors.forEach(({ feet, guard: { yaw, sit } }, i) => {
      for (let side = 0; side < 2; side++) { const { x, y, z } = feet[side], near = Math.max(0, 1 - y / 0.12); pools.set(i * 3 + side, x, 0.0018, z, yaw, 0.34 - 0.08 * near, 0.54 - 0.08 * near, 0.05 + 0.85 * near * near); }
      pools.set(i * 3 + 2, (feet[0].x + feet[1].x) / 2, 0.0024, (feet[0].z + feet[1].z) / 2, yaw, 0.9, 1.1, 0.42 * (1 - sit));
    });
    for (let i = actors.length; i < crowd; i++) for (let k = 0; k < 3; k++) pools.set(i * 3 + k, 0, 0, 0, 0, 0, 0, 0); crowd = actors.length; // gone home
  }

  let crowd = 0;

  // Under the last things that were knocked over, see loose.js
  function litter(moved) {
    for (let i = 0; i < LITTER; i++) { const o = moved[moved.length - 1 - i], g = o?.ground; if (!g || o.state === 'gone') { if (i < littered) pools.set(CROWD * 3 + MEALS + i, 0, 0, 0, 0, 0, 0, 0); continue; } pools.set(CROWD * 3 + MEALS + i, o.at.x, g.y + 0.0012, o.at.z, 0, g.x * 2.7, g.z * 2.7, 0.75 * (1 - clamp(g.high / 0.7, 0, 1))); }
    littered = Math.min(LITTER, moved.length);
  }
  let littered = 0;

  // ---------------- where it will hit ----------------
  const aims = Array.from({ length: 32 }, () => ({ dark: decal(blob, 0x000000, 0, 2), edge: decal(ring(12), 0xffffff, 0, 3), time: decal(ring(20), 0xffffff, 0, 3) }));
  const QUIET = /^(shake|call)$/, COLOR = { cup: 0x58b7ff, spray: 0xa6e04a, bomb: 0xa6e04a, trap: 0xfff0a0, zap: 0xc79bff, gun: 0x8be04a, web: 0xf4f6fa, bite: 0xc79bff };
  const facing = V(); // in the air the rings face the camera
  const CLEAREST = 6, due = []; // so many that come down next are drawn in full, of the others only the outline: everybody may strike at once
  function targets(guards, from) {
    let used = 0; due.length = 0;
    for (const { action, swat } of guards) for (const a of [action, swat]) if (a && !a.done && !QUIET.test(a.kind)) due.push(a);
    due.sort((a, b) => a.wind - a.t - (b.wind - b.t));
    for (const [i, a] of due.entries()) for (const p of a.row ?? [a.p]) {
      if (used === aims.length) continue;
      const faint = i >= CLEAREST, { dark, edge, time } = aims[used++], r = (a.radius ?? (a.kind === 'bomb' ? 0.2 : STRIKE[a.kind].radius)) + 0.012, k = clamp(a.t / a.wind, 0, 1), c = a.locked ? 0xff3b28 : COLOR[a.kind] ?? 0xffc043;
      const on = a.kind === 'pat' || (a.on ?? null) !== null ? 0.012 : 0, n = a.air ? facing.subVectors(from, p).normalize() : a.n; // a body is round
      lay(dark, p, n, r * 2.5, 0.002 + on); dark.visible = !faint; dark.material.opacity = (0.15 + 0.65 * k * k) / (1 + 0.5 * i);
      lay(edge, p, n, r * 2, 0.003 + on); edge.material.opacity = faint ? 0.35 : 0.9; edge.material.color.set(c);
      lay(time, p, n, r * 2 * (1 + 1.6 * (1 - k)), 0.003 + on); time.visible = !faint; time.material.opacity = 0.35 + 0.6 * k; time.material.color.set(c);
    }
    for (; used < aims.length; used++) aims[used].dark.visible = aims[used].edge.visible = aims[used].time.visible = false;
  }

  // ---------------- the searched area ----------------
  const zone = decal(ring(3), 0xffc043, 0, 1), zoneFill = decal(soft(0.7), 0xffc043, 0, 0);
  function area(w, time) {
    const on = w.state !== 'calm' && !!w.last; zone.visible = zoneFill.visible = on; if (!on) return;
    const blink = w.state === 'lost' ? 0.5 + 0.5 * Math.sin(time * 7) : 1, c = w.state === 'lost' ? 0xffc043 : 0xff3b28; P.set(w.last.x, 0, w.last.z);
    lay(zone, P, UP, w.radius * 2, 0.006); zone.material.color.set(c); zone.material.opacity = 0.35 + 0.45 * blink; lay(zoneFill, P, UP, w.radius * 2, 0.004); zoneFill.material.color.set(c); zoneFill.material.opacity = 0.1;
  }

  // ---------------- marks above heads ----------------
  const MARK = { '?': word('?', '#ffc043', 210), '!': word('!', '#ff4b3a', 210), '怒': word('怒', '#ff4b3a', 170) }, marks = new Map();
  function mark(person, g, camera, quiet) {
    if (!marks.has(g.id)) marks.set(g.id, { s: sprite(MARK['?'], 1, false), was: '', pop: 1, age: 0 });
    const o = marks.get(g.id), { s } = o, k = quiet ? '' : g.sign; o.age = 0; s.visible = !!k;
    if (k && k !== o.was) { s.material.map = MARK[k]; o.pop = 1.6; } o.was = k; if (!k) return;
    person.top(s.position); s.scale.setScalar(clamp(s.position.distanceTo(camera.position) * 0.13, 0.05, 0.5) * o.pop); s.material.opacity = k === '?' ? 0.45 + 0.55 * clamp(g.gauge, 0, 1) : 1;
  }

  // ---------------- where a cable would stick ----------------
  // Lies half on the surface and half towards the camera, so that it shows the slant and is never just a line. The offset
  // brings all of it in front of the surface, but not in front of the roach
  // Blue where it pulls the roach there, red on people, yellow on what it pulls down
  const RING = 26, RINGS = Object.fromEntries([['wall', '#1f62ee'], ['person', '#f0432f'], ['thing', '#ffb020']].map(([k, c]) => [k, draw(64, 64, (g) => drawReticle(g, c))])), reticle = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: RINGS.wall, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -3e4 })), spot = V(), slant = V(); let goal = null, swell = 1; // px
  reticle.visible = false; reticle.renderOrder = 6; scene.add(reticle);
  const aim = (target, kind = 'wall') => { goal = target; reticle.material.map = RINGS[kind]; };
  function follow(dt, camera) {
    if (!goal) { reticle.visible = false; return; }
    const k = reticle.visible ? 1 - Math.exp(-16 * dt) : 1; if (!reticle.visible) swell = 1.7;
    spot.lerp(P.set(goal.x, goal.y, goal.z), k); slant.lerp(N.set(goal.nx, goal.ny, goal.nz), k); swell = damp(swell, 1, 14, dt);
    D.subVectors(camera.position, spot); const d = D.length(), wide = (RING / innerHeight) * 2 * Math.tan((camera.fov * Math.PI) / 360) * d * swell; D.divideScalar(d);
    reticle.visible = true; reticle.position.copy(spot); reticle.quaternion.setFromUnitVectors(FACE, N.addVectors(slant, D).normalize()); reticle.scale.setScalar(wide);
  }

  // ---------------- clouds, puffs, words, pieces ----------------
  const puffs = Array.from({ length: 40 }, () => ({ s: sprite(blob), life: 0, v: V() })); let next = 0;
  const puff = (p, v, life, size, hex, opacity = 0.5) => { const o = puffs[next++ % puffs.length]; o.s.position.copy(p); o.v.copy(v); o.life = o.whole = life; o.size = size; o.s.material.color.set(hex); o.opacity = opacity; o.s.visible = true; };
  const WORD = { slap: word('啪!', '#fff3df', 120), throw: word('咻!', '#fff3df', 120), hit: word('痛!', '#ff4b3a', 130), stomp: word('踩!', '#fff3df', 130), poke: word('戳!', '#fff3df', 130), scream: word('啊!', '#ffc043', 130), cup: word('框!', '#8fd0ff', 120), zap: word('滋!', '#d9bcff', 120), gun: word('噗滋!', '#b6f56a', 88), kick: word('踢!', '#ffc043', 130), bang: word('砰!', '#fff3df', 120), smash: word('匡啷!', '#ffc043', 88),
    stab: word('刺!', '#fff3df', 120), pounce: word('撲!', '#fff3df', 130), bite: word('咬!', '#d9bcff', 130), scythe: word('掃!', '#fff3df', 130), drop: word('咚!', '#fff3df', 130), web: word('黏!', '#fff3df', 120), block: word('擋!', '#8fd0ff', 130), opens: word('破防!', '#ffc043', 92), counter: word('反擊!', '#4de08a', 92), sneak: word('偷襲!', '#4de08a', 92) }, words = Array.from({ length: 4 }, () => ({ s: sprite(WORD.slap, 1, false), life: 0 })); let said = 0;
  const say = (k, p, size = 0.14) => { const o = words[said++ % words.length]; o.s.material.map = WORD[k]; o.s.position.set(p.x, p.y + 0.09, p.z); o.life = 0.7; o.size = size; o.s.visible = true; o.s.material.rotation = (Math.random() - 0.5) * 0.5; };
  const chips = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.0055), new THREE.MeshBasicMaterial(), 24), bits = Array.from({ length: 24 }, () => ({ p: V(), v: V(), life: 0, hex: 0 })); chips.frustumCulled = chips.visible = false; scene.add(chips);
  const burst = (p, n, hex, count = 12, power = 0.9) => { for (const b of [...bits].sort((a, c) => a.life - c.life).slice(0, count)) { b.p.set(p.x, p.y, p.z); b.v.set(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(power * 1.3).add(N.set(n.x, n.y, n.z).multiplyScalar(0.4)); b.life = 0.9 + Math.random() * 0.5; b.hex = hex; } };
  const smoke = [], tools = buildTools(), stands = tools.fogger; stands.visible = false; scene.add(stands);
  function clouds(list, time) {
    for (const s of smoke) s.visible = false; stands.visible = false; let used = 0;
    list.forEach((c, i) => {
      const bomb = c.kind === 'bomb', gun = c.kind === 'gun', left = smoothstep(STRIKE[c.kind].lasts - c.age, 0, 1);
      if (bomb) { stands.visible = left > 0; stands.position.set(c.x, 0, c.z); if (left > 0.5 && Math.random() < 0.4) puff(P.set(c.x, 0.09, c.z), D.set(Math.random() - 0.5, 2.2, Math.random() - 0.5), 0.6, 0.16, 0xe6efd8, 0.5); }
      for (let k = 0; k < (bomb ? 14 : 5); k++) {
        const s = (smoke[used++] ??= sprite(blob, 0.4)), a = k * 2.4 + i, r = c.r * (bomb ? 0.85 * Math.sqrt((k + 0.5) / 14) : 0.5); s.visible = true;
        const size = c.r * (bomb ? 0.9 : 1.7); s.position.set(c.x + Math.sin(a + time * 0.3) * r, c.y + size * 0.34 + (k % 3) * c.r * 0.12, c.z + Math.cos(a + time * 0.3) * r); s.scale.setScalar(size); // high enough for the floor not to cut a line through it
        s.material.color.set(bomb ? 0xdbe8c4 : gun ? 0x93d845 : 0xcfe9a8); s.material.opacity = (bomb ? 0.34 : 0.42) * left;
      }
    });
  }
  // The gun: a thin beam to where he aims, then a jet of poison. left: s until it gets there, < 0 afterwards
  const BENDS = 14; // of a shot in an arc
  const tube = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).translate(0, 0.5, 0), ray = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: 0xff3b28, transparent: true, depthWrite: false })), jet = new THREE.Mesh(tube, new THREE.MeshLambertMaterial({ color: 0x86dc2c, emissive: 0x3c7a10 })), bends = Array.from({ length: BENDS }, () => new THREE.Mesh(tube, ray.material)), drop = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), jet.material); ray.visible = jet.visible = drop.visible = false; scene.add(ray, jet, drop, ...bends);
  const JET = { out: 0.13, off: 0.14 }, top = V(), bow = (from, to, s, out) => out.copy(from).multiplyScalar((1 - s) ** 2).addScaledVector(top, 2 * s * (1 - s)).addScaledVector(to, s * s);
  // over: it goes up and comes down on the place from above
  function shoot(from, to, left, locked, over) {
    ray.visible = jet.visible = drop.visible = false; for (const o of bends) o.visible = false; if (!from || left < -JET.off) return;
    if (over) {
      N.set(to.x, to.y, to.z); top.lerpVectors(from, N, 0.72).setY(Math.min(CEILING - 0.04, Math.max(from.y, N.y) + 0.5)); const aims = left > JET.out, head = aims ? 1 : clamp(1 - left / JET.out, 0, 1), tail = aims ? 0 : clamp(-left / JET.off, 0, 1);
      bends.forEach((o, i) => { const s = i / BENDS, e = (i + 1) / BENDS; if (s < tail || s > head) return; bow(from, N, s, o.position); bow(from, N, e, D).sub(o.position); const l = D.length(); o.quaternion.setFromUnitVectors(UP, D.divideScalar(l || 1)); const r = aims ? (locked ? 0.0035 : 0.0022) : 0.02; o.scale.set(r, l * 1.02, r); o.material = aims ? ray.material : jet.material; o.visible = true; });
      ray.material.opacity = locked ? 0.85 : 0.4; if (!aims) { drop.visible = true; bow(from, N, head, drop.position); drop.scale.setScalar(0.042 * (1 - tail)); } return;
    }
    D.subVectors(N.set(to.x, to.y, to.z), from); const l = D.length(); D.divideScalar(l);
    for (const o of [ray, jet]) { o.position.copy(from); o.quaternion.setFromUnitVectors(UP, D); }
    if (left > JET.out) { ray.visible = true; ray.scale.set(locked ? 0.0035 : 0.0022, l, locked ? 0.0035 : 0.0022); ray.material.opacity = locked ? 0.85 : 0.4; return; }
    const head = clamp(1 - left / JET.out, 0, 1), tail = clamp(-left / JET.off, 0, 1); jet.visible = drop.visible = true;
    jet.position.addScaledVector(D, l * tail); jet.scale.set(0.02, l * Math.max(0.01, head - tail), 0.02); drop.position.copy(from).addScaledVector(D, l * head); drop.scale.setScalar(0.042 * (1 - tail));
  }
  const sheets = Array.from({ length: STRIKE.trap.most }, () => { const s = tools.sheet.clone(); s.visible = false; scene.add(s); return s; });
  const traps = (list) => sheets.forEach((s, i) => { const t = list[i]; s.visible = !!t; if (t) { s.position.set(t.x, t.y, t.z); s.rotation.y = t.yaw; } });

  // ---------------- things people use ----------------
  const clear = new THREE.MeshBasicMaterial({ color: 0xbfe2f5, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }), profile = [[0.033, 0.135], [0.034, 0.13], [0.0445, 0.006], [0.0475, 0.004], [0.0475, 0], [0.0445, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  const cup = new THREE.Group(); cup.add(new THREE.Mesh(new THREE.LatheGeometry(profile, 28), clear), new THREE.Mesh(new THREE.CircleGeometry(0.033, 28).rotateX(-Math.PI / 2).translate(0, 0.135, 0), clear));
  for (const [y, r] of [[0.002, 0.0478], [0.134, 0.034], [0.05, 0.042]]) cup.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.0012, 6, 32).rotateX(Math.PI / 2).translate(0, y, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 })));
  cup.traverse((o) => { o.renderOrder = 4; }); cup.visible = false; scene.add(cup);
  const can = new THREE.Group(); can.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.19, 18), new THREE.MeshLambertMaterial({ color: 0x3f9d3a })), new THREE.Mesh(new THREE.CylinderGeometry(0.0305, 0.0305, 0.06, 18).translate(0, 0.01, 0), new THREE.MeshLambertMaterial({ color: 0xf5d33b })), new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.035, 14).translate(0, 0.112, 0), new THREE.MeshLambertMaterial({ color: 0xe9e9e4 }))); can.visible = false; scene.add(can);
  let flying = null;
  const flip = (p, v) => { flying = { p: V(p.x, p.y, p.z), v, r: 0, life: 1.6 }; };

  // ---------------- food and the nest ----------------
  const foods = Object.keys(things).filter((k) => k.startsWith('food_')), pillar = flat.clone().translate(0, 0.5, 0), shaft = draw(16, 128, (g) => { const r = g.createLinearGradient(0, 0, 0, 128); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(255,255,255,0.9)'); g.fillStyle = r; g.fillRect(5, 0, 6, 128); });
  const beam = (hex, opacity) => { const b = new THREE.Mesh(pillar, new THREE.MeshBasicMaterial({ map: shaft, color: hex, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); b.renderOrder = 3; scene.add(b); return b; };
  let meals = [];
  function serve(list) {
    for (const f of meals) { scene.remove(f.object, f.beam); f.beam.material.dispose(); }
    for (let i = foods.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [foods[i], foods[k]] = [foods[k], foods[i]]; }
    pools.clear();
    meals = list.map((p, i) => offer(p, { kind: i, beam: beam(0xffc043, 0.75) }, 1));
    return meals;
  }
  // Puts a piece of food (again) somewhere; age: 0 lets it pop up
  function offer(p, f, age = 0) {
    if (f.object) scene.remove(f.object);
    const object = things[foods[f.kind % foods.length]].clone(), spread = new THREE.Box3().setFromObject(object).getSize(V()).multiplyScalar(1.55), turned = Math.random() * 6.28;
    object.position.set(p.x, p.y, p.z); object.rotation.y = turned; f.beam.position.set(p.x, p.y + 0.02, p.z); f.beam.scale.set(0.03, 0.42, 1); scene.add(object);
    return Object.assign(f, p, { object, spread, age, left: 1, life: Infinity, kind: f.kind + 1 });
  }
  // At home (see den.js): the glow of its lamp inside and on the floor before the door, and a notice on the wall
  const halo = sprite(blob, 0.5); halo.material.color.set(0xffb45a); halo.material.blending = THREE.AdditiveBlending; halo.position.copy(den.lamp); halo.scale.setScalar(0.075); halo.visible = true;
  const poster = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: draw(160, 208, drawNotice), color: 0xc9a27c })); poster.position.copy(den.notice); poster.rotation.set(0, Math.PI, 0.05); poster.scale.set(0.05, 0.065, 1); scene.add(poster);
  const glow = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })); glow.rotation.x = -Math.PI / 2; glow.position.set(NEST.x, 0.004, NEST.z); glow.scale.set(0.2, 0.16, 1); scene.add(glow);
  const sign = beam(0x4de08a, 0.8); sign.scale.set(0.04, 0.6, 1);
  function home(p, open) { sign.position.set(p.x, 0.08, p.z + 0.03); sign.visible = open; glow.material.color.set(open ? 0x4de08a : 0xff9a45); }

  // The great light: k 0..1 while it gathers, beams behind the head p and only at the end a glare before it; then out 0..1 while it goes
  const beams = draw(256, 256, (g) => { for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, w = i % 2 ? 0.045 : 0.1, l = i % 2 ? 127 : 100, r = g.createRadialGradient(128, 128, 6, 128, 128, l * 0.97); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a - w) * l, 128 + Math.sin(a - w) * l); g.lineTo(128 + Math.cos(a + w) * l, 128 + Math.sin(a + w) * l); g.fill(); } });
  const light = [beams, beams, blob, blob].map((map) => sprite(map, 0, false)); for (const s of light) { s.material.blending = THREE.AdditiveBlending; s.material.color.set(s.material.map === blob ? 0xfff2c8 : 0xffd25a); s.renderOrder = 7; }
  for (const s of light.slice(0, 3)) { s.material.transparent = false; s.renderOrder = 1; } // over everything solid, but before the roach, which is the last of that (see main.js)
  function flare(p, k, out, time, camera) {
    const on = k > 0 && out < 1; for (const s of light) s.visible = on; if (!on) return;
    const big = 1 + 14 * out, fade = (1 - out) * (1 - out), beat = 1 + 0.05 * Math.sin(time * 40), last = smoothstep(k, 0.78, 1); D.subVectors(camera.position, p).normalize();
    light.forEach((s, i) => {
      const front = i === 3; s.position.copy(p).addScaledVector(D, front ? 0.014 : -0.03); s.scale.setScalar([0.1 + 0.16 * k, 0.07 + 0.13 * k, 0.05 + 0.1 * k, 0.01 + 0.13 * last][i] * beat * big);
      s.material.rotation = i > 1 ? 0 : (i ? -1 : 1) * time * 1.4; s.material.opacity = [0.75, 0.75, 0.8, last][i] * (front ? 1 : smoothstep(k, 0, 0.35)) * fade;
    });
  }

  // One from each side of the belt, to nearly the same place
  const cables = [-1, 1].map((side) => { const cable = new Cable(side < 0 ? things.plug.clone() : things.plug); scene.add(cable.group); return { side, cable, from: V() }; });
  const line = (dt, to, rider, eye) => { for (const { side, cable, from } of cables) cable.update(dt, to, rider.waist(side, from, to?.points.at(-1)), -side * 0.008, eye); };

  // Last of all in a frame
  function step(dt, time, camera) {
    for (const o of marks.values()) { o.pop = damp(o.pop, 1, 9, dt); if (o.age++) o.s.visible = false; } // not marked any more: gone with the day
    for (const o of puffs) if (o.life > 0) { o.life -= dt; o.s.position.addScaledVector(o.v, dt); o.v.multiplyScalar(Math.exp(-3 * dt)); const k = 1 - o.life / o.whole; o.s.scale.setScalar(o.size * (0.5 + k)); o.s.material.opacity = o.opacity * (1 - k); o.s.visible = o.life > 0; }
    for (const o of words) if (o.life > 0) { o.life -= dt; const k = 1 - o.life / 0.7, d = clamp(o.s.position.distanceTo(camera.position), 0.25, 3); o.s.position.y += dt * 0.05 * d; o.s.scale.setScalar(o.size * d * 2.1 * (k < 0.15 ? k / 0.15 : 1)); o.s.material.opacity = smoothstep(o.life, 0, 0.25); o.s.visible = o.life > 0; }
    chips.visible = bits.some((b) => b.life > 0);
    if (chips.visible) { bits.forEach((b, i) => { b.life -= dt; if (b.life <= 0) { chips.setMatrixAt(i, AWAY); return; } b.v.y -= 4 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.003) { b.p.y = 0.003; b.v.set(0, 0, 0); } q.setFromEuler(turn.set(b.life * 9 + i, b.life * 7, 0)); chips.setMatrixAt(i, m.compose(b.p, q, S.setScalar(Math.min(1, b.life * 2)))); chips.setColorAt(i, color.set(b.hex)); }); chips.instanceMatrix.needsUpdate = true; if (chips.instanceColor) chips.instanceColor.needsUpdate = true; }
    if (flying) { const f = flying; f.life -= dt; f.v.y -= 5 * dt; f.p.addScaledVector(f.v, dt); f.r += dt * 9; cup.visible = f.life > 0; cup.position.copy(f.p); cup.rotation.set(f.r, 0, f.r * 0.6); if (f.p.y < 0.03) { f.p.y = 0.03; f.v.y *= -0.4; f.v.x *= 0.6; f.v.z *= 0.6; } if (f.life <= 0) flying = null; }
    meals.forEach((f, i) => {
      f.age += dt; const there = f.left > 0, up = clamp(f.age / 0.4, 0, 1), pop = up * (1 + 1.8 * (1 - up) * Math.sin(up * 3.14)) * clamp(f.life / 0.5, 0.01, 1), size = (0.35 + 0.65 * f.left) * pop, blink = f.life < FRESH.last ? 0.5 + 0.5 * Math.sin(time * 11) : 1; f.object.visible = f.beam.visible = there; f.object.scale.setScalar(size);
      f.beam.rotation.y = Math.atan2(camera.position.x - f.x, camera.position.z - f.z); f.beam.material.opacity = (0.55 + 0.2 * Math.sin(time * 3 + f.x)) * blink; f.beam.scale.y = 0.42 * Math.min(1, pop) * (1 + 1.2 * clamp(1 - f.age / 1.2, 0, 1)); pools.set(CROWD * 3 + i, f.x, f.y + 0.0008, f.z, f.object.rotation.y, f.spread.x * size, f.spread.z * size, there ? 0.8 : 0);
    });
    sign.rotation.y = Math.atan2(camera.position.x - sign.position.x, camera.position.z - sign.position.z); glow.material.opacity = 0.45 + 0.2 * Math.sin(time * 3); halo.material.opacity = 0.5 + 0.05 * Math.sin(time * 2.3) + 0.03 * Math.sin(time * 7.1);
    follow(dt, camera);
  }
  return { shadows, litter, targets, area, mark, aim, puff, say, burst, clouds, shoot, traps, flare, cup, can, flip, get cupFlying() { return !!flying; }, serve, offer, home, line, step };
}

// Soft dark spots on level ground, all in one mesh
function createPools(count) {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), strength = new THREE.InstancedBufferAttribute(new Float32Array(count), 1); geometry.setAttribute('strength', strength);
  const mesh = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
    vertexShader: 'attribute float strength; varying vec2 vAt; varying float vStrength; void main() { vAt = uv * 2.0 - 1.0; vStrength = strength; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vAt; varying float vStrength; void main() { float k = max(0.0, 1.0 - dot(vAt, vAt)); gl_FragColor = vec4(0.0, 0.0, 0.0, vStrength * k * k); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  }), count);
  mesh.frustumCulled = false; mesh.renderOrder = 1;
  const clear = () => { for (let i = 0; i < count; i++) mesh.setMatrixAt(i, AWAY); mesh.instanceMatrix.needsUpdate = true; }; clear();
  return { mesh, clear, set(i, x, y, z, yaw, width, length, k) { mesh.setMatrixAt(i, k > 0 ? m.compose(P.set(x, y, z), q.setFromAxisAngle(UP, yaw), S.set(width, 1, length)) : AWAY); strength.setX(i, k); mesh.instanceMatrix.needsUpdate = strength.needsUpdate = true; } };
}

// With a thin light rim for dark surfaces
function drawReticle(g, hue) {
  const arc = (r, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(32, 32, r, 0, 7); g.stroke(); }, dot = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(32, 32, r, 0, 7); g.fill(); }, RIM = 'rgba(255,255,255,0.75)';
  arc(25, 11.5, RIM); arc(25, 7, hue); dot(7.5, RIM); dot(5, hue);
}

function drawNotice(g, w, h) { // the roach itself, wanted
  g.fillStyle = '#efe2c4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#5b3a22'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); g.textAlign = 'center'; g.fillStyle = '#a32a1c'; g.font = `900 46px ${FONT}`; g.fillText('通緝', w / 2, 58);
  g.fillStyle = g.strokeStyle = '#3a2013'; g.lineWidth = 4; g.beginPath(); g.ellipse(w / 2, 122, 21, 34, 0, 0, 7); g.ellipse(w / 2, 86, 11, 9, 0, 0, 7); g.fill();
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2 + s * 5, 80); g.quadraticCurveTo(w / 2 + s * 22, 62, w / 2 + s * 44, 74); for (const [y, k] of [[104, -12], [122, 2], [140, 16]]) { g.moveTo(w / 2 + s * 18, y); g.lineTo(w / 2 + s * 36, y + k); g.lineTo(w / 2 + s * 42, y + k + 12); } g.stroke(); }
  g.fillStyle = '#a32a1c'; g.font = `700 24px ${FONT}`; g.fillText('★★★★★', w / 2, 188);
}
