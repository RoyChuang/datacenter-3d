// One against one: the roach and a huntsman spider of its size, best of three. No pictures in here and no world: step() gets
// where both are and what lies between them, decides what the rival does and what hits, and returns what has happened.
// It stands in for Chase (chase.js), so that the rest of the game can go on reading the same fields.
//   The roach: three kicks in a row, a kick through the air, out of a dash or along its line; who dodges a blow may hit back harder.
//   The rival: every move has an answer, and is announced by how it stands and by a ring that turns red when it is too late for it to change its mind.
export const DUEL = { health: 100, wins: 2, ready: 1.9, out: 3, rage: 0.35 }; // rage: share of its health below which it gets faster
// react: s until it notices what one does; wind, rest: times as long; harm: times as hard; block, evade: how often it gets its guard up or steps aside
// Before the first round they look for each other. sees: m that the rival does, in front of it (cosine); feels: m all round; hears: m, somebody
// who dashes; takes: s until it is sure; within: m round the roach where it looks at first, and less by so much every s; knows: s after which it
// simply comes; noise: s between two sounds of it; met: s in which both only look; sneak: how much harder one hits who has not been seen
export const HUNT = { sees: 1.8, ahead: 0.25, feels: 0.22, hears: 0.8, takes: 0.4, within: [4.5, 0.15], knows: 32, noise: [3.5, 5.5], met: 1.15, sneak: 2 };
export const LEVELS = [
  { id: 'easy', name: '簡單', health: 170, react: 0.5, wind: 1.28, rest: 1.35, harm: 0.75, block: 0.16, evade: 0.15, pace: 0.8 },
  { id: 'normal', name: '普通', health: 215, react: 0.32, wind: 1, rest: 1, harm: 1.15, block: 0.4, evade: 0.42, pace: 1 },
  { id: 'hard', name: '困難', health: 250, react: 0.2, wind: 0.84, rest: 0.7, harm: 1.4, block: 0.52, evade: 0.6, pace: 1.15 },
];
// from: how far away (m) it does that; wind: s until it lands, lock: and so many before that the ring stays where it is; radius m;
// keen: m from it up to which the ring goes on following until FIX s before it lands: for these one has to dodge; leads: how much of the way that one
// will go it reckons with; rest: s for which it is open afterwards; cool: s until it does the same again; throws: one is off one's feet
const FIX = 0.1;
export const MOVES = {
  stab: { from: [0, 0.13], wind: 0.52, lock: 0.3, radius: 0.036, harm: 8, rest: 0.6, cool: 0.5, shots: [2, 3], gap: 0.46, keen: 0.17 }, // the legs on its back, one after the other
  pounce: { from: [0.2, 0.95], wind: 0.85, lock: 0.38, radius: 0.05, harm: 16, rest: 1, cool: 2, throws: true, leads: 0.75 }, // a long leap
  web: { from: [0.3, 2.6], wind: 0.62, lock: 0.24, radius: 0.04, harm: 3, rest: 0.35, cool: 3.6, flies: 4, leads: 0.65 }, // silk; m/s
  bite: { from: [0, 0.1], wind: 0.95, lock: 0.3, radius: 0.045, harm: 15, rest: 0.9, cool: 3, poison: [1, 9], keen: 0.14 }, // who is stuck in it; harm per s, and in all
  scythe: { from: [0, 0.14], wind: 0.66, lock: 0.34, radius: 0.12, harm: 11, rest: 0.75, cool: 3.5, throws: true, low: 0.028 }, // all round; who is higher above the ground than that is out of it
  drop: { from: [1.1, 99], wind: 1.15, lock: 0.42, radius: 0.06, harm: 18, rest: 0.95, cool: 7, throws: true, leads: 0.5 }, // down from the ceiling
};
const WEB = { tap: 0.17, drop: 0.2, lasts: 3.4 }; // what a tap brings, and how much is lost again per s; s until it gives way by itself
// wind: s until it lands, rest: until the next one; harm; heavy: throws the rival back, and goes through its guard
export const KICKS = [{ wind: 0.1, rest: 0.19, harm: 7 }, { wind: 0.12, rest: 0.2, harm: 8 }, { wind: 0.17, rest: 0.34, harm: 13, heavy: true }];
export const FLYING = { fly: 13, dash: 16, line: 21, counter: 13 }; // what starts where; all of them heavy
const REACH = { kick: 0.066, flying: 0.062 }, AGAIN = 0.4; // m; s after a kick in which the next one still counts as the one after it
export const NEAR = 0.16; // m: closer than that one kicks standing
const COUNTER = { lasts: 1.5, early: 1.5, late: 2, shave: 0.14 }; // s after a dodge; how much harder one hits then; less than so many s before the blow is late
const STUN = { light: 0.36, heavy: 0.72, up: 0.45, blow: 0.34, bounce: 0.26, thrown: 0.95, safe: 0.4, sun: 2.6 }; // s: of the rival, s after getting up in which nothing hits it; of the roach, and how long nothing hits that afterwards
const SLOW = 0.72; // tempo while a red ring is on the roach
const LIGHT = { start: 0.35, time: 1 / 45, dodge: 0.14, kick: 0.05 }; // how the great light fills up
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const spot = ({ x, y, z }) => ({ x, y, z });

