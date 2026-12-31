import * as THREE from 'three';
import browserUrl from './screens/browser.webp?url';
import datacenterUrl from './screens/datacenter.webp?url';
import codeUrl from './screens/code.webp?url';
import code2Url from './screens/code2.webp?url';
import desktopUrl from './screens/desktop.webp?url';
import wallpaperUrl from './screens/wallpaper.webp?url';
import kuaikuaiUrl from './screens/kuaikuai.webp?url';

function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false; // glTF uv
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const pictures = {
  couplet1: [96, 384, (g, w, h) => couplet(g, w, h, '恭賀新禧', '#8f1420')],
  couplet2: [96, 384, (g, w, h) => couplet(g, w, h, '神馬都好', '#d31a1a')],
  calendar: [200, 300, (g, w, h) => {
    g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#4d9a5b'; g.fillStyle = '#6b7280'; g.lineWidth = 2;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      const x = 14 + c * 60, y = 34 + r * 64;
      g.strokeRect(x, y, 52, 54);
      for (let i = 0; i < 4; i++) g.fillRect(x + 6, y + 14 + i * 9, 40, 3);
    }
    g.fillStyle = '#5bbf3a'; g.beginPath(); g.arc(w / 2, 14, 13, 0, 7); g.fill();
  }],
  poster: [180, 270, (g, w, h) => {
    g.fillStyle = '#f4efe9'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b8241f'; g.fillRect(24, 20, w - 34, h - 34);
    g.fillStyle = '#e98a2d'; g.fillRect(24, 20, w - 34, 56);
    g.strokeStyle = '#f6d9d2'; g.lineWidth = 5;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(30, 100 + i * 42); g.lineTo(w - 14, 86 + i * 42); g.stroke(); }
    g.fillStyle = '#2458b8'; g.beginPath(); g.arc(w / 2, 26, 13, 0, 7); g.fill();
  }],
  // 名牌只畫底圖，不放人名
  tag: [220, 110, (g, w, h) => {
    g.fillStyle = '#f3f6f8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2f7fce'; g.fillRect(70, 26, w - 78, 58);
    g.strokeStyle = '#2f7fce'; g.lineWidth = 4;
    for (const [x, y] of [[36, 36], [56, 64], [28, 72]]) { g.beginPath(); for (let i = 0; i < 7; i++) g.lineTo(x + 15 * Math.cos(i * 1.047), y + 15 * Math.sin(i * 1.047)); g.stroke(); }
  }],
  exit: [320, 128, (g, w, h) => {
    g.fillStyle = '#0f9d58'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#eafff2'; g.fillRect(10, 14, 92, 100);
    g.fillStyle = '#0f9d58'; g.beginPath(); g.arc(60, 34, 10, 0, 7); g.fill();
    g.lineWidth = 11; g.strokeStyle = '#0f9d58'; g.beginPath(); g.moveTo(56, 48); g.lineTo(48, 76); g.lineTo(30, 98); g.moveTo(48, 76); g.lineTo(70, 98); g.moveTo(56, 52); g.lineTo(82, 66); g.stroke();
    g.fillStyle = '#ffffff'; g.font = 'bold 46px "Microsoft JhengHei", "PingFang TC", sans-serif'; g.textBaseline = 'middle'; g.fillText('緊急出口', 114, 66, 196);
  }],
  panel: [200, 260, (g, w, h) => {
    g.fillStyle = '#d9cfa6'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#b3a87c'; g.lineWidth = 5; g.strokeRect(14, 14, w - 28, h - 28);
    g.fillStyle = '#f4f1e4'; g.fillRect(62, 34, 76, 16);
    g.fillStyle = '#c3272b'; g.fillRect(88, 88, 26, 92);
    g.fillStyle = '#f7d8d4'; for (let i = 0; i < 5; i++) g.fillRect(93, 96 + i * 16, 16, 9);
    g.fillStyle = '#6b6653'; g.fillRect(60, 124, 12, 30);
  }],
};

function couplet(g, w, h, text, color) {
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  g.fillStyle = color === '#d31a1a' ? '#1b0c0a' : '#e2b04a';
  g.font = '70px "DFKai-SB", "BiauKai", "Microsoft JhengHei", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...text].forEach((ch, i) => g.fillText(ch, w / 2, 66 + i * 84));
  g.fillStyle = '#f2c53d'; g.beginPath(); g.arc(w / 2, 14, 12, 0, 7); g.fill();
}

