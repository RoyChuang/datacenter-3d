// node scripts/rider/build.mjs — models the rider in Blender (model.py), bakes its textures (bake.py) and writes
// src/rider/assets: rider.glb, one skinned mesh per material on a flat skeleton (src/rider/body.js), and the pictures.
// About two minutes. Run it again after editing body.js or the two scripts; with `cloak` it only draws the cloak anew.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BONES } from '../../src/rider/body.js';
import { findBlender } from '../office/blender.mjs';
import { pack } from './glb.mjs';
import { OUT, rest, write } from './skeleton.mjs';

const started = Date.now(), only = process.argv.slice(2), assets = path.resolve(import.meta.dirname, '../../src/rider/assets');
const blender = (script) => execFileSync(findBlender(), ['-b', '--factory-startup', '--python-exit-code', '1', '-P', path.join(import.meta.dirname, script), '--', OUT, ...only], { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 28 });
const done = (what) => console.log(what, `${((Date.now() - started) / 1000).toFixed(0)} s`);

fs.mkdirSync(assets, { recursive: true });
if (!only.includes('glb')) {
  if (!only.length) { write(); blender('model.py'); done('modelled'); }
  blender('bake.py'); done('baked');
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.webp')) fs.copyFileSync(path.join(OUT, f), path.join(assets, f));
}

const { glb, triangles } = await pack(OUT, 'rider', BONES, rest());
fs.writeFileSync(path.join(assets, 'rider.glb'), glb);
console.log(`rider.glb ${Math.round(glb.byteLength / 1024)} KB, ${triangles} triangles, ${BONES.length} bones; pictures ${fs.readdirSync(OUT).filter((f) => f.endsWith('.webp')).map((f) => `${f} ${Math.round(fs.statSync(path.join(OUT, f)).size / 1024)}`).join(', ')} KB`); done('all');
