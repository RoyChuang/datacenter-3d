import './office.css';
import * as THREE from 'three';
import { createStage } from '../scene/stage.js';
import { createPageNav } from '../ui/page-nav/index.js';
import { loadOffice, lookOut } from './model.js';
import { ROOM, TOUR } from './layout.js';

createPageNav();

const stage = createStage(document.querySelector('#scene'));
const { scene, camera, controls } = stage;

// The stage's tone curve crushes dark tones; phone footage of black chairs and bags still shows their shape
stage.renderer.toneMapping = THREE.LinearToneMapping;
// All light is baked into the model; the stage's own lamps would add to it a second time
for (const o of [...scene.children]) if (o.isLight) scene.remove(o);
// Only the overview gets a little extra, so rooms with their lamps off stay readable from above
const fill = new THREE.AmbientLight(0xffffff, 0);
scene.add(fill);
const CENTER = new THREE.Vector3((ROOM.annexFar + ROOM.far) / 2, 0, (ROOM.annexWindow + ROOM.door) / 2);

// ---------------- 視角 ----------------
// Overview orbits around the building. Walking keeps the orbit target just in front of the eye, so dragging
// turns the head instead of circling something.
const ORBIT = { minDistance: 2, maxDistance: 60, maxPolarAngle: Math.PI / 2 - 0.05, rotateSpeed: 1, enablePan: true, enableZoom: true };
const LOOK = 0.05;
const WALK = { minDistance: LOOK, maxDistance: LOOK, maxPolarAngle: Math.PI * 0.85, rotateSpeed: -0.35, enablePan: false, enableZoom: false };
const EYE = 1.5;

const VIEWS = [
  { id: 'top', label: '俯瞰' },
  { id: 'aisle', label: '中央走道', eye: [-0.6, EYE, 2.0], yaw: -0.09, pitch: -0.16 },
  { id: 'window', label: '窗側走道', eye: [15.3, EYE, -2.05], yaw: 3.0, pitch: -0.18 },
  { id: 'meeting', label: '會議室', eye: [13.15, EYE, 2.0], yaw: 1.12, pitch: -0.24 },
  { id: 'tour', label: '走一圈' },
];

let mode = null;
let model = null;
const forward = (yaw, pitch) => new THREE.Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));

function setEye([x, y, z], yaw, pitch) {
  camera.position.set(x, y, z).sub(CENTER);
  controls.target.copy(camera.position).addScaledVector(forward(yaw, pitch), LOOK);
  stage.requestRender();
}

function setFov() {
  // Keep a usable horizontal field on portrait screens
  const base = mode === 'top' ? 45 : 58;
  const wide = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(base) / 2) * Math.max(1, 1.2 / camera.aspect));
  camera.fov = THREE.MathUtils.radToDeg(wide);
  camera.updateProjectionMatrix();
  stage.requestRender();
}
window.addEventListener('resize', setFov);

function show(id) {
  const view = VIEWS.find((v) => v.id === id);
  mode = id;
  Object.assign(controls, id === 'top' ? ORBIT : WALK);
  fill.intensity = id === 'top' ? 0.9 : 0;
  lookOut(model, id !== 'top');
  setFov();
  if (id === 'top') {
    controls.target.set(0.6, 0, 0.9);
    camera.position.set(-5, 17.5, 15.5).multiplyScalar(Math.max(1, 1.25 / camera.aspect));
  } else if (id === 'tour') startTour();
  else setEye(view.eye, view.yaw, view.pitch);
  controls.update();
  for (const b of nav.children) b.setAttribute('aria-pressed', String(b.dataset.view === id));
  hint(id === 'top' ? '拖曳旋轉，滾輪縮放，右鍵平移' : id === 'tour' ? '沿影片的路線走一圈，拖曳畫面即停下' : '拖曳轉頭，方向鍵或 WASD 走動');
}

const nav = document.querySelector('#views');
nav.append(...VIEWS.map(({ id, label }) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.view = id;
  button.textContent = label;
  button.addEventListener('click', () => show(id));
  return button;
}));

let hintTimer = 0;
function hint(text, ms = 5000) {
  const el = document.querySelector('#hint');
  el.textContent = text;
  clearTimeout(hintTimer);
  if (ms) hintTimer = setTimeout(() => { el.textContent = ''; }, ms);
}

