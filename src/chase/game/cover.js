// The title on the cover: two rows of worn steel with chips and scratches, a streak of insecticide across them, and two
// feelers that grow out of the last character. Drawn here, from nothing but the font of the page.
export const TITLE = '進擊的卡克洛奇';
const FONT = "'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif", W = 1200, H = 620;
// Character, left edge, baseline, size
const LETTERS = [['進', 46, 306, 222], ['擊', 268, 306, 222], ['的', 494, 300, 138], ['卡', 34, 584, 288], ['克', 310, 584, 288], ['洛', 586, 584, 288], ['奇', 862, 584, 288]];
// From the head to the tip: four points of a curve each
const FEELERS = [[[984, 352], [962, 232], [880, 128], [704, 122]], [[1026, 352], [1032, 226], [1078, 112], [1182, 66]]];
const SPRAY = { from: [-20, 508], to: [1230, 236], wide: 46 };
const TAU = Math.PI * 2;

const dice = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
const sheet = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
// A splinter: a few corners round a point
function chip(g, r, x, y, size) {
  const n = 4 + Math.floor(r() * 3), first = r() * TAU; g.beginPath();
  for (let i = 0; i < n; i++) { const a = first + (i / n) * TAU, d = size * (0.45 + 0.55 * r()); g.lineTo(x + d * Math.cos(a) * 1.4, y + d * Math.sin(a)); }
  g.closePath(); g.fill();
}
const curve = (p, t) => [0, 1].map((k) => { const u = 1 - t; return u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]; });

function letters(r) {
  const [c, g] = sheet();
  g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = 'miter'; g.miterLimit = 3; g.textBaseline = 'alphabetic';
  for (const [text, x, y, size] of LETTERS) { g.font = `900 ${size}px ${FONT}`; g.lineWidth = size * 0.022; g.fillText(text, x, y); g.strokeText(text, x, y); }
  for (const p of FEELERS) for (let i = 0; i <= 220; i++) { const t = i / 220, [x, y] = curve(p, t); g.beginPath(); g.arc(x, y, 11 - 7.5 * t, 0, TAU); g.fill(); }
  // What is missing
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = 3; for (const p of FEELERS) for (let i = 1; i < 15; i++) { const t = i / 15, [x, y] = curve(p, t), [a, b] = curve(p, t + 0.01), l = Math.hypot(a - x, b - y); g.beginPath(); g.moveTo(x - ((b - y) / l) * 14, y + ((a - x) / l) * 14); g.lineTo(x + ((b - y) / l) * 14, y - ((a - x) / l) * 14); g.stroke(); }
  for (let i = 0; i < 230; i++) chip(g, r, r() * W, 90 + r() * (H - 90), 1.5 + 5 * r() ** 3);
  for (const [x, y, far] of [[52, 584, 60], [300, 130, 42], [590, 350, 44], [1136, 588, 66], [866, 470, 36], [60, 150, 34]]) for (let i = 0; i < 34; i++) { const a = r() * TAU, d = far * r(); chip(g, r, x + d * Math.cos(a) * 1.3, y + d * Math.sin(a) * 0.7, 2 + 9 * r() * (1 - d / far)); }
  for (let i = 0; i < 24; i++) { const x = r() * W, y = 110 + r() * 480, l = 60 + 260 * r() ** 2; g.globalAlpha = 0.35 + 0.6 * r(); g.lineWidth = 0.6 + 1.8 * r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y - l * (0.16 + 0.12 * r())); g.stroke(); }
  g.globalAlpha = 1;
  return [c, g];
}

// Light from above on each row, brushed, stained at the foot
function steel(g, r) {
  g.globalCompositeOperation = 'source-atop';
  for (const [top, foot] of [[40, 322], [322, H]]) {
    const light = g.createLinearGradient(0, top, 0, foot); for (const [at, c] of [[0, '#fbf6ea'], [0.42, '#cfc8ba'], [0.56, '#98907f'], [0.6, '#bdb5a5'], [1, '#6d6252']]) light.addColorStop(at, c);
    g.fillStyle = light; g.fillRect(0, top, W, foot - top);
  }
  for (let i = 0; i < 900; i++) { const dark = r() < 0.62; g.globalAlpha = 0.04 + 0.16 * r(); g.fillStyle = dark ? '#1a130c' : '#ffffff'; g.fillRect(r() * W, r() * H, 8 + 90 * r() ** 2, 0.8 + 1.4 * r()); }
  for (let i = 0; i < 1500; i++) { g.globalAlpha = 0.08 + 0.3 * r(); g.fillStyle = r() < 0.75 ? '#1d150d' : '#fffaf0'; chip(g, r, r() * W, r() * H, 1 + 4.5 * r() ** 2); }
  g.globalAlpha = 1;
}

