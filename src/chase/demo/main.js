import * as THREE from 'three';
import './chase.css';
import { loadRider } from '../../rider/rider.js';
import { createInput } from '../../rider/demo/input.js';
import { Chase } from '../chase.js';
import { Guard } from '../guard.js';
import { Nav } from '../nav.js';
import worldUrl from '../assets/world.bin?url';
import { Crawler } from './crawler.js';
import { createFx } from './fx.js';
import { createHud } from './hud.js';
import { loadOffice } from './office.js';
import { load } from './pack.js';
import { loadPeople, Person } from './person.js';
import { crowd, larder, NEST } from './place.js';
import { Solid } from './solid.js';
import { createSound } from './sound.js';

// A prototype of the chase, playable without the game: the real office, the new hero, stand-in colleagues
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { clamp, damp } = THREE.MathUtils, TAU = Math.PI * 2, BYTES = 4.92e6;
const panel = document.querySelector('#panel'), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const loading = (t) => { panel.innerHTML = `<div class="card small"><h1>小強通緝中</h1><p>${t}</p></div>`; };
loading('載入辦公室…');

const renderer = new THREE.WebGLRenderer({ antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.LinearToneMapping; document.querySelector('#scene').append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xcfd6da);
const camera = new THREE.PerspectiveCamera(58, 1, 0.012, 60);
scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8a7a68, 2.3)); const sun = new THREE.DirectionalLight(0xfff2dc, 1.5); sun.position.set(0.5, 1, -0.7); scene.add(sun);

let got = [0, 0], solid, nav, rider, people;
const count = (i) => (n) => { got[i] = n; loading(`載入辦公室… ${Math.min(99, Math.round(((got[0] + got[1]) / BYTES) * 100))}%`); };
try {
  const [office, world, r, p] = await Promise.all([loadOffice(count(0)), load(worldUrl, count(1)), loadRider({ renderer, height: 0.053 }), loadPeople()]);
  scene.add(office); solid = new Solid(world.meta, world.arrays); nav = new Nav(world.meta.nav, world.arrays.open); rider = r; people = p;
} catch (e) { loading('載入失敗，請重新整理。'); throw e; }
scene.add(rider.object); for (const o of rider.body.children) o.castShadow = o.receiveShadow = false;

const input = createInput(renderer.domElement, { KeyC: 'lie', KeyQ: 'lie' }, 1.45), hud = createHud(nav), fx = createFx(scene, solid), sound = createSound(), hero = new Crawler(solid);
addEventListener('pointerdown', () => sound.wake()); addEventListener('keydown', () => sound.wake());

// ---------------- rounds ----------------
const game = { mode: 'title', day: 1, points: 0, eaten: 0, need: 4, time: 0, told: new Set() };
let chase, guards = [], actors = [], meals = [], shake = 0, state = {}, held = null;
const view = { yaw: 0, pitch: 0.2, at: V(), far: 0.3, idle: 9 }, NEEDS = [0, 4, 5, 6];

function setup(day) {
  for (const a of actors) scene.remove(a.object);
  game.day = day; game.eaten = 0; game.need = NEEDS[Math.min(3, day)];
  guards = crowd(day, nav).map((g) => new Guard(g)); chase = new Chase({ world: solid, nav, guards, day });
  actors = guards.map((g) => { const a = new Person(people, g); scene.add(a.object); return a; });
  const away = (f) => Math.hypot(f.x - NEST.x, f.z - NEST.z);
  meals = fx.serve(larder(solid, Math.random, 12).sort((a, b) => away(a) - away(b)).slice(0, game.need));
  const first = [...meals].sort((a, b) => away(a) - away(b))[0], yaw = first && first.x < NEST.x ? -Math.PI / 2 : Math.PI / 2; // along the aisle, to the side of the nearest food
  hero.place(NEST.x, 0, NEST.z - 0.3, yaw); Object.assign(view, { yaw: yaw + Math.PI, pitch: 0.2, idle: 9 }); view.at.copy(hero.at).y += 0.05; rider.armour = 3; held = null;
}
function start(day) { if (day === 1) { game.points = 0; } setup(day); game.mode = 'play'; game.time = 0; hud.panel(''); hud.show(true); hud.say('', '', 0); tell('food', `找到 ${game.need} 份食物，吃完回巢`, '', 3); }
const tell = (key, t, kind, secs) => { if (game.told.has(key)) return; game.told.add(key); hud.say(t, kind, secs); };

