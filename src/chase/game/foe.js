import * as THREE from 'three';
import { CEILING } from '../../office/layout.js';
import { Crawler } from './crawler.js';
import { flight } from './pilot.js';

// The body of the rival: it walks like the roach (crawler.js), and where it cannot walk it flies along a way round what is in
// between, on its silk; it leaps, and it comes down from the ceiling. What it wants to do comes from duel.js.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), DOWN = V(0, -1, 0), { clamp, smoothstep } = THREE.MathUtils;
const PACE = { rush: 1, near: 0.62, close: 0.42, round: 0.34, lunge: 0.72 }; // m/s from afar, from near by, for the last bit, round the roach, and into a stab
const KEEPS = { fight: 0.06, least: 0.046, round: 0.2 }; // m from it
const SWIFT = 2.6, ROPE = { up: 3.2, over: 5.5, down: 2.4, after: 1.6, high: 0.5 }; // m/s on its silk; up to the ceiling, along that, down again and sideways after the roach; m above it where it waits
const SEEK = { pace: 0.6, near: 0.07, rest: [0.3, 1.3] }; // m/s, while it looks for the roach; m from a corner of its way; s at the end of one
const AGAIN = 0.45, STUCK = 0.5; // s until it looks for another way; s without getting closer
const SKY = 0.6; // m above the roach that are free, or it cannot be reached from the ceiling
const CHEST = 0.026, ANGLES = [0, 0.7, -0.7, 1.5, -1.5, 2.4, -2.4, Math.PI]; // m; rad from the side it comes from
const THROWN = [1.6, 1.25]; // m/s back and up
const a = V(), b = V(), d = V(), q = V(), X = V(), M = new THREE.Matrix4(), hit = {};
const flat = (v, n) => v.addScaledVector(n, -v.dot(n)).normalize();

export class Foe {
  constructor(scene, world, nav, model) {
    Object.assign(this, { scene, world, nav, model, object: model.object, wild: true }); // wild: see board() in crawler.js
    const c = this.crawler = new Crawler(world); c.swift = SWIFT; c.tame = () => true; // up a wall only where the roach is
    this.chest = V(); this.at = { x: 0, y: 0, z: 0, n: UP.clone(), far: 9, chest: 9, clear: false, level: false, busy: false, sky: false, lost: 0, over: false };
    this.hand = V(); this.silk = createSilk(scene); this.eyes = V(); this.reset();
    // For a line that gets hold of it, see aerial.js
    const limb = { kind: 'trunk' }; this.surface = { settle: (p, _, seat) => { seat.limb = limb; seat.normal.subVectors(p, this.chest).normalize(); seat.spot.copy(this.chest); return true; }, place: (seat) => { seat.spot.copy(this.chest); return seat; } };
  }

  reset() { Object.assign(this, { arc: null, rope: null, shot: null, wait: 0, still: 0, best: Infinity, looks: 0, side: 1, walls: null, quest: { way: [], rest: 0.4 } }); this.crawler.path = null; this.silk.hide(); }
  place(p, forward) { this.reset(); this.crawler.place(p, UP, forward); this.follow(); }
  show(on) { this.object.visible = on; if (!on) this.silk.hide(); }
  follow() { this.chest.copy(this.crawler.position).addScaledVector(this.crawler.normal, CHEST); }

  // What the kicks and the lines of the roach run into
  solid(list) { const { position: p, normal: n } = this.crawler; if (this.rope?.phase === 'over') return; list.push(p.x + n.x * 0.014, p.y + n.y * 0.014, p.z + n.z * 0.014, p.x + n.x * 0.038, p.y + n.y * 0.038, p.z + n.z * 0.038, 0.011); }

