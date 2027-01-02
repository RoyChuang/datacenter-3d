import { ANGER, CROWD, LULL, PEOPLE as P, RIDE, SIGHT as S, STRIKE } from './rules.js';
import { notice, wrap } from './sight.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), towards = (v, to, step) => (Math.abs(to - v) <= step ? to : v + Math.sign(to - v) * step);

/* One colleague: what they see, decide and do. Nothing is drawn here; whoever draws them reads
   at, yaw, speed, sit, crouch, gaze, eye, state, mark and action.

   work, patrol → suspect ('?') → chase ('!') → search → back to work
   It only ever goes by `know`, where it last saw or heard the roach, never by where the roach really is. */
export class Guard {
  constructor({ id, seat = null, route = [], at, yaw = 0, random = Math.random }) {
    Object.assign(this, { id, seat, route, random, yaw });
    this.at = { ...(at ?? seat) }; if (seat) this.yaw = seat.yaw;
    this.sit = seat ? 1 : 0; this.crouch = 0; this.speed = 0;
    this.state = seat ? 'work' : 'patrol'; this.time = 0; this.wait = 1 + random() * 2; this.path = []; this.leg = Math.floor(random() * Math.max(1, route.length)); this.plan = 0;
    this.gauge = 0; this.rate = 0; this.know = null; this.check = id * 0.02; this.unsure = 0;
    this.gaze = { yaw: this.yaw, pitch: -0.15 }; this.aim = { yaw: this.yaw, pitch: -0.15 }; this.glance = P.work[0] + random() * (P.work[1] - P.work[0]);
    this.action = null; this.rest = 0; this.gear = null; this.ready = 1; // gear: see GEAR; ready: s until it can be used again
    this.stagger = 0; this.blind = 0; this.hunting = false; // blind: s it lasts, hands before the eyes
    this.rank = 0; this.slow = 0; // the how manieth of those after the roach; s until they join in
    this.angry = 0; this.grudge = null; // s it lasts that something of theirs was broken; where that was, until they have looked
    this.lured = 0; // s it still goes and looks what has been heard
    this.itch = 0; this.patience = RIDE.itch; this.swat = null; // what crawls on them, 0..1; s it takes; how they get rid of it: { kind, t, wind, p, n, limb, side }
    this.panic = 0; this.scare = 0; this.dash = null; // s they still run about; s until they can be scared like that again; where to
    this.base = this.yaw; this.since = 0; // what they look round from while they stand
    this.scan = random() * 6; this.eye = { x: 0, y: 0, z: 0 }; this.face();
  }

  get mark() { return this.stagger > 0 || this.blind > 0 ? '' : this.hunting ? '!' : this.state === 'suspect' || this.gauge >= S.curious ? '?' : ''; }
  get sign() { return this.mark && this.angry > 0 ? '怒' : this.mark; } // what is over the head
  get busy() { return !!this.seat && this.state === 'work'; } // sits at the desk and works
  get close() { return this.busy ? S.desk : S.close; } // m, see sight.js
  get sure() { return this.rate > 0.1 && this.gauge >= 1; } // has the roach in view and knows what it is
  face() {
    const e = P.eye, y = e.stand + (e.sit - e.stand) * this.sit, s = this.sit ? 0.02 : 0.08 + 0.35 * this.crouch;
    this.eye.x = this.at.x + Math.sin(this.yaw) * s; this.eye.z = this.at.z + Math.cos(this.yaw) * s; this.eye.y = y + (e.crouch - y) * this.crouch;
  }

