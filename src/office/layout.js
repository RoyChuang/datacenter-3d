// 辦公室格局：全部單位為公尺，由手機影片反推（17 張影格的控制點一起解出相機位置與尺寸，
// 再用天花板燈具 1.2 × 0.6 m 校正比例）。
// 座標：x 沿房間長向（0 = 入口端第一道隔板，往會議室方向為正），z 由窗側（負）往出口門側（正），y 向上。

export const PITCH = 1.63; // 相鄰兩排隔板的距離
export const DEPTH = 1.4; // 隔板從中脊到走道的長度
export const WING = 0.7; // 走道側的側片長度
export const PANEL_H = 1.12; // 隔板高
export const DESK_H = 0.75;
export const CEILING = 2.53;
export const TILE = 0.605; // 天花板格

export const ROOM = {
  far: 16.4, // 會議室那端的牆
  window: -3.07, // 窗側牆
  door: 6.51, // 出口門側牆
  // 入口端再過去的另一區，影片只拍到遠景：排數與家具為推估
  annexFar: -10.5,
  annexWindow: -3.85,
};

// 會議室：側牆 z = side，隔牆 x = wall
export const MEETING = { wall: 12.6, side: 2.7, door: [13.09, 13.8], glass: [14.31, 15.47], glassY: [0.99, 2.14], doorH: 2.15 };
export const MEETING_ANNEX = { wall: -6.9, side: 2.7, door: [-7.85, -7.1], glass: [-9.24, -8.17], glassY: [0.99, 2.14], doorH: 2.15 };

export const COLUMNS = [
  { x: [7.8, 8.55], z: [2.71, 3.62] },
  { x: [-1.28, -0.47], z: [2.71, 3.62] },
];
export const PIERS = [
  { x: [-1.34, -0.42], z: [-3.85, -2.45] },
  { x: [7.65, 8.6], z: [-3.07, -2.42] },
  { x: [15.75, 16.4], z: [-3.07, -2.5] },
];

// 天花板燈具：每 4 格一列；lit = 影片中亮著的
export const LIGHT_ROWS = [-9.56, -7.14, -4.72, -2.3, 0.12, 2.55, 4.97, 7.39, 9.81, 12.23, 14.65];
export const LIT_ROWS = [12.23, -7.14];

// 工位物品。每個工位的區域座標：u 從背後隔板往開口方向，v 從中脊往走道；rot 0 = 正面朝 +u（朝使用者）。
// [種類, u, v, 旋轉, 參數]
const D = 1.57; // rot：朝走道
const row = (chair, items = [], extra = {}) => ({ chair, items, ...extra });

