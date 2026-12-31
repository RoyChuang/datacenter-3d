import * as THREE from 'three';
import {
  AISLE_SEATS, ANNEX_SEAT, CEILING, COLUMNS, DEPTH, DOOR_BLOCK_AISLE, DOOR_BLOCK_WALL, EMPTY_SEAT, LIGHT_ROWS, LIT_ROWS,
  MEETING, MEETING_ANNEX, PIERS, PITCH, ROOM, TILE, WINDOW_SEATS, WING,
} from '../../src/office/layout.js';
import { Batch } from './batch.js';
import { at, box, cyl, plane, quad, rbox } from './shapes.js';
import {
  chair, extinguisher, filingCabinet, glassCabinet, meetingTable, panel, post, rackUnit, saddleStool, seat, slidingCabinet, toolCabinet, wireShelf,
} from './furniture.js';

const WALL = 0xf1f0eb;
const BASEBOARD = 0x5a6066;
const BLIND = 0x9da2a7;
const DOOR = 0xb8b4aa;
const HALL_DOOR = [-3.04, -1.27]; // 通往走廊的雙扇門
const T = 0.1; // interior wall thickness

export function collectOffice() {
  const b = new Batch();
  shell(b);
  openings(b);
  ceiling(b);
  meetingRoom(b, MEETING, ROOM.far, 1);
  meetingRoom(b, MEETING_ANNEX, ROOM.annexFar, -1);
  desks(b);
  windowSide(b);
  doorSide(b);
  return b;
}

// ---------------- 牆、地、天花板 ----------------
// Single-sided wall from p0 to p1, facing (p1 − p0) × up, i.e. into the room.
// holes: [distance along the wall from, to, bottom, top]
function wall(b, [x0, z0], [x1, z1], holes = []) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const [dx, dz] = [(x1 - x0) / len, (z1 - z0) / len];
  const [nx, nz] = [-dz, dx];
  // Every column is cut at the same heights: edges that only half match show as dotted lines
  const heights = [...new Set([0, CEILING, ...holes.flatMap(([, , y0, y1]) => [y0, y1])])].sort((p, q) => p - q);
  const piece = (a, c, y0, y1) => {
    if (c - a < 1e-3) return;
    heights.slice(1).forEach((top, i) => {
      const low = heights[i];
      if (low >= y0 && top <= y1) quad(b, 'wall', WALL, [x0 + dx * a, low, z0 + dz * a], [dx * (c - a), 0, dz * (c - a)], [0, top - low, 0], { tile: 1, offset: [a, low] });
    });
  };
  const skirting = (a, c) => {
    if (c - a < 1e-3) return;
    const m = (a + c) / 2;
    box(b, 'matte', BASEBOARD, [x0 + dx * m + nx * 0.006, 0.05, z0 + dz * m + nz * 0.006], [c - a, 0.1, 0.012], [0, -Math.atan2(dz, dx), 0]);
  };
  let from = 0;
  let skirtFrom = 0;
  for (const [a, c, y0, y1] of holes) {
    piece(from, a, 0, CEILING);
    piece(a, c, 0, y0);
    piece(a, c, y1, CEILING);
    from = c;
    if (y0 === 0) { skirting(skirtFrom, a); skirtFrom = c; }
  }
  piece(from, len, 0, CEILING);
  skirting(skirtFrom, len);
}

const WINDOW = { x: [11.62, 13.27], y: [0.87, 2.2] };
const FAR_WINDOW = { z: [-2.3, -0.36], y: [0.88, 2.2] };
const ANNEX_WINDOW = { z: [-2.27, -0.35], y: [1.05, 2.2] };
const EDGE = PIERS[0].x[1]; // the window wall steps out beyond this pier

