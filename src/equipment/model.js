// 把寫死的資料展開成「實體樹 + 點位表」，並負責狀態彙總與模擬讀值。
import { SITE, TYPES, FLOORS, ROWS, EQUIPMENT, LINKS } from './data.js';

export const RANK = { ok: 0, offline: 1, warn: 2, crit: 3 };
export const STATUS_NAME = { ok: '正常', offline: '失聯', warn: '警告', crit: '嚴重', standby: '待機' };
export const KIND_NAME = { temp: '溫度', humidity: '濕度', pressure: '壓力', percent: '百分比', power: '功率', freq: '頻率', current: '電流', state: '狀態' };
export const ROLE_NAME = { inlet: '進風', outlet: '出風', supply: '供', return: '回' };

export const entities = new Map();
export const points = new Map();

const DECIMALS = { temp: 1, humidity: 0, pressure: 2, percent: 0, freq: 1, current: 1, state: 0 };
const JITTER = { temp: 0.15, humidity: 0.4, pressure: 0.03, percent: 0.8, freq: 0.3, current: 0.5, state: 0 };
const OFFLINE_SINCE = Date.now() - 37 * 60 * 1000;

function add(e) {
  e.children = [];
  entities.set(e.id, e);
  if (e.parent) entities.get(e.parent).children.push(e.id);
  return e;
}

function sourceOf(e, type, t, i) {
  switch (type.protocol) {
    case 'BACnet': return `BACnet 裝置 ${1000 + entities.size} / ${t.kind === 'state' ? 'BI' : 'AI'}-${i + 1}`;
    case 'Modbus': return `Modbus RTU 站號 ${entities.size % 32 + 1} / 4000${i + 1}`;
    case 'SNMP': return `SNMP ${e.id.toLowerCase()}.mgmt / …${t.key}`;
    case 'Redfish': return `Redfish /Chassis/1/Thermal#${t.key}`;
    default: return '—';
  }
}

function makeHistory(base, jitter) {
  const phase = Math.random() * Math.PI * 2;
  return Array.from({ length: 48 }, (_, i) => base + jitter * 4 * Math.sin((i / 48) * Math.PI * 2 + phase) + (Math.random() - 0.5) * jitter * 2);
}

function buildPoints(e, def, type) {
  const removed = new Set(def.removePoints ?? []);
  e.points = [];
  e.removedPoints = [];
  const templates = [
    ...type.points.map((t) => {
      const ov = def.pointOverrides?.[t.key];
      return { ...t, ...ov, origin: removed.has(t.key) ? 'removed' : ov ? 'override' : 'template' };
    }),
    ...(def.addPoints ?? []).map((t) => ({ ...t, origin: 'added' })),
  ];
  templates.forEach((t, i) => {
    if (t.origin === 'removed') { e.removedPoints.push(t); return; }
    const base = def.sim?.[t.key] ?? t.base ?? 0;
    const jitter = t.jitter ?? JITTER[t.kind] ?? (t.unit === 'W' ? 6 : 0.2);
    const offline = def.offline?.includes(t.key) ?? false;
    const p = {
      ...t, id: `${e.id}.${t.key}`, equip: e.id, base, jitter, value: base, offline,
      lastSeen: offline ? OFFLINE_SINCE : Date.now(),
      source: sourceOf(e, type, t, i),
      history: t.kind === 'state' ? Array(48).fill(base) : makeHistory(base, jitter),
    };
    points.set(p.id, p);
    e.points.push(p.id);
  });
}

add({ id: 'site', kind: 'site', name: SITE.name });
for (const f of FLOORS) {
  add({ id: f.id, kind: 'floor', name: f.name, parent: 'site' });
  for (const r of f.rooms) add({ id: r.id, kind: 'room', name: r.name, parent: f.id, plan: r.plan });
}
for (const r of ROWS) add({ id: r.id, kind: 'row', name: r.name, parent: r.room });
for (const def of EQUIPMENT) {
  const type = TYPES[def.type];
  const e = add({
    id: def.id, kind: 'equip', type: def.type, name: def.name ?? def.id, parent: def.parent ?? def.room,
    category: def.category ?? type.category, pos: def.pos, u: def.u, h: def.h, props: def.props ?? {},
  });
  buildPoints(e, def, type);
}