export const AISLE_SEATS = [
  row('leather', [], { basket: true, drawer: 'white' }),
  row('leather', [
    ['monitor', 0.2, 1.02, 0.12, { screen: 'wallpaper', w: 0.68 }], ['monitor', 0.27, 0.42, 0.25, { screen: 'desktop' }],
    ['laptop', 0.46, 0.5, 0.2, { stand: true, screen: 'closed', tilt: 0.32 }], ['keyboard', 0.59, 0.85, 0, { color: 0xe8e8e6 }], ['fan', 0.42, 1.17, 0.2],
    ['tumbler', 0.63, 1.27, 0, { color: 0xe6d3c3 }], ['mug', 0.6, 1.13, 0, { color: 0x1c1c1e }], ['headphones', 0.7, 0.38, 0, { color: 0xe4e2dc }],
    ['box', 0.72, 0.13, 0, { size: [0.12, 0.11, 0.12], color: 0xe59ab5 }], ['backpack', 0.98, 0.2, D, { color: 0x17181a }],
    ['tote', 1.24, 0.38, D, { color: 0xb08a55, handles: 0xf0ece2 }], ['tote', 1.47, 0.22, D, { color: 0x1b1b1d }],
    ['bin', 0.62, 0.42, 0, { floor: true, color: 0xd9638f, r: 0.11, h: 0.22 }], ['box', 0.34, 0.24, 0.2, { floor: true, size: [0.3, 0.24, 0.3], color: 0x9a7348, carton: true }],
  ], { drawer: 'white' }),
  row('meshHead', [
    ['monitor', 0.24, 0.46, 0.2, { screen: 'off' }], ['laptop', 0.38, 0.92, 0.35, { screen: 'off', stand: true }], ['keyboard', 0.6, 0.62, -0.2],
    ['mouse', 0.64, 0.36, 0], ['headphones', 0.82, 0.32, 0], ['tumbler', 0.5, 1.12, 0, { color: 0x141416, h: 0.27 }],
    ['kettle', 0.34, 1.27, 0], ['book', 0.62, 1.02, 0.3, { color: 0xf2f2ee }], ['purifier', 1.13, 0.18, D], ['bottles', 0.94, 0.13, 0],
    ['cloth', 1.44, 0.25, 0, { color: 0x1d1e21 }], ['box', 1.32, 0.38, 0, { size: [0.3, 0.035, 0.1], color: 0x1d9c8b }], ['figures', 0.36, 0.16, 0],
  ], { drawer: 'white', couplets: true }),
  row('leather', [
    ['monitor', 0.24, 0.5, 0.2, { screen: 'off' }], ['laptop', 0.4, 1.02, -0.15, { screen: 'off', stand: true }], ['keyboard', 0.58, 0.96, 0.1],
    ['mouse', 0.6, 0.68, 0], ['tumbler', 0.48, 0.52, 0, { color: 0xc96f43 }], ['tissue', 0.7, 0.24, 0.2, { color: 0xd9573f }],
    ['plasticBag', 0.5, 0.19, 0, { color: 0xe39ad2 }], ['fan', 0.9, 0.3, D], ['tumbler', 0.36, 1.27, 0, { color: 0x4a4248, h: 0.2 }],
    ['box', 1.1, 0.12, 0, { size: [0.3, 0.2, 0.06], color: 0x1f55c8 }], ['box', 1.12, 0.26, 0, { size: [0.17, 0.12, 0.18], color: 0xd8dde2 }],
    ['backpack', 1.36, 0.22, D, { color: 0x1a1c24 }], ['backpack', 1.49, 0.43, D, { color: 0x8a8c90, s: 0.85 }],
  ], {}),
  row('wave', [
    ['monitor', 0.22, 0.62, -0.1, { screen: 'off' }], ['laptop', 0.44, 0.94, 0.1, { screen: 'off' }], ['mouse', 0.56, 0.66, 0],
    ['tumbler', 0.36, 0.44, 0, { color: 0x17140f, h: 0.12 }], ['tissue', 0.4, 0.26, 0.3, { color: 0xe5304f }], ['fan', 0.66, 0.2, 0.6],
    ['tumbler', 0.84, 0.24, 0, { color: 0xe7a08f, open: true }], ['paperBag', 1.26, 0.112, D, { color: 0x1f5a38, print: 'marks', s: 1.05 }], ['neckPillow', 1.43, 0.35, 0.4],
    ['book', 0.42, 1.24, 0.2, { color: 0xf4f3ef }], ['floorFan', 0.72, 0.36, 0.7, { floor: true }],
  ], { umbrella: 0x18a7e6 }),
  row('lumbar', [
    ['mat', 0.45, 0.82, 0], ['monitor', 0.18, 0.955, 0.1, { screen: 'browser', w: 0.66 }], ['monitor', 0.25, 0.365, 0.28, { screen: 'code', w: 0.66 }],
    ['laptop', 0.46, 1.18, -0.25, { screen: 'off' }], ['keyboard', 0.46, 0.76, 0, { color: 0xe3ddc9 }], ['clothBag', 0.63, 0.41, 0.2, { color: 0xe6e2d8 }],
    ['fan', 0.72, 0.19, 0.7], ['tumbler', 0.66, 1.31, 0, { color: 0xeef1ea, h: 0.2 }], ['tumbler', 0.68, 1.2, 0, { color: 0xf2ede2, h: 0.12 }],
    ['laptop', 1.01, 0.28, D, { screen: 'off' }], ['cloth', 1.4, 0.26, 0, { color: 0x53555c }], ['cushion', 1.385, 0.27, 0.04],
  ], { umbrella: 0xf1e22e }),
  row('leather', [
    ['monitor', 0.18, 1.0, 0.1, { screen: 'code2', w: 0.66 }], ['monitor', 0.24, 0.4, 0.25, { screen: 'datacenter', w: 0.62 }], ['keyboard', 0.5, 0.72, 0],
    ['mouse', 0.52, 0.46, 0], ['tumbler', 0.42, 1.28, 0, { color: 0x121214, h: 0.26 }], ['laptop', 0.96, 0.28, D, { screen: 'off' }],
    ['phone', 0.76, 0.34, 0.4], ['backpack', 1.38, 0.22, D, { color: 0x1c1d22 }],
  ]),
  row('coat', [
    ['monitor', 0.24, 0.78, 0, { screen: 'off', w: 0.64 }], ['keyboard', 0.5, 0.86, 0], ['mouse', 0.52, 0.6, 0], ['laptop', 0.34, 0.28, 0.3, { screen: 'closed', stand: true }],
    ['mug', 0.56, 1.22, 0, { color: 0x131315 }], ['spray', 0.36, 1.3, 0], ['aircooler', 0.88, 0.2, 0.9], ['headphones', 0.64, 0.36, 0, { color: 0x3a1517 }],
    ['cloth', 1.34, 0.26, 0, { color: 0x18181a, s: 1.25 }], ['box', 0.72, 0.4, 0, { floor: true, size: [0.24, 0.42, 0.3], color: 0x5a3a22, carton: true }],
  ]),
  row('bigMesh', [
    ['monitor', 0.26, 0.42, 0.35, { screen: 'off', w: 0.62 }], ['laptop', 0.48, 0.9, 0.1, { screen: 'off' }], ['laptop', 0.54, 1.2, -0.2, { screen: 'wallpaper' }],
    ['mouse', 0.68, 0.36, 0], ['tumbler', 0.84, 0.24, 0, { color: 0x141416 }], ['fan', 1.09, 0.24, D, { s: 1.35 }], ['backpack', 1.42, 0.24, D, { color: 0x161719, flat: true }],
  ], { poster: true }),
  row('leather', [
    ['purifier', 0.24, 0.47, 0.4], ['tornPack', 0.17, 0.17, 0, { color: 0x2d2a74 }], ['tissue', 0.3, 0.78, 0.2, { color: 0x2f3596 }],
    ['tin', 0.74, 0.18, 0], ['cards', 0.92, 0.16, 0],
  ], { umbrella: 0x1b1c20 }),
];