function shell(b) {
  const { far, window: win, door, annexFar, annexWindow } = ROOM;
  const parts = [[annexFar, EDGE, annexWindow], [EDGE, far, win]];
  for (const [x0, x1, z0] of parts) {
    quad(b, 'floor', 0xffffff, [x0, 0, door], [x1 - x0, 0, 0], [0, 0, z0 - door], { tile: 2.4 });
    // 天花板格線對齊燈具：x 以第一列燈、z 以靠窗那一欄燈為準
    quad(b, 'ceiling', 0xffffff, [x0, CEILING, z0], [x1 - x0, 0, 0], [0, 0, door - z0], { tile: TILE, offset: [x0 - LIGHT_ROWS[0] + TILE / 2, z0 + 1.37] });
    box(b, 'slab', 0xffffff, [(x0 + x1) / 2, -0.08, (z0 + door) / 2], [x1 - x0 + 0.24, 0.14, door - z0 + 0.24]);
  }
  wall(b, [EDGE, win], [far, win], [[WINDOW.x[0] - EDGE, WINDOW.x[1] - EDGE, ...WINDOW.y]]);
  wall(b, [far, win], [far, door], [[FAR_WINDOW.z[0] - win, FAR_WINDOW.z[1] - win, ...FAR_WINDOW.y]]);
  wall(b, [far, door], [annexFar, door], [[far - HALL_DOOR[1], far - HALL_DOOR[0], 0, 2.12]]);
  wall(b, [annexFar, door], [annexFar, annexWindow], [[door - ANNEX_WINDOW.z[1], door - ANNEX_WINDOW.z[0], ...ANNEX_WINDOW.y]]);
  wall(b, [annexFar, annexWindow], [EDGE, annexWindow]);
  for (const { x, z } of [...COLUMNS, ...PIERS]) {
    solid(b, x, z);
  }
}

// Seen only from above or outside, where the ceiling and outer walls are not drawn
const cutTop = (b, x0, x1, z0, z1) => quad(b, 'cut', 0xffffff, [x0, CEILING + 0.003, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1]);

// Column or wall block with a dark skirting around it
function solid(b, [x0, x1], [z0, z1], y0 = 0, y1 = CEILING, skirt = true) {
  box(b, 'matte', WALL, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [x1 - x0, y1 - y0, z1 - z0]);
  cutTop(b, x0, x1, z0, z1);
  if (skirt) box(b, 'matte', BASEBOARD, [(x0 + x1) / 2, 0.05, (z0 + z1) / 2], [x1 - x0 + 0.024, 0.1, z1 - z0 + 0.024]);
}

function ceiling(b) {
  const down = (mat, x, z, w, d, dy = 0.004) => quad(b, mat, 0xffffff, [x - w / 2, CEILING - dy, z + d / 2], [0, 0, -d], [w, 0, 0]);
  for (const x of LIGHT_ROWS) {
    const lit = LIT_ROWS.includes(x);
    for (const z of [-0.765, 1.05, 3.47]) {
      const inMeetingRoom = z > MEETING.side && (x > MEETING.wall || x < MEETING_ANNEX.wall); // 影片中會議室沒開燈
      down(inMeetingRoom ? 'louverOff' : lit ? 'glow' : 'louver', x, z, 0.59, 1.2);
    }
    if (x < MEETING.wall && x > MEETING_ANNEX.wall) down('glow', x, 4.98, 0.59, 0.59);
  }
  for (const x of [-6, -1.1, 4.97 + TILE, 9.81 - TILE, 11.63]) down('vent', x, 0.145, 0.58, 0.58);
  for (const [x, z] of [[1.3, 1.9], [6.2, 1.6], [10.9, 1.9], [3.6, -1.9], [14.2, 0.4], [-4.6, 1.6]]) cyl(b, 'matte', 0xdedfd9, [x, CEILING - 0.02, z], 0.05, 0.04, { top: 0.065 });
}

// ---------------- 窗、窗簾、門 ----------------
const blindZ = (b, x0, x1, y0, y1, z) => {
  quad(b, 'wall', BLIND, [x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0]);
  box(b, 'matte', 0xb4b8bb, [(x0 + x1) / 2, y0 + 0.01, z], [x1 - x0, 0.02, 0.016]);
};
// s = 1: on the far wall, facing −x; s = −1: on the opposite wall, facing +x
const blindX = (b, z0, z1, y0, y1, x, s) => {
  quad(b, 'wall', BLIND, [x, y0, s > 0 ? z0 : z1], [0, 0, s * (z1 - z0)], [0, y1 - y0, 0]);
  box(b, 'matte', 0xb4b8bb, [x, y0 + 0.01, (z0 + z1) / 2], [0.016, 0.02, z1 - z0]);
};

// Windows are drawn around the centre of their opening, +z = into the room
function reveal(b, w, h, d) {
  const [x, y] = [w / 2, h / 2];
  quad(b, 'matte', WALL, [-x, -y, -d], [0, h, 0], [0, 0, d]);
  quad(b, 'matte', WALL, [x, -y, -d], [0, 0, d], [0, h, 0]);
  quad(b, 'matte', WALL, [-x, -y, -d], [0, 0, d], [w, 0, 0]);
  quad(b, 'matte', WALL, [-x, y, -d], [w, 0, 0], [0, 0, d]);
}

