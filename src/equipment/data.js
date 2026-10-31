// 設備管理介面原型用的寫死資料。
// 重點在結構：設備「類型」定義預設點位（範本），設備「實例」只寫位置與差異
// （addPoints / removePoints / pointOverrides / offline）。sim 只是模擬讀值的種子，不屬於設計。

export const SITE = { id: 'demo', name: '示範機房' };

export const CATEGORIES = {
  cw: '冷卻水系統',
  chw: '冰水系統',
  air: '空調',
  env: '環境監測',
  rack: '機櫃',
  it: 'IT 設備',
};

const T_IN = { kind: 'temp', role: 'inlet', unit: '°C', warn: [18, 27], crit: [15, 32] }; // ASHRAE A1 建議進風範圍
const T_OUT = { kind: 'temp', role: 'outlet', unit: '°C', warn: [null, 40], crit: [null, 45] };
const state = (labels = ['停止', '運轉', '故障']) => ({
  key: 'state', name: '運轉狀態', kind: 'state', states: labels, alarmStates: { 2: 'crit' }, base: 1, jitter: 0,
});

export const TYPES = {
  coolingTower: {
    name: '冷卻水塔', category: 'cw', protocol: 'BACnet', keyPoints: ['cwOut', 'fan'],
    points: [
      { key: 'cwIn', name: '冷卻水進水溫度', kind: 'temp', role: 'return', unit: '°C', base: 36.4, warn: [null, 38], crit: [null, 40] },
      { key: 'cwOut', name: '冷卻水出水溫度', kind: 'temp', role: 'supply', unit: '°C', base: 31.6, warn: [null, 33], crit: [null, 35] },
      { key: 'fan', name: '風扇轉速', kind: 'percent', unit: '%', base: 62 },
      { key: 'basin', name: '水盤液位', kind: 'percent', unit: '%', base: 78, warn: [40, null], crit: [25, null] },
      state(),
    ],
  },
  chiller: {
    name: '冰水主機', category: 'chw', protocol: 'BACnet', keyPoints: ['chws', 'load'],
    points: [
      { key: 'chws', name: '冰水出水溫度', kind: 'temp', role: 'supply', unit: '°C', base: 7.1, warn: [5, 9], crit: [4, 11] },
      { key: 'chwr', name: '冰水回水溫度', kind: 'temp', role: 'return', unit: '°C', base: 12.4, warn: [null, 15], crit: [null, 17] },
      { key: 'cwIn', name: '冷卻水進水溫度', kind: 'temp', role: 'supply', unit: '°C', base: 31.8, warn: [null, 34] },
      { key: 'cwOut', name: '冷卻水出水溫度', kind: 'temp', role: 'return', unit: '°C', base: 36.3, warn: [null, 39] },
      { key: 'load', name: '負載率', kind: 'percent', unit: '%', base: 46, warn: [null, 90] },
      { key: 'power', name: '耗電', kind: 'power', unit: 'kW', base: 28 },
      state(['待機', '運轉', '故障']),
    ],
  },
  pump: {
    name: '水泵', category: 'chw', protocol: 'BACnet', keyPoints: ['pOut', 'freq'],
    points: [
      { key: 'pOut', name: '出口壓力', kind: 'pressure', unit: 'bar', base: 3.2, warn: [2.5, 4.5], crit: [2, 5] },
      { key: 'freq', name: '變頻器頻率', kind: 'freq', unit: 'Hz', base: 45 },
      { key: 'current', name: '電流', kind: 'current', unit: 'A', base: 38, warn: [null, 55] },
      state(['待機', '運轉', '故障']),
    ],
  },
  boosterPump: {
    name: '水壓馬達', category: 'cw', protocol: 'Modbus', keyPoints: ['pOut', 'pSet'],
    points: [
      { key: 'pOut', name: '出口壓力', kind: 'pressure', unit: 'bar', base: 4.6, warn: [4, 6], crit: [3.5, 6.5] },
      { key: 'pSet', name: '設定壓力', kind: 'pressure', unit: 'bar', base: 4.8, jitter: 0 },
      state(),
    ],
  },
  crah: {
    name: '機房空調 CRAH', category: 'air', protocol: 'BACnet', keyPoints: ['supply', 'fan'],
    points: [
      { key: 'supply', name: '送風溫度', kind: 'temp', role: 'supply', unit: '°C', base: 18.2, warn: [null, 21], crit: [null, 24] },
      { key: 'return', name: '回風溫度', kind: 'temp', role: 'return', unit: '°C', base: 31.5, warn: [null, 36] },
      { key: 'fan', name: '風扇轉速', kind: 'percent', unit: '%', base: 70 },
      { key: 'valve', name: '冰水閥開度', kind: 'percent', unit: '%', base: 55 },
      state(),
    ],
  },
  tempSensor: {
    name: '溫濕度偵測器', category: 'env', protocol: 'Modbus', keyPoints: ['temp', 'hum'],
    points: [
      { key: 'temp', name: '溫度', kind: 'temp', unit: '°C', base: 22.5, warn: [18, 27], crit: [15, 32] },
      { key: 'hum', name: '相對濕度', kind: 'humidity', unit: '%RH', base: 46, warn: [20, 60], crit: [10, 70] },
    ],
  },
  rack: {
    name: '機櫃', category: 'rack', protocol: 'SNMP', keyPoints: ['inTop', 'power'],
    points: [
      { ...T_IN, key: 'inTop', name: '前門上方溫度', base: 23.6 },
      { ...T_IN, key: 'inMid', name: '前門中段溫度', base: 22.6 },
      { ...T_IN, key: 'inBot', name: '前門下方溫度', base: 21.6 },
      { ...T_OUT, key: 'outTop', name: '後門上方溫度', base: 35 },
      { key: 'power', name: '機櫃功率', kind: 'power', unit: 'kW', base: 3.5, warn: [null, 4.8], crit: [null, 6] },
    ],
  },
  server: {
    name: '伺服器', category: 'it', protocol: 'Redfish', keyPoints: ['inlet', 'outlet'],
    points: [
      { ...T_IN, key: 'inlet', name: '進風溫度' },
      { ...T_OUT, key: 'outlet', name: '出風溫度' },
      { key: 'power', name: '功耗', kind: 'power', unit: 'W', base: 450 },
    ],
  },
  gpuServer: {
    name: 'GPU 伺服器', category: 'it', protocol: 'Redfish', keyPoints: ['inlet', 'outlet'],
    points: [
      { ...T_IN, key: 'inlet', name: '進風溫度' },
      { ...T_OUT, key: 'outlet', name: '出風溫度', warn: [null, 45], crit: [null, 50] },
      { key: 'power', name: '功耗', kind: 'power', unit: 'W', base: 2900 },
      { key: 'gpu', name: 'GPU 最高溫度', kind: 'temp', unit: '°C', base: 71, warn: [null, 80], crit: [null, 85] },
    ],
  },
  storage: {
    name: '儲存設備', category: 'it', protocol: 'SNMP', keyPoints: ['inlet', 'outlet'],
    points: [
      { ...T_IN, key: 'inlet', name: '進風溫度' },
      { ...T_OUT, key: 'outlet', name: '出風溫度' },
      { key: 'power', name: '功耗', kind: 'power', unit: 'W', base: 650 },
      { key: 'disk', name: '硬碟最高溫度', kind: 'temp', unit: '°C', base: 38, warn: [null, 50], crit: [null, 55] },
    ],
  },
  switch: {
    name: '網路交換器', category: 'it', protocol: 'SNMP', keyPoints: ['inlet', 'outlet'],
    points: [
      { ...T_IN, key: 'inlet', name: '進風溫度' },
      { ...T_OUT, key: 'outlet', name: '出風溫度' },
    ],
  },
  patch: { name: '配線架', category: 'it', protocol: null, keyPoints: [], points: [] },
};

