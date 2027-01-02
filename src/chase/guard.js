import { ANGER, EXPERT, CROWD, LULL, PEOPLE as P, RIDE, SIGHT as S, STAFF, STOOP, STRIKE } from './rules.js';
import { notice, perched, wrap } from './sight.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), towards = (v, to, step) => (Math.abs(to - v) <= step ? to : v + Math.sign(to - v) * step);

/* One colleague: what they see, decide and do. Nothing is drawn here; whoever draws them reads
   at, yaw, speed, sit, crouch, gaze, eye, state, mark and action.

   work, patrol → suspect ('?') → chase ('!') → search → back to work
   It only ever goes by `know`, where it last saw or heard the roach, never by where the roach really is. */
export class Guard {
  // role: one of STAFF, who comes through the `door`: places from the corridor to the room; null: a colleague
  constructor({ id, seat = null, route = [], at, yaw = 0, role = null, door = null, random = Math.random }) {
    Object.assign(this, { id, seat, route, random, yaw, role, door, staff: STAFF[role] ?? null });
    this.at = { ...(at ?? seat) }; if (seat) this.yaw = seat.yaw;
    this.sit = seat ? 1 : 0; this.crouch = 0; this.speed = 0;
    this.state = seat ? 'work' : 'patrol'; this.time = 0; this.wait = 1 + random() * 2; this.path = []; this.leg = Math.floor(random() * Math.max(1, route.length)); this.plan = 0;
    this.gauge = 0; this.rate = 0; this.clear = this.through = this.above = false; this.know = null; this.check = id * 0.02; this.unsure = 0;
    this.gaze = { yaw: this.yaw, pitch: -0.15 }; this.aim = { yaw: this.yaw, pitch: -0.15 }; this.glance = P.work[0] + random() * (P.work[1] - P.work[0]);
    this.action = null; this.rest = 0; this.gear = null; this.ready = 1; // gear: see GEAR; ready: s until it can be used again
    this.stagger = 0; this.blind = 0; this.hunting = false; // blind: s it lasts, hands before the eyes
    this.kneel = null; this.look = 0; this.below = 0; this.seek = 0; // where they kneel to look under something, and what at: { x, z, of }; s since they are down; s it still counts as under there; s until they look for a place again
    this.post = null; this.posted = 0; // from where they see what is on top of something: { x, z, of }; s until they look for another place
    this.stick = false; this.known = 0; // whether they have got it; s until it surprises them again to find the roach under there
    this.rank = 0; this.slow = 0; // the how manieth of those after the roach; s until they join in
    this.angry = 0; this.grudge = null; // s it lasts that something of theirs was broken; where that was, until they have looked
    this.lured = 0; // s it still goes and looks what has been heard
    this.itch = 0; this.patience = RIDE.itch; this.swat = null; // what crawls on them, 0..1; s it takes; how they get rid of it: { kind, t, wind, p, n, limb, side }
    this.panic = 0; this.scare = 0; this.dash = null; // s they still run about; s until they can be scared like that again; where to
    this.coming = this.held = false; this.going = null; this.facing = null; this.gone = false; // on the way in, and waits with that; on the way out: { through }; who they look at meanwhile; out of the door
    this.empty = 0; this.tired = 0; this.blows = 0; this.voice = EXPERT.first; // s without what they have brought; s out of breath; blows in a row; s until he calls for the others
    this.offline = 0; // s without network
    this.base = this.yaw; this.since = 0; // what they look round from while they stand
    this.scan = random() * 6; this.eye = { x: 0, y: 0, z: 0 }; this.face();
  }

  get mark() { return this.stagger > 0 || this.blind > 0 || this.offline > 0 || this.coming || (this.going && this.gauge < S.curious) ? '' : this.hunting ? '!' : this.state === 'suspect' || this.gauge >= S.curious ? '?' : ''; }
  get sign() { return this.mark && this.angry > 0 ? '怒' : this.mark; } // what is over the head
  get busy() { return !!this.seat && this.state === 'work'; } // sits at the desk and works
  get close() { return this.busy ? S.desk : S.close; } // m, see sight.js
  get sure() { return this.rate > 0.1 && this.gauge >= 1; } // has the roach in view and knows what it is. clear: with nothing in between; through: only through what is in between, see EXPERT
  face() {
    const e = P.eye, y = e.stand + (e.sit - e.stand) * this.sit, s = this.sit ? 0.02 : 0.08 + 0.35 * this.crouch;
    this.eye.x = this.at.x + Math.sin(this.yaw) * s; this.eye.z = this.at.z + Math.cos(this.yaw) * s; this.eye.y = y + (e.crouch - y) * this.crouch;
  }