export const WINDOW_SEATS = [
  row('leather', [
    ['monitor', 0.24, 0.72, 0, { screen: 'off', w: 0.66 }], ['tower', 0.32, 0.2, 0], ['snack', 0.32, 0.2, 0, { y: 0.4 }], ['box', 0.66, 0.16, 0, { size: [0.17, 0.22, 0.12], color: 0x26282b }],
    ['box', 0.68, 0.36, 0.2, { size: [0.16, 0.05, 0.16], color: 0x111214 }], ['keyboard', 0.56, 0.78, 0], ['mouse', 0.58, 1.06, 0], ['cable', 1.3, 0.2, 0],
  ], {}),
  row('leather', [['monitor', 0.24, 0.36, 0.35, { screen: 'off', w: 0.52 }], ['cable', 0.6, 0.3, 0]], { chair2: true }),
  row('leather', [
    ['monitor', 0.24, 0.5, -0.1, { screen: 'off', w: 0.64 }], ['laptop', 0.42, 0.98, 0.1, { screen: 'off', stand: true }], ['keyboard', 0.56, 0.62, 0],
    ['tumbler', 0.74, 0.22, 0, { color: 0x7aa23f, h: 0.13 }], ['snack', 0.92, 0.22, 0, { color: 0xe9e02a, s: 0.6 }], ['box', 1.0, 0.36, 0.2, { size: [0.22, 0.07, 0.1], color: 0x2b2f96 }],
    ['tumbler', 1.02, 0.15, 0, { color: 0x20352c }], ['backpack', 1.23, 0.22, D, { color: 0x3d3e42 }], ['paperBag', 1.49, 0.16, D, { color: 0xc8202c, s: 0.8 }], ['floorFan', 0.76, 0.4, 0.7, { floor: true }],
  ], { drawer: 'white' }),
  row('leather', [
    ['monitor', 0.22, 0.5, -0.1, { screen: 'off' }], ['laptop', 0.4, 0.88, -0.2, { screen: 'off' }], ['keyboard', 0.6, 0.7, 0, { color: 0x3b3d41 }], ['fan', 0.64, 1.2, 0.2, { color: 0x1a1b1d }],
    ['mug', 0.68, 0.32, 0, { color: 0xf3f3f1 }], ['figures', 0.86, 0.12, 0], ['book', 0.92, 0.3, 0.2, { color: 0xe39a4d }],
    ['tote', 1.14, 0.2, D, { color: 0x232a44 }], ['tote', 1.32, 0.39, D, { color: 0xf0bb1c }], ['backpack', 1.45, 0.2, D, { color: 0x23262d, s: 0.9 }], ['box', 1.54, 0.4, 0, { size: [0.1, 0.18, 0.16], color: 0x27b32f }],
  ], { drawer: 'white', tag: true }),
  row('leather', [
    ['monitor', 0.24, 0.92, 0.12, { screen: 'off', w: 0.64 }], ['laptop', 0.4, 0.5, 0.15, { screen: 'off' }], ['book', 0.66, 0.6, 0.2, { color: 0xf6f6f3 }], ['tumbler', 0.3, 0.2, 0, { color: 0xcfd8dc, h: 0.22 }],
    ['book', 0.5, 0.2, 0.1, { color: 0x36b0a0 }], ['headphones', 0.52, 1.24, 0], ['cloth', 1.04, 0.28, 0, { color: 0x1c1c22 }], ['purifier', 1.36, 0.19, D], ['headphones', 1.48, 0.43, D, { color: 0x2a1214 }],
    ['box', 1.5, 1.06, 0, { floor: true, size: [0.18, 0.24, 0.24], color: 0xd9cf1e }],
  ], { tag: true }),
  row('meshHead', [
    ['tower', 0.26, 0.2, 0], ['monitor', 0.2, 0.645, 0, { screen: 'off', w: 0.58 }], ['monitor', 0.31, 1.12, -0.35, { screen: 'off', w: 0.56 }], ['keyboard', 0.54, 0.76, 0.05], ['mouse', 0.6, 1.04, 0],
    ['box', 0.72, 1.16, 0.1, { size: [0.14, 0.05, 0.16], color: 0xc99548 }], ['tumbler', 0.58, 1.3, 0, { color: 0xc8ab7f, h: 0.23 }], ['figures', 0.62, 0.2, 0], ['bottles', 0.76, 0.24, 0],
    ['plasticBag', 0.92, 0.22, 0, { color: 0xe8dff0 }], ['backpack', 1.2, 0.22, D, { color: 0x7d8871, s: 0.9 }], ['cloth', 1.44, 0.24, 0, { color: 0xf0eeea, h: 0.24 }], ['box', 1.52, 0.42, 0, { size: [0.14, 0.18, 0.12], color: 0xc22a2a }],
  ], { umbrella: 0xe9ecee, redCard: true }),
  row('leather', [
    ['monitor', 0.24, 0.96, 0.12, { screen: 'off', w: 0.62 }], ['stand', 0.4, 0.42, 0], ['tumbler', 0.86, 0.2, 0, { color: 0x1b1c1f, h: 0.24 }], ['mug', 0.98, 0.3, 0, { color: 0x9ccf4a }],
    ['box', 1.06, 0.16, 0, { size: [0.14, 0.08, 0.12], color: 0xd6dde6 }], ['tumbler', 1.2, 0.12, 0, { color: 0x1b1c1f }], ['cloth', 1.22, 0.35, 0, { color: 0x17181a, s: 0.85 }], ['paperBag', 1.485, 0.17, D, { color: 0xe6bd20, s: 0.85 }],
  ]),
  row('jacket', [
    ['monitor', 0.24, 0.42, 0.2, { screen: 'off', w: 0.64 }], ['laptop', 0.42, 0.94, 0.05, { screen: 'off' }], ['mouse', 0.5, 1.16, 0], ['jar', 0.5, 1.28, 0], ['figures', 0.22, 1.2, 0],
    ['fan', 0.74, 0.24, 0.6, { color: 0x6a2bb0, s: 0.75 }], ['tumbler', 1.18, 0.18, 0, { color: 0x2a3a5c, h: 0.24 }], ['tumbler', 1.3, 0.16, 0, { color: 0x22252c, h: 0.22 }], ['paperBag', 1.472, 0.2, D, { color: 0xf2f1ea }],
  ], { drawer: 'white', calendar: true }),
  row('suit', [
    ['monitor', 0.24, 0.46, 0.15, { screen: 'off', w: 0.64 }], ['laptop', 0.5, 0.82, 0, { screen: 'off' }], ['mouse', 0.58, 1.04, 0], ['figures', 0.2, 1.0, 0], ['tumbler', 0.46, 1.24, 0, { color: 0xb8bcc0, h: 0.24 }],
    ['tumbler', 0.32, 1.3, 0, { color: 0xeceae4, h: 0.28 }], ['headphones', 0.7, 0.36, 0], ['snack', 0.9, 0.34, 0, { color: 0x67a9dc, s: 0.55 }], ['paperBag', 1.02, 0.14, D, { color: 0xd8355c, print: 'stripes' }],
    ['backpack', 1.32, 0.22, D, { color: 0x1a1b1d }], ['book', 1.52, 0.24, 0, { color: 0xf0efe8, h: 0.08 }], ['box', 0.5, 0.5, 0, { floor: true, size: [0.4, 0.34, 0.4], color: 0xa37c4c, carton: true }],
  ]),
  row('suit', [
    ['monitor', 0.24, 0.8, 0, { screen: 'off', w: 0.64 }], ['laptop', 0.52, 0.4, 0.4, { screen: 'off' }], ['mouse', 0.7, 0.66, 0], ['mug', 0.5, 1.22, 0, { color: 0x9da3a8 }], ['bottles', 0.18, 1.22, 0, { color: 0xb9bec2 }],
    ['cable', 0.72, 0.24, 0], ['briefcase', 1.14, 0.15, D], ['paperBag', 1.23, 0.26, D, { color: 0x34373c, s: 0.8 }], ['box', 1.46, 0.14, 0, { size: [0.07, 0.27, 0.2], color: 0xb3202a }], ['box', 1.38, 0.16, 0, { size: [0.05, 0.24, 0.18], color: 0x2467b0 }],
  ], { umbrella: 0x127a80, tag: true }),
];