// ---------------- 走一圈 ----------------
// Turning direction must not jump by a full circle between two key poses
const path = TOUR.map((k) => [...k]);
for (let i = 1; i < path.length; i++) path[i][4] = path[i - 1][4] + Math.atan2(Math.sin(path[i][4] - path[i - 1][4]), Math.cos(path[i][4] - path[i - 1][4]));
const times = path.map((k) => k[0]);
const curve = new THREE.CubicInterpolant(times, path.flatMap((k) => k.slice(1)), 5);
let tourTime = 0;
function startTour() { tourTime = 0; poseAt(0); }
function poseAt(t) {
  const [x, z, y, yaw, pitch] = curve.evaluate(t);
  setEye([x, y, z], yaw, pitch);
}
controls.addEventListener('start', () => {
  if (mode !== 'tour') return;
  mode = 'walk';
  for (const b of nav.children) b.setAttribute('aria-pressed', 'false');
  hint('拖曳轉頭，方向鍵或 WASD 走動');
});

// ---------------- 走動 ----------------
const KEYS = { KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, -1], ArrowLeft: [0, -1], KeyD: [0, 1], ArrowRight: [0, 1] };
const held = new Set();
window.addEventListener('keydown', (e) => {
  if (!KEYS[e.code] || mode === 'top' || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  if (mode === 'tour') mode = 'walk';
  held.add(e.code);
});
window.addEventListener('keyup', (e) => held.delete(e.code));
window.addEventListener('blur', () => held.clear());

const MARGIN = 0.25;
stage.onTick((dt) => {
  const step = Math.min(dt, 0.1);
  if (mode === 'tour') {
    tourTime += step;
    if (tourTime >= times.at(-1)) { show('aisle'); return true; }
    poseAt(tourTime);
    return true;
  }
  if (!held.size || mode === 'top') return false;
  const dir = controls.target.clone().sub(camera.position).setY(0).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const move = new THREE.Vector3();
  for (const code of held) move.addScaledVector(dir, KEYS[code][0]).addScaledVector(side, KEYS[code][1]);
  if (!move.lengthSq()) return false;
  move.setLength(1.8 * step);
  const look = controls.target.clone().sub(camera.position);
  const p = camera.position.add(move).add(CENTER);
  p.x = THREE.MathUtils.clamp(p.x, ROOM.annexFar + MARGIN, ROOM.far - MARGIN);
  p.z = THREE.MathUtils.clamp(p.z, ROOM.window + MARGIN, ROOM.door - MARGIN);
  p.sub(CENTER);
  controls.target.copy(p).add(look);
  return true;
});

nav.hidden = true;
hint('載入辦公室模型中…', 0);
loadOffice().then(async (office) => {
  office.position.copy(CENTER).negate();
  scene.add(office);
  model = office;
  reflectRoom(office);
  await warmUp(office);
  nav.hidden = false;
  show('top');
}).catch((error) => {
  console.error(error);
  hint('辦公室模型載入失敗，請重新整理頁面', 0);
});

// Glossy floor, metal and screens reflect the office itself, seen from the middle of the main aisle.
// The lamps are far brighter than a screen can show; for the reflection they get that brightness back.
function reflectRoom(office) {
  const lamps = new Set();
  office.traverse((o) => { if (/^(glow|louver|daylight|hallGlow)$/.test(o.material?.name)) lamps.add(o.material); });
  const boost = (k) => lamps.forEach((m) => m.color.multiplyScalar(k));
  const pmrem = new THREE.PMREMGenerator(stage.renderer);
  scene.environment = null;
  boost(4);
  scene.environment = pmrem.fromScene(scene, 0, 0.1, 60, { size: 512, position: new THREE.Vector3(6, 1.2, 2).sub(CENTER) }).texture;
  boost(1 / 4);
  scene.environmentIntensity = 1;
  pmrem.dispose();
}

// The scenery outside is hidden in the overview, so its shaders and textures would only be built at the first step
// into the room and make that frame stutter; build them while the loading hint is still up.
async function warmUp(office) {
  office.traverse(({ material }) => {
    for (const map of [material?.map, material?.lightMap]) if (map) stage.renderer.initTexture(map);
  });
  await stage.renderer.compileAsync(scene, camera);
}

// Lets the renders be checked against video frames from the same camera pose
if (import.meta.env.DEV) window.office = { stage, camera, controls, setEye, show, CENTER, setMode: (m) => { mode = m; } };
