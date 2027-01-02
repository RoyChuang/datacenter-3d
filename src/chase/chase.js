import { ANGER, EXPERT, CROWD, CUP, DAMAGE, DODGE, FEAR, GEAR, HERO, LULL, NET, NOISE, RIDE, SHOUT, SIGHT, STARS, STOOP, STRIKE, SUN } from './rules.js';
import { perks as upgraded } from './upgrades.js';
import { Wanted } from './wanted.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/* The whole hunt, without anything to see. The game moves the roach and draws the people; this decides what they do.

   const chase = new Chase({ world, nav, guards, perks, staff, boxes }); // perks: see upgrades.js; staff: guards with a role who are
                                           // still outside, in the order of their stars: they are added to `guards` when they come in
                                           // ('enters') and taken out again when they have left ('left'). boxes: where the network can be cut
   const events = chase.step(dt, {
     x, y, z, n: {x, y, z}, v: {x, y, z},  // where it stands, away from the surface, velocity
     speed, light, hidden,                 // m/s; 0 dark .. 1 bright; something close above it
     air, fly, dash, swing, kick,          // what it is doing
     lie, gone, home,                      // plays dead; is not there at all; is in its room, where nothing is aimed at it unseen
     host,                                 // on whom it is: { id, limb, side }, see RIDE; or null
   });
   world.blocked(ax, ay, az, bx, by, bz)   // true if something stands between two points
   world.ray(ax, ay, az, bx, by, bz)       // the first thing between them: { y, ny }, or null
   chase.stun, chase.cup, chase.glue       // the roach cannot be steered
   chase.tap()                             // out from under the cup, off the glue
   chase.threat, chase.tempo                // the blow that is about to hit, or null; how fast time should go meanwhile, 0..1
   chase.dodge()                           // leaps out of its way: that one misses
   chase.scary, chase.boo()                 // whose face it is at, or null; frightens them, and those around
   chase.box, chase.gnaw()                  // the box whose cable it can bite, or null; starts to, and has to keep still then
   chase.usher(g, dt)                       // only this one moves: for the picture of somebody who comes in
   chase.fear, chase.haul, chase.worth     // what it has spread today, in all and by what; what everything counts times just now
   chase.bright, chase.flare()             // whether the great light is ready; blinds everybody */
