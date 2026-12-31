import { Color } from 'three';
import { at, ball, blob, box, cyl, lathe, plane, quad, rbox, ring, tube } from './shapes.js';

// Things that stand on a desk (or the floor). Origin = centre of the footprint, front = +x.
const BLACK = 0x18191b;
const FACE = Math.PI / 2; // turns a +z picture to face +x

const screenMaterial = (name) => (name === 'off' ? 'screenOff' : `screen_${name}`);

export const PROPS = {
  // Computers, cups and fans are modelled in Blender (desk_items.py, desk_extras.py); only the pictures on the screens are added here
  monitor(b, { screen = 'off', w = 0.61, shell = BLACK }) {
    const s = w / 0.61;
    b.place('monitor', shell, s);
    plane(b, screenMaterial(screen), 0xffffff, [0.0072 * s, 0.2925 * s, 0], [w - 0.004, w * 0.565 - 0.004], [0, FACE, 0]);
  },
  laptop(b, { screen = 'off', stand = false, tilt = 0, color = 0xb9bdc2 }) {
    if (stand) {
      for (const z of [-0.1, 0.1]) {
        rbox(b, 'metal', 0xaeb3b8, [0, 0.055, z], [0.012, 0.13, 0.025], 0.004, [0, 0, 0.6]);
        rbox(b, 'metal', 0xaeb3b8, [0, 0.055, z], [0.012, 0.13, 0.025], 0.004, [0, 0, -0.6]);
        cyl(b, 'metal', 0x8d9297, [0, 0.055, z], 0.009, 0.03, { rot: [Math.PI / 2, 0, 0], seg: 14 });
      }
    }
    b.within(at(0, stand ? 0.11 : 0, 0), () => {
      if (screen === 'closed') { // tilt raises the back edge
        const lie = (y) => [Math.sin(tilt) * y, Math.cos(tilt) * y, 0];
        rbox(b, 'satin', color, lie(0.009), [0.225, 0.017, 0.32], 0.006, [0, 0, -tilt]);
        rbox(b, 'satin', color, lie(0.022), [0.225, 0.009, 0.32], 0.004, [0, 0, -tilt]);
        return;
      }
      b.place('laptop', color);
      const lean = 0.3; // same as the lid in desk_items.py
      const n = [Math.cos(lean), Math.sin(lean)];
      const [cx, cy] = [-0.112 - n[1] * 0.107 + n[0] * 0.0034, 0.018 + n[0] * 0.107 + n[1] * 0.0034];
      quad(b, screenMaterial(screen), 0xffffff, [cx + n[1] * 0.094, cy - n[0] * 0.094, 0.152], [0, 0, -0.304], [-n[1] * 0.19, n[0] * 0.19, 0]);
    });
  },
  keyboard(b, { color = 0x1d1e21 }) { b.place('keyboard', color); },
  mouse(b, { color = 0x1c1d20 }) { b.place('mouse', color); },
  phone(b) { rbox(b, 'satin', 0x101114, [0, 0.005, 0], [0.155, 0.009, 0.075], 0.004); },
  mat(b) {
    box(b, 'matte', 0x121317, [0.03, 0.002, 0], [0.4, 0.004, 0.86]);
    const ink = [0xe84c5a, 0x4cc1e8, 0xf0d24a, 0x7ad36b, 0xe08ae0];
    for (let i = 0; i < 26; i++) ring(b, 'matte', ink[i % 5], [-0.13 + (i * 0.137) % 0.33, 0.005, -0.38 + (i * 0.219) % 0.77], 0.014 + (i % 3) * 0.006, 0.0022, [Math.PI / 2, 0, 0]);
  },
  // Tall ones are bottles, short ones takeaway cups; h is the height seen in the video
  tumbler(b, { color = BLACK, h = 0.2, open = false }) {
    if (h >= 0.22) b.place('flask', color, h / 0.26);
    else if (h < 0.15) b.place('cup', color, h / 0.12);
    else b.place(open ? 'tumblerOpen' : 'tumbler', color, h / 0.2);
  },
  mug(b, { color = BLACK }) { b.place('mug', color); },
  fan(b, { color = 0xf0f1ef, s = 1 }) { b.place(new Color(color).getHSL({}).l < 0.5 ? 'fanDark' : 'fan', color, s); },
  floorFan(b) { b.place('fanDark', 0x2a2c30, 1.3); },
  headphones(b, { color = 0x1b1c1f }) { b.place('headphones', color); },
  // carton: brown shipping box, taped shut. Others get a printed front and a lid line.
  box(b, { size: [x, y, z], color, carton = false }) {
    rbox(b, 'matte', color, [0, y / 2, 0], [x, y, z], Math.min(x, y, z) * 0.04);
    const shade = (k) => new Color(color).multiplyScalar(k);
    if (carton) {
      plane(b, 'matte', shade(0.35), [0, y + 0.0006, 0], [0.003, z - 0.004], [-FACE, 0, 0]);
      plane(b, 'satin', 0xc9ab78, [0, y + 0.0012, 0], [0.05, z - 0.002], [-FACE, 0, 0]);
      for (const s of [-1, 1]) plane(b, 'satin', 0xc9ab78, [0, y - 0.035, s * (z / 2 + 0.0008)], [0.05, 0.07], [0, s > 0 ? 0 : Math.PI, 0]);
      plane(b, 'matte', 0xf0ede4, [x / 2 + 0.0008, y * 0.62, z * 0.12], [Math.min(0.13, z * 0.45), Math.min(0.09, y * 0.35)], [0, FACE, 0]);
      for (let i = 0; i < 4; i++) plane(b, 'matte', 0x3a3834, [x / 2 + 0.0014, y * 0.62 + Math.min(0.09, y * 0.35) * (0.3 - i * 0.2), z * 0.12], [Math.min(0.13, z * 0.45) * (0.8 - (i % 2) * 0.25), 0.004], [0, FACE, 0]);
      return;
    }
    if (y < 0.06) return;
    const light = new Color(color).lerp(new Color(0xffffff), 0.62);
    const [w, h] = [z * 0.62, y * 0.3];
    plane(b, 'matte', light, [x / 2 + 0.0007, y * 0.6, 0], [w, h], [0, FACE, 0]);
    plane(b, 'matte', shade(0.42), [x / 2 + 0.0013, y * 0.63, 0], [w * 0.7, h * 0.26], [0, FACE, 0]);
    plane(b, 'matte', shade(0.6), [x / 2 + 0.0013, y * 0.52, 0], [w * 0.45, h * 0.12], [0, FACE, 0]);
    plane(b, 'matte', shade(0.55), [x / 2 + 0.0007, y * 0.18, 0], [z * 0.8, y * 0.05], [0, FACE, 0]);
    for (const s of [-1, 1]) plane(b, 'matte', shade(0.55), [s * (x / 2 - 0.004), y + 0.0006, 0], [0.0016, z * 0.94], [-FACE, 0, 0]);
  },
  // Two-tone box standing open, its lid up at the back
  openBox(b, { size: [x, y, z], color }) {
    const t = 0.0025;
    for (const s of [-1, 1]) {
      box(b, 'matte', color, [s * (x / 2 - t / 2), y / 2, 0], [t, y, z]);
      box(b, 'matte', color, [0, y / 2, s * (z / 2 - t / 2)], [x - 2 * t, y, t]);
    }
    box(b, 'matte', 0xf2f3f0, [0, 0.003, 0], [x - 2 * t, 0.004, z - 2 * t]);
    rbox(b, 'matte', 0xf4f5f2, [-x / 2 - 0.006, y + x * 0.46, 0], [t, x * 0.96, z], 0.001, [0, 0, 0.12]);
    plane(b, 'matte', 0xf4f5f2, [x / 2 + 0.0006, y * 0.72, 0], [z, y * 0.5], [0, FACE, 0]);
    plane(b, 'matte', 0x5d8f8a, [x / 2 + 0.0012, y * 0.32, 0], [z * 0.55, y * 0.07], [0, FACE, 0]);
    for (let i = 0; i < 4; i++) rbox(b, 'satin', [0x3e7f86, 0xe7e9e6, 0xc7a36a, 0x59686c][i], [-x * 0.2 + i * x * 0.13, y * 0.62, (i % 2 ? 0.2 : -0.18) * z], [0.012, y * 0.9, z * 0.32], 0.003, [0, 0, 0.1 - i * 0.05]);
  },
  book(b, { color, h = 0.025 }) {
    box(b, 'matte', color, [0, h / 2, 0], [0.21, h, 0.15]);
    box(b, 'matte', 0xffffff, [0.03, h + 0.002, 0.03], [0.2, 0.003, 0.14], [0, 0.3, 0]);
  },
  tissue(b, { color }) { b.place('tissuePack', color); },
  backpack(b, { color, s = 1, flat = false }) { b.place(flat ? 'bagFlat' : 'backpack', color, s); },
  tote(b, { color, w = 0.27 }) { b.place('tote', color, w / 0.27); },
  paperBag(b, { color, s = 1, print }) { b.place({ marks: 'paperBagMarks', stripes: 'paperBagStripes' }[print] ?? 'paperBag', color, s); },
  plasticBag(b, { color, s = 1 }) { b.place('plasticBag', color, s); }, // 打結的半透明塑膠袋，裡面是麵包
  clothBag(b, { color, s = 1 }) { b.place('clothBag', color, s); }, // 躺著的帆布束口袋
  shopBag(b, { color, s = 1 }) { b.place('shopBag', color, s); }, // 開口的購物袋，塞著雜物
  tornPack(b, { color, s = 1 }) { b.place('tornPack', color, s); }, // 上緣撕開的大包裝
  cloth(b, { color, s = 1 }) { b.place('clothPile', color, s); },
  // Foam seat cushion lying on the bag beneath it
  cushion(b) { b.within(at(0, 0.128, 0), () => b.place('wedgeCushion', 0x9a6fa8)); },
  neckPillow(b) { b.place('neckPillow', 0x9fd0e6); },
  bin(b, { color, r, h }) { cyl(b, 'satin', color, [0, h / 2, 0], r * 0.82, h, { top: r, open: true }); cyl(b, 'satin', color, [0, 0.01, 0], r * 0.8, 0.01); ring(b, 'satin', color, [0, h, 0], r, 0.007, [Math.PI / 2, 0, 0]); },
  kettle(b) { b.place('jug', 0x202226); },
  purifier(b) { b.place('purifier'); },
  aircooler(b) { b.place('airCooler'); },
  tower(b) { b.place('tower'); },
  // The green bag of Kuai Kuai on top of the PC keeps it running
  snack(b, { color, y = 0, s = 1 }) { b.within(at(0, y, 0), () => b.place(color ? 'snackBag' : 'kuaikuai', color, s)); },
  cable(b, { color = BLACK }) {
    tube(b, 'satin', color, [[-0.12, 0.05, -0.12], [-0.02, 0.008, -0.04], [0.1, 0.006, 0.02], [0.05, 0.007, 0.12], [-0.06, 0.006, 0.08], [0.02, 0.012, -0.02], [0.16, 0.006, 0.05]], 0.004);
    rbox(b, 'satin', color, [0.17, 0.015, 0.06], [0.1, 0.028, 0.045], 0.006);
  },
  stand(b) { b.place('laptopStand'); },
  briefcase(b) { b.place('briefcase'); },
  spray(b) {
    lathe(b, 'satin', 0xb8141c, [0, 0, 0], [[0, 0], [0.021, 0], [0.0225, 0.002], [0.0225, 0.118], [0.021, 0.126], [0.012, 0.136], [0.011, 0.14]]);
    lathe(b, 'satin', 0xf2f0ea, [0, 0, 0], [[0.0229, 0.035], [0.0229, 0.085]]);
    lathe(b, 'satin', BLACK, [0, 0.138, 0], [[0.013, 0], [0.013, 0.014], [0.0055, 0.017], [0.0055, 0.03], [0, 0.03]]);
    rbox(b, 'satin', BLACK, [0.006, 0.174, 0], [0.034, 0.013, 0.013], 0.004);
    lathe(b, 'satin', 0x3585d8, [-0.03, 0, -0.06], [[0, 0], [0.033, 0], [0.035, 0.003], [0.035, 0.075], [0.03, 0.084], [0.019, 0.088], [0.019, 0.092]]);
    lathe(b, 'satin', 0xf2f3f2, [-0.03, 0.09, -0.06], [[0.021, 0], [0.021, 0.016], [0.019, 0.018], [0, 0.018]]);
  },
  jar(b) {
    lathe(b, 'glass', 0xffffff, [0, 0, 0], [[0, 0.001], [0.041, 0.001], [0.045, 0.006], [0.045, 0.085], [0.042, 0.095], [0.04, 0.1]], { seg: 24 });
    lathe(b, 'matte', 0x9b6a3c, [0, 0.004, 0], [[0, 0], [0.041, 0], [0.042, 0.004], [0.042, 0.05], [0, 0.054]], { seg: 20 });
    lathe(b, 'satin', 0xc99a5c, [0, 0.099, 0], [[0, 0], [0.043, 0], [0.044, 0.002], [0.044, 0.016], [0.042, 0.018], [0, 0.018]], { seg: 24 });
    lathe(b, 'matte', 0xf1efe8, [0, 0, 0], [[0.0454, 0.03], [0.0454, 0.062]], { seg: 24 });
  },
  // Labelled tin and two photo cards in clear stands
  tin(b) {
    b.place('foodTin', 0xb9983f);
    for (const [z, c] of [[0.1, 0x7fb6a8], [0.2, 0x8fc0cf]]) {
      box(b, 'matte', c, [-0.012, 0.045, z], [0.002, 0.088, 0.078], [0, 0, 0.16]);
      box(b, 'matte', 0xf4f2ec, [0.004, 0.026, z], [0.002, 0.046, 0.072], [0, 0, 0.16]);
      for (const s of [-1, 1]) box(b, 'matte', s < 0 ? 0x5d4a3f : 0xa98a78, [0.0056, 0.027, z + s * 0.017], [0.0012, 0.032, 0.028], [0, 0, 0.16]);
      rbox(b, 'satin', 0xe3e8ea, [0.002, 0.003, z], [0.034, 0.006, 0.08], 0.002);
    }
  },
  cans(b) { for (let i = 0; i < 6; i++) b.within(at((i % 2) * 0.069 + (i >> 1) * 0.005, 0, (i >> 1) * 0.071 - 0.07, i * 1.3), () => b.place('can', 0xcfd3d6)); },
  cards(b) { for (let i = 0; i < 3; i++) box(b, 'matte', [0xf2c84c, 0xe86a5c, 0xf6f5ef][i], [i * 0.03, 0.05, 0], [0.004, 0.1, 0.075], [0, 0, 0.18]); },
  bottles(b, { color }) {
    const c = color ? [color, color] : [0xe7efe9, 0xd1a24a, 0x7f9f6a];
    c.forEach((k, i) => {
      const [x, z, h] = [(i % 2) * 0.05, i * 0.06 - 0.06, 0.1 + (i % 2) * 0.02];
      lathe(b, 'satin', k, [x, 0, z], [[0, 0], [0.018, 0], [0.0205, 0.003], [0.0205, h - 0.02], [0.018, h - 0.009], [0.0105, h - 0.002], [0.01, h + 0.003]]);
      lathe(b, 'matte', new Color(k).lerp(new Color(0xffffff), 0.6), [x, 0, z], [[0.0209, h * 0.22], [0.0209, h * 0.64]]);
      lathe(b, 'satin', i % 2 ? 0x2c2d2f : 0xf5f5f2, [x, h, z], [[0.0125, 0], [0.0125, 0.017], [0.0115, 0.019], [0, 0.019]]);
    });
  },
  // Little animal figures: body, head, ears, eyes and feet
  figures(b) {
    [0xe9b53a, 0xd8763a, 0xf0dfc5, 0x6aa9cf].forEach((c, i) => b.within(at((i % 2) * 0.045, 0, (i - 1.5) * 0.05, (i - 1.5) * 0.35), () => {
      lathe(b, 'satin', c, [0, 0, 0], [[0, 0], [0.013, 0], [0.0165, 0.005], [0.016, 0.018], [0.011, 0.033], [0, 0.036]], { seg: 14 });
      ball(b, 'satin', c, [0.001, 0.045, 0], [0.032, 0.029, 0.034]);
      ball(b, 'satin', 0xf7efe0, [0.0125, 0.0415, 0], [0.011, 0.012, 0.017]);
      for (const s of [-1, 1]) {
        ball(b, 'satin', c, [-0.002, 0.0605, s * 0.0105], i % 2 ? [0.007, 0.018, 0.009] : [0.007, 0.011, 0.012]);
        ball(b, 'satin', 0x17181a, [0.0145, 0.0495, s * 0.007], [0.004, 0.005, 0.004]);
        ball(b, 'satin', c, [0.011, 0.004, s * 0.009], [0.015, 0.009, 0.011]);
        ball(b, 'satin', c, [0.007, 0.022, s * 0.015], [0.012, 0.014, 0.008]);
      }
    }));
  },
  // Boxed collectible figures with red hair
  heroes(b) {
    box(b, 'matte', 0x8f2c26, [0, 0.05, 0], [0.12, 0.1, 0.26]);
    for (const z of [-0.07, 0.05]) {
      cyl(b, 'satin', 0x23262c, [0, 0.145, z], 0.02, 0.09, { top: 0.026 });
      ball(b, 'satin', 0xf0cdb2, [0, 0.21, z], [0.045, 0.045, 0.045]);
      blob(b, 'satin', 0xd23327, [-0.006, 0.228, z], [0.062, 0.05, 0.064], { e: 0.9, lump: 0.15 });
    }
  },
};
