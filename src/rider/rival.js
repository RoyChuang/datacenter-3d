import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { V } from './body.js';
import { bar, half } from './cloak.js';
import { rivalMaterials } from './materials.js';
import { Rider } from './rider.js';
import { HOLD, LEGS, links } from './rival-body.js';
import url from './assets/rival.glb?url';
import colour from './assets/rival-colour.webp?url';
import relief from './assets/rival-relief.webp?url';
import surface from './assets/rival-surface.webp?url';
import cape from './assets/rival-cape.webp?url';

/* The rival: everything as in rider.js, on the same skeleton, and four more legs on its back. Besides what update() takes
   there: hold, one of HOLD, how it has these (otherwise as it moves); rage 0..1, how its eyes burn. */
const { damp, smoothstep } = THREE.MathUtils, QUICK = { left: 60, right: 60, raise: 24, grab: 30, shut: 40 }; // 1/s
const CALM = new THREE.Color(0xffffff), WILD = new THREE.Color(0xff3a5a);

export async function loadRival({ height = 1, envMap }) {
  const pictures = Object.entries({ colour, relief, surface, cape }), loader = new THREE.TextureLoader();
  const [gltf, ...maps] = await Promise.all([new GLTFLoader().loadAsync(url), ...pictures.map(([, u]) => loader.loadAsync(u))]);
  return new Rival(gltf.scene, rivalMaterials(envMap, Object.fromEntries(pictures.map(([k], i) => [k, maps[i]]))), height);
}

export class Rival extends Rider {
  constructor(model, mats, height) { super(model, mats, height, { feelers: false, cut: half }); }

  update(dt, state) { this.hold = state.hold ?? null; this.rage = state.rage ?? 0; this.on = state.on ?? 'floor'; this.near = state.stand === 'stance'; super.update(dt, { stand: 'tall', ...state }); }

  more(pose, dt) {
    this.held ??= { stand: 1 };
    const goal = this.hold ?? (this.on === 'wall' ? 'spread' : this.on !== 'floor' ? 'back' : this.speed > 3 ? 'run' : this.near ? 'stance' : 'stand'), { p, q } = pose.chest, t = this.time; let sum = 0;
    for (const k of new Set([goal, ...Object.keys(this.held)])) { const w = damp(this.held[k] ?? 0, +(k === goal), QUICK[goal] ?? 11, dt); if (w < 0.004 && k !== goal) delete this.held[k]; else { this.held[k] = w; sum += w; } }
    LEGS.forEach((name, k) => {
      const points = HOLD.stand[k].map((_, i) => { const at = V(); for (const h in this.held) at.addScaledVector(HOLD[h][k][i], this.held[h] / sum); return at; });
      // They never keep quite still, feel their way along what it crawls on, and swing along when it runs
      const s = k % 2 ? -1 : 1, beat = 6.283 * (this.phase + k * 0.25 + (k > 1 ? 0.25 : 0)), crawl = (this.held.spread ?? 0) / sum, run = (this.held.run ?? 0) / sum;
      const y = 0.012 * Math.sin(t * 1.7 + k * 1.9) + 0.03 * run * Math.sin(2 * beat), z = 0.010 * Math.sin(t * 2.3 + k) + crawl * Math.max(0, Math.cos(beat)) * -0.06;
      for (let i = 2; i < 5; i++) { points[i].y += (y + crawl * 0.07 * Math.sin(beat)) * (i - 1) * 0.5; points[i].z += z * (i - 1) * 0.5; points[i].x += s * 0.008 * Math.sin(t * 1.3 + k * 2.1) * (i - 1); }
      links(points, k).forEach((l, i) => { pose[name + i] = { p: l.p.applyQuaternion(q).add(p), q: l.q.premultiply(q) }; });
    });
    return pose;
  }

  // Without cases, gas bottles and reels
  solid(pose, M, scale) {
    const at = (name, x = 0, y = 0, z = 0) => { const b = pose[name]; return V(x, y, z).applyQuaternion(b.q).add(b.p).applyMatrix4(M).divideScalar(scale); };
    const list = [bar(at('chest', -0.062, 0.032), at('chest', 0.062, 0.032), 0.1), bar(at('hip', -0.042, -0.01), at('hip', 0.042, -0.01), 0.086), bar(at('spine'), at('chest'), 0.096), bar(at('chest', 0, 0.06, -0.06), at('chest', 0, -0.1, -0.08), 0.1)];
    for (const [s, n] of [[1, 'L'], [-1, 'R']]) list.push(bar(at('chest', s * 0.03, 0.104, -0.012), at('chest', s * 0.13, 0.07, -0.01), 0.074, 0.07), bar(at('upper' + n, 0, -0.005), at('fore' + n), 0.076, 0.056), bar(at('fore' + n), at('hand' + n, 0, 0.04), 0.06, 0.048), bar(at('thigh' + n), at('shin' + n), 0.08, 0.062));
    return list;
  }

  shine() { const k = this.rage ?? 0, { eye, body } = this.materials; eye.emissive.copy(CALM).lerp(WILD, smoothstep(k, 0.2, 1)); eye.emissiveIntensity = 1 + 1.6 * k + 2 * this.glow; body.emissiveIntensity = 0.5 * this.glow; }

  // World position of the right hand, where its silk comes from, and of the fangs
  hand(target = V()) { const b = this.bones.handR; b.updateWorldMatrix(true, false); return target.set(0, 0.08, 0).applyMatrix4(b.matrixWorld); }
  mouth(target = V()) { const b = this.bones.head; b.updateWorldMatrix(true, false); return target.set(0, -0.06, 0.09).applyMatrix4(b.matrixWorld); }
}