export class Chase {
  constructor({ world, nav, guards, staff = [], boxes = [], perks = upgraded(), random = Math.random }) {
    Object.assign(this, { world, nav, guards, staff: [...staff], boxes, perks, random });
    this.net = { left: 0, wait: 0, at: null }; this.chew = this.nick = null; // s without network, s until it is mended, and where it was cut; { box, t } while it bites, and how far it got when it had to let go
    this.wanted = new Wanted();
    this.health = HERO.health; this.armour = HERO.armour; this.stun = 0; this.safe = 0; this.prey = false; this.cup = null; this.escapes = 0; this.over = null; this.dead = false;
    this.clouds = []; this.gas = 0; this.choke = 'spray'; this.cough = 0; this.traps = []; this.glue = null; this.time = 0; this.events = []; this.sound = 0; this.again = 0; this.crash = null; this.blame = 0; this.kicked = false; this.was = {}; this.saw = new Set(); this.calls = []; this.hoarse = 0; this.sun = 1; this.ride = null;
    this.lull = 0; // s with nobody after it
    this.fear = 0; this.haul = { scare: 0, dodge: 0, wreck: 0, net: 0, eat: 0, home: 0 }; this.tops = new Set(); this.wave = { n: 0, points: 0, next: [] }; this.cry = false; // wave: how many have screamed one after the other, and who is next; cry: somebody just has
    this.feints = perks.feints; this.feint = false; // how often it still can play dead before their eyes, and whether it does
    this.threat = null; this.evade = 0; this.chain = this.dodges = this.longest = 0; // evade: s in which nothing hits it; how many blows have missed in a row, in all, and the longest row
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  // Whether there is something over that place which hides it from people on their feet
  under({ x, y, z, n }) { const up = y + 0.03 * (n?.y ?? 1); return y < STOOP.low && ((n?.y ?? 1) < -0.5 || this.world.blocked(x + 0.03 * (n?.x ?? 0), up, z + 0.03 * (n?.z ?? 0), x + 0.03 * (n?.x ?? 0), STOOP.above, z + 0.03 * (n?.z ?? 0))); }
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
    this.stun = Math.max(0, this.stun - dt); this.safe = Math.max(0, this.safe - dt); this.evade = Math.max(0, this.evade - dt);
    // Playing dead only fools those who were not looking just then, unless it has learnt to
    const lie = h.lie && !h.air && !this.stun && !this.cup;
    if (lie && !this.was.lie) { const seen = w.state === 'hunted'; this.feint = seen && this.feints > 0 && !h.host; if (this.feint) this.feints--; this.dead = !seen || this.feint; this.emit(this.feint ? 'feint' : this.dead ? 'dead' : 'bluff'); }
    if (!lie) this.dead = this.feint = false;
    const hero = { ...h, dead: this.dead, feint: this.feint, stun: this.stun, safe: this.safe, prey: this.prey, cup: this.cup, glue: !!this.glue };
    this.hero = hero;
    this.listen(dt, h, hero);

    const c = this.c = { hero, world: this.world, nav: this.nav, guards: this.guards, under: (p) => this.under(p), wanted: w, stars: Math.max(1, w.stars), time: this.time, cups: this.cups, free: (kind, x, z) => this.room(kind, x, z), emit: (t, d) => this.emit(t, d), impact: (g, a) => this.impact(g, a), swatted: (g, a) => this.swatted(g, a), helpers: (g) => this.helpers(g) };
    c.lead = this.lead = this.leader();
    for (const g of this.guards) if (!g.gone) g.step(dt, c);
    for (let g; (g = this.guards.at(-1))?.gone;) { this.guards.pop(); this.staff.unshift(g); g.hunting = false; this.emit('left', { by: g.id, role: g.role }); } // an id is a place in the list: who is out first waits there for those who came after
    this.gnawing(dt, h);
    this.loom();
    this.apart(dt);
    if (h.kick && !this.kicked) this.kick(h);
    if (!h.kick) this.kicked = false;

    this.cling(dt, h); this.spread(dt); const seen = !this.cup && (this.cry || this.guards.some((g) => g.sure)); this.cry = false;
    if (w.state === 'calm') this.saw = new Set(); else for (const g of this.guards) if (g.sure && !this.saw.has(g.id)) { this.saw.add(g.id); this.again = 0; const up = this.saw.size > 1 ? w.add(STARS.crime.witness) : null; if (up) this.emit(up, { stars: w.stars }); }
    const news = this.cup ? null : w.step(dt, seen, h, { hidden: h.hidden, home: h.home, dead: this.dead, feint: this.feint });
    if (news) this.emit(news, { stars: w.stars });
    if (news === 'start' && this.blame > 0) { const up = w.add(this.blame); this.blame = 0; if (up) this.emit(up, { stars: w.stars }); }
    this.orders(dt, news);
    this.shout(dt, news, h); this.lure(dt, h);
    this.smoke(dt, h); this.stick(dt, h);
    if (this.cup) this.struggle(dt);
    this.was.lie = lie; this.was.air = h.air;
  }