// Along the streak: 0..1 on the way, -1..1 to the side
const on = (t, s) => { const { from, to, wide } = SPRAY, l = Math.hypot(to[0] - from[0], to[1] - from[1]), w = wide * (0.3 + 0.9 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.7); return [from[0] + (to[0] - from[0]) * t - ((to[1] - from[1]) / l) * s * w, from[1] + (to[1] - from[1]) * t + ((to[0] - from[0]) / l) * s * w - 26 * Math.sin(Math.PI * t)]; };
function streak(g, r) {
  const rim = []; for (let i = 0; i <= 90; i++) rim.push(on(i / 90, -0.75 + 0.45 * r())); for (let i = 90; i >= 0; i--) rim.push(on(i / 90, 0.75 - 0.5 * r()));
  const wet = g.createLinearGradient(0, 0, W, 0); for (const [at, c] of [[0, '#6fbf16'], [0.35, '#c4f542'], [0.7, '#8fe01f'], [1, '#4f9410']]) wet.addColorStop(at, c);
  g.fillStyle = wet; g.globalAlpha = 0.92; g.beginPath(); rim.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill();
  // Runs down
  for (const t of [0.13, 0.31, 0.37, 0.58, 0.79, 0.86]) { const [x, y] = on(t, 0.3), l = 34 + 76 * r(), w = 3 + 4 * r(); g.fillRect(x - w, y, w * 2, l); g.beginPath(); g.arc(x, y + l, w * 1.5, 0, TAU); g.fill(); }
  g.globalAlpha = 0.5; g.strokeStyle = '#f2ffd0'; g.lineWidth = 2.5; g.beginPath(); for (let i = 6; i <= 84; i++) { const p = on(i / 90, -0.35 + 0.05 * Math.sin(i)); if (i % 17 < 2) g.moveTo(...p); else g.lineTo(...p); } g.stroke();
  g.globalAlpha = 1;
}
function mist(g, r) { // what misses the letters
  g.fillStyle = '#a8ea2c'; for (let i = 0; i < 520; i++) { const t = r(), s = (r() + r() + r() - 1.5) * 3.4, [x, y] = on(t, s); g.globalAlpha = (0.15 + 0.6 * r()) / (1 + s * s * 0.5); g.beginPath(); g.arc(x, y, 0.7 + 3.2 * r() ** 4, 0, TAU); g.fill(); } g.globalAlpha = 1;
}

function draw(canvas) {
  const g = canvas.getContext('2d'), r = dice(7), [face, f] = letters(r), [back, b] = sheet(), [edge, e] = sheet();
  steel(f, r); streak(f, r); f.globalCompositeOperation = 'source-over';
  b.drawImage(face, 0, 0); b.globalCompositeOperation = 'source-in'; b.fillStyle = '#120c07'; b.fillRect(0, 0, W, H);
  // A bright upper edge
  e.drawImage(face, 0, 0); e.globalCompositeOperation = 'destination-out'; e.drawImage(face, 1, 3.5); e.globalCompositeOperation = 'source-in'; e.fillStyle = '#fffdf4'; e.fillRect(0, 0, W, H);
  g.clearRect(0, 0, W, H); g.save();
  g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 30; g.shadowOffsetY = 10; g.drawImage(back, 0, 0); g.shadowColor = 'transparent';
  for (let a = 0; a < 12; a++) g.drawImage(back, 5 * Math.cos((a / 12) * TAU), 5 * Math.sin((a / 12) * TAU)); for (let i = 1; i <= 9; i++) g.drawImage(back, i * 0.5, i); // as thick as it is
  mist(g, r); g.drawImage(face, 0, 0); g.globalAlpha = 0.75; g.drawImage(edge, 0, 0); g.restore();
}

// A canvas to put into a heading. It is drawn again as soon as the font is there
export function createLogo() {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; canvas.setAttribute('aria-hidden', 'true'); draw(canvas);
  document.fonts?.load?.(`900 100px 'Noto Sans TC'`, TITLE).then((found) => { if (found.length) draw(canvas); }, () => {});
  return canvas;
}
