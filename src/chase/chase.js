import { CUP, GEAR, HERO, NOISE, SHOUT, SIGHT, STARS, STRIKE, SUN } from './rules.js';
import { Wanted } from './wanted.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/* The whole hunt, without anything to see. The game moves the roach and draws the people; this decides what they do.

   const chase = new Chase({ world, nav, guards });
   const events = chase.step(dt, {
     x, y, z, n: {x, y, z}, v: {x, y, z},  // where it stands, away from the surface, velocity
     speed, light, hidden,                 // m/s; 0 dark .. 1 bright; something close above it
     air, fly, dash, swing, kick,          // what it is doing
     lie, gone, home,                      // plays dead; is not there at all; is in its room, where nothing is aimed at it unseen
   });
   world.blocked(ax, ay, az, bx, by, bz)   // true if something stands between two points
   world.ray(ax, ay, az, bx, by, bz)       // the first thing between them: { y, ny }, or null
   chase.stun, chase.cup, chase.glue       // the roach cannot be steered
   chase.tap()                             // out from under the cup, off the glue
   chase.bright, chase.flare()             // whether the great light is ready; blinds everybody */
export class Chase {
  constructor({ world, nav, guards, random = Math.random }) {
    Object.assign(this, { world, nav, guards, random });
    this.wanted = new Wanted();
    this.health = HERO.health; this.armour = HERO.armour; this.stun = 0; this.safe = 0; this.prey = false; this.cup = null; this.escapes = 0; this.over = null; this.dead = false;
    this.clouds = []; this.gas = 0; this.choke = 'spray'; this.cough = 0; this.traps = []; this.glue = null; this.time = 0; this.events = []; this.sound = 0; this.again = 0; this.kicked = false; this.was = {}; this.saw = new Set(); this.calls = []; this.hoarse = 0; this.sun = 1;
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  get cups() { return this.guards.some((g) => g.action?.kind === 'cup'); }

  get bright() { return this.sun >= 1 && !this.cup && this.stun <= 0 && !this.over; }
  get blind() { return this.guards.reduce((s, g) => Math.max(s, g.blind), 0); } // s until the last one sees again

  // Returns what has happened since the last step, also through tap(), eat() and flare()
  step(dt, h) { this.advance(dt, h); const events = this.events; this.events = []; return events; }
  advance(dt, h) {
    this.time += dt;
    if (this.over) return;
    const w = this.wanted;
    this.charge(dt / SUN.wait);
    this.stun = Math.max(0, this.stun - dt); this.safe = Math.max(0, this.safe - dt);
    // Playing dead only fools those who were not looking just then
    const lie = h.lie && !h.air && !this.stun && !this.cup;
    if (lie && !this.was.lie) { this.dead = w.state !== 'hunted'; this.emit(this.dead ? 'dead' : 'bluff'); }
    if (!lie) this.dead = false;
    const hero = { ...h, dead: this.dead, stun: this.stun, safe: this.safe, cup: this.cup, glue: !!this.glue };
    this.hero = hero;
    this.listen(dt, h, hero);

    const c = { hero, world: this.world, nav: this.nav, wanted: w, stars: Math.max(1, w.stars), time: this.time, cups: this.cups, free: (kind, x, z) => this.room(kind, x, z), emit: (t, d) => this.emit(t, d), mayStrike: (g) => this.mayStrike(g), impact: (g, a) => this.impact(g, a) };
    for (const g of this.guards) g.step(dt, c);
    this.apart(dt);
    if (h.kick && !this.kicked) this.kick(h);
    if (!h.kick) this.kicked = false;

    const seen = !this.cup && this.guards.some((g) => g.sure);
    if (w.state === 'calm') this.saw = new Set(); else for (const g of this.guards) if (g.sure && !this.saw.has(g.id)) { this.saw.add(g.id); const up = this.saw.size > 1 ? w.add(STARS.crime.witness) : null; if (up) this.emit(up, { stars: w.stars }); }
    const news = this.cup ? null : w.step(dt, seen, h, { hidden: h.hidden, dead: this.dead });
    if (news) this.emit(news, { stars: w.stars });
    this.orders(dt, news);
    this.shout(dt, news, h);
    this.smoke(dt, h); this.stick(dt, h);
    if (this.cup) this.struggle(dt);
    this.was.lie = lie; this.was.air = h.air;
  }

  // Who takes part: those who see it, then those who are closest
  orders(dt, news) {
    const w = this.wanted;
    this.again -= dt;
    if (w.state === 'calm') { if (news === 'free') for (const g of this.guards) { if (g.hunting) { g.state = 'back'; g.path = []; } g.hunting = false; g.know = null; g.gauge = 0; g.crouch = 0; g.action = null; g.wait = 0; g.gear = null; } return; }
    if (this.again > 0 && !news) return;
    this.again = 1.5;
    const far = (g) => Math.hypot(g.at.x - w.last.x, g.at.z - w.last.z) - (g.sure ? 100 : 0) - (g.hunting ? 1.5 : 0) - (g.action ? 200 : 0), list = [...this.guards].sort((a, b) => far(a) - far(b));
    list.forEach((g, i) => { const on = i < STARS.hunters[w.stars]; if (on && !g.hunting) { g.plan = 0; g.path = []; g.wait = 0; g.know = null; this.emit('joins', { by: g.id }); } if (!on && g.hunting) { g.state = 'back'; g.path = []; g.crouch = 0; } g.hunting = on; if (on) g.rank = i; else g.gear = null; });
    for (const g of list) if (g.hunting && !g.gear) { g.gear = GEAR.find((kind) => !list.some((o) => o.gear === kind)) ?? GEAR[0]; g.ready = 1; } // whoever comes instead of another one brings what is missing
  }

  listen(dt, h, hero) {
    const loud = (r, p = h) => { for (const g of this.guards) if (Math.hypot(g.at.x - p.x, (g.eye.y - p.y) * 0.5, g.at.z - p.z) < (g.busy ? r * NOISE.busy : r)) g.hear(p, { wanted: this.wanted, time: this.time }); };
    this.loud = loud;
    if (this.was.air && !h.air) loud(NOISE.land * 0.6);
    this.sound -= dt;
    if (this.sound > 0) return;
    this.sound = 0.3;
    if (hero.fly) loud(NOISE.fly); else if (hero.swing) loud(NOISE.swing); else if (hero.dash) loud(NOISE.dash);
  }

  // Who spots the roach cries out. Those around look where it was just then: they are not after it, but may see it themselves
  shout(dt, news, h) {
    const [soon, late] = SHOUT.delay;
    this.hoarse -= dt;
    if ((news === 'start' || news === 'found') && this.hoarse <= 0) {
      const by = this.guards.filter((g) => g.sure).sort((a, b) => dist(a.eye, h) - dist(b.eye, h))[0];
      if (by) { this.hoarse = SHOUT.every; for (const g of this.guards) if (g !== by && Math.hypot(g.at.x - by.at.x, g.at.z - by.at.z) < SHOUT.reach) this.calls.push({ g, p: { x: h.x, y: h.y, z: h.z, n: h.n }, left: soon + this.random() * (late - soon) }); }
    }
    for (const c of this.calls) if ((c.left -= dt) <= 0 && c.g.called(c.p, { time: this.time })) this.emit('alarmed', { by: c.g.id });
    this.calls = this.calls.filter((c) => c.left > 0);
  }

  // Not all at once: the shadows come one after the other
  mayStrike(g) {
    const busy = this.guards.filter((o) => o !== g && o.action && !o.action.done), most = this.wanted.stars >= 5 ? 2 : 1;
    return !this.cup && busy.length < most && busy.every((o) => o.action.t > 0.45);
  }

  impact(g, a) {
    const h = this.hero, r = STRIKE[a.kind].radius, hit = !this.cup && !a.stopped && (this.safe <= 0 || (a.kind === 'cup' && this.prey)) && !h.gone && dist(h, a.p) < r + 0.018;
    if (a.kind === 'spray' || a.kind === 'bomb') { this.clouds.push({ ...a.p, kind: a.kind, age: 0, r: 0.1 }); this.emit(a.kind, { by: g.id, p: a.p }); return; }
    if (a.kind === 'trap') { this.traps.push({ x: a.p.x, y: a.p.y, z: a.p.z, yaw: a.yaw, age: 0 }); this.emit('trap', { by: g.id, p: a.p }); return; }
    this.emit('impact', { by: g.id, kind: a.kind, p: { ...a.p }, n: a.n, hit });
    a.hit = hit;
    if (!hit) return;
    if (a.kind === 'cup') { const at = h.air ? a.p : h; // in the air: pressed down on the surface below
      this.cup = { by: g.id, p: { x: at.x, y: at.y, z: at.z }, n: h.air ? a.n : h.n, got: 0.25, left: Math.max(CUP.least, CUP.time - CUP.less * this.escapes), whole: Math.max(CUP.least, CUP.time - CUP.less * this.escapes) }; this.stun = 0; this.emit('caught', { by: g.id }); } else this.hurt(a.kind);
  }

  hurt(by) {
    const before = { armour: this.armour, health: this.health }, left = STRIKE[by].harm - this.armour;
    this.armour = Math.max(0, -left); this.health = Math.max(0, this.health - Math.max(0, left));
    if (this.health <= 0) { this.over = by; this.emit('over', { by }); return; }
    this.stun = HERO.stun; this.safe = HERO.stun + HERO.safe * 0.5; this.prey = true;
    if (this.glue) { const { trap } = this.glue; this.traps = this.traps.filter((t) => t !== trap); this.glue = null; } // knocked off the glue as well
    // nobody hits it again while it is down, but the cup may come
    this.emit('hurt', { armour: this.armour, health: this.health, before, by });
  }

  tap() {
    if (this.cup) { this.cup.got += CUP.tap; this.cup.shake = 1; this.emit('tap'); } else if (this.glue && !this.stun) { this.glue.got += STRIKE.trap.tap; this.glue.shake = 1; this.emit('tap'); }
  }

  charge(k) { if (this.sun < 1 && (this.sun = Math.min(1, this.sun + k)) === 1) this.emit('bright'); }
  flare() {
    if (!this.bright) return false;
    this.sun = 0; this.calls = [];
    for (const g of this.guards) g.dazzle(SUN.blind);
    this.emit('flare'); return true;
  }

  // A sheet of glue needs bare floor; only one can of fog at a time
  room(kind, x, z) {
    if (kind === 'bomb') return !this.clouds.some((c) => c.kind === 'bomb');
    const [a, b] = STRIKE.trap.half, r = Math.max(a, b);
    return this.traps.length < STRIKE.trap.most && !this.traps.some((t) => Math.hypot(t.x - x, t.z - z) < 0.4) && [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r]].every(([dx, dz]) => { const hit = this.world.ray(x + dx, 0.06, z + dz, x + dx, -0.05, z + dz); return hit && Math.abs(hit.y) < 0.004; });
  }