// 樓層由上到下排列，跟系統圖的分層一致。plan 是平面圖尺寸（公尺）
export const FLOORS = [
  { id: 'RF', name: '頂樓', rooms: [{ id: 'RF-roof', name: '屋頂設備區', plan: { w: 34, h: 16 } }] },
  { id: '2F', name: '2F', rooms: [{ id: '2F-A', name: '機房 A', plan: { w: 16, h: 10 } }] },
  { id: 'B3', name: 'B3', rooms: [{ id: 'B3-M', name: '冰水機房', plan: { w: 30, h: 18 } }] },
];

export const ROWS = [
  { id: 'ROW-A', name: 'A 排', room: '2F-A' },
  { id: 'ROW-B', name: 'B 排', room: '2F-A' },
];

// pos: [x, y, w, h]（公尺，房間左上角為原點）
const FACILITY = [
  { id: 'CT-1', type: 'coolingTower', room: 'RF-roof', pos: [3, 3, 9, 9], props: { 型號: 'CT-500S', 容量: '500 RT', 安裝日期: '2021-04' } },
  { id: 'CT-2', type: 'coolingTower', room: 'RF-roof', pos: [15, 3, 9, 9], props: { 型號: 'CT-500S', 容量: '500 RT', 安裝日期: '2021-04' },
    sim: { cwIn: 36.9, cwOut: 32.1, fan: 68 } },

  { id: 'CH-1', type: 'chiller', room: 'B3-M', pos: [2, 2, 9, 4], props: { 型號: 'WC-350', 容量: '350 RT', 冷媒: 'R-134a' } },
  { id: 'CH-2', type: 'chiller', room: 'B3-M', pos: [2, 9, 9, 4], props: { 型號: 'WC-350', 容量: '350 RT', 冷媒: 'R-134a', 備註: '備援機，輪替運轉' },
    sim: { state: 0, chws: 14.2, chwr: 14.6, cwIn: 27.5, cwOut: 27.8, load: 0, power: 0 } },
  { id: 'CWP-1', type: 'pump', category: 'cw', room: 'B3-M', pos: [14, 2, 2.5, 2.5], props: { 用途: '冷卻水泵', 馬力: '30 HP' } },
  { id: 'CWP-2', type: 'pump', category: 'cw', room: 'B3-M', pos: [14, 9, 2.5, 2.5], props: { 用途: '冷卻水泵', 馬力: '30 HP' },
    sim: { state: 0, pOut: 0.4, freq: 0, current: 0 } },
  { id: 'CHWP-1', type: 'pump', room: 'B3-M', pos: [19, 2, 2.5, 2.5], props: { 用途: '冰水泵', 馬力: '25 HP' }, sim: { pOut: 3.6, freq: 42, current: 31 } },
  { id: 'CHWP-2', type: 'pump', room: 'B3-M', pos: [19, 9, 2.5, 2.5], props: { 用途: '冰水泵', 馬力: '25 HP' },
    sim: { state: 0, pOut: 0.5, freq: 0, current: 0 } },
  { id: 'BP-1', type: 'boosterPump', room: 'B3-M', pos: [25, 13, 3, 2.5], props: { 用途: '冷卻水塔補水加壓', 馬力: '5 HP' },
    sim: { pOut: 3.85 } },

  { id: 'CRAH-1', type: 'crah', room: '2F-A', pos: [0.3, 1.2, 1, 2.6], props: { 型號: 'CW-60', 額定冷量: '60 kW' } },
  { id: 'CRAH-2', type: 'crah', room: '2F-A', pos: [0.3, 6.2, 1, 2.6], props: { 型號: 'CW-60', 額定冷量: '60 kW' }, sim: { supply: 18.6, return: 32.4, fan: 76, valve: 63 } },

  // 冷通道 TH-01~04、熱通道 TH-05/06（熱通道的門檻是實例覆寫）
  ...[3.8, 6.2, 8.6, 11].map((x, i) => ({
    id: `TH-0${i + 1}`, type: 'tempSensor', room: '2F-A', pos: [x, 4.8, 0.4, 0.4], props: { 安裝位置: '冷通道，離地 1.5 m' },
    sim: { temp: 22.1 + i * 0.5, hum: i === 2 ? 61.5 : 45 + i },
    offline: i === 3 ? ['temp', 'hum'] : undefined,
  })),
  ...[5, 9.8].map((x, i) => ({
    id: `TH-0${i + 5}`, type: 'tempSensor', room: '2F-A', pos: [x, i === 0 ? 2.2 : 7.4, 0.4, 0.4], props: { 安裝位置: '熱通道，離地 1.8 m' },
    sim: { temp: 33.5 + i * 1.6, hum: 31 },
    pointOverrides: { temp: { warn: [null, 40], crit: [null, 45] } },
  })),
];