  // Who takes part: whose things it has broken, those who see it, then those who are closest
  orders(dt, news) {
    const w = this.wanted;
    this.again -= dt;
    if (w.state === 'calm') { if (news === 'free') for (const g of this.guards) { if (g.hunting) { g.state = 'back'; g.path = []; } g.hunting = false; g.know = g.grudge = null; g.angry = 0; g.gauge = 0; g.kneel = null; g.stick = false; g.action = null; g.wait = 0; g.gear = null; if (g.staff && !g.going) g.depart(); } return; }
    if (this.again > 0 && !news) return;
    this.again = 1.5;
    const due = (g) => w.state === 'hunted' && w.stars >= g.staff.star, next = this.staff[0]; if (next && due(next)) this.enter(this.staff.shift());
    const spots = this.guards.find((g) => g.going && !g.going.through && g.sure); if (spots) { this.emit('turns', { by: spots.id, role: spots.role }); for (const g of this.guards) if (g.going && !g.going.through) g.stay(); } // one of those who leave still sees it: nobody leaves
    for (const g of this.guards) if (g.going && !g.going.through && due(g) && !this.guards.some((o) => o.id < g.id && o.going)) g.stay(); // turns round, unless one of those before is already outside and can only come back after this one has left
    const far = (g) => Math.hypot(g.at.x - w.last.x, g.at.z - w.last.z) - (g.sure ? 100 : 0) - (g.hunting ? 1.5 : 0) - (g.action ? 200 : 0) - (g.angry > 0 ? 150 : 0) - (g.staff && w.stars >= g.staff.star ? 400 : 0), most = STARS.hunters[w.stars] + (this.guards.some((g) => g.angry > 0) ? ANGER.more : 0), list = this.guards.filter((g) => !g.going).sort((a, b) => far(a) - far(b));
    list.forEach((g, i) => { const on = i < most || g.sure || (g.hunting && g.role === 'expert') || (g.hunting && g.know && this.time - g.know.time < STARS.keeps); if (on && !g.hunting) { g.slow = i < CROWD.close ? 0 : CROWD.wave * Math.hypot(g.at.x - w.last.x, g.at.z - w.last.z); g.plan = 0; g.path = []; g.wait = 0; g.know = g.grudge && { ...g.grudge, time: this.time }; g.grudge = null; this.emit('joins', { by: g.id }); } if (!on && g.hunting) { g.state = 'back'; g.path = []; g.kneel = null; g.stick = false; } g.hunting = on; if (on) g.rank = i; else g.gear = null; });
    for (const g of list) if (g.staff && g.hunting) { const own = (w.stars >= g.staff.star || g.role === 'expert') && g.empty <= 0 ? g.staff.gear : null; if (!g.gear || (own && g.gear !== own)) { g.gear = own ?? GEAR[0]; g.ready = 1; } }
    for (const g of list) if (g.hunting && !g.gear) { g.gear = GEAR.find((kind) => !list.some((o) => o.gear === kind)) ?? GEAR[0]; g.ready = 1; } // whoever comes instead of another one brings what is missing
  }

  // ---------------- the three of STAFF ----------------
  enter(g) { const first = !g.came; g.came = true; g.arrive(); g.hunting = true; g.slow = 0; g.state = 'chase'; g.gear = g.staff.gear; g.ready = 2; g.rest = 1; this.guards.push(g); this.emit('enters', { by: g.id, role: g.role, first }); }
  usher(g, dt) { if (g.coming) g.step(dt, this.c); else if (g.facing) g.pose(dt, this.c, g.facing); }
  // Who could throw a slipper now if the exterminator calls
  helpers(by) { const h = this.hero; return this.guards.filter((o) => { const d = Math.hypot(o.at.x - h.x, o.at.z - h.z); return o !== by && o.sit === 0 && !o.action && !o.swat && !o.coming && !o.going && o.blind <= 0 && o.stagger <= 0 && o.panic <= 0 && o.offline <= 0 && o.id !== h.host?.id && o.crouch < 0.3 && d > STRIKE.throw.from && d < EXPERT.hears; }); }
  volley(by) {
    const h = this.hero, near = (o) => Math.hypot(o.at.x - h.x, o.at.z - h.z), who = this.helpers(by).sort((a, b) => near(a) - near(b)).slice(0, EXPERT.most), from = this.random() * 6.283, [least, most] = EXPERT.ring;
    who.forEach((o, i) => { o.strike('throw', this.c, EXPERT.volley); const a = from + (i / Math.max(1, who.length - 1)) * 6.283, r = i && !h.host ? least + (most - least) * this.random() : 0; o.action.off = { x: Math.sin(a) * r, z: Math.cos(a) * r }; }); // the first one is meant for it, the others land around it
    this.emit('volley', { by: by.id, n: who.length });
  }

  // Who sees the roach through what it hides behind, or null
  get pierced() { return this.guards.find((g) => g.through) ?? null; }
  // m to those who could
  get goggles() { const h = this.hero, g = this.guards.find((o) => o.role === 'expert' && !o.coming && !o.going && o.blind <= 0 && o.empty <= 0); return g && h && !h.home ? Math.hypot(g.at.x - h.x, g.at.z - h.z) : Infinity; }