  // How things stand between the two, see step() of duel.js
  sense(dt, hero) {
    const { world, at, crawler: c } = this, p = c.position, o = hero.position, n = hero.grounded ? hero.hold : UP; this.follow();
    a.copy(o).addScaledVector(n, CHEST); at.x = p.x; at.y = p.y; at.z = p.z; at.n.copy(c.grounded ? c.hold : UP);
    at.far = p.distanceTo(o); at.chest = Math.min(this.chest.distanceTo(a), this.chest.distanceTo(hero.centre)); at.clear = at.far < 4 && !world.blocked(this.chest.x, this.chest.y, this.chest.z, a.x, a.y, a.z);
    at.busy = !!(this.arc || this.rope || c.path || !c.grounded);
    const same = c.grounded && hero.grounded && at.n.dot(n) > 0.9 && Math.abs(d.subVectors(o, p).dot(n)) < 0.03, low = 0.012;
    at.level = same && (at.far > 0.2 || at.clear) && !world.blocked(p.x + n.x * low, p.y + n.y * low, p.z + n.z * low, o.x + n.x * low, o.y + n.y * low, o.z + n.z * low);
    if ((this.looks -= dt) < 0) { this.looks = 0.2; const h = hero.centre; at.sky = h.y < CEILING - SKY && !(world.raycast(h.x, h.y, h.z, 0, 1, 0, CEILING - 0.1 - h.y, hit) && hit.t < SKY + 0.4) && (!hero.grounded || hero.hold.y > 0.7); }
    at.lost = at.level || at.busy ? 0 : at.lost + dt; at.over = this.rope?.phase === 'hang'; at.ahead = d.subVectors(hero.centre, c.centre).normalize().dot(c.forward);
    return at;
  }

  // ---------------- what duel.js tells it to do ----------------
  react(e, hero) {
    const c = this.crawler;
    if (e.type === 'locks' && e.kind === 'pounce') this.leap(e, hero);
    else if (e.type === 'locks' && e.kind === 'drop' && this.rope) Object.assign(this.rope, { phase: 'fall', t: 0, left: e.left, from: c.position.clone(), to: V(e.p.x, e.p.y, e.p.z) });
    else if (e.type === 'locks' && e.kind === 'web') this.shot = { t: 0, left: e.left, from: null, to: V(e.p.x, e.p.y, e.p.z).addScaledVector(e.n, e.air ? 0 : 0.016), gone: 0 };
    else if (e.type === 'locks' && e.kind === 'stab') this.side = e.shot % 2 ? 1 : -1;
    else if (e.type === 'hops') this.hop(e.aside, hero);
    else if (e.type === 'up') this.climb(hero);
    else if (e.type === 'down') this.drop();
    else if (e.type === 'falls' || e.type === 'out') {
      const thrown = e.type === 'falls' || !e.winner; this.arc = null; if (this.rope) this.drop(); c.path = null; this.shot = null; if (!thrown) return;
      d.subVectors(c.position, hero.position).setY(0); if (d.lengthSq() < 1e-6) d.copy(c.forward).negate(); d.normalize(); if (c.grounded && c.climbing) d.copy(c.hold);
      c.leave(a.copy(d).multiplyScalar(THROWN[0]).addScaledVector(UP, THROWN[1]));
    }
  }

  // Ballistic, over whatever surface it is on, and it lands just before the place
  leap({ p, left, air }, hero) {
    const c = this.crawler, from = c.position.clone(), n = c.hold.clone(), to = V(p.x, p.y, p.z), way = d.subVectors(to, from), l = way.length() || 1; way.divideScalar(l); if (!air) to.addScaledVector(way, -Math.min(0.03, l));
    a.copy(from).addScaledVector(n, 0.02); b.copy(to).addScaledVector(n, 0.02).sub(a); const far = b.length(); if (far > 1e-3 && this.world.raycast(a.x, a.y, a.z, b.x / far, b.y / far, b.z / far, far, hit)) to.lerpVectors(from, to, Math.max(0, hit.t - 0.02) / far);
    this.arc = { from, to, n, t: 0, left: Math.max(0.12, left * 0.94), high: 0.03 + 0.14 * l, way: way.clone(), air }; c.eyeing = null;
  }

