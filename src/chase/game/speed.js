import * as THREE from 'three';

// What it looks like to go fast: from so many m/s on, in the air, everything towards the edge of the picture is smeared along
// the way it goes by, in the colours of the rainbow, and dust flies past. Around the roach the picture stays sharp.
// The smear is laid over the finished picture, so nothing else changes as it sets in, and it costs nothing below that speed.
export const FAST = { from: 2.2, full: 3.4 }; // m/s, where it begins and where there is no more to come. A jump does 1.9, a line up to 4.3, a dive more
const EASE = [9, 5]; // 1/s in which it comes and goes
const SMEAR = 0.24, SHARP = [0.15, 0.72]; // share of the way to where it is going; from the roach, as a share of the way from the middle to a corner: sharp up to the first, all of it from the second on
const DUST = 70, BOX = 1.3, TRAIL = 0.022; // how many, in a cube with sides of so many m round the eye; s that each one leaves behind it
const { clamp, smoothstep } = THREE.MathUtils, gentle = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const COVER = /* glsl */ `varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLUR = /* glsl */ `
  uniform sampler2D picture; uniform vec3 flow; uniform vec2 centre; uniform float amount, aspect; varying vec2 at;
  void main() {
    vec2 wide = vec2(aspect, 1.0), way = (flow.xy - at * flow.z) * wide; // to the point where everything comes from, or the other way
    float far = length((at - centre) * wide) / length(wide), edge = amount * smoothstep(${SHARP[0].toFixed(2)}, ${SHARP[1].toFixed(2)}, far);
    way *= edge * ${SMEAR.toFixed(2)} * 0.5 / max(1.0, length(way) / 1.4) / wide;
    float shift = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); // noise instead of steps
    vec3 sum = vec3(0.0), all = vec3(0.0); vec2 from = at * 0.5 + 0.5;
    for (int i = 0; i < SAMPLES; i++) {
      float t = (float(i) + shift) / float(SAMPLES); vec3 share = clamp(1.6 - abs(vec3(t, t - 0.5, t - 1.0)) * 2.4, 0.15, 1.0); // red is smeared least, blue most
      sum += texture2D(picture, from + way * t).rgb * share; all += share;
    }
    gl_FragColor = vec4(sum / all, 1.0);
  }`;
// Each speck stands still in the room, and comes in again on the other side as soon as it is behind
const SPECK = /* glsl */ `
  uniform vec3 eye, pace; uniform float aspect, pixel; attribute vec4 seed; varying vec3 tint; varying vec2 on;
  void main() {
    vec3 p = (fract(seed.xyz - eye / ${BOX.toFixed(1)}) - 0.5) * ${BOX.toFixed(1)}; float d = length(p);
    vec4 a = projectionMatrix * viewMatrix * vec4(eye + p, 1.0), b = projectionMatrix * viewMatrix * vec4(eye + p - pace * ${TRAIL} * (0.6 + 0.8 * seed.w), 1.0);
    on = position.xy; float k = smoothstep(0.1, 0.2, d) * (1.0 - smoothstep(0.45, 0.65, d)); tint = mix(vec3(1.0, 0.72, 0.42), vec3(0.75, 0.92, 1.0), step(0.55, seed.w)) * k;
    if (a.w < 0.02 || b.w < 0.02 || k <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 along = (b.xy / b.w - a.xy / a.w) * vec2(aspect, 1.0); along /= max(1e-5, length(along));
    vec4 c = mix(a, b, position.y); c.xy += vec2(-along.y / aspect, along.x) * position.x * max(0.0016 * (0.5 + seed.w), pixel * c.w) ; gl_Position = c;
  }`;
const GLOW = /* glsl */ `uniform float amount; varying vec3 tint; varying vec2 on; void main() { gl_FragColor = vec4(tint * amount * (1.0 - abs(on.x)) * (1.0 - on.y) * 1.3, 1.0); }`;

export function createSpeed(renderer, scene, samples = 10) {
  const amount = { value: 0 }, aspect = { value: 1 }, flow = new THREE.Vector3(), going = new THREE.Vector3(), centre = new THREE.Vector2(), eye = new THREE.Vector3(), size = new THREE.Vector2(), P = new THREE.Vector4(); let picture = null;
  const over = new THREE.Scene(), lens = new THREE.Camera(), sheet = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const blur = new THREE.ShaderMaterial({ vertexShader: COVER, fragmentShader: BLUR, defines: { SAMPLES: samples }, uniforms: { picture: { value: null }, flow: { value: flow }, centre: { value: centre }, amount, aspect }, depthTest: false, depthWrite: false, toneMapped: false }), cover = new THREE.Mesh(sheet, blur); cover.frustumCulled = false; over.add(cover);
  const speck = new THREE.InstancedBufferGeometry(); speck.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); speck.setIndex([0, 1, 2, 0, 2, 3]); speck.instanceCount = DUST;
  speck.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: DUST * 4 }, Math.random), 4));
  const dust = new THREE.Mesh(speck, new THREE.ShaderMaterial({ vertexShader: SPECK, fragmentShader: GLOW, uniforms: { eye: { value: eye }, pace: { value: going }, pixel: { value: 0.002 }, aspect, amount }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })); dust.frustumCulled = false; dust.renderOrder = 6; dust.visible = false; scene.add(dust);
  renderer.compile(over, lens);

  return {
    get amount() { return amount.value; },
    // -1..1: to which side of the view it goes
    get side() { return clamp(flow.x / 1.5, -1, 1); },
    update(dt, hero, camera, on = true) {
      const goal = on && !gentle && !hero.grounded ? smoothstep(hero.speed, FAST.from, FAST.full) : 0, was = amount.value;
      amount.value = was + (goal - was) * (1 - Math.exp(-dt * EASE[goal > was ? 0 : 1])); if (amount.value < 0.01) { amount.value *= goal ? 1 : 0; dust.visible = false; return; }
      dust.visible = true; if (hero.speed > 0.5) going.lerp(hero.velocity, was < 0.02 ? 1 : 1 - Math.exp(-dt * 12));
      eye.copy(camera.position); aspect.value = camera.aspect; dust.material.uniforms.pixel.value = 1.2 / innerHeight;
      P.set(going.x, going.y, going.z, 0).divideScalar(going.length() || 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix); flow.set(P.x, P.y, P.w);
      P.set(hero.position.x, hero.position.y, hero.position.z, 1).applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix); if (P.w > 0.01) centre.set(clamp(P.x / P.w, -1, 1), clamp(P.y / P.w, -1, 1));
    },
    // After everything else has been drawn
    draw() {
      if (amount.value < 0.01) return;
      renderer.getDrawingBufferSize(size); if (picture?.image.width !== size.x || picture.image.height !== size.y) { picture?.dispose(); picture = blur.uniforms.picture.value = new THREE.FramebufferTexture(size.x, size.y); picture.minFilter = picture.magFilter = THREE.LinearFilter; }
      renderer.copyFramebufferToTexture(picture); renderer.render(over, lens);
    },
  };
}
