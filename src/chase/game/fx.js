import * as THREE from 'three';
import { SIGHT, STRIKE } from '../rules.js';
import { notice } from '../sight.js';
import { Cable } from './cable.js';
import { NEST } from './place.js';

// Everything that is neither office, people nor hero: shadows, what people see, marks, spray, the cup, food, the nest, the cable
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), FACE = V(0, 0, 1), UP = V(0, 1, 0), { clamp, damp, smoothstep } = THREE.MathUtils;
const draw = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const soft = (inner = 0) => draw(128, 128, (g) => { const r = g.createRadialGradient(64, 64, inner * 64, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.55, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
const ring = (w) => draw(256, 256, (g) => { g.strokeStyle = '#fff'; g.lineWidth = w; g.beginPath(); g.arc(128, 128, 126 - w / 2, 0, 7); g.stroke(); });
const FONT = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif";
const word = (text, color, size = 150) => draw(256, 256, (g) => { g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 26; g.strokeStyle = '#1b130d'; g.strokeText(text, 128, 138); g.fillStyle = color; g.fillText(text, 128, 138); });
const CROWD = 8, MEALS = 12, AWAY = new THREE.Matrix4().makeScale(0, 0, 0); // most people and food at a time; out of the way
const [P, N, D, S] = [V(), V(), V(), V()], m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), color = new THREE.Color(), hit = {};

export function createFx(scene, world, things) {
  const flat = new THREE.PlaneGeometry(1, 1), blob = soft(), decal = (map, color, opacity, order = 1) => { const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = order; scene.add(m); return m; };
  const lay = (m, p, n, size, lift = 0.0015) => { m.position.set(p.x + n.x * lift, p.y + n.y * lift, p.z + n.z * lift); m.quaternion.setFromUnitVectors(FACE, N.set(n.x, n.y, n.z)); m.scale.setScalar(size); m.visible = true; };
  const sprite = (map, opacity = 1, depthTest = true) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity, depthWrite: false, depthTest })); s.visible = false; s.renderOrder = 5; scene.add(s); return s; };

  // ---------------- shadows ----------------
  const heroShadow = decal(blob, 0x000000, 0.55), pools = createPools(CROWD * 3 + MEALS); scene.add(pools.mesh);
  function shadows(hero, actors) {
    const c = hero.centre, flying = !hero.grounded; let far = 0;
    heroShadow.visible = true;
    if (!flying) lay(heroShadow, hero.position, hero.normal, 0.055); else if (world.raycast(c.x, c.y, c.z, 0, -1, 0, 3, hit)) { far = hit.t; lay(heroShadow, hit, P.set(hit.nx, hit.ny, hit.nz), 0.055 + far * 0.1); } else heroShadow.visible = false;
    heroShadow.material.opacity = 0.55 * (1 - clamp(far / 1.4, 0, 0.8));
    // Under each shoe, fainter as it lifts, and one for the body; seated people are over the baked shadow of their chair
    actors.forEach(({ feet, guard: { yaw, sit } }, i) => {
      for (let side = 0; side < 2; side++) { const { x, y, z } = feet[side], near = Math.max(0, 1 - y / 0.12); pools.set(i * 3 + side, x, 0.0018, z, yaw, 0.34 - 0.08 * near, 0.54 - 0.08 * near, 0.05 + 0.85 * near * near); }
      pools.set(i * 3 + 2, (feet[0].x + feet[1].x) / 2, 0.0024, (feet[0].z + feet[1].z) / 2, yaw, 0.9, 1.1, 0.42 * (1 - sit));
    });
  }

  // ---------------- what they see ----------------
  // Rays from the eyes: a dot is where one of them ends, and it is as strong as the roach would be noticed there
  const PER = 84, WALKS = { speed: SIGHT.walk, light: 1 }, CLEAR = /^(glass|wire|m_film|m_weave)$/; // what world.blocked() looks through as well
  const dots = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), PER * CROWD), ages = Float32Array.from({ length: PER * CROWD }, () => Math.random() * 0.4), lit = new Uint8Array(PER * CROWD);
  dots.frustumCulled = false; dots.renderOrder = 1; scene.add(dots); for (let i = 0; i < PER * CROWD; i++) { dots.setMatrixAt(i, AWAY); dots.setColorAt(i, color.set(0xffffff)); }
  const CALM = new THREE.Color(0xffe08a), ODD = new THREE.Color(0xff9a2e), ANGRY = new THREE.Color(0xff3b28);
  function look(from, way, reach) { // what the eyes meet first, into `hit`
    for (let done = 0; world.raycast(from.x + way.x * done, from.y + way.y * done, from.z + way.z * done, way.x, way.y, way.z, reach - done, hit); done += hit.t + 0.002) if (!CLEAR.test(hit.material)) return true;
    return false;
  }
  const send = (a, from) => { a.addUpdateRange(from * a.itemSize, PER * a.itemSize); a.needsUpdate = true; }; // only the dots of one person
  function gaze(dt, guards, show, near) {
    dots.visible = show; if (!show) return;
    dots.count = guards.length * PER;
    for (let k = 0; k < guards.length; k++) {
      const g = guards[k], e = g.eye, blind = g.stagger > 0 || Math.hypot(g.at.x - near.x, g.at.z - near.z) > 8, from = k * PER; let changed = false;
      color.copy(g.hunting ? ANGRY : CALM).lerp(ODD, g.hunting ? 0 : clamp(g.gauge / SIGHT.curious, 0, 1));
      for (let i = from; i < from + PER; i++) {
        if ((ages[i] -= dt) > 0) continue;
        ages[i] = 0.16 + Math.random() * 0.2; let rate = 0;
        if (!blind) {
          let reach = SIGHT.reach;
          if (i % 3 === 0) { const a = g.gaze.yaw + (Math.random() * 2 - 1) * SIGHT.wide, d = SIGHT.close * Math.sqrt(0.06 + 0.94 * Math.random()); D.set(Math.sin(a) * d, -0.2 - e.y, Math.cos(a) * d); reach = D.length(); D.divideScalar(reach); } else { const a = g.gaze.yaw + (Math.random() + Math.random() - 1) * SIGHT.aside, p = g.gaze.pitch + 0.16 - Math.pow(Math.random(), 1.4) * 0.85; D.set(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)); }
          if (look(e, D, reach)) rate = notice(e, g.gaze.yaw, g.gaze.pitch, hit, WALKS);
        }
        if (rate < 0.06) { if (lit[i]) { lit[i] = 0; changed = true; dots.setMatrixAt(i, AWAY); } continue; }
        N.set(hit.nx, hit.ny, hit.nz); m.compose(P.set(hit.x, hit.y, hit.z).addScaledVector(N, 0.002), q.setFromUnitVectors(FACE, N), S.setScalar(0.0035 + 0.0075 * clamp(rate, 0, 1)));
        dots.setMatrixAt(i, m); dots.setColorAt(i, color); lit[i] = 1; changed = true;
      }
      if (changed) { send(dots.instanceMatrix, from); send(dots.instanceColor, from); }
    }
  }

  // ---------------- where it will hit ----------------
  const aims = Array.from({ length: 4 }, () => ({ dark: decal(blob, 0x000000, 0, 2), edge: decal(ring(12), 0xffffff, 0, 3), time: decal(ring(20), 0xffffff, 0, 3) }));
  function targets(guards) {
    let used = 0;
    for (const { action: a } of guards) {
      if (!a || a.done || used === aims.length) continue;
      const { dark, edge, time } = aims[used++], r = STRIKE[a.kind].radius + 0.012, k = clamp(a.t / a.wind, 0, 1), c = a.locked ? 0xff3b28 : a.kind === 'cup' ? 0x58b7ff : a.kind === 'spray' ? 0xa6e04a : 0xffc043;
      lay(dark, a.p, a.n, r * 2.5, 0.002); dark.material.opacity = 0.15 + 0.65 * k * k;
      lay(edge, a.p, a.n, r * 2, 0.003); edge.material.opacity = 0.9; edge.material.color.set(c);
      lay(time, a.p, a.n, r * 2 * (1 + 1.6 * (1 - k)), 0.003); time.material.opacity = 0.35 + 0.6 * k; time.material.color.set(c);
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
  const MARK = { '?': word('?', '#ffc043', 210), '!': word('!', '#ff4b3a', 210) }, marks = new Map();
  function mark(person, g, camera) {
    if (!marks.has(g.id)) marks.set(g.id, { s: sprite(MARK['?'], 1, false), was: '', pop: 1, age: 0 });
    const o = marks.get(g.id), { s } = o, k = g.mark; o.age = 0; s.visible = !!k;
    if (k && k !== o.was) { s.material.map = MARK[k]; o.pop = 1.6; } o.was = k; if (!k) return;
    person.top(s.position); s.scale.setScalar(clamp(s.position.distanceTo(camera.position) * 0.13, 0.05, 0.5) * o.pop); s.material.opacity = k === '?' ? 0.45 + 0.55 * clamp(g.gauge, 0, 1) : 1;
  }

  // ---------------- where a cable would stick ----------------
  // Lies half on the surface and half towards the camera, so that it shows the slant and is never just a line. The offset
  // brings all of it in front of the surface, but not in front of the roach
  const RING = 26, reticle = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: draw(64, 64, drawReticle), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -3e4 })), spot = V(), slant = V(); let goal = null, swell = 1; // px
  reticle.visible = false; reticle.renderOrder = 6; scene.add(reticle);
  const aim = (target) => { goal = target; };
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
  const WORD = { slap: word('啪!', '#fff3df', 120), throw: word('咻!', '#fff3df', 120), hit: word('痛!', '#ff4b3a', 130), cup: word('框!', '#8fd0ff', 120), kick: word('踢!', '#ffc043', 130) }, words = Array.from({ length: 4 }, () => ({ s: sprite(WORD.slap, 1, false), life: 0 })); let said = 0;
  const say = (k, p, size = 0.14) => { const o = words[said++ % words.length]; o.s.material.map = WORD[k]; o.s.position.set(p.x, p.y + 0.09, p.z); o.life = 0.7; o.size = size; o.s.visible = true; o.s.material.rotation = (Math.random() - 0.5) * 0.5; };
  const chips = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.0055), new THREE.MeshBasicMaterial(), 24), bits = Array.from({ length: 24 }, () => ({ p: V(), v: V(), life: 0, hex: 0 })); chips.frustumCulled = chips.visible = false; scene.add(chips);
  const burst = (p, n, hex, count = 12, power = 0.9) => { for (const b of [...bits].sort((a, c) => a.life - c.life).slice(0, count)) { b.p.set(p.x, p.y, p.z); b.v.set(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(power * 1.3).add(N.set(n.x, n.y, n.z).multiplyScalar(0.4)); b.life = 0.9 + Math.random() * 0.5; b.hex = hex; } };
  const smoke = []; const FOG = 5;
  function clouds(list, time) {
    while (smoke.length < list.length * FOG) smoke.push(sprite(blob, 0.4)); for (const s of smoke) s.visible = false;
    list.forEach((c, i) => { for (let k = 0; k < FOG; k++) { const s = smoke[i * FOG + k], a = k * 2.5 + i, r = c.r * 0.5; s.visible = true; s.position.set(c.x + Math.sin(a + time * 0.3) * r, c.y + 0.05 + (k % 3) * r * 0.5, c.z + Math.cos(a + time * 0.3) * r); s.scale.setScalar(c.r * 1.7); s.material.color.set(0xcfe9a8); s.material.opacity = 0.42 * smoothstep(STRIKE.spray.lasts - c.age, 0, 1); } });
  }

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
    meals = list.map((p, i) => { const object = things[foods[i % foods.length]].clone(), b = beam(0xffc043, 0.75), spread = new THREE.Box3().setFromObject(object).getSize(V()).multiplyScalar(1.55); object.position.set(p.x, p.y, p.z); object.rotation.y = i * 2; b.position.set(p.x, p.y + 0.02, p.z); b.scale.set(0.03, 0.42, 1); scene.add(object); return { ...p, object, beam: b, spread, left: 1 }; });
    return meals;
  }
  // A hole gnawed into the foot of the column, with a lamp burning inside
  const foot = world.ray(NEST.x, 0.03, 2.3, NEST.x, 0.03, 3).z, HOLE = 0.13;
  const hole = new THREE.Group(), den = new THREE.Mesh(new THREE.PlaneGeometry(HOLE, HOLE).translate(0, HOLE / 2, 0), new THREE.MeshBasicMaterial({ map: draw(256, 256, drawDen), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); hole.add(den);
  const glow = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: blob, color: 0x4de08a, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })); glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.004, 0.08); glow.scale.set(0.24, 0.2, 1); hole.add(glow); scene.add(hole);
  const sign = beam(0x4de08a, 0.8); sign.scale.set(0.04, 0.6, 1);
  function home(p, open) { hole.position.set(p.x, p.y, foot - 0.002); hole.rotation.y = Math.PI; sign.position.set(p.x, 0.08, p.z + 0.03); sign.visible = open; glow.material.color.set(open ? 0x4de08a : 0xff3b28); }

  const cable = new Cable(things.plug); scene.add(cable.group);
  const line = (dt, to, palm) => cable.update(dt, to, palm);

  // Last of all in a frame
  function step(dt, time, camera) {
    for (const o of marks.values()) { o.pop = damp(o.pop, 1, 9, dt); if (o.age++) o.s.visible = false; } // not marked any more: gone with the day
    for (const o of puffs) if (o.life > 0) { o.life -= dt; o.s.position.addScaledVector(o.v, dt); o.v.multiplyScalar(Math.exp(-3 * dt)); const k = 1 - o.life / o.whole; o.s.scale.setScalar(o.size * (0.5 + k)); o.s.material.opacity = o.opacity * (1 - k); o.s.visible = o.life > 0; }
    for (const o of words) if (o.life > 0) { o.life -= dt; const k = 1 - o.life / 0.7, d = clamp(o.s.position.distanceTo(camera.position), 0.25, 3); o.s.position.y += dt * 0.05 * d; o.s.scale.setScalar(o.size * d * 2.1 * (k < 0.15 ? k / 0.15 : 1)); o.s.material.opacity = smoothstep(o.life, 0, 0.25); o.s.visible = o.life > 0; }
    chips.visible = bits.some((b) => b.life > 0);
    if (chips.visible) { bits.forEach((b, i) => { b.life -= dt; if (b.life <= 0) { chips.setMatrixAt(i, AWAY); return; } b.v.y -= 4 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.003) { b.p.y = 0.003; b.v.set(0, 0, 0); } q.setFromEuler(turn.set(b.life * 9 + i, b.life * 7, 0)); chips.setMatrixAt(i, m.compose(b.p, q, S.setScalar(Math.min(1, b.life * 2)))); chips.setColorAt(i, color.set(b.hex)); }); chips.instanceMatrix.needsUpdate = true; if (chips.instanceColor) chips.instanceColor.needsUpdate = true; }
    if (flying) { const f = flying; f.life -= dt; f.v.y -= 5 * dt; f.p.addScaledVector(f.v, dt); f.r += dt * 9; cup.visible = f.life > 0; cup.position.copy(f.p); cup.rotation.set(f.r, 0, f.r * 0.6); if (f.p.y < 0.03) { f.p.y = 0.03; f.v.y *= -0.4; f.v.x *= 0.6; f.v.z *= 0.6; } if (f.life <= 0) flying = null; }
    meals.forEach((f, i) => {
      const there = f.left > 0, size = 0.35 + 0.65 * f.left; f.object.visible = f.beam.visible = there; f.object.scale.setScalar(size);
      f.beam.rotation.y = Math.atan2(camera.position.x - f.x, camera.position.z - f.z); f.beam.material.opacity = 0.55 + 0.2 * Math.sin(time * 3 + f.x); pools.set(CROWD * 3 + i, f.x, f.y + 0.0008, f.z, f.object.rotation.y, f.spread.x * size, f.spread.z * size, there ? 0.8 : 0);
    });
    sign.rotation.y = Math.atan2(camera.position.x - sign.position.x, camera.position.z - sign.position.z); glow.material.opacity = 0.45 + 0.2 * Math.sin(time * 3); den.material.color.setScalar(0.88 + 0.08 * Math.sin(time * 2.3) + 0.04 * Math.sin(time * 7.1));
    follow(dt, camera);
  }
  return { shadows, gaze, targets, area, mark, aim, puff, say, burst, clouds, cup, can, flip, get cupFlying() { return !!flying; }, serve, home, line, step };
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

