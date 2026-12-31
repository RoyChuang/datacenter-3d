import * as THREE from 'three';
import { DEPTH, DESK_H, PANEL_H, PITCH } from '../../src/office/layout.js';
import { at, ball, blob, box, cyl, plane, rbox, tube } from './shapes.js';
import { PROPS } from './props.js';

const ALU = 0xd3d6d8;
const FABRIC = 0xb0907f;
const LOWER = 0x98a1a6;
const DESKTOP = 0xe3e1da;
const BLACK = 0x151618;
const FACE = Math.PI / 2;
const SPLIT = 0.66; // height where the fabric starts

// ---------------- 隔板 ----------------
// One panel from a to b ([x, z]); `trimA/B` shorten it so panels meet at the face of a post, not inside it
export function panel(b, [x0, z0], [x1, z1], { height = PANEL_H, trimA = 0.03, trimB = 0.03 } = {}) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const w = len - trimA - trimB;
  b.within(at(x0, 0, z0, -Math.atan2(z1 - z0, x1 - x0)), () => {
    const cx = trimA + w / 2;
    box(b, 'matte', LOWER, [cx, (SPLIT + 0.07) / 2, 0], [w - 0.03, SPLIT - 0.07, 0.036]);
    box(b, 'matte', FABRIC, [cx, (SPLIT + height - 0.02) / 2, 0], [w - 0.03, height - SPLIT - 0.045, 0.042]);
    for (const [y, h] of [[SPLIT, 0.022], [0.055, 0.035]]) box(b, 'metal', ALU, [cx, y, 0], [w, h, 0.05]);
    for (const x of [trimA + 0.011, trimA + w - 0.011]) box(b, 'metal', ALU, [x, (height + 0.03) / 2, 0], [0.022, height - 0.05, 0.05]);
    cyl(b, 'metal', ALU, [cx, height - 0.022, 0], 0.025, w, { rot: [0, 0, Math.PI / 2], seg: 12 });
  });
}

export function post(b, x, z, height = PANEL_H) {
  rbox(b, 'metal', ALU, [x, height / 2 + 0.01, z], [0.058, height - 0.02, 0.058], 0.012);
  cyl(b, 'matte', 0x222427, [x, 0.012, z], 0.02, 0.024, { seg: 10 });
}

// ---------------- 桌 ----------------
const deskGeometry = (() => {
  const s = new THREE.Shape();
  const end = PITCH - 0.045;
  s.moveTo(0.04, 0.035);
  s.lineTo(end, 0.035);
  s.lineTo(end, 0.55);
  s.lineTo(1.08, 0.55);
  s.bezierCurveTo(0.82, 0.55, 0.7, 0.68, 0.68, 0.94);
  s.lineTo(0.68, DEPTH - 0.09);
  s.quadraticCurveTo(0.68, DEPTH - 0.04, 0.63, DEPTH - 0.04);
  s.lineTo(0.04, DEPTH - 0.04);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.005, bevelSegments: 2, curveSegments: 14 });
  return g.rotateX(Math.PI / 2);
})();

function pedestal(b, white) {
  const [body, front] = white ? [0xdfe2e3, 0xe9ebec] : [0xcfcbb8, 0xd9d5c2];
  box(b, 'satin', body, [0, 0.345, -0.005], [0.415, 0.58, 0.48]);
  plane(b, 'matte', 0x4a4c4b, [0, 0.345, 0.2362], [0.409, 0.574]); // seen through the gaps between the drawers
  rbox(b, 'satin', body, [0, 0.65, 0.003], [0.42, 0.034, 0.512], 0.01);
  const drawer = (y0, y1) => rbox(b, 'satin', front, [0, (y0 + y1) / 2, 0.246], [0.411, y1 - y0, 0.02], 0.003);
  if (white) {
    // Lock in the rail under the top, plain fronts pulled at their sides
    for (const [y0, y1] of [[0.587, 0.631], [0.452, 0.583], [0.318, 0.448], [0.058, 0.314]]) drawer(y0, y1);
    lock(b, 0.165, 0.609, 0.256);
  } else {
    for (const [y0, y1] of [[0.462, 0.629], [0.291, 0.458], [0.058, 0.287]]) {
      drawer(y0, y1);
      const y = y1 - 0.062;
      for (const [r, depth, color] of [[0.0155, 0.0575, 0xe3dfcd], [0.0105, 0.0583, 0x6d6a5d]]) {
        box(b, 'satin', color, [0, y, 0.2 + depth / 2], [0.1, r * 2, depth]);
        for (const x of [-0.05, 0.05]) cyl(b, 'satin', color, [x, y, 0.2 + depth / 2], r, depth, { rot: [Math.PI / 2, 0, 0], seg: 14 });
      }
    }
    lock(b, 0.172, 0.6, 0.256);
  }
  for (const [x, z] of [[-0.17, -0.2], [0.17, -0.2], [-0.17, 0.2], [0.17, 0.2]]) {
    cyl(b, 'matte', BLACK, [x, 0.022, z], 0.022, 0.03, { rot: [0, 0, Math.PI / 2], seg: 14 });
    box(b, 'satin', 0x55585a, [x, 0.046, z], [0.036, 0.018, 0.036]);
  }
}

