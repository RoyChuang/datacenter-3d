import { SIGHT } from '../rules.js';
import { NEST } from './place.js';

// What is drawn over the picture: stars, map, arrows, messages, panels
const $ = (s) => document.querySelector(s), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const RED = '#ff4b3a', AMBER = '#ffc043', GREEN = '#4de08a', CREAM = '#fff3df';

export function createHud(nav) {
  const el = { hud: $('#hud'), stars: [...$('#stars').children], box: $('#stars'), state: $('#state'), cool: $('#cool'), points: $('#points'), food: $('#food'), armour: [...$('#armour').children], armourBox: $('#armour'), toast: $('#toast'), pads: $('#pads'), stick: $('#stick'), tap: $('#tap'), panel: $('#panel') };
  const map = $('#map').getContext('2d'), over = $('#over'), pen = over.getContext('2d'), SIZE = 232, VIEW = 4.6, scale = SIZE / 2 / VIEW;
  const text = (node, t) => { if (node.textContent !== t) node.textContent = t; };
  const set = (node, name, on) => { if (node.classList.contains(name) !== on) node.classList.toggle(name, on); };

  // The floor people can stand on, once
  const plan = document.createElement('canvas'); plan.width = nav.nx; plan.height = nav.nz;
  { const g = plan.getContext('2d'), d = g.createImageData(nav.nx, nav.nz); for (let i = 0; i < nav.open.length; i++) { const on = nav.open[i]; d.data.set(on ? [205, 190, 165, 255] : [92, 76, 62, 255], i * 4); } g.putImageData(d, 0, 0); }

  function chart({ hero, yaw, guards, wanted, meals, home, time }) {
    const g = map, c = Math.cos(yaw), s = Math.sin(yaw);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, SIZE, SIZE); g.save(); g.beginPath(); g.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, 7); g.clip(); g.fillStyle = '#5c4c3e'; g.fillRect(0, 0, SIZE, SIZE);
    // Up on the map is where the camera looks
    g.setTransform(scale * c, scale * s, -scale * s, scale * c, SIZE / 2, SIZE / 2); g.translate(-hero.x, -hero.z);
    g.imageSmoothingEnabled = false; g.drawImage(plan, nav.x, nav.z, nav.nx * nav.cell, nav.nz * nav.cell);
    if (wanted.last) { const on = wanted.state === 'hunted'; g.globalAlpha = on ? 0.3 : 0.2 + 0.15 * Math.sin(time * 7); g.fillStyle = on ? RED : AMBER; g.beginPath(); g.arc(wanted.last.x, wanted.last.z, wanted.radius, 0, 7); g.fill(); g.globalAlpha = 1; g.lineWidth = 0.05; g.strokeStyle = g.fillStyle; g.stroke(); }
    for (const p of guards) {
      const col = p.hunting ? RED : p.mark === '?' ? '#ff9a2e' : CREAM, a = Math.PI / 2 - p.gaze.yaw;
      g.globalAlpha = p.stagger > 0 ? 0 : 0.45; g.fillStyle = col; g.beginPath(); g.moveTo(p.eye.x, p.eye.z); g.arc(p.eye.x, p.eye.z, p.sit > 0.5 ? 1.6 : 3.2, a - SIGHT.aside, a + SIGHT.aside); g.fill(); g.globalAlpha = 1;
      g.beginPath(); g.arc(p.at.x, p.at.z, 0.22, 0, 7); g.fill(); g.lineWidth = 0.06; g.strokeStyle = '#1b130d'; g.stroke();
    }
    g.restore(); g.save(); g.beginPath(); g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 3, 0, 7); g.clip();
    const spot = (p, col, r, square) => { const dx = (p.x - hero.x) * scale, dz = (p.z - hero.z) * scale; let x = dx * c - dz * s, y = dx * s + dz * c; const l = Math.hypot(x, y), m = SIZE / 2 - 12; if (l > m) { x *= m / l; y *= m / l; } g.fillStyle = col; g.strokeStyle = '#1b130d'; g.lineWidth = 3; g.beginPath(); if (square) g.rect(SIZE / 2 + x - r, SIZE / 2 + y - r, r * 2, r * 2); else g.arc(SIZE / 2 + x, SIZE / 2 + y, r, 0, 7); g.fill(); g.stroke(); };
    for (const f of meals) if (f.left > 0) spot(f, AMBER, 6);
    spot(NEST, home ? GREEN : '#1b130d', home ? 9 : 7, true);
    const a = yaw - hero.yaw + Math.PI; g.translate(SIZE / 2, SIZE / 2); g.rotate(a); g.fillStyle = '#58b7ff'; g.strokeStyle = '#1b130d'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
  }

  // Arrows at the edge of the screen: who is after the roach, and where to go next
  let ratio = 1;
  function resize() { ratio = Math.min(devicePixelRatio, 2); over.width = innerWidth * ratio; over.height = innerHeight * ratio; }
  function arrows(list) {
    const g = pen, W = innerWidth, H = innerHeight; g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, W, H);
    for (const { p, color, label, alpha = 1, here } of list) { // p: clip space; z > 1 is behind the camera
      const back = p.z > 1; let x = p.x * (back ? -1 : 1), y = p.y * (back ? -1 : 1);
      if (!back && Math.abs(x) < 0.94 && Math.abs(y) < 0.9) { if (here) { g.font = "900 14px 'Noto Sans TC', 'PingFang TC', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = '#1b130d'; g.fillStyle = color; const tx = clamp(W / 2 + (x * W) / 2, 50, W - 50), ty = clamp(H / 2 - (y * H) / 2, 222, H - 265); g.strokeText(label, tx, ty); g.fillText(label, tx, ty); } continue; }
      const k = 1 / Math.max(Math.abs(x), Math.abs(y), 1e-3); x *= k; y *= k; if (back && y > -0.2) y = -Math.abs(y);
      const px = clamp(W / 2 + (x * W) / 2, 30, W - 30), py = clamp(H / 2 - (y * H) / 2, 222, H - 265), a = Math.atan2(-(y * H), x * W);
      g.save(); g.globalAlpha = alpha; g.translate(px, py); g.save(); g.rotate(a); g.fillStyle = color; g.strokeStyle = '#1b130d'; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); g.moveTo(17, 0); g.lineTo(-7, 12); g.lineTo(-2, 0); g.lineTo(-7, -12); g.closePath(); g.stroke(); g.fill(); g.restore();
      if (label) { g.font = "900 14px 'Noto Sans TC', 'PingFang TC', sans-serif"; g.textAlign = 'center'; g.textBaseline = 'middle'; const ox = -Math.cos(a) * (20 + g.measureText(label).width / 2), oy = -Math.sin(a) * 24; g.strokeText(label, ox, oy); g.fillStyle = color; g.fillText(label, ox, oy); } g.restore();
    }
  }

  let quiet = 0;
  return {
    el, chart, resize, arrows,
    show(on) { el.hud.hidden = el.pads.hidden = el.stick.hidden = !on; if (!on) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.clearRect(0, 0, over.width, over.height); el.tap.hidden = true; } },
    status(dt, { chase, guards, points, eaten, need, dashing, home }) {
      const w = chase.wanted, n = w.stars, odd = guards.some((g) => g.mark === '?');
      el.stars.forEach((s, i) => { set(s, 'on', i < n); s.hidden = i >= w.top; }); set(el.box, 'lost', w.state === 'lost'); el.box.setAttribute('aria-label', `通緝 ${n} 顆星`);
      const near = chase.inside ? '殺蟲劑！快離開' : chase.dead ? '裝死中' : w.state === 'hunted' ? '被盯上了，甩掉視線！' : w.state === 'lost' ? (chase.hero?.hidden ? '躲得好，別出去' : '他們在找你，躲起來') : odd ? '有人起疑了' : home ? '回巢穴' : '沒人注意';
      text(el.state, near); set(el.state, 'bad', w.state === 'hunted' || chase.inside); set(el.state, 'odd', w.state === 'lost' || (w.state === 'calm' && odd));
      el.cool.style.visibility = w.state === 'lost' ? 'visible' : 'hidden'; el.cool.firstElementChild.style.transform = `scaleX(${w.share})`;
      text(el.points, String(points)); text(el.food, `食物 ${eaten}/${need}`); el.armour.forEach((a, i) => set(a, 'off', i >= chase.armour)); el.armourBox.setAttribute('aria-label', `護甲剩 ${chase.armour} 片`);
      set(el.stick, 'dash', dashing);
      const cup = chase.cup; el.tap.hidden = !cup; el.pads.style.visibility = el.stick.style.visibility = cup ? 'hidden' : ''; if (cup) { el.tap.style.setProperty('--got', cup.got); el.tap.style.setProperty('--left', cup.left / cup.whole); }
      document.body.style.setProperty('--gas', chase.gas.toFixed(2)); quiet -= dt; if (quiet < 0) set(el.toast, 'on', false);
    },
    say(t, kind = '', secs = 1.8) { el.toast.textContent = t; el.toast.className = `on ${kind}`; el.toast.style.animation = 'none'; void el.toast.offsetWidth; el.toast.style.animation = ''; quiet = secs; },
    flash() { document.body.classList.remove('hurt'); void document.body.offsetWidth; document.body.classList.add('hurt'); },
    panel(html, wire) { el.panel.hidden = !html; if (html) { el.panel.innerHTML = html; wire?.(el.panel); } },
  };
}