const EMPTY = row('leather', []);
export const DOOR_BLOCK_AISLE = [
  EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, null, // 第 6 格被柱子占掉
  row('mesh', [
    ['monitor', 0.3, 0.42, 0.3, { screen: 'off', w: 0.6 }], ['laptop', 0.42, 0.96, -0.2, { screen: 'off' }], ['heroes', 0.17, 0.78, 0], ['tumbler', 0.78, 0.36, 0, { color: 0x5a5546, h: 0.22 }],
    ['mug', 0.62, 0.52, 0, { color: 0x151517 }], ['headphones', 0.6, 0.7, 0, { color: 0x7c1820 }], ['cans', 1.0, 0.17, 0], ['book', 1.02, 0.39, 0.3, { color: 0xf5f5f2 }], ['backpack', 1.38, 0.22, D, { color: 0x131416 }],
  ]),
  row('coat', [
    ['monitor', 0.24, 0.8, 0.05, { screen: 'off', w: 0.64 }], ['shopBag', 0.3, 0.2, 0, { color: 0x2436a8 }], ['headphones', 0.62, 0.66, 0], ['tissue', 0.7, 0.2, 0, { color: 0xe6cf6a }], ['mug', 0.82, 0.42, 0, { color: 0xf0eee6 }],
    ['openBox', 0.86, 0.13, D, { size: [0.12, 0.1, 0.12], color: 0xa9d6d2 }], ['openBox', 0.99, 0.13, D, { size: [0.12, 0.1, 0.12], color: 0xa9d6d2 }], ['tumbler', 1.1, 0.18, 0, { color: 0x3d434a, h: 0.2 }], ['box', 1.2, 0.14, 0, { size: [0.12, 0.1, 0.1], color: 0xb98952 }],
    ['cloth', 1.41, 0.51, 0.6, { color: 0xa9402a, s: 0.75 }], ['tornPack', 1.5, 0.14, 0, { color: 0xe0562a, s: 0.75 }], ['cloth', 1.35, 0.29, 0, { color: 0x62603a, s: 0.72 }],
  ]),
];