  hop(aside, hero) {
    const c = this.crawler; if (!c.grounded || c.climbing) return;
    d.subVectors(c.position, hero.position).setY(0).normalize(); if (aside) d.set(d.z, 0, -d.x);
    const room = (k) => (this.world.raycast(c.position.x, c.position.y + 0.02, c.position.z, k * d.x, 0, k * d.z, 0.3, hit) ? hit.t : 0.3); if (aside ? room(1) < room(-1) : room(1) < 0.1) d.negate();
    c.dodge(d.x, d.z); this.hopped = 0.3;
  }

  climb(hero) {
    const c = this.crawler, p = c.position; d.subVectors(hero.position, p).setY(0).multiplyScalar(0.25);
    const path = flight(c, this.world, { x: p.x + d.x, y: CEILING - 0.3, z: p.z + d.z }, 0); this.rope = { phase: 'up', path, p: p.clone(), t: 0 }; if (path) c.leave(a.copy(c.hold).multiplyScalar(0.3));
  }
  drop() { const c = this.crawler; this.rope = null; c.normal.copy(UP); c.hold.copy(UP); c.leave(a.set(0, 0, 0)); c.thin = true; }

  // ---------------- every frame ----------------
  step(dt, duel, hero) {
    const { foe, action } = duel, c = this.crawler, { at } = this, k = duel.level.pace * (foe.rage ? 1.15 : 1); this.hopped = Math.max(0, (this.hopped ?? 0) - dt); this.wait -= dt;
    if (this.shot) this.shooting(dt);
    if (this.arc) { this.fly(dt); this.follow(); return; }
    if (this.rope) { this.climbs(dt, hero); this.follow(); return; }
    if (duel.phase === 'hunt' && foe.wish === 'hunt' && c.grounded && !c.path) { this.seek(dt, duel, hero, k); this.follow(); return; }
    c.eyeing = duel.phase !== 'hunt' && at.far < 1.9 && !/^(down|out|blind)$/.test(foe.does) ? this.eyes.copy(hero.centre) : null;
    if (c.path || !c.grounded) {
      const was = !!c.path; c.step(dt, { pace: 0 }); if (was && !c.path && this.walls) this.cling(); this.follow();
      if (c.path && this.wait < 0 && this.goal.distanceTo(hero.position) > 0.35 && c.path.length < 4) this.travel(hero); return;
    }
    let pace = 0; d.subVectors(hero.position, c.position); const far = d.length() || 1e-3; d.divideScalar(far);
    if (foe.does === 'roam' && foe.wish === 'near' && far > KEEPS.fight) {
      if (at.level) { pace = Math.min((far > 0.5 ? PACE.rush : far > 0.14 ? PACE.near : PACE.close) * k, (far - KEEPS.fight) / dt); if (this.stalls(far, dt)) this.travel(hero); } else this.travel(hero);
    } else if (at.level && far < KEEPS.least && /^(roam|act|rest)$/.test(foe.does)) { d.negate(); pace = PACE.round; } // not in each other's feet
    else if (foe.does === 'roam' && foe.wish === 'round') { X.crossVectors(c.hold, d).multiplyScalar(foe.turn).addScaledVector(d, clamp((far - KEEPS.round) * 7, -1, 1)); d.copy(X).normalize(); pace = PACE.round * k; } else if (action && (action.kind === 'stab' || action.kind === 'bite') && far > KEEPS.fight && at.level) pace = Math.min(PACE.lunge * k, (far - KEEPS.fight) / dt);
    if (c.path) { this.follow(); return; }
    if (pace) this.head(d); c.step(dt, { ahead: pace ? 1 : 0, pace }); this.follow();
  }

  // Along the ways that people take, to somewhere round the roach; there it stops and looks about
  seek(dt, duel, hero, k) {
    const c = this.crawler, { quest: o, nav } = this; c.eyeing = null; while (o.way.length && Math.hypot(o.way[0].x - c.position.x, o.way[0].z - c.position.z) < SEEK.near) { o.way.shift(); this.best = Infinity; if (!o.way.length) o.rest = SEEK.rest[0] + (SEEK.rest[1] - SEEK.rest[0]) * Math.random(); }
    if (!o.way.length) {
      if ((o.rest -= dt) < 0) { const turn = Math.random() * 6.283, far = duel.hunt.within * Math.sqrt(Math.random()), p = nav.stand(hero.position.x + far * Math.sin(turn), hero.position.z + far * Math.cos(turn)); o.way = nav.path(c.position, p); o.rest = 0.2; this.best = Infinity; }
      c.step(dt, { pace: 0 }); return;
    }
    d.set(o.way[0].x - c.position.x, 0, o.way[0].z - c.position.z); const far = d.length(); if (this.stalls(far, dt)) { o.way = []; o.rest = 0; } this.head(d.normalize()); c.step(dt, { ahead: 1, pace: SEEK.pace * k });
  }