// ---- 機櫃與 IT 設備（依配置範本產生，再套用個別差異） ----

// [底部 U, 高度 U, 類型, 名稱後綴]
const PATTERNS = {
  network: [[42, 1, 'patch'], [41, 1, 'patch'], [39, 2, 'switch', 'CORE1'], [37, 2, 'switch', 'CORE2'], [35, 1, 'switch', 'AGG1'], [34, 1, 'switch', 'AGG2'], [33, 1, 'patch']],
  compute: [[42, 1, 'switch', 'TOR'], [41, 1, 'patch'], [37, 2, 'server'], [35, 2, 'server'], [33, 2, 'server'], [31, 2, 'server'], [29, 2, 'server'], [27, 2, 'server'], [22, 1, 'server'], [21, 1, 'server']],
  gpu: [[42, 1, 'switch', 'TOR'], [36, 4, 'gpuServer'], [32, 4, 'gpuServer'], [28, 4, 'gpuServer'], [24, 2, 'server']],
  storage: [[42, 1, 'switch', 'TOR'], [36, 4, 'storage'], [32, 4, 'storage'], [28, 2, 'server'], [26, 2, 'server']],
};
const RACK_LAYOUT = {
  'ROW-A': ['network', 'compute', 'compute', 'compute', 'gpu', 'compute', 'storage', 'compute'],
  'ROW-B': ['network', 'storage', 'compute', 'compute', 'compute', 'compute', 'compute', 'gpu'],
};
const PREFIX = { server: 'SRV', gpuServer: 'GPU', storage: 'STO', switch: 'SW', patch: 'PP' };
const MODEL = { server: 'R760', gpuServer: 'XE9680', storage: 'ME5024', switch: 'S5248', patch: 'Cat6A 24P' };
const OUT_RISE = { server: 11, gpuServer: 17, storage: 9, switch: 6 };