export class Duel {
  constructor({ level = 1, random = Math.random, hunt = true } = {}) {
    Object.assign(this, { level: LEVELS[level], random, round: 0, wins: [0, 0], events: [] });
    // What is never the case here, for who asks Chase
    Object.assign(this, { prey: null, cup: null, blind: 0, perks: {}, feints: 0, traps: [], clouds: [], chew: null, box: null, scary: null, pierced: null, inside: false, dead: false, fear: 0, haul: {}, worth: 1, ride: null, bright: false, armour: 0 });
    this.wanted = { state: 'calm', stars: 0, last: null, radius: 0, left: 0, bonus: 1, top: 0, share: 1, drop: () => false }; this.net = { left: 0, wait: 1, at: null };
    this.sun = LIGHT.start; this.start(); if (hunt) { this.phase = 'hunt'; this.hunt = { t: 0, within: HUNT.within[0], sure: 0, noise: 1.6, spied: false }; this.foe.wish = 'hunt'; }
  }

  start() {
    this.round++; this.phase = 'ready'; this.left = DUEL.ready; this.over = null; this.hunt = null;
    Object.assign(this, { health: DUEL.health, stun: 0, safe: 0, evade: 0, glue: null, threat: null, poison: 0, counter: 0, boost: 1, chain: 0, blow: null, last: -1, since: 9, launch: null, pressure: 0 });
    const { health } = this.level;
    this.foe = { health, whole: health, does: 'roam', left: 0, pause: 0.5, rage: false, safe: 0, wish: 'hold', turn: this.random() < 0.5 ? -1 : 1, swap: 1, cool: {}, seen: null, struck: 0 }; this.action = null;
    this.emit('round', { round: this.round });
  }

  emit(type, data = {}) { this.events.push({ type, by: 0, ...data }); }
  get fast() { return this.foe.rage ? 0.8 : 1; }
  get tempo() { return this.threat ? SLOW : 1; }
  get gas() { return this.poison > 0 ? 0.55 : 0; }
  get list() { return this.action ? [{ action: this.action }] : []; } // for the rings

  // ---------------- what the one who plays does ----------------
  tap() { const { glue } = this; if (!glue || this.stun > 0) return; glue.got += WEB.tap; glue.shake = 1; this.emit('tap'); if (glue.got >= 1) { this.glue = null; this.safe = Math.max(this.safe, 0.25); this.emit('loose'); } }

  dodge() {
    const { threat } = this, a = this.action; if (!threat || !a) return null;
    a.evaded = true; a.late = threat.left < COUNTER.shave; this.threat = null; this.evade = threat.left + 0.06;
    return { by: 0, at: this.at };
  }

  flare() { this.sun = 0; this.bright = false; this.emit('flare'); if (!this.at || this.at.far > 3.5 || this.phase !== 'fight') return; this.halt(); this.daze(STUN.sun, 'blind'); }

  // The button: which of its kicks that is now, 'fly' for one that the body does (crawler.js), null if there is none
  kick(me) {
    if ((this.phase !== 'fight' && this.phase !== 'hunt') || this.stun > 0 || this.glue) return null;
    const { blow, at } = this; if (blow) { blow.next = true; return null; }
    if (this.counter > 0 && at.far < 0.75 && at.clear && !(at.level && at.far < NEAR * 0.6)) { this.launch = 'counter'; this.notice(); return 'counter'; }
    if (me.air || me.wall || at.far > NEAR || !at.level) { if (me.swing && !me.hooked && at.far > 1) return 'fly'; this.launch = me.hooked ? 'line' : me.dash ? 'dash' : 'fly'; this.notice(); return 'fly'; }
    this.begin(this.since < AGAIN ? (this.last + 1) % 3 : 0); return 'stand';
  }
  begin(n) { this.blow = { n, t: 0, hit: false, next: false }; if (!n) this.notice(); this.emit('swings', { n }); }