  // c: { hero, world, nav, wanted, stars, emit, mayStrike }
  step(dt, c) {
    this.time += dt; this.scan += dt * (this.rate > 0.08 ? 0.12 : 1); this.rest -= dt; this.ready -= dt; // the eyes stay where something moved
    this.scare -= dt; this.angry = Math.max(0, this.angry - dt); this.lured = this.hunting ? 0 : Math.max(0, this.lured - dt);
    if (this.blind > 0 || this.stagger > 0) { this.swat = null; this.panic = 0; }
    if (this.blind > 0) { this.grope(dt, c); return; }
    this.perceive(dt, c);
    let go = null, pace = 0;
    if (this.stagger > 0) { this.stagger -= dt; this.action = null; this.aim.pitch = 0.3; } else if (this.panic > 0) [go, pace] = this.flee(dt, c); else if (this.swat) this.scratch(dt, c); else if (this.action) [go, pace] = this.act(dt, c) ?? [null, 0];
    else [go, pace] = this.hunting ? this.hunt(dt, c) : this.live(dt, c);
    this.move(dt, c, go, pace);
    this.turn(dt);
    this.face();
  }

  dazzle(s) { this.blind = s; this.action = null; this.rate = this.gauge = 0; this.know = null; this.path = []; this.plan = 0; this.wait = 0; this.phone = false; }
  // Stays where it is until it sees again. Who was after the roach then only knows where it was last seen
  grope(dt, c) {
    this.blind = Math.max(0, this.blind - dt); this.stagger = Math.max(0, this.stagger - dt); this.crouch = towards(this.crouch, 0, dt * 2.5); this.aim.yaw = this.yaw; this.aim.pitch = -0.4;
    this.move(dt, c, null, 0); this.turn(dt); this.face();
    if (!this.blind && !this.hunting) { this.state = this.seat && this.sit === 1 ? 'work' : 'back'; this.time = 0; }
  }

  perceive(dt, c) {
    this.check -= dt;
    if (this.check > 0) return;
    this.check += S.check;
    const h = c.hero, alert = c.wanted.state !== 'calm';
    // Nobody sees what crawls on themselves, nor what is behind somebody else
    const e = this.eye, ahead = (e.x - h.x) * h.n.x + (e.y - h.y) * h.n.y + (e.z - h.z) * h.n.z, covered = h.host && (h.host.id === this.id || ahead < -0.15 * Math.hypot(e.x - h.x, e.y - h.y, e.z - h.z));
    let r = h.gone || covered || h.feint ? 0 : notice(this.eye, this.gaze.yaw, this.gaze.pitch, h, h, this.close);
    if (h.host && !h.gone && !covered && !h.feint && flat(e, h) < RIDE.seen && Math.abs(wrap(Math.atan2(h.x - e.x, h.z - e.z) - this.gaze.yaw)) < RIDE.wide) r = Math.max(r, RIDE.glance * (h.speed > S.moving ? 1 : RIDE.calmly) * (this.busy ? RIDE.calmly : 1)); // something on a colleague catches the eye
    if (r > 0 && c.world.blocked(this.eye.x, this.eye.y, this.eye.z, h.x + h.n.x * 0.025, h.y + h.n.y * 0.025, h.z + h.n.z * 0.025)) r = 0;
    this.rate = r * ((alert || this.angry > 0) && !h.dead ? S.alert : 1);
    const before = this.gauge;
    this.gauge = clamp(this.gauge + (this.rate > 0 ? this.rate : -S.forget * (this.hunting ? 2 : 1)) * S.check, 0, 1.3);
    if (this.rate > 0 && this.gauge >= S.curious) this.learn(h, c);
    if (before < S.curious && this.gauge >= S.curious && !alert) c.emit('curious', { by: this.id });
  }

  learn(p, c, error = 0) { const r = this.random; this.know = { x: p.x + (r() - 0.5) * error, y: p.y, z: p.z + (r() - 0.5) * error, n: p.n, time: c.time }; if (!this.hunting && this.state !== 'suspect') { this.state = 'suspect'; this.time = 0; this.path = []; } }
  hear(p, c) { if (this.blind <= 0 && this.rate <= 0 && this.stagger <= 0) { if (this.hunting && c.wanted.state === 'lost') { this.learn(p, c, 0.5); this.plan = 0; this.wait = 0; } else if (!this.hunting) this.learn(p, c, 0.6); } }

  called(p, c) { if (this.hunting || this.rate > 0 || this.stagger > 0 || this.blind > 0) return false; this.learn(p, c, 0.4); this.time = 0; return true; } // somebody near cried out; whether that is news