// 個別差異：這幾台就是「同類型但點位不一樣」的例子
const DEVICE_OVERRIDES = {
  'A05-U36': { sim: { gpu: 87.4, outlet: 47.2 } },
  'B06-U33': { removePoints: ['outlet'], note: '此型號 BMC 不提供出風溫度' },
  'B03-U42': { sim: { inlet: 27.6 } },
  'A07-U36': { addPoints: [{ key: 'ctrlTemp', name: '控制器溫度', kind: 'temp', unit: '°C', base: 48, warn: [null, 60] }], note: '雙控制器機型，多一個控制器溫度點位' },
  'B08-U28': { pointOverrides: { gpu: { warn: [null, 78], crit: [null, 83] } }, sim: { gpu: 74 }, note: '散熱模組較舊，GPU 門檻調低' },
};
const RACK_OVERRIDES = {
  'A05': { sim: { inTop: 27.8 } },
};

const rnd = (s) => { let x = 7; for (const c of s) x = (x * 31 + c.charCodeAt(0)) | 0; return (Math.abs(x) % 1000) / 1000; };
const r1 = (v) => Math.round(v * 10) / 10;

function makeRacks() {
  const out = [];
  for (const [rowId, layout] of Object.entries(RACK_LAYOUT)) {
    const letter = rowId.slice(-1);
    const y = letter === 'A' ? 3 : 5.4;
    layout.forEach((pattern, i) => {
      const rackId = `${letter}0${i + 1}`;
      const endBonus = i === layout.length - 1 ? 1 : 0; // 排尾回風較差，進風偏高
      const count = {};
      let watts = 0;
      const devices = PATTERNS[pattern].map(([u, h, type, suffix]) => {
        count[type] = (count[type] ?? 0) + 1;
        const id = `${rackId}-U${u}`;
        const inlet = r1(21.2 + (u / 42) * 2.6 + endBonus + rnd(id) * 0.8);
        const power = type === 'gpuServer' ? 2700 + rnd(id) * 500 : type === 'storage' ? 650 : type === 'server' ? 380 + rnd(id) * 140 : type === 'switch' ? 160 : 0;
        watts += power;
        const ov = DEVICE_OVERRIDES[id] ?? {};
        return {
          id, type, parent: rackId, u, h,
          name: `${rackId}-${suffix ?? PREFIX[type] + String(count[type]).padStart(2, '0')}`,
          props: { 型號: MODEL[type], 'U 位置': h > 1 ? `U${u}–U${u + h - 1}` : `U${u}`, ...(ov.note ? { 備註: ov.note } : {}) },
          ...ov,
          sim: { inlet, outlet: r1(inlet + OUT_RISE[type] + rnd(id + 'o') * 1.5), power: Math.round(power), ...ov.sim },
        };
      });
      const rated = pattern === 'gpu' ? 15 : 6;
      const top = Math.max(...devices.filter((d) => d.u >= 28).map((d) => d.sim.inlet ?? 0));
      out.push({
        id: rackId, type: 'rack', parent: rowId, pos: [3 + i * 0.6, y, 0.6, 1.2],
        props: { 規格: '42U 600×1200', 額定功率: `${rated} kW`, 配置: pattern },
        pointOverrides: { power: { warn: [null, rated * 0.8], crit: [null, rated] } },
        ...RACK_OVERRIDES[rackId],
        sim: {
          inTop: r1(top + 0.3), inMid: r1(22.4 + endBonus + rnd(rackId) * 0.6), inBot: r1(21.4 + endBonus + rnd(rackId + 'b') * 0.5),
          outTop: r1(top + (pattern === 'gpu' ? 15 : 11)), power: r1((watts / 1000) * 1.04),
          ...RACK_OVERRIDES[rackId]?.sim,
        },
      });
      out.push(...devices);
    });
  }
  return out;
}

