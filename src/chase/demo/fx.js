import * as THREE from 'three';
import { SIGHT, STRIKE } from '../rules.js';
import { NEST } from './place.js';
import { notice } from '../sight.js';

// Everything that is neither office, people nor hero: shadows, what people see, marks, spray, the cup, food, the nest
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), FACE = V(0, 0, 1), UP = V(0, 1, 0), { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const draw = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const soft = (inner = 0) => draw(128, 128, (g) => { const r = g.createRadialGradient(64, 64, inner * 64, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.55, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
const ring = (w) => draw(256, 256, (g) => { g.strokeStyle = '#fff'; g.lineWidth = w; g.beginPath(); g.arc(128, 128, 126 - w / 2, 0, 7); g.stroke(); });
const FONT = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', 'WenQuanYi Zen Hei', sans-serif";
const word = (text, color, size = 150) => draw(256, 256, (g) => { g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 26; g.strokeStyle = '#1b130d'; g.strokeText(text, 128, 138); g.fillStyle = color; g.fillText(text, 128, 138); });

export function createFx(scene, solid) {
  const flat = new THREE.PlaneGeometry(1, 1), blob = soft(), decal = (map, color, opacity, order = 1) => { const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = order; scene.add(m); return m; };
  const lay = (m, p, n, size, lift = 0.0015) => { m.position.set(p.x + n.x * lift, p.y + n.y * lift, p.z + n.z * lift); m.quaternion.setFromUnitVectors(FACE, V(n.x, n.y, n.z)); m.scale.setScalar(size); m.visible = true; };
  const sprite = (map, opacity = 1, depthTest = true) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity, depthWrite: false, depthTest })); s.visible = false; s.renderOrder = 5; scene.add(s); return s; };

  // ---------------- shadows ----------------
  const heroShadow = decal(blob, 0x000000, 0.55), feet = new Map();
  function shadows(crawler, guards) {
    const up = crawler.up, c = crawler.c, down = crawler.on === 'air' || crawler.on === 'line' ? solid.ray(c.x, c.y, c.z, c.x, c.y - 1.5, c.z) : { x: crawler.at.x, y: crawler.at.y, z: crawler.at.z, nx: up.x, ny: up.y, nz: up.z, t: 0 };
    heroShadow.visible = !!down; if (down) { const far = down.t * 1.5; lay(heroShadow, down, { x: down.nx, y: down.ny, z: down.nz }, 0.055 + far * 0.1); heroShadow.material.opacity = 0.55 * (1 - clamp(far / 1.4, 0, 0.8)); }
    for (const g of guards) { if (!feet.has(g.id)) feet.set(g.id, decal(blob, 0x000000, 0.42)); lay(feet.get(g.id), { x: g.at.x, y: 0, z: g.at.z }, UP, 0.85, 0.003); }
  }

  // ---------------- what they see ----------------
  // Rays from the eyes: a dot is where one of them ends, and it is as strong as the roach would be noticed there
  const PER = 84, dots = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), PER * 8), hide = new THREE.Matrix4().makeScale(0, 0, 0);
  dots.frustumCulled = false; dots.renderOrder = 1; scene.add(dots); for (let i = 0; i < PER * 8; i++) { dots.setMatrixAt(i, hide); dots.setColorAt(i, new THREE.Color(1, 1, 1)); }
  const CALM = new THREE.Color(0xffe08a), ODD = new THREE.Color(0xff9a2e), ANGRY = new THREE.Color(0xff3b28), color = new THREE.Color(), state = Array.from({ length: PER * 8 }, () => ({ age: Math.random() * 0.4 })), m = new THREE.Matrix4(), q = new THREE.Quaternion();
  function gaze(dt, guards, show, near) {
    dots.visible = show; if (!show) return;
    guards.forEach((g, k) => {
      color.copy(g.hunting ? ANGRY : CALM).lerp(ODD, g.hunting ? 0 : clamp(g.gauge / SIGHT.curious, 0, 1));
      const far = Math.hypot(g.at.x - near.x, g.at.z - near.z) > 8;
      for (let i = k * PER; i < (k + 1) * PER; i++) {
        const s = state[i]; s.age -= dt;
        if (s.age > 0) continue;
        s.age = 0.16 + Math.random() * 0.2;
        if (far || g.stagger > 0) { dots.setMatrixAt(i, hide); continue; }
        const r = Math.random, e = g.eye; let to;
        if (i % 3 === 0) { const a = g.gaze.yaw + (r() * 2 - 1) * SIGHT.wide, d = SIGHT.close * Math.sqrt(0.06 + 0.94 * r()); to = V(e.x + Math.sin(a) * d, -0.2, e.z + Math.cos(a) * d); } else { const a = g.gaze.yaw + (r() + r() - 1) * SIGHT.aside, p = g.gaze.pitch + 0.16 - Math.pow(r(), 1.4) * 0.85; to = V(Math.sin(a) * Math.cos(p), Math.sin(p), Math.cos(a) * Math.cos(p)).multiplyScalar(SIGHT.reach).add(e); }
        const hit = solid.ray(e.x, e.y, e.z, to.x, to.y, to.z), rate = hit ? notice(e, g.gaze.yaw, g.gaze.pitch, hit, { speed: SIGHT.walk, light: 1 }) : 0;
        if (rate < 0.06) { dots.setMatrixAt(i, hide); continue; }
        m.compose(V(hit.x + hit.nx * 0.002, hit.y + hit.ny * 0.002, hit.z + hit.nz * 0.002), q.setFromUnitVectors(FACE, V(hit.nx, hit.ny, hit.nz)), V().setScalar(0.0035 + 0.0075 * clamp(rate, 0, 1)));
        dots.setMatrixAt(i, m); dots.setColorAt(i, color);
      }
    });
    dots.instanceMatrix.needsUpdate = true; dots.instanceColor.needsUpdate = true;
  }

  // ---------------- where it will hit ----------------
  const pool = Array.from({ length: 4 }, () => ({ dark: decal(blob, 0x000000, 0, 2), edge: decal(ring(12), 0xffffff, 0, 3), time: decal(ring(20), 0xffffff, 0, 3) }));
  function targets(guards) {
    const list = guards.filter((g) => g.action && !g.action.done);
    pool.forEach((t, i) => {
      const a = list[i]?.action; for (const x of Object.values(t)) x.visible = !!a; if (!a) return;
      const r = STRIKE[a.kind].radius + 0.012, k = clamp(a.t / a.wind, 0, 1), c = a.locked ? 0xff3b28 : a.kind === 'cup' ? 0x58b7ff : a.kind === 'spray' ? 0xa6e04a : 0xffc043;
      lay(t.dark, a.p, a.n, r * 2.5, 0.002); t.dark.material.opacity = 0.15 + 0.65 * k * k;
      lay(t.edge, a.p, a.n, r * 2, 0.003); t.edge.material.opacity = 0.9; t.edge.material.color.set(c);
      lay(t.time, a.p, a.n, r * 2 * (1 + 1.6 * (1 - k)), 0.003); t.time.material.opacity = 0.35 + 0.6 * k; t.time.material.color.set(c);
    });
  }

  // ---------------- the searched area ----------------
  const zone = decal(ring(3), 0xffc043, 0, 1), zoneFill = decal(soft(0.7), 0xffc043, 0, 0);
  function area(w, time) {
    const on = w.state !== 'calm' && !!w.last; zone.visible = zoneFill.visible = on; if (!on) return;
    const blink = w.state === 'lost' ? 0.5 + 0.5 * Math.sin(time * 7) : 1, c = w.state === 'lost' ? 0xffc043 : 0xff3b28, p = { x: w.last.x, y: 0, z: w.last.z };
    lay(zone, p, UP, w.radius * 2, 0.006); zone.material.color.set(c); zone.material.opacity = 0.35 + 0.45 * blink; lay(zoneFill, p, UP, w.radius * 2, 0.004); zoneFill.material.color.set(c); zoneFill.material.opacity = 0.1;
  }

  // ---------------- marks above heads ----------------
  const MARK = { '?': word('?', '#ffc043', 210), '!': word('!', '#ff4b3a', 210) }, marks = new Map();
  function mark(person, g, camera) {
    if (!marks.has(g.id)) marks.set(g.id, sprite(MARK['?'], 1, false));
    const s = marks.get(g.id), k = g.mark; s.visible = !!k; if (!k) { s.was = k; return; }
    if (s.was !== k) { s.was = k; s.pop = 1.6; } s.pop = damp(s.pop, 1, 9, 1 / 60);
    s.material.map = MARK[k]; person.top(s.position); const d = s.position.distanceTo(camera.position); s.scale.setScalar(clamp(d * 0.13, 0.05, 0.5) * s.pop); s.material.opacity = k === '?' ? 0.45 + 0.55 * clamp(g.gauge, 0, 1) : 1;
  }

  // ---------------- clouds, puffs, words, pieces ----------------
  const puffs = Array.from({ length: 40 }, () => ({ s: sprite(blob), life: 0, v: V() })); let next = 0;
  const puff = (p, v, life, size, hex, opacity = 0.5) => { const o = puffs[next++ % puffs.length]; o.s.position.copy(p); o.v.copy(v); o.life = o.whole = life; o.size = size; o.s.material.color.set(hex); o.opacity = opacity; o.s.visible = true; };
  const WORD = { slap: word('啪!', '#fff3df', 120), throw: word('咻!', '#fff3df', 120), hit: word('痛!', '#ff4b3a', 130), cup: word('框!', '#8fd0ff', 120), kick: word('踢!', '#ffc043', 130) }, words = Array.from({ length: 4 }, () => ({ s: sprite(WORD.slap, 1, false), life: 0 })); let turn = 0;
  const say = (k, p, size = 0.14) => { const o = words[turn++ % words.length]; o.s.material.map = WORD[k]; o.s.position.set(p.x, p.y + 0.09, p.z); o.life = 0.7; o.size = size; o.s.visible = true; o.s.material.rotation = (Math.random() - 0.5) * 0.5; };
  const chips = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.0055), new THREE.MeshBasicMaterial(), 24), bits = Array.from({ length: 24 }, () => ({ p: V(), v: V(), life: 0, r: V() })); chips.frustumCulled = false; scene.add(chips);
  const burst = (p, n, hex, count = 12, power = 0.9) => { for (const b of [...bits].sort((a, c) => a.life - c.life).slice(0, count)) { b.p.set(p.x, p.y, p.z); b.v.set(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(power * 1.3).add(V(n.x, n.y, n.z).multiplyScalar(0.4)); b.life = 0.9 + Math.random() * 0.5; b.hex = hex; } };
  const smoke = []; const FOG = 5;
  function clouds(list, time) {
    while (smoke.length < list.length * FOG) smoke.push(sprite(blob, 0.4)); smoke.forEach((s) => { s.visible = false; });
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
  const FOODS = [cookie, crisp, donut], beam = draw(16, 128, (g) => { const r = g.createLinearGradient(0, 0, 0, 128); r.addColorStop(0, 'rgba(255,255,255,0)'); r.addColorStop(1, 'rgba(255,255,255,0.9)'); g.fillStyle = r; g.fillRect(5, 0, 6, 128); });
  let meals = [];
  function serve(list) {
    for (const f of meals) { scene.remove(f.object, f.beam); } meals = list.map((p, i) => { const object = FOODS[i % FOODS.length](); object.position.set(p.x, p.y, p.z); object.rotation.y = i * 2; const b = new THREE.Mesh(flat.clone().translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ map: beam, color: 0xffc043, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); b.position.set(p.x, p.y + 0.02, p.z); b.scale.set(0.03, 0.42, 1); b.renderOrder = 3; scene.add(object, b); return { ...p, object, beam: b, left: 1 }; });
    return meals;
  }
  const hole = new THREE.Group(), arch = new THREE.Shape(); arch.moveTo(-0.045, 0); arch.lineTo(-0.045, 0.045); arch.absarc(0, 0.045, 0.045, Math.PI, 0, true); arch.lineTo(0.045, 0);
  hole.add(new THREE.Mesh(new THREE.ShapeGeometry(arch, 16), new THREE.MeshBasicMaterial({ color: 0x080504 }))); const glow = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: blob, color: 0x4de08a, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })); glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.004, 0.08); glow.scale.set(0.24, 0.2, 1); hole.add(glow); scene.add(hole);
  const sign = new THREE.Mesh(flat.clone().translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ map: beam, color: 0x4de08a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); sign.scale.set(0.04, 0.6, 1); sign.renderOrder = 3; scene.add(sign);
  const foot = solid.ray(NEST.x, 0.03, 2.3, NEST.x, 0.03, 3)?.z ?? 2.7; // the wall the hole is in
  function home(p, open) { hole.position.set(p.x, p.y, foot - 0.002); hole.rotation.y = Math.PI; sign.position.set(p.x, 0.08, p.z + 0.03); sign.visible = open; glow.material.color.set(open ? 0x4de08a : 0xff3b28); }

  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 1, 6).translate(0, 0.5, 0).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x2f6df0 })); cable.visible = false; cable.frustumCulled = false; scene.add(cable);
  const line = (from, to) => { cable.visible = !!to; if (to) { cable.position.copy(from); cable.lookAt(to); cable.scale.z = from.distanceTo(to); } };

  function step(dt, time, camera) {
    for (const o of puffs) if (o.life > 0) { o.life -= dt; o.s.position.addScaledVector(o.v, dt); o.v.multiplyScalar(Math.exp(-3 * dt)); const k = 1 - o.life / o.whole; o.s.scale.setScalar(o.size * (0.5 + k)); o.s.material.opacity = o.opacity * (1 - k); o.s.visible = o.life > 0; }
    for (const o of words) if (o.life > 0) { o.life -= dt; const k = 1 - o.life / 0.7, d = clamp(o.s.position.distanceTo(camera.position), 0.25, 3); o.s.position.y += dt * 0.05 * d; o.s.scale.setScalar(o.size * d * 2.1 * (k < 0.15 ? k / 0.15 : 1)); o.s.material.opacity = smoothstep(o.life, 0, 0.25); o.s.visible = o.life > 0; }
    bits.forEach((b, i) => { b.life -= dt; if (b.life <= 0) { chips.setMatrixAt(i, hide); return; } b.v.y -= 4 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < 0.003) { b.p.y = 0.003; b.v.set(0, 0, 0); } q.setFromEuler(new THREE.Euler(b.life * 9 + i, b.life * 7, 0)); chips.setMatrixAt(i, m.compose(b.p, q, V().setScalar(Math.min(1, b.life * 2)))); chips.setColorAt(i, color.set(b.hex ?? 0xffffff)); }); chips.instanceMatrix.needsUpdate = true; if (chips.instanceColor) chips.instanceColor.needsUpdate = true;
    if (flying) { const f = flying; f.life -= dt; f.v.y -= 5 * dt; f.p.addScaledVector(f.v, dt); f.r += dt * 9; cup.visible = f.life > 0; cup.position.copy(f.p); cup.rotation.set(f.r, 0, f.r * 0.6); if (f.p.y < 0.03) { f.p.y = 0.03; f.v.y *= -0.4; f.v.x *= 0.6; f.v.z *= 0.6; } if (f.life <= 0) flying = null; }
    for (const f of meals) { f.beam.rotation.y = Math.atan2(camera.position.x - f.x, camera.position.z - f.z); f.beam.material.opacity = f.left > 0 ? 0.55 + 0.2 * Math.sin(time * 3 + f.x) : 0; f.object.visible = f.left > 0; f.object.scale.setScalar(0.35 + 0.65 * f.left); }
    sign.rotation.y = Math.atan2(camera.position.x - sign.position.x, camera.position.z - sign.position.z); glow.material.opacity = 0.45 + 0.2 * Math.sin(time * 3);
  }
  return { shadows, gaze, targets, area, mark, puff, say, burst, clouds, cup, can, flip, get cupFlying() { return !!flying; }, serve, home, line, step, heroShadow };
}