  // ---------------- the network ----------------
  get box() { const h = this.hero; return !h || h.air || h.host || h.gone || this.net.wait > 0 || this.cup || this.glue || this.stun > 0 || this.over ? null : this.boxes.find((b) => Math.hypot(b.x - h.x, b.z - h.z) < NET.near && Math.abs(b.y - h.y) < 0.12) ?? null; }
  gnaw() { const { box } = this; if (box && !this.chew) this.chew = { box, t: this.nick?.box === box && this.time < this.nick.until ? this.nick.t : 0 }; return !!this.chew; }
  gnawing(dt, h) {
    const { net, chew } = this; net.wait = Math.max(0, net.wait - dt);
    if (net.left > 0 && (net.left -= dt) <= 0) { net.left = 0; this.emit('online'); this.clatter(net.at, NET.comes); }
    if (!chew) return;
    if (this.box !== chew.box || h.speed > 0.2 || h.lie) { this.chew = null; this.nick = { ...chew, until: this.time + NET.keeps }; this.emit('spat'); return; }
    const was = chew.t; chew.t += dt; if (Math.floor(was * 5) !== Math.floor(chew.t * 5)) this.emit('gnaw', { share: chew.t / NET.bite });
    if (chew.t < NET.bite) return;
    this.chew = this.nick = null; net.left = NET.lasts; net.wait = NET.wait; net.at = { ...chew.box }; let n = 0; this.calls = [];
    for (const g of this.guards) if (!g.staff && g.blind <= 0 && g.panic <= 0) { g.unplug(NET.lasts + this.random() * 0.8); n++; }
    const points = this.earn('net', NET.fear * n); this.emit('offline', { n, points, p: net.at });
    if (this.wanted.state === 'calm') this.blame = Math.min(DAMAGE.blame, this.blame + NET.heat); else { const up = this.wanted.add(NET.heat); if (up) this.emit(up, { stars: this.wanted.stars }); }
  }

  listen(dt, h, hero) {
    const loud = (r, p = h) => { for (const g of this.guards) if (g.id !== h.host?.id && Math.hypot(g.at.x - p.x, (g.eye.y - p.y) * 0.5, g.at.z - p.z) < (g.busy ? r * NOISE.busy : r)) g.hear(p, { wanted: this.wanted, time: this.time }); };
    this.loud = loud;
    if (this.crash) { const { p, reach } = this.crash; this.crash = null; loud(reach, p); }
    if (this.was.air && !h.air && !h.host) loud(NOISE.land * 0.6);
    this.sound -= dt;
    if (this.sound > 0) return;
    this.sound = 0.3;
    if (hero.fly) loud(NOISE.fly); else if (hero.swing) loud(NOISE.swing); else if (hero.dash) loud(NOISE.dash);
  }

  // Something has fallen down: those around look there. The loudest of a moment counts
  clatter(p, reach) { if (reach > (this.crash?.reach ?? 0)) this.crash = { p: { x: p.x, y: p.y, z: p.z, n: { x: 0, y: 1, z: 0 } }, reach }; }

  // ---------------- fear ----------------
  get worth() { return this.wanted.bonus * (1 + FEAR.step * Math.min(this.chain, FEAR.chain)); }
  earn(kind, base, k = this.worth) { const n = Math.round(base * k); this.fear += n; this.haul[kind] += n; return n; }
  startles(g, face = false) { return g.scare <= 0 && g.panic <= 0 && g.blind <= 0 && g.stagger <= 0 && !g.coming && !g.going && (face || !(g.staff?.brave || g.role === 'expert')); } // face: face to face with it. The exterminator only falls for that
  get scary() {
    const h = this.hero; if (!h?.host || h.gone || this.cup || this.stun > 0 || this.over) return null;
    const g = this.guards.find((o) => o.id === h.host.id); return g && this.startles(g, true) && dist(h, g.eye) < FEAR.face ? g : null;
  }