// The one window you can look out of: a single pane that tilts outwards, with a latch on either side and a stay.
// Outdoors is real geometry (outside.py). `daylight` lights the room in the bake; on the page it only fills the
// window in the overview, where the surroundings are hidden.
const FRAME = 0x8a837d;
function tiltWindow(b, w, h) {
  const [x, y] = [w / 2, h / 2];
  const rim = (color, inset, size, low, front, depth) => {
    const [a, c] = [x - inset, y - inset];
    const z = front - depth / 2;
    for (const s of [-1, 1]) box(b, 'satin', color, [s * (a - size / 2), 0, z], [size, c * 2, depth]);
    box(b, 'satin', color, [0, c - size / 2, z], [a * 2, size, depth]);
    box(b, 'satin', color, [0, -c + low / 2, z], [a * 2, low, depth]);
  };
  reveal(b, w, h, 0.12);
  b.withLayer('props', () => {
    rim(FRAME, 0, 0.032, 0.03, -0.03, 0.09); // 固定外框
    rim(0x4a4643, 0.03, 0.01, 0.01, -0.05, 0.05); // 框與扇之間的縫
    rim(0x958e88, 0.036, 0.055, 0.062, -0.036, 0.07); // 可推開的窗扇
    rim(0xc9c7c2, 0.088, 0.012, 0.018, -0.07, 0.04); // 玻璃壓條
    for (const s of [-1, 1]) {
      b.within(at(s * (x - 0.034), 1.41 - WINDOW.y[0] - y, -0.028), () => {
        rbox(b, 'metal', 0x9b9893, [0, 0, 0], [0.024, 0.1, 0.012], 0.004);
        cyl(b, 'metal', 0xd9dbdc, [0, 0, 0.014], 0.011, 0.022, { rot: [Math.PI / 2, 0, 0] });
        rbox(b, 'metal', 0xdfe1e2, [-s * 0.008, -0.05, 0.026], [0.016, 0.11, 0.008], 0.003, [0.12, 0, -s * 0.14]);
      });
    }
    b.within(at(-0.17, -y + 0.028, -0.018), () => {
      rbox(b, 'metal', 0xb9bbbb, [0, 0.008, 0], [0.37, 0.013, 0.01], 0.003);
      rbox(b, 'metal', 0x8f9192, [0.085, 0.006, 0.008], [0.05, 0.036, 0.022], 0.005);
      cyl(b, 'metal', 0xd4d6d7, [0.085, 0.03, 0.008], 0.009, 0.022);
      rbox(b, 'metal', 0x9a9c9d, [0.13, -0.004, 0.012], [0.11, 0.018, 0.012], 0.004);
    });
  });
  plane(b, 'glass', 0xffffff, [0, 0, -0.09], [w - 0.18, h - 0.18]);
  plane(b, 'daylight', 0xffffff, [0, 0, -0.118], [w, h]);
}

function windowFrame(b, w, h, picture) {
  const [d, f] = [0.14, 0.05];
  reveal(b, w, h, d);
  for (const s of [-1, 1]) {
    box(b, 'metal', 0xa9adae, [s * (w / 2 - f / 2), 0, -d + 0.03], [f, h, 0.05]);
    box(b, 'metal', 0xa9adae, [0, s * (h / 2 - f / 2), -d + 0.03], [w, f, 0.05]);
  }
  box(b, 'metal', 0xa9adae, [0, 0, -d + 0.03], [f, h, 0.04]);
  plane(b, 'glass', 0xffffff, [0, 0, -d + 0.02], [w, h]);
  // 緊貼窗後，從高處俯瞰時才不會露在牆外
  plane(b, picture, 0xffffff, [0, 0, -d - 0.01], [w, h]);
}

function openings(b) {
  const { far, window: win, annexFar } = ROOM;
  const mid = ([a, c]) => (a + c) / 2;
  const size = ([a, c]) => c - a;
  b.within(at(mid(WINDOW.x), mid(WINDOW.y), win), () => tiltWindow(b, size(WINDOW.x), size(WINDOW.y)));
  b.within(at(far, mid(FAR_WINDOW.y), mid(FAR_WINDOW.z), -Math.PI / 2), () => windowFrame(b, size(FAR_WINDOW.z), size(FAR_WINDOW.y), 'glow'));
  b.within(at(annexFar, mid(ANNEX_WINDOW.y), mid(ANNEX_WINDOW.z), Math.PI / 2), () => windowFrame(b, size(ANNEX_WINDOW.z), size(ANNEX_WINDOW.y), 'glow'));

  blindZ(b, 2.49, 4.4, 0.79, 2.53, win + 0.05);
  blindZ(b, 5.5, 7.3, 0.78, 2.53, win + 0.05);
  blindZ(b, 8.72, 10.45, 0.8, 2.53, win + 0.05);
  blindZ(b, 11.47, 13.35, 1.5, 2.53, win + 0.05);
  blindX(b, -2.3, -0.36, 1.03, 2.53, far - 0.05, 1);
  blindX(b, 0.75, 2.65, 0.82, 2.53, far - 0.05, 1);
  blindX(b, -2.27, -0.35, 1.13, 2.53, annexFar + 0.05, -1);
  blindX(b, 0.79, 2.65, 0.84, 2.53, annexFar + 0.05, -1);
}