function lock(b, x, y, z) {
  cyl(b, 'metal', 0xb9bdbf, [x, y, z + 0.002], 0.0095, 0.006, { rot: [Math.PI / 2, 0, 0], seg: 16 });
  box(b, 'matte', 0x2b2d2f, [x, y, z + 0.0052], [0.0022, 0.009, 0.001]);
}

// ---------------- 椅 ----------------
// [Blender model, colour] parts that share the chair's position
const CHAIRS = {
  leather: [['chairLeather']],
  wave: [['chairLeather']],
  mesh: [['chairMesh']],
  meshHead: [['chairMeshHead'], ['backCushion', 0xd7b9b4]],
  bigMesh: [['chairExec']],
  lumbar: [['chairMesh'], ['backCushion', 0x3a4358]],
  coat: [['chairLeather'], ['garmentLong', 0x17181a]],
  jacket: [['chairLeather'], ['garmentShort', 0x54585f]],
  suit: [['chairLeather'], ['garmentShort', 0x20232b]],
};

export const chair = (b, type) => CHAIRS[type].forEach(([model, color]) => b.place(model, color));

// ---------------- 掛在隔板上的東西 ----------------
function umbrella(b, color) {
  b.within(at(0.3, 0, DEPTH + 0.06, Math.PI / 2), () => b.place('umbrella', color)); // the crook points at the partition
}

const EXTRAS = {
  umbrella: (b, color) => umbrella(b, color),
  basket(b) {
    b.within(at(0.12, 0.88, 0.98), () => {
      for (const x of [-0.08, 0.08]) plane(b, 'wire', 0xffffff, [x, 0.06, 0], [0.42, 0.2], [0, Math.PI / 2, 0]);
      for (const z of [-0.21, 0.21]) plane(b, 'wire', 0xffffff, [0, 0.06, z], [0.16, 0.2]);
      plane(b, 'wire', 0xffffff, [0, -0.04, 0], [0.16, 0.42], [-Math.PI / 2, 0, 0]);
      box(b, 'matte', 0xf4f6f8, [-0.02, 0.12, -0.08], [0.025, 0.28, 0.2], [0, 0, 0.1]);
      box(b, 'matte', 0x3f6fb5, [-0.005, 0.18, -0.08], [0.027, 0.06, 0.19], [0, 0, 0.1]);
      box(b, 'matte', 0xe9dc3c, [0.04, 0.05, 0.08], [0.03, 0.13, 0.12]);
    });
  },
  couplets(b) {
    // 貼在這個工位 +x 側隔板的內面
    [['couplet1', 0.62], ['couplet2', 0.82]].forEach(([name, v]) => plane(b, `pic_${name}`, 0xffffff, [PITCH - 0.025, 0.86, v], [0.1, 0.38], [0, -Math.PI / 2, 0]));
  },
  poster: (b) => plane(b, 'pic_poster', 0xffffff, [0.024, 0.88, 1.12], [0.22, 0.33], [0, Math.PI / 2, 0]),
  calendar: (b) => plane(b, 'pic_calendar', 0xffffff, [0.05, 0.98, 1.24], [0.19, 0.28], [0, Math.PI / 2, 0]),
  tag: (b) => plane(b, 'pic_tag', 0xffffff, [0.4, 0.98, DEPTH + 0.024], [0.2, 0.1]),
  redCard: (b) => box(b, 'matte', 0xc62f33, [0.44, 0.86, DEPTH + 0.03], [0.17, 0.34, 0.01]),
  chair2: (b) => b.within(at(1.28, 0, 1.12, 2.6), () => chair(b, 'leather')),
};

