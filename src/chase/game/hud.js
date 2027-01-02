import { EXPERT, HERO, SIGHT } from '../rules.js';
import { money } from './damage.js';
import { NEST } from './place.js';

// What is drawn over the picture: stars, map, arrows, messages, panels
const $ = (s) => document.querySelector(s);
const RED = '#ff4b3a', AMBER = '#ffc043', GREEN = '#4de08a', CREAM = '#fff3df', HEAT = ['#4de08a', '#a8ee4a', '#ffe14a', '#ffb53a', '#ff8a3a'];

export function createHud(nav) {
  const el = { hud: $('#hud'), jump: $('#jump'), marks: $('#marks'), stars: [...$('#stars').children], box: $('#stars'), state: $('#state'), cool: $('#cool'), points: $('#points'), food: $('#food'), loss: $('#loss'), sum: $('#loss b'), worth: $('#worth'), kick: $('#kick'), health: $('#health'), armour: $('#armour'), keys: $('#keys'), toast: $('#toast'), combo: $('#combo'), intro: $('#intro'), pads: $('#pads'), stick: $('#stick'), tap: $('#tap'), sun: $('#sun'), flash: $('#flash'), sight: $('#sight'), from: $('#tap span'), panel: $('#panel'), tools: $('#tools'), pause: $('#pause'), mute: $('#mute') };
  const map = $('#map').getContext('2d'), SIZE = 232, VIEW = 4.6, scale = SIZE / 2 / VIEW;
  const text = (node, t) => { if (node.textContent !== t) node.textContent = t; };
  const bar = (node, name, share) => { const v = share.toFixed(3); if (node.was === v) return; node.was = v; node.style.setProperty('--left', v); set(node, 'none', share <= 0); node.setAttribute('aria-label', `${name} ${Math.ceil(share * 100)}%`); };
  const set = (node, name, on) => { if (node.classList.contains(name) !== !!on) node.classList.toggle(name); };

  // The floor people can stand on, once
  const plan = document.createElement('canvas'); plan.width = nav.nx; plan.height = nav.nz;
  { const g = plan.getContext('2d'), d = g.createImageData(nav.nx, nav.nz); for (let i = 0; i < nav.open.length; i++) { const on = nav.open[i]; d.data.set(on ? [205, 190, 165, 255] : [92, 76, 62, 255], i * 4); } g.putImageData(d, 0, 0); }

  function chart({ hero, yaw, guards, wanted, meals, boxes, home, time }) {
    const g = map, c = Math.cos(yaw), s = Math.sin(yaw);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, SIZE, SIZE); g.save(); g.beginPath(); g.arc(SIZE / 2, SIZE / 2, SIZE / 2, 0, 7); g.clip(); g.fillStyle = '#5c4c3e'; g.fillRect(0, 0, SIZE, SIZE);
    // Up on the map is where the camera looks
    g.setTransform(scale * c, scale * s, -scale * s, scale * c, SIZE / 2, SIZE / 2); g.translate(-hero.x, -hero.z);
    g.imageSmoothingEnabled = false; g.drawImage(plan, nav.x, nav.z, nav.nx * nav.cell, nav.nz * nav.cell);
    if (wanted.last) { const on = wanted.state === 'hunted'; g.globalAlpha = on ? 0.3 : 0.2 + 0.15 * Math.sin(time * 7); g.fillStyle = on ? RED : AMBER; g.beginPath(); g.arc(wanted.last.x, wanted.last.z, wanted.radius, 0, 7); g.fill(); g.globalAlpha = 1; g.lineWidth = 0.05; g.strokeStyle = g.fillStyle; g.stroke(); }
    // How far the goggles of the exterminator see through everything
    for (const p of guards) if (p.role === 'expert' && !p.coming && !p.going && p.blind <= 0 && p.empty <= 0) { g.fillStyle = g.strokeStyle = p.through ? RED : GREEN; g.globalAlpha = p.through ? 0.2 + 0.1 * Math.sin(time * 14) : 0.13; g.beginPath(); g.arc(p.at.x, p.at.z, EXPERT.reach, 0, 7); g.fill(); g.globalAlpha = 0.9; g.lineWidth = 0.07; g.setLineDash([0.28, 0.18]); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
    for (const p of guards) {
      const col = p.hunting ? RED : p.mark === '?' ? '#ff9a2e' : CREAM, a = Math.PI / 2 - p.gaze.yaw;
      g.globalAlpha = p.stagger > 0 || p.blind > 0 ? 0 : 0.45; g.fillStyle = col; g.beginPath(); g.moveTo(p.eye.x, p.eye.z); g.arc(p.eye.x, p.eye.z, p.sit > 0.5 ? 1.6 : 3.2, a - SIGHT.aside, a + SIGHT.aside); g.fill(); g.globalAlpha = 1;
      g.beginPath(); g.arc(p.at.x, p.at.z, p.role ? 0.3 : 0.22, 0, 7); g.fill(); g.lineWidth = p.role ? 0.12 : 0.06; g.strokeStyle = '#1b130d'; g.stroke();
    }
    g.restore(); g.save(); g.beginPath(); g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 3, 0, 7); g.clip();
    const spot = (p, col, r, square) => { const dx = (p.x - hero.x) * scale, dz = (p.z - hero.z) * scale; let x = dx * c - dz * s, y = dx * s + dz * c; const l = Math.hypot(x, y), m = SIZE / 2 - 12; if (l > m) { x *= m / l; y *= m / l; } g.fillStyle = col; g.strokeStyle = '#1b130d'; g.lineWidth = 3; g.beginPath(); if (square) g.rect(SIZE / 2 + x - r, SIZE / 2 + y - r, r * 2, r * 2); else g.arc(SIZE / 2 + x, SIZE / 2 + y, r, 0, 7); g.fill(); g.stroke(); };
    for (const f of meals) if (f.left > 0) spot(f, AMBER, 6);
    for (const b of boxes) spot(b, '#4aa3ff', 6, true);
    spot(NEST, home ? GREEN : '#1b130d', home ? 9 : 7, true);
    const a = yaw - hero.yaw + Math.PI; g.translate(SIZE / 2, SIZE / 2); g.rotate(a); g.fillStyle = '#58b7ff'; g.strokeStyle = '#1b130d'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
  }

  // ---------------- arrows and labels ----------------
  // Who is after the roach, and where to go next. A label sits on its target; what is outside the picture or behind
  // something of the interface gets an arrow. None may touch another one or anything else on the screen: an arrow takes
  // the first free place on the way from the edge to the middle
  const GAP = 6, TIP = 17, MIDDLE = 50, TURNS = [0, 0.14, -0.14, 0.3, -0.3, 0.5, -0.5, 0.75, -0.75, 1.1, -1.1], NUDGES = [0, -10, 10, -20, 20, -32, 32, -46, 46]; // px, rad
  const fixed = [...document.querySelectorAll('#map, #wanted, #score, #duel, #toast, #keys, #stick, #pads button, #sun, #tools button, #tap')], boxes = [], marks = []; // boxes: left, top, right, bottom of everything that is taken
  const room = { left: 0, top: 0, right: 0, bottom: 0 }, seat = { x: 0, y: 0 }, tail = { x: 0, y: 0 }; let W = 0, H = 0, still = 0, due = 0, last = 0;
  const take = (x, y, w, h) => { boxes.push(x - w - GAP, y - h - GAP, x + w + GAP, y + h + GAP); }; // w, h: half the size, here and below
  function measure() {
    const hud = el.hud.getBoundingClientRect(); W = innerWidth; H = innerHeight; for (const k in room) room[k] = hud[k]; boxes.length = 0;
    for (const e of fixed) { const r = e.getBoundingClientRect(); if (r.width && !(e === el.toast && quiet < 0)) take((r.left + r.right) / 2, (r.top + r.bottom) / 2, r.width / 2, r.height / 2); }
    still = boxes.length;
  }
  function free(x, y, w, h) {
    if (x - w < room.left || x + w > room.right || y - h < room.top || y + h > room.bottom) return false;
    for (let i = 0; i < boxes.length; i += 4) if (x + w > boxes[i] && y + h > boxes[i + 1] && x - w < boxes[i + 2] && y - h < boxes[i + 3]) return false;
    return true;
  }
  const clear = (x, y, w, h) => (Math.abs(x - W / 2) > w + MIDDLE || Math.abs(y - H / 2) > h + MIDDLE) && free(x, y, w, h); // nor over the roach
  const reach = (w, h, c, s) => Math.min(w / (Math.abs(c) || 1e-6), h / (Math.abs(s) || 1e-6)); // from the middle of a box to its edge
  function behind(o, x, y) { const d = reach(TIP + o.w, TIP + o.h, o.c, o.s) + 1; tail.x = x - o.c * d; tail.y = y - o.s * d; return tail; } // the label of an arrow
  const fits = (o, x, y) => (o.here ? free(x, y, o.w, o.h) : clear(x, y, TIP, TIP) && clear(behind(o, x, y).x, tail.y, o.w, o.h));
  function find(o, x, y) {
    if (o.here) { for (const dy of NUDGES) for (const dx of NUDGES) if (fits(o, x + dx, y + dy)) { seat.x = x + dx; seat.y = y + dy; return true; } return false; }
    let best = Infinity; const a = Math.atan2(o.s, o.c);
    for (const turn of TURNS) {
      const c = Math.cos(a + turn), s = Math.sin(a + turn), most = reach(W / 2 - TIP, H / 2 - TIP, c, s), cost = Math.abs(turn) * 160;
      for (let r = most; r > TIP && most - r + cost < best; r -= 6) if (fits(o, W / 2 + c * r, H / 2 + s * r)) { best = most - r + cost; seat.x = W / 2 + c * r; seat.y = H / 2 + s * r; }
    }
    return best < Infinity;
  }
  function addMark() {
    const node = document.createElement('div'); node.className = 'mark'; node.innerHTML = '<svg viewBox="-18 -18 36 36"><path d="M17 0L-10 10L-5 0L-10-10Z"/></svg><b></b>'; el.marks.append(node);
    return { node, arrow: node.firstChild, label: node.lastChild, text: '', color: '', w: 0, h: 0, c: 1, s: 0, here: false, shown: false, dx: 0, dy: 0, ax: 0, ay: 0, place: null }; // dx, dy: how far it stands from where it would like to
  }
  // list: [{ p, color, label, alpha, here }], the most important first. p: clip space, z > 1 is behind the camera;
  // here: the label also shows on a target in the picture; says: it is what somebody calls out
  function arrows(list) {
    const now = performance.now(), ease = 1 - Math.exp((last - now) / 80); last = now;
    if (--due < 0) { due = 5; measure(); } boxes.length = still;
    while (marks.length < list.length) marks.push(addMark());
    marks.forEach((o, i) => { o.shown = i < list.length && put(o, list[i], ease); o.place = list[i]?.place ?? null; if (o.node.hidden === o.shown) o.node.hidden = !o.shown; });
  }
  function put(o, { p, color, label, alpha = 1, here, says }, ease) {
    const back = p.z > 1, px = back ? -p.x : p.x, py = back ? -Math.abs(p.y) : p.y, inside = !back && Math.abs(px) < 0.94 && Math.abs(py) < 0.9, x = ((1 + px) * W) / 2, y = ((1 - py) * H) / 2;
    if (inside && !here) { take(x, y, 14, 18); return false; } // has its mark above the head
    if (o.text !== label || o.color !== color) { o.node.hidden = false; o.node.classList.toggle('says', !!says); o.text = o.label.textContent = label; o.color = o.node.style.color = color; o.node.style.opacity = alpha; o.w = o.label.offsetWidth / 2; o.h = o.label.offsetHeight / 2; }
    const l = Math.hypot(px * W, py * H) || 1, was = o.here; o.c = (px * W) / l; o.s = (-py * H) / l; o.here = inside;
    if (!find(o, x, y)) { if (!inside) return false; o.here = false; if (!find(o, x, y)) return false; }
    const r = reach(W / 2 - TIP, H / 2 - TIP, o.c, o.s), wx = o.here ? x : W / 2 + o.c * r, wy = o.here ? y : H / 2 + o.s * r, k = o.shown && was === o.here ? ease : 1;
    o.dx += (seat.x - wx - o.dx) * k; o.dy += (seat.y - wy - o.dy) * k; if (!fits(o, wx + o.dx, wy + o.dy)) { o.dx = seat.x - wx; o.dy = seat.y - wy; }
    let ax = wx + o.dx, ay = wy + o.dy;
    o.ax = ax; o.ay = ay; if (!o.here) { take(ax, ay, TIP, TIP); o.arrow.style.transform = `translate(${ax.toFixed(1)}px, ${ay.toFixed(1)}px) rotate(${Math.atan2(o.s, o.c).toFixed(3)}rad)`; behind(o, ax, ay); ax = tail.x; ay = tail.y; }
    o.lx = ax; o.ly = ay; take(ax, ay, o.w, o.h); o.label.style.transform = `translate(${(ax - o.w).toFixed(1)}px, ${(ay - o.h).toFixed(1)}px)`;
    if (was !== o.here) o.node.classList.toggle('here', o.here);
    return true;
  }

  // The place whose label or arrow is there, or null
  const FINGER = 12, touches = (x, y) => marks.find((o) => o.shown && o.place && ((Math.abs(x - o.lx) < o.w + FINGER && Math.abs(y - o.ly) < o.h + FINGER) || (!o.here && Math.hypot(x - o.ax, y - o.ay) < TIP + FINGER)))?.place ?? null;

  // ---------------- the rest ----------------
  let bill = 0, quiet = 0, hints = 0, opened = 0, focus = 0; const CALM = 400; // ms in which a new panel does not react: that tap was meant for the game
  el.panel.addEventListener('click', (e) => { if (performance.now() - opened < CALM) { e.preventDefault(); e.stopPropagation(); } }, true);
  for (const b of [el.pause, el.mute]) b.addEventListener('mousedown', (e) => e.preventDefault()); // or the space bar would press them again
  const keys = (t) => { text(el.keys, t); hints = 20; due = 0; };
  return {
    chart, arrows, touches, keys, pauseButton: el.pause, muteButton: el.mute,
    resize() { due = 0; for (const o of marks) o.text = ''; },
    show(on) { el.hud.hidden = el.sun.hidden = el.pads.hidden = el.stick.hidden = el.tools.hidden = el.marks.hidden = !on; due = 0; if (!on) { el.tap.hidden = true; el.combo.className = ''; set(el.toast, 'on', false); } },
    status(dt, { chase, guards, loss, need, dashing, home }) {
      bill = loss - bill > 5 ? bill + (loss - bill) * (1 - Math.exp(-6 * dt)) : loss; el.loss.hidden = !loss; text(el.sum, money(bill === loss ? loss : Math.round(bill / 10) * 10)); // it runs up
      const w = chase.wanted, n = w.stars, odd = guards.some((g) => g.mark === '?');
      el.stars.forEach((s, i) => { set(s, 'on', i < n); set(s, 'next', i === n - 1); s.hidden = i >= w.top; }); set(el.box, 'lost', w.state === 'lost'); el.box.setAttribute('aria-label', `通緝 ${n} 顆星`);
      const blind = chase.blind, on = chase.ride && guards[chase.ride.by], swat = on?.swat && !on.swat.done ? on.swat : null, near = chase.glue ? '被黏住了！' : swat ? (swat.kind === 'shake' ? '他在甩腳，往上爬！' : '他要拍了，快換位置！') : chase.inside ? '毒霧！快離開' : blind > 0 ? `全員閃瞎 ${Math.ceil(blind)} 秒` : chase.net.left > 0 ? `全辦公室斷網 ${Math.ceil(chase.net.left)} 秒` : chase.dead ? '裝死中' : chase.pierced ? '透視眼看到你了！跑遠一點' : on && w.state !== 'hunted' ? (on.panic > 0 ? '他嚇壞了，抓緊！' : chase.ride.told ? '他知道你在身上了！' : odd ? '旁邊有人在看，躲到另一側' : '他沒發現你') : w.state === 'hunted' ? '被追殺中！' : w.state === 'lost' ? (chase.goggles < EXPERT.reach + 1 ? '躲著也會被透視，跑遠一點' : chase.hero?.hidden ? '躲得好，別出去' : '這裡太顯眼，星星掉得慢') : odd ? '有人起疑了' : home ? '可以回家了' : '沒人注意';
      text(el.state, near); set(el.state, 'good', blind > 0 || chase.net.left > 0); set(el.state, 'bad', (w.state === 'hunted' && !blind) || chase.inside || !!chase.glue || !!swat); set(el.state, 'odd', (w.state === 'lost' && !blind) || (w.state === 'calm' && odd));
      el.cool.style.visibility = w.state === 'lost' ? 'visible' : 'hidden'; el.cool.firstElementChild.style.transform = `scaleX(${w.share})`;
      text(el.points, chase.fear.toLocaleString('en-US')); text(el.food, home ? '帶回家才算數' : `目標 ${need.toLocaleString('en-US')}`); set(el.food, 'good', home);
      const k = chase.worth, worth = k > 1 ? `×${k.toFixed(1)}` : ''; if (el.worth.textContent !== worth) { set(el.worth, 'pop', false); void el.worth.offsetWidth; set(el.worth, 'pop', true); el.worth.textContent = worth; el.worth.style.color = HEAT[Math.min(HEAT.length - 1, Math.floor(k - 1))]; } bar(el.health, '血量', chase.health / HERO.health); bar(el.armour, '護甲', chase.armour / HERO.armour); set(el.health, 'low', chase.health <= HERO.low && !chase.over);
      set(el.stick, 'dash', dashing);
      const sun = (Math.floor(chase.sun * 100) / 100).toFixed(2); if (el.sun.was !== sun) { el.sun.was = sun; el.sun.style.setProperty('--sun', sun); set(el.sun, 'full', chase.sun >= 1); el.sun.setAttribute('aria-label', chase.sun >= 1 ? '太陽拳，可以放了' : `太陽拳，充能 ${Math.floor(chase.sun * 100)}%`); }
      const cup = chase.over ? null : chase.cup ?? chase.glue; el.tap.hidden = !cup; el.sun.style.visibility = chase.cup ? 'hidden' : ''; el.pads.style.visibility = el.stick.style.visibility = cup ? 'hidden' : ''; if (cup) { el.tap.style.setProperty('--got', cup.got); el.tap.style.setProperty('--left', cup.whole ? cup.left / cup.whole : 0); text(el.from, chase.cup ? '掙脫杯子' : chase.glue.says ?? '掙脫黏蟑紙'); }
      document.body.style.setProperty('--gas', chase.gas.toFixed(2)); quiet -= dt; if (quiet < 0) set(el.toast, 'on', false); hints -= dt; if (hints < 0) text(el.keys, '');
    },
    say(t, kind = '', secs = 1.8) { el.toast.textContent = t; el.toast.className = `on ${kind}`; el.toast.style.animation = 'none'; void el.toast.offsetWidth; el.toast.style.animation = ''; quiet = secs; due = 0; },
    // Around the great light: dark at the rim while it gathers, then white. Both 0..1
    glare(dark, white) { const v = `${dark.toFixed(2)} ${white.toFixed(2)}`; if (el.flash.was === v) return; el.flash.was = v; el.flash.style.setProperty('--dark', dark.toFixed(2)); el.flash.style.setProperty('--white', white.toFixed(2)); },
    // Where the line goes: y 0..1 down the picture, null when there is nothing to aim at; on: it would hold
    sight(y, on) { el.sight.hidden = y === null; if (y === null) return; const v = `${(100 * y).toFixed(1)}%`; if (el.sight.was !== v) el.sight.style.top = el.sight.was = v; set(el.sight, 'on', on); },
    // What the buttons for jumping and kicking do just now
    act(does, kicks) { if (el.kick.was !== kicks) { el.kick.was = kicks; text(el.kick, { kick: '踢', scare: '嚇！', bite: '咬！' }[kicks]); set(el.kick, 'now', kicks !== 'kick'); } if (el.jump.was !== does) { el.jump.was = does; text(el.jump, { jump: '跳', hang: '放開', dodge: '閃！' }[does]); set(el.jump, 'now', does === 'dodge'); } },
    // Something that pays: what, how many in a row, and what it is worth; big: louder
    cheer(what, chain, note, big) {
      quiet = 0; // in place of what has just been said
      el.combo.innerHTML = `<b>${what}</b><span>${note}</span>`; el.combo.style.setProperty('--hot', Math.min(1, (chain - 1) / 4)); el.combo.style.color = HEAT[Math.min(chain, HEAT.length) - 1]; el.combo.className = big ? 'on late' : 'on';
      el.combo.style.animation = 'none'; void el.combo.offsetWidth; el.combo.style.animation = '';
    },
    // Who comes in: a card over the picture, and nothing else of the interface. null: over
    intro(who) { document.body.classList.toggle('show', !!who); el.intro.hidden = !who; el.intro.className = ''; if (!who) return; el.intro.dataset.role = who.role; const [small, b, span, i] = el.intro.children; i.textContent = ''; small.textContent = who.title; b.textContent = who.name; span.textContent = who.says; },
    named() { el.intro.className = 'named'; },
    skips(how) { el.intro.lastElementChild.textContent = how; el.intro.classList.add('skips'); },
    flash() { document.body.classList.remove('hurt'); void document.body.offsetWidth; document.body.classList.add('hurt'); },
    setMuted(on) { el.mute.setAttribute('aria-pressed', String(!on)); },
    // html: one .card; its main button (.go) has the focus as soon as the panel reacts, a second one may be .more
    panel(html, wire) {
      clearTimeout(focus); el.tools.append(el.mute); el.panel.hidden = !html; if (!html) return;
      el.panel.innerHTML = html; el.panel.scrollTop = 0; el.panel.firstElementChild.prepend(el.mute); wire?.(el.panel); opened = performance.now(); focus = setTimeout(() => el.panel.querySelector('.go').focus({ preventScroll: true }), CALM);
    },
  };
}