// Meeting room in a corner; side = +1 for the one at the far end, −1 for the mirrored annex one
function meetingRoom(b, m, outer, side) {
  const [a, z] = [Math.min(m.wall, outer), m.side + T / 2];
  const width = Math.abs(outer - m.wall);
  const mark = (x0, x1, y0, y1) => box(b, 'matte', WALL, [(x0 + x1) / 2, (y0 + y1) / 2, z], [x1 - x0, y1 - y0, T]);
  const cuts = [[...m.door, 0, m.doorH], [...m.glass, ...m.glassY]].sort((p, q) => p[0] - q[0]);
  let x = a;
  for (const [x0, x1, y0, y1] of cuts) {
    mark(x, x0, 0, CEILING);
    mark(x0, x1, y1, CEILING);
    if (y0 > 0) mark(x0, x1, 0, y0);
    box(b, 'matte', BASEBOARD, [(x + x0) / 2, 0.05, z], [x0 - x, 0.1, T + 0.024]);
    if (y0 > 0) box(b, 'matte', BASEBOARD, [(x0 + x1) / 2, 0.05, z], [x1 - x0, 0.1, T + 0.024]);
    // 框
    for (const px of [x0 + 0.02, x1 - 0.02]) box(b, 'satin', 0xaab0b3, [px, (y0 + y1) / 2, z], [0.04, y1 - y0, T + 0.05]);
    for (const py of y0 > 0 ? [y0 + 0.02, y1 - 0.02] : [y1 - 0.02]) box(b, 'satin', 0xaab0b3, [(x0 + x1) / 2, py, z], [x1 - x0, 0.04, T + 0.05]);
    x = x1;
  }
  mark(x, a + width, 0, CEILING);
  box(b, 'matte', BASEBOARD, [(x + a + width) / 2, 0.05, z], [a + width - x, 0.1, T + 0.024]);
  // 霧面玻璃與上半部的橫紋
  const [g0, g1] = m.glass;
  plane(b, 'frosted', 0xffffff, [(g0 + g1) / 2, (m.glassY[0] + m.glassY[1]) / 2, z], [g1 - g0, m.glassY[1] - m.glassY[0]]);
  for (let i = 0; i < 5; i++) box(b, 'matte', 0xaec3c2, [(g0 + g1) / 2, m.glassY[1] - 0.16 - i * 0.075, z], [g1 - g0 - 0.08, 0.006, 0.006]);

  const wx = m.wall + (side * T) / 2;
  box(b, 'matte', WALL, [wx, CEILING / 2, (m.side + ROOM.door) / 2], [T, CEILING, ROOM.door - m.side]);
  box(b, 'matte', BASEBOARD, [wx, 0.05, (m.side + ROOM.door) / 2], [T + 0.024, 0.1, ROOM.door - m.side + 0.024]);

  cutTop(b, a, a + width, m.side, m.side + T);
  cutTop(b, wx - T / 2, wx + T / 2, m.side, ROOM.door);

  const cx = m.wall + side * 2;
  const cz = 4.55;
  b.within(at(cx, 0, cz), () => {
    meetingTable(b, 1.05, 1.9);
    const seats = [[-0.92, -0.5, 0], [-0.95, 0.12, 0.15], [-0.9, 0.72, -0.1], [0.93, -0.55, Math.PI], [0.95, 0.1, 3.3], [0.9, 0.7, 3.0], [0.05, -1.35, -Math.PI / 2], [-0.05, 1.35, Math.PI / 2]];
    for (const [sx, sz, r] of seats) b.within(at(sx, 0, sz, r), () => chair(b, 'leather'));
  });
}

// ---------------- 工位區 ----------------
// One side of a spine. Seat k sits between partitions k and k + 1; null = no seat there (column).
// The matrix maps the seat frame (x away from its monitor, z towards the aisle) into the room.
function deskRow(b, x0, z0, sx, sz, seats, { closed = true, lastPartition = true, offset = 0 } = {}) {
  b.within(new THREE.Matrix4().makeScale(sx, 1, sz).setPosition(x0, 0, z0), () => {
    const n = seats.length;
    for (let k = 0; k <= n; k++) {
      if (k === n && !lastPartition) break;
      const x = k * PITCH;
      panel(b, [x, 0], [x, DEPTH]);
      post(b, x, DEPTH);
      const wing = k < n && seats[k] && closed;
      if (wing) { panel(b, [x, DEPTH], [x + WING, DEPTH], { trimB: 0 }); post(b, x + WING, DEPTH); }
      if (k < n && seats[k]) b.within(at(x, 0, 0), () => seat(b, seats[k], k + offset));
    }
  });
}

