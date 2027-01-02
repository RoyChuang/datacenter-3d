import { PRICES, UPGRADES } from '../upgrades.js';

// What the roach has brought home and what it has learnt for it. Kept in this browser; where that is not allowed, until the page is closed
const KEY = 'roach-chase-save', number = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* private window */ }
export const purse = { fear: number(saved.fear), best: number(saved.best), levels: Object.fromEntries(UPGRADES.map(({ id }) => [id, Math.min(PRICES.length, number(saved.levels?.[id]))])) };
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(purse)); } catch { /* private window */ } };

export const price = (id) => PRICES[purse.levels[id]] ?? null; // of the next level; null: there is none
export const begun = () => purse.fear > 0 || Object.values(purse.levels).some((l) => l > 0);
// total: of all days of this game. Returns whether that is a record
export function bring(fear, total) { const record = total > purse.best; purse.fear += fear; purse.best = Math.max(purse.best, total); keep(); return record; }
export function buy(id) { const cost = price(id); if (cost === null || cost > purse.fear) return false; purse.fear -= cost; purse.levels[id]++; keep(); return true; }

// ---------------- the shop ----------------
const count = (n) => n.toLocaleString('en-US'), STEPS = PRICES.map((_, i) => i);
const row = (u) => {
  const level = purse.levels[u.id], cost = price(u.id), able = cost !== null && cost <= purse.fear;
  return `<li><button type="button" data-id="${u.id}" aria-disabled="${!able}"><span class="name"><small>${u.kind}</small><b>${u.name}</b><i role="img" aria-label="${level} 級，最高 ${PRICES.length} 級">${STEPS.map((i) => `<u${i < level ? ' class="on"' : ''}></u>`).join('')}</i></span><span class="does">${u.text(Math.min(level + 1, PRICES.length))}</span><em>${cost === null ? '滿級' : able ? count(cost) : `<small>還差</small>${count(cost - purse.fear)}`}</em></button></li>`;
};
const goods = () => `<h2>升級<span>驚嚇值 <b>${count(purse.fear)}</b></span></h2><ul>${UPGRADES.map(row).join('')}</ul>`;
export const shop = () => `<div class="shop">${goods()}</div>`;
// Makes its buttons work; bought(): whether that went through
export function wire(root, bought) {
  const place = root.querySelector('.shop'); if (!place) return;
  place.onclick = (e) => {
    const id = e.target.closest('button')?.dataset.id; if (!id) return;
    const done = buy(id); bought(done); if (!done) return;
    place.innerHTML = goods();
    const again = place.querySelector(`[data-id="${id}"]`); again.classList.add('new'); again.focus({ preventScroll: true });
  };
}
