import './equipment.css';
import { TYPES, CATEGORIES, LINKS, SYSTEM_LAYOUT, FLOORS, ROWS } from './data.js';
import * as M from './model.js';
import { createPageNav } from '../ui/page-nav/index.js';

createPageNav();

const $ = (sel) => document.querySelector(sel);
const VIEWS = [['overview', '總覽'], ['system', '系統圖'], ['plan', '樓層平面'], ['rack', '機櫃正視'], ['points', '點位清單']];
const MEDIUM = { cw: '冷卻水', chw: '冰水', water: '補水', air: '送風' };
const ORIGIN = { template: '範本', override: '門檻覆寫', added: '實例新增' };

const state = {
  sel: 'site', view: 'overview', treeTab: 'loc', point: null, color: 'status',
  open: new Set(['site', 'RF', '2F', 'B3', 'RF-roof', '2F-A', 'B3-M']),
  ack: new Set(), filter: { kind: '', status: '', q: '' },
};

const dot = (s) => `<i class="dot st-${s}"></i>`;
const badge = (s) => `<span class="badge st-${s}">${M.STATUS_NAME[s]}</span>`;
const pv = (p) => `<b class="pv" data-pv="${p.id}" data-st="${M.pointStatus(p)}">${M.fmt(p)}</b>`;
const typeName = (e) => (e.kind === 'equip' ? M.typeOf(e).name : { site: '案場', floor: '樓層', room: '房間', row: '機櫃排' }[e.kind]);

function select(id, { point = null, keepView = false } = {}) {
  state.sel = id;
  state.point = point;
  for (const a of M.ancestors(id)) state.open.add(a.id);
  if (M.get(id).children.length) state.open.add(id);
  if (!keepView) {
    const e = M.get(id);
    if (e.kind === 'floor' || e.kind === 'room') state.view = 'plan';
    else if ((e.kind === 'row' || M.isRack(e) || M.isDevice(e)) && !['system', 'points'].includes(state.view)) state.view = 'rack';
    else if (e.kind === 'equip' && state.view === 'overview') state.view = 'plan';
    else if (e.kind === 'site' && state.view !== 'points') state.view = 'overview';
  }
  render();
}

// ---------------- 頂列 ----------------
function renderTop() {
  const list = M.alarms();
  const n = (s) => list.filter((a) => a.s === s).length;
  const unacked = list.filter((a) => !state.ack.has(a.p.id)).length;
  $('#top-alarms').innerHTML = `
    <button class="pill st-crit" data-goto-alarms>嚴重 ${n('crit')}</button>
    <button class="pill st-warn" data-goto-alarms>警告 ${n('warn')}</button>
    <button class="pill st-offline" data-goto-alarms>失聯 ${n('offline')}</button>
    <span class="muted">未確認 ${unacked}</span>`;
  $('#crumbs').innerHTML = M.ancestors(state.sel).map((e) => `<a data-sel="${e.id}">${e.name}</a>`).join('<span>›</span>');
}

