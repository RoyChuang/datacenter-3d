import { STARS as R } from './rules.js';

// The stars. calm → (somebody is sure) → hunted → (out of sight) → lost → (one star after the other goes) → calm
export class Wanted {
  constructor(top = R.top) { this.top = top; this.state = 'calm'; this.heat = 0; this.left = 0; this.last = null; this.radius = 0; this.unseen = 0; this.since = 0; } // since: s with as many stars

  get stars() { return this.state === 'calm' ? 0 : Math.min(this.top, Math.max(1, Math.floor(this.heat + 1e-6))); }
  get bonus() { return R.bonus[this.stars]; }
  get share() { return this.state === 'lost' ? this.left / R.cool[this.stars] : 1; } // of the time until a star goes that is left

  // Returns what happened: 'up' when a star was added
  add(heat) {
    if (this.state === 'calm') return null;
    const before = this.stars;
    this.heat = Math.min((this.since < R.least ? before : this.top) + 0.99, this.heat + heat);
    if (this.stars === before) return null;
    this.since = 0; return 'up';
  }

  // One star fewer at once; whether there was one to lose
  drop() { if (this.stars < 2) return false; this.heat = this.stars - 1; return true; }

  // seen: somebody has the roach in view; p: where it is then. Returns 'start', 'up', 'found', 'lost', 'down', 'free' or null
  step(dt, seen, p, { hidden = false, dead = false, feint = false } = {}) {
    this.since += dt;
    if (seen) {
      this.last = { x: p.x, y: p.y, z: p.z, n: p.n }; this.unseen = 0;
      const was = this.state; this.state = 'hunted'; this.radius = R.area[Math.max(1, this.stars)];
      if (was === 'calm') { this.heat = 1; this.since = 0; return 'start'; }
      return this.add(R.rise[this.stars] * dt) ?? (was === 'lost' ? 'found' : null);
    }
    if (this.state === 'calm') return null;
    this.unseen += dt;
    if (this.state === 'hunted') { if (this.unseen < 0.7) return null; this.state = 'lost'; this.left = R.cool[this.stars]; this.radius = R.area[this.stars]; return 'lost'; }
    this.radius += R.grow * dt;
    const away = Math.hypot(p.x - this.last.x, p.z - this.last.z) > this.radius;
    this.left -= dt * (feint ? R.feint : dead ? R.dead : hidden ? R.hidden : 1) * (away ? R.outside : 1);
    if (this.left > 0) return null;
    if (this.stars > 1) { this.heat = this.stars - 1; this.left = R.cool[this.stars]; return 'down'; }
    this.state = 'calm'; this.heat = 0; this.last = null;
    return 'free';
  }
}