function spine(b, x0, z0, sx, n, last = true) {
  b.within(new THREE.Matrix4().makeScale(sx, 1, 1).setPosition(x0, 0, z0), () => {
    for (let k = 0; k <= n; k++) {
      const x = k * PITCH;
      if (k < n || last) post(b, x, 0);
      if (k === n) break;
      post(b, x + PITCH / 2, 0);
      panel(b, [x, 0], [x + PITCH / 2, 0]);
      panel(b, [x + PITCH / 2, 0], [x + PITCH, 0]);
    }
  });
}

function desks(b) {
  spine(b, 0, 0, 1, 10);
  deskRow(b, 0, 0, 1, 1, AISLE_SEATS);
  deskRow(b, 0, 0, 1, -1, WINDOW_SEATS, { offset: 11 });

  const bx = -0.44;
  const bz = 4.06;
  spine(b, bx, bz, 1, 8, false);
  deskRow(b, bx, bz, 1, -1, DOOR_BLOCK_AISLE, { offset: 23, lastPartition: false });
  deskRow(b, bx, bz, 1, 1, DOOR_BLOCK_WALL, { offset: 34, lastPartition: false });

  // 入口端另一區（推估）：與這一側鏡射，多數空桌
  const annex = (n, busy) => Array.from({ length: n }, (_, i) => (busy.includes(i) ? ANNEX_SEAT : EMPTY_SEAT));
  spine(b, -2.95, 0.07, -1, 4);
  deskRow(b, -2.95, 0.07, -1, 1, annex(4, [1, 2]), { offset: 45 });
  deskRow(b, -2.95, 0.07, -1, -1, annex(4, [0, 1, 3]), { offset: 51 });
  spine(b, -3.63, 4.06, -1, 2, false);
  deskRow(b, -3.63, 4.06, -1, -1, annex(2, [1]), { offset: 57, lastPartition: false });
  deskRow(b, -3.63, 4.06, -1, 1, annex(2, []), { offset: 61, lastPartition: false });
  spine(b, -2.95, -3.8, -1, 4);
  deskRow(b, -2.95, -3.8, -1, 1, annex(4, [0, 2, 3]), { offset: 67 });

  // 到頂的電源柱
  for (const [x, z] of [[0, 0], [bx, bz], [-2.95, 0.07], [-3.63, 4.06]]) box(b, 'metal', 0xc9cdd0, [x, CEILING / 2, z], [0.07, CEILING, 0.07]);
}