export const EQUIPMENT = [...FACILITY, ...makeRacks()];

// 系統拓樸（流向）。medium：cw 冷卻水、chw 冰水、water 補水、air 送風
export const LINKS = [
  { from: 'CT-1', to: 'CWP-1', medium: 'cw' },
  { from: 'CWP-1', to: 'CH-1', medium: 'cw' },
  { from: 'CT-2', to: 'CWP-2', medium: 'cw', via: [[330, 505], [60, 505], [60, 570]] },
  { from: 'CWP-2', to: 'CH-2', medium: 'cw' },
  { from: 'CH-1', to: 'CHWP-1', medium: 'chw' },
  { from: 'CH-2', to: 'CHWP-2', medium: 'chw' },
  { from: 'CHWP-1', to: 'CRAH-1', medium: 'chw', via: [[590, 215]] },
  { from: 'CHWP-2', to: 'CRAH-2', medium: 'chw', via: [[790, 570], [790, 215]] },
  { from: 'CRAH-1', to: 'ROW-A', medium: 'air' },
  { from: 'CRAH-2', to: 'ROW-B', medium: 'air' },
  { from: 'BP-1', to: 'CT-1', medium: 'water', via: [[1050, 505], [1050, 28], [130, 28]] },
  { from: 'BP-1', to: 'CT-2', medium: 'water', via: [[1050, 505], [1050, 28], [330, 28]] },
];

// 系統圖節點座標（viewBox 1100×640）。實務上這張圖多半是人工繪製的圖控畫面
export const SYSTEM_LAYOUT = {
  bands: [{ floor: 'RF', y: 0, h: 150 }, { floor: '2F', y: 150, h: 210 }, { floor: 'B3', y: 360, h: 280 }],
  nodes: {
    'CT-1': [130, 80], 'CT-2': [330, 80],
    'CRAH-1': [680, 215], 'CRAH-2': [900, 215], 'ROW-A': [680, 300], 'ROW-B': [900, 300],
    'CWP-1': [130, 440], 'CH-1': [360, 440], 'CHWP-1': [590, 440],
    'CWP-2': [130, 570], 'CH-2': [360, 570], 'CHWP-2': [590, 570],
    'BP-1': [930, 505],
  },
};
