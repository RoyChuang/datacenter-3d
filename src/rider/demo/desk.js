import * as THREE from 'three';

export const ROOM = { x: 8, y: 6.5, z: 6.5 }; // half width, height, half depth, in heights of the hero
const noise = (w, h, base, spread, dots, draw) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < dots; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * spread})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }
  draw?.(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
};

export function buildDesk(scene) {
  scene.background = new THREE.Color(0x3a3029);
  const add = (g, m, x = 0, y = 0, z = 0, shadow = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; scene.add(o); return o; };
  const mat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.8, ...o }), { x: X, y: Y, z: Z } = ROOM;
  const wood = noise(1024, 1024, '#c49a6c', 0.05, 9000, (g) => { for (let i = 0; i < 150; i++) { const y = Math.random() * 1024; g.strokeStyle = `rgba(92,56,26,${0.04 + Math.random() * 0.13})`; g.lineWidth = 1 + Math.random() * 4; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(340, y + 26 * Math.sin(i), 680, y - 26 * Math.cos(i), 1024, y); g.stroke(); } });
  wood.repeat.set(1.5, 1.2);
  const cloth = noise(512, 512, '#7f9099', 0.16, 26000); cloth.repeat.set(5, 2);
  add(new THREE.PlaneGeometry(2 * X, 2 * Z).rotateX(-Math.PI / 2), mat({ map: wood, roughness: 0.55 }), 0, 0, 0, false);
  const wall = mat({ map: cloth, roughness: 1 }), rail = mat({ color: 0xc8cbcc, metalness: 0.4, roughness: 0.4 });
  for (const [w, x, z, r] of [[2 * X, 0, -Z, 0], [2 * X, 0, Z, Math.PI], [2 * Z, -X, 0, Math.PI / 2], [2 * Z, X, 0, -Math.PI / 2]]) { const o = add(new THREE.PlaneGeometry(w, Y), wall, x, Y / 2, z, false); o.rotation.y = r; }
  add(new THREE.PlaneGeometry(2 * X, 2 * Z).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: wood, color: 0x9a8f86 }), 0, Y, 0, false); // the shelf above
  for (const [x, z] of [[-X, -Z], [X, -Z], [-X, Z], [X, Z]]) add(new THREE.BoxGeometry(0.28, Y, 0.28), rail, x, Y / 2, z, false);

  // Mug, biscuit, pencil, notes, a network cable
  const mug = mat({ color: 0xf3ede2, roughness: 0.25 }), at = [-4.7, -3.9];
  add(new THREE.LatheGeometry([[0, 0], [0.84, 0], [0.9, 0.06], [0.9, 2], [0.86, 2.05], [0.81, 2], [0.81, 0.15], [0, 0.12]].map(([a, b]) => new THREE.Vector2(a, b)), 48), Object.assign(mug, { side: THREE.DoubleSide }), at[0], 0, at[1]);
  add(new THREE.TorusGeometry(0.5, 0.12, 14, 32, Math.PI * 1.15).rotateZ(-Math.PI * 0.575), mug, at[0] + 0.84, 1.05, at[1]);
  add(new THREE.CircleGeometry(0.81, 40).rotateX(-Math.PI / 2), mat({ color: 0x3a1d0e, roughness: 0.15 }), at[0], 1.6, at[1], false);
  add(new THREE.CylinderGeometry(0.905, 0.905, 0.34, 48, 1, true), mat({ color: 0xd8322a, roughness: 0.3 }), at[0], 1.0, at[1], false);
  const bis = add(new THREE.CylinderGeometry(0.62, 0.66, 0.16, 40), mat({ color: 0xc98b45 }), 4.6, 0.08, -4.2), chip = mat({ color: 0x3c1f10 });
  for (let i = 0; i < 11; i++) { const a = i * 2.4, r = 0.15 + 0.035 * i; add(new THREE.SphereGeometry(0.06, 10, 8), chip, bis.position.x + r * Math.cos(a), 0.165, bis.position.z + r * Math.sin(a)); }
  const pencil = new THREE.Group(); scene.add(pencil); pencil.position.set(1.2, 0.1, -5.7); pencil.rotation.y = 0.16;
  for (const [g, c, x] of [[new THREE.CylinderGeometry(0.1, 0.1, 3.2, 6), 0xf0b429, 0], [new THREE.CylinderGeometry(0.1, 0.015, 0.36, 6), 0xe6c69a, 1.78], [new THREE.CylinderGeometry(0.1, 0.1, 0.24, 20), 0xc0c4c6, -1.7], [new THREE.CylinderGeometry(0.1, 0.1, 0.22, 20), 0xe58a80, -1.92]]) { const o = new THREE.Mesh(g.rotateZ(Math.PI / 2), mat({ color: c, roughness: 0.5 })); o.position.x = x; o.castShadow = true; pencil.add(o); }
  const note = (x, y, z, r, color, text) => {
    const t = noise(256, 256, color, 0.02, 500, (g) => { g.fillStyle = '#2b2118'; g.font = '700 44px "Noto Sans TC", sans-serif'; g.textAlign = 'center'; text.split('\n').forEach((s, i) => g.fillText(s, 128, 112 + i * 58)); });
    const o = add(new THREE.PlaneGeometry(1.5, 1.5), mat({ map: t }), x, y, z, false); o.rotation.set(0, r, 0.05);
  };
  note(-1.6, 3.5, -Z + 0.02, 0, '#ffe066', '下班前\n關冷氣'); note(0.6, 3.1, -Z + 0.02, 0, '#ff9ec4', '機房\n勿飲食'); note(X - 0.02, 3.3, -2, -Math.PI / 2, '#9ee6a8', '有蟑螂\n！！');
  const curve = new THREE.CatmullRomCurve3([[6.9, 0.07, 6.4], [6.3, 0.07, 3.8], [7.1, 0.07, 1.4], [6.6, 0.07, -1.5], [7.3, 0.07, -5], [6.6, 0.07, -6.4]].map((p) => new THREE.Vector3(...p)));
  add(new THREE.TubeGeometry(curve, 90, 0.065, 10), mat({ color: 0x2f6df0, roughness: 0.45 }));

  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x6b5540, 1.5));
  const key = new THREE.DirectionalLight(0xffe9c8, 2.5), rim = new THREE.DirectionalLight(0x9cc4ff, 1.1); rim.position.set(-3, 3, -4);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 3; key.shadow.bias = -0.0005; key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 0.5, far: 18 });
  scene.add(key, key.target, rim);
  return {
    solids: [[...at, 0.95, 2.05]],
    light(p) { key.target.position.copy(p); key.position.copy(p).add(new THREE.Vector3(3, 7, 4)); },
  };
}
