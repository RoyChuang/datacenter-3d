import { STARS as R } from './rules.js';

// The stars. calm → (somebody is sure) → hunted → (out of sight) → lost → (time runs out) → calm
export class Wanted {
  constructor(top = R.top) { this.top = top; this.state = 'calm'; this.heat = 0; this.left = 0; this.last = null; this.radius = 0; this.unseen = 0; }

  get stars() { return this.state === 'calm' ? 0 : Math.min(this.top, Math.max(1, Math.floor(this.heat + 1e-6))); }
  get bonus() { return R.bonus[this.stars]; }
  get share() { return this.state === 'lost' ? this.left / R.cool[this.stars] : 1; } // of the time to hide that is left

  // Returns what happened: 'up' when a star was added
  add(heat) {
    if (this.state === 'calm') return null;
    const before = this.stars;
    this.heat = Math.min(this.top + 0.99, this.heat + heat);
    return this.stars > before ? 'up' : null;
  }

  // seen: somebody has the roach in view; p: where it is then. Returns 'start', 'up', 'found', 'lost', 'free' or null
  step(dt, seen, p, { hidden = false, dead = false } = {}) {
    if (seen) {
      this.last = { x: p.x, y: p.y, z: p.z }; this.unseen = 0;
      const was = this.state; this.state = 'hunted'; this.radius = R.area[Math.max(1, this.stars)];
      if (was === 'calm') { this.heat = 1; return 'start'; }
      return this.add(R.rise[this.stars] * dt) ?? (was === 'lost' ? 'found' : null);
    }
    if (this.state === 'calm') return null;
    this.unseen += dt;
    if (this.state === 'hunted') { if (this.unseen < 0.7) return null; this.state = 'lost'; this.left = R.cool[this.stars]; this.radius = R.area[this.stars]; return 'lost'; }
    this.radius += R.grow * dt;
    const away = Math.hypot(p.x - this.last.x, p.z - this.last.z) > this.radius;
    this.left -= dt * (dead ? R.dead : hidden ? R.hidden : 1) * (away ? R.outside : 1);
    if (this.left > 0) return null;
    this.state = 'calm'; this.heat = 0; this.last = null;
    return 'free';
  }
}