  // The rival sees it coming, sometimes
  notice() {
    const { foe, level } = this; if (this.phase !== 'fight' || (foe.does !== 'roam' && foe.does !== 'block')) return;
    const more = Math.min(0.35, 0.07 * this.pressure), flying = !this.blow; this.pressure++;
    if (this.random() < (flying ? level.evade : level.block) + more) foe.seen = { left: flying ? level.react * 0.7 : 0.04 + 0.1 * level.react, does: flying && this.random() < 0.65 ? 'hop' : 'block' };
  }

  // ---------------- what hits ----------------
  strike(kind, harm, heavy) {
    const { foe } = this, a = this.action; if (foe.safe > 0 || foe.does === 'out') return false;
    const sneak = this.phase === 'hunt'; if (sneak) { this.counter = 1; this.boost = HUNT.sneak; this.phase = 'fight'; foe.wish = 'near'; this.emit('met', { by: 'roach' }); }
    const back = this.counter > 0, blocked = foe.does === 'block' && !back, firm = a && !a.done && (a.locked || a.firm) && !back; // once it is on its way, nothing light stops it
    if (foe.does === 'down') { harm *= 0.5; foe.safe = foe.left + STUN.up; } // one more on the floor, not a whole dance
    harm *= (back ? this.boost : 1) * (blocked ? (heavy ? 0.6 : 0.15) : 1) * (firm && !heavy ? 0.7 : 1) * (foe.does === 'rest' || foe.does === 'blind' ? 1.15 : 1);
    foe.health = Math.max(0, foe.health - harm); this.counter = 0; this.sun = Math.min(1, this.sun + LIGHT.kick); foe.struck++;
    const opens = heavy && blocked; this.emit('struck', { kind, harm, heavy: heavy && !blocked, back, sneak, blocked, opens, health: foe.health });
    if (foe.health <= 0) { this.end(0); return true; }
    if (blocked && !heavy) { foe.left = Math.min(foe.left, 0.1); foe.riposte = true; this.blow = null; this.since = 9; this.stun = Math.max(this.stun, STUN.bounce); return true; } // one's leg bounces off
    if (firm && !heavy) return true;
    if (a && !a.done) foe.sworn = true; // not twice in a row
    this.halt();
    if (heavy && !blocked && foe.does !== 'down') { foe.does = 'down'; foe.left = STUN.heavy; this.emit('falls'); } else if (foe.does !== 'down') this.daze(opens ? STUN.heavy * 0.7 : STUN.light, 'stun');
    if (!foe.rage && foe.health < DUEL.rage * foe.whole) { foe.rage = true; this.emit('rage'); }
    return true;
  }
  halt() { this.action = null; this.threat = null; this.foe.seen = null; }
  daze(s, does) { this.foe.does = does; this.foe.left = s; }

  hurt(kind, harm, throws) {
    const { level } = this; harm *= level.harm; this.health = Math.max(0, this.health - harm); this.chain = 0; this.counter = 0; this.blow = null; this.launch = null;
    this.emit('hurt', { kind, harm, throws, health: this.health }); if (this.health <= 0) { this.end(1); return; }
    this.stun = throws ? STUN.thrown : STUN.blow; this.safe = this.stun + (throws ? STUN.safe : 0);
  }

  end(winner) {
    this.phase = 'out'; this.left = DUEL.out; this.wins[winner]++; this.halt(); this.winner = winner; this.glue = null; this.poison = 0; this.blow = null; this.foe.does = winner ? 'won' : 'out'; if (winner) this.over = 'rival';
    this.emit('out', { winner, last: this.wins[winner] === DUEL.wins });
  }