// ---- 查詢 ----

export const get = (id) => entities.get(id);
export const ptsOf = (id) => get(id).points?.map((pid) => points.get(pid)) ?? [];
export const pt = (equipId, key) => points.get(`${equipId}.${key}`);
export const typeOf = (e) => TYPES[e.type];
export const isDevice = (e) => e.kind === 'equip' && e.category === 'it';
export const isRack = (e) => e.type === 'rack';

export function ancestors(id) {
  const out = [];
  for (let e = get(id); e; e = get(e.parent)) out.unshift(e);
  return out;
}
export const floorOf = (id) => ancestors(id).find((e) => e.kind === 'floor');
export const rowOf = (id) => ancestors(id).find((e) => e.kind === 'row');

export function descendants(id, out = []) {
  for (const c of get(id).children) { out.push(get(c)); descendants(c, out); }
  return out;
}
export const scopePoints = (id) => [get(id), ...descendants(id)].flatMap((e) => ptsOf(e.id));

export function isRunning(e) {
  const s = ptsOf(e.id).find((p) => p.kind === 'state');
  return !s || s.value === 1;
}

const outOf = (v, range) => range && ((range[0] != null && v < range[0]) || (range[1] != null && v > range[1]));

export function pointStatus(p) {
  if (p.offline) return 'offline';
  if (p.kind === 'state') return p.alarmStates?.[p.value] ?? 'ok';
  if (!isRunning(get(p.equip))) return 'ok'; // 停機/待機時抑制類比告警
  if (outOf(p.value, p.crit)) return 'crit';
  if (outOf(p.value, p.warn)) return 'warn';
  return 'ok';
}

const worst = (list) => list.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok');
export function status(id) {
  return worst([...ptsOf(id).map(pointStatus), ...get(id).children.map(status)]);
}
// 顯示用：沒有異常但停機的設備標成待機
export function displayStatus(id) {
  const s = status(id);
  const e = get(id);
  return s === 'ok' && e.kind === 'equip' && !isRunning(e) ? 'standby' : s;
}

export function fmt(p) {
  if (p.offline) return '—';
  if (p.kind === 'state') return p.states[p.value] ?? p.value;
  const d = p.unit === 'W' ? 0 : p.unit === 'kW' ? 1 : DECIMALS[p.kind] ?? 1;
  return p.value.toFixed(d);
}

export function thresholdText(p) {
  const r = (range) => range ? `${range[0] ?? '−∞'} ~ ${range[1] ?? '∞'}` : '—';
  return { warn: r(p.warn), crit: r(p.crit) };
}

export function alarmText(p) {
  if (p.offline) return '點位失聯';
  if (p.kind === 'state') return `狀態：${fmt(p)}`;
  const range = pointStatus(p) === 'crit' ? p.crit : p.warn;
  if (range[1] != null && p.value > range[1]) return `${fmt(p)} ${p.unit} 高於 ${range[1]}`;
  return `${fmt(p)} ${p.unit} 低於 ${range[0]}`;
}

export function alarms(scopeId = 'site') {
  return scopePoints(scopeId)
    .map((p) => ({ p, s: pointStatus(p) }))
    .filter((a) => a.s !== 'ok')
    .sort((a, b) => RANK[b.s] - RANK[a.s]);
}

// 拓樸：機櫃與 IT 設備沿用所在「排」的上下游
const topoId = (id) => (rowOf(id)?.id ?? id);
export const upstream = (id) => LINKS.filter((l) => l.to === topoId(id)).map((l) => ({ id: l.from, medium: l.medium }));
export const downstream = (id) => LINKS.filter((l) => l.from === topoId(id)).map((l) => ({ id: l.to, medium: l.medium }));

// ---- 模擬讀值 ----
export function tick() {
  for (const p of points.values()) {
    if (p.offline || !p.jitter || !isRunning(get(p.equip))) continue;
    p.value += (p.base - p.value) * 0.3 + (Math.random() - 0.5) * p.jitter * 2;
    p.history.push(p.value);
    p.history.shift();
    p.lastSeen = Date.now();
  }
}
