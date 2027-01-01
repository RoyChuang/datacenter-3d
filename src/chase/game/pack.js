// Opens what scripts/chase/build.mjs wrote: { meta, arrays: { name: typed array } }
const TYPES = { Uint8Array, Uint16Array, Uint32Array, Float32Array };
export function open(buffer) {
  const size = new DataView(buffer).getUint32(0, true), { arrays, ...meta } = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))), out = {};
  for (const [name, type, at, length] of arrays) out[name] = new TYPES[type](buffer, 4 + size + at, length);
  return { meta, arrays: out };
}
export async function load(url, progress = () => {}) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  let got = 0;
  const count = new TransformStream({ transform(chunk, c) { got += chunk.length; progress(got); c.enqueue(chunk); } });
  return open(await new Response(r.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
