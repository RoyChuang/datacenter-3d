import { CanvasTexture, MathUtils, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import { DUEL, Duel, KICKS, LEVELS, NEAR } from '../duel.js';
import { perks } from '../upgrades.js';
import { KICK } from './crawler.js';
import { Foe } from './foe.js';

// The duel in the office after hours: puts the rules (duel.js) and the body of the rival (foe.js) together with the roach, and
// shows what happens. main.js asks it whenever `on`, for everything that is different from the chase.
const START = { x: 7.2, z: 2.05, way: 1, apart: 0.9, from: [5, 8] }; // the aisle in front of the nest: the roach, and the rival so far along it; m between them before they have found each other
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z), UP = V(0, 1, 0), { clamp, smoothstep } = MathUtils;
const LUNGE = 0.85, CLOSE = 0.044; // m/s and m: how it steps up to the rival while it kicks standing
const LOCK = { far: 3.4, lost: 1.6, kick: 2.3, near: 0.28 }; // m up to which one is locked on to it; s without seeing it, until that goes; m from which a kick goes for it, locked on or not; rad next to it where a line still gets it
const GUARD = { near: 0.6, face: 0.45 }; // m from which on it has its fists up, and keeps its face to the rival
const AWAY = [[0.35, 0], [0.95, 1.1]]; // m/s back and up of a blow, and of one that throws
const SAYS = { stab: '背腳連刺', pounce: '撲擊', web: '蛛絲', bite: '毒牙', scythe: '迴旋掃', drop: '天降' };
const HOW = { // the first time it does that
  stab: '背上的腳要刺了：圈變紅就閃，閃完馬上踢回去', pounce: '牠蹲下就是要撲過來：往旁邊閃', web: '蛛絲：被黏住要快連打，不然牠會過來咬', bite: '毒牙！快連打掙脫', scythe: '迴旋掃：往後閃，或跳起來', drop: '牠在天花板上！看影子，變紅就閃',
};
const LAST = 'roach-duel-level';