  boo() {
    const g = this.scary; if (!g) return false;
    if (!g.staff?.brave) { this.scream(g); return true; }
    g.scare = RIDE.again / 2; g.itch = 1; if (this.ride) this.ride.told = RIDE.knows; this.emit('brave', { by: g.id }); return true;
  }
  // The first one, or whoever the one before has set off
  scream(g, first = true) {
    const { wave, perks } = this, w = this.wanted; if (first) Object.assign(wave, { n: 0, points: 0, next: [] });
    const expert = g.role === 'expert'; g.scare = RIDE.again; g.panic = RIDE.panic; g.offline = 0; g.itch = 0; g.dash = null; this.cry = true;
    const points = this.earn('scare', FEAR.scream * (1 + perks.more * wave.n++) * (g.staff?.worth ?? 1)); wave.points += points;
    this.emit('scream', { by: g.id, n: wave.n, points, sum: wave.points });
    if (g.staff?.drops) { if (g.gear === g.staff.gear) this.emit('drops', { by: g.id, fewer: expert && w.drop(), stars: w.stars }); g.empty = g.staff.drops; if (g.gear) g.gear = GEAR[0]; g.action = null; }
    const up = expert ? null : w.add(first ? STARS.crime.head : STARS.crime.scream); if (up) this.emit(up, { stars: w.stars });
    const far = (o) => Math.hypot(o.at.x - g.at.x, o.at.z - g.at.z), h = this.hero;
    for (const o of [...this.guards].sort((a, b) => far(a) - far(b))) if (o !== g && far(o) < perks.loud && this.startles(o) && !wave.next.some((c) => c.g === o)) wave.next.push({ g: o, left: FEAR.hop * (0.7 + 0.6 * this.random()) });
    if (!first) return;
    const [soon, late] = SHOUT.delay; for (const o of this.guards) if (o !== g && far(o) < RIDE.loud) this.calls.push({ g: o, p: { x: h.x, y: h.y, z: h.z, n: h.n }, left: soon + this.random() * (late - soon) });
  }
  spread(dt) {
    const { wave, perks } = this; for (const c of wave.next) c.left -= dt;
    const due = wave.next.filter((c) => c.left <= 0); wave.next = wave.next.filter((c) => c.left > 0);
    for (const { g } of due) if (wave.n < perks.most && this.startles(g)) this.scream(g, false);
  }

  // Something is broken. Returns what that is worth. p: where; price: NT$; owner: the id of whose it was, or null; yours: the roach did it, not a colleague
  wreck({ p, price = 0, owner = null, yours = true, kind }) {
    if (this.over) return 0;
    const points = this.earn('wreck', FEAR.wreck + price / FEAR.price);
    if (yours && price >= DAMAGE.dear) {
      const heat = DAMAGE.least + (DAMAGE.most - DAMAGE.least) * Math.min(1, price / DAMAGE.top);
      if (this.wanted.state === 'calm') this.blame = Math.min(DAMAGE.blame, this.blame + heat); else { const up = this.wanted.add(heat); if (up) this.emit(up, { stars: this.wanted.stars }); }
    }
    const g = this.guards.find((o) => o.id === owner); if (!g || Math.hypot(g.at.x - p.x, g.at.z - p.z) > ANGER.hears) return points;
    g.angry = ANGER.lasts; g.grudge = { x: p.x, y: p.y, z: p.z, n: { x: 0, y: 1, z: 0 } }; this.again = 0; this.emit('angry', { by: g.id, kind }); return points;
  }