  // c: { hero, world, nav, guards, wanted, stars, emit, under }
  step(dt, c) {
    this.time += dt; this.scan += dt * (this.rate > 0.08 ? 0.12 : 1); this.rest -= dt; this.ready -= dt; // the eyes stay where something moved
    this.scare -= dt; this.known -= dt; this.seek -= dt; this.posted -= dt; this.angry = Math.max(0, this.angry - dt); this.lured = this.hunting ? 0 : Math.max(0, this.lured - dt);
    this.empty -= dt; this.tired -= dt; this.voice -= dt;
    if (this.blind > 0 || this.stagger > 0) { this.swat = null; this.panic = 0; }
    if (this.blind > 0) { this.grope(dt, c); return; }
    if (this.offline > 0) { this.lag(dt, c); return; }
    if (this.coming || this.going?.through) this.overlook(); else this.perceive(dt, c);
    let go = null, pace = 0;
    if (this.stagger > 0) { this.stagger -= dt; this.action = null; this.aim.pitch = 0.3; this.rise(dt); } else if (this.coming || this.going) [go, pace] = this.pass(dt, c); else if (this.panic > 0) [go, pace] = this.flee(dt, c); else if (this.swat) this.scratch(dt, c); else if (this.action) [go, pace] = this.act(dt, c) ?? [null, 0];
    else [go, pace] = this.hunting ? this.hunt(dt, c) : this.live(dt, c);
    this.move(dt, c, go, pace);
    this.turn(dt);
    this.face();
  }

  overlook() { this.rate = this.gauge = 0; this.clear = this.through = this.above = false; }
  dazzle(s) { this.blind = s; this.action = null; this.overlook(); this.know = null; this.path = []; this.plan = 0; this.wait = 0; this.phone = false; this.kneel = null; }
  // No network: whoever sits stares at the screen, the others at their phone
  unplug(s) { this.offline = s; this.action = this.swat = null; this.overlook(); this.itch = 0; this.know = null; this.path = []; this.plan = 0; this.phone = false; this.kneel = null; this.state = this.seat && this.sit > 0 ? 'work' : 'back'; this.time = 0; }
  lag(dt, c) {
    this.offline = Math.max(0, this.offline - dt); this.stagger = Math.max(0, this.stagger - dt); this.rise(dt); this.looking = false;
    if (this.sit > 0) { this.aim.yaw = this.seat.yaw + 0.25 * Math.sin(this.scan * 1.7); this.aim.pitch = -0.12; } else { this.aim.yaw = this.yaw; this.aim.pitch = -0.7; }
    this.move(dt, c, this.sit > 0 ? this.seat : null, 0); this.turn(dt); this.face();
  }