// ---------------- 工位 ----------------
// Local frame: x from the partition behind the monitor towards the opening, z from the spine to the aisle.
export function seat(b, spec, index) {
  b.add(deskGeometry, 'satin', DESKTOP, [0, DESK_H - 0.005, 0]);
  // 桌下支撐、線槽與中脊插座軌
  box(b, 'satin', 0x8d9296, [0.36, 0.36, DEPTH - 0.09], [0.5, 0.7, 0.025]);
  box(b, 'metal', 0xb4b8ba, [PITCH / 2, 0.83, 0.034], [PITCH - 0.08, 0.1, 0.02]);
  for (const x of [0.52, 1.18]) {
    box(b, 'satin', 0xf2f1ea, [x, 0.83, 0.046], [0.12, 0.07, 0.008]);
    for (const dx of [-0.03, 0.03]) box(b, 'matte', 0x3a3b3d, [x + dx, 0.83, 0.051], [0.014, 0.02, 0.002]);
  }
  box(b, 'satin', 0xd6d5cf, [0.6, 0.7, 0.8], [0.03, 0.035, 1.05]); // 桌面前緣下的橫桿
  b.within(at(PITCH - 0.27, 0, 0.3), () => pedestal(b, spec.drawer === 'white'));

  // 椅子轉向帶一點亂度，固定由編號決定
  const wobble = Math.sin(index * 12.9) * 0.35;
  b.within(at(1.02 + 0.04 * Math.sin(index * 5.3), 0, 0.93, Math.PI + wobble), () => chair(b, spec.chair));

  b.withLayer('props', () => accessories(b, spec));
}

function accessories(b, spec) {
  for (const [type, u, v, rot, p = {}] of spec.items) {
    b.within(at(u, p.floor ? 0 : DESK_H, v, -rot), () => PROPS[type](b, p));
  }
  if (spec.items.some(([type]) => type === 'monitor')) {
    tube(b, 'satin', BLACK, [[0.16, DESK_H + 0.12, 0.5], [0.12, DESK_H + 0.01, 0.4], [0.2, DESK_H + 0.006, 0.26], [0.4, DESK_H + 0.01, 0.1], [0.52, 0.83, 0.055]], 0.004);
  }
  for (const [name, make] of Object.entries(EXTRAS)) if (spec[name]) make(b, spec[name]);
}

// ---------------- 櫃子與雜項 ----------------
// All stand with their back at z = 0 and face +z; x runs from 0 to w.
const SHEET = 0.018; // folded steel sheet, as thick as it looks from the front

// Open steel box with shelves; the rows of slits in its sides hold the shelf brackets
function carcass(b, w, h, d, y0, color, shelves) {
  const y = y0 + h / 2;
  box(b, 'satin', color, [w / 2, y, SHEET / 2], [w, h, SHEET]);
  for (const x of [SHEET / 2, w - SHEET / 2]) box(b, 'satin', color, [x, y, d / 2], [SHEET, h, d]);
  box(b, 'satin', color, [w / 2, y0 + 0.02, d / 2], [w - 2 * SHEET, 0.04, d - 0.002]);
  box(b, 'satin', color, [w / 2, y0 + h - 0.0225, d / 2], [w - 2 * SHEET, 0.035, d - 0.002]);
  rbox(b, 'satin', color, [w / 2, y0 + h - 0.0025, d / 2 + 0.002], [w + 0.004, 0.012, d + 0.006], 0.004);
  for (let i = 1; i <= shelves; i++) {
    const at = y0 + 0.04 + ((h - 0.075) * i) / (shelves + 1);
    box(b, 'satin', color, [w / 2, at, (d - 0.05) / 2], [w - 2 * SHEET - 0.004, 0.006, d - 0.06]);
    box(b, 'satin', color, [w / 2, at - 0.009, d - 0.058], [w - 2 * SHEET - 0.004, 0.024, 0.008]);
  }
  for (const z of [0.07, d - 0.09]) {
    for (let i = 0; i < Math.floor((h - 0.16) / 0.04); i++) {
      for (const s of [-1, 1]) plane(b, 'matte', 0x2f3130, [s < 0 ? SHEET + 0.0006 : w - SHEET - 0.0006, y0 + 0.09 + i * 0.04, z], [0.016, 0.005], [0, -s * FACE, 0]);
    }
  }
  // tracks the doors run in
  for (const [at, turn] of [[y0 + 0.0405, -1], [y0 + h - 0.0405, 1]]) for (const z of [d - 0.013, d - 0.031]) plane(b, 'matte', 0x3b3e3d, [w / 2, at, z], [w - 2 * SHEET, 0.006], [turn * FACE, 0, 0]);
}

