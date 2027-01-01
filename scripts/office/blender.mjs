import fs from 'node:fs';
import path from 'node:path';

export function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const folder = 'C:/Program Files/Blender Foundation';
  const installed = fs.existsSync(folder) ? fs.readdirSync(folder).sort().reverse().map((d) => path.join(folder, d, 'blender.exe')) : [];
  return [...installed, '/Applications/Blender.app/Contents/MacOS/Blender'].find((f) => fs.existsSync(f)) ?? 'blender';
}