  // ---------------- every frame ----------------
  // me: { x, y, z, n, v, air, wall, high (m above the ground), dash, swing (on its line), hooked (that holds the rival), kicks (in full flight) }
  // at, the rival: { x, y, z, n, far, clear (nothing in between), level (on the same surface, with a free way), busy (in the air, on its way
  // somewhere), sky (the roach is in the open), lost (s without a way there), over (above the roach, on its silk) }
  step(dt, me, at) {
    this.me = me; this.at = at;
    for (const k of ['stun', 'safe', 'evade', 'counter']) this[k] = Math.max(0, this[k] - dt);
    this.pressure = Math.max(0, this.pressure - 0.35 * dt); this.since += dt;
    if (this.phase === 'fight') {
      this.sun = Math.min(1, this.sun + LIGHT.time * dt); if (this.sun >= 1 && !this.bright) { this.bright = true; this.emit('bright'); }
      if (this.poison > 0) { const was = this.poison; this.poison = Math.max(0, was - dt); this.health -= (was - this.poison) * MOVES.bite.poison[0]; if (Math.floor(was) !== Math.floor(this.poison)) this.emit('cough'); if (this.health <= 0) { this.health = 0; this.end(1); } }
      if (this.glue) { const g = this.glue; g.shake = Math.max(0, g.shake - 5 * dt); g.got = Math.max(0, g.got - WEB.drop * dt); g.left -= dt; if (g.left <= 0) { this.glue = null; this.emit('loose'); } }
      this.kicks(dt, me, at); if (this.phase === 'fight') this.rival(dt, me, at); if (this.phase === 'fight') this.blowing(dt, me, at);
    } else if (this.phase === 'hunt') { this.kicks(dt, me, at); if (this.phase === 'hunt') this.hunting(dt, me, at); } else if ((this.left -= dt) <= 0) {
      if (this.phase === 'ready') { this.phase = 'fight'; this.emit('fight'); } else if (this.phase === 'out') { if (this.wins[this.winner] === DUEL.wins) { this.phase = 'done'; this.emit('match', { won: !this.winner }); } else this.start(); }
    }
    const { events } = this; this.events = []; return events;
  }

  // Both look for each other. at: also ahead, the cosine between where the rival looks and the roach, and seen, whether the rival is in the picture
  hunting(dt, me, at) {
    const h = this.hunt, { foe } = this; h.t += dt; h.within = Math.max(0.5, HUNT.within[0] - HUNT.within[1] * h.t); foe.wish = h.t > HUNT.knows ? 'near' : 'hunt';
    if ((h.noise -= dt) < 0) { h.noise = HUNT.noise[0] + (HUNT.noise[1] - HUNT.noise[0]) * this.random(); this.emit('noise', { p: spot(at), far: at.far }); }
    if (!h.spied && at.seen) { h.spied = true; this.emit('spied', { unseen: !(at.ahead > HUNT.ahead) }); }
    const sure = me.hooked || (at.clear && (at.far < HUNT.feels || (at.far < HUNT.sees && at.ahead > HUNT.ahead) || (at.far < HUNT.hears && me.dash)));
    h.sure = sure ? h.sure + (at.far < 0.5 ? 2 : 1) * dt : Math.max(0, h.sure - 0.5 * dt); if (h.sure < HUNT.takes) return;
    this.phase = 'ready'; this.left = HUNT.met; this.blow = null; foe.wish = 'hold'; foe.pause = at.seen ? 0.3 : 0; this.emit('met', { by: at.seen ? 'both' : 'rival' });
  }

  kicks(dt, me, at) {
    const { blow } = this;
    if (blow) {
      blow.t += dt; const k = KICKS[blow.n];
      if (!blow.hit && blow.t >= k.wind) { blow.hit = true; if (!(at.far < REACH.kick && this.strike('kick', k.harm, k.heavy))) this.emit('air', { n: blow.n }); }
      if (blow.t >= k.wind + (blow.next ? 0.75 : 1) * k.rest) { this.last = blow.n; this.since = 0; this.blow = null; if (blow.next && blow.n < 2) this.begin(blow.n + 1); }
    }
    if (me.kicks && this.launch && at.chest < REACH.flying) { const kind = this.launch; this.launch = null; if (this.strike(kind, FLYING[kind], true)) this.emit('lands'); else this.emit('lands', { nothing: true }); }
    if (!me.air && !me.kicks && !me.leaps) this.launch = null;
  }