export const DOOR_BLOCK_WALL = [
  row('leather', [['monitor', 0.26, 0.4, 0.1, { screen: 'off', w: 0.5 }], ['monitor', 0.3, 0.86, -0.5, { screen: 'off', w: 0.4 }]]),
  EMPTY, EMPTY, EMPTY,
  row('leather', [['monitor', 0.26, 0.7, 0, { screen: 'off', w: 0.5 }]]),
  row('mesh', [['monitor', 0.26, 0.6, 0, { screen: 'off', w: 0.6 }], ['tumbler', 0.9, 0.2, 0, { color: 0xe7929f }], ['cloth', 1.4, 0.24, 0, { color: 0x15161a }]]),
  row('mesh', [
    ['monitor', 0.26, 0.6, 0, { screen: 'off', w: 0.8, shell: 0xeef0f4 }], ['laptop', 0.62, 0.27, 0.6, { screen: 'off' }], ['box', 1.1, 0.16, 0, { size: [0.3, 0.26, 0.2], color: 0xd7dadd }],
  ]),
  row('mesh', [['monitor', 0.26, 0.62, 0, { screen: 'off', w: 0.8, shell: 0xf2f2f2 }], ['tumbler', 0.9, 0.2, 0, { color: 0x7ec843, h: 0.1 }]]),
];

