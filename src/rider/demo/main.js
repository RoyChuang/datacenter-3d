import * as THREE from 'three';
import { loadRider } from '../rider.js';
import { buildDesk, ROOM } from './desk.js';
import { createInput } from './input.js';
import { createMover } from './mover.js';

// A place to try the hero's movement without the game: a desk between partitions, to scale for a roach of 5 cm
const box = document.querySelector('#scene'), label = document.querySelector('#state');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
box.append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 0.05, 80);
const desk = buildDesk(scene), input = createInput(renderer.domElement);

function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 50 : 40; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const rider = await loadRider({ renderer, height: 0.98 }).catch((e) => { label.textContent = '模型載入失敗，請重新整理'; throw e; });
scene.add(rider.object);
const mover = createMover(desk.solids);
const START = [-5, 0, 0.5];
mover.reset(...START);
const view = { yaw: 0.35, pitch: 0.16, at: mover.at.clone().add(new THREE.Vector3(0, 0.55, 0)), far: 3.4, idle: 0 };
const cables = [1, -1].map((side) => { const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 8).translate(0, 0.5, 0).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8b9299, metalness: 0.6, roughness: 0.4 }));
cable.visible = false; cable.castShadow = true; scene.add(cable); return { side, cable }; });

// Until someone takes over: [seconds, name, side the camera stands on, controls]; x is to the right and y into the room
const SHOW = [
  [1.5, '待機', 0.35], [2.2, '變身', 0.1, { henshin: 1 }], [1.7, '走', 0.75, { x: 0.45 }], [1.5, '跑', 0.5, { x: 1 }], [0.5, '跑', 0.1, { x: 0.3, y: -1 }], [0.7, '跑', -0.3, { x: -1 }],
  [1.3, '翻身飛踢', -0.5, { kick: 1, x: -1 }], [1.1, '落地', -0.6], [1.9, '跑', 0.5, { x: 0.35, y: 1 }], [2.4, '爬牆', 0.55, { y: 1 }], [0.9, '跳離牆面', 0.5, { jump: 1 }], [0.7, '落地', 0.6],
  [2.3, '盪網路線', 0.25, { line: 1, x: 1 }], [1.2, '落地', 0.5], [2.6, '展翅飛行', -0.35, { jump: 1, hold: 1, x: -0.9, y: -0.2 }], [1.1, '落地', -0.3], [2.2, '吃', -0.4, { eat: 1 }],
];
let show = matchMedia('(prefers-reduced-motion: reduce)').matches ? -1 : 0, clock = 0, slow = false, last = performance.now();
const NAMES = { floor: ['待機', '走', '跑'], wall: ['攀附', '爬牆', '爬牆'], air: '跳躍', line: '盪網路線', fly: '展翅飛行', kick: '飛踢', eat: '吃' };

function frame(now) {
  const real = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.05); last = now;
  const dt = real * (slow ? 0.25 : 1);
  let c = input.read();
  if (show >= 0 && input.touched) { show = -1; mover.clear(); renderer.domElement.style.opacity = 1; }
  if (show >= 0) {
    const fresh = clock === 0, [length, , side, o = {}] = SHOW[show];
    c = { x: o.x ?? 0, y: o.y ?? 0, dash: false, jump: !!o.jump && (fresh || !!o.hold), held: !!o.hold, kick: !!o.kick && fresh, line: !!o.line, henshin: !!o.henshin && fresh, eat: !!o.eat, turn: [0, 0] };
    clock += dt;
    renderer.domElement.style.opacity = show === SHOW.length - 1 && clock > length - 0.3 ? 0 : 1; // back to the start behind a short fade
    if (clock > length) { clock = 0; show = (show + 1) % SHOW.length; if (!show) { mover.reset(...START); view.at.set(START[0], 0.6, START[2]); view.yaw = 0.35; } }
  }
  if (c.slow) { slow = !slow; document.querySelector('#slow').setAttribute('aria-pressed', slow); }
  if (show >= 0) { view.yaw += (SHOW[show][2] - view.yaw) * (1 - Math.exp(-2.2 * dt)); view.pitch += (0.14 - view.pitch) * (1 - Math.exp(-2 * dt)); }
  view.yaw -= c.turn[0]; view.pitch = THREE.MathUtils.clamp(view.pitch + c.turn[1], -0.5, 1.25);
  view.idle = c.turn[0] || c.turn[1] ? 0 : view.idle + real;

  const state = mover.move(dt, c, show >= 0 ? 0 : view.yaw);
  if (c.henshin) rider.play('henshin');
  rider.object.position.copy(mover.shown); rider.object.quaternion.copy(mover.facing);
  rider.update(dt, state);

  for (const { side, cable } of cables) if ((cable.visible = state.on === 'line')) { const a = rider.waist(side, undefined, state.line); cable.position.copy(a); cable.lookAt(state.line); cable.scale.z = a.distanceTo(state.line); }
  const pace = state.speed < 0.15 ? 0 : state.speed < 2.6 ? 1 : 2;
  label.textContent = show >= 0 ? `自動展示：${SHOW[show][1]}。碰一下換你操作` : state.eat ? NAMES.eat : state.kick ? NAMES.kick : state.fly ? NAMES.fly : Array.isArray(NAMES[state.on]) ? NAMES[state.on][pace] : NAMES[state.on];

  follow(real, state);
  desk.light(view.at);
  renderer.render(scene, camera);
}

// Behind the hero, kept inside the room; it swings round by itself when nobody is turning it
const focus = new THREE.Vector3(), away = new THREE.Vector3();
function follow(dt, state) {
  focus.copy(mover.shown).addScaledVector(mover.up, state.on === 'wall' ? 0.35 : 0.6);
  view.at.lerp(focus, 1 - Math.exp(-9 * dt));
  if (show < 0 && view.idle > 0.8 && state.on !== 'wall' && state.speed > 0.6) { const d = Math.atan2(Math.sin(mover.yaw + Math.PI - view.yaw), Math.cos(mover.yaw + Math.PI - view.yaw)); if (Math.abs(d) < 2.4) view.yaw += d * (1 - Math.exp(-1.1 * dt)); }
  const want = view.pitch - (state.on === 'wall' && mover.up.y < -0.5 ? 0.55 : 0);
  away.set(Math.sin(view.yaw) * Math.cos(want), Math.sin(want), Math.cos(view.yaw) * Math.cos(want));
  let far = 3.7;
  for (const [k, lo, hi] of [['x', -ROOM.x, ROOM.x], ['y', 0, ROOM.y], ['z', -ROOM.z, ROOM.z]]) { if (away[k] > 1e-4) far = Math.min(far, (hi - 0.18 - view.at[k]) / away[k]); if (away[k] < -1e-4) far = Math.min(far, (lo + 0.18 - view.at[k]) / away[k]); }
  view.far += (Math.max(1.1, far) - view.far) * (1 - Math.exp(-(far < view.far ? 20 : 4) * dt));
  camera.position.copy(view.at).addScaledVector(away, view.far); camera.position.y = Math.max(0.1, camera.position.y);
  camera.lookAt(view.at);
}

renderer.setAnimationLoop(frame);
if (import.meta.env.DEV) window.demo = { mover, view, rider, input, renderer, frame, stop: () => { renderer.setAnimationLoop(null); show = -1; }, last: (t) => { last = t; }, restart: () => { show = 0; clock = 0; mover.reset(...START); } };
