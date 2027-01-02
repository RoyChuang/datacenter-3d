import * as THREE from 'three';
import './chase.css';
import { createPageNav } from '../../ui/page-nav/index.js';
import { loadRider } from '../../rider/rider.js';
import { Chase } from '../chase.js';
import { Guard } from '../guard.js';
import { Nav } from '../nav.js';
import { HERO, NET, NOISE, STARS, SUN } from '../rules.js';
import { perks } from '../upgrades.js';
import navUrl from '../assets/nav.bin?url';
import { Bodies } from './bodies.js';
import { ChaseCamera } from './camera.js';
import { Crawler, KICK, PACE } from './crawler.js';
import { createLogo, TITLE } from './cover.js';
import { claim, cries, money, PRICE } from './damage.js';
import { createFx } from './fx.js';
import { createHud } from './hud.js';
import { createInput } from './input.js';
import { loadOffice } from './office.js';
import { load } from './pack.js';
import { loadPeople, Person } from './person.js';
import { astray, dig, inDen } from './den.js';
import { BOXES, cast, crowd, FRESH, larder, NEST, plan } from './place.js';
import { begun, bring, purse, shop, wire } from './purse.js';
import { createSound } from './sound.js';
import { createSpeed } from './speed.js';
import { LINES, OWN } from './lines.js';
import { Loose } from './loose.js';
import { Net } from './net.js';
import { Pilot } from './pilot.js';
import { loadThings } from './things.js';
import { LEVELS, createVersus } from './versus.js';
import { buildWorld } from './world.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), { clamp, smoothstep, damp, lerp } = THREE.MathUtils, TAU = Math.PI * 2, BYTES = 3.4e6;
const panel = document.querySelector('#panel');
const logo = createLogo(), COVER = (rest) => `<div class="cover"><h1 aria-label="${TITLE}"></h1><p class="slogan">一隻小強，對抗整間辦公室</p>${rest}</div>`;
const loading = (t) => { if (!logo.isConnected) { panel.innerHTML = COVER('<p class="press wait" role="status"></p>'); panel.querySelector('h1').append(logo); } panel.querySelector('.press').textContent = t; };
loading('載入辦公室…');
createPageNav();