  // ---------------- not after anybody ----------------
  live(dt, c) {
    const cross = this.angry > 0, most = cross ? ANGER.look : this.lured > 0 ? LULL.lasts : P.suspect;
    if (cross && this.grudge) { this.learn(this.grudge, c, 0.2); this.grudge = null; this.time = 0; }
    if (this.state === 'suspect') {
      if (this.rate > 0) this.time = Math.min(this.time, most - 1);
      if (!this.know || this.time > most) { this.state = 'back'; this.path = []; this.know = null; return [null, 0]; }
      this.watch(this.know);
      if (cross) return [flat(this.at, this.know) > 1.1 ? this.know : this.seat?.out ?? null, P.chase[1]]; // also up from the desk
      if (this.lured > 0 && flat(this.at, this.know) > LULL.near) { if (this.rate <= 0) this.ahead(-0.5, Math.sin(this.scan * 2) * 0.5); return [this.know, LULL.pace[+(flat(this.at, this.know) < 3)]]; }
      if (this.time > 1 && !this.seat && flat(this.at, this.know) > 1.5) return [this.know, P.walk * 0.8];
      return [null, 0];
    }
    if (this.seat) {
      if (this.state !== 'work') { if (flat(this.at, this.seat.out) > 0.15 && this.sit === 0) { this.ahead(-0.2); return [this.seat.out, P.walk]; } this.state = 'work'; }
      this.glance -= dt;
      if (this.glance < 0) { const r = this.random; const [a, b] = this.looking ? P.work : P.raise; this.glance = a + r() * (b - a); this.looking = !this.looking; this.side = (r() - 0.5) * 2.2; this.low = -0.75 * r(); }
      this.aim.yaw = this.seat.yaw + (this.looking ? this.side : 0); this.aim.pitch = this.looking ? this.low : -0.12;
      return [this.seat, 0];
    }
    this.state = 'patrol';
    if (this.wait > 0) {
      this.wait -= dt;
      if (this.phone) { this.aim.yaw = this.yaw; this.aim.pitch = -0.75; } else { this.aim.yaw = this.base + Math.sin(this.scan * 0.9) * 1.0; this.aim.pitch = -0.42; }
      if (this.wait <= 0) this.leg = (this.leg + 1) % this.route.length;
      return [null, 0];
    }
    const to = this.route[this.leg];
    if (flat(this.at, to) < 0.25) { const r = this.random; this.wait = P.pause[0] + r() * (P.pause[1] - P.pause[0]); this.phone = r() < 0.3; this.base = this.yaw; this.time = 0; }
    this.ahead(-0.3 + 0.1 * Math.sin(this.scan * 0.9), Math.sin(this.scan * 0.7) * 0.35);
    return [to, P.walk];
  }