// ---------------- 窗側的櫃子與雜物 ----------------
function windowSide(b) {
  const back = ROOM.window + 0.02;
  // 鍍鉻層架：影片裡放紙箱、筆電托盤與黑色袋子
  b.within(at(EDGE + 0.05, 0, back + 0.02), () => {
    const w = 1.41 - EDGE - 0.05;
    wireShelf(b, w, 2.2, 0.52, [0.33, 0.64, 0.95, 1.4, 1.8, 2.17]);
    b.layer = 'props';
    box(b, 'matte', 0xa9814f, [1.38, 1.0, 0.27], [0.5, 0.09, 0.36], [0, 0.1, 0]);
    box(b, 'matte', 0x8f6a3e, [0.75, 1.04, 0.26], [0.42, 0.17, 0.36], [0, -0.06, 0]);
    for (let i = 0; i < 4; i++) box(b, 'satin', [0x2a2c30, 0x9a9ea2, 0x3a3c40, 0x202226][i], [1.2 + (i % 2) * 0.03, 0.66 + i * 0.026, 0.28], [0.62, 0.022, 0.38], [0, i * 0.05, 0]);
    box(b, 'matte', 0xa07a49, [0.5, 0.75, 0.27], [0.46, 0.2, 0.38]);
    b.within(at(1.3, 0.335, 0.27, 1.2), () => b.place('bagFlat', 0x1a1b1e));
    box(b, 'matte', 0xb98f58, [0.6, 0.46, 0.27], [0.55, 0.24, 0.38]);
    b.layer = 'arch';
  });
  // 深色桌面的活動邊桌、灰色垃圾桶、馬鞍椅
  b.within(at(1.86, 0, -2.72), () => {
    box(b, 'satin', 0x4a342b, [0, 0.72, 0], [0.62, 0.022, 0.4], [0.12, 0, 0]);
    box(b, 'satin', 0x4a342b, [-0.1, 0.52, 0], [0.4, 0.02, 0.36]);
    for (const x of [-0.24, 0.24]) { box(b, 'metal', 0xb5b9bb, [x, 0.38, 0], [0.035, 0.66, 0.05]); box(b, 'metal', 0xb5b9bb, [x, 0.06, 0], [0.04, 0.03, 0.42]); }
  });
  cyl(b, 'satin', 0x84898d, [2.12, 0.15, -2.88], 0.1, 0.3, { top: 0.13, open: true });
  b.within(at(2.42, 0, -2.72, 0.6), () => saddleStool(b));

  // 窗側滅火器與告示牌
  b.within(at(7.14, 0, -2.9), () => {
    box(b, 'satin', 0xb3161d, [0, 0.03, 0], [0.26, 0.05, 0.26]);
    b.within(at(0, 0.05, 0), () => extinguisher(b));
    box(b, 'matte', 0x9c6d45, [0, 0.93, -0.1], [0.26, 0.17, 0.012]);
    cyl(b, 'metal', 0x9fa3a6, [0, 0.45, -0.1], 0.009, 0.9);
  });

  b.within(at(8.63, 0, back), () => filingCabinet(b, 0.46, 1.32, 0.62, 0xb4bab0, 0xc0c5bb));
  b.within(at(9.1, 0, back), () => {
    toolCabinet(b, 1.07, 0.88, 0.5, 0x8d959a, 0x9aa2a7);
    b.within(at(0.36, 0.882, 0.05, 0.03), () => rackUnit(b, 0.43, 0.17, 0.4));
  });
  b.within(at(10.38, 0, back), () => slidingCabinet(b, 1.16, 0.95, 0.38, { open: true }));
  b.within(at(10.55, 0, back), () => glassCabinet(b, 0.87, 0.865, 0.36, 0.955));
  b.within(at(12.42, 0, back), () => slidingCabinet(b, 0.87, 0.86, 0.38, { color: 0xd3d4cc, door: 0xd8d9d1 }));
  for (const [x, w] of [[13.37, 0.85], [14.22, 1.16]]) b.within(at(x, 0, back), () => { slidingCabinet(b, w, 0.89, 0.38, { open: true }); glassCabinet(b, w, 0.86, 0.36, 0.895, { open: true }); });
  // 牆上插座
  for (const x of [4.85, 11]) box(b, 'satin', 0xe2ddcc, [x, 0.33, ROOM.window + 0.006], [0.12, 0.075, 0.012]);
}

// ---------------- 出口門側 ----------------
function speaker(b) {
  rbox(b, 'satin', 0xd8d3c2, [0, 0, 0.05], [0.33, 0.31, 0.1], 0.02);
  cyl(b, 'matte', 0x9c988a, [0, 0, 0.102], 0.105, 0.004, { rot: [Math.PI / 2, 0, 0], seg: 24 });
}

// Flat steel leaf around x = 0, its face towards +z; hand = the side the handle is on
function doorLeaf(b, w, h, hand = 0) {
  box(b, 'satin', DOOR, [0, h / 2 + 0.005, 0], [w, h - 0.01, 0.045]);
  if (!hand) return;
  const x = hand * (w / 2 - 0.07);
  for (const s of [-1, 1]) {
    const flat = { rot: [Math.PI / 2, 0, 0] };
    cyl(b, 'metal', 0xb9bbba, [x, 1.21, s * 0.028], 0.024, 0.012, flat);
    cyl(b, 'metal', 0x6f7172, [x, 1.21, s * 0.036], 0.009, 0.008, flat);
    cyl(b, 'metal', 0xb9bbba, [x, 1.06, s * 0.028], 0.027, 0.012, flat);
    cyl(b, 'metal', 0xb9bbba, [x, 1.06, s * 0.046], 0.01, 0.04, flat);
    rbox(b, 'metal', 0xc4c6c5, [x - hand * 0.05, 1.06, s * 0.062], [0.125, 0.018, 0.012], 0.005);
  }
}

// Slim frame with the dark gap between it and the leaf
function doorFrame(b, w, h) {
  for (const s of [-1, 1]) {
    box(b, 'satin', 0xc6bfb2, [s * (w / 2 - 0.018), h / 2, 0.01], [0.036, h, 0.05]);
    box(b, 'matte', 0x2f2d2b, [s * (w / 2 - 0.04), h / 2, -0.006], [0.01, h, 0.05]);
  }
  box(b, 'satin', 0xc6bfb2, [0, h - 0.018, 0.01], [w, 0.036, 0.05]);
  box(b, 'matte', 0x2f2d2b, [0, h - 0.04, -0.006], [w - 0.07, 0.01, 0.05]);
}