export function createVersus({ scene, world, nav, hero, rider, eyes, fx, sound, hud, touch, height, envMap, tell, jolt, stop }) {
  const el = Object.fromEntries(['.one', '.foe', 'em'].map((k) => [k, document.querySelector(`#duel ${k}`)])), box = document.querySelector('#duel'), lock = document.querySelector('#lock'), a = V(), b = V(), d = V(), hit = {};
  let duel = null, foe = null, level = 1, rush = false, kicking = 0, sinceHit = 9, thrown = false, close = 0, heard = null, hidden = 0; const dot = reticle(scene); try { level = clamp(Number(localStorage.getItem(LAST) ?? 1) || 0, 0, LEVELS.length - 1); } catch { /* private window */ }

  const near = () => clamp(1 - hero.position.distanceTo(foe.crawler.position) / 4, 0.15, 1);
  // Level with the floor of the office and free, from one to the other
  function line() { const { x, z, way, apart } = START; return [V(x, 0, z), V(x + way * apart, 0, z)]; }
  function stand(apart = false) {
    const [p, q] = line(); hero.place(p, UP, a.subVectors(q, p).normalize()); if (apart) lurk(p, q); foe.place(q, a.subVectors(p, q).normalize()); eyes.pitch = 0.22; eyes.snap(hero); kicking = 0; rush = false; sinceHit = 9; thrown = false; heard = null;
  }
  // Somewhere out of sight, into q
  function lurk(p, q) {
    const spots = nav.posts(p, 1.3).filter((s) => { const far = Math.hypot(s.x - p.x, s.z - p.z); return far > START.from[0] && far < START.from[1]; }), high = 0.03; let best = spots[0];
    for (let i = 0; i < 30 && spots.length; i++) { best = spots[Math.floor(Math.random() * spots.length)]; if (world.blocked(p.x, high, p.z, best.x, high, best.z)) break; }
    if (best) q.set(best.x, 0, best.z);
  }
  const bar = (one, share, wins) => { const v = share.toFixed(3); if (one.was !== v) { one.was = v; one.style.setProperty('--left', v); one.querySelector('.life').setAttribute('aria-valuetext', `${Math.ceil(100 * share)}%`); one.classList.toggle('low', share <= 0.3 && share > 0); } [...one.querySelectorAll('u')].forEach((u, i) => u.classList.toggle('on', i < wins)); };

  const self = {
    wants: touch, locked: false, // wants: as it has been set by hand, and with a mouse one is free to begin with; locked: whether it is
    on: false, hunts: true, get duel() { return duel; }, get foe() { return foe; }, get bodies() { return [foe]; }, get level() { return level; }, set level(l) { level = l; try { localStorage.setItem(LAST, l); } catch { /* private window */ } },
    // Gets the rival, the first time; then everything back to the beginning
    async load() { if (foe) return; const { loadRival } = await import('../../rider/rival.js'), model = await loadRival({ height, envMap }); scene.add(model.object); model.body.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = false; o.renderOrder = 2; } }); foe = new Foe(scene, world, nav, model); foe.show(false); },
    begin(l = level) { self.level = l; self.on = true; document.body.classList.add('duel'); box.hidden = false; duel = new Duel({ level, hunt: self.hunts }); const { range, winch, sprint } = perks({}); Object.assign(hero, { range, winch, sprint }); foe.show(true); stand(self.hunts); return duel; },
    end() { self.on = false; duel = null; document.body.classList.remove('duel'); box.hidden = true; self.locked = eyes.firm = dot.visible = false; hero.eyeing = eyes.rival = null; foe?.show(false); },

    // ---------------- the one who plays ----------------
    // The body as the rules want to know it. kicks: from before this step, for it may have bounced off since
    me(moved) {
      const p = hero.position, n = hero.grounded ? hero.hold : UP, air = !hero.grounded, c = hero.centre;
      return { x: p.x, y: p.y, z: p.z, n: { x: n.x, y: n.y, z: n.z }, v: moved, air, wall: hero.climbing, high: air ? (world.raycast(c.x, c.y, c.z, 0, -1, 0, 0.3, hit) ? hit.t : 0.3) : 0, dash: hero.speed > 0.8 && !hero.line, swing: !!hero.line, hooked: !!foe && hero.line?.person === foe, kicks: kicking > KICK.aim, leaps: hero.kicking >= 0 || hero.delay > 0 };
    },
    get aim() { return (duel.phase !== 'hunt' || duel.at?.clear) && foe.chest.distanceTo(hero.centre) < LOCK.kick ? foe.chest : null; },
    // The line goes there too, wherever one looks; if one is free, only if one looks next to it. sight: see aerial.js
    sight(s) { if (duel.at?.clear && (self.locked || (duel.phase === 'fight' && a.subVectors(foe.chest, s.from).angleTo(s.way) < LOCK.near))) s.way.subVectors(foe.chest, s.from).normalize(); return self.locked; },
    // A finger next to it means it, too
    touched(tap) { if (!tap || !self.locked || !duel.at?.clear) return tap; b.copy(foe.chest).project(eyes.camera); return b.z < 1 && Math.hypot((tap.x - b.x) * eyes.camera.aspect, tap.y - b.y) < 0.24 ? { x: b.x, y: b.y } : tap; },
    toggle() { if (duel.phase === 'hunt') { hud.say('還沒找到喇牙', 'odd', 1.1); return; } self.wants = !self.wants; if (self.wants) hidden = 0; sound.lock(self.wants); hud.say(self.wants ? '鎖定' : '解除鎖定', self.wants ? 'good' : 'odd', 0.9); },
    // Ahead is towards the rival, aside is round it, whatever way the picture is turned
    about(c) {
      if (!self.locked || !hero.grounded || hero.climbing || (!c.x && !c.y)) return c; const { look } = hero; d.subVectors(foe.chest, hero.centre).setY(0); if (d.length() < 0.02) return c; d.normalize();
      const x = d.x * c.y - d.z * c.x, z = d.z * c.y + d.x * c.x; return { ...c, x: z * look.x - x * look.z, y: x * look.x + z * look.z };
    },
    // What its hands do, with the kicks made out of that
    steer(c, moved) {
      kicking = hero.kicking; c = self.about(c); if (!duel.at) return { ...c, kick: false };
      if (c.kick) { const k = duel.kick(self.me(moved)); rush = k === 'counter' || (k === 'fly' && duel.launch === 'line'); c = { ...c, kick: k === 'fly' || k === 'counter' }; }
      if (!duel.blow || !hero.grounded) return c;
      d.subVectors(foe.crawler.position, hero.position); const far = d.length(), { look } = hero; d.setY(0).normalize(); if (far > NEAR) return { ...c, x: 0, y: 0 };
      const go = far > CLOSE; return { ...c, x: go ? d.z * look.x - d.x * look.z : 0, y: go ? d.x * look.x + d.z * look.z : 0, pace: LUNGE, dash: false, jump: false, fly: false, line: false };
    },
    // Counters, and kicks along the line, start in full flight
    rushed() { if (rush && (hero.kicking >= 0 || hero.delay > 0)) { hero.delay = 0; hero.kicking = Math.max(hero.kicking, KICK.aim - 0.05); } rush = false; },

    // ---------------- every frame ----------------
    step(dt, moved) {
      const at = foe.sense(dt, hero), fights = duel.phase === 'fight'; sinceHit += dt; if (heard && (heard.left -= dt) < 0) heard = null;
      at.seen = at.clear && at.far < 2.4 && b.copy(foe.chest).project(eyes.camera).z < 1 && Math.abs(b.x) < 0.95 && Math.abs(b.y) < 0.95;
      const events = duel.step(dt, self.me(moved), at); for (const e of events) { foe.react(e, hero); self.react(e); }
      foe.step(dt, duel, hero);
      const faces = (fights || duel.phase === 'ready') && hero.grounded && (self.locked ? at.clear && !hero.climbing : at.far < GUARD.face && at.level) && duel.stun <= 0; hero.eyeing = faces && (hero.speed < 0.75 || duel.blow) ? a.copy(foe.chest).clone() : null;
      hidden = at.clear || at.far < 0.5 || at.busy ? 0 : hidden + dt; self.locked = eyes.firm = self.wants && /^(ready|fight|out)$/.test(duel.phase) && at.far < LOCK.far && hidden < LOCK.lost;
      eyes.rival = self.locked ? foe.chest : touch && duel.phase !== 'done' && duel.phase !== 'hunt' && at.far < 2.2 && (at.clear || at.far < 0.5) ? foe.chest : null;
      if (fights && !duel.threat && duel.counter <= 0 && at.far < 0.35 && duel.foe.does === 'roam') tell('duel-kick', touch ? '靠近按「踢」，連按三下是連踢' : '靠近按右鍵或 K 踢，連按三下是連踢', '', 3);
      else if (fights && at.far > 1.2 && at.clear && !touch) tell('duel-line', '左鍵把線射到牠身上會拉過去，途中再踢更痛', '', 3.2);
    },

    react(e) {
      const p = hero.position, n = near(), at = e.p ? V(e.p.x, e.p.y, e.p.z) : null, c = foe.chest;
      switch (e.type) {
        case 'noise': { const k = clamp(1.15 - e.far / 9, 0.12, 1); sound.rasp(0.9 * k); heard = { p: at, left: 1.7, k }; tell('duel-hunt', touch ? '「沙沙」聲是喇牙，往那個方向找' : '「沙沙」聲是喇牙，往箭頭的方向找', 'odd', 3); break; }
        case 'spied': sound.sense(); hud.say(e.unseen ? '找到喇牙了！牠還沒發現你：從背後踢，兩倍傷害' : '找到喇牙了！', e.unseen ? 'good' : 'bad', 2.4); break;
        case 'met': heard = null; hidden = 0; if (touch) { self.wants = true; tell('duel-lock', '已鎖定喇牙：招式都會往牠身上去，按「鎖」解除', 'good', 3.6); } else if (!self.wants) tell('duel-lock', '到處飛都行，踢會自己往牠身上去；要鏡頭跟著牠按 E', 'good', 3.6); sound.named(false); jolt(0.8); eyes.idle = 9; if (e.by === 'roach') { hud.cheer('偷襲成功！', 4, '兩倍傷害，開打！', true); break; } sound.rasp(1); stop(0.12); hud.cheer(e.by === 'rival' ? '被牠發現了！' : '遇到了！', 2, `先贏 ${DUEL.wins} 回合`, false); break;
        case 'round': if (e.round > 1) stand(); if (duel.phase === 'hunt') { hud.cheer('找出喇牙', 1, '牠也在找你', false); break; } sound.gong(); hud.cheer(`第 ${e.round} 回合`, 1, e.round > 1 && duel.wins[0] === duel.wins[1] ? '最後一回合' : `先贏 ${DUEL.wins} 回合`, false); break;
        case 'fight': sound.named(false); sound.rasp(0.8); hud.cheer('開打！', 3, '', true); break;
        case 'wind': if (e.shot) break; if (e.kind === 'web') sound.lash(0.4 * n); else if (e.kind !== 'stab') sound.rasp(0.35 + 0.4 * n); else sound.wind(); tell(`duel-${e.kind}`, HOW[e.kind], 'bad', 3); break;
        case 'locks': if (e.kind === 'web') sound.silk(); else if (e.kind === 'pounce' || e.kind === 'scythe' || e.kind === 'drop') sound.lash(0.6 + 0.4 * n); if (duel.within(duel.action, 0.008)) sound.sense(); break;
        case 'up': sound.silk(); tell('duel-drop', HOW.drop, 'bad', 3); break;
        case 'impact': if (!e.hit) { if (e.kind === 'stab') sound.stab(n); else if (e.kind !== 'web') sound.thud(0.3 * n); if (e.kind === 'pounce' || e.kind === 'drop') self.dust(at, e.n, 6); } if (e.kind !== 'scythe' || e.hit) fx.say(e.hit && e.kind !== 'web' ? 'hit' : e.kind, at, 0.055); break;
        case 'hurt': {
          sinceHit = 0; thrown = !!e.throws; if (e.kind === 'web') break; sound.hurt(); if (e.kind === 'stab') sound.stab(1); else if (e.kind === 'bite') sound.bite(); else sound.thud(1); hud.flash(); jolt(e.throws ? 1.8 : 1); stop(e.throws ? 0.12 : 0.05); fx.burst(p, hero.normal, 0xc8472f, e.throws ? 14 : 8, 1);
          d.subVectors(p, foe.crawler.position).setY(0); if (d.lengthSq() < 1e-6) d.copy(hero.forward).negate(); d.normalize(); const [back, up] = AWAY[+thrown];
          if (hero.grounded && hero.climbing) d.copy(hero.hold); hero.path = null; if (thrown || !hero.grounded) hero.leave(a.copy(d).multiplyScalar(back).addScaledVector(UP, up)); if (hero.line) hero.letGo(); hero.kicking = -1; hero.delay = 0; break;
        }
        case 'glued': sound.sticks(); jolt(0.5); if (hero.line) hero.letGo(); hero.path = null; hero.kicking = -1; if (hero.grounded && hero.climbing) { hero.leave(a.copy(hero.hold).multiplyScalar(0.5)); hud.say('被蛛絲扯下來了！快連打', 'bad', 1.6); break; } hero.velocity.multiplyScalar(0.15); hud.say('被蛛絲黏住了！快連打', 'bad', 1.6); break;
        case 'tap': sound.tap(duel.glue?.got ?? 1); jolt(0.35); break;
        case 'loose': sound.out(); hud.say('掙脫了！', 'good', 1); break;
        case 'poisoned': hud.say('中毒了，血會慢慢扣', 'bad', 2); break;
        case 'cough': sound.cough(e.health < 30); break;
        case 'dodged': sound.dodged(e.chain, e.late); stop(e.late ? 0.14 : 0.06); jolt(0.5); hud.cheer(e.late ? '好險！' : '閃過！', e.chain, `現在踢是反擊，${e.late ? '兩' : '一點五'}倍傷害`, e.late); break;
        case 'swings': sound.lash(0.3 + 0.1 * e.n); break;
        case 'struck': {
          sound.thud(e.heavy || e.back ? 1 : 0.3); if (e.blocked) { sound.guard(); fx.say(e.opens ? 'opens' : 'block', c, 0.055); if (!e.opens) { tell('duel-block', '牠架住了！飛踢、拉線踢或反擊才踢得破', 'odd', 3); } } else fx.say(e.sneak ? 'sneak' : e.back ? 'counter' : 'kick', c, e.back ? 0.075 : 0.05);
          fx.burst(c, foe.crawler.normal, e.blocked ? 0xbfe2f5 : 0x8fd03a, e.heavy ? 12 : 6, e.heavy ? 1.2 : 0.8); jolt(e.heavy || e.back ? 1.2 : 0.5); stop(e.back ? 0.16 : e.heavy ? 0.1 : 0.045); break;
        }
        case 'lands': hero.spent = 0.06; break;
        case 'air': break;
        case 'hops': sound.dart(); break;
        case 'rage': sound.rasp(1.2); hud.say('喇牙發怒了！動作變快', 'bad', 2); jolt(0.8); break;
        case 'flare': sound.flare(); jolt(1.5); break;
        case 'bright': sound.bright(); hud.say('太陽拳充滿了：可以閃瞎牠', 'good', 1.6); break;
        case 'out': sound.knockout(); jolt(2); stop(0.45); hud.cheer(e.winner ? '被打倒了' : 'KO！', e.winner ? 1 : 5, e.last ? '' : `${duel.wins[0]} 比 ${duel.wins[1]}`, true); break;
        case 'match': self.over?.(e.won, duel); break;
      }
    },
    dust(p, n, count) { for (let i = 0; i < count; i++) { const k = (i / count) * 6.283; fx.puff(p.clone().addScaledVector(b.set(n.x, n.y, n.z), 0.008), V(Math.sin(k) * 0.3, 0.05, Math.cos(k) * 0.3), 0.45, 0.06, 0xe9dcc8, 0.45); } },

    // ---------------- picture ----------------
    // How the roach is drawn: over what the chase would say
    pose(state) {
      const at = duel.at, { blow, phase } = duel, o = { hit: false, dead: false, eat: false, stand: at && at.far < GUARD.near && phase !== 'done' && phase !== 'hunt' ? 'guard' : 'idle' };
      if (hero.eyeing && hero.grounded) { o.look = [0, 0]; if (hero.pace > 0.02) o.aside = Math.atan2(a.crossVectors(hero.forward, hero.way).dot(hero.normal), hero.forward.dot(hero.way)); }
      if (blow) { const k = KICKS[blow.n]; o.act = blow.t < k.wind * 0.6 ? 'cock' : blow.t < k.wind + 0.15 ? `kick${blow.n + 1}` : null; if (blow.n === 2) o.whirl = -Math.PI * 2 * (1 - smoothstep(blow.t, 0, k.wind + 0.02)); }
      else if (hero.kicking > KICK.aim - 0.08 && duel.launch) { o.act = 'kick'; }
      if (duel.stun > 0 && phase === 'fight') o.act = !thrown ? 'struck' : !hero.grounded ? 'thrown' : duel.stun > 0.3 ? 'down' : null;
      if (duel.glue) { o.act = 'struck'; o.speed = 0; }
      if (phase === 'out' || phase === 'done') o.act = duel.winner ? (hero.grounded ? 'down' : 'thrown') : hero.grounded && duel.left < DUEL.out - 0.9 ? 'won' : null;
      if (o.act && o.act !== 'kick') o.on = hero.grounded ? 'floor' : 'air'; return { ...state, ...o };
    },
    get worn() { const k = duel.health / DUEL.health; return k > 0.66 ? 3 : k > 0.33 ? 2 : 1; }, // three thirds of its cloak
    draw(dt, now) { foe.draw(dt, duel, hero, eyes.camera, now / 1000); close = clamp((eyes.camera.position.distanceTo(foe.chest) - 0.02) / 0.03, 0, 1); foe.model.fade.value = close;
      dot.visible = self.locked && duel.phase !== 'out'; if (dot.visible) { dot.position.copy(foe.chest); dot.scale.setScalar(0.042 * Math.max(0.16, eyes.camera.position.distanceTo(foe.chest))); dot.material.color.set(duel.foe.does === 'rest' || duel.foe.does === 'blind' || duel.counter > 0 ? 0x4de08a : 0xffffff); } },
    hud() { const on = String(self.wants); if (lock.ariaPressed !== on) lock.ariaPressed = on; bar(el['.one'], duel.health / DUEL.health, duel.wins[0]); bar(el['.foe'], duel.foe.health / duel.foe.whole, duel.wins[1]); const hunt = duel.phase === 'hunt', t = hunt ? '找出喇牙' : `第 ${duel.round} 回合`; box.classList.toggle('hunt', hunt); if (el.em.textContent !== t) el.em.textContent = t; el['.foe'].classList.toggle('rage', duel.foe.rage && duel.foe.health > 0); },
    // What is written over their heads: { who, color, label, says }
    signs() {
      if (duel.phase === 'hunt') return heard ? [{ who: 'noise', at: heard.p, color: '#d9bcff', label: heard.k > 0.7 ? '沙沙！' : '沙沙…', alpha: Math.min(1, 2 * heard.left) }] : [];
      if (duel.phase !== 'fight') return []; const list = [], { at } = duel; if (!at) return list;
      if (duel.threat && !duel.glue) list.push({ who: 'hero', color: '#ff4b3a', label: touch ? '閃！' : '空白鍵 閃！', says: true }); else if (duel.counter > 0 && at.far < 0.75) list.push({ who: 'hero', color: '#4de08a', label: touch ? '踢！反擊' : '右鍵 反擊！', says: true });
      const k = duel.action, does = k ? SAYS[k.kind] : duel.foe.does === 'rest' ? '破綻！' : duel.foe.does === 'blind' ? '看不見' : duel.foe.does === 'climb' ? '上面！' : null;
      if (does || at.far > 0.45 || !at.seen) list.push({ who: 'foe', color: k ? '#ff4b3a' : duel.foe.does === 'rest' || duel.foe.does === 'blind' ? '#4de08a' : '#d9bcff', label: does ?? `喇牙 ${at.far.toFixed(1)}m`, says: false }); return list;
    },
  };
  return self;
}
// What is locked on to: a dot with a ring, over everything
function reticle(scene) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  for (const [color, wide] of [['rgba(27,19,13,0.85)', 9], ['#fff', 4.5]]) { g.strokeStyle = g.fillStyle = color; g.lineWidth = wide; for (const k of [0, 1, 2]) { g.beginPath(); g.arc(32, 32, 23, k * 2.094 - 1.2, k * 2.094 + 0.1); g.stroke(); } g.beginPath(); g.arc(32, 32, wide === 9 ? 7.5 : 5, 0, 7); g.fill(); }
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace; const s = new Sprite(new SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false })); s.renderOrder = 9; s.visible = false; scene.add(s); return s;
}
export { LEVELS };