export const ANNEX_SEAT = row('leather', [['monitor', 0.24, 0.62, 0, { screen: 'off', w: 0.6 }], ['keyboard', 0.54, 0.66, 0]]);
export const EMPTY_SEAT = EMPTY;

// 拍攝者的行走路線：[影片秒數, x, z, 視線高, 水平角, 俯仰角]；秒數為整數標記的是解出來的鏡位，其餘為沿走道補的中繼點
export const TOUR = [
  [0, -0.22, 0.73, 1.52, -0.15, -0.16],
  [4, 0.4, 1.6, 1.5, 0.3, -0.2],
  [9.5, 4.73, 1.7, 1.53, -0.5, -0.19],
  [15, 8.8, 1.72, 1.48, -0.35, -0.25],
  [18.5, 11.3, 1.85, 1.43, 0.75, -0.24],
  [22.5, 12.68, 1.86, 1.43, 0.8, -0.35],
  [24, 13.2, 1.9, 1.46, -0.3, -0.28],
  [25.5, 13.57, 1.8, 1.55, -1.48, -0.31],
  [32.5, 12.12, 1.86, 1.4, -2.63, -0.3],
  [40, 5.4, 1.9, 1.42, -2.4, -0.33],
  [44, 1.7, 1.9, 1.42, -1.9, -0.38],
  [46.5, -0.35, 1.5, 1.42, -1.1, -0.34],
  [49.5, -0.35, -1.45, 1.42, -0.48, -0.31],
  [51.5, 1.28, -1.85, 1.48, 0.42, -0.28],
  [58, 5.2, -1.95, 1.48, 0.6, -0.34],
  [64, 11.2, -1.95, 1.48, 0.8, -0.36],
  [67.5, 14.6, -1.95, 1.5, 1.4, -0.36],
  [69.5, 15.07, -1.78, 1.52, 2.83, -0.36],
  [71.5, 13.77, -1.78, 1.51, 3.2, -0.25],
  [79.5, 9.36, -1.8, 1.47, 2.78, -0.23],
  [87.5, 3.59, -2.0, 1.4, 2.8, -0.24],
  [90.5, 0.5, -1.95, 1.42, 2.6, -0.17],
  [92, -0.4, -1.5, 1.42, 1.75, -0.28],
  [94, -0.55, 0.04, 1.4, 1.03, -0.32],
  [96, 0.09, 1.7, 1.42, 0.38, -0.28],
  [102, 5.2, 1.75, 1.42, -0.2, -0.26],
  [105.5, 8.53, 1.72, 1.42, -0.42, -0.28],
  [109, 9.6, 1.75, 1.42, -1.25, -0.3],
];