  // So that the crawler goes this way: on a wall, towards it means up
  head(way) {
    const c = this.crawler; if (!c.climbing) { c.look.set(way.x, 0, way.z).normalize(); return; }
    const { hold } = c; flat(a.copy(UP), hold); b.crossVectors(a, hold); c.look.set(-hold.x, 0, -hold.z).normalize().multiplyScalar(way.dot(a)).addScaledVector(b.setY(0).normalize(), way.dot(b)); if (c.look.lengthSq() < 1e-6) c.look.copy(hold).negate(); c.look.setY(0).normalize();
  }

  stalls(left, dt) { if (left < this.best - 0.004 || left > this.best + 0.1) { this.best = left; this.still = 0; } else this.still += dt; if (this.still < STUCK) return false; this.still = 0; this.best = Infinity; return true; }

  // Through the air to a place beside the roach
  travel(hero) {
    if (this.wait > 0) return false; this.wait = AGAIN;
    const c = this.crawler, { world } = this, o = hero.position, n = hero.grounded ? hero.hold : UP, wall = hero.grounded && hero.climbing, high = n.y < -0.7 ? 0.062 : 0.03; let goal = null; this.walls = null; // it flies upright
    q.copy(o); if (!hero.grounded) { if (!world.raycast(o.x, o.y, o.z, 0, -1, 0, 1.6, hit) || hit.ny < 0.7) return false; q.set(hit.x, hit.y, hit.z); }
    flat(d.subVectors(c.position, q), n); if (!(d.lengthSq() > 0.5)) flat(d.copy(hero.forward), n);
    for (const far of [0.12, 0.06]) for (const turn of ANGLES) {
      if (goal) break; a.copy(d).applyAxisAngle(n, turn).multiplyScalar(far).add(q).addScaledVector(n, high);
      if (world.blocked(q.x + n.x * high, q.y + n.y * high, q.z + n.z * high, a.x, a.y, a.z) || !world.raycast(a.x, a.y, a.z, -n.x, -n.y, -n.z, 2 * high, hit) || hit.nx * n.x + hit.ny * n.y + hit.nz * n.z < 0.8) continue;
      goal = V(hit.x, hit.y, hit.z); if (wall) this.walls = { p: goal.clone(), n: n.clone() };
    }
    const { lost } = this.at; let path = null; if (goal) { if (wall) goal.addScaledVector(n, high); path = flight(c, world, goal, wall ? 0 : high); }
    if (!path && wall) { // below it, where its silk can get there
      for (const far of [0.5, 0.25]) if (!path && world.raycast(o.x + n.x * far, o.y + n.y * far, o.z + n.z * far, 0, -1, 0, 3, hit) && hit.ny > 0.7 && !world.blocked(a.copy(o).addScaledVector(n, 0.02).x, a.y, a.z, hit.x, hit.y + CHEST, hit.z)) { this.walls = null; path = flight(c, world, { x: hit.x, y: hit.y, z: hit.z }, high); }
    }
    // No way at all, and nobody sees it: then it has found one
    if (!path && goal && lost > 3.5 && !this.at.seen) { if (wall) { c.place(goal.addScaledVector(n, -high), n, UP); this.walls = null; } else c.place(goal, n, d); return true; }
    if (!path) { this.walls = null; return false; }
    c.soar(path); this.goal = o.clone(); this.still = 0; this.best = Infinity; return true;
  }
  cling() { const c = this.crawler, { p, n } = this.walls; this.walls = null; if (c.centre.distanceTo(p) > 0.11) return; a.copy(c.forward); if (Math.abs(a.dot(n)) > 0.95) a.copy(UP); b.copy(c.position); c.place(p, n, a); if (c.grounded) c.slack.copy(b).sub(c.centre); }

