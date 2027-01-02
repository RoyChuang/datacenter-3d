import { SIGHT as S } from './rules.js';

const mix = (a, b, t) => a + (b - a) * t, clamp = (v) => Math.min(1, Math.max(0, v));
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Whether it stands on top of something as high as people's eyes, where everybody can see it
export const perched = (h) => h.y > S.high && !h.hidden && !h.air && !h.host && h.n?.y > 0.7;

// How fast a person notices the roach, in gauges per second; 0 = not at all. Whether anything stands in between is not
// looked at here. eye, p: { x, y, z }; yaw, pitch: where the eyes point (yaw 0 = +z, pitch up); roach: { speed, light, dead };
// close: how near it is noticed in any case
export function notice(eye, yaw, pitch, p, { speed = 0, light = 1, dead = false } = {}, close = S.close) {
  const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, flat = Math.hypot(dx, dz), distance = Math.hypot(flat, dy);
  const reach = perched(p) ? S.far : S.reach; if (distance > reach) return 0;
  const aside = flat < 0.05 ? 0 : Math.abs(wrap(Math.atan2(dx, dz) - yaw)), below = pitch - Math.atan2(dy, flat), moves = speed > S.moving;
  const across = aside <= S.aside ? mix(1, S.border, aside / S.aside) : aside <= S.edge && moves ? mix(S.margin[0], S.margin[1], (aside - S.aside) / (S.edge - S.aside)) : 0;
  const upright = below >= 0 ? (below <= S.down ? mix(1, S.low, below / S.down) : 0) : -below <= S.up ? mix(1, S.low, -below / S.up) : 0;
  const motion = !moves ? S.still : speed <= S.walk ? mix(S.still, 1, speed / S.walk) : Math.min(S.run, mix(1, S.run, (speed - S.walk) / (1.15 - S.walk)));
  let rate = (across * upright * motion * (Math.max(distance, S.closest) / S.near) ** -S.falloff * clamp((reach - distance) / S.fade)) / S.time;
  if (flat < close && aside < S.wide && dy < 0.6) rate = Math.max(rate, (moves ? 1 : 0.5) / S.closeTime);
  return Math.min(rate * mix(S.dark, 1, clamp(light)) * (dead ? S.dead : 1), 1 / S.quickest);
}