const touch = matchMedia('(pointer: coarse)').matches, BEST = 'roach-chase-best';
const best = () => { try { return Number(localStorage.getItem(BEST)) || 0; } catch { return 0; } }, keep = (n) => { try { localStorage.setItem(BEST, n); } catch { /* private window */ } };
const CONTROLS = touch
  ? [['左邊拖曳', '走路；往外拉更遠是衝刺，會有聲音'], ['右邊拖曳', '轉視角'], ['跳', '按住會飛'], ['線', '按住往上盪'], ['踢', '踢飛拖鞋，但星星會增加'], ['裝死', '按住；沒人看著時才有用']]
  : [['WASD', '走路；加 Shift 衝刺，會有聲音'], ['滑鼠拖曳', '轉視角'], ['空白鍵', '跳，按住會飛'], ['F', '按住往上盪'], ['K', '踢飛拖鞋，但星星會增加'], ['C', '按住裝死；沒人看著時才有用']];
function title() {
  game.mode = 'title'; hud.show(false); setup(1); hero.place(NEST.x, 0, 2.05, 1.9); view.yaw = 1.5; view.pitch = 0.08; // its face, with the aisle behind it
  hud.panel(`<div class="card"><h1>小強通緝中</h1><p>偷吃辦公室的零食，別被看見。被發現就會被通緝，甩掉視線、躲進桌底，星星才會消失。</p><dl>${CONTROLS.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl><button class="go" type="button">開始</button></div>`, (p) => { p.querySelector('.go').onclick = () => start(1); });
}
const WHY = { slap: '被藍白拖打中', throw: '被飛來的拖鞋打中', spray: '被殺蟲劑噴倒', cup: '沒能掙脫杯子' };
function finish(by) {
  game.mode = 'over'; sound.over(); const old = best(), record = game.points > old; if (record) keep(game.points);
  setTimeout(() => { hud.show(false); hud.panel(`<div class="card small"><h1>被抓到了</h1><p>第 ${game.day} 天，${WHY[by]}。</p><p class="big">${game.points} 分</p><p>${record ? '新紀錄' : `最高 ${old} 分`}</p><button class="go" type="button">再來一次</button></div>`, (p) => { p.querySelector('.go').onclick = () => start(1); }); }, 1300);
}
function home() {
  game.mode = 'home'; sound.win(); const extra = 200 * game.day + 100 * chase.armour; game.points += extra; if (game.points > best()) keep(game.points);
  hud.show(false); const next = ['', '第 2 天起會升到 3 顆星：他們會叫人，還會噴殺蟲劑。', '人更多了，食物也更遠。'][Math.min(2, game.day)];
  hud.panel(`<div class="card small"><h1>第 ${game.day} 天過關</h1><p class="big">${game.points} 分</p><p>過關加 ${extra} 分。${next}</p><button class="go" type="button">第 ${game.day + 1} 天</button></div>`, (p) => { p.querySelector('.go').onclick = () => start(game.day + 1); });
}