  // Without the crawler: puts it there
  carry(p, n, forward) { const c = this.crawler; c.grounded = c.climbing = c.low = c.thin = false; c.slack.set(0, 0, 0); c.normal.copy(n); c.position.copy(p); c.centre.copy(p).addScaledVector(n, c.radius); if (forward) { c.forward.copy(forward); flat(c.forward, n); } }
  settle(p, n, forward) { const c = this.crawler; a.copy(p).addScaledVector(n, 0.02); const on = this.world.raycast(a.x, a.y, a.z, -n.x, -n.y, -n.z, 0.06, hit); c.place(on ? b.set(hit.x, hit.y, hit.z) : p, n, forward); if (!on) c.leave(a.set(0, 0, 0)); }

  fly(dt) {
    const o = this.arc; o.t += dt; const k = Math.min(1, o.t / o.left); a.lerpVectors(o.from, o.to, k).addScaledVector(o.n, o.high * 4 * k * (1 - k)); const c = this.crawler; c.velocity.subVectors(a, c.position).divideScalar(dt); c.speed = c.velocity.length(); this.carry(q.copy(a), o.n, o.way);
    if (k < 1) return; this.arc = null; if (o.air) { c.leave(b.copy(o.way).multiplyScalar(0.6)); return; } this.settle(q.copy(o.to), o.n, b.copy(o.way));
  }

  climbs(dt, hero) {
    const o = this.rope, c = this.crawler, top = CEILING - 0.012, h = hero.position; o.t += dt; d.subVectors(h, c.position).setY(0); const aside = d.length() || 1e-3; d.divideScalar(aside);
    if (o.phase === 'up') {
      if (o.path?.length) { let left = ROPE.up * dt; q.copy(c.position); while (left > 0 && o.path.length) { const l = b.subVectors(o.path[0], q).length(); if (l <= left) { q.copy(o.path.shift()); left -= l; } else { q.addScaledVector(b, left / l); left = 0; } } this.carry(q, UP, d); return; }
      q.copy(c.position); q.y = Math.min(top, q.y + ROPE.up * dt); this.carry(q, UP, d); if (q.y >= top) o.phase = 'over';
    } else if (o.phase === 'over') { q.copy(c.position).setY(top).addScaledVector(d, Math.min(aside, ROPE.over * dt)); c.speed = ROPE.over; this.carry(q, DOWN, d); if (aside < 0.03) { o.phase = 'hang'; o.anchor = V(h.x, CEILING, h.z); } }
    else if (o.phase === 'hang') { q.copy(c.position).addScaledVector(d, Math.min(aside, ROPE.after * dt)); q.y = Math.max(h.y + ROPE.high, q.y - ROPE.down * dt); o.anchor.x = q.x; o.anchor.z = q.z; c.speed = 0; this.carry(q, UP, c.forward); }
    else { const k = Math.min(1, o.t / Math.max(0.1, o.left * 0.96)); q.lerpVectors(o.from, o.to, k * k); this.carry(q, UP, c.forward); if (k >= 1) { const to = o.to.clone(); this.rope = null; d.subVectors(c.position, h).setY(0); this.settle(to, UP, d.lengthSq() > 1e-6 ? b.copy(d).negate().normalize() : b.copy(c.forward)); } }
  }

  shooting(dt) { const o = this.shot; if (!o.from) return; o.t += dt; if (o.t > o.left) o.gone += dt; if (o.gone > 0.5) this.shot = null; }