// The corridor behind the open door: a window wall with a planted ledge. Only drawn while walking (lookOut).
function corridor(b, [x0, x1], top) {
  const near = ROOM.door + 0.2; // 牆厚
  const far = ROOM.door + 1.75;
  const [left, right] = [-7.2, 2.1];
  const [sill, head] = [1.12, 1.86];
  const paint = 0xe4e4df;
  const wallAt = (z, a, c, y0, y1, s, color = paint) => quad(b, 'hall', color, [s > 0 ? a : c, y0, z], [s * (c - a), 0, 0], [0, y1 - y0, 0]);
  quad(b, 'hall', 0x85736f, [left, -0.002, far], [right - left, 0, 0], [0, 0, near - far]); // 地板
  quad(b, 'hall', 0xb9bcbd, [x0, 0.001, near], [x1 - x0, 0, 0], [0, 0, ROOM.door - near]); // 門檻
  quad(b, 'hall', paint, [left, CEILING, near], [right - left, 0, 0], [0, 0, far - near]);
  quad(b, 'hall', paint, [left, 0, far], [0, 0, near - far], [0, CEILING, 0]);
  quad(b, 'hall', paint, [right, 0, near], [0, 0, far - near], [0, CEILING, 0]);
  // 門洞的側面與上緣、走廊這一側的牆
  quad(b, 'hall', paint, [x0, 0, near], [0, 0, ROOM.door - near], [0, top, 0]);
  quad(b, 'hall', paint, [x1, 0, ROOM.door], [0, 0, near - ROOM.door], [0, top, 0]);
  quad(b, 'hall', paint, [x0, top, ROOM.door], [x1 - x0, 0, 0], [0, 0, near - ROOM.door]);
  wallAt(near, left, x0, 0, CEILING, 1);
  wallAt(near, x1, right, 0, CEILING, 1);
  wallAt(near, x0, x1, top, CEILING, 1);
  // 窗牆
  wallAt(far, left, right, 0, sill, -1, 0xc3c6c8);
  wallAt(far, left, right, head, CEILING, -1);
  box(b, 'hall', 0x4a3230, [(left + right) / 2, 0.06, far - 0.008], [right - left, 0.12, 0.016]);
  box(b, 'hall', 0xf0f0ed, [(left + right) / 2, 0.98, far - 0.11], [right - left, 0.03, 0.22]);
  const step = 0.93;
  const edges = [];
  for (let x = -4.75 - step * 2; x < right; x += step) edges.push(x);
  for (const [i, x] of edges.entries()) {
    const solid = i % 4 === 1; // 每三片窗一段牆
    const end = Math.min(x + step, right);
    if (solid) { wallAt(far, x, end, sill, head, -1); continue; }
    quad(b, 'hallGlow', 0xffffff, [end, sill, far + 0.06], [x - end, 0, 0], [0, head - sill, 0]);
    for (const px of [x + 0.02, end - 0.02]) box(b, 'hall', 0xa9adae, [px, (sill + head) / 2, far + 0.03], [0.04, head - sill, 0.06]);
    for (const py of [sill + 0.02, head - 0.02]) box(b, 'hall', 0xa9adae, [(x + end) / 2, py, far + 0.03], [end - x, 0.04, 0.06]);
  }
  box(b, 'hall', 0xa9adae, [(left + right) / 2, sill + 0.09, far - 0.02], [right - left, 0.022, 0.022]);
  for (const [i, x] of [-4.5, -3.95, -3.42, -2.7, -2.05, -0.8, 0.3].entries()) {
    cyl(b, 'hall', i % 2 ? 0xe9e7e1 : 0x9c6a4d, [x, 1.04, far - 0.12], 0.045, 0.1, { top: 0.06 });
    for (let k = 0; k < 11; k++) {
      const [turn, lean] = [k * 2.4 + i, 0.35 + (k % 4) * 0.22];
      box(b, 'hall', [0x3f7a35, 0x55923f, 0x2f6330][k % 3], [x + Math.cos(turn) * 0.05, 1.13 + (k % 3) * 0.018, far - 0.12 + Math.sin(turn) * 0.05], [0.09, 0.006, 0.03], [0, -turn, lean]);
    }
  }
}

