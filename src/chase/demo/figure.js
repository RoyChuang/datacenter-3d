import { V } from '../../rider/body.js';

// Joints of a colleague of 1.7 m, shared by the model (scripts/chase/people.mjs) and the animation (person.js)
export const B = { hip: 0.93, hipX: 0.095, spine: 0.15, chest: 0.2, neck: 0.215, head: 0.085, shoulder: [0.185, 0.145], arm: [0.28, 0.25], leg: [0.43, 0.42], ankle: 0.075 };
export const SIDE = [['L', 1], ['R', -1]];
export const NAMES = ['hip', 'spine', 'chest', 'neck', 'head', 'browL', 'browR', 'mouth', 'phone', ...SIDE.flatMap(([n]) => ['upper', 'fore', 'hand', 'thigh', 'shin', 'foot', 'slip'].map((k) => k + n))];
// Colours are numbered so that every person can be dressed differently
export const SLOT = { skin: 0, shirt: 1, pants: 2, sock: 3, hair: 4, dark: 5, white: 6, lip: 7, blue: 8, strap: 9, badge: 10 };
export const at = (x, y, z) => V(x, y, z);