// Oblong finger pull let into a sliding door
function pull(b, x, y, z, color = 0x9b9f9c) {
  rbox(b, 'metal', color, [x, y, z + 0.001], [0.026, 0.1, 0.004], 0.0015);
  box(b, 'matte', 0x232525, [x, y, z + 0.0028], [0.015, 0.084, 0.001]);
}

// Doors: the left one runs in the rear track. open: it is pushed behind the right one.
const doorPlaces = (w, d, open) => [[open ? w * 0.72 - 0.02 : w * 0.26 + 0.004, d - 0.031, -1], [w * 0.74 - 0.004, d - 0.013, 1]];

export function slidingCabinet(b, w, h, d, { color = 0xb9bdbb, door = 0xc6c9c6, open = false } = {}) {
  box(b, 'matte', 0x2f3234, [w / 2, 0.025, d / 2 - 0.006], [w - 0.012, 0.05, d - 0.016]);
  carcass(b, w, h - 0.05, d, 0.05, color, 2);
  const [dw, dh, y] = [w * 0.48, h - 0.05 - 0.078, 0.05 + 0.04 + (h - 0.128) / 2];
  for (const [x, z, side] of doorPlaces(w, d, open)) {
    rbox(b, 'satin', door, [x, y, z], [dw, dh, 0.013], 0.003);
    if (!open || side > 0) pull(b, x + side * (dw / 2 - 0.04), y, z + 0.0065);
  }
  lock(b, w * 0.5 + 0.03, y + 0.06, d - 0.0065);
  // name plate on the side panel
  box(b, 'metal', 0x8e9391, [w + 0.001, h - 0.075, d - 0.075], [0.003, 0.028, 0.09]);
  box(b, 'matte', 0xf0efe8, [w + 0.0022, h - 0.073, d - 0.075], [0.002, 0.016, 0.074]);
}

export function glassCabinet(b, w, h, d, y0, { color = 0xc4c7c1, open = false } = {}) {
  carcass(b, w, h, d, y0, color, 2);
  const [dw, dh, y, frame] = [w * 0.48, h - 0.079, y0 + 0.04 + (h - 0.079) / 2, 0.05];
  for (const [x, z, side] of doorPlaces(w, d, open)) {
    plane(b, 'glass', 0xffffff, [x, y, z], [dw - 2 * frame + 0.01, dh - 2 * frame + 0.01]);
    for (const s of [-1, 1]) {
      rbox(b, 'satin', color, [x + s * (dw - frame) / 2, y, z], [frame, dh, 0.014], 0.003);
      box(b, 'satin', color, [x, y + s * (dh - frame) / 2, z], [dw - 2 * frame, frame, 0.0125]);
      // rubber seal around the pane
      box(b, 'matte', 0x3a3c3b, [x + s * (dw / 2 - frame - 0.0015), y, z], [0.003, dh - 2 * frame, 0.01]);
      box(b, 'matte', 0x3a3c3b, [x, y + s * (dh / 2 - frame - 0.0015), z], [dw - 2 * frame, 0.003, 0.01]);
    }
    if (!open || side > 0) pull(b, x + side * (dw - frame) / 2, y - 0.05, z + 0.007);
  }
  lock(b, w * 0.5 + 0.022, y, d - 0.006);
}