  // ---------------- after the roach ----------------
  hunt(dt, c) {
    const h = c.hero, k = this.know ?? c.wanted.last;
    if (!k || (this.slow -= dt) > 0) return [null, 0];
    if (h.cup) { this.watch(h); return [flat(this.at, h) > 0.95 ? h : null, P.walk]; }
    if (c.wanted.state === 'hunted' && h.host?.id !== this.id) {
      const last = c.wanted.last; // they call out to each other where it is
      if (this.rate <= 0 && last) this.know = { ...last, time: c.time };
      this.state = 'chase'; this.crouch = towards(this.crouch, 0, dt * 2.5); this.watch(this.know ?? k); this.plan = 0;
      const d = flat(this.at, h);
      const over = h.y > P.high; // the head
      if (this.rest <= 0 && this.sit === 0 && (!h.air || h.swing || this.gear === 'zap') && c.mayStrike(this)) {
        const away = flat(c.nav.stand(h.x, h.z), h), far = over || away > P.reach, kind = h.prey && h.stun > 0.1 && d < STRIKE.cup.within && h.y < P.high && !h.host && !c.cups && this.rate > 0 ? 'cup' : h.safe > 0 || h.stun > 0 ? null : this.special(c, d) ?? ((h.air && !h.swing) || this.gear === 'zap' ? null : d < STRIKE.stomp.to && h.y < 0.04 && !h.host && this.rate > 0 && this.random() < STRIKE.stomp.share ? 'stomp' : d < P.reach && h.y < P.high && this.rate > 0 ? 'slap'
          : this.rate > 0 && d < STRIKE.throw.to && (far || d > 1.6) && (over || d > STRIKE.throw.from) ? 'throw' : null);
        if (kind) { const S = STRIKE[kind]; this.action = { kind, t: 0, wind: S.wind[c.stars] ?? S.wind, p: { x: h.x, y: h.y, z: h.z }, n: h.n, locked: false, ...(kind === 'trap' ? this.spot : null) }; if (S.every) this.ready = S.every; c.emit('wind', { by: this.id, kind }); return [null, 0]; }
      }
      // A little apart from each other instead of all in one place
      const turn = this.rank * 2.4, goal = { x: k.x + Math.sin(turn) * 0.35 * Math.min(1, this.rank), z: k.z + Math.cos(turn) * 0.35 * Math.min(1, this.rank) };
      return [d > (over ? STRIKE.throw.back : 0.6) + CROWD.step * Math.max(0, this.rank - CROWD.close + 1) || this.rate <= 0 ? goal : null, P.chase[c.stars] * (this.angry > 0 ? ANGER.pace : 1)];
    }
    // Out of sight: first to where it was, then from place to place within the area
    this.state = 'search';
    if (this.plan === 0) { this.goal = this.rank ? this.somewhere(c) : this.know ?? k; this.plan = 1; this.wait = 0; this.path = []; }
    if (this.wait > 0) {
      this.wait -= dt;
      this.crouch = towards(this.crouch, this.low && this.wait > 0.5 ? 1 : 0, dt * 2.2);
      this.aim.yaw = this.base + Math.sin((this.time - this.since) * 2.1) * (this.low ? 0.6 : 1.2); this.aim.pitch = this.low ? 0 : -0.45 + 0.25 * Math.sin((this.time - this.since) * 1.3);
      if (this.wait <= 0) this.goal = this.somewhere(c);
      return [null, 0];
    }
    this.crouch = towards(this.crouch, 0, dt * 2.5);
    const there = c.nav.stand(this.goal.x, this.goal.z);
    if (flat(this.at, there) < 0.3) { const r = this.random; this.low = r() < 0.5; this.wait = this.low ? 2.4 : 1.5 + r(); this.since = this.time; this.base = flat(this.goal, this.at) > 0.15 ? Math.atan2(this.goal.x - this.at.x, this.goal.z - this.at.z) : this.yaw + (r() - 0.5) * 3; return [null, 0]; }
    this.ahead(-0.5, Math.sin(this.time * 2) * 0.5);
    return [there, P.search];
  }

  // What is done with the thing this person has brought along; null: nothing just now
  special(c, d) {
    const h = c.hero, kind = this.gear, S = STRIKE[kind], sees = this.rate > 0;
    if (kind === 'zap') return sees && d < S.reach && h.y < P.high ? 'zap' : null;
    if (h.air || this.ready > 0 || !S?.every || d > S.to || d < (S.from ?? 0)) return null;
    if (kind === 'spray') return sees || !h.home ? 'spray' : null;
    if (!sees || h.y > 0.05) return null;
    if (kind === 'bomb') return c.free('bomb') ? 'bomb' : null;
    // Where it is heading, so that it runs onto the glue, across its way
    const fast = Math.hypot(h.v.x, h.v.z), a = fast > 0.1 ? Math.atan2(h.v.x, h.v.z) : this.random() * 6.283, ahead = clamp(fast * 1.5, 0.3, 0.8), x = h.x + Math.sin(a) * ahead, z = h.z + Math.cos(a) * ahead;
    if (!c.free('trap', x, z)) return null;
    this.spot = { p: { x, y: 0, z }, n: { x: 0, y: 1, z: 0 }, yaw: a + (this.random() - 0.5) * 0.6 }; return 'trap';
  }

