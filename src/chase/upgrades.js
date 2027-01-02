// What the roach can get better at, for the fear it has brought home. Level 0 is what everybody starts with.
// next: what the level it would get is good for
export const PRICES = [800, 2500, 6000]; // of level 1, 2 and 3
const share = (k) => `${Math.round(100 * k)}%`;

export const UPGRADES = [
  { id: 'line', kind: '移動', name: '鋼索長度', range: [5.5, 6.5, 7.5, 9], winch: [1, 1.15, 1.3, 1.5], text(l) { return `射程 ${this.range[l]} 公尺，收線快 ${share(this.winch[l] - 1)}`; } }, // m; times as fast
  { id: 'dash', kind: '移動', name: '衝刺速度', sprint: [1, 1.1, 1.22, 1.36], text(l) { return `衝刺快 ${share(this.sprint[l] - 1)}`; } },
  { id: 'loud', kind: '搗蛋', name: '嚇人範圍', loud: [1.3, 1.8, 2.2, 2.7], text(l) { return `尖叫會嚇到 ${this.loud[l]} 公尺內的人`; } }, // m; those who sit in a row are 1.63 apart
  { id: 'chain', kind: '搗蛋', name: '連鎖尖叫', most: [3, 4, 6, 8], more: [0.2, 0.25, 0.3, 0.4], text(l) { return `最多連鎖 ${this.most[l]} 人，每多一人加 ${share(this.more[l])}`; } },
  { id: 'shell', kind: '生存', name: '裝甲殼', shell: [0, 0.15, 0.3, 0.5], text(l) { return `被打到少受 ${share(this.shell[l])} 傷害`; } },
  { id: 'feint', kind: '生存', name: '裝死騙術', feints: [0, 1, 2, 3], text(l) { return `被追時裝死也有用，每天 ${this.feints[l]} 次`; } },
];

// levels: { id: 0..3 }, what is missing is 0. Returns { range, winch, sprint, loud, most, more, shell, feints }
export function perks(levels = {}) {
  const all = {};
  for (const u of UPGRADES) for (const [key, at] of Object.entries(u)) if (Array.isArray(at)) all[key] = at[Math.min(levels[u.id] ?? 0, PRICES.length)];
  return all;
}