  // Whoever walks onto the glue is stuck until it has torn itself off; that sheet is used up then
  stick(dt, h) {
    const T = STRIKE.trap;
    for (const t of this.traps) t.age += dt;
    this.traps = this.traps.filter((t) => t.age < T.lasts || this.glue?.trap === t);
    if (this.cup) this.glue = null;
    if (this.glue) {
      const g = this.glue; g.got = Math.max(0, g.got - T.drop * dt); g.shake = Math.max(0, g.shake - dt * 5);
      if (g.got >= 1) { this.traps = this.traps.filter((t) => t !== g.trap); this.glue = null; this.emit('loose', { p: g.p }); }
    } else if (!h.air && !this.stun && !this.cup) for (const t of this.traps) {
      const dx = h.x - t.x, dz = h.z - t.z, c = Math.cos(t.yaw), s = Math.sin(t.yaw);
      if (Math.abs(h.y - t.y) > 0.02 || Math.abs(dx * c - dz * s) > T.half[0] || Math.abs(dx * s + dz * c) > T.half[1]) continue;
      this.glue = { trap: t, got: 0, shake: 0, p: { x: h.x, y: h.y, z: h.z } }; this.emit('glued', { p: this.glue.p }); break;
    }
  }
  struggle(dt) {
    const c = this.cup;
    c.left -= dt; c.got = Math.max(0, c.got - CUP.drop * dt); c.shake = Math.max(0, (c.shake ?? 0) - dt * 5);
    if (c.got >= 1) {
      const g = this.guards.find((o) => o.id === c.by);
      if (g) { g.stagger = 1.7; g.action = null; }
      for (const o of this.guards) o.rest = Math.max(o.rest, 1.2);
      this.cup = null; this.prey = false; this.escapes++; this.safe = HERO.safe; this.stun = 0;
      this.loud(NOISE.escape); const up = this.wanted.add(STARS.crime.escape);
      this.emit('escape', { p: c.p }); if (up) this.emit(up, { stars: this.wanted.stars });
    } else if (c.left <= 0) { this.over = 'cup'; this.emit('over', { by: 'cup' }); }
  }