// ---------------- 導覽樹 ----------------
// 圖示說明「這是什麼」：位置用建築類圖示，設備依類型；狀態燈另外放在右側
const ICON_PATHS = {
  site: '<path d="M3 14V3h6v11M9 6h4v8M2 14h12M5 5h2M5 8h2M5 11h2"/>',
  floor: '<path d="M8 2 2 5l6 3 6-3-6-3ZM2 8l6 3 6-3M2 11l6 3 6-3"/>',
  room: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M6 13.5v-3h4v3"/>',
  row: '<path d="M2 4h3v8H2zM6.5 4h3v8h-3zM11 4h3v8h-3z"/>',
  rack: '<rect x="4" y="1.5" width="8" height="13" rx="1"/><path d="M6 4.5h4M6 7h4M6 9.5h4"/>',
  coolingTower: '<path d="M4 14 5.5 6h5L12 14zM3 14h10M5 3.5h6M8 3.5V6"/>',
  chiller: '<path d="M8 1.5v13M2.4 4.75l11.2 6.5M2.4 11.25l11.2-6.5M6.5 2.5 8 4l1.5-1.5M6.5 13.5 8 12l1.5 1.5"/>',
  pump: '<circle cx="7" cy="9" r="4.5"/><path d="M7 4.5h6.5V7M7 9l2.5-2"/>',
  boosterPump: '<circle cx="8" cy="9" r="5.5"/><path d="M8 9l3-3M5 1.5h6"/>',
  crah: '<rect x="2" y="2" width="12" height="12" rx="1.5"/><circle cx="8" cy="8" r="3.5"/><path d="M8 4.5v7M4.5 8h7"/>',
  tempSensor: '<path d="M6.5 9.5V3a1.5 1.5 0 0 1 3 0v6.5a3 3 0 1 1-3 0Z"/><path d="M8 11.5V6"/>',
  server: '<rect x="2" y="3" width="12" height="4" rx="1"/><rect x="2" y="9" width="12" height="4" rx="1"/><path d="M4.5 5h1M4.5 11h1"/>',
  gpuServer: '<rect x="2" y="3" width="12" height="10" rx="1"/><rect x="5" y="6" width="6" height="4"/>',
  storage: '<ellipse cx="8" cy="4" rx="5" ry="2"/><path d="M3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4M3 8c0 1.1 2.2 2 5 2s5-.9 5-2"/>',
  switch: '<rect x="1.5" y="5" width="13" height="6" rx="1"/><path d="M4 8h1M6.5 8h1M9 8h1M11.5 8h1"/>',
  patch: '<rect x="1.5" y="5.5" width="13" height="5" rx="1"/><path d="M4 8h8" stroke-dasharray="1 1.5"/>',
};
const icon = (e) => {
  const key = e.kind === 'equip' ? e.type : e.kind;
  const cls = e.kind === 'equip' ? `ic c-${e.category}` : 'ic loc';
  return `<svg class="${cls}" viewBox="0 0 16 16">${ICON_PATHS[key]}</svg>`;
};

// 位置節點顯示彙總（台數、告警數）；設備節點顯示類型
// IT 設備在樹的最深層，類型交給圖示，省下的寬度留給名稱
function treeMeta(e, kids) {
  if (M.isDevice(e)) return '';
  if (M.isRack(e)) return `${kids.length} 台`;
  if (e.kind === 'equip') return M.typeOf(e).name;
  const equip = M.descendants(e.id).filter((d) => d.kind === 'equip' && !M.isDevice(d));
  const bad = equip.filter((d) => ['warn', 'crit'].includes(M.status(d.id))).length;
  const n = e.kind === 'row' ? `${kids.length} 櫃` : `${equip.length} 台`;
  return `${n}${bad ? ` · <span class="red">${bad} 告警</span>` : ''}`;
}

function treeNode(e, depth, { showDevices = true } = {}) {
  const kids = e.children.map(M.get).filter((c) => showDevices || !M.isDevice(c));
  const open = state.open.has(e.id);
  const s = M.displayStatus(e.id);
  const title = `${e.name}｜${typeName(e)}｜${M.STATUS_NAME[s]}`;
  return `<div class="tn ${e.kind === 'equip' ? 'eq' : 'loc'} ${state.sel === e.id ? 'sel' : ''}" style="padding-left:${6 + depth * 12}px" data-sel="${e.id}" title="${title}">
      <span class="caret" ${kids.length ? `data-toggle="${e.id}"` : ''}>${kids.length ? (open ? '▾' : '▸') : ''}</span>
      ${icon(e)}<span class="tn-name">${e.name}</span><span class="tn-meta">${treeMeta(e, kids)}</span>${dot(M.displayStatus(e.id))}
    </div>${open ? kids.map((c) => treeNode(c, depth + 1, { showDevices })).join('') : ''}`;
}

function renderTree() {
  const el = $('#tree-body');
  const scroll = el.scrollTop;
  $('#tree-tabs').innerHTML = [['loc', '位置'], ['sys', '系統']]
    .map(([k, t]) => `<button class="${state.treeTab === k ? 'on' : ''}" data-treetab="${k}">${t}</button>`).join('');
  if (state.treeTab === 'loc') {
    el.innerHTML = treeNode(M.get('site'), 0);
  } else {
    const equip = [...M.entities.values()].filter((e) => e.kind === 'equip');
    el.innerHTML = Object.entries(CATEGORIES).map(([cat, title]) => {
      if (cat === 'it') return '';
      const items = cat === 'rack'
        ? ROWS.map((r) => treeNode(M.get(r.id), 1, { showDevices: false }))
        : equip.filter((e) => e.category === cat).map((e) => treeNode(e, 1));
      return `<div class="tg">${title}</div>${items.join('')}`;
    }).join('');
  }
  el.scrollTop = scroll;
}