// Four-drawer filing cabinet with card holders and let-in handles
export function filingCabinet(b, w, h, d, color, front) {
  box(b, 'satin', color, [w / 2, h / 2 + 0.02, (d - 0.02) / 2], [w, h - 0.04, d - 0.02]);
  box(b, 'matte', 0x2f3234, [w / 2, 0.02, d / 2 - 0.02], [w - 0.02, 0.04, d - 0.05]);
  plane(b, 'matte', 0x3d403d, [w / 2, h / 2 + 0.02, d - 0.0192], [w - 0.03, h - 0.075]);
  for (const x of [0.009, w - 0.009]) box(b, 'satin', color, [x, h / 2 + 0.02, d - 0.012], [0.018, h - 0.04, 0.02]);
  rbox(b, 'satin', color, [w / 2, h - 0.016, d / 2], [w + 0.002, 0.034, d + 0.004], 0.005);
  const rh = (h - 0.08) / 4;
  for (let i = 0; i < 4; i++) {
    const y = 0.045 + (i + 0.5) * rh;
    rbox(b, 'satin', front, [w / 2, y, d - 0.01], [w - 0.042, rh - 0.008, 0.022], 0.004);
    rbox(b, 'metal', 0xb4b8b4, [w / 2, y + rh * 0.24, d + 0.002], [0.11, 0.044, 0.005], 0.002);
    box(b, 'matte', 0x2d302e, [w / 2, y + rh * 0.24 - 0.004, d + 0.0042], [0.094, 0.026, 0.001]);
    box(b, 'metal', 0xa2a7a3, [w / 2, y + rh * 0.05, d + 0.0015], [0.08, 0.034, 0.003]);
    box(b, 'matte', 0xefeee6, [w / 2, y + rh * 0.05, d + 0.0028], [0.07, 0.025, 0.001]);
  }
  lock(b, w - 0.05, h - 0.058, d + 0.001);
}

// Workshop cabinet: let-in drawers with a full-width aluminium grip along the top of each
export function toolCabinet(b, w, h, d, color, front) {
  box(b, 'satin', color, [w / 2, h / 2, (d - 0.016) / 2], [w, h, d - 0.016]);
  rbox(b, 'satin', color, [w / 2, h - 0.004, d / 2], [w + 0.003, 0.012, d + 0.003], 0.004);
  const post = 0.034;
  const cw = (w - 3 * post) / 2;
  for (let i = 0; i < 3; i++) box(b, 'satin', color, [post / 2 + i * (cw + post), h / 2, d - 0.009], [post, h - 0.012, 0.018]);
  const rows = [0.13, 0.205, 0.205, 0.225];
  for (let c = 0; c < 2; c++) {
    const x = post + cw / 2 + c * (cw + post);
    for (const [y, t] of [[h - 0.03, 0.046], [0.0275, 0.055]]) box(b, 'satin', color, [x, y, d - 0.009], [cw, t, 0.018]);
    let y = h - 0.053;
    rows.forEach((rh, i) => {
      box(b, 'matte', 0x33373a, [x, y - 0.002, d - 0.0145], [cw, 0.005, 0.004]);
      box(b, 'satin', front, [x, y - rh / 2 - 0.002, d - 0.013], [cw - 0.006, rh - 0.006, 0.008]);
      rbox(b, 'metal', 0xc3c8cc, [x, y - 0.022, d + 0.002], [cw - 0.016, 0.034, 0.024], 0.007);
      box(b, 'matte', 0x54595d, [x, y - 0.0215, d + 0.0142], [cw - 0.03, 0.0015, 0.001]);
      for (const s of [-1, 1]) rbox(b, 'satin', BLACK, [x + s * (cw / 2 - 0.007), y - 0.022, d + 0.002], [0.009, 0.036, 0.026], 0.003);
      if (i === 0) box(b, 'matte', 0xe0cf86, [x, y - 0.022, d + 0.0148], [cw - 0.04, 0.024, 0.001]);
      y -= rh;
    });
    lock(b, x + cw / 2 - 0.05, h - 0.03, d);
    plane(b, 'matte', 0xe9e9e4, [x - 0.12, h + 0.0026, d - 0.09], [0.07, 0.035], [-FACE, 0, 0.1]);
  }
}