  somewhere(c) { const w = c.wanted, a = this.random() * 6.283, r = w.radius * Math.sqrt(this.random()); return { x: w.last.x + Math.sin(a) * r, z: w.last.z + Math.cos(a) * r }; }

  act(dt, c) {
    const a = this.action, h = c.hero, S = STRIKE[a.kind];
    a.t += dt;
    a.locked = a.t >= a.wind - S.lock;
    // Aims at what is in view: gone under a desk, the blow goes to where it was
    if (!a.locked) a.on = h.host?.id ?? null;
    if (!a.locked && a.kind !== 'trap' && (!h.air || h.swing || a.kind === 'zap') && (this.rate > 0 || (a.kind === 'spray' && !h.home))) { const left = a.wind - a.t; for (const k of 'xyz') a.p[k] = h[k] + (h.stun > 0 || h.glue ? 0 : clamp(h.v[k] * STRIKE.lead[c.stars] * left, -0.8, 0.8)); a.air = h.air; a.n = !h.air ? h.n : a.kind === 'throw' ? this.toward(a.p) : { x: 0, y: 1, z: 0 }; if (a.p.y < 0) a.p.y = 0; }
    if (a.kind === 'slap' || a.kind === 'stomp' || a.kind === 'cup' || a.kind === 'zap') { const d = flat(a.p, this.at), far = a.kind === 'cup' ? 1.05 : a.kind === 'stomp' ? S.leg + (a.locked ? 0.05 : S.to) : a.kind === 'zap' ? S.reach + 0.1 : P.reach + 0.12; if (d > far) { a.p.x = this.at.x + ((a.p.x - this.at.x) * far) / d; a.p.z = this.at.z + ((a.p.z - this.at.z) * far) / d; } }
    this.watch(a.p);
    if (a.t >= a.wind && !a.done) { a.done = true; const e = this.eye; a.stopped = a.kind !== 'spray' && a.kind !== 'bomb' && a.kind !== 'trap' && c.world.blocked(e.x, e.y, e.z, a.p.x + a.n.x * 0.03, a.p.y + a.n.y * 0.03, a.p.z + a.n.z * 0.03); c.impact(this, a); }
    if (a.t >= a.wind + 0.3) { this.action = null; this.rest = a.sorry ? RIDE.sorry : a.hit ? 0.05 : S.rest; } // after a hit there is the cup
    if (a.kind === 'stomp' && !a.locked && flat(this.at, a.p) > S.leg - 0.1) return [a.p, P.chase[c.stars]];
  }

  toward(p) { const e = this.eye, x = e.x - p.x, y = e.y - p.y, z = e.z - p.z, l = Math.hypot(x, y, z) || 1; return { x: x / l, y: y / l, z: z / l }; } // from there to the eyes

  // ---------------- something crawls on them ----------------
  // Follows it until shortly before the end, like any blow
  scratch(dt, c) {
    const a = this.swat, h = c.hero; a.t += dt; a.locked = a.t >= a.wind - STRIKE[a.kind].lock;
    if (!a.locked && h.host?.id === this.id) { Object.assign(a, { p: { x: h.x, y: h.y, z: h.z }, n: h.n, limb: a.kind === 'pat' ? h.host.limb : a.limb, side: a.kind === 'pat' ? h.host.side : a.side }); }
    this.aim.yaw = this.yaw + (a.kind === 'pat' ? 0.5 * Math.sin(a.t * 5) : 0); this.aim.pitch = a.kind === 'pat' ? -0.35 : -1;
    if (a.t >= a.wind && !a.done) { a.done = true; c.swatted(this, a); }
    if (a.t >= a.wind + 0.25) this.swat = null;
  }