// 零食袋的印刷，攤平成一張圖：左半正面、右半背面，上緣是袋口。base 是袋子底色，ink 是圖案用色；front 是正面的照片，有就蓋掉畫的正面
function snackPrint(g, w, h, { base, light, label, ink, mark, front }) {
  const f = w / 2;
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(f * 0.5, h * 0.3, 20, f * 0.5, h * 0.3, f * 0.5);
  glow.addColorStop(0, light); glow.addColorStop(1, base);
  g.fillStyle = glow; g.fillRect(0, h * 0.05, f, h * 0.9);
  // 正面白底：留給人寫字的地方
  g.fillStyle = label;
  g.beginPath(); g.moveTo(f * 0.03, h * 0.36); g.quadraticCurveTo(f * 0.5, h * 0.27, f * 0.97, h * 0.36); g.lineTo(f * 0.97, h * 0.75); g.quadraticCurveTo(f * 0.5, h * 0.8, f * 0.03, h * 0.75); g.fill();
  g.strokeStyle = ink; g.lineWidth = 4; g.beginPath(); g.moveTo(f * 0.1, h * 0.7); g.lineTo(f * 0.9, h * 0.7); g.stroke();
  // 戴帽子的小人偶（簡化圖案）
  const [x, y] = [f * 0.72, h * 0.2];
  g.fillStyle = ink; g.beginPath(); g.ellipse(x, y + 8, 74, 70, 0, 0, 7); g.fill();
  g.fillStyle = '#fbdcc0'; g.beginPath(); g.ellipse(x, y + 22, 56, 46, 0, 0, 7); g.fill();
  g.fillStyle = mark; g.beginPath(); g.ellipse(x, y - 30, 70, 26, -0.12, Math.PI, 0); g.fill(); g.fillRect(x - 76, y - 34, 152, 12);
  g.fillStyle = '#2a2320'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * 21, y + 16, 6, 9, 0, 0, 7); g.fill(); }
  g.strokeStyle = '#a63a2c'; g.lineWidth = 5; g.beginPath(); g.arc(x, y + 28, 18, 0.3, Math.PI - 0.3); g.stroke();
  // 下方一排小圓標
  for (let i = 0; i < 4; i++) {
    g.fillStyle = label; g.beginPath(); g.arc(f * (0.2 + i * 0.2), h * 0.855, 22, 0, 7); g.fill();
    g.strokeStyle = ink; g.lineWidth = 3; g.stroke();
  }
  if (front) g.drawImage(front, 0, 0, f, h);
  // 背面：成分表、條碼、中間的背封
  g.fillStyle = label; g.fillRect(f * 1.1, h * 0.14, f * 0.34, h * 0.7); g.fillRect(f * 1.56, h * 0.14, f * 0.34, h * 0.46);
  g.fillStyle = '#7d8580';
  for (let i = 0; i < 22; i++) g.fillRect(f * 1.13, h * (0.17 + i * 0.03), f * (0.16 + ((i * 7) % 5) * 0.025), 6);
  for (let i = 0; i < 14; i++) g.fillRect(f * 1.59, h * (0.17 + i * 0.03), f * (0.15 + ((i * 5) % 4) * 0.03), 6);
  g.fillStyle = '#ffffff'; g.fillRect(f * 1.58, h * 0.66, f * 0.3, h * 0.17);
  g.fillStyle = '#17181a'; for (let i = 0, p = f * 1.61; p < f * 1.85; i++) { const t = 2 + (i * 7) % 5; g.fillRect(p, h * 0.68, t, h * 0.13); p += t + 3 + (i * 3) % 4; }
  g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(f * 1.49, 0, f * 0.02, h);
  // 兩端熱封的橫紋
  for (const y0 of [0, h * 0.96]) for (let i = 0; i < 7; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.35)' : 'rgba(0,40,0,0.22)'; g.fillRect(0, y0 + i * h * 0.0058, w, h * 0.0058); }
}
const kuaikuai = (front) => canvasTexture(1024, 736, (g, w, h) => snackPrint(g, w, h, { base: '#64b400', light: '#64b400', label: '#f4f5f6', ink: '#2b2f80', mark: '#d6202b', front }));
const pouch = () => canvasTexture(1024, 736, (g, w, h) => snackPrint(g, w, h, { base: '#d2d2d2', light: '#f2f2f2', label: '#ffffff', ink: '#6a6a6a', mark: '#8a8a8a' })); // 灰階，由擺放位置的顏色染色