  // ---------------- how it looks ----------------
  draw(dt, duel, hero, camera, time) {
    const { foe, action: k, phase } = duel, c = this.crawler, { model, at } = this, s = { on: c.grounded ? (c.climbing ? 'wall' : 'floor') : 'air', speed: c.grounded ? c.speed : Math.hypot(c.velocity.x, c.velocity.z), rise: c.grounded ? 0 : c.velocity.y, turn: c.turning, rage: foe.rage ? 0.75 + 0.25 * Math.sin(time * 9) : 0, stand: phase !== 'hunt' && at.far < 1.9 ? 'stance' : 'tall', whirl: 0 };
    X.crossVectors(c.normal, c.forward); this.object.position.copy(c.position); this.object.quaternion.setFromRotationMatrix(M.makeBasis(X, c.normal, c.forward));
    if (c.eyeing && c.grounded && c.pace > 0.02) s.aside = Math.atan2(b.crossVectors(c.forward, c.way).dot(c.normal), c.forward.dot(c.way));
    if (this.rope) { const { phase: p } = this.rope; if (p === 'over') s.on = 'wall'; else if (p === 'fall') { s.act = 'leap'; s.hold = 'grab'; } else { s.act = p === 'up' ? 'leap' : 'crouch'; s.hold = 'spread'; } } else if (c.path) { s.act = 'leap'; s.hold = 'back'; } else if (this.hopped > 0 && !c.grounded) { s.act = 'crouch'; s.hold = 'shut'; }
    else if (k) {
      const left = k.wind - k.t;
      if (k.kind === 'stab') { s.act = 'stab'; s.hold = k.locked && left < 0.1 ? (this.side < 0 ? 'left' : 'right') : 'raise'; }
      if (k.kind === 'pounce') { s.act = this.arc ? 'leap' : 'crouch'; s.hold = this.arc ? 'grab' : 'raise'; }
      if (k.kind === 'web') { s.act = k.locked ? 'cast' : 'wind'; s.hold = 'stance'; }
      if (k.kind === 'bite') { s.act = left < 0.12 ? 'bite' : 'gape'; s.hold = left < 0.12 ? 'grab' : 'spread'; }
      if (k.kind === 'scythe') { s.act = 'scythe'; s.hold = 'spread'; s.whirl = k.locked ? Math.PI * 2 * smoothstep(-left, -k.lock, 0.04) : -0.5 * smoothstep(k.t, 0, 0.3); }
    } else if (foe.does === 'rest') { s.hold = 'stand'; if (this.was === 'stab') { s.act = 'stab'; s.hold = this.side < 0 ? 'left' : 'right'; if (foe.left < 0.35) { s.act = null; s.hold = null; } } else if (this.was === 'pounce' || this.was === 'drop') { s.act = 'crouch'; s.hold = 'stand'; } else if (this.was === 'bite') s.act = 'bite'; else if (this.was === 'web') s.act = 'cast'; }
    else if (foe.does === 'stun') s.act = 'struck'; else if (foe.does === 'block') { s.act = 'block'; s.hold = 'shut'; } else if (foe.does === 'blind') { s.act = 'block'; s.hold = 'back'; }
    else if (foe.does === 'down') { s.act = !c.grounded ? 'thrown' : foe.left > 0.3 ? 'down' : 'crouch'; s.hold = 'spread'; } else if (foe.does === 'out') { s.act = c.grounded ? 'down' : 'thrown'; s.hold = c.grounded ? 'shut' : 'spread'; } else if (foe.does === 'won') { s.act = 'gape'; s.hold = 'spread'; }
    if (k) this.was = k.kind; if (s.act && !/^(stab|bite|gape)$/.test(s.act)) s.speed = 0;
    if (phase === 'hunt') s.look = [0.9 * Math.sin(time * 1.9) * (this.quest.way.length ? 0.35 : 1), 0]; else if (s.stand === 'stance' || k) s.look = [0, 0];
    model.update(dt, s);
    // The silk: out of the right hand, or what it hangs on
    const { silk } = this; silk.hide(); model.hand(this.hand);
    if (this.shot) { const o = this.shot; o.from ??= this.hand.clone(); const go = clamp(o.t / Math.max(0.05, o.left), 0, 1); q.lerpVectors(o.from, o.to, go); if (!o.gone) silk.ball(q, 0.02 + 0.045 * go, time); silk.strand(0, this.hand, q, camera, 1 - o.gone * 2); }
    if (this.rope && this.rope.phase !== 'over') { const o = this.rope; model.bones.chest.getWorldPosition(a); silk.strand(1, a, o.anchor ?? b.set(c.position.x, CEILING, c.position.z), camera, 1); } else if (c.path && c.path.length) { const far = c.path.reduce((m, v) => (v.y > m.y ? v : m)); silk.strand(1, this.hand, b.copy(far).setY(Math.min(CEILING, far.y + 0.3)), camera, 0.9); }
    if (duel.glue) silk.web(hero.position, hero.normal, hero.centre, duel.glue.got, duel.glue.shake, camera, time);
  }
}