  // Returns what the food is worth, and how much health it gave back
  eat() { const w = this.wanted, healed = Math.min(HERO.meal, HERO.health - this.health); this.health += healed; this.charge(SUN.meal); const up = w.state !== 'calm' ? w.add(STARS.crime.eat) : null; if (up) this.emit(up, { stars: w.stars }); return { bonus: w.bonus, healed }; }

  kick(h) {
    for (const g of this.guards) {
      const a = g.action, y = Math.min(Math.max(h.y, 0), g.sit ? 1.25 : 1.7), body = Math.hypot(h.x - g.at.x, h.y - y, h.z - g.at.z) < 0.32, hand = a && !a.done && dist(h, a.p) < 0.3 && h.y > a.p.y + 0.03;
      if (!body && !hand) continue;
      this.kicked = true; g.stagger = 1.7; g.action = null; g.rest = 1; g.gauge = 1.2;
      this.loud(NOISE.kick);
      const up = this.wanted.add(STARS.crime.kick); this.emit('kicked', { by: g.id, hand }); if (up) this.emit(up, { stars: this.wanted.stars });
      return;
    }
  }

  smoke(dt, h) {
    let inside = false;
    for (const c of this.clouds) {
      const S = STRIKE[c.kind]; c.age += dt; c.r = S.radius * Math.min(1, (c.kind === 'bomb' ? 0.2 : 0.35) + c.age * S.grow);
      // A wall keeps it out, a table top does not
      if (c.age < S.lasts - 0.6 && dist(h, c) < c.r && !(h.home && this.world.blocked(c.x, c.y + 0.03, c.z, h.x, h.y + 0.03, h.z))) { inside = true; this.choke = c.kind; }
    }
    this.clouds = this.clouds.filter((c) => c.age < STRIKE[c.kind].lasts);
    this.inside = inside && !this.cup && this.safe <= 0;
    this.gas = Math.min(1, Math.max(0, this.gas + (this.inside ? dt * 1.6 : -dt))); // how green the picture is
    if (!this.inside) { this.cough = 0.25; return; }
    this.health = Math.max(0, this.health - STRIKE[this.choke].drain * dt); this.cough -= dt;
    if (this.health <= 0) { this.over = this.choke; this.emit('over', { by: this.choke }); } else if (this.cough <= 0) { this.cough = 0.6; this.emit('cough', { health: this.health, by: this.choke }); }
  }

  // People do not walk through each other
  apart(dt) {
    const G = this.guards;
    for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
      const a = G[i], b = G[j], dx = b.at.x - a.at.x, dz = b.at.z - a.at.z, d = Math.hypot(dx, dz) || 0.01;
      if (d > 0.5) continue;
      for (const [g, s] of [[a, -1], [b, 1]]) { if (g.sit > 0) continue; const k = Math.min(0.5 - d, dt * 0.8) * s, x = g.at.x + (dx / d) * k, z = g.at.z + (dz / d) * k; if (this.nav.free(x, z)) { g.at.x = x; g.at.z = z; } }
    }
  }
}
export { SIGHT };