// 顏色存在頂點色裡；光影全部來自 Blender 烘焙的光照貼圖，場景裡沒有即時燈光
const std = (o) => new THREE.MeshStandardMaterial(o);
const basic = (o) => new THREE.MeshBasicMaterial({ toneMapped: false, ...o });
const DOUBLE = { side: THREE.DoubleSide };

const floor = () => canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = '#cbccc6'; g.fillRect(0, 0, w, h);
  // 淡色流紋：只留一點點深淺，遠看是均勻的亮面地板
  for (let i = 0; i < 1400; i++) {
    const v = (i * 7919) % 100;
    g.fillStyle = v < 50 ? 'rgba(255,255,250,0.05)' : 'rgba(120,120,110,0.03)';
    g.beginPath(); g.ellipse((i * 193.7) % w, (i * 71.3) % h, 4 + v % 13, 1 + v % 3, v, 0, 7); g.fill();
  }
}, true);

const ceiling = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#e4e5e2'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(140,140,135,0.25)';
  for (let i = 0; i < 420; i++) g.fillRect((i * 97.3) % w, (i * 53.9) % h, 1.6, 1.6);
  g.strokeStyle = '#a3a8a8'; g.lineWidth = 9; g.strokeRect(0, 0, w, h);
}, true);

const louver = () => canvasTexture(256, 128, (g, w, h) => {
  g.fillStyle = '#6f757a'; g.fillRect(0, 0, w, h);
  for (const y of [8, 70]) {
    g.fillStyle = '#dfe6ec'; g.fillRect(6, y, w - 12, 50);
    g.fillStyle = '#a5b0b9'; for (let x = 6; x < w; x += 20) g.fillRect(x, y, 6, 50);
    g.fillStyle = '#ffffff'; g.fillRect(6, y + 19, w - 12, 10);
  }
});

const vent = () => canvasTexture(128, 128, (g, w, h) => {
  g.fillStyle = '#d8d9d4'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9; i++) { g.fillStyle = '#74797a'; g.fillRect(14, 16 + i * 11, w - 28, 5); }
});

const wire = () => canvasTexture(256, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h); g.strokeStyle = '#c9ced2'; g.lineWidth = 5;
  for (let i = 0; i <= 16; i++) { g.beginPath(); g.moveTo(i * 16, 0); g.lineTo(i * 16, h); g.stroke(); }
  g.lineWidth = 9; for (const y of [4, 128, 252]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
}, true);

// 網椅的網布：5 cm 一格，格內 10 × 10 個網眼
const weave = () => canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = 'rgba(255,255,255,1)'; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'destination-out';
  const s = w / 10;
  for (let r = 0; r < 10; r++) for (let c = 0; c < 10; c++) { g.beginPath(); g.ellipse((c + (r % 2 ? 0.5 : 0)) * s + s / 2, (r + 0.5) * s, s * 0.34, s * 0.27, 0, 0, 7); g.fill(); }
}, true);