// Threads, the ball that it throws, and what is left of that round whoever it has hit
function createSilk(scene) {
  const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0), threads = [0, 1].map(() => { const m = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ color: 0xf4f6fa, transparent: true, depthWrite: false })); m.visible = false; m.frustumCulled = false; scene.add(m); return m; });
  const cloth = document.createElement('canvas'); cloth.width = cloth.height = 256; drawWeb(cloth.getContext('2d')); const map = new THREE.CanvasTexture(cloth); map.colorSpace = THREE.SRGBColorSpace;
  const skin = () => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), sheet = new THREE.PlaneGeometry(1, 1), [thrown, ground, ...round] = Array.from({ length: 5 }, () => { const m = new THREE.Mesh(sheet, skin()); m.visible = false; m.renderOrder = 4; scene.add(m); return m; }), FACE = V(0, 0, 1);
  return {
    hide() { for (const m of [...threads, thrown, ground, ...round]) m.visible = false; },
    strand(i, from, to, camera, k) { const m = threads[i], l = d.subVectors(to, from).length(); if (l < 1e-3 || k <= 0) return; const r = clamp(0.0011 * camera.position.distanceTo(from), 0.0003, 0.0016); m.visible = true; m.position.copy(from); m.quaternion.setFromUnitVectors(UP, d.divideScalar(l)); m.scale.set(r, l, r); m.material.opacity = 0.9 * k; },
    ball(p, size, time) { thrown.visible = true; thrown.position.copy(p); thrown.rotation.set(time * 7, time * 11, 0); thrown.scale.setScalar(size); },
    // It gets thinner with every tap
    web(p, n, c, got, shake, camera, time) {
      ground.visible = true; ground.position.copy(p).addScaledVector(n, 0.002); ground.quaternion.setFromUnitVectors(FACE, n); ground.scale.setScalar(0.13); ground.material.opacity = 0.9 * (1 - 0.6 * got);
      round.forEach((m, i) => { m.visible = got < 1 - i * 0.25; m.position.copy(c).addScaledVector(n, 0.006 + 0.014 * i); m.rotation.set(1.2 + i * 0.35, i * 2.1 + Math.sin(time * 40 + i) * 0.14 * shake, i); m.scale.setScalar(0.05 - 0.006 * i); m.material.opacity = 0.95 - 0.4 * got; });
    },
  };
}
function drawWeb(g) {
  const at = (k, r) => [128 + Math.cos((k / 11) * 6.283) * r, 128 + Math.sin((k / 11) * 6.283) * r]; g.strokeStyle = '#fff'; g.lineCap = 'round'; g.shadowColor = 'rgba(40,30,60,0.8)'; g.shadowBlur = 5;
  for (let k = 0; k < 11; k++) { g.lineWidth = 3.4; g.beginPath(); g.moveTo(128, 128); g.lineTo(...at(k, 108 + 17 * ((k * 7) % 3) / 2)); g.stroke(); }
  for (let i = 1; i < 7; i++) for (let k = 0; k < 11; k++) { if ((i * 5 + k * 3) % 13 === 0) continue; const r = i * 16 + 3 * Math.sin(i * 3 + k); g.lineWidth = 2.6; g.beginPath(); g.moveTo(...at(k, r)); g.quadraticCurveTo(...at(k + 0.5, r * 0.82), ...at(k + 1, r)); g.stroke(); }
}