// Blue like the cable, with a thin light rim for dark surfaces
function drawReticle(g) {
  const arc = (r, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(32, 32, r, 0, 7); g.stroke(); }, dot = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(32, 32, r, 0, 7); g.fill(); }, RIM = 'rgba(255,255,255,0.75)', BLUE = '#1f62ee';
  arc(25, 11.5, RIM); arc(25, 7, BLUE); dot(7.5, RIM); dot(5, BLUE);
}

function drawDen(g) {
  const edge = (r) => { g.beginPath(); for (let i = 0; i <= 40; i++) { const a = Math.PI * (1 - i / 40), d = r + 5 * Math.sin(i * 2.9) * Math.sin(i * 1.3), x = 128 + Math.cos(a) * d, y = 138 - Math.sin(a) * d * 1.08; if (!i) g.lineTo(x, 256); g.lineTo(x, y); if (i === 40) g.lineTo(x, 256); } g.closePath(); };
  edge(104); g.fillStyle = '#cdbfa9'; g.fill(); edge(96); g.fillStyle = '#7d6a55'; g.fill(); edge(88); g.save(); g.clip(); // plaster, then the rim in shade
  const light = g.createRadialGradient(150, 118, 4, 140, 150, 130); light.addColorStop(0, '#ffe2a0'); light.addColorStop(0.16, '#e0923a'); light.addColorStop(0.5, '#6b3a1a'); light.addColorStop(1, '#170c07'); g.fillStyle = light; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#2a170d'; g.beginPath(); g.moveTo(20, 256); g.lineTo(76, 196); g.lineTo(184, 196); g.lineTo(236, 256); g.fill(); g.strokeStyle = '#5b3319'; g.lineWidth = 2; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(130 + i * 17, 196); g.lineTo(128 + i * 36, 256); g.stroke(); } // floor boards
  g.fillStyle = '#b8432f'; g.fillRect(70, 186, 62, 26); g.fillStyle = '#f0e2c6'; g.fillRect(70, 178, 20, 14); g.fillStyle = '#d98c3a'; g.fillRect(66, 206, 70, 14); // a matchbox for a bed
  g.strokeStyle = '#120a06'; g.lineWidth = 2; g.beginPath(); g.moveTo(150, 30); g.lineTo(150, 108); g.stroke(); g.fillStyle = '#fff6d8'; g.beginPath(); g.arc(150, 116, 9, 0, 7); g.fill(); g.restore();
}