const MATERIALS = {
  matte: () => std({ vertexColors: true, roughness: 0.85 }),
  satin: () => std({ vertexColors: true, roughness: 0.42 }),
  leather: () => std({ vertexColors: true, roughness: 0.5 }),
  metal: () => std({ vertexColors: true, roughness: 0.36, metalness: 0.45 }),
  wall: () => std({ vertexColors: true, roughness: 0.95 }),
  floor: () => std({ roughness: 0.2, map: floor() }),
  ceiling: () => std({ roughness: 0.95, map: ceiling() }),
  vent: () => std({ roughness: 0.8, map: vent() }),
  wire: () => std({ metalness: 0.5, roughness: 0.4, alphaTest: 0.35, map: wire(), ...DOUBLE }),
  screenOff: () => std({ color: 0x0c0d10, roughness: 0.32 }),
  glass: () => std({ color: 0xbfd0d2, roughness: 0.08, transparent: true, opacity: 0.18, depthWrite: false, ...DOUBLE }),
  frosted: () => std({ color: 0x7d9c9a, roughness: 0.6, transparent: true, opacity: 0.82, emissive: 0x55706e, ...DOUBLE }),
  slab: () => basic({ color: 0xc3c9ce }),
  cut: () => basic({ color: 0xa9b1b8 }), // 俯瞰時牆與柱的切面、牆上物件的背面
  glow: () => basic({ color: 0xffffff }),
  hall: () => std({ vertexColors: true, roughness: 0.6 }), // 門外走廊
  hallGlow: () => basic({ color: 0xffffff }),
  daylight: () => basic({ color: 0xf4f9fc }), // 俯瞰時的窗；走動時換成窗外的實景
  outside: () => basic(), // 顏色與光影都在貼圖裡
  leaves: () => basic({ vertexColors: true, ...DOUBLE }),
  louver: () => basic({ map: louver() }),
  louverOff: () => basic({ map: louver(), color: 0x8a8d90 }),
  // Blender 建的物件；tint 由每個擺放位置的顏色決定
  m_tint: () => std({ side: THREE.DoubleSide, color: 0xffffff, roughness: 0.9 }),
  m_leather: () => std({ roughness: 0.42 }),
  m_plastic: () => std({ roughness: 0.45 }),
  m_dark: () => std({ roughness: 0.75 }),
  m_chrome: () => std({ roughness: 0.25, metalness: 0.8 }),
  m_white: () => std({ roughness: 0.6, ...DOUBLE }),
  m_grey: () => std({ roughness: 0.7 }),
  m_mint: () => std({ roughness: 0.35, ...DOUBLE }),
  m_bun: () => std({ roughness: 0.7 }),
  m_film: () => std({ roughness: 0.22, transparent: true, opacity: 0.55, depthWrite: false, ...DOUBLE }), // 半透明塑膠袋
  m_inside: () => std({ roughness: 0.95 }),
  m_coffee: () => std({ roughness: 0.12 }),
  m_blade: () => std({ roughness: 0.3 }),
  m_pic: () => std({ roughness: 0.4 }),
  m_pouch: () => std({ roughness: 0.3, map: pouch() }),
  m_weave: () => std({ roughness: 0.8, map: weave(), transparent: true, ...DOUBLE }),
};
for (const [name, [w, h, draw]] of Object.entries(pictures)) {
  const make = name === 'exit' ? basic : (o) => std({ roughness: 0.8, ...o });
  MATERIALS[`pic_${name}`] = () => make({ map: canvasTexture(w, h, draw) });
}

// The lit screens and the front of the snack bag, all cut out of the video; replace the files in screens/ to show something else
export async function loadScreens(loader) {
  const front = (await loader.loadAsync(kuaikuaiUrl)).image;
  MATERIALS.m_snack = () => std({ roughness: 0.3, map: kuaikuai(front) });
  await Promise.all(Object.entries({ browser: browserUrl, datacenter: datacenterUrl, code: codeUrl, code2: code2Url, desktop: desktopUrl, wallpaper: wallpaperUrl }).map(async ([name, url]) => {
    const map = await loader.loadAsync(url);
    map.colorSpace = THREE.SRGBColorSpace;
    map.flipY = false; // glTF uv
    map.anisotropy = 16;
    MATERIALS[`screen_${name}`] = () => basic({ map });
  }));
}

// The lightmap already holds all diffuse light, so the environment only adds reflections, and less of
// them where little light arrives (under desks, inside corners).
const REFLECTIONS_ONLY = THREE.ShaderChunk.lights_fragment_maps
  .replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')
  + `
#if defined( USE_LIGHTMAP ) && defined( RE_IndirectSpecular )
  radiance *= smoothstep( 0.0, 0.3, dot( lightMapTexel.rgb, vec3( 0.333 ) ) );
#endif
`;

export function createMaterial(name, { source, light, intensity }) {
  const material = MATERIALS[name]();
  material.name = name;
  if (name.startsWith('m_') && !/^m_(tint|snack|pouch|film)$/.test(name)) material.color.copy(source.color);
  if (name === 'outside') material.map = light;
  if (light && material.isMeshStandardMaterial) {
    material.lightMap = light;
    material.lightMapIntensity = intensity;
    material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', REFLECTIONS_ONLY); };
  }
  return material;
}