  // Screams and runs about, from one place to the next
  flee(dt, c) {
    this.panic -= dt; this.action = this.swat = null; this.state = 'panic'; this.crouch = towards(this.crouch, 0, dt * 2.5); this.ahead(0.2 + 0.3 * Math.sin(this.time * 9), 0.8 * Math.sin(this.time * 7));
    if (!this.dash || flat(this.at, this.dash) < 0.35) { const r = this.random, a = r() * 6.283, d = 1.2 + 1.6 * r(); this.dash = c.nav.stand(this.at.x + Math.sin(a) * d, this.at.z + Math.cos(a) * d); this.path = []; }
    if (this.panic <= 0) { this.panic = 0; this.dash = null; this.path = []; this.plan = 0; this.wait = 0; this.state = 'back'; this.time = 0; return [null, 0]; }
    return [this.dash, RIDE.pace];
  }

  // ---------------- eyes and legs ----------------
  watch(p) { const dx = p.x - this.eye.x, dz = p.z - this.eye.z; this.aim.yaw = Math.hypot(dx, dz) > 0.08 ? Math.atan2(dx, dz) : this.yaw; this.aim.pitch = clamp(Math.atan2((p.y ?? 0) - this.eye.y, Math.hypot(dx, dz)), -1.25, 0.9); }
  ahead(pitch, aside = 0) { this.aim.yaw = this.yaw + aside; this.aim.pitch = pitch; }

  turn(dt) {
    const off = clamp(wrap(this.aim.yaw - this.yaw), -1.35, 1.35), g = this.gaze;
    g.yaw = this.yaw + towards(clamp(wrap(g.yaw - this.yaw), -1.4, 1.4), off, P.look * dt); g.pitch = towards(g.pitch, this.aim.pitch, P.look * 0.7 * dt);
    if (this.speed < 0.1 && this.sit === 0) { const d = wrap(this.aim.yaw - this.yaw), need = this.action ? 0.15 : 0.7; if (Math.abs(d) > need) this.yaw = wrap(this.yaw + clamp(d, -P.turn * dt, P.turn * dt)); }
  }

  move(dt, c, go, pace) {
    // Up from the chair, or back onto it
    if (this.seat) {
      const down = go === this.seat && !this.action;
      if (this.sit > 0 || down) {
        this.sit = towards(this.sit, down ? 1 : go || this.action ? 0 : this.sit, dt / 0.8);
        const s = this.seat, o = s.out, t = this.sit * this.sit * (3 - 2 * this.sit);
        this.at.x = o.x + (s.x - o.x) * t; this.at.z = o.z + (s.z - o.z) * t; this.yaw = wrap(s.yaw + wrap(s.away - s.yaw) * (1 - t)); this.speed = 0; this.path = [];
        return;
      }
    }
    let speed = 0;
    if (go) {
      this.again = (this.again ?? 0) - dt;
      if (!this.path.length || (this.again < 0 && flat(go, this.to ?? go) > 0.25)) { this.path = c.nav.path(this.at, go); this.to = { x: go.x, z: go.z }; this.again = this.hunting && this.rank >= CROWD.close ? CROWD.again + this.id * 0.02 : 0.35 + this.id * 0.04; }
      while (this.path.length && flat(this.at, this.path[0]) < 0.12) this.path.shift();
      const next = this.path[0];
      if (next) {
        const want = Math.atan2(next.x - this.at.x, next.z - this.at.z), d = wrap(want - this.yaw), b = clamp(d, -P.turn * dt, P.turn * dt);
        this.yaw = wrap(this.yaw + b);
        speed = pace * clamp(1.25 - Math.abs(d), 0.15, 1);
      }
    }
    this.speed = towards(this.speed, speed, (speed > this.speed ? 4 : 7) * dt);
    if (this.speed > 0) {
      const next = this.path[0], d = next ? flat(this.at, next) : 0, s = Math.min(this.speed * dt, d || this.speed * dt), a = next ? Math.atan2(next.x - this.at.x, next.z - this.at.z) : this.yaw, x = this.at.x + Math.sin(a) * s, z = this.at.z + Math.cos(a) * s;
      if (next || c.nav.free(x, z)) { this.at.x = x; this.at.z = z; }
    }
  }
}