// Rack-mounted unit left on top of the tool cabinet
export function rackUnit(b, w, h, d) {
  rbox(b, 'satin', 0xe4e4dc, [w / 2, h / 2, d / 2 - 0.004], [w - 0.01, h, d - 0.008], 0.003);
  rbox(b, 'satin', 0xe9e9e2, [w / 2, h / 2, d], [w, h + 0.002, 0.008], 0.002);
  rbox(b, 'satin', 0x1a1c1e, [w * 0.3, h * 0.56, d + 0.004], [0.075, 0.055, 0.005], 0.002);
  box(b, 'satin', 0x3c4a4e, [w * 0.3, h * 0.6, d + 0.0068], [0.05, 0.02, 0.001]);
  box(b, 'matte', 0x5f7fb0, [w * 0.68, h * 0.72, d + 0.0042], [0.06, 0.009, 0.001]);
  for (const x of [0.018, w - 0.018]) for (const y of [0.025, h - 0.025]) cyl(b, 'metal', 0x9a9d9a, [x, y, d + 0.004], 0.0045, 0.004, { rot: [FACE, 0, 0], seg: 10 });
  for (const z of [0.09, 0.13, d - 0.07]) cyl(b, 'metal', 0x8d908c, [w - 0.004, h * 0.45, z], 0.004, 0.004, { rot: [0, 0, FACE], seg: 10 });
  plane(b, 'matte', 0xa5714f, [w * 0.45, h + 0.0008, d * 0.72], [0.1, 0.06], [-FACE, 0, 0]);
}

export function wireShelf(b, w, h, d, tiers) {
  for (const x of [0, w]) for (const z of [0, d]) cyl(b, 'metal', 0xc9ced2, [x, h / 2, z], 0.0125, h, { seg: 10 });
  for (const y of tiers) {
    b.within(new THREE.Matrix4().makeTranslation(w / 2, y, d / 2), () => {
      plane(b, 'wire', 0xffffff, [0, 0, 0], [w, d], [-Math.PI / 2, 0, 0]);
      for (const z of [-d / 2, d / 2]) for (const dy of [0, -0.035]) cyl(b, 'metal', 0xc9ced2, [0, dy, z], 0.004, w, { rot: [0, 0, Math.PI / 2], seg: 6 });
      for (const x of [-w / 2, w / 2]) for (const dy of [0, -0.035]) cyl(b, 'metal', 0xc9ced2, [x, dy, 0], 0.004, d, { rot: [Math.PI / 2, 0, 0], seg: 6 });
    });
  }
}

export function extinguisher(b) {
  cyl(b, 'satin', 0xc2151b, [0, 0.27, 0], 0.075, 0.42, { seg: 20 });
  ball(b, 'satin', 0xc2151b, [0, 0.48, 0], [0.15, 0.12, 0.15]);
  cyl(b, 'metal', 0x8d9093, [0, 0.56, 0], 0.018, 0.07);
  box(b, 'satin', BLACK, [0.03, 0.6, 0], [0.13, 0.02, 0.025], [0, 0, 0.25]);
  tube(b, 'satin', BLACK, [[0.02, 0.57, 0.02], [0.09, 0.5, 0.05], [0.095, 0.3, 0.05], [0.09, 0.16, 0.05]], 0.011);
  box(b, 'matte', 0xf3efe2, [0, 0.29, 0.0755], [0.08, 0.13, 0.004]);
}

export function saddleStool(b) {
  for (let i = 0; i < 5; i++) b.within(at(0, 0, 0, i * 1.2566), () => { box(b, 'metal', ALU, [0.13, 0.07, 0], [0.26, 0.022, 0.035]); ball(b, 'satin', BLACK, [0.26, 0.03, 0], [0.055, 0.055, 0.055]); });
  cyl(b, 'metal', ALU, [0, 0.33, 0], 0.022, 0.52);
  blob(b, 'leather', BLACK, [0, 0.62, 0], [0.42, 0.09, 0.36], { e: 0.7 });
  blob(b, 'leather', BLACK, [-0.16, 0.68, 0], [0.1, 0.14, 0.3], { e: 0.7 });
}

export function meetingTable(b, w, d) {
  rbox(b, 'satin', 0xb98a5c, [0, 0.74, 0], [w, 0.035, d], 0.015);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(b, 'metal', 0xb9bdc0, [x * (w / 2 - 0.1), 0.36, z * (d / 2 - 0.12)], 0.03, 0.72);
  box(b, 'satin', 0x26282b, [0, 0.775, 0], [0.1, 0.05, 0.24]);
}