  // It has been quiet for too long: the nearest one who walks about has heard something
  lure(dt, h) {
    if (this.wanted.state !== 'calm' || h.home || h.host || h.gone || this.blind > 0 || this.guards.some((g) => g.gauge > 0.5)) { this.lull = this.wanted.state !== 'calm' ? -LULL.rest : h.home ? 0 : Math.min(this.lull, LULL.first - 1); return; }
    for (const o of this.guards) if (o.lured > 0 && o.rate <= 0 && o.know) { o.know.x = h.x; o.know.y = h.y; o.know.z = h.z; } // after the sound of its feet
    if ((this.lull += dt) < LULL.first) return;
    this.lull -= LULL.every;
    const near = (o) => Math.hypot(o.at.x - h.x, o.at.z - h.z), walk = (o) => { const way = this.nav.path(o.at, h); return way.reduce((s, p, i) => s + Math.hypot(p.x - (way[i - 1] ?? o.at).x, p.z - (way[i - 1] ?? o.at).z), !way.length ? Infinity : o.lured > 0 ? -2 : 0); }; // m; rather the one who is on the way already
    const [, g] = this.guards.filter((o) => !o.seat && !o.going && !o.coming && o.offline <= 0 && o.blind <= 0 && o.stagger <= 0 && !o.hunting).sort((a, b) => near(a) - near(b)).slice(0, 3).map((o) => [walk(o), o]).sort(([a], [b]) => a - b)[0] ?? [];
    if (!g) return;
    const fresh = g.lured <= 0; g.lured = LULL.lasts; g.phone = false; g.learn(h, { time: this.time }, 0.3); g.time = 0; if (fresh) this.emit('curious', { by: g.id });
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

  // The exterminator on his feet with his gun, after the roach: the others make way for him
  leader() { const g = this.wanted.state === 'hunted' && !this.cup ? this.guards.find((o) => o.role === 'expert') : null; return g?.hunting && g.gear === 'gun' && !g.coming && !g.going && g.blind <= 0 && g.stagger <= 0 && g.panic <= 0 && g.offline <= 0 ? g : null; }

  // ---------------- dodging ----------------
  // What is about to hit the roach unless it gets out of the way. Remembers which blows were meant for it
  loom() {
    const h = this.hero; this.threat = null;
    if (this.stun > 0 || this.cup || this.glue || h.gone) return;
    for (const g of this.guards) for (const a of [g.action, g.swat]) {
      if (!a?.locked || a.done || !DODGE.kinds.includes(a.kind) || (this.safe > 0 && !(a.kind === 'cup' && this.prey)) || (a.kind === 'cup' && h.host) || (a === g.swat && h.host?.id !== g.id)) continue;
      a.barred ??= a !== g.swat && g.barred(a, this.world); if (a.barred) continue;
      const left = a.wind - a.t, r = STRIKE[a.kind].radius + 0.018 + DODGE.near;
      if (dist(h, a.p) > r && Math.hypot(h.x + h.v.x * left - a.p.x, h.y + h.v.y * left - a.p.y, h.z + h.v.z * left - a.p.z) > r) continue; // it runs on
      if (!a.meant) { a.meant = true; this.emit('threat', { by: g.id, kind: a.kind }); }
      if (!a.evaded && !(this.threat?.left < left)) this.threat = { by: g.id, kind: a.kind, p: a.p, left };
    }
  }

  // So slow that there is time to react
  get tempo() { return this.threat ? Math.min(1, STRIKE[this.threat.kind].lock / DODGE.time[Math.max(1, this.wanted.stars)]) : 1; }

  // It leaps aside. Returns what would have hit it, or null: then there was nothing to dodge
  dodge() {
    const { threat } = this; if (!threat) return null;
    const leap = { late: false, paid: false }; // one leap is one dodge, out of the way of however many
    for (const g of this.guards) for (const a of [g.action, g.swat]) if (a?.meant && !a.done) { a.evaded = leap; leap.late ||= a.wind - a.t < DODGE.late * STRIKE[a.kind].lock; }
    this.evade = Math.max(DODGE.lasts, threat.left + 0.03); this.threat = null; return threat;
  }

  // A blow that was meant for it has come down without hitting it
  missed(g, a) {
    const leap = a.evaded; if (!a.meant || this.stun > 0 || this.cup || this.over || leap?.paid) return;
    if (leap) leap.paid = true;
    const w = this.wanted; this.longest = Math.max(this.longest, ++this.chain); this.dodges++; this.charge(DODGE.sun);
    this.emit('dodged', { by: g.id, kind: a.kind, p: { ...a.p }, chain: this.chain, late: !!leap?.late, points: this.earn('dodge', FEAR.dodge * (leap?.late ? DODGE.shave : 1)) });
    const up = w.add(STARS.crime.dodge); if (up) this.emit(up, { stars: w.stars });
  }

  impact(g, a) {
    const h = this.hero, r = STRIKE[a.kind].radius, hit = !this.cup && !a.evaded && this.evade <= 0 && !a.stopped && !(a.kind === 'cup' && h.host) && (this.safe <= 0 || (a.kind === 'cup' && this.prey)) && !h.gone && dist(h, a.p) < r + 0.018;
    if (a.kind === 'call') { this.volley(g); return; }
    if (a.kind === 'spray' || a.kind === 'bomb') { for (const p of a.row ?? [a.p]) if (p === a.row?.[0] || !a.row || !this.world.blocked(a.p.x, a.p.y + 0.06, a.p.z, p.x, p.y + 0.06, p.z)) this.clouds.push({ ...p, kind: a.kind, age: 0, r: 0.1 }); this.emit(a.kind, { by: g.id, p: a.p }); return; } // not through a panel
    // Meant for what sits on a colleague
    const o = a.on !== null && a.on !== undefined && a.on !== g.id && !a.stopped && STRIKE[a.kind].harm ? this.guards.find((k) => k.id === a.on) : null;
    if (o && Math.hypot(o.at.x - a.p.x, o.at.z - a.p.z) < RIDE.oops) { o.stagger = 1.7; o.action = null; o.itch = 0; a.sorry = true; }
    if (a.kind === 'trap') { this.traps.push({ x: a.p.x, y: a.p.y, z: a.p.z, yaw: a.yaw, age: 0 }); this.emit('trap', { by: g.id, p: a.p }); return; }
    this.emit('impact', { by: g.id, kind: a.kind, p: { ...a.p }, n: a.n, hit });
    if (a.kind === 'gun' && !a.stopped && !a.air) this.clouds.push({ ...a.p, kind: 'gun', age: 0, r: 0.1 });
    a.hit = hit;
    if (a.sorry) this.emit('oops', { by: g.id, to: a.on, hit });
    if (!hit) { this.missed(g, a); return; }
    if (a.kind === 'cup') { const at = h.air ? a.p : h; // in the air: pressed down on the surface below
      this.cup = { by: g.id, p: { x: at.x, y: at.y, z: at.z }, n: h.air ? a.n : h.n, got: 0.25, left: Math.max(CUP.least, CUP.time - CUP.less * this.escapes), whole: Math.max(CUP.least, CUP.time - CUP.less * this.escapes) }; this.stun = this.chain = 0; this.emit('caught', { by: g.id }); } else this.hurt(a.kind);
  }

  hurt(by) {
    const before = { armour: this.armour, health: this.health }, left = STRIKE[by].harm * (1 - this.perks.shell) - this.armour;
    this.armour = Math.max(0, -left); this.health = Math.max(0, this.health - Math.max(0, left));
    if (this.health <= 0) { this.over = by; this.emit('over', { by }); return; }
    const { chain } = this; this.stun = (before.armour ? HERO.daze : HERO.stun) + (STRIKE[by].shock ?? 0); this.safe = this.stun + HERO.safe * 0.5; this.prey = !before.armour; this.chain = 0;
    if (this.glue) { const { trap } = this.glue; this.traps = this.traps.filter((t) => t !== trap); this.glue = null; } // knocked off the glue as well
    // nobody hits it again while it is down, but the cup may come
    this.emit('hurt', { armour: this.armour, health: this.health, before, by, chain });
  }

  // ---------------- on somebody ----------------
  // Whoever it sits on knows nothing of it until somebody else calls out; then it itches. What they do about it
  cling(dt, h) {
    for (const g of this.guards) if (g.id !== h.host?.id) { g.itch = Math.max(0, g.itch - dt); g.patience = Math.min(RIDE.itch, g.patience + RIDE.calm * dt); }
    if (!h.host || this.cup || h.gone) { this.ride = null; return; }
    const g = this.guards.find((o) => o.id === h.host.id), { limb } = h.host;
    if (this.ride?.by !== g.id) { this.ride = { by: g.id, head: 0, told: 0 }; this.emit('aboard', { by: g.id }); }
    if (limb === 'head' && !this.tops.has(g.id)) { this.tops.add(g.id); this.emit('top', { by: g.id, points: this.earn('scare', FEAR.top) }); }
    const ride = this.ride, teller = this.guards.find((o) => o !== g && o.sure);
    if (teller && !ride.told) { g.itch = Math.max(g.itch, RIDE.told); this.emit('onyou', { by: teller.id, to: g.id }); }
    ride.told = teller ? RIDE.knows : Math.max(0, ride.told - dt);
    if (g.blind > 0 || g.stagger > 0 || g.panic > 0 || g.offline > 0 || g.coming || g.going) { ride.head = 0; return; }
    if (!ride.told) { ride.head = 0; g.itch = Math.max(0, g.itch - dt); return; }
    ride.head = limb === 'head' ? ride.head + dt : 0;
    if (ride.head > RIDE.head && g.scare <= 0 && !g.staff?.brave) { this.scream(g); return; }
    if (g.swat || g.action) return;
    const front = h.n.x * Math.sin(g.yaw) + h.n.z * Math.cos(g.yaw) > 0.3; g.itch += (dt * RIDE.fast[limb === 'trunk' ? (front ? 'front' : 'back') : limb]) / g.patience;
    if (g.itch < 1) return;
    const kind = limb === 'shin' ? 'shake' : 'pat';
    g.swat = { kind, t: 0, wind: STRIKE[kind].wind, p: { x: h.x, y: h.y, z: h.z }, n: h.n, limb, side: h.host.side, locked: false, done: false }; g.phone = false;
    this.emit('itch', { by: g.id, kind });
  }

  // The hand comes down, or the leg has been shaken for long enough
  swatted(g, a) {
    const h = this.hero, on = h.host?.id === g.id && !this.cup && !h.gone, hit = on && (a.kind === 'pat' ? this.safe <= 0 && !a.evaded && this.evade <= 0 && dist(h, a.p) < STRIKE.pat.radius : h.host.limb === 'shin' && h.host.side === a.side);
    g.itch = 0; g.patience = Math.max(RIDE.least, g.patience * RIDE.less);
    this.emit('swat', { by: g.id, kind: a.kind, p: { ...a.p }, n: a.n, hit });
    if (hit && a.kind === 'pat') this.hurt('pat'); else if (hit) this.emit('shaken', { by: g.id }); else this.missed(g, a);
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
    } else if (!h.air && !h.host && !this.stun && !this.cup) for (const t of this.traps) {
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

  // Returns what the food is worth, times what, and how much health it gave back
  eat() { const w = this.wanted, healed = Math.min(HERO.meal, HERO.health - this.health); this.health += healed; this.charge(SUN.meal); const up = w.state !== 'calm' ? w.add(STARS.crime.eat) : null; if (up) this.emit(up, { stars: w.stars }); const k = this.worth; return { points: this.earn('eat', FEAR.meal), worth: k, healed }; }

  // Through its door: also for those that are after it. Returns what it has got together
  home() { this.earn('home', FEAR.home * this.wanted.stars, 1); return this.fear; }

  kick(h) {
    for (const g of this.guards) {
      if (g.coming) continue;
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
      const S = STRIKE[c.kind]; c.age += dt; c.r = (S.pool ?? S.radius) * Math.min(1, (c.kind === 'bomb' ? 0.2 : 0.35) + c.age * S.grow);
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

  // Everybody steps out of the exterminator's way, to the side he does not walk to
  part(boss, dt) {
    const ux = Math.sin(boss.yaw), uz = Math.cos(boss.yaw), walks = boss.speed > 0.2, [near, front] = EXPERT.aside;
    for (const g of this.guards) {
      if (g === boss || g.sit > 0 || g.crouch > 0.3) continue;
      const dx = g.at.x - boss.at.x, dz = g.at.z - boss.at.z, d = Math.hypot(dx, dz) || 0.01, along = dx * ux + dz * uz; if (d > (walks && along > 0 ? front : near)) continue;
      const off = dx * uz - dz * ux, side = Math.sign(off) || (g.id % 2 ? 1 : -1), k = EXPERT.shove * dt, out = [dx / d, dz / d], ways = walks ? [[uz * side, -ux * side], [-uz * side, ux * side], out] : [out, [out[1], -out[0]], [-out[1], out[0]]];
      const way = (walks && Math.abs(off) > near ? [] : ways).find(([x, z]) => this.nav.free(g.at.x + x * k, g.at.z + z * k)); if (way) { g.at.x += way[0] * k; g.at.z += way[1] * k; }
    }
  }
  // People do not walk through each other
  apart(dt) {
    const G = this.guards, boss = G.find((g) => g.role === 'expert' && g.sit === 0); if (boss) this.part(boss, dt);
    for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
      const a = G[i], b = G[j], dx = b.at.x - a.at.x, dz = b.at.z - a.at.z, d = Math.hypot(dx, dz) || 0.01;
      if (d > 0.5) continue;
      for (const [g, s] of [[a, -1], [b, 1]]) { if (g.sit > 0 || g.crouch > 0.3 || g === boss) continue; const k = Math.min(0.5 - d, dt * 0.8) * s, x = g.at.x + (dx / d) * k, z = g.at.z + (dz / d) * k; if (this.nav.free(x, z)) { g.at.x = x; g.at.z = z; } }
    }
  }
}
export { SIGHT };