// ---------------- events of the chase ----------------
const near = (g) => clamp(1 - Math.hypot(g.at.x - hero.at.x, g.at.z - hero.at.z) / 5, 0, 1);
function react(e) {
  const g = guards[e.by], p = hero.at, big = V(p.x, p.y, p.z);
  switch (e.type) {
    case 'curious': sound.curious(); tell('curious', '有人起疑了，離開他的視線', 'odd', 2.4); break;
    case 'start': sound.start(); hud.say('被發現了！', 'bad'); tell('last', '他們只知道最後看到你的地方', '', 3); break;
    case 'up': sound.star(); hud.say(e.stars === 3 ? '★★★ 他們叫人來了' : '★★ 他認真了', 'bad'); break;
    case 'found': sound.start(); hud.say('又被看到了！', 'bad', 1.2); break;
    case 'lost': sound.lost(); hud.say('甩掉了，躲好別動', 'odd'); break;
    case 'free': sound.free(); hud.say('通緝解除', 'good'); break;
    case 'wind': sound.wind(); if (e.kind !== 'cup') tell('wind', '看地上的圈，跑出去就打不到', '', 2.6); else tell('cup', '杯子要蓋下來了，快跑！', 'bad', 1.6); break;
    case 'impact': {
      const n = near(g), P = V(e.p.x, e.p.y, e.p.z); (e.kind === 'cup' ? sound.cup : () => sound.slap(0.35 + 0.65 * n))(); shake = Math.max(shake, e.hit ? 1 : 0.6 * n);
      if (!e.hit || e.kind !== 'cup') fx.say(e.hit ? 'hit' : e.kind, P); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; fx.puff(P.clone().addScaledVector(V(e.n.x, e.n.y, e.n.z), 0.01), V(Math.sin(a) * 0.25, 0.06, Math.cos(a) * 0.25), 0.5, 0.07, 0xe9dcc8, 0.45); } break;
    }
    case 'hurt': sound.hurt(); hud.flash(); rider.armour = e.armour; fx.burst(big, hero.up, 0xc8472f, 14, 1); shake = 1.4; hud.say(e.armour ? `護甲掉了，剩 ${e.armour} 片` : '護甲全掉了，再中一次就完了', 'bad', 2); break;
    case 'caught': sound.cup(); hud.say('', '', 0); break;
    case 'tap': sound.tap(chase.cup?.got ?? 1); shake = Math.max(shake, 0.35); break;
    case 'escape': sound.out(); fx.flip(e.p, V(0.5, 1.5, 0.3)); fx.say('kick', big); shake = 1; hud.say('掙脫了！快跑', 'good'); break;
    case 'kicked': sound.kick(); fx.say('kick', big); shake = 1; for (let i = 0; i < 6; i++) fx.puff(big, V(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5), 0.5, 0.09, 0xffe3a0, 0.5); hud.say('踢退了一個，他們更生氣了', 'good'); break;
    case 'spray': sound.spray(0.4 + 0.6 * near(g)); tell('spray', '殺蟲劑：待在霧裡會掉護甲', 'bad', 2.6); break;
    case 'dead': hud.say('裝死：別放開', '', 1.4); break;
    case 'bluff': hud.say('他看著你，裝死沒用', 'bad', 1.4); break;
    case 'over': hud.flash(); shake = 2; rider.armour = 0; finish(e.by); break;
  }
}

// ---------------- one step ----------------
const info = (r, c) => ({ x: hero.at.x, y: hero.at.y, z: hero.at.z, n: hero.up, v: r.on === 'floor' || r.on === 'wall' ? hero.ahead.clone().multiplyScalar(hero.speed) : hero.vel.clone(), speed: r.on === 'line' ? hero.vel.length() : hero.speed, light: hero.light, hidden: hero.hidden, air: r.on === 'air' || r.on === 'line', fly: r.fly, dash: hero.speed > 0.8, swing: r.on === 'line', kick: r.kick, lie: c.lie, gone: false });
const still = { x: 0, y: 0 }, chosen = V();
function target() { // what a kick goes for: the hand that strikes, or the nearest shin
  let d = 1.3, found = null;
  guards.forEach((g, i) => { const l = Math.hypot(g.at.x - hero.at.x, g.at.z - hero.at.z) - (g.action ? 0.4 : 0); if (l < d && g.stagger <= 0) { d = l; found = g.action && g.action.kind !== 'throw' ? chosen.copy(actors[i].held) : chosen.set(g.at.x, clamp(hero.at.y, 0.3, 1.3), g.at.z); } });
  return found;
}
function play(dt, c) {
  game.time += dt;
  const stuck = chase.stun > 0 || chase.cup, lie = c.down.has('lie') && !stuck;
  if (chase.cup && (c.jump || c.kick)) chase.tap();
  const push = Math.hypot(c.x, c.y), ground = hero.on === 'floor' || hero.on === 'wall';
  const meal = ground && !stuck && !lie && push < 0.25 && !c.jump ? meals.find((f) => f.left > 0 && hero.at.distanceTo(f) < 0.062) : null;
  state = hero.step(dt, stuck ? { ...still } : { ...c, lie, eat: !!meal, aim: target() }, view.yaw);
  if (meal) {
    const was = meal.left; meal.left -= dt / 1.5; if (Math.floor(was * 6) !== Math.floor(meal.left * 6)) { sound.bite(); fx.burst(V(meal.x, meal.y + 0.01, meal.z), hero.up, 0xd9964a, 3, 0.35); }
    if (meal.left <= 0) { const k = chase.eat(), n = Math.round(100 * k); game.points += n; game.eaten++; sound.done(); hud.say(k > 1 ? `+${n}（通緝中 ×${k}）` : `+${n}`, 'good', 1.5); if (game.eaten === game.need) setTimeout(() => game.mode === 'play' && hud.say('吃飽了，回巢穴', 'good', 2.6), 1400); }
  } else if (ground && meals.some((f) => f.left > 0 && hero.at.distanceTo(f) < 0.1)) tell('eat', touch ? '放開搖桿就會開始吃' : '停下來就會開始吃', '', 2.4);
  if (ground && meals.some((f) => f.left > 0 && f.y > hero.at.y + 0.3 && Math.hypot(f.x - hero.at.x, f.z - hero.at.z) < 0.9)) tell('above', touch ? '食物在桌上：到走道按住「跳」飛上去' : '食物在桌上：到走道按住空白鍵飛上去', '', 4);
  for (const e of chase.step(dt, info(state, { lie }))) react(e);
  if (game.mode === 'play' && open() && Math.hypot(hero.at.x - NEST.x, hero.at.z - NEST.z) < 0.09 && hero.at.y < 0.05) home();
  return { eat: !!meal, lie };
}
const open = () => game.eaten >= game.need && chase.wanted.state === 'calm';