  // What it does next. wish, for its body: 'hold' where it is, 'near' the roach, 'round' it, 'away' from it
  rival(dt, me, at) {
    const { foe, level } = this; foe.safe = Math.max(0, foe.safe - dt); for (const k in foe.cool) foe.cool[k] -= dt;
    if (foe.seen && (foe.seen.left -= dt) <= 0) { const { does } = foe.seen; foe.seen = null; if (foe.does === 'roam' && !at.busy) { if (does === 'hop') { foe.pause = Math.max(foe.pause, 0.35); this.emit('hops', { aside: true }); } else { foe.does = 'block'; foe.left = 0.65; } } }
    if (foe.does !== 'roam') {
      if (foe.does === 'climb') { // on its way up and over
        foe.left -= dt; if (at.over && at.sky) this.act('drop'); else if (foe.left < 0 || (at.over && !at.sky)) { foe.does = 'roam'; foe.pause = 0.2; this.emit('down'); }
        return;
      }
      if (foe.does === 'act') return;
      if ((foe.left -= dt) > 0) return;
      const was = foe.does; foe.does = 'roam'; foe.pause = was === 'rest' ? this.wait() : was === 'block' ? 0 : 0.1; if (was === 'down') foe.safe = Math.max(foe.safe, STUN.up);
      if (was === 'stun' && at.far < NEAR && this.random() < level.block + 0.06 * this.pressure) { foe.does = 'block'; foe.left = 0.6; return; }
      // Who is beaten like that gets some room first
      if (was === 'down' || (was === 'stun' && this.random() < 0.2 + 0.05 * this.pressure)) { if (at.level && at.far < 0.14 && (foe.cool.scythe ?? 0) <= 0 && this.random() < 0.45) this.act('scythe'); else if (at.far < 0.3 && !at.busy) { this.emit('hops', {}); foe.pause = 0.3; foe.far = true; } }
      return;
    }
    foe.pause -= dt; if ((foe.swap -= dt) < 0) { foe.swap = 0.6 + 1.4 * this.random(); if (this.random() < 0.6) foe.turn *= -1; }
    if (this.glue) { foe.wish = 'near'; if (at.far < MOVES.bite.from[1] && at.clear && !at.busy) this.act('bite'); return; }
    foe.wish = foe.pause > 0.15 && at.far < 0.45 && at.level ? 'round' : 'near';
    if (foe.pause > 0 || at.busy || this.stun > 0.3) return;
    this.choose(me, at);
  }

  wait() { return (0.2 + 0.45 * this.random()) * this.level.rest * (this.foe.rage ? 0.55 : 1); }

  choose(me, at) {
    const { foe } = this, can = (k) => (foe.cool[k] ?? 0) <= 0 && at.far >= MOVES[k].from[0] && at.far <= MOVES[k].from[1], list = [];
    if (foe.riposte && at.level && at.far < MOVES.stab.from[1]) { foe.riposte = false; this.act('stab'); this.action.wind *= 0.75; return; } foe.riposte = false;
    // Crowded in on, it gets some room, and that is when it leaps
    if (at.level && at.far < 0.14 && this.random() < 0.16 + 0.05 * this.pressure && (foe.cool.hop ?? 0) <= 0) { foe.cool.hop = 3; this.emit('hops', {}); foe.pause = 0.3; foe.far = true; foe.wish = 'round'; return; }
    if (at.level) { if (can('stab')) list.push(['stab', 5]); if (can('scythe')) list.push(['scythe', 0.8 + 0.5 * this.pressure]); }
    if (at.level && at.clear && can('pounce')) list.push(['pounce', foe.far ? 9 : 3.2]);
    if (at.clear && can('web')) list.push(['web', me.air || me.wall ? 4 : foe.far ? 5 : 1.8]);
    if (at.sky && can('drop') && !me.air) list.push(['drop', at.far > 2 || at.lost > 1 ? 5 : 1.2]);
    if (at.far > MOVES.stab.from[1]) list.push(['near', at.far < 0.5 ? 2.6 : 1.6]);
    let sum = this.random() * list.reduce((s, [, w]) => s + w, 0); const [kind] = list.find(([, w]) => (sum -= w) <= 0) ?? ['near']; foe.far = false;
    if (kind === 'near') { foe.pause = at.far < 0.5 ? 0 : 0.4; if (at.far < 0.5) foe.cool.pounce = Math.max(foe.cool.pounce ?? 0, 0.6); return; }
    if (kind === 'drop') { foe.does = 'climb'; foe.left = 4; this.emit('up'); return; }
    this.act(kind);
  }

