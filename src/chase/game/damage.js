// What it costs the company when something breaks (NT$), and whose it was. Only what can break has a price, see KINDS in loose.js
export const PRICE = { cup: 50, mug: 350, mouse: 500, jug: 600, fan: 800, fanDark: 800, keyboard: 900, headphones: 2500, airCooler: 2990, monitor: 4500, purifier: 4990, tower: 28000, laptop: 32000 };
const NAME = { cup: '杯子', mug: '杯子', mouse: '滑鼠', jug: '水壺', fan: '電扇', fanDark: '電扇', keyboard: '鍵盤', headphones: '耳機', airCooler: '水冷扇', monitor: '螢幕', purifier: '清淨機', tower: '主機', laptop: '筆電' };

// What the owner cries out
export const cries = (kind) => { const it = NAME[kind]; return [`我的${it}！`, `啊！我的${it}！`, `哇勒！我的${it}！`, `靠腰！我的${it}！`]; };
export const money = (n) => `NT$ ${n.toLocaleString('en-US')}`;

// Everything belongs to whoever sits at that desk, and to nobody if the chair is empty. Metres as seen from the chair: ahead, to either side
const DESK = { from: -0.35, to: 1.1, aside: 0.95, middle: 0.5 };
export function claim(items, guards) {
  for (const i of items) {
    let least = Infinity; i.owner = null;
    for (const { id, seat } of guards) {
      if (!seat) continue;
      const x = i.at.x - seat.x, z = i.at.z - seat.z, s = Math.sin(seat.yaw), c = Math.cos(seat.yaw), ahead = x * s + z * c, aside = Math.abs(x * c - z * s), far = Math.hypot(ahead - DESK.middle, aside);
      if (ahead > DESK.from && ahead < DESK.to && aside < DESK.aside && far < least) { least = far; i.owner = id; }
    }
  }
}