// ---------------- picture ----------------
const focus = V(), away = V(), ndc = V(), hand = V();
function follow(dt, c) {
  const wall = hero.on === 'wall' && hero.up.y < 0.7;
  view.yaw -= c.turn[0]; view.pitch = clamp(view.pitch + c.turn[1], -0.75, 1.3); view.idle = c.turn[0] || c.turn[1] ? 0 : view.idle + dt;
  if (view.idle > 0.9 && !wall && hero.speed > 0.12) { const d = wrap(hero.yaw + Math.PI - view.yaw); if (Math.abs(d) < 2.5) view.yaw += d * (1 - Math.exp(-1.5 * dt)); }
  focus.copy(hero.at).addScaledVector(hero.smooth, 0.045); focus.y += 0.02; view.at.lerp(focus, 1 - Math.exp(-14 * dt));
  const cup = chase.cup ? 0.12 : 0, pitch = view.pitch + cup; away.set(Math.sin(view.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(view.yaw) * Math.cos(pitch));
  const at = view.at, want = (hero.hidden ? 0.24 : 0.34) + (hero.on === 'air' || hero.on === 'line' ? 0.1 : 0) + cup; let far = want;
  const hit = solid.ray(at.x, at.y, at.z, at.x + away.x * (want + 0.03), at.y + away.y * (want + 0.03), at.z + away.z * (want + 0.03)); if (hit) far = Math.min(far, hit.t * (want + 0.03) - 0.025);
  for (const g of guards) { // nor inside a leg
    const px = g.at.x - at.x, pz = g.at.z - at.z, l = Math.hypot(away.x, away.z), t = clamp((px * away.x + pz * away.z) / (l * l || 1), 0, far); if (t > 0.02 && Math.hypot(px - away.x * t, pz - away.z * t) < 0.24) far = Math.min(far, Math.max(0.1, t - 0.24 / l)); }
  view.far = damp(view.far, Math.max(0.06, far), far < view.far ? 24 : 4, dt); camera.position.copy(at).addScaledVector(away, view.far); camera.position.y = Math.max(0.014, camera.position.y);
  shake = Math.max(0, shake - dt * 4); if (shake > 0 && !calm) camera.position.add(V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.02 * Math.min(1, shake) * (view.far / 0.34)));
  camera.lookAt(at.x, at.y + 0.012, at.z);
  if (game.mode === 'title' && camera.aspect < 1) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.24, innerWidth, innerHeight); else if (camera.view) camera.clearViewOffset(); // above the card
  camera.updateMatrixWorld();
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function draw(dt, c, now) {
  const t = now / 1000, cup = chase.cup;
  rider.object.position.copy(hero.at); rider.object.quaternion.copy(hero.facing);
  if (cup) { const s = (cup.shake ?? 0) * 0.006; rider.object.position.x += Math.sin(t * 60) * s; rider.object.position.z += Math.cos(t * 47) * s; }
  rider.update(dt, { ...state, eat: c.eat, dead: c.lie, hit: chase.stun > 0 || !!chase.over, speed: cup ? 0 : state.speed });
  rider.object.visible = !(chase.safe > 0 && chase.stun <= 0 && !cup && Math.sin(t * 38) > 0.35);
  let inHand = false, can = false;
  actors.forEach((a, i) => {
    const g = guards[i], f = a.phase, p = a.update(dt, cup?.by === g.id ? { p: cup.p, shake: cup.shake } : null); fx.mark(a, g, camera);
    if (g.speed > 0.3 && Math.floor(f * 2) !== Math.floor(a.phase * 2)) { const n = near(g); sound.step(n * n * 0.8); if (n > 0.8) shake = Math.max(shake, (n - 0.8) * 1.2); }
    if (a.tool === 'cup' && !cup) { inHand = true; fx.cup.position.copy(p); fx.cup.position.y -= 0.1; fx.cup.rotation.set(0, 0, 0); }
    if (a.tool === 'can') { can = true; fx.can.position.copy(p); fx.can.quaternion.copy(a.grip); const k = g.action; if (k && k.t > k.wind * 0.6) { const d = V(k.p.x, k.p.y, k.p.z).sub(p), l = d.length(); fx.puff(p.clone().addScaledVector(d, 0.08 / l), d.multiplyScalar(3 / l), 0.45, 0.16, 0xcfe9a8, 0.35); } }
  });
  if (cup) { fx.cup.visible = true; fx.cup.position.set(cup.p.x, cup.p.y, cup.p.z); fx.cup.quaternion.setFromUnitVectors(V(0, 1, 0), V(cup.n.x, cup.n.y, cup.n.z)); fx.cup.position.x += Math.sin(t * 60) * 0.006 * (cup.shake ?? 0); } else if (!fx.cupFlying) fx.cup.visible = inHand;
  fx.can.visible = can;
  fx.line(rider.hand(hand), state.line ?? null); fx.shadows(hero, guards); fx.gaze(dt, guards, true, hero.at); fx.targets(guards); fx.area(chase.wanted, t); fx.clouds(chase.clouds, t); fx.home(NEST, open()); fx.step(dt, t, camera);
}