  act(kind, shot = 0, of = null) {
    const { foe, level, me, at } = this, m = MOVES[kind], k = level.wind * this.fast, w = (shot ? m.gap : m.wind) * k;
    foe.does = 'act'; foe.cool[kind] = m.cool * level.rest;
    const shots = of ?? (m.shots ? m.shots[0] + Math.floor(this.random() * (m.shots[1] - m.shots[0] + 1)) + (foe.rage ? 1 : 0) : 1), self = kind === 'scythe';
    this.action = { kind, shot, shots, t: 0, wind: w + (m.flies ? at.far / m.flies : 0), lock: m.lock * Math.sqrt(k) + (m.flies ? at.far / m.flies : 0), radius: m.radius, p: spot(self ? at : me), n: { ...me.n }, air: !self && me.air, locked: false, done: false, evaded: false, late: false, firm: this.pressure > 2.2 || !!foe.sworn }; foe.sworn = false;
    this.emit('wind', { kind, shot });
  }

  // Is the roach where that comes down?
  within(a, more = 0) {
    const { me } = this, m = MOVES[a.kind]; if (m.low && (me.air ? me.high > m.low : false)) return false;
    return far(me, a.p) < a.radius + more + 0.006;
  }

  blowing(dt, me, at) {
    const a = this.action, { foe } = this; this.threat = null; if (!a) return;
    const m = MOVES[a.kind]; a.t += dt;
    if (!a.locked) {
      if (a.kind === 'scythe') Object.assign(a.p, spot(at)); else { Object.assign(a.p, spot(me)); Object.assign(a.n, me.n); a.air = me.air; }
      if (a.t >= a.wind - a.lock) {
        a.locked = true;
        if (m.leads) { const s = Math.min(0.55, a.wind - a.t) * m.leads * (0.5 + 0.5 * this.random()), { n } = me, up = me.air ? 0 : me.v.x * n.x + me.v.y * n.y + me.v.z * n.z; for (const k of ['x', 'y', 'z']) a.p[k] += clamp((me.v[k] - n[k] * up) * s, -0.35, 0.35); }
        this.emit('locks', { kind: a.kind, p: a.p, n: a.n, shot: a.shot, left: a.wind - a.t, air: a.air });
      }
    } else if (a.kind === 'scythe') Object.assign(a.p, spot(at)); else if (m.keen && !a.evaded && a.t < a.wind - FIX) { const k = Math.min(1, m.keen / Math.max(1e-3, at.far)); for (const q of ['x', 'y', 'z']) a.p[q] = at[q] + (me[q] - at[q]) * k; }
    if (a.t < a.wind) { if (a.locked && !a.evaded && this.safe <= 0 && this.within(a, 0.008)) this.threat = { by: 0, kind: a.kind, p: a.p, left: a.wind - a.t }; return; }
    a.done = true; const hit = !a.evaded && this.safe <= 0 && this.evade <= 0 && this.within(a);
    this.emit('impact', { kind: a.kind, p: a.p, n: a.n, hit });
    if (hit) {
      if (a.kind === 'web') { this.glue = { got: 0, shake: 0, p: spot(me), left: WEB.lasts, whole: WEB.lasts, says: '掙脫蛛絲' }; this.hurt('web', m.harm, false); this.stun = this.safe = 0; if (this.glue) this.emit('glued'); } else this.hurt(a.kind, m.harm, m.throws);
      if (this.phase !== 'fight') return;
      if (a.kind === 'bite') { this.glue = null; this.poison = m.poison[1]; this.safe = Math.max(this.safe, 0.9); this.emit('poisoned'); }
    } else if (a.evaded) {
      this.chain++; this.counter = COUNTER.lasts; this.boost = a.late ? COUNTER.late : COUNTER.early; this.sun = Math.min(1, this.sun + LIGHT.dodge * (a.late ? 1.5 : 1)); this.emit('dodged', { kind: a.kind, p: a.p, chain: this.chain, late: a.late });
    }
    if (a.shot + 1 < a.shots && !(hit && m.throws)) { this.act(a.kind, a.shot + 1, a.shots); return; }
    this.action = null; foe.does = 'rest'; foe.left = m.rest * (hit ? 0.6 : 1) * Math.sqrt(this.level.rest) * this.fast;
  }

  // ---------------- what else Chase does ----------------
  under() { return false; } eat() { return { points: 0, healed: 0 }; } wreck() { return 0; } clatter() {} usher() {} home() { return 0; } boo() {} gnaw() { return false; }
}