const renderer = new THREE.WebGLRenderer({ antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.LinearToneMapping; document.querySelector('#scene').append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xcfd6da);
scene.add(new THREE.HemisphereLight(0xfff6e8, 0x8a7a68, 2.3)); const sun = new THREE.DirectionalLight(0xfff2dc, 1.5); sun.position.set(0.5, 1, -0.7); scene.add(sun);

let world, nav, rider, people, things, den, loose, stock, office;
try {
  const [{ office: room, parts, stock: made }, map, r, [t, p]] = await Promise.all([loadOffice((n) => loading(`載入辦公室… ${Math.min(99, Math.round((n / BYTES) * 100))}%`)), load(navUrl), loadRider({ renderer, height: 0.053 }), loadThings().then(async (t) => [t, await loadPeople(t.slipper)])]);
  loading('就快好了…'); await new Promise((done) => setTimeout(done, 30));
  den = dig(parts); office = room; scene.add(office, den.object); world = buildWorld(parts); loose = new Loose(world); stock = made; stock.open(scene, office, world); nav = new Nav(map.meta, map.arrays.open); rider = r; people = p; things = t;
} catch (e) { loading('載入失敗，請重新整理。'); throw e; }
scene.add(rider.object); for (const o of rider.body.children) o.castShadow = o.receiveShadow = false; rider.body.traverse((o) => { if (o.isMesh && !o.material.transparent) o.renderOrder = 2; }); // on top of the great light

const input = createInput(renderer.domElement), hud = createHud(nav), fx = createFx(scene, world, things, den), sound = createSound(), hero = new Crawler(world), eyes = new ChaseCamera(world), { camera } = eyes, bodies = new Bodies(), net = new Net(scene, office, BOXES);
const speed = createSpeed(renderer, scene, matchMedia('(pointer: coarse)').matches ? 8 : 16), LEAN = 0.1; // rad
const UP = V(0, 1, 0), touch = matchMedia('(pointer: coarse)').matches, pilot = touch && new Pilot(hero, world, camera);
hero.bodies = eyes.bodies = bodies; eyes.auto = eyes.through = touch; // a mouse says where to look
if (touch) for (const o of office.children) Object.assign(o.material, { clippingPlanes: eyes.planes, clipIntersection: true });
addEventListener('pointerdown', () => sound.wake()); addEventListener('keydown', () => sound.wake());

// ---------------- rounds ----------------
const RAY = { gather: 0.3, go: 0.95, hold: 0.35 }, gentle = matchMedia('(prefers-reduced-motion: reduce)').matches; let ray = -1, after = 9; // s since the button for the great light, and since it went off
const game = { mode: 'title', day: 1, total: 0, eaten: 0, loss: 0, bill: 0, need: 0, time: 0, told: new Set() }; // total: the fear brought home in this game
let chase, guards = [], actors = [], staff = [], meals = [], state = {}, aloft = { time: 0, line: null, slung: false }; // slung: thrown by a line, until it comes down
const view = { yaw: 0, hero: 0 }; // compass directions for the map: from the roach to the camera, and of the roach

const versus = createVersus({ scene, world, nav, hero, rider, eyes, fx, sound, hud, touch, height: 0.053, envMap: rider.materials.body.envMap, tell: (...a) => tell(...a), jolt: (k) => jolt(k), stop: (s) => { hitch = Math.max(hitch, s); } });
versus.over = (won, { wins }) => {
  game.mode = 'over'; halt(); if (won) sound.win(); else sound.over();
  setTimeout(() => { if (!versus.on || game.mode !== 'over') return; hud.show(false); hud.panel(`<div class="card small"><h1>${won ? '你贏了！' : '喇牙贏了'}</h1><p class="big">${wins[0]} : ${wins[1]}<small>${LEVELS[versus.level].name}</small></p>${won ? '' : '<p>閃開紅圈的那一刻，牠會露出破綻：馬上踢回去。</p>'}<button class="go" type="button">再打一場</button><button class="more" type="button">回標題</button></div>`, (p) => { p.querySelector('.go').onclick = () => fightOn(versus.level); p.querySelector('.more').onclick = title; }); }, won ? 1800 : 900);
};
const span = ([a, b]) => a + Math.random() * (b - a);
const plates = (armour) => Math.ceil((3 * armour) / HERO.armour); // of three that the hero wears
function setup(day, poster = false) {
  versus.end();
  for (const a of new Set([...actors, ...staff])) { scene.remove(a.object); a.dispose(); }
  ray = -1; after = 9; dread = 0; caught = null; if (show) eyes.resize(camera.aspect); show = null; waits = []; lull = 0; hud.intro(null); loose.reset(); stock.reset();
  const { need, food, more } = plan(day); game.day = day; game.eaten = game.full = game.loss = 0; game.done = false; bills.length = 0;
  guards = crowd(day, nav, poster).map((g) => new Guard(g)); claim(loose.items, guards); const able = perks(purse.levels), three = poster ? [] : cast(nav, guards.length).map((g) => new Guard(g)); staff = three.map((g) => new Person(people, g, world)); // these wait outside
  chase = new Chase({ world, nav, guards, staff: three, boxes: BOXES, perks: able }); for (const k of ['range', 'winch', 'sprint']) hero[k] = able[k];
  actors = guards.map((g) => { const a = new Person(people, g, world); scene.add(a.object); return a; });
  meals = fx.serve([...larder(world, Math.random, food, guards), ...larder(world, Math.random, more, guards, true)]); game.need = need; game.across = more / (food + more); for (const f of meals) f.life = span(FRESH.stay) * (0.5 + 0.5 * Math.random());
  put(NEST.x, NEST.z + 0.2, Math.PI); rider.armour = plates(HERO.armour); // at home, in front of the door
}
function put(x, z, yaw) { hero.place(V(x, 0, z), UP, V(Math.sin(yaw), 0, Math.cos(yaw))); eyes.pitch = 0.3; eyes.snap(hero); }
function start(day) {
  if (day === 1) game.total = game.bill = 0;
  setup(day); game.time = 0; hud.say('', '', 0); resume(); hud.keys(touch ? '' : KEYS);
  hud.say(`今天的目標：${count(game.need)} 驚嚇值`, '', 3.6);
}
function resume() { game.mode = 'play'; if (pilot) pilot.stop(); hud.panel(''); hud.show(true); sound.pause(false); input.setActive(true); if (!touch) input.lock(); }
function pause() {
  if (game.mode !== 'play') return;
  game.mode = 'pause'; input.setActive(false); sound.pause(true);
  hud.panel(`<div class="card"><h1>暫停</h1>${versus.on ? FIGHT : GUIDE}<button class="go" type="button">繼續</button><button class="more" type="button">重新開始</button>${versus.on ? '<button class="more out" type="button">回標題</button>' : ''}</div>`, (p) => { p.querySelector('.go').onclick = resume; p.querySelector('.more').onclick = () => (versus.on ? fightOn(versus.level) : start(1)); if (versus.on) p.querySelector('.out').onclick = title; });
}
const tell = (key, t, kind, secs) => { if (game.told.has(key)) return; game.told.add(key); hud.say(t, kind, secs); };

const count = (n) => n.toLocaleString('en-US');
const CONTROLS = touch
  ? [['閃！', '圈變紅時「跳」會變成「閃！」：按它，或點想去的方向，越晚閃越值錢'], ['嚇！', '爬到同事頭上，「踢」會變成「嚇！」：他會尖叫，旁邊的人也會跟著叫'], ['點畫面', '點哪裡就去哪裡：點地上會走過去，點牆、桌子、天花板或同事，線會把你拉過去，到了就收線；輕的東西會被拉下來摔'], ['左邊拖曳', '走路，鏡頭會自己跟；往外拉更遠是衝刺，會有聲音'], ['右邊拖曳', '自己轉視角'], ['跳', '按住會飛；掛在線上時是放手'], ['咬！', `走到牆邊的網路線旁（地圖上的藍點），「踢」會變成「咬！」：咬斷後全辦公室斷網 ${NET.lasts} 秒`], ['踢', '踢倒東西，重的多踢幾下；也能踢飛拖鞋，但星星會增加'], ['裝死', '點一下躺下，再動就起來；沒人看著時才有用'], ['太陽拳', `閃瞎所有人 ${SUN.blind} 秒，充滿才能再放，吃東西會加快`], ['吃', '走到食物旁邊放開手，會自己走過去吃，補血']]
  : [['空白鍵', '圈變紅時是閃開，配合 WASD 選方向，越晚閃越值錢；平常是跳，按住會飛，跳向隔板或同事會往上爬'], ['WASD', '走路，矮縫會自己鑽；加 Shift 衝刺，會有聲音'], ['滑鼠', '轉視角'], ['左鍵或 F', '按住，線射向畫面中間的白點，到了就收線：牆會趴住往上爬，天花板盪幾秒後會掉下來，同事會把你拉過去，輕的東西拉下來摔'], ['右鍵或 K', '在同事頭上是嚇人：他會尖叫，旁邊的人也會跟著叫。在牆邊的網路線旁（地圖上的藍點）是咬斷它，全辦公室會停下來。平常是踢：踢倒東西，重的多踢幾下；也能踢飛拖鞋，但星星會增加'], ['C', '按住裝死；沒人看著時才有用'], ['Q', `太陽拳：閃瞎所有人 ${SUN.blind} 秒，充滿才能再放`]];
const KEYS = 'WASD 走　Shift 衝刺　空白鍵 閃、跳、飛　左鍵 射線　右鍵 嚇人、咬線、踢　C 裝死　Q 太陽拳　Esc 暫停', GUIDE = `<dl>${CONTROLS.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
// The same for the duel: what one can do there, and what the rival does
const MOVES = touch
  ? [['踢', '靠近連按三下是連踢；離遠一點按是飛踢，衝刺中踢更痛'], ['閃！', '圈變紅時「跳」會變成「閃！」，也可以點想去的方向；閃過後馬上踢是反擊'], ['點喇牙', '線會把你拉過去，途中按「踢」最痛'], ['鎖', '遇到喇牙會自動鎖定：鏡頭跟著牠，招式都往牠身上去，往前推就是靠近牠；再按一下解除'], ['太陽拳', '閃瞎牠幾秒，閃過攻擊會加快充能']]
  : [['右鍵或 K', '靠近連按三下是連踢；離遠一點按是飛踢，衝刺中踢更痛'], ['空白鍵', '圈變紅時是閃開，配合 WASD 選方向；閃過後馬上踢是反擊'], ['左鍵或 F', '把線射到牠身上會拉過去，途中再踢最痛'], ['E 或中鍵', '遇到喇牙會自動鎖定：鏡頭跟著牠，招式都往牠身上去，W 是靠近、A D 是繞著牠走；再按一下解除'], ['Q', '太陽拳閃瞎牠幾秒，閃過攻擊會加快充能']];
const FIGHT = `<dl>${[...MOVES, ['喇牙', '會刺、會撲、會吐絲黏人再咬、會迴旋掃，也會從天花板掉下來。每招都有圈，出完招會露出破綻；一直亂踢會被牠架住反擊']].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>`;
function challenge() { // the card before it
  covered = false;
  hud.panel(`<div class="card intro"><h1>對決喇牙</h1><p>下班後的辦公室，你和喇牙各在一頭。先把牠找出來，遇到就開打，先贏兩回合。</p>${FIGHT}<div class="levels" role="group" aria-label="難度">${LEVELS.map(({ name }, i) => `<button type="button" data-level="${i}" aria-pressed="${i === versus.level}">${name}</button>`).join('')}</div><button class="go" type="button">開打</button><button class="more" type="button">返回</button></div>`, (p) => {
    const all = [...p.querySelectorAll('.levels button')]; for (const b of all) b.onclick = () => { versus.level = Number(b.dataset.level); for (const o of all) o.setAttribute('aria-pressed', o === b); };
    p.querySelector('.go').onclick = () => fightOn(versus.level, p.querySelector('.go')); p.querySelector('.more').onclick = () => cover();
  });
  beside();
}
let fetching = false;
async function fightOn(level, button) {
  if (fetching) return; fetching = true; if (button) button.textContent = '喇牙趕來中…';
  try { await versus.load(); } catch (e) { if (button) button.textContent = '載入失敗，再按一次'; throw e; } finally { fetching = false; }
  for (const a of new Set([...actors, ...staff])) { scene.remove(a.object); a.dispose(); } guards = []; actors = []; staff = []; waits = []; show = null; ray = -1; after = 9; dread = 0; caught = null; lull = 0; bills.length = 0;
  loose.reset(); stock.reset(); meals = fx.serve([]); Object.assign(game, { day: 1, time: 0, total: 0, eaten: 0, full: 0, loss: 0, bill: 0, need: Infinity, done: false });
  hud.say('', '', 0); chase = versus.begin(level); resume(); hud.keys(touch ? '' : 'WASD 走　Shift 衝刺　右鍵 踢　空白鍵 閃、跳、飛　左鍵 射線　E 鎖定　Q 太陽拳　Esc 暫停');
}
function title() {
  game.mode = 'title'; hud.show(false); setup(1, true); put(NEST.x, 2.05, 1.9);
  cover();
}
// The cover, and behind a button on it how to play
let covered = false; const FEET = 0.395, LIGHTS = { cover: [0.62, 3.6], play: [1, 1.5] }; // exposure of the room, and the light on whoever is in it
function cover(on = true, goods = false) {
  covered = on;
  if (on) hud.panel(COVER(`<div class="foot"><button class="go press" type="button">${touch ? '點一下開始' : '按任意鍵開始'}</button><button class="more how" type="button">操作說明</button><button class="more how versus" type="button">對決喇牙</button>${begun() ? '<button class="more how perks" type="button">升級</button>' : ''}</div>`), (p) => {
    p.querySelector('h1').append(logo); p.firstElementChild.onclick = (e) => { if (e.target.closest('.perks')) cover(false, true); else if (e.target.closest('.versus')) challenge(); else if (e.target.closest('.how')) cover(false); else if (!e.target.closest('#mute')) start(1); };
  });
  else if (goods) hud.panel(`<div class="card intro">${shop()}<button class="go" type="button">開始</button><button class="more" type="button">返回</button></div>`, (p) => { wire(p, bought); p.querySelector('.go').onclick = () => start(1); p.querySelector('.more').onclick = () => cover(); });
  else hud.panel(`<div class="card intro"><h1>怎麼玩</h1><p>嚇人、偷吃、弄壞東西都有驚嚇值。星星越多、連續閃過越多次，倍率越高；被打到，連閃就歸零。達到目標就能回家，帶回家的才算數，可以買升級；被抓到，今天的就沒了。</p>${GUIDE}<button class="go" type="button">開始</button><button class="more" type="button">返回</button></div>`, (p) => { p.querySelector('.go').onclick = () => start(1); p.querySelector('.more').onclick = () => cover(); });
  beside();
}
const ALONE = /^(Escape|Tab|Shift|Control|Alt|Meta|CapsLock|NumLock|ScrollLock|ContextMenu|Dead|Process|Unidentified|F\d+|Audio.*|Media.*|Browser.*|Launch.*)$/; // keys that start nothing
addEventListener('keydown', (e) => {
  if (!covered || game.mode !== 'title' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || ALONE.test(e.key) || e.target.closest?.('.how, #mute, .page-nav-host')) return;
  e.preventDefault(); start(1);
});
function beside() { // the hero is below the title or to the right of it, and above the card or to the right of that
  if (game.mode !== 'title') return;
  const w = innerWidth, h = innerHeight; if (covered) { const feet = 0.5 + FEET / Math.tan((eyes.fov * Math.PI) / 360); camera.setViewOffset(w, h, w > h ? -w * 0.25 : -w * 0.03, h * (feet - (w > h ? 0.9 : 0.86)), w, h); return; } // all of it, down to the feet
  const card = panel.firstElementChild.getBoundingClientRect(), wide = w > h;
  camera.setViewOffset(w, h, wide ? -card.right / 2 : 0, wide ? 0 : h * 0.24, w, h);
}
const WHY = { slap: '被藍白拖打中', stomp: '被一腳踩扁', throw: '被飛來的拖鞋打中', spray: '被殺蟲劑噴倒', zap: '被電蚊拍電到', gun: '被除蟲公司的藥槍轟中', bomb: '被水煙罐熏倒', poke: '被棍子戳中', pat: '被一巴掌拍扁', cup: '沒能掙脫杯子' };
const halt = () => { input.setActive(false); for (const g of guards) g.speed = 0; };
const bought = (done) => { if (done) sound.done(); else sound.reel(); };
const WHAT = { scare: '嚇人', dodge: '閃避', wreck: '搞破壞', net: '咬斷網路', eat: '偷吃', home: '被追著衝回家' };
function finish(by) {
  game.mode = 'over'; halt(); sound.over(); const { fear } = chase;
  setTimeout(() => { hud.show(false); hud.panel(`<div class="card small"><h1>被抓到了</h1><p>第 ${game.day} 天，${WHY[by]}。${fear ? `今天的 ${count(fear)} 驚嚇值沒帶回家，沒了。` : ''}</p><p>${game.total ? `這局帶回 ${count(game.total)}，` : ''}最高紀錄 ${count(purse.best)}</p>${shop()}<button class="go" type="button">再來一次</button></div>`, (p) => { wire(p, bought); p.querySelector('.go').onclick = () => start(1); }); }, 1300);
}
function home() {
  game.mode = 'home'; halt(); sound.win(); const fear = chase.home(); game.total += fear; const record = bring(fear, game.total);
  hud.show(false); const list = Object.entries(chase.haul).filter(([, n]) => n).sort(([, x], [, y]) => y - x).map(([k, n]) => `<span>${WHAT[k]} ${count(n)}</span>`).join('');
  hud.panel(`<div class="card small"><h1>第 ${game.day} 天過關</h1><p class="big">+${count(fear)}<small>驚嚇值</small></p><p class="haul">${list}</p>${game.day > 1 || record ? `<p>這局共 ${count(game.total)}${record ? '，新紀錄' : ''}</p>` : ''}${shop()}<button class="go" type="button">第 ${game.day + 1} 天</button></div>`, (p) => { wire(p, bought); p.querySelector('.go').onclick = () => start(game.day + 1); });
}

// ---------------- events of the chase ----------------
const near = (g) => clamp(1 - Math.hypot(g.at.x - hero.position.x, g.at.z - hero.position.z) / 5, 0, 1);
const jolt = (k) => { eyes.shake = Math.max(eyes.shake, 0.014 * k); };
const hurtBy = ({ before: b, armour, health }) => (armour ? `護甲 −${Math.round(b.armour - armour)}` : b.armour ? `護甲破了，${b.health > health ? `扣血 −${Math.round(b.health - health)}` : '接下來會扣血'}` : `扣血 −${Math.round(b.health - health)}${health <= HERO.low ? '，快沒血了！' : ''}`);
// ---------------- what people call out ----------------
const close = (g) => clamp(1 - Math.hypot(g.at.x - hero.position.x, g.at.z - hero.position.z) / 9, 0, 1), nearest = (fits) => guards.filter(fits).sort((a, b) => close(b) - close(a))[0];
function says(g, mood, chance = 1, wait = 0) { // mood: one of LINES, or what to choose from: that is always heard
  const a = g && actors[guards.indexOf(g)]; if (!a || Math.random() > chance) return;
  const sure = Array.isArray(mood); if (a.next?.sure && !sure) return;
  a.next = { list: sure ? mood : OWN[g.role]?.[mood] ?? LINES[mood], sure, wait };
}
function talk(dt) {
  actors.forEach((a, i) => {
    if (a.line && (a.line.left -= dt) <= 0) a.line = null;
    if (!a.next || (a.next.wait -= dt) > 0) return;
    const { list, sure } = a.next, text = list[Math.floor(Math.random() * list.length)]; a.next = null; if (close(guards[i]) <= 0 || (!sure && actors.filter((o) => o.line).length > (chase.blind > 0 ? 2 : 1))) return;
    a.line = { text, left: 1 + 0.13 * text.length };
  });
}

const RISE = ['', '', '驚動清潔阿姨了！', '有人拿黏蟑紙來了', '連主管都來了！', '除蟲公司來了，全辦公室出動！'];
// Who comes in through the main door: title, name, what they say; and what to know about them, told afterwards
const CARD = {
  cleaner: { title: '新敵人', name: '清潔阿姨', says: '「我什麼蟲沒打過！」', hint: '清潔阿姨：殺蟲劑一次噴一整排，躲桌底也會噴進去，而且嚇不倒' },
  manager: { title: '新敵人', name: '主管', says: '「上班時間哪來的蟑螂！」', hint: '主管：電蚊拍傷害很高，飛著也打得到；嚇到他，電蚊拍會掉' },
  expert: { title: '最終頭目', name: '除蟲公司', says: '「蟑螂？交給專業的。」', hint: '除蟲公司：透視鏡看得穿桌子和隔板，躲著也沒用，跑遠才甩得掉！' },
};
function react(e) {
  const g = guards[e.by], p = hero.position, who = CARD[g?.role]?.name, big = V(p.x, p.y, p.z);
  switch (e.type) {
    case 'curious': sound.curious(); says(g, 'curious', 0.6); tell('curious', '有人起疑了，離開他的視線', 'odd', 2.4); break;
    case 'start': if (caught) break; sound.start(); says(nearest((o) => o.sure), 'found'); hud.say('被發現了！', 'bad'); tell('last', '他們只知道最後看到你的地方', '', 3); break;
    case 'enters': { // the first time of a day the picture goes there
      const a = staff.find((o) => o.guard === g); actors.push(a); scene.add(a.object); a.update(0.001);
      if (e.first) { g.held = true; waits.push({ g, a, left: 6 }); } else { sound.door(); hud.say(`${who}又回來了！`, 'bad', 2); } break;
    }
    case 'turns': sound.start(); says(g, 'again'); hud.say(`${who}要走了又看到你！`, 'bad', 2.2); break;
    case 'exit': if (hero.host?.guard === g) { hero.shed(); hud.say(`${who}走出去了`, 'odd', 1.4); } break;
    case 'left': { const a = actors.pop(); scene.remove(a.object); break; }
    case 'brave': sound.rustle(0.9); says(g, 'brave'); hud.say(`${who}嚇不倒！她要拍了，快跳走`, 'bad', 2.2); break;
    case 'drops': sound.knock('plastic', 0.9); if (g.role === 'expert') { sound.free(); hud.say(`${who}嚇到槍掉了，透視鏡也歪了！${e.fewer ? '少一顆星' : ''}`, 'good', 3); } else hud.say(`${who}嚇到電蚊拍都掉了！`, 'good', 2.4); break;
    case 'tired': says(g, 'tired'); tell('tired', '他的槍沒氣了！趁現在跑遠，或爬到他臉上嚇他', 'good', 3.2); break;
    case 'volley': sound.wind(); guards.filter((o) => o.action?.off).slice(0, 3).forEach((o) => says(o, 'volley', 0.8)); hud.say('拖鞋雨！變紅那一刻閃', 'bad', 1.6); break;
    case 'gnaw': sound.gnaw(e.share); jolt(0.2); fx.burst(chase.chew?.box ? V(chase.chew.box.x + 0.055 * chase.chew.box.nx, 0.012, chase.chew.box.z + 0.055 * chase.chew.box.nz) : big, hero.normal, 0x3f93ff, 2, 0.4); break;
    case 'spat': hud.say('沒咬斷，快回去接著咬', 'odd', 1.6); break;
    case 'offline': {
      const at = V(e.p.x + 0.055 * e.p.nx, 0.02, e.p.z + 0.055 * e.p.nz); sound.offline(); hitch = 0.25; jolt(1.2); for (let i = 0; i < 2; i++) fx.burst(at, hero.normal, i ? 0xffffff : 0x58b7ff, 9, 1.3);
      hud.cheer('全辦公室斷網！', 5, `${e.n} 人停下來　+${count(e.points)}`, true); guards.filter((o) => o.offline > 0 && close(o) > 0).sort((a, b) => close(b) - close(a)).slice(0, 4).forEach((o, i) => says(o, 'offline', 1, 0.5 + 0.6 * i)); break;
    }
    case 'online': sound.online(); says(nearest((o) => !o.staff), 'online', 1, 0.3); hud.say('網路修好了，有人會去看那條線', 'odd', 2); break;
    case 'flare': sound.flare(); jolt(1.5); guards.filter((o) => close(o) > 0).sort((a, b) => close(b) - close(a)).slice(0, 4).forEach((o, i) => says(o, 'blind', 1, 0.35 + 0.45 * i)); hud.say('大家都看不見了，快躲！', 'good', 2.4); break;
    case 'bright': sound.bright(); hud.say('太陽拳充滿了', 'good', 1.4); break;
    case 'up': game.starred = game.time; sound.star(); hud.say(`${'★'.repeat(e.stars)} ${RISE[e.stars]}`, 'bad', 2.2); break;
    case 'kneels': {
      const far = Math.hypot(g.at.x - p.x, g.at.z - p.z); if (far > LURK || !chase.under(chase.hero)) break; // not at this table
      sound.kneel(0.4 + 0.6 * near(g)); jolt(0.5); says(g, 'kneels', 0.9, 0.3); if (g.role !== 'expert') tell('kneels', '他蹲下來找了！別動比較不會被看到，或從另一邊溜走', 'bad', 3.4); break;
    }
    case 'spied': sound.spied(); jolt(1.2); hitch = 0.3; caught = { g, left: 1.1 }; says(g, OWN[g.role]?.spied ?? LINES.spied); hud.say('被找到了！', 'bad', 1.2); if (e.stick) says(g, 'stick', 1, 1.6); break;
    case 'alarmed': says(g, 'alarmed', 0.5); break;
    case 'angry': says(g, cries(e.kind), 1, 0.15); tell('angry', '東西的主人生氣了，他會先追你！', 'bad', 3); break;
    case 'joins': if (chase.wanted.stars > 1) says(g, 'joins', 0.6, 0.9); break;
    case 'found': if (caught) break; sound.start(); says(nearest((o) => o.sure), 'again'); hud.say('又被看到了！', 'bad', 1.2); break;
    case 'lost': if (chase.blind > 0) break; sound.lost(); says(nearest((o) => o.hunting), 'lost', 1, 0.5); hud.say('甩掉了，躲好別動', 'odd'); break;
    case 'down': sound.fewer(); hud.say(e.stars === STARS.top - 1 ? '少一顆星，有人回座位了' : '少一顆星，再躲一下', 'odd', 1.6); break;
    case 'free': sound.free(); says(nearest((o) => o.state === 'back'), 'calm', 0.8, 0.4); hud.say(guards.some((o) => o.staff) ? '通緝解除，抓你的人要走了' : '通緝解除', 'good'); break;
    case 'threat': if (game.time - sensed > 0.08) sound.sense(); sensed = game.time; if (!game.told.has('dodged')) hud.say(touch ? '圈變紅了！按「閃！」，或點想去的方向' : '圈變紅了！按空白鍵閃開', 'bad', 2.4); break;
    case 'dodged': {
      const n = near(g); game.told.add('dodged'); sound.dodged(e.chain, e.late); hitch = HITCH[+e.late]; jolt(0.5 + 0.7 * n); hud.cheer(e.late ? '好險！' : '閃過！', e.chain, `${e.chain > 1 ? `連閃 ${e.chain}　` : ''}+${e.points}`, e.late);
      if (e.chain === 3) tell('chain', '連閃越多、星星越多，做什麼都更值錢；被打到，連閃就歸零', 'good', 2.8);
      break;
    }
    case 'wind': if (e.kind === 'call') { sound.shout(0.4 + 0.6 * near(g)); says(g, 'call'); hud.say('除蟲公司叫大家一起丟！', 'bad', 1.6); break; } sound.wind(); if (e.kind === 'poke') { says(g, 'stick', 0.5); tell('poke', '棍子要戳進來了！變紅就閃，或換張桌子躲', 'bad', 2.8); } else if (e.kind === 'zap') tell('zap', '電蚊拍：圈比較大，飛在空中也會被打到', 'bad', 2.6); else if (e.kind === 'gun') { if (!g.blows) says(g, 'aims', 0.6); tell('gun', '除蟲槍瞄準你了！紅線變粗就閃，連閃三次', 'bad', 2.8); } else if (e.kind !== 'cup') tell('wind', '圈圈會跟著你，變紅那一刻才閃', '', 2.6); else tell('cup', '杯子要蓋下來了，快跑！', 'bad', 1.6); break;
    case 'impact': {
      const n = near(g), P = V(e.p.x, e.p.y, e.p.z); if (e.kind !== 'cup') says(g, e.hit ? 'hit' : 'miss', e.hit ? 0.8 : 0.3, 0.45); (e.kind === 'cup' ? sound.cup : e.kind === 'stomp' ? () => sound.stomp(0.4 + 0.6 * n) : e.kind === 'zap' ? () => sound.zap(0.35 + 0.65 * n) : e.kind === 'gun' ? () => sound.gun(0.45 + 0.55 * n) : e.kind === 'poke' ? () => sound.poke(0.35 + 0.65 * n) : () => sound.slap(0.35 + 0.65 * n))(); jolt(e.hit ? 1 : 0.6 * n);
      const hit = BLOW[e.kind] ? loose.blow(P, e.n, BLOW[e.kind][0], BLOW[e.kind][1] * (e.hit ? 0.6 : 1), e.by) : []; if (hit.some((i) => i.broken && i.breaks)) says(g, 'wrecked', 0.8, 1.1);
      if (!e.hit || e.kind !== 'cup') fx.say(e.hit ? 'hit' : e.kind, P); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; fx.puff(P.clone().addScaledVector(V(e.n.x, e.n.y, e.n.z), 0.01), V(Math.sin(a) * 0.25, 0.06, Math.cos(a) * 0.25), 0.5, 0.07, e.kind === 'gun' ? 0x9cf23c : 0xe9dcc8, 0.45); } if (e.kind === 'gun') fx.burst(P, e.n, 0x9cf23c, 14, 1.3); break;
    }
    case 'hurt': hero.shed(); sound.hurt(); if (e.by === 'zap') for (let i = 0; i < 2; i++) fx.burst(big, hero.normal, i ? 0xffffff : 0xb48cff, 8, 1.5); hud.flash(); rider.armour = plates(e.armour); fx.burst(big, hero.normal, e.before.armour ? 0x3f6b41 : 0xc8472f, 14, 1); jolt(1.4); hud.say(hurtBy(e) + (e.chain > 1 ? `，連閃 ${e.chain} 斷了` : ''), 'bad', 2); break;
    case 'aboard': sound.aboard(); tell('aboard', '抓住他了！爬到他頭上，就能嚇他', 'good', 3.4); break;
    case 'top': sound.fresh(1); hud.cheer('爬上頭頂！', 1, `+${e.points}`); break;
    case 'itch': sound.rustle(0.9); says(g, 'itch', 0.8); if (e.kind === 'shake') tell('shake', '他要甩腳了！往大腿上爬，或跳走', 'bad', 2.6); else tell('itch', '他要拍了！圈圈收完前換個位置', 'bad', 2.6); break;
    case 'swat': {
      const P = V(e.p.x, e.p.y, e.p.z); if (e.kind === 'shake') { sound.rustle(0.7); break; }
      sound.slap(0.6); jolt(0.5); if (!e.hit) fx.say('slap', P); for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; fx.puff(P.clone().addScaledVector(V(e.n.x, e.n.y, e.n.z), 0.02), V(Math.sin(a) * 0.2, Math.cos(a) * 0.2, 0), 0.4, 0.06, 0xe9dcc8, 0.4); } break;
    }
    case 'shaken': hero.shed(1.1, 0.9); sound.out(); jolt(0.8); hud.say('被甩下來了', 'odd', 1.4); break;
    case 'onyou': says(g, 'onyou'); tell('onyou', '旁邊的人看到，跟他說了！他們打下來時跳開，就會打到同事', 'odd', 3.6); break;
    case 'oops': says(guards[e.to], 'ouch', 1, 0.3); says(g, 'sorry', 1, 1.3); fx.say('hit', V(guards[e.to].at.x, p.y, guards[e.to].at.z)); hud.say('打到同事了！', 'good', 1.8); break;
    case 'scream': {
      const n = near(g), at = V(); actors[e.by].top(at); sound.panic(e.n > 1 ? 0.3 + 0.6 * n : 1); sound.dodged(e.n, e.n > 2); says(g, e.n > 1 ? 'echo' : 'scream', e.n > 2 ? 0.5 : 1); jolt(e.n > 1 ? 0.3 + 0.5 * n : 0.8); if (e.n > 1) fx.say('scream', at);
      hud.cheer(e.n > 1 ? '連鎖尖叫！' : '嚇到了！', e.n, `${e.n > 1 ? `${e.n} 人　` : ''}+${count(e.sum)}`, e.n > 2); if (e.n === 1 && e.by === chase.ride?.by) tell('scream', '他嚇壞了，到處亂跑，抓緊！', 'good', 2.4); break;
    }
    case 'caught': sound.cup(); says(g, 'caught', 1, 0.2); hud.say('', '', 0); hero.place(V(chase.cup.p.x, chase.cup.p.y, chase.cup.p.z), chase.cup.n, hero.forward); break;
    case 'tap': sound.tap((chase.cup ?? chase.glue)?.got ?? 1); jolt(0.35); break;
    case 'escape': sound.out(); says(nearest((o) => o.hunting), 'escaped'); fx.flip(e.p, V(0.5, 1.5, 0.3)); fx.say('kick', big); jolt(1); hud.say('掙脫了！快跑', 'good'); break;
    case 'kicked': sound.kick(); says(g, 'kicked', 1, 0.3); hero.spent = 0.1; fx.say('kick', big); jolt(1); for (let i = 0; i < 6; i++) fx.puff(big, V(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5), 0.5, 0.09, 0xffe3a0, 0.5); hud.say('踢退了一個，他們更生氣了', 'good'); break;
    case 'spray': sound.spray(0.4 + 0.6 * near(g)); tell('spray', '殺蟲劑噴一整排：待在霧裡會一直扣血，護甲擋不住', 'bad', 2.6); break;
    case 'bomb': sound.slap(0.3); sound.spray(0.5 + 0.5 * near(g)); tell('bomb', '水煙罐：霧會一直擴大，快離開這一區', 'bad', 2.8); break;
    case 'trap': sound.slap(0.2 + 0.3 * near(g)); fx.puff(V(e.p.x, 0.02, e.p.z), V(0, 0.1, 0), 0.5, 0.2, 0xe9dcc8, 0.4); tell('trap', '黏蟑紙：踩到會被黏住，繞過去', 'odd', 2.6); break;
    case 'glued': sound.glue(); jolt(0.5); hud.say('黏住了！快連打', 'bad', 1.6); break;
    case 'loose': sound.out(); fx.say('kick', big); hud.say('掙脫了！', 'good', 1.2); break;
    case 'dead': hud.say('裝死：別放開', '', 1.4); break;
    case 'feint': sound.lost(); says(nearest((o) => o.hunting), 'feint', 1, 0.6); hud.say(`他們以為你死了，別動${chase.feints ? `（今天還能騙 ${chase.feints} 次）` : ''}`, 'good', 2.6); break;
    case 'bluff': hud.say(chase.perks.feints ? '今天騙過太多次，他們不信了' : '他看著你，裝死沒用', 'bad', 1.4); break;
    case 'cough': sound.cough(e.health <= HERO.low); tell('cough', '毒霧在扣血，快離開！', 'bad', 1.8); break;
    case 'over': says(nearest(() => true), 'hit', 1, 0.5); hud.flash(); jolt(2); rider.armour = 0; finish(e.by); break;
  }
}

// ---------------- the line ----------------
const LIGHT = 0.8, YANK = 2.3; // kg that the line pulls down at most, and how fast, m/s; what is heavier pulls the roach there
const sight = { from: V(), way: V() };
hero.sight = pilot ? pilot.sight : sight; if (touch) hero.tame = inDen; // the room is small: one would be up its walls all the time
hero.lures = (object) => { const i = loose.of.get(object); return !!i && i.mass <= LIGHT; };
hero.tug = ({ object, x, y, z }) => {
  const item = loose.of.get(object), way = hero.centre.clone().sub(item.at); way.y = Math.max(way.y, 0) + 0.3 * way.length();
  loose.push(item, way.normalize(), item.mass * YANK, V(x, y, z)); sound.knock(item.sound, 0.4); tell('tug', '輕的東西會被你拉下來，摔破很大聲', 'good', 2.8); return item.at;
};
function shot(line) { // a new one: it holds, has pulled something down, or has found nothing
  if (versus.on) { sound.shoot(line === hero.line || !hero.missed, line === hero.line); return; }
  const { person } = line, holds = line === hero.line; sound.shoot(holds || !hero.missed, holds);
  if (person) { tell('hook', touch ? '勾住他了！搖桿往旁邊推就繞著他盪，按「放開」就鬆手' : '勾住他了！按住會拉過去，按 A 或 D 就繞著他盪', 'good', 3.2); }
  else if (!holds && hero.missed && !touch) tell('missed', '那裡太遠，射不到。抬頭瞄天花板就能往上盪', 'odd', 2.8);
}

// ---------------- one step ----------------
const moved = V(), before = V(); // m/s that it really gets on in the air: the line may pull it against the ceiling
const info = (lie) => ({ x: hero.position.x, y: hero.position.y, z: hero.position.z, n: (hero.grounded ? hero.hold : hero.normal).clone(), v: hero.grounded ? hero.forward.clone().multiplyScalar(hero.speed).add(hero.drift) : moved.clone(), speed: hero.speed, light: hero.light, hidden: hero.hidden, air: !hero.grounded, fly: hero.flying, dash: hero.grounded && hero.speed > 0.8, swing: !!hero.line, kick: hero.kicking > 0.3, lie, gone: false, home: inDen(hero.position), host: hero.host ? { id: hero.host.guard.id, limb: hero.seat.limb.kind, side: hero.seat.limb.side } : null });
const STILL = { x: 0, y: 0, turn: 0, tilt: 0 }, chosen = V(), ahead = V(), there = V();
function thing() { // in front of the roach, or where one looks, first of all what it has kicked already: the centre of it, or a little above
  let least = 0.5, found = null; const p = hero.centre; camera.getWorldDirection(ahead).setY(0).normalize(); there.copy(hero.forward).setY(0).normalize();
  for (const i of loose.items) {
    if (i.state === 'gone' || i.state === 'moving' || Math.abs(i.at.y - p.y) > i.half.y + 0.25) continue;
    const x = i.at.x - p.x, z = i.at.z - p.z, l = Math.hypot(x, z) || 1, far = Math.max(0.02, l - Math.min(i.half.x, i.half.z)) * (i.hits ? 0.4 : 1), k = Math.max(x * ahead.x + z * ahead.z, x * there.x + z * there.z) / l; if (k < 0.5 || far * (2 - k) >= least) continue;
    least = far * (2 - k); found = i;
  }
  return found && chosen.copy(found.at).setY(found.at.y + 0.35 * found.half.y);
}
function target() { // what a kick goes for: the hand that strikes, a thing, or the nearest shin
  if (versus.on && versus.aim) return versus.aim;
  let d = 1.3, found = null; if (!guards.some((g) => g.action && Math.hypot(g.at.x - hero.position.x, g.at.z - hero.position.z) < d + 0.4) && (found = thing())) return found;
  guards.forEach((g, i) => { const l = Math.hypot(g.at.x - hero.position.x, g.at.z - hero.position.z) - (g.action ? 0.4 : 0); if (l < d && g.stagger <= 0) { d = l; found = g.action && !['throw', 'trap', 'bomb', 'stomp'].includes(g.action.kind) ? chosen.copy(actors[i].held) : chosen.set(g.at.x, clamp(hero.position.y, 0.3, 1.3), g.at.z); } });
  return found;
}
function move(dt, c, meal) {
  const push = Math.min(1, Math.hypot(c.x, c.y)), pace = c.pace ?? (push < 0.55 ? PACE.walk * Math.max(0.35, push / 0.55) : c.dash && !hero.host ? PACE.dash * hero.sprint : PACE.run) * (hero.on === 'wall' ? 0.85 : 1), was = hero.grounded, fall = hero.velocity.y;
  bodies.update(versus.on ? versus.bodies : actors, meals, hero.position);
  const kicks = hero.kicking > KICK.aim, rush = was ? there.copy(hero.forward).multiplyScalar(hero.speed).clone() : hero.velocity.clone();
  hero.turn(eyes.steer(dt, c.turn, c.tilt, hero)); hero.led = eyes.led; if (!pilot) { eyes.sight(sight); if (versus.on) versus.sight(sight); }
  hero.step(dt, push > 0.08 ? { ahead: c.y, side: c.x, pace: pace / push, ...act(c) } : act(c)); barge(dt, kicks, rush);
  if (versus.on) versus.rushed(); if (meal) hero.attend(meal, dt);
  const line = hero.line ?? hero.flick; if (line !== aloft.line) { if (line) shot(line); else sound.reel(); aloft.line = line; }
  if (hero.arrived) tell('top', touch ? '到頂了，線會收回：按住「跳」可以飛' : '到頂了，線會收回：按住空白鍵可以飛', '', 2.6);
  aloft.slung = !!hero.line || (aloft.slung && !hero.grounded && !hero.flying && hero.kicking < 0);
  if (hero.grounded && !was && aloft.time > 0.2) sound.land(clamp(-fall / 4, 0.15, 1));
  aloft.time = hero.grounded ? 0 : aloft.time + dt;
  state = { on: hero.prone ? 'wall' : hero.on, speed: hero.grounded ? hero.speed : hero.line ? 0 : Math.hypot(hero.velocity.x, hero.velocity.z), turn: hero.turning, rise: hero.grounded ? 0 : hero.velocity.y, fly: hero.flying, kick: hero.kicking >= 0, eat: !!meal && hero.grounded, line: hero.line?.pivot ?? null, glide: aloft.slung && !hero.line };
}
// The roach against what stands about: a kick, a dash into it, or a hard landing. kicks, rush: its kick and velocity before this step
const BLOW = { slap: [0.15, 1.7], throw: [0.14, 1.9], stomp: [0.16, 1.5], zap: [0.18, 1.3], gun: [0.2, 2.2], poke: [0.1, 1.1] }, FORCE = { kick: 1.7, dash: 0.55, fly: 0.36, again: 0.35 }; // m round where it comes down and kg m/s; the same for the roach, s between two
const bills = []; let bumped = 0, hush = 0; // bills: what has just been broken, { p, text, left }
function barge(dt, kicks, rush) {
  bumped -= dt; const speed = rush.length(); if (game.mode !== 'play' || hero.host || bumped > 0 || (!kicks && speed < (hero.grounded && !aloft.time ? 0.8 : 1.9))) return;
  const item = loose.ram(hero.position, rush.divideScalar(speed || 1), kicks ? FORCE.kick : aloft.time ? FORCE.fly * speed : FORCE.dash, !kicks); if (!item) return;
  bumped = FORCE.again; const p = hero.position;
  if (!kicks) { sound.knock(item.sound, 0.5); return; }
  sound.kick(); sound.knock(item.sound, 0.8); fx.say('kick', p); jolt(0.7); for (let i = 0; i < 4; i++) fx.puff(p, V(Math.random() - 0.5, Math.random() * 0.4, Math.random() - 0.5), 0.4, 0.07, 0xffe3a0, 0.45);
  // Back a little, so that it stands before it and can kick again; through what is light
  hero.kicking = -1; if (item.mass > 0.8) hero.velocity.set(-0.4 * rush.x, 0.45, -0.4 * rush.z); else hero.velocity.copy(rush).multiplyScalar(0.9).setY(0.2);
}
// What falls makes a noise, and sometimes that is the end of it
function clutter(dt) {
  hush -= dt; for (const o of bills) o.left -= dt; while (bills[0]?.left <= 0) bills.shift();
  for (const g of guards) if (g.speed > 0.3) for (const i of loose.moved) { // feet
    const x = i.at.x - g.at.x, z = i.at.z - g.at.z, l = Math.hypot(x, z); if (i.state !== 'set' || i.rock > 0 || i.at.y > 0.4 || l > 0.15 + Math.min(i.half.x, i.half.z) || l < 1e-3) continue;
    loose.push(i, V(x / l, 0.1, z / l), Math.min(2, 0.9 * i.mass), i.at, g.id);
  }
  for (const { type, item, p, v, speed = 0 } of loose.step(dt, hero.position)) {
    const n = clamp(1 - p.distanceTo(hero.position) / 6, 0, 1), mine = item.by < 0, loud = item.sound === 'soft' ? 0.3 : 1;
    if (type === 'rock') { sound.knock(item.sound, 0.4 * n); if (mine) tell('rock', '太重了，再踢幾下就會倒', '', 2.2); }
    if (type === 'off' && hero.line && hero.line.pivot?.distanceTo(p) < item.half.length() + 0.03) hero.letGo();
    if (type === 'bump') { sound.knock(item.sound, n * clamp(0.15 + speed / 3, 0, 1)); if (mine && speed > 0.9) chase.clatter(p, NOISE.knock * loud); if (speed > 1.6 && item.mass > 1 && loud === 1) { fx.say('bang', p); jolt(0.6 * n); } }
    if (type === 'break') {
      stock.wreck(item, v); sound.smash(item.sound, 0.3 + 0.7 * n); fx.say('smash', p); jolt(0.5 * n);
      const price = PRICE[item.kind] ?? 0, owner = item.owner ?? null; if (game.mode !== 'play') continue;
      const points = chase.wreck({ p, price, owner, yours: mine, kind: item.kind }); game.loss += price; game.bill += price; bills.push({ p, text: `${price ? `−${money(price)}　` : ''}+${points}`, left: 1.8 });
      const cross = owner !== null && !game.told.has('angry'); // that hint comes first
      if (!cross && game.told.has('smash')) tell('bill', '越貴的東西驚嚇值越多，太貴的會加通緝', '', 3.2);
      if (mine) { chase.clatter(p, NOISE.smash); if (!cross) tell('smash', '摔破會很大聲，附近的人會過去看；也可以拿來引開他們', '', 3.6); if (hush <= 0) { hush = 4; says(guards.filter((g) => !g.hunting && g.id !== owner && Math.hypot(g.at.x - p.x, g.at.z - p.z) < NOISE.smash).sort((a, b) => close(b) - close(a))[0], 'clatter', 0.8, 0.5); } }
    }
  }
  stock.show(loose); stock.step(dt);
}
const act = (c) => ({ jump: c.jump, fly: c.fly, line: c.line, kick: c.kick, aim: c.kick || hero.kicking >= 0 || hero.delay > 0 ? target() : null, tilt: eyes.pitch });
// Food does not wait for ever, and what is gone turns up elsewhere
function restock(dt) {
  const p = hero.position;
  for (const f of meals) {
    if (f.left > 0) { f.life -= dt; if (p.distanceTo(f) < FRESH.near) f.life = Math.max(f.life, FRESH.last); if (f.life <= 0) f.left = 0; if (f.left <= 0) f.wait = span(FRESH.gap); continue; }
    f.wait ??= span(FRESH.gap); if ((f.wait -= dt) > 0) continue;
    const [place] = larder(world, Math.random, 1, guards, Math.random() < game.across, [p, ...meals.filter((o) => o.left > 0)]); if (!place) { f.wait = 1; continue; }
    fx.offer(place, f); f.life = span(FRESH.stay); f.wait = undefined;
    const d = p.distanceTo(f); if (d < 3.5) { sound.fresh(1 - d / 4); tell('fresh', '有新的食物出現了！放太久會不見', 'good', 2.6); }
  }
}
// The great light. Everything holds its breath while the roach turns to the camera and gathers it
function call() {
  if (ray >= 0 || chase.stun > 0 || chase.over) return;
  if (chase.cup) hud.say('杯子裡施展不開', 'odd', 1.2); else if (!chase.bright) hud.say(versus.on ? `太陽拳 ${Math.floor(100 * chase.sun)}%，閃過攻擊會加快` : `太陽拳還要 ${Math.ceil((1 - chase.sun) * SUN.wait)} 秒`, 'odd', 1.1);
  else { ray = 0; hero.velocity.multiplyScalar(0.3); sound.gather(RAY.go); }
}
let scanned = 0; // s until the goggles of the exterminator beep again
function play(dt, c) {
  if (c.sun) call();
  if (ray >= 0) {
    const was = ray; ray += dt; if (ray < RAY.go) return false;
    if (was < RAY.go) { chase.flare(); after = 0; }
    if (ray > RAY.go + RAY.hold) ray = -1; else c = { ...STILL, turn: c.turn, tilt: c.tilt };
  }
  if (versus.on) { fight(dt, c); return false; }
  game.time += dt; restock(dt);
  if (!game.done && open()) { game.done = true; game.full = 1.2; }
  const eye = chase.pierced; if (!eye) scanned = 0; else if (eye.gauge < 1 && (scanned -= dt) <= 0) { scanned = 0.42 - 0.2 * eye.gauge; sound.scan(eye.gauge); tell('scan', '被透視眼掃到了！躲著沒用，快跑遠一點', 'bad', 3); }
  if (game.full > 0 && (game.full -= dt) <= 0) hud.say('夠本了！衝回家才算數，或留下來繼續拚', 'good', 3.2);
  const stuck = chase.stun > 0 || chase.cup || chase.glue, lie = c.lie && !stuck, p = hero.position;
  if ((chase.cup || chase.glue) && (c.jump || c.kick)) chase.tap();
  let bites = chase.chew && !c.jump && !c.tap && !c.kick && Math.hypot(c.x, c.y) < 0.25; if (bites) c = { ...STILL, turn: c.turn, tilt: c.tilt }; // the teeth are in it: not even to food
  const idle = hero.grounded && !stuck && !lie && (Math.hypot(c.x, c.y) < 0.25 || (touch && hero.speed < 0.1)) && !c.jump, meal = idle ? meals.find((f) => f.left > 0 && p.y > f.y - 0.015 && p.distanceTo(f) < 0.062) : null;
  wary = chase.threat ? WARY : wary - dt; if (!chase.threat && wary > 0 && hero.line && c.jump) c = { ...c, jump: false }; // meant to dodge, a little late: does not let go of the line
  if (chase.threat && (c.jump || c.tap)) { sidestep(c); c = { ...c, jump: false, tap: null }; }
  if (!c.fly) leapt = false; else if (leapt) c = { ...c, fly: false }; // held down since then, it does not take off
  if (c.kick && chase.scary) { chase.boo(); c = { ...c, kick: false }; } else if (c.kick && chase.box) { bites = chase.gnaw(); if (pilot) pilot.stop(); c = { ...STILL, turn: c.turn, tilt: c.tilt }; }
  if (c.tap) c = { ...c, tap: pick(c.tap) };
  if (pilot && !bites) c = pilot.steer(dt, c, { meals, meal, stuck, calm: chase.wanted.state === 'calm' }); if (pilot?.lost) hud.say(pilot.lost === 'far' ? '太遠了，走近一點再點' : '那裡過不去，點別的地方試試', 'odd', 1.4);
  before.copy(hero.centre); move(dt, stuck || lie ? { ...STILL, turn: c.turn, tilt: c.tilt } : c, meal); moved.subVectors(hero.centre, before).divideScalar(Math.max(dt, 1e-3));
  if (meal) {
    const was = meal.left; meal.left -= dt / 1.5; if (Math.floor(was * 6) !== Math.floor(meal.left * 6)) { sound.bite(); fx.burst(V(meal.x, meal.y + 0.01, meal.z), hero.normal, 0xd9964a, 3, 0.35); }
    if (meal.left <= 0) { const { points, healed } = chase.eat(); game.eaten++; sound.done(); hud.say(`+${points}${healed >= 0.5 ? `　補血 +${Math.round(healed)}` : ''}`, 'good', 1.5); }
  } else if (hero.grounded && meals.some((f) => f.left > 0 && p.y > f.y - 0.015 && p.distanceTo(f) < 0.1)) tell('eat', touch ? '放開手就會自己吃' : '停下來就會開始吃', '', 2.4);
  if (hero.grounded && !hero.host && chase.wanted.state === 'calm' && guards.some((g) => Math.hypot(g.at.x - p.x, g.at.z - p.z) < 0.5)) tell('climb', '跳向他的腿，爬到頭上可以嚇他', '', 3);
  if (touch && game.time > 4) tell('tap', '點哪裡就去哪裡，也可以點食物', 'good', 3.6);
  if (hero.prone) tell('under', touch ? '自動趴低鑽過去；想上去就點隔板上面' : '自動趴低鑽過去；想往上爬就跳向隔板', '', 3);
  if (chase.bright && chase.wanted.stars > 1 && chase.wanted.state === 'hunted' && game.time - game.starred > 2) tell('sun', touch ? '甩不掉？按「太陽拳」閃瞎所有人' : '甩不掉？按 Q 放太陽拳，閃瞎所有人', 'good', 3);
  if (hero.grounded && meals.some((f) => f.left > 0 && f.y > p.y + 0.3 && Math.hypot(f.x - p.x, f.z - p.z) < 0.9)) tell('above', touch ? '食物在桌上：點食物或它的標籤，會自己飛上去' : '食物在桌上：跳向隔板就會往上爬，或按住空白鍵飛上去', '', 4);
  for (const e of chase.step(dt, info(lie))) react(e);
  clutter(dt); if (hero.grounded && !hero.host && p.y > 0.6 && thing()) tell('kick', touch ? '桌上的東西可以踢：按「踢」' : '桌上的東西可以踢：按右鍵或 K', '', 2.6);
  if (astray(p)) put(NEST.x, NEST.z + 0.2, Math.PI);
  lull -= dt; if (waits[0]?.g.going) Object.assign(waits.shift().g, { held: false, came: false }); // thought better of it
  if (waits.length && lull < 0 && ((waits[0].left -= dt) < 0 || !chase.threat) && !stuck && !chase.chew && ray < 0 && game.mode === 'play') raise(waits.shift());
  if (hero.grounded && chase.net.wait <= 0 && BOXES.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 1.2)) tell('net', touch ? '牆邊有網路線！走過去按「咬！」，全辦公室會停下來' : '牆邊有網路線！走過去按右鍵咬斷，全辦公室會停下來', 'good', 3.4);
  const inside = inDen(p); if (inside && chase.wanted.state !== 'calm') tell('den', '躲在家裡，沒人看得到你', 'good', 2.4);
  if (game.mode === 'play' && inside && p.z > NEST.z + 0.14 && open()) home();
  return lie;
}
// The same in the duel
function fight(dt, c) {
  game.time += dt; const tied = !!chase.glue, still = tied || chase.stun > 0 || (chase.phase !== 'fight' && chase.phase !== 'hunt');
  if (c.lock) versus.toggle(); if (c.tap) c = { ...c, tap: versus.touched(c.tap) };
  if (tied && (c.jump || c.kick)) chase.tap();
  wary = chase.threat ? WARY : wary - dt; if (!chase.threat && wary > 0 && hero.line && c.jump) c = { ...c, jump: false };
  if (chase.threat && !tied && (c.jump || c.tap)) { sidestep(c.tap ? c : versus.about(c)); c = { ...c, jump: false, tap: null }; }
  if (!c.fly) leapt = false; else if (leapt) c = { ...c, fly: false };
  if (pilot) { c = pilot.steer(dt, c, { meals, meal: null, stuck: still, calm: false }); if (pilot.lost) hud.say(pilot.lost === 'far' ? '太遠了，走近一點再點' : '那裡過不去，點別的地方試試', 'odd', 1.4); }
  c = still ? { ...STILL, turn: c.turn, tilt: c.tilt } : c; c = versus.steer(c, moved);
  before.copy(hero.centre); move(dt, c, null); moved.subVectors(hero.centre, before).divideScalar(Math.max(dt, 1e-3));
  versus.step(dt, moved); clutter(dt); if (astray(hero.position) || inDen(hero.position)) put(NEST.x, NEST.z - 0.16, Math.PI);
}
// On a touch screen: food that is tapped, itself or its label, stands for the place it is at
const BITE = 40, spotted = V(), hit = {}; // px
function pick({ x, y }) {
  const px = ((x + 1) / 2) * innerWidth, py = ((1 - y) / 2) * innerHeight; let least = BITE, place = hud.touches(px, py);
  if (!place) for (const f of meals) if (f.left > 0) { spotted.set(f.x, f.y + 0.01, f.z).project(camera); const l = Math.hypot(((spotted.x + 1) / 2) * innerWidth - px, ((1 - spotted.y) / 2) * innerHeight - py); if (spotted.z < 1 && l < least && hero.position.distanceTo(f) < 4) { least = l; place = f; } }
  return { x, y, place };
}
// Out of a red ring: where the stick or the finger points, or else to the side with more room
let leapt = false, wary = 0; const WARY = 0.4; // s after a blow
function sidestep(c) {
  const { p: blow } = chase.threat, { look, position: p } = hero, by = chase.dodge(), g = by.at ? by : guards[by.by]; let { x, y } = c;
  if (c.tap) { spotted.copy(p).project(camera); x = (c.tap.x - spotted.x) * camera.aspect; y = c.tap.y - spotted.y; }
  const d = there.set(look.x * y - look.z * x, 0, look.z * y + look.x * x);
  if (d.length() < (c.tap ? 0.02 : 0.2)) d.set(p.x - blow.x, 0, p.z - blow.z);
  if (d.length() < 0.02) { d.set(p.z - g.at.z, 0, g.at.x - p.x).normalize(); const room = (k) => (world.raycast(p.x, p.y + 0.02, p.z, k * d.x, 0, k * d.z, 0.4, hit) ? hit.t : 0.4); if (room(-1) > room(1) + 0.02) d.negate(); }
  d.normalize(); hero.dodge(d.x, d.z); if (pilot && !hero.line) pilot.stop(); leapt = true; eyes.idle = -0.8; sound.dart();
  for (let i = 0; i < 6; i++) fx.puff(V(p.x, p.y + 0.01 + 0.006 * i, p.z), V(-d.x * 0.3 * Math.random(), 0.05, -d.z * 0.3 * Math.random()), 0.45, 0.06, 0xf4f8ff, 0.5);
}
// Under a table, while they look for it: how close it is to being found, 0..1. Its heart beats, it gets dark around it, and the
// view turns to the face that comes down. caught: who has just found it there, and s for which it cannot look away
const LURK = 2.4, gazing = V(); let dread = 0, caught = null; // m
function lurk(dt) {
  const p = hero.position, here = live() && !chase.over && !hero.host && !inDen(p) && chase.under(info(false)); let goal = 0, who = null, most = 0.3;
  if (here) for (const g of guards) {
    const d = Math.hypot(g.at.x - p.x, g.at.z - p.z); if (d > LURK || g.blind > 0 || (!g.hunting && g.state !== 'suspect')) continue;
    const k = (1 - d / LURK) * 0.5 + 0.3 * g.crouch + 0.4 * Math.min(1, g.gauge) * g.crouch; goal = Math.max(goal, k); if (g.crouch > 0.3 && k > most) { most = k; who = g; }
  }
  if (caught && ((caught.left -= dt) < 0 || !live())) caught = null;
  dread = damp(dread, clamp(goal, 0, 1), goal > dread ? 3 : 1.6, dt); who = caught?.g ?? (touch && chase.wanted.state !== 'hunted' ? who : null);
  eyes.met = !!caught; eyes.stare = who ? gazing.copy(actors[guards.indexOf(who)].eye) : null;
}
// ---------------- somebody comes in ----------------
// The picture goes to the main door and everything else nearly stands still: they walk in, then a close-up and a card with the
// name, and they show what they can do. Then a tap, the space bar or Enter ends it; not before, as the one who plays
// was busy with those just now. waits: who stands in the corridor until it suits, { g, a, left }; show: who is in the picture, { g, a, t, role }
const SHOW = { walk: 1.7, name: 1.8, act: 3.1, rest: 5.3, whole: 6, skip: 3.3, again: 1.9 }, CUT = { from: V(-1.75, 0.5, 3.75), face: V(0.34, -0.1, -1), far: [1.02, 0.92], back: [1.5, 1.75], fov: [50, 40] }; let waits = [], lull = 0, show = null, sensed = 0, gentler = 0; // s; again: where skip is with somebody it knows; lull: until the next of them may; gentler: so long time still goes a little slower afterwards
// What they show, seen from a little further away: a blow of theirs at a place so far ahead, to their right and so high, m; wind: s
const ACT = { cleaner: { kind: 'spray', wind: 0.9, ahead: 0.8, aside: 0.2, high: 1.02 }, manager: { kind: 'zap', wind: 1.05, ahead: 0.62, aside: 0.12, high: 1.2 }, expert: { kind: 'gun', wind: 0.75, ahead: 1.6, aside: 0.16, high: 1.62, shots: 3, gap: 0.45 } }, known = new Set();
const lens = V(), onto = V(), aimed = V();
function raise({ g, a }) { g.held = false; show = { g, a, t: 0, role: g.role, named: false, skip: false, from: known.has(g.role) ? SHOW.again : SHOW.skip, told: false, hits: 0 }; known.add(g.role); hud.intro({ role: g.role, ...CARD[g.role] }); sound.door(); aimed.copy(a.eye); }
function boast(kind, p) {
  if (kind === 'spray') { sound.spray(1); return; }
  const up = { x: 0, y: 1, z: 0 }; jolt(1.4); sound[kind](1);
  for (let i = 0; i < 3; i++) fx.burst(p, up, kind === 'gun' ? 0x9cf23c : i ? 0xffffff : 0xb98cff, 8, 1.2);
  if (kind === 'gun') for (let i = 0; i < 4; i++) fx.puff(V(p.x, p.y, p.z), V(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5), 0.9, 0.3, 0x93d845, 0.45);
}
function perform(dt, now) {
  const { g, a } = show; show.t += dt; const { t } = show; input.read(dt); chase.usher(g, dt); if (t > 0.9) g.facing = camera.position;
  if (!show.named && t > SHOW.name) { show.named = true; hud.named(); sound.named(g.role === 'expert'); jolt(1); }
  if (!show.told && t > show.from) { show.told = true; hud.skips(touch ? '點一下繼續' : '按空白鍵繼續'); }
  const act = ACT[g.role], s = t - SHOW.act;
  if (s > 0 && t < SHOW.rest && !show.over) {
    if (!g.action) { sound.wind(); g.action = { kind: act.kind, wind: act.wind, t: 0, n: { x: 0, y: 1, z: 0 }, p: { x: g.at.x + Math.sin(g.yaw) * act.ahead - Math.cos(g.yaw) * act.aside, y: act.high, z: g.at.z + Math.cos(g.yaw) * act.ahead + Math.sin(g.yaw) * act.aside }, locked: true, low: false }; }
    const { action } = g, shots = act.shots ?? 1, shot = clamp(Math.ceil((s - act.wind - 0.16) / (act.gap ?? 1)), 0, shots - 1), since = s - act.wind - shot * (act.gap ?? 0), lands = act.kind === 'spray' ? since > -0.4 * act.wind : since > 0;
    action.t = act.wind + since; action.done = lands && act.kind !== 'spray';
    if (lands && show.hits === shot) { show.hits++; boast(act.kind, action.p); }
    show.over = action.done && shot === shots - 1 && since > 0.35;
  } else g.action = null;
  stir(dt * 0.03, dt); draw(dt * 0.03, false, now); fx.step(dt * 0.97, now / 1000, camera);
  if (g.action?.kind === 'spray' && show.hits && Math.floor(t * 36) !== Math.floor((t - dt) * 36)) { const from = fx.can.position, r = () => Math.random() - 0.5; fx.puff(V(from.x, from.y + 0.1, from.z), V(Math.sin(g.yaw) * 0.9 - Math.cos(g.yaw) * 0.5 + r(), 0.35 + r() * 0.5, Math.cos(g.yaw) * 0.9 + Math.sin(g.yaw) * 0.5 + r()), 0.9, 0.32, 0x9ed95c, 0.42); } // a real cloud of it
  const k = smoothstep(t, SHOW.walk * 0.55, SHOW.walk + 0.35), tall = camera.aspect < 1, creep = 0.03 * (t - SHOW.walk), away = CUT.far[+!tall] + (CUT.back[+!tall] - CUT.far[+!tall]) * smoothstep(t, SHOW.act - 0.25, SHOW.act + 0.35) - creep * k; aimed.lerp(a.eye, 1 - Math.exp(-14 * dt));
  lens.copy(aimed).addScaledVector(CUT.face, away); camera.position.lerpVectors(CUT.from, lens, k); onto.copy(aimed); onto.y += lerp(-0.25, (tall ? 0.076 : 0.108) * away, k); // room for the name above the head
  camera.position.y += Math.sin(now / 90) * 0.004 * (1 - k); camera.up.copy(UP); camera.lookAt(onto); camera.fov = lerp(...CUT.fov, k) * (tall ? 1.15 : 1); camera.updateProjectionMatrix();
  sound.move(dt, { air: 0, speed: 0, flying: false, wings: 1, walking: false });
  if (t < SHOW.whole && !show.skip) return;
  while (g.coming) chase.usher(g, 0.05); // skipped: is inside already
  g.facing = g.action = null; show = null; hud.intro(null); eyes.resize(camera.aspect); gentler = 0.8; lull = 6; tell(`meet-${g.role}`, CARD[g.role].hint, 'bad', 4.2);
}
for (const type of ['pointerdown', 'keydown']) addEventListener(type, (e) => { if (show && show.t > show.from && !e.repeat && (type === 'pointerdown' || /^(Space|Enter)$/.test(e.code))) show.skip = true; });

const open = () => chase.fear >= game.need; // also while they are after it: the last dash home

// ---------------- picture ----------------
const ndc = V(), palm = V(), way = V(), X = V(), M = new THREE.Matrix4(), face = new THREE.Quaternion();
function follow(dt, now) {
  if (game.mode === 'title' && covered) eyes.update(dt, hero, { orbit: Math.PI + 0.42 + 0.16 * Math.sin(now / 3600), pitch: -0.04, distance: 0.094 }); // it stands there in the wind
  else if (game.mode === 'title') eyes.update(dt, hero, { orbit: Math.PI - 0.4 + 0.35 * Math.sin(now / 4000), pitch: 0.06, distance: 0.24 }); // its face, with the aisle behind it
  else if (ray >= 0) { const k = smoothstep(ray, 0, 0.3) * (1 - smoothstep(ray, RAY.go, RAY.go + RAY.hold)); eyes.update(dt, hero, { cup: true, distance: 0.3 - 0.17 * k, pitch: eyes.pitch + (0.06 - eyes.pitch) * k }); }
  else if (versus.on && chase.phase === 'done') eyes.update(dt, hero, { orbit: Math.PI - 0.5 + 0.3 * Math.sin(now / 3000), pitch: 0.1, distance: 0.2 });
  else eyes.update(dt, hero, { cup: !versus.on && !!(chase.cup ?? chase.glue) });
  camera.getWorldDirection(way); if (Math.hypot(way.x, way.z) > 0.25) view.yaw = Math.atan2(-way.x, -way.z);
  if (Math.hypot(hero.forward.x, hero.forward.z) > 0.25) view.hero = Math.atan2(hero.forward.x, hero.forward.z);
  if (game.mode !== 'title' && camera.view) camera.clearViewOffset();
}

// The people move before the roach is drawn: it may sit on one of them
let inHand = false, can = false, turn = 0; const DISTANT = 5; // m, from which on a phone moves them in every other frame only
const rattling = () => (chase.over ? 0 : (chase.cup ?? chase.glue)?.shake ?? 0);
function stir(dt, real = dt) { // real: for who is in the picture, see perform()
  const { cup } = chase, rattle = rattling(), pass = ray > 0 && ray < RAY.go ? dt * 0.05 : dt; inHand = can = false; turn ^= 1; fx.shoot(null);
  actors.forEach((a, i) => {
    const g = guards[i]; a.object.visible = !g.gone; if (g.gone) return;
    const f = a.phase, owed = a.owed ?? 0; if (touch && (i + turn) % 2 && !owed && !g.hunting && !g.action && Math.hypot(g.at.x - hero.position.x, g.at.z - hero.position.z) > DISTANT) { a.owed = pass; return; }
    a.owed = 0; const p = a.update(a === show?.a ? real : pass + owed, cup?.by === g.id ? { p: cup.p, shake: rattle } : null); fx.mark(a, g, camera, !!show);
    if (g.speed > 0.3 && Math.floor(f * 2) !== Math.floor(a.phase * 2)) { const n = near(g); sound.step(n * n * 0.8); if (n > 0.8 && !hero.host) jolt((n - 0.8) * 1.2); }
    if (a.tool === 'cup' && !cup) { inHand = true; fx.cup.position.copy(p); fx.cup.position.y -= 0.1; fx.cup.rotation.set(0, 0, 0); }
    if (a.tool === 'gun') { const k = g.action; if (k?.kind === 'gun') fx.shoot(a.muzzle, a.blow.at, k.wind - k.t, k.locked, k.over); else if (g.tired > 0 && Math.floor(a.time * 2.387) !== Math.floor((a.time - pass) * 2.387)) sound.pump(0.3 + 0.7 * near(g)); }
    if (a.tool === 'can') { can = true; fx.can.position.copy(p); fx.can.quaternion.copy(a.grip); const k = g.action; if (k?.kind === 'spray' && k.t > k.wind * 0.6) { const d = V(k.p.x, k.p.y, k.p.z).sub(p), l = d.length(); fx.puff(p.clone().addScaledVector(d, 0.08 / l), d.multiplyScalar(3 / l), 0.45, 0.16, 0xcfe9a8, 0.35); } }
  });
  hero.carried(dt); if (hero.scraped) { sound.rustle(0.8); hud.say('被蹭掉了', 'odd', 1.2); }
}

function draw(dt, lie, now) {
  const t = now / 1000, { cup } = chase, rattle = rattling();
  X.crossVectors(hero.normal, hero.forward);
  rider.object.position.copy(hero.position); rider.object.quaternion.copy(face.setFromRotationMatrix(M.makeBasis(X, hero.normal, hero.forward)));
  const posing = ray >= 0 ? smoothstep(ray, 0, 0.14) : 0, freeze = posing && ray < RAY.go; after += dt;
  if (posing) { // upright, whatever it clings to, and with the face to the camera
    const { hold } = hero, d = way.subVectors(camera.position, hero.position).setY(0).normalize(), off = hero.on === 'wall' ? posing : 0; X.crossVectors(UP, d); rider.object.quaternion.slerp(face.setFromRotationMatrix(M.makeBasis(X, UP, d)), posing);
    rider.object.position.addScaledVector(hold, off * (0.016 + 0.04 * Math.max(0, -hold.y))).addScaledVector(UP, off * -0.027 * (1 - Math.abs(hold.y)));
  }
  const poster = covered && game.mode === 'title'; if (poster) BREEZE.crossVectors(UP, hero.forward).multiplyScalar(0.018 + 0.018 * Math.sin(t * 1.3)).addScaledVector(hero.forward, -0.012);
  if (rattle) { const s = rattle * 0.006; rider.object.position.x += Math.sin(t * 60) * s; rider.object.position.z += Math.cos(t * 47) * s; }
  if (versus.on) rider.armour = versus.worn;
  rider.update(dt, versus.on && !posing ? versus.pose(state) : { ...state, dead: lie, hit: chase.stun > 0 || !!chase.over, speed: cup ? 0 : chase.glue ? 0.5 * rattle : state.speed, ...(posing ? { on: hero.prone ? 'wall' : hero.on === 'floor' ? 'floor' : 'air', speed: 0, turn: 0, rise: 0, kick: false, line: null, look: [0, 0], sun: hero.prone ? null : ray < RAY.gather ? 'sunGather' : 'sun', glow: smoothstep(ray, 0.1, RAY.go) } : null), ...(poster ? { look: [0.3, 0.08], glow: 0.35, wind: BREEZE } : null) });
  rider.fade.value = posing ? 1 : smoothstep(rider.bones.head.getWorldPosition(palm).distanceTo(camera.position), 0.014, 0.034); // not in the way of the view
  const bright = Math.exp(-3.2 * after); const [room, lamp] = poster ? LIGHTS.cover : LIGHTS.play; sun.intensity = lamp; renderer.toneMappingExposure = after < 2 ? 1 + (gentle ? 0.4 : 2.4) * bright : room; hud.glare(Math.max(posing * (freeze ? 0.6 : 0), 0.75 * (1 - tempo), 0.85 * dread), after < 1.2 ? (gentle ? 0.45 : 1) * (1 - smoothstep(after, 0.1, 1.1)) : 0);
  rider.bones.head.getWorldPosition(palm); fx.flare(palm, freeze ? clamp((ray - 0.25) / (RAY.go - 0.25), 0, 1) : after < 0.7 ? 1 : 0, after < 0.7 ? after / 0.7 : 0, t, camera);
  rider.object.visible = !(chase.safe > 0 && chase.stun <= 0 && !cup && Math.sin(t * 38) > 0.35);
  if (cup) { fx.cup.visible = true; fx.cup.position.set(cup.p.x, cup.p.y, cup.p.z); fx.cup.quaternion.setFromUnitVectors(V(0, 1, 0), V(cup.n.x, cup.n.y, cup.n.z)); fx.cup.position.x += Math.sin(t * 60) * 0.006 * rattle; } else if (!fx.cupFlying) fx.cup.visible = inHand;
  fx.can.visible = can;
  fx.line(dt, hero.line ?? hero.flick, rider, camera.position); aiming(); fx.aim(goal, goal?.person ? 'person' : goal?.object && hero.lures(goal.object) ? 'thing' : 'wall');
  if (hero.line?.age < DART && game.mode === 'play') { rider.waist(0, palm); fx.puff(palm, way.subVectors(palm, hero.line.pivot).setLength(0.5).add(X.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.25)), 0.35, 0.045, 0xf4f8ff, 0.4); } // the burst that throws it after the line
  if (versus.on) versus.draw(dt, now);
  fx.shadows(hero, actors, versus.on ? versus.foe.crawler : null, versus.locked); fx.litter(loose.moved); fx.targets(versus.on ? chase.list : show ? [] : guards, camera.position); fx.area(chase.wanted, t); fx.clouds(chase.clouds, t); fx.traps(chase.traps); fx.home(NEST, open()); net.show(chase.net, t); fx.step(dt, t, camera);
}

const BREEZE = V(); // on the cover, through the cloak
const DART = 0.2; let goal = null; // s of that burst; where a line would stick now
function aiming() {
  if (pilot) { goal = game.mode === 'play' && (pilot.walks || pilot.shown > 0.6) ? pilot.mark : null; return; }
  const can = game.mode === 'play' && ray < 0 && !chase.cup && !chase.glue && !chase.stun; eyes.sight(sight); if (versus.on && versus.sight(sight)) { goal = null; hud.sight(null); return; }
  goal = can && !hero.line ? hero.seek(eyes.pitch) : null; hud.sight(can ? eyes.mark : null, !!goal);
}

const live = () => game.mode === 'play', SIGNS = 5; // how many get an arrow: those about to strike, then the closest
const top = V(), DOOR = { x: NEST.x, y: -0.09, z: 2.64 }, HOME = { x: NEST.x, y: 0, z: NEST.z - 0.12, next: { x: NEST.x, y: 0, z: NEST.z + 0.2 } };
function overlay(dt, dashing) {
  hud.status(dt, { chase, guards, loss: game.loss, need: game.need, dashing, home: open() });
  if (versus.on) { versus.hud(); hud.act(chase.threat ? 'dodge' : hero.line ? 'hang' : 'jump', 'kick'); hud.arrows(versus.signs().map(({ who, at, ...s }) => ({ ...s, here: true, p: ndc.copy(at ?? (who === 'hero' ? rider.object.position : versus.foe.object.position)).addScaledVector(UP, who === 'hero' ? 0.085 : 0.095).project(camera).clone() }))); return; }
  hud.chart({ hero: { x: hero.position.x, z: hero.position.z, yaw: view.hero }, yaw: view.yaw, guards, wanted: chase.wanted, meals, boxes: chase.net.wait > 0 ? [] : BOXES, home: open(), time: game.time });
  const scares = live() && !!chase.scary, bites = live() && !scares && !!chase.box; hud.act(chase.threat ? 'dodge' : hero.line ? 'hang' : 'jump', scares ? 'scare' : bites ? 'bite' : 'kick');
  const list = [], away = (g) => Math.hypot(g.at.x - hero.position.x, g.at.z - hero.position.z) - (g.action ? 99 : 0), signs = guards.filter((g) => g.sign).sort((a, b) => away(a) - away(b)).slice(0, SIGNS);
  guards.forEach((g, i) => { const { line } = actors[i]; const name = g.hunting && !g.coming && CARD[g.role]?.name; if (!signs.includes(g) && !line) return; actors[i].top(top); if (line || name) top.y += 0.06; list[line ? 'unshift' : 'push']({ p: ndc.copy(top).project(camera).clone(), color: line ? '#fff3df' : g.hunting || g.sign === '怒' ? '#ff4b3a' : '#ffc043', label: line?.text ?? (name || g.sign), here: !!line || !!name, says: !!line }); });
  if (chase.threat && live()) list.unshift({ p: ndc.copy(rider.object.position).addScaledVector(UP, 0.085).project(camera).clone(), color: '#ff4b3a', label: touch ? '閃！' : '空白鍵 閃！', here: true, says: true });
  else if (scares) list.unshift({ p: ndc.copy(rider.object.position).addScaledVector(UP, 0.085).project(camera).clone(), color: '#ffc043', label: touch ? '嚇！' : '右鍵 嚇他！', here: true, says: true });
  else if (bites) list.unshift({ p: ndc.copy(rider.object.position).addScaledVector(UP, 0.085).project(camera).clone(), color: '#8fd0ff', label: chase.chew ? `咬… ${Math.round((100 * chase.chew.t) / NET.bite)}%` : touch ? '咬！' : '右鍵 咬線！', here: true, says: true });
  else if (live() && chase.net.wait <= 0) { const b = BOXES.find((o) => Math.hypot(o.x - hero.position.x, o.z - hero.position.z) < 3); if (b) list.push({ p: ndc.set(b.x, 0.26, b.z).project(camera).clone(), color: '#8fd0ff', label: '網路線', here: true, place: { x: b.x + 0.07 * b.nx, y: 0, z: b.z + 0.07 * b.nz } }); }
  if (ray >= 0 && ray < RAY.go + 0.2) list.unshift({ p: ndc.copy(rider.object.position).addScaledVector(UP, 0.085).project(camera).clone(), color: '#fff3df', label: '太陽拳！', here: true, says: true });
  for (const o of bills) list.push({ p: ndc.set(o.p.x, o.p.y + 0.1 + 0.06 * (1.8 - o.left), o.p.z).project(camera).clone(), color: '#ff8d80', label: o.text, here: true });
  const calm = chase.wanted.state === 'calm', out = touch && !open() && inDen(hero.position), hungry = chase.health < HERO.health, go = out ? DOOR : open() ? NEST : hungry ? meals.filter((f) => f.left > 0).sort((a, b) => hero.position.distanceTo(a) - hero.position.distanceTo(b))[0] : null;
  if (go && (calm || go === NEST)) list.push({ p: ndc.set(go.x, go.y + 0.15, go.z).project(camera).clone(), color: go === NEST || out ? '#4de08a' : '#fff3df', label: out ? '出口' : `${go === NEST ? '回家 ' : go.y > hero.position.y + 0.3 ? '桌上食物 ' : '食物 '}${hero.position.distanceTo(go).toFixed(1)}m`, alpha: 0.9, here: true, place: out ? null : go === NEST ? HOME : go });
  hud.arrows(list);
}

let ratio = Math.min(devicePixelRatio, 2), pace = 16, lags = 0;
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight); eyes.resize(innerWidth / innerHeight); hud.resize(); beside(); }
addEventListener('resize', resize); resize();

// Time goes slowly while a red ring is on the roach, until it is out, and stands still for a moment as the blow comes down
// beside it. Until the first one is dodged there is time to read what to do
let tempo = 1, hitch = 0; const HITCH = [0.07, 0.16], FIRST = 0.35, STOP = 0.06; // s, the second for a close shave; share of the tempo; tempo
function warp(dt) {
  hitch -= dt; gentler = Math.max(0, gentler - dt); const goal = game.mode !== 'play' || ray >= 0 ? 1 : hitch > 0 ? STOP : (1 - gentler) * chase.tempo * (chase.threat && !game.told.has('dodged') ? FIRST : 1);
  tempo += (goal - tempo) * (1 - Math.exp(-dt / (goal < tempo ? 0.025 : 0.05))); eyes.tight = clamp(1.6 * (1 - tempo), 0, 1);
  return dt * tempo;
}

let last = performance.now();
function frame(now) {
  const raw = now - last, dt = clamp(raw / 1000, 0.001, 0.04); last = now;
  // Fewer pixels when the phone cannot keep up
  if (raw < 200) pace += (raw - pace) * 0.03; if (((pace > 25 && ratio > 1) || (touch && pace > 20 && ratio > 1.3)) && ++lags > (touch ? 45 : 90)) { lags = 0; ratio = Math.max(1, ratio - 0.35); resize(); }
  if (game.mode === 'pause') { renderer.render(scene, camera); speed.draw(); return; }
  if (show && live()) { speed.update(dt, hero, camera, false); perform(dt, now); renderer.localClippingEnabled = false; renderer.render(scene, camera); return; }
  const c = input.read(dt), playing = live(), slow = warp(dt); let lie = false;
  if (playing) lie = play(slow, c); else { move(dt, STILL, null); if (game.mode !== 'title') clutter(dt); if (game.mode === 'title') { for (const g of guards) g.hunting = false; chase.step(dt, { ...info(false), gone: true }); } }
  lurk(dt); stir(slow); follow(dt, now); draw(slow, lie, now); renderer.localClippingEnabled = eyes.cut && game.mode !== 'title'; if (playing || game.mode === 'over') { talk(dt); overlay(dt, c.dash); }
  sound.move(dt, { air: hero.grounded ? 0 : smoothstep(hero.speed, 0.8, 4.5), speed: hero.speed, flying: hero.flying, wings: hero.wings, walking: hero.grounded && hero.speed > 0.05 }); sound.heart(dt, playing ? dread : 0); sound.pulse(dt, playing && (dread < 0.25 || chase.wanted.state === 'hunted') ? chase.wanted.stars : 0, chase.wanted.state === 'hunted');
  speed.update(dt, hero, camera, playing && !show && ray < 0); eyes.fast = speed.amount; eyes.lean = -LEAN * speed.amount * speed.side;
  renderer.render(scene, camera); speed.draw();
}
const tap = document.querySelector('#tap'); tap.addEventListener('pointerdown', (e) => { e.preventDefault(); chase.tap(); }); tap.addEventListener('click', (e) => { if (e.detail === 0) chase.tap(); });
renderer.domElement.addEventListener('pointerdown', (e) => { if (e.button !== 2) chase.tap(); }); // the right button taps as a kick

// Not `click`: that never comes while another finger is down
hud.pauseButton.addEventListener('pointerdown', (e) => { e.preventDefault(); pause(); });
hud.pauseButton.addEventListener('click', (e) => { if (e.detail === 0) pause(); }); // by keyboard
const MUTED = 'roach-chase-muted';
const quiet = (on) => { sound.mute(on); hud.setMuted(on); try { localStorage.setItem(MUTED, on ? 1 : ''); } catch { /* private window */ } };
let muted = false; try { muted = !!localStorage.getItem(MUTED); } catch { /* private window */ } quiet(muted);
hud.muteButton.addEventListener('click', () => quiet(muted = !muted));
let held = false; document.addEventListener('pointerlockchange', () => { const now = input.locked(); if (held && !now) pause(); held = now; });
addEventListener('keydown', (e) => { if (e.code === 'Escape') pause(); }); addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

title(); renderer.setAnimationLoop(frame);
if (import.meta.env.DEV) window.demo = { game, speed, versus, fightOn, title, get chase() { return chase; }, get guards() { return guards; }, get actors() { return actors; }, get meals() { return meals; }, purse, hero, rider, eyes, view, pilot, renderer, camera, scene, world, nav, start, pause, resume, frame, fx, hud, input, sound, things, loose, stock, stop: () => renderer.setAnimationLoop(null) };