function exitSign(b) {
  box(b, 'satin', 0xe8ebe9, [0, 0, 0.03], [0.42, 0.21, 0.05]);
  plane(b, 'pic_exit', 0xffffff, [0, 0, 0.0565], [0.39, 0.17]);
}

function doorSide(b) {
  const z = ROOM.door;
  const facing = (x, y, fn) => b.within(at(x, y, z, Math.PI), fn); // back against this wall
  const backing = (x0, x1, y0, y1) => quad(b, 'cut', 0xffffff, [x0, y0, z + 0.03], [x1 - x0, 0, 0], [0, y1 - y0, 0]);
  backing(1.625, 2.795, 0, 2.11);
  backing(2.01, 2.43, 2.155, 2.365);
  // 單扇門：鉸鏈在右、把手在左（從室內看），左上角是磁力鎖
  facing(2.21, 0, () => {
    doorFrame(b, 1.17, 2.11);
    doorLeaf(b, 1.08, 2.06, -1);
    rbox(b, 'satin', 0xd9dbd9, [-0.42, 2.055, 0.055], [0.26, 0.055, 0.06], 0.006);
    box(b, 'satin', 0x2b2c2e, [-0.62, 2.44, 0.05], [0.1, 0.11, 0.09]);
    box(b, 'matte', 0x1d1d1e, [-0.62, 2.25, 0.008], [0.009, 0.3, 0.009]);
    box(b, 'satin', 0xd6cfb4, [0.44, 2.26, 0.02], [0.13, 0.08, 0.04]);
    cyl(b, 'metal', 0x3a3a3a, [0.52, 2.075, 0.035], 0.018, 0.03);
  });
  facing(2.22, 2.26, () => exitSign(b));
  // 雙扇門：左扇關著，右扇往室內開 119°（由兩張影格解出門洞與門扇邊緣的位置）
  const [x0, x1] = HALL_DOOR;
  const half = (x1 - x0) / 2;
  const top = 2.12;
  backing(x0 + half, x1, 0, top);
  backing(-2.35, -1.93, 2.265, 2.475);
  facing(x0 + half, 0, () => {
    doorFrame(b, half * 2, top);
    b.within(at(-half / 2 + 0.02, 0, 0), () => doorLeaf(b, half - 0.05, top - 0.05));
    b.within(at(half - 0.045, 0, 0.02, 2.08), () => b.within(at(-half / 2 + 0.025, 0, 0), () => doorLeaf(b, half - 0.05, top - 0.05, -1)));
  });
  facing(-2.14, 2.37, () => exitSign(b));
  corridor(b, HALL_DOOR, top);

  // 配電箱：最右邊的比較高，各有一根線管通到天花板
  for (const [a, c, y0, y1] of [[1.0, 1.44, 1.43, 1.96], [0.5, 0.92, 1.43, 1.96], [-0.03, 0.39, 1.31, 1.96]]) {
    backing(a, c, y0, y1);
    facing((a + c) / 2, (y0 + y1) / 2, () => {
      box(b, 'satin', 0xcfc59d, [0, 0, 0.02], [c - a, y1 - y0, 0.04]);
      plane(b, 'pic_panel', 0xffffff, [0, 0, 0.041], [c - a, y1 - y0]);
    });
    facing(c - 0.05, (y1 + CEILING) / 2, () => box(b, 'satin', 0xe2dfd2, [0, 0, 0.012], [0.024, CEILING - y1, 0.024]));
  }
  facing(4.78, 2.14, () => speaker(b));
  for (const x of [3.35, 2.97]) facing(x, 1.25, () => box(b, 'satin', 0xe6e1cf, [0, 0, 0.006], [0.075, 0.12, 0.012]));

  // 柱子上的喇叭、開關、插座
  const [c2, c1] = COLUMNS;
  b.within(at(c2.x[1], 2.14, 3.15, Math.PI / 2), () => speaker(b));
  b.within(at(c2.x[0], 1.25, 3.0, -Math.PI / 2), () => box(b, 'satin', 0xd9c79c, [0, 0, 0.006], [0.075, 0.12, 0.012]));
  b.within(at(c1.x[1], 2.14, 3.0, Math.PI / 2), () => speaker(b));
  b.within(at((c1.x[0] + c1.x[1]) / 2, 0.36, c1.z[0], Math.PI), () => box(b, 'satin', 0xd9cfae, [0, 0, 0.006], [0.12, 0.075, 0.012]));

  // 柱邊的滅火器與紅色底座
  b.within(at(7.98, 0, 2.55), () => {
    box(b, 'satin', 0xa8242b, [0, 0.07, 0], [0.3, 0.14, 0.26]);
    b.within(at(0, 0.05, 0), () => extinguisher(b));
  });
}