// ---------------- 主視圖 ----------------
function renderTabs() {
  $('#tabs').innerHTML = VIEWS.map(([k, t]) => `<button class="${state.view === k ? 'on' : ''}" data-view="${k}">${t}</button>`).join('');
}

function renderView() {
  const el = $('#view');
  el.innerHTML = { overview: viewOverview, system: viewSystem, plan: viewPlan, rack: viewRack, points: viewPoints }[state.view]();
  el.querySelector('.rk.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// 總覽
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
function siteKpis() {
  const racks = [...M.entities.values()].filter(M.isRack);
  const it = sum(racks.map((r) => M.pt(r.id, 'power').value));
  const cooling = sum(['CH-1', 'CH-2'].map((id) => M.pt(id, 'power').value)) + 8; // 泵浦、風扇以 8 kW 估
  return [
    ['IT 負載', it.toFixed(1), 'kW'],
    ['冷卻耗電（估）', cooling.toFixed(1), 'kW'],
    ['PUE（估）', ((it + cooling + 6) / it).toFixed(2), ''],
    ['冰水出水', M.fmt(M.pt('CH-1', 'chws')), '°C'],
  ];
}
function floorKpis(id) {
  if (id === 'RF') return [['冷卻水出水 CT-1', pv(M.pt('CT-1', 'cwOut')), '°C'], ['冷卻水出水 CT-2', pv(M.pt('CT-2', 'cwOut')), '°C']];
  if (id === 'B3') return [['冰水出水 CH-1', pv(M.pt('CH-1', 'chws')), '°C'], ['水壓馬達出口', pv(M.pt('BP-1', 'pOut')), 'bar']];
  const inlets = M.scopePoints('2F').filter((p) => p.role === 'inlet' && !p.offline);
  const max = inlets.reduce((a, b) => (b.value > a.value ? b : a));
  return [['最高進風溫度', `${M.fmt(max)}`, `°C · ${M.get(max.equip).name}`], ['CRAH-1 送風', pv(M.pt('CRAH-1', 'supply')), '°C']];
}
function alarmTable(list) {
  if (!list.length) return '<p class="muted">目前沒有告警</p>';
  return `<table class="grid"><thead><tr><th>等級</th><th>設備</th><th>位置</th><th>點位</th><th>內容</th><th>發生</th><th></th></tr></thead><tbody>
    ${list.map(({ p, s }) => {
      const e = M.get(p.equip);
      const acked = state.ack.has(p.id);
      return `<tr class="${acked ? 'acked' : ''}" data-sel="${e.id}" data-point="${p.id}">
        <td>${badge(s)}</td><td>${e.name}</td><td class="muted">${M.ancestors(e.id).slice(1, -1).map((a) => a.name).join(' › ')}</td>
        <td>${p.name}</td><td>${M.alarmText(p)}</td><td class="muted">${p.offline ? '37 分鐘前' : '10:42'}</td>
        <td>${acked ? '<span class="muted">已確認</span>' : `<button class="sm" data-ack="${p.id}">確認</button>`}</td></tr>`;
    }).join('')}</tbody></table>`;
}
function viewOverview() {
  return `<div class="kpis">${siteKpis().map(([k, v, u]) => `<div class="kpi"><span>${k}</span><b>${v}</b><em>${u}</em></div>`).join('')}</div>
    <div class="floors">${FLOORS.map((f) => {
      const all = M.descendants(f.id).filter((e) => e.kind === 'equip');
      const nAl = M.alarms(f.id).length;
      return `<div class="fcard" data-sel="${f.id}">
        <div class="fcard-h"><b>${f.name}</b>${badge(M.status(f.id))}</div>
        <div class="muted">${f.rooms.map((r) => r.name).join('、')}</div>
        <div class="fcard-n"><span>設備 <b>${all.filter((e) => !M.isDevice(e) && !M.isRack(e)).length}</b></span>
          <span>機櫃 <b>${all.filter(M.isRack).length}</b></span><span>點位 <b>${M.scopePoints(f.id).length}</b></span>
          <span>告警 <b class="${nAl ? 'red' : ''}">${nAl}</b></span></div>
        ${floorKpis(f.id).map(([k, v, u]) => `<div class="fkpi"><span>${k}</span><span>${v} <em>${u}</em></span></div>`).join('')}
      </div>`;
    }).join('')}</div>
    <h3>進行中告警</h3>${alarmTable(M.alarms())}`;
}

// 系統圖
function viewSystem() {
  const { bands, nodes } = SYSTEM_LAYOUT;
  const floorName = Object.fromEntries(FLOORS.map((f) => [f.id, f.name]));
  const pathOf = (l) => [nodes[l.from], ...(l.via ?? []), nodes[l.to]].map(([x, y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' ');
  const running = (id) => M.get(id).kind !== 'equip' || M.isRunning(M.get(id));
  const selTopo = M.rowOf(state.sel)?.id ?? state.sel;
  const node = (id) => {
    const [x, y] = nodes[id];
    const e = M.get(id);
    let lines;
    if (e.kind === 'row') {
      const racks = e.children.map(M.get);
      const maxIn = Math.max(...racks.map((r) => M.pt(r.id, 'inTop').value));
      lines = [`${racks.length} 櫃 · 最高進風 ${maxIn.toFixed(1)}°C`];
    } else {
      lines = M.typeOf(e).keyPoints.map((k) => M.pt(id, k)).map((p) => `<tspan>${p.name.replace(/冷卻水|冰水/, '')} </tspan>${pvSvg(p)}<tspan> ${p.unit}</tspan>`);
    }
    const s = M.displayStatus(id);
    return `<g class="sn st-${s} ${selTopo === id ? 'sel' : ''}" data-sel="${id}" transform="translate(${x - 70},${y - 28})">
      <rect width="140" height="56" rx="6"/><rect class="sn-bar" width="5" height="56" rx="2"/>
      <text x="12" y="17" class="sn-t">${e.name}<tspan class="sn-k" dx="6">${typeName(e)}</tspan></text>
      ${lines.map((l, i) => `<text x="12" y="${33 + i * 14}" class="sn-v">${l}</text>`).join('')}
    </g>`;
  };
  return `<div class="legend">${Object.entries(MEDIUM).map(([k, t]) => `<span><i class="ln m-${k}"></i>${t}</span>`).join('')}
      <span><i class="ln stop"></i>停止 / 待機</span><span class="muted">單線示意，只畫供水方向</span></div>
    <svg class="sys" viewBox="0 0 1100 640">
      ${bands.map((b, i) => `<rect class="band ${i % 2 ? 'alt' : ''}" x="0" y="${b.y}" width="1100" height="${b.h}"/>
        <text class="band-t" x="10" y="${b.y + 20}">${floorName[b.floor]}</text>`).join('')}
      ${LINKS.map((l) => `<path class="lk m-${l.medium} ${running(l.from) ? 'flow' : 'stop'}" d="${pathOf(l)}"/>`).join('')}
      ${Object.keys(nodes).map(node).join('')}
    </svg>`;
}
const pvSvg = (p) => `<tspan class="pv" data-pv="${p.id}" data-st="${M.pointStatus(p)}">${M.fmt(p)}</tspan>`;

// 樓層平面
const heat = (t) => {
  const stops = [[18, [59, 130, 246]], [22, [34, 197, 94]], [25.5, [234, 179, 8]], [29, [220, 38, 38]]];
  if (t <= stops[0][0]) return `rgb(${stops[0][1]})`;
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i];
    const [t0, c0] = stops[i - 1];
    if (t <= t1) { const k = (t - t0) / (t1 - t0); return `rgb(${c0.map((c, j) => Math.round(c + (c1[j] - c) * k))})`; }
  }
  return `rgb(${stops.at(-1)[1]})`;
};
function viewPlan() {
  const floor = M.floorOf(state.sel) ?? M.get('2F');
  const room = M.get(floor.children[0]);
  const { w, h } = room.plan;
  const S = Math.min(1000 / w, 560 / h);
  const items = M.descendants(room.id).filter((e) => e.kind === 'equip' && e.pos);
  const selRack = M.ancestors(state.sel).find(M.isRack)?.id;
  const shape = (e) => {
    const [x, y, ew, eh] = e.pos.map((v) => v * S);
    const s = M.displayStatus(e.id);
    const isSel = state.sel === e.id || selRack === e.id;
    if (e.type === 'tempSensor') {
      const p = M.pt(e.id, 'temp');
      const fill = state.color === 'heat' && !p.offline ? heat(p.value) : '';
      return `<g class="pe sensor st-${s} ${isSel ? 'sel' : ''}" data-sel="${e.id}">
        <circle cx="${x + ew / 2}" cy="${y + eh / 2}" r="${Math.max(ew / 2, 9)}" ${fill ? `style="fill:${fill}"` : ''}/>
        <text x="${x + ew / 2}" y="${y - 6}" text-anchor="middle">${e.name} ${pvSvg(p)}°</text></g>`;
    }
    let fill = '';
    if (state.color === 'heat' && M.isRack(e)) fill = heat(Math.max(...['inTop', 'inMid', 'inBot'].map((k) => M.pt(e.id, k).value)));
    // 方塊太窄就只放名稱，類型交給圖示與詳情面板
    const label = M.isRack(e) || ew < 90 ? e.name : `<tspan x="${x + ew / 2}">${e.name}</tspan><tspan x="${x + ew / 2}" dy="14" class="pe-k">${typeName(e)}</tspan>`;
    return `<g class="pe st-${s} ${isSel ? 'sel' : ''}" data-sel="${e.id}">
      <rect x="${x}" y="${y}" width="${ew}" height="${eh}" rx="3" ${fill ? `style="fill:${fill}"` : ''}/>
      <text x="${x + ew / 2}" y="${y + eh / 2 + (M.isRack(e) ? 4 : -2)}" text-anchor="middle">${label}</text></g>`;
  };
  const aisles = room.id === '2F-A'
    ? [['熱通道', 2.4], ['冷通道', 5.0], ['熱通道', 7.2]].map(([t, y]) => `<text class="aisle" x="${12.6 * S}" y="${y * S}">${t}</text>`).join('')
    : '';
  return `<div class="bar">
      <span class="seg">${FLOORS.map((f) => `<button class="${floor.id === f.id ? 'on' : ''}" data-sel="${f.id}">${f.name}</button>`).join('')}</span>
      <span class="seg">${[['status', '狀態'], ['heat', '進風溫度']].map(([k, t]) => `<button class="${state.color === k ? 'on' : ''}" data-color="${k}">${t}</button>`).join('')}</span>
      <span class="muted">${room.name} · ${w}×${h} m</span>
      ${state.color === 'heat' ? '<span class="heatbar"><em>18°</em><i></i><em>29°</em></span>' : ''}
    </div>
    <svg class="plan" viewBox="-10 -24 ${w * S + 20} ${h * S + 34}">
      <rect class="room" x="0" y="0" width="${w * S}" height="${h * S}"/>${aisles}
      ${items.filter((e) => e.type !== 'tempSensor').map(shape).join('')}${items.filter((e) => e.type === 'tempSensor').map(shape).join('')}
    </svg>`;
}

// 機櫃正視（整排）
const U = 15;
function viewRack() {
  const row = M.rowOf(state.sel) ?? M.get('ROW-A');
  const selRack = M.ancestors(state.sel).find(M.isRack)?.id;
  const sensorAt = { inTop: 36, inMid: 22, inBot: 6, outTop: 36 };
  const rack = (r) => {
    const devs = r.children.map(M.get);
    const chip = (k) => { const p = M.pt(r.id, k); return `<div class="rs" style="top:${(42 - sensorAt[k]) * U}px" title="${p.name}">${pv(p)}</div>`; };
    return `<div class="rk ${selRack === r.id ? 'sel' : ''}">
      <div class="rk-h" data-sel="${r.id}">${dot(M.status(r.id))}<b>${r.name}</b><span>${pv(M.pt(r.id, 'power'))} kW</span></div>
      <div class="rk-wrap">
        <div class="rk-side in">${['inTop', 'inMid', 'inBot'].map(chip).join('')}</div>
        <div class="rk-body" style="height:${42 * U}px" data-sel="${r.id}">
          ${devs.map((d) => {
            const s = M.displayStatus(d.id);
            const pin = M.pt(d.id, 'inlet');
            const pout = M.pt(d.id, 'outlet');
            return `<div class="dv t-${d.type} st-${s} ${state.sel === d.id ? 'sel' : ''} ${d.h === 1 ? 'one' : ''}" data-sel="${d.id}"
              style="top:${(42 - (d.u + d.h - 1)) * U}px;height:${d.h * U - 1}px">
              <span class="dv-n">${d.name.split('-')[1]}</span>
              <span class="dv-t">${pin ? pv(pin) : ''}${pin ? `<i>→</i>${pout ? pv(pout) : '<b class="pv na">n/a</b>'}` : ''}</span></div>`;
          }).join('')}
        </div>
        <div class="rk-side out">${chip('outTop')}</div>
      </div></div>`;
  };
  return `<div class="bar">
      <span class="seg">${ROWS.map((r) => `<button class="${row.id === r.id ? 'on' : ''}" data-sel="${r.id}">${r.name}</button>`).join('')}</span>
      <span class="muted">左側＝前門進風感測器、右側＝後門出風；設備上的數字是「進風 → 出風」</span>
      <span class="types">${['server', 'gpuServer', 'storage', 'switch', 'patch'].map((t) => `<span><i class="sw t-${t}"></i>${TYPES[t].name}</span>`).join('')}</span>
    </div>
    <div class="rack-row">${row.children.map((id) => rack(M.get(id))).join('')}</div>`;
}

// 點位清單
function viewPoints() {
  const { kind, status: st, q } = state.filter;
  const list = M.scopePoints(state.sel).filter((p) => {
    const e = M.get(p.equip);
    return (!kind || p.kind === kind) && (!st || M.pointStatus(p) === st) && (!q || `${e.name} ${p.name}`.toLowerCase().includes(q.toLowerCase()));
  });
  const opt = (obj, cur) => Object.entries(obj).map(([k, t]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${t}</option>`).join('');
  return `<div class="bar">
      <span>範圍：<b>${M.ancestors(state.sel).map((a) => a.name).join(' › ')}</b></span>
      <select data-filter="kind"><option value="">全部種類</option>${opt(M.KIND_NAME, kind)}</select>
      <select data-filter="status"><option value="">全部狀態</option>${opt({ crit: '嚴重', warn: '警告', offline: '失聯', ok: '正常' }, st)}</select>
      <input data-filter="q" placeholder="搜尋設備或點位" value="${q}">
      <span class="muted">${list.length} 個點位</span>
    </div>
    <table class="grid pts"><thead><tr><th></th><th>設備</th><th>類型</th><th>點位</th><th>角色</th><th class="r">值</th><th>單位</th><th>來源</th></tr></thead><tbody>
      ${list.slice(0, 400).map((p) => {
        const e = M.get(p.equip);
        return `<tr data-sel="${e.id}" data-point="${p.id}" class="${state.point === p.id ? 'sel' : ''}">
          <td>${dot(M.pointStatus(p))}</td><td>${e.name}</td><td class="muted">${M.typeOf(e).name}</td><td>${p.name}</td>
          <td>${p.role ? `<span class="tag">${M.ROLE_NAME[p.role]}</span>` : ''}</td><td class="r">${pv(p)}</td><td class="muted">${p.unit ?? ''}</td>
          <td class="muted mono">${p.source}</td></tr>`;
      }).join('')}
    </tbody></table>${list.length > 400 ? '<p class="muted">只顯示前 400 筆</p>' : ''}`;
}

// ---------------- 詳情面板 ----------------
function trend(p) {
  if (p.kind === 'state') return `<p class="muted">狀態點位：目前「${M.fmt(p)}」，可選值 ${p.states.join(' / ')}</p>`;
  const W = 300, H = 110;
  const hs = p.history;
  const lines = [p.warn, p.crit].flatMap((r) => r ?? []).filter((v) => v != null);
  let lo = Math.min(...hs), hi = Math.max(...hs);
  const near = lines.filter((v) => v > lo - (hi - lo) * 2 - 1 && v < hi + (hi - lo) * 2 + 1);
  lo = Math.min(lo, ...near); hi = Math.max(hi, ...near);
  const pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad;
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const x = (i) => (i / (hs.length - 1)) * W;
  const avg = hs.reduce((a, b) => a + b, 0) / hs.length;
  const th = (r, cls) => (r ?? []).filter((v) => v != null && v >= lo && v <= hi).map((v) => `<line class="${cls}" x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text class="${cls}" x="${W - 2}" y="${y(v) - 3}" text-anchor="end">${v}</text>`).join('');
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      ${th(p.warn, 'th-warn')}${th(p.crit, 'th-crit')}
      <polyline points="${hs.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
      <circle cx="${W}" cy="${y(hs.at(-1))}" r="3"/></svg>
    <div class="trend-x muted"><span>24 小時前</span><span>最低 ${Math.min(...hs).toFixed(1)} · 平均 ${avg.toFixed(1)} · 最高 ${Math.max(...hs).toFixed(1)}</span><span>現在</span></div>`;
}

function pointDetail(p) {
  const t = M.thresholdText(p);
  const age = Math.round((Date.now() - p.lastSeen) / 60000);
  return `<div class="pd">
      <div class="pd-h">${p.name}<span>${pv(p)} ${p.unit ?? ''}</span></div>
      ${p.offline ? `<div class="warnbox">點位失聯：最後回報 ${new Date(p.lastSeen).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })}（${age} 分鐘前），不顯示舊值</div>` : `<div id="trend">${trend(p)}</div>`}
      <table class="kv">
        <tr><td>點位 ID</td><td class="mono">${p.id}</td></tr>
        <tr><td>種類 / 角色</td><td>${M.KIND_NAME[p.kind]}${p.role ? ` / ${M.ROLE_NAME[p.role]}` : ''}</td></tr>
        <tr><td>警告門檻</td><td>${t.warn}</td></tr><tr><td>嚴重門檻</td><td>${t.crit}</td></tr>
        <tr><td>來源</td><td class="mono">${p.source}</td></tr>
        <tr><td>定義來源</td><td>${ORIGIN[p.origin]}${p.origin === 'template' ? `（${M.typeOf(M.get(p.equip)).name}）` : ''}</td></tr>
      </table></div>`;
}

function linkChips(list, dir) {
  if (!list.length) return '';
  return `<div class="rel"><span class="muted">${dir}</span>${list.map(({ id, medium }) =>
    `<button class="chip" data-sel="${id}">${dot(M.displayStatus(id))}${M.get(id).name}<em>${MEDIUM[medium]}</em></button>`).join('')}</div>`;
}

function renderDetail() {
  const el = $('#detail');
  const scroll = el.scrollTop;
  const e = M.get(state.sel);
  const s = M.displayStatus(e.id);
  let html = `<div class="dh"><div><h2>${e.name}</h2><div class="muted">${typeName(e)}</div></div>${badge(s)}</div>
    <div class="dcrumb">${M.ancestors(e.id).slice(0, -1).map((a) => `<a data-sel="${a.id}">${a.name}</a>`).join(' › ')}</div>`;

  if (e.kind === 'equip') {
    const pts = M.ptsOf(e.id);
    html += `<h4>屬性</h4><table class="kv">${Object.entries(e.props).map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;
    html += `<h4>點位 <span class="muted">${pts.length} 個 · 點一下看趨勢</span></h4>
      <div class="plist">${pts.map((p) => `<div class="pr ${state.point === p.id ? 'sel' : ''}" data-point="${p.id}" data-sel="${e.id}">
          ${dot(M.pointStatus(p))}<span class="pr-n">${p.name}${p.origin !== 'template' ? `<span class="tag o-${p.origin}">${ORIGIN[p.origin]}</span>` : ''}</span>
          <span class="pr-v">${pv(p)} <em>${p.unit ?? ''}</em></span></div>`).join('')}
        ${e.removedPoints.map((t) => `<div class="pr removed"><i class="dot"></i><span class="pr-n">${t.name}<span class="tag">範本有、此設備不提供</span></span><span class="pr-v">—</span></div>`).join('')}
        ${!pts.length && !e.removedPoints.length ? '<p class="muted">此類型沒有點位（被動設備）</p>' : ''}
      </div>`;
    if (state.point) html += pointDetail(M.points.get(state.point));
    const up = M.upstream(e.id), down = M.downstream(e.id);
    if (up.length || down.length) html += `<h4>系統關聯${M.rowOf(e.id) ? ` <span class="muted">（依所在${M.rowOf(e.id).name}）</span>` : ''}</h4>${linkChips(up, '上游')}${linkChips(down, '下游')}`;
    if (e.children.length) {
      html += `<h4>機櫃內設備 <span class="muted">${e.children.length} 台</span></h4><div class="clist">${e.children.map(M.get).map((d) =>
        `<div class="cr" data-sel="${d.id}">${dot(M.displayStatus(d.id))}<span>${d.name}</span><span class="muted">${M.typeOf(d).name} · ${d.props['U 位置']}</span></div>`).join('')}</div>`;
    }
  } else {
    const all = M.descendants(e.id).filter((d) => d.kind === 'equip');
    const counts = { crit: 0, warn: 0, offline: 0, ok: 0 };
    for (const d of all) counts[M.status(d.id)]++;
    html += `<div class="counts">${Object.entries(counts).map(([k, n]) => `<div class="st-${k}"><b>${n}</b><span>${M.STATUS_NAME[k]}</span></div>`).join('')}</div>
      <p class="muted">共 ${all.length} 台設備、${M.scopePoints(e.id).length} 個點位</p>`;
    if (e.kind === 'row') html += linkChips(M.upstream(e.id), '上游');
    html += `<h4>子項目</h4><div class="clist">${e.children.map(M.get).map((c) =>
      `<div class="cr" data-sel="${c.id}">${dot(M.displayStatus(c.id))}<span>${c.name}</span><span class="muted">${typeName(c)}</span></div>`).join('')}</div>`;
    const al = M.alarms(e.id);
    if (al.length) html += `<h4>範圍內告警 <span class="muted">${al.length}</span></h4><div class="clist">${al.map(({ p, s: as }) =>
      `<div class="cr" data-sel="${p.equip}" data-point="${p.id}">${dot(as)}<span>${M.get(p.equip).name}</span><span class="muted">${p.name} · ${M.alarmText(p)}</span></div>`).join('')}</div>`;
  }
  el.innerHTML = html;
  el.scrollTop = scroll;
}

function render() {
  renderTop();
  renderTree();
  renderTabs();
  renderView();
  renderDetail();
}

// ---------------- 事件 ----------------
document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-toggle],[data-ack],[data-view],[data-treetab],[data-color],[data-goto-alarms],[data-sel]');
  if (!t) return;
  const d = t.dataset;
  if (d.toggle) { state.open.has(d.toggle) ? state.open.delete(d.toggle) : state.open.add(d.toggle); renderTree(); return; }
  if (d.ack) { state.ack.add(d.ack); render(); return; }
  if (d.view) { state.view = d.view; render(); return; }
  if (d.treetab) { state.treeTab = d.treetab; renderTree(); return; }
  if (d.color) { state.color = d.color; renderView(); return; }
  if ('gotoAlarms' in d) { state.sel = 'site'; state.view = 'overview'; render(); return; }
  if (d.sel) {
    const point = t.closest('[data-point]')?.dataset.point ?? null;
    const inPointsList = state.view === 'points' && t.closest('#view');
    select(d.sel, { point: point && state.point === point && t.closest('#detail') ? null : point, keepView: !!inPointsList || (point && t.closest('#detail')) });
  }
});
document.addEventListener('input', (ev) => {
  const k = ev.target.dataset?.filter;
  if (!k) return;
  state.filter[k] = ev.target.value;
  const caret = ev.target.selectionStart;
  renderView();
  if (k === 'q') { const inp = $('[data-filter="q"]'); inp.focus(); inp.setSelectionRange(caret, caret); }
});

// 側欄寬度可拖曳，記在瀏覽器裡
const TREE_W = [200, 520];
try { const w = +localStorage.getItem('eq-tree-w'); if (w) document.body.style.setProperty('--tree-w', `${w}px`); } catch {}
$('#tree-resize').addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  document.body.classList.add('resizing');
  const move = (e) => {
    const w = Math.min(TREE_W[1], Math.max(TREE_W[0], e.clientX));
    document.body.style.setProperty('--tree-w', `${w}px`);
  };
  const up = (e) => {
    document.body.classList.remove('resizing');
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    try { localStorage.setItem('eq-tree-w', Math.min(TREE_W[1], Math.max(TREE_W[0], e.clientX))); } catch {}
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
});
$('#tree-resize').addEventListener('dblclick', () => {
  document.body.style.removeProperty('--tree-w');
  try { localStorage.removeItem('eq-tree-w'); } catch {}
});

// 模擬即時值：只更新數字與狀態，不重繪整個畫面
setInterval(() => {
  M.tick();
  for (const el of document.querySelectorAll('[data-pv]')) {
    const p = M.points.get(el.dataset.pv);
    el.textContent = M.fmt(p);
    el.dataset.st = M.pointStatus(p);
  }
  const tr = $('#trend');
  if (tr && state.point) tr.innerHTML = trend(M.points.get(state.point));
  $('#clock').textContent = new Date().toLocaleTimeString('zh-TW', { hour12: false });
}, 2000);

render();
