// npm run office — rebuilds the office model after editing src/office/layout.js or the builders here:
// geometry (export.mjs) → Blender models and light baking (bake.py) → src/office/assets/
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const work = path.join(os.tmpdir(), 'office-bake');
const assets = path.resolve(here, '../../src/office/assets');

function findBlender() {
  if (process.env.BLENDER) return process.env.BLENDER;
  const folder = 'C:/Program Files/Blender Foundation';
  const installed = fs.existsSync(folder) ? fs.readdirSync(folder).sort().reverse().map((d) => path.join(folder, d, 'blender.exe')) : [];
  return [...installed, '/Applications/Blender.app/Contents/MacOS/Blender'].find((f) => fs.existsSync(f)) ?? 'blender';
}

function run(command, args) {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit' });
  if (error) console.error(`無法執行 ${command}：${error.message}。請安裝 Blender，或用環境變數 BLENDER 指定執行檔位置`);
  if (status !== 0) process.exit(status ?? 1);
}

run(process.execPath, [path.join(here, 'export.mjs'), work]);
run(findBlender(), ['-b', '--factory-startup', '--python-exit-code', '1', '-P', path.join(here, 'bake.py'), '--', work, ...process.argv.slice(2)]);
fs.mkdirSync(assets, { recursive: true });
for (const file of ['office.glb', 'placements.json', 'light_arch.webp', 'light_props.webp', 'light_models.webp', 'outside.webp']) {
  fs.copyFileSync(path.join(work, file), path.join(assets, file));
  console.log(file, `${Math.round(fs.statSync(path.join(assets, file)).size / 1024)} KB`);
}