const lambert = (hex) => new THREE.MeshLambertMaterial({ color: hex }), lumps = (g, n, r, y, hex, size) => { for (let i = 0; i < n; i++) { const a = i * 2.4, d = r * Math.sqrt((i + 0.5) / n); const o = new THREE.Mesh(new THREE.SphereGeometry(size * (0.8 + (i % 3) * 0.2), 8, 6), lambert(hex)); o.position.set(Math.sin(a) * d, y, Math.cos(a) * d); o.scale.y = 0.6; g.add(o); } };
function cookie() { const g = new THREE.Group(), o = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.029, 0.009, 24).translate(0, 0.0045, 0), lambert(0xd9964a)); g.add(o); lumps(g, 11, 0.023, 0.009, 0x3b2014, 0.0035); return g; }
function crisp() { const g = new THREE.Group(); for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.03, 16, 8, 0, 6.3, 0, 0.75), lambert(i % 2 ? 0xf2c14e : 0xe8ae38)); s.position.set(Math.sin(i * 1.7) * 0.014, -0.019 + i * 0.0035, Math.cos(i * 1.7) * 0.014); s.scale.set(1, 1, 0.75); s.rotation.set(0.15 * (i - 1), i * 1.3, 0.12); g.add(s); } return g; }
function donut() { const g = new THREE.Group(), o = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0105, 12, 28).rotateX(Math.PI / 2).translate(0, 0.0095, 0), lambert(0xc98544)), t = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.0108, 12, 28).rotateX(Math.PI / 2).scale(1, 0.75, 1).translate(0, 0.0125, 0), lambert(0xf08aa8)); g.add(o, t); for (let i = 0; i < 14; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.0015, 0.0015), lambert([0xffffff, 0x58b7ff, 0xffd84a][i % 3])); const a = i * 0.45 * Math.PI; s.position.set(Math.sin(a) * 0.021, 0.0207, Math.cos(a) * (0.018 + (i % 3) * 0.003)); s.rotation.y = i; g.add(s); } return g; }