const top = V();
function overlay(dt, dashing) {
  hud.status(dt, { chase, guards, points: game.points, eaten: game.eaten, need: game.need, dashing, home: open() });
  hud.chart({ hero: { x: hero.at.x, z: hero.at.z, yaw: hero.yaw }, yaw: view.yaw, guards, wanted: chase.wanted, meals, home: open(), time: game.time });
  const list = []; guards.forEach((g, i) => { if (!g.mark) return; actors[i].top(top); list.push({ p: ndc.copy(top).project(camera).clone(), color: g.hunting ? '#ff4b3a' : '#ffc043', label: g.mark }); });
  const go = game.eaten >= game.need ? NEST : meals.filter((f) => f.left > 0).sort((a, b) => hero.at.distanceTo(a) - hero.at.distanceTo(b))[0];
  if (go && chase.wanted.state === 'calm') list.push({ p: ndc.set(go.x, go.y + 0.15, go.z).project(camera).clone(), color: go === NEST ? '#4de08a' : '#fff3df', label: `${go.y > hero.at.y + 0.3 ? '桌上 ' : ''}${hero.at.distanceTo(go).toFixed(1)}m`, alpha: 0.9, here: true });
  hud.arrows(list);
}

let ratio = Math.min(devicePixelRatio, 2), pace = 16, slow = 0;
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 66 : 52; camera.updateProjectionMatrix(); hud.resize(); }
addEventListener('resize', resize); resize();

let last = performance.now();
function frame(now) {
  const raw = now - last, dt = clamp(raw / 1000, 0.001, 0.04); last = now;
  // Fewer pixels when the phone cannot keep up
  if (raw < 200) pace += (raw - pace) * 0.03; if (pace > 25 && ratio > 1 && ++slow > 90) { slow = 0; ratio = Math.max(1, ratio - 0.35); resize(); }
  const c = input.read(), live = game.mode === 'play'; let did = { eat: false, lie: false };
  if (live) did = play(dt, c); else { state = hero.step(dt, still, view.yaw); c.turn = [0, 0]; if (game.mode === 'title') { view.yaw = 1.5 + 0.35 * Math.sin(now / 4000); for (const g of guards) g.hunting = false; chase.step(dt, { ...info(state, {}), gone: true }); } }
  follow(dt, c); draw(dt, did, now); if (game.mode === 'play' || game.mode === 'over') overlay(dt, c.dash); sound.pulse(dt, live ? chase.wanted.stars : 0, chase.wanted.state === 'hunted');
  renderer.render(scene, camera);
}
const tap = document.querySelector('#tap'); tap.addEventListener('pointerdown', (e) => { e.preventDefault(); chase.tap(); }); tap.addEventListener('click', (e) => { if (e.detail === 0) chase.tap(); });
renderer.domElement.addEventListener('pointerdown', () => chase.tap());

title(); renderer.setAnimationLoop(frame);
if (import.meta.env.DEV) window.demo = { game, get chase() { return chase; }, get guards() { return guards; }, get actors() { return actors; }, get meals() { return meals; }, hero, rider, view, renderer, camera, scene, solid, nav, start, frame, fx, hud, stop: () => renderer.setAnimationLoop(null) };