  // ---------------- the main door ----------------
  arrive() { const [at, next] = this.door; this.at = { ...at }; this.yaw = Math.atan2(next.x - at.x, next.z - at.z); this.path = this.door.slice(1).map((p) => ({ ...p })); this.again = Infinity; this.coming = true; this.going = null; this.gone = false; this.tired = this.empty = this.panic = this.stagger = 0; this.voice = EXPERT.first; this.speed = 0; this.face(); }
  depart() { this.going = { through: false }; this.coming = false; this.action = this.swat = null; this.path = []; this.again = 0; this.kneel = null; }
  stay() { this.going = null; this.path = []; this.again = 0; this.plan = 0; }
  // For the picture: stands there and looks at p
  pose(dt, c, p) { this.watch(p); const d = wrap(this.aim.yaw - this.yaw); this.yaw = wrap(this.yaw + clamp(d, -P.turn * 0.7 * dt, P.turn * 0.7 * dt)); this.move(dt, c, null, 0); this.turn(dt); this.face(); }
  pass(dt, c) {
    const { door, going } = this, inside = door.at(-1); this.action = this.swat = null; this.crouch = towards(this.crouch, 0, dt * 2.5);
    if (this.facing) this.watch(this.facing); else this.ahead(-0.1);
    if (this.held) return [null, 0]; // until everybody looks
    if (this.coming) { if (flat(this.at, inside) < 0.16) { this.coming = false; this.path = []; this.again = 0; } return [inside, P.door * 1.3]; }
    this.panic = 0;
    if (!going.through && this.rate > 0 && this.gauge >= S.curious) { this.watch(c.hero); return [null, 0]; } // there it is again
    if (!going.through) { if (flat(this.at, inside) > 0.3) return [inside, P.door]; going.through = true; this.path = door.slice(0, -1).reverse().map((p) => ({ ...p })); this.again = Infinity; c.emit('exit', { by: this.id }); }
    if (flat(this.at, door[0]) < 0.16) { this.gone = true; this.speed = 0; }
    return [door[0], P.door];
  }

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
    let x = this.role === 'expert' ? this.pierce(h) : 0; const open = x > 0 && r <= 0 && !covered && !c.world.blocked(this.eye.x, this.eye.y, this.eye.z, h.x + h.n.x * 0.025, h.y + h.n.y * 0.025, h.z + h.n.z * 0.025); // not noticed by the eye alone, but in plain view
    if (this.going && !open) x = 0; // on his way out he only sees what does not hide
    this.clear = r > 0 || open; this.rate = r * ((alert || this.angry > 0) && !h.dead ? S.alert : 1);
    this.through = !this.clear && x > 0; this.rate = Math.max(this.rate, x);
    this.above = this.through && h.y > EXPERT.over[0] && !h.air && !h.host && !this.barred({ over: true, p: h, n: h.n }, c.world);
    const before = this.gauge;
    this.gauge = clamp(this.gauge + (this.rate > 0 ? this.rate : -S.forget * (this.hunting ? 2 : 1)) * S.check, 0, 1.3);
    if (this.rate > 0 && this.gauge >= S.curious) this.learn(h, c);
    if (before < S.curious && this.gauge >= S.curious && !alert) c.emit('curious', { by: this.id });
    // Eye to eye under the table
    if (this.crouch > 0.6 && this.gauge >= 1 && ((this.clear && c.under(h)) || this.deep) && this.known <= 0) { const draws = !this.stick && this.gear !== 'gun'; this.known = STOOP.anew; this.rest = Math.max(this.rest, STOOP.stare); c.emit('spied', { by: this.id, stick: draws }); this.stick ||= draws; }
  }

  // What the goggles of the exterminator show, in gauges per second: whatever is in between and however still it keeps
  pierce(h) {
    const e = this.eye, d = flat(e, h); if (h.gone || h.home || h.feint || h.host?.id === this.id || this.empty > 0 || d > EXPERT.reach) return 0;
    const [soon, late] = EXPERT.finds; return (h.dead ? S.dead : 1) / (soon + (late - soon) * (d / EXPERT.reach));
  }

  learn(p, c, error = 0) { const r = this.random; this.know = { x: p.x + (r() - 0.5) * error, y: p.y, z: p.z + (r() - 0.5) * error, n: p.n, time: c.time }; if (!this.hunting && this.state !== 'suspect') { this.state = 'suspect'; this.time = 0; this.path = []; } }
  hear(p, c) { if (this.coming || this.going || this.offline > 0) return; if (this.blind <= 0 && this.rate <= 0 && this.stagger <= 0) { if (this.hunting && c.wanted.state === 'lost') { this.learn(p, c, 0.5); this.plan = 0; this.wait = 0; } else if (!this.hunting) this.learn(p, c, 0.6); } }

  called(p, c) { if (this.hunting || this.coming || this.going || this.offline > 0 || this.rate > 0 || this.stagger > 0 || this.blind > 0) return false; this.learn(p, c, 0.4); this.time = 0; return true; } // somebody near cried out; whether that is news

  // ---------------- on one knee ----------------
  rise(dt) { this.crouch = towards(this.crouch, 0, dt * 2.5); this.kneel = null; this.look = 0; }
  // Gets down beside what p is under and looks there. Returns where to go and how fast, or null: there is no place for that.
  // Only one of them looks for a place in a step (c.planned): that takes a while
  stoop(p, c, dt, pace) {
    const [least, most] = this.knee; let k = this.kneel;
    if (!k && this.crouch > 0.5 && this.clear && flat(this.at, p) < most && flat(this.at, p) > least / 2) k = this.kneel = { x: this.at.x, z: this.at.z, of: { x: p.x, z: p.z } };
    if ((!k || (flat(k.of, p) > 0.3 && (!this.clear || flat(k, p) > most))) && this.seek <= 0 && !c.planned) { c.planned = true; const next = this.beside(p, c) ?? (this.role === 'expert' && this.through ? this.beside(p, c, true) : null); this.seek = STOOP.again * (next ? 1 : 2);
      if (next && (!k || flat(k, next) > 0.25)) this.look = 0; k = this.kneel = next; }
    if (!k) return c.planned && this.seek <= 0 ? [null, 0] : null;
    if (this.sit > 0) return [k, pace];
    if (flat(this.at, k) > (this.crouch > 0.1 ? 0.45 : 0.14)) { this.look = 0; this.crouch = towards(this.crouch, 0, dt * 2.5); this.ahead(-0.6); return [this.crouch > 0.4 ? null : k, pace]; }
    const was = this.crouch, off = wrap(Math.atan2(p.x - this.at.x, p.z - this.at.z) - this.yaw); this.crouch = towards(was, 1, dt * STOOP.down); this.yaw = wrap(this.yaw + clamp(off, -P.turn * dt, P.turn * dt)); this.watch(p); if (this.crouch === 1) this.look += dt; // straight at it: a hand further aside there may be a panel in the way
    if (was < 0.5 && this.crouch >= 0.5) c.emit('kneels', { by: this.id });
    return [null, 0];
  }
  // The exterminator on his knee where nothing but his goggles finds it: pushes the gun in under there
  get knee() { return this.role === 'expert' ? EXPERT.knee : STOOP.from; } // m from the knee to the place
  get deep() { return this.role === 'expert' && this.through && !!this.kneel && (this.kneel.deep || (this.crouch === 1 && this.look > 0.8)); }
  // The place for the knee from where p can be seen that one gets to first; deep: or from where the gun gets there just above the floor
  beside(p, { nav, world, guards }, deep = false) {
    const [least, most] = this.knee, step = deep ? 2 : 1, r = step * Math.ceil(most / nav.cell / step), list = [], eye = deep ? EXPERT.nozzle : P.eye.crouch; let best = null, way = Infinity, tries = 0;
    for (let i = -r; i <= r; i += step) for (let j = -r; j <= r; j += step) {
      const s = nav.point(nav.at(p.x + i * nav.cell, p.z + j * nav.cell)), d = flat(s, p); if (d < least || d > most || !nav.free(s.x, s.z) || guards.some((o) => o !== this && o.kneel && flat(o.kneel, s) < STOOP.apart)) continue;
      list.push({ s, d, far: flat(s, this.at) + 0.4 * Math.abs(d - 1) });
    }
    for (const { s, d, far } of list.sort((a, b) => a.far - b.far)) {
      if (far >= way || (best && flat(best, s) < 0.8)) continue;
      const x = s.x + ((p.x - s.x) / d) * 0.43, z = s.z + ((p.z - s.z) / d) * 0.43; if (world.blocked(s.x, eye, s.z, x, eye, z) || world.blocked(x, eye, z, p.x, p.y + 0.03, p.z)) continue;
      const path = nav.path(this.at, s), l = path.reduce((sum, q, i) => sum + flat(q, path[i - 1] ?? this.at), path.length ? 0 : Infinity); if (l < way) { way = l; best = s; }
      if (++tries === 3) break; // the other side of a row of desks may look near
    }
    return best && { ...best, of: { x: p.x, z: p.z }, deep };
  }

  // ---------------- not after anybody ----------------
  live(dt, c) {
    const cross = this.angry > 0, most = cross ? ANGER.look : this.lured > 0 ? LULL.lasts : P.suspect;
    if (cross && this.grudge) { this.learn(this.grudge, c, 0.2); this.grudge = null; this.time = 0; }
    if (this.state === 'suspect') {
      if (this.rate > 0) this.time = Math.min(this.time, most - 1);
      if (!this.know || this.time > most) { this.state = 'back'; this.path = []; this.know = null; return [null, 0]; }
      // Gone under something: looks there as well
      if (!this.seat && !cross && this.rate <= (this.crouch > 0.1 ? Infinity : 0) && flat(this.at, this.know) < 2.6 && c.under(this.know)) {
        const go = this.stoop(this.know, c, dt, P.walk); if (go) { if (this.look < STOOP.look) this.time = Math.min(this.time, most - 0.5); return go; }
      }
      this.rise(dt); this.watch(this.know);
      if (cross) return [flat(this.at, this.know) > 1.1 ? this.know : this.seat?.out ?? null, P.chase[1]]; // also up from the desk
      if (this.lured > 0 && flat(this.at, this.know) > LULL.near) { if (this.rate <= 0) this.ahead(-0.5, Math.sin(this.scan * 2) * 0.5); return [this.know, LULL.pace[+(flat(this.at, this.know) < 3)]]; }
      if (this.time > 1 && !this.seat && flat(this.at, this.know) > 1.5) return [this.know, P.walk * 0.8];
      return [null, 0];
    }
    this.rise(dt);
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
      const d = flat(this.at, h); this.state = 'chase'; this.plan = 0;
      if (this.tired > 0) { this.rise(dt); this.watch(h); return [null, 0]; }
      // Under something, where nobody sees it from above: the first ones after it
      this.below = (this.rank < STOOP.most || this.role === 'expert') && (!this.clear || this.crouch > 0.1) && (c.under(k) || (this.role === 'expert' && this.through && d < STOOP.from[1] && h.y < STOOP.low)) ? STOOP.keep : this.below - dt;
      const pace = P.chase[c.stars] * (this.role === 'expert' && (this.rate <= 0 || flat(this.at, h) > EXPERT.near + 1) ? EXPERT.hurry : this.staff?.pace ?? 1), go = this.below > 0 ? this.stoop(k, c, dt, pace) : null;
      if (go) {
        if (this.crouch === 1 && this.stick && this.clear && this.rest <= 0 && h.safe <= 0 && h.stun <= 0 && (!h.air || h.swing) && d > STRIKE.poke.from && d < STRIKE.poke.reach && !c.cup) this.strike('poke', c);
        else if (this.crouch === 1 && this.gear === 'gun' && this.known > 0 && (this.clear || this.deep) && this.rest <= 0 && h.safe <= 0 && h.stun <= 0 && (!h.air || h.swing) && d < STRIKE.gun.low && !c.cup) this.strike('gun', c);
        else if (this.crouch === 1 && this.gear === 'spray' && this.ready <= 0 && this.rest <= 0 && d < STRIKE.spray.to && !h.home && !c.cup) this.strike('spray', c); // also in there
        return go;
      }
      this.rise(dt); this.watch(this.know ?? k);
      const over = h.y > P.high; // the head
      if (this.role === 'expert' && this.voice <= 0 && this.rest <= 0 && this.rate > 0 && c.stars >= this.staff.star && c.helpers(this).length >= EXPERT.helpers && !c.cup) { this.voice = EXPERT.call; this.strike('call', c); return [null, 0]; }
      if (this.rest <= 0 && this.sit === 0 && (!h.air || h.swing || this.gear === 'zap') && !c.cup) {
        const away = flat(c.nav.stand(h.x, h.z), h), far = over || away > P.reach, kind = h.prey && h.stun > 0.1 && d < STRIKE.cup.within && h.y < P.high && !h.host && !c.cups && this.clear && !c.guards.some((o) => o !== this && o.action?.kind === 'cup' && !o.action.done) ? 'cup' : h.safe > 0 || h.stun > 0 ? null : this.special(c, d) ?? ((h.air && !h.swing) || this.gear === 'zap' ? null : d < STRIKE.stomp.to && h.y < 0.04 && !h.host && this.clear && this.random() < STRIKE.stomp.share ? 'stomp' : this.stick && d > STRIKE.poke.from && d < STRIKE.poke.upright && h.y < P.high && this.clear ? 'poke' : d < P.reach && h.y < P.high && this.clear ? 'slap'
          : this.clear && d < (perched(h) ? STRIKE.throw.high : STRIKE.throw.to) && (far || d > 1.6) && (over || d > STRIKE.throw.from) ? 'throw' : null);
        if (kind) { this.strike(kind, c); return [null, 0]; }
      }
      // A little apart from each other instead of all in one place
      const turn = this.rank * 2.4, goal = { x: k.x + Math.sin(turn) * 0.35 * Math.min(1, this.rank), z: k.z + Math.cos(turn) * 0.35 * Math.min(1, this.rank) };
      const mine = this === c.lead, far = mine ? EXPERT.near : (over ? STRIKE.throw.back : 0.6) + CROWD.step * Math.max(0, this.rank - CROWD.close + 1) + (c.lead && this.rank >= CROWD.close ? EXPERT.near + EXPERT.behind - 0.6 : 0), way = c.lead && !mine ? this.yield(h, d < far - EXPERT.gives ? far : 0, c) : null;
      const still = mine && (this.clear || this.above) && d < STRIKE.gun.to && this.round(k, c); // he can shoot from here
      const post = !mine && !way && this.rank >= CROWD.close && k.y > S.high ? this.clear && d < STRIKE.throw.high ? this.at : this.lookout(k, c) : null; // the others do not all queue up to get round the desks
      if (post) return [flat(this.at, post) > 0.2 ? post : null, pace];
      return [way ?? (!still && (d > far || !(this.clear || this.above)) ? (mine ? k : goal) : null), pace * (this.angry > 0 ? ANGER.pace : 1)];
    }
    // Out of sight: first to where it was, then from place to place within the area
    this.state = 'search'; const w = c.wanted.last, pace = Math.min(P.search, P.chase[c.stars] * (this.staff?.pace ?? 1));
    if (this.through || (this.role === 'expert' && this.rate > 0)) { this.rise(dt); this.wait = 0; this.watch(h); return [null, 0]; } // the goggles show something: stands still until he is sure
    if (this.role === 'expert' && this.empty <= 0) return this.comb(dt, c, k);
    if (this.plan === 0) { const under = c.under(this.know ?? k); this.goal = this.rank < (under ? STOOP.most : 1) ? { ...(this.know ?? k), under } : (this.rank >= CROWD.close && this.lookout(k, c)) || this.somewhere(c); this.plan = 1; this.wait = 0; this.path = []; }
    if (this.wait > 0) {
      this.wait -= dt;
      this.crouch = towards(this.crouch, this.low && this.wait > 0.5 ? 1 : 0, dt * 2.2);
      if (this.goal.of && !this.low) { this.watch(this.goal.of); this.aim.yaw += 0.35 * Math.sin((this.time - this.since) * 2.1); }
      else { this.aim.yaw = this.base + Math.sin((this.time - this.since) * 2.1) * (this.low ? STOOP.sweep : 1.2); this.aim.pitch = this.low ? -0.3 : -0.45 + 0.25 * Math.sin((this.time - this.since) * 1.3); }
      if (this.wait <= 0) { this.post = null; this.posted = 0; this.goal = (this.rank >= CROWD.close && this.random() < 0.5 && this.lookout(w, c)) || this.somewhere(c); }
      return [null, 0];
    }
    if (this.goal.under) {
      const go = this.stoop(this.goal, c, dt, pace);
      if (!go) this.goal.under = false; else if (!this.look) return go; else { this.low = true; this.wait = STOOP.look; this.since = this.time; this.base = Math.atan2(this.goal.x - this.at.x, this.goal.z - this.at.z); this.look = 0; return [null, 0]; }
    }
    this.rise(dt);
    const there = c.nav.stand(this.goal.x, this.goal.z);
    if (flat(this.at, there) < 0.3) { const r = this.random; this.low = !this.goal.of && r() < 0.3; this.wait = this.low ? 2.4 : 1.5 + r(); this.since = this.time; this.base = flat(this.goal, this.at) > 0.15 ? Math.atan2(this.goal.x - this.at.x, this.goal.z - this.at.z) : this.yaw + (r() - 0.5) * 3; return [null, 0]; }
    this.scour(w);
    return [there, pace];
  }
  // Eyes of those who search while they walk: on the place itself if that is high up, else over the floor and now and then over what stands there
  scour(p) {
    const sway = Math.sin(this.time * 2) * 0.5;
    if (p.y > S.high && Math.abs(wrap(Math.atan2(p.x - this.at.x, p.z - this.at.z) - this.yaw)) < 1.35) { this.watch(p); this.aim.yaw += sway * 0.5; } else this.ahead(Math.sin(this.time * 0.9 + this.id) > 0.4 ? 0 : -0.5, sway);
  }
  // Where one sees what is on top of something from, the closest place nobody else has taken; null: it is not high up, or there is none
  lookout(p, { nav, world, guards }) {
    if (!(p.y > S.high)) return null;
    if (this.post && flat(this.post.of, p) > 0.5) this.post = null;
    if (this.posted <= 0 && (!this.post || (!this.clear && flat(this.at, this.post) < 0.3))) {
      const [least, most] = CROWD.view, n = p.n ?? { x: 0, y: 1, z: 0 }, near = nav.spots(this.at, CROWD.posts).map((q) => [flat(this.at, q) + this.random(), q]).filter(([, q]) => { const d = flat(q, p); return d > least && d < most && !guards.some((o) => o !== this && o.hunting && o.post && flat(o.post.of, p) < 1 && flat(o.post, q) < 0.5); }).sort(([a], [b]) => a - b).slice(0, 10);
      const at = near.find(([, q]) => !world.blocked(q.x, P.eye.stand, q.z, p.x + n.x * 0.025, p.y + n.y * 0.025, p.z + n.z * 0.025))?.[1]; this.posted = 1.5; this.post = at ? { x: at.x, z: at.z, of: { x: p.x, y: p.y, z: p.z } } : null;
    }
    return this.post;
  }

  // The exterminator, while nobody knows where it is: first to where it was, then all over the office, the closest places first
  comb(dt, c, k) {
    const posts = this.posts ??= c.nav.posts(this.at, EXPERT.rounds), r = this.random; this.rise(dt);
    if (this.plan === 0) { this.plan = 1; this.wait = 0; this.path = []; this.goal = { x: k.x, z: k.z }; for (const q of posts) q.done = -Infinity; }
    for (const q of posts) if (flat(this.at, q) < EXPERT.covers) q.done = c.time;
    if (this.wait > 0) {
      this.wait -= dt; this.aim.yaw = this.base + Math.sin((this.time - this.since) * 3) * 1.4; this.aim.pitch = -0.3; if (this.wait > 0) return [null, 0];
      const far = (q) => flat(this.at, q) + 0.5 * flat(q, k) + 2 * r() + (c.time - q.done < EXPERT.again ? 1e3 - (c.time - q.done) : 0); let least = Infinity;
      for (const q of posts) { const l = far(q); if (l < least) { least = l; this.goal = { x: q.x, z: q.z }; } }
    }
    const there = c.nav.stand(this.goal.x, this.goal.z);
    if (flat(this.at, there) < 0.3) { this.wait = EXPERT.look[0] + EXPERT.look[1] * r(); this.since = this.time; this.base = this.yaw; return [null, 0]; }
    this.ahead(-0.35, Math.sin(this.time * 2) * 0.6);
    return [there, P.search];
  }

  // Further away from the roach, to that distance, the shortest way there is room
  back(h, far, c) {
    const a = Math.atan2(this.at.x - h.x, this.at.z - h.z); let best = null, least = Infinity;
    for (let i = -3; i <= 3; i++) { const p = { x: h.x + Math.sin(a + i * 0.45) * far, z: h.z + Math.cos(a + i * 0.45) * far }, l = flat(this.at, p); if (l < least && c.nav.free(p.x, p.z) && c.nav.clear(this.at, p)) { best = p; least = l; } }
    return best;
  }
  // Out of the exterminator's way, or null: out of his line, and but for the closest as far away as `far`, unless that is 0
  yield(h, far, c) { return this.aside(c.lead, h, c) ?? (far && this.rank >= CROWD.close && flat(c.lead.at, h) < STRIKE.gun.to ? this.back(h, far, c) : null); }
  // Where to stand instead of between him and the roach, or null. There is no room beside many a desk: then past the roach, or behind him
  aside(g, h, c) {
    const x = h.x - g.at.x, z = h.z - g.at.z, l = Math.hypot(x, z) || 1, ux = x / l, uz = z / l, dx = this.at.x - g.at.x, dz = this.at.z - g.at.z, along = dx * ux + dz * uz, off = dx * uz - dz * ux, { lane } = EXPERT;
    if (along < 0 || along > l + 0.15 || Math.abs(off) > lane) return null;
    const side = Math.sign(off) || (this.id % 2 ? 1 : -1), spot = (a, o) => ({ x: g.at.x + ux * a + uz * o, z: g.at.z + uz * a - ux * o });
    return [spot(along, side * (lane + 0.15)), spot(along, -side * (lane + 0.15)), ...(along > l / 2 ? [spot(l + 0.6, side * 0.2), spot(-0.6, side * 0.2)] : [spot(-0.6, side * 0.2), spot(l + 0.6, side * 0.2)])].find((p) => c.nav.free(p.x, p.z)) ?? null;
  }

  // What is done with the thing this person has brought along; null: nothing just now
  special(c, d) {
    const h = c.hero, kind = this.gear, S = STRIKE[kind], sees = this.clear;
    if (kind === 'zap') return sees && d < S.reach + S.lunge * 0.8 && h.y < P.high ? 'zap' : null;
    if (kind === 'gun') return (sees || this.above) && (!h.air || h.swing) && d < S.to ? 'gun' : null;
    if (h.air || this.ready > 0 || !S?.every || d > S.to || d < (S.from ?? 0)) return null;
    if (kind === 'spray') return sees || !h.home ? 'spray' : null;
    if (!sees || h.y > 0.05) return null;
    if (kind === 'bomb') return c.free('bomb') ? 'bomb' : null;
    // Where it is heading, so that it runs onto the glue, across its way
    const fast = Math.hypot(h.v.x, h.v.z), a = fast > 0.1 ? Math.atan2(h.v.x, h.v.z) : this.random() * 6.283, ahead = clamp(fast * 1.5, 0.3, 0.8), x = h.x + Math.sin(a) * ahead, z = h.z + Math.cos(a) * ahead;
    if (!c.free('trap', x, z)) return null;
    this.spot = { p: { x, y: 0, z }, n: { x: 0, y: 1, z: 0 }, yaw: a + (this.random() - 0.5) * 0.6 }; return 'trap';
  }

  strike(kind, c, wind) {
    const S = STRIKE[kind], h = c.hero; this.action = { kind, t: 0, wind: wind ?? S.wind[c.stars] ?? S.wind, p: { x: h.x, y: h.y, z: h.z }, n: h.n, locked: false, low: this.crouch > 0.5, over: kind === 'gun' && this.above, deep: kind === 'gun' && !this.clear && this.deep, ...(kind === 'trap' ? this.spot : null) };
    if (S.every) this.ready = S.every; c.emit('wind', { by: this.id, kind });
  }

  // Mostly where one could hide; now and then it has a good nose
  somewhere(c) {
    const w = c.wanted, h = c.hero, r = this.random, want = r() < STOOP.chance; let p; this.kneel = null;
    if (r() < STOOP.hunch && flat(h, w.last) < w.radius) return { x: h.x + (r() - 0.5) * 0.8, y: 0, z: h.z + (r() - 0.5) * 0.8, under: c.under(h) };
    for (let i = 0; i < 4; i++) { const a = r() * 6.283, d = w.radius * Math.sqrt(r()); p = { x: w.last.x + Math.sin(a) * d, y: 0, z: w.last.z + Math.cos(a) * d }; p.under = c.under(p) && !c.nav.free(p.x, p.z); if (p.under === want) break; }
    return p;
  }

  act(dt, c) {
    const a = this.action, h = c.hero, S = STRIKE[a.kind];
    a.t += dt; this.crouch = towards(this.crouch, a.low ? 1 : 0, dt * 2.5);
    a.locked = a.t >= a.wind - S.lock;
    // Aims at what is in view: gone under a desk, the blow goes to where it was
    if (!a.locked) a.on = h.host?.id ?? null;
    if (!a.locked && a.kind !== 'trap' && (!h.air || h.swing || a.kind === 'zap') && (this.clear || a.off || (a.over && this.above) || (a.deep && this.deep) || (a.kind === 'spray' && !h.home))) { const left = a.wind - a.t; for (const k of 'xyz') a.p[k] = h[k] + (h.stun > 0 || h.glue ? 0 : clamp(h.v[k] * STRIKE.lead[c.stars] * left, -0.8, 0.8)); a.air = h.air; a.n = !h.air ? h.n : a.kind === 'throw' || a.kind === 'gun' ? this.toward(a.p) : { x: 0, y: 1, z: 0 }; if (a.p.y < 0) a.p.y = 0; if (a.off) { const { off, n } = a, k = off.x * n.x + off.z * n.z; a.p.x += off.x - k * n.x; a.p.y = Math.max(0, a.p.y - k * n.y); a.p.z += off.z - k * n.z; } }
    if (a.kind === 'spray' && !a.done) { const s = Math.atan2(a.p.x - this.at.x, a.p.z - this.at.z); a.row = S.row.map((k) => ({ x: a.p.x + Math.cos(s) * k, y: a.p.y, z: a.p.z - Math.sin(s) * k })); } // across the way she looks
    const wish = flat(a.p, this.at); // how far it would have to reach
    if (a.kind === 'slap' || a.kind === 'stomp' || a.kind === 'cup' || a.kind === 'zap' || a.kind === 'poke') { const d = flat(a.p, this.at), far = a.kind === 'cup' ? 1.05 : a.kind === 'poke' ? (a.low ? S.reach : S.upright) + 0.1 : a.kind === 'stomp' ? S.leg + (a.locked ? 0.05 : S.to) : a.kind === 'zap' ? S.reach + 0.1 + (a.locked ? 0 : S.lunge) : P.reach + 0.12; if (d > far) { a.p.x = this.at.x + ((a.p.x - this.at.x) * far) / d; a.p.z = this.at.z + ((a.p.z - this.at.z) * far) / d; } }
    this.watch(a.p);
    if (a.t >= a.wind && !a.done) { a.done = true; a.stopped = a.kind !== 'spray' && a.kind !== 'bomb' && a.kind !== 'trap' && a.kind !== 'call' && this.barred(a, c.world); c.impact(this, a); }
    // The next shot of the gun follows at once, and after the last one he has to pump
    if (a.kind === 'gun' && a.done && a.t >= a.wind + EXPERT.gap && !a.counted) {
      a.counted = true; this.blows++; if (a.hit || a.sorry) this.blows = 0; else if (this.blows < EXPERT.shots && (this.clear || this.above || this.deep) && h.safe <= 0 && h.stun <= 0 && !h.cup && flat(this.at, h) < (a.low ? S.low : S.to)) { this.strike('gun', c, EXPERT.wind); return; }
      if (this.blows >= EXPERT.shots) { this.tired = EXPERT.tired; c.emit('tired', { by: this.id }); }
      this.blows = 0;
    }
    if (a.t >= a.wind + 0.3) { this.blows = 0; this.action = null; this.rest = a.sorry ? RIDE.sorry : a.hit ? 0.05 : S.rest; } // after a hit there is the cup
    if (a.kind === 'throw' && !a.low && c.lead) { const way = this.yield(h, wish < EXPERT.near + EXPERT.behind ? EXPERT.near + EXPERT.behind : 0, c); if (way) return [way, P.walk]; } // while the arm goes up
    if (a.kind === 'stomp' && !a.locked && flat(this.at, a.p) > S.leg - 0.1) return [a.p, P.chase[c.stars]];
    if (!a.locked && !a.low && a.kind === 'zap' && wish > S.reach - 0.25) return [a.p, P.chase[c.stars] * 1.3];
    if (!a.locked && !a.low && a.kind === 'gun' && wish > EXPERT.near && !this.round(a.p, c)) return [a.p, P.walk];
  }

  // Whether the way there leads round a whole row of desks, and not just past a corner
  round(p, c) {
    if (c.nav.clear(this.at, c.nav.stand(p.x, p.z))) return false;
    if (!(c.time < this.asked + 0.5)) { this.asked = c.time; const way = c.nav.path(this.at, p), l = way.reduce((sum, q, i) => sum + flat(q, way[i - 1] ?? this.at), 0); this.detour = !way.length || l > flat(this.at, p) * EXPERT.detour[0] + EXPERT.detour[1]; }
    return this.detour;
  }
  // Whether something stands between this person and where the blow goes
  barred({ over, deep, p, n }, world) {
    if (deep) return false;
    const x = p.x + n.x * 0.03, y = p.y + n.y * 0.03, z = p.z + n.z * 0.03, { eye: e, at } = this; if (!over) return world.blocked(e.x, e.y, e.z, x, y, z);
    const k = EXPERT.arc[0] / Math.max(EXPERT.arc[0], flat(at, p)), top = { x: x + (at.x - x) * k, y: y + EXPERT.arc[1], z: z + (at.z - z) * k };
    return world.blocked(at.x, EXPERT.over[1], at.z, top.x, top.y, top.z) || world.blocked(top.x, top.y, top.z, x, y, z);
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
    if (this.speed < 0.1 && this.sit === 0) { const d = wrap(this.aim.yaw - this.yaw), need = this.action ? 0.15 : this.crouch > 0.3 ? 0.6 : 0.7; if (Math.abs(d) > need) this.yaw = wrap(this.yaw + clamp(d, -P.turn * dt, P.turn * dt)); }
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
