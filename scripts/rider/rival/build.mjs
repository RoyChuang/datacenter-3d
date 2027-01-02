// The rival for the game: node scripts/rider/rival/build.mjs <a Python that has bpy>. Its skeleton (pose.mjs), its fine parts
// (spider.py), the thin ones with the pictures baked (game.py), and src/rider/assets: rival.glb and rival-*.webp. About ten
// minutes; with `glb` or `thin` behind it, only from there on
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BONES, rest as whole } from '../../../src/rider/rival-body.js';
import { pack } from '../glb.mjs';
import { rest } from '../skeleton.mjs';

const [python, from] = process.argv.slice(2), here = import.meta.dirname, folder = path.resolve(here, '../../../node_modules/.cache/rival'), assets = path.resolve(here, '../../../src/rider/assets');
const run = (program, script) => execFileSync(program, [path.join(here, script)], { stdio: 'inherit' });
if (from !== 'glb') { run(process.execPath, 'pose.mjs'); if (from !== 'thin') run(python, 'spider.py'); run(python, 'game.py'); }
for (const f of fs.readdirSync(folder)) if (f.endsWith('.webp')) fs.copyFileSync(path.join(folder, f), path.join(assets, `rival-${f}`));
const { glb, triangles } = await pack(folder, 'rival', BONES, whole(rest()));
fs.writeFileSync(path.join(assets, 'rival.glb'), glb);
console.log(`rival.glb ${Math.round(glb.byteLength / 1024)} KB, ${triangles} triangles, ${BONES.length} bones; pictures ${fs.readdirSync(assets).filter((f) => /^rival.*webp$/.test(f)).map((f) => `${f} ${Math.round(fs.statSync(path.join(assets, f)).size / 1024)}`).join(', ')} KB`);
