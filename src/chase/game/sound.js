const LEVEL = 0.5, unit = (v) => (v > 0 ? Math.min(1, v) : 0); // also turns NaN into silence

// Three seconds of wings, for a loop: about 27 strokes a second, each a soft puff of air over a low thud, the strokes
// down stronger than those up and none quite like the one before. A steady tone would sound like a razor
function flaps(rate) {
  const n = rate * 3, strokes = 82, out = new Float32Array(n); let low = 0, lower = 0;
  for (let k = 0; k < strokes; k++) {
    const from = Math.round(((k + (Math.random() - 0.5) * 0.16) * n) / strokes), down = k % 2 === 0, loud = (down ? 1 : 0.6) * (0.8 + 0.4 * Math.random()), soft = (down ? 0.16 : 0.24) * (0.85 + 0.3 * Math.random()) * (44100 / rate);
    for (let i = 0, end = rate * 0.045; i < end; i++) {
      const t = i / rate, puff = Math.min(1, t / 0.007) * Math.exp(-t / 0.0105), thud = Math.min(1, t / 0.004) * Math.exp(-t / 0.013);
      low += (Math.random() * 2 - 1 - low) * soft; lower += (low - lower) * 0.03; // between about 200 and 1500 Hz
      out[(from + i + n) % n] += loud * (1.5 * (low - lower) * puff + 0.16 * Math.sin(6.283 * (down ? 120 : 150) * t * (1 - 4 * t)) * thud);
    }
  }
  return out;
}

// Small synthesized sounds; silent until the first touch
export function createSound() {
  let ctx = null, out = null, noise = null, gale = null, wings = null, beat = 0, thump = 0, stride = 0, flutter = 0, muted = false, paused = false;
  const ready = () => ctx && !paused; // what is started in a pause would all sound at once after it

  function wake() {
    if (!ctx) {
      ctx = new (window.AudioContext ?? window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = muted ? 0 : LEVEL / 2; out.connect(limiter()).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const wind = ctx.createBufferSource(); wind.buffer = noise; wind.loop = true; gale = loop(wind, 'bandpass', 420, 0.6); wind.start();
      const beats = ctx.createBufferSource(), air = flaps(ctx.sampleRate); beats.buffer = ctx.createBuffer(1, air.length, ctx.sampleRate); beats.buffer.copyToChannel(air, 0); beats.loop = true; wings = loop(beats, 'lowpass', 3200, 0.5); wings.pace = beats.playbackRate; beats.start();
    }
    if (paused) ctx.suspend(); else if (ctx.state !== 'running') ctx.resume();
  }
  // Straight up to 0.6, then bent, so that many sounds at once do not clip. Twice what comes in: the curve ends at 1
  function limiter() { const shaper = ctx.createWaveShaper(), curve = new Float32Array(2049); for (let i = 0; i < curve.length; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); curve[i] = a < 0.6 ? x : Math.sign(x) * (0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38)); } shaper.curve = curve; return shaper; }
  function loop(source, type, frequency, q) { const filter = ctx.createBiquadFilter(), gain = ctx.createGain(); filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; gain.gain.value = 0; source.connect(filter).connect(gain).connect(out); return { filter, gain: gain.gain }; }
  const glide = (param, v, time) => { if (param.goal !== v) { param.goal = v; param.setTargetAtTime(v, ctx.currentTime, time); } };
  const env = (v, a, d, when = 0) => { const g = ctx.createGain(), t = ctx.currentTime + when; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(out); return [g, t, t + a + d + 0.02]; };
  const tone = (from, to, v, d, { type = 'sine', when = 0, a = 0.004 } = {}) => { if (!ready() || !(v >= 0.002)) return; const [g, t, end] = env(v, a, d, when), o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + a + d); o.connect(g); o.start(t); o.stop(end); };
  const hiss = (freq, q, v, d, { when = 0, type = 'bandpass', a = 0.002 } = {}) => { if (!ready() || !(v >= 0.002)) return; const [g, t, end] = env(v, a, d, when), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; s.connect(f).connect(g); s.start(t, Math.random() * 1.8); s.stop(end); };
  return {
    wake, mute(on) { muted = on; if (out) out.gain.value = on ? 0 : LEVEL / 2; },
    pause(on) { paused = on; if (ctx) { if (on) ctx.suspend(); else ctx.resume(); } },
    // The roach itself, every frame. air: 0..1, how much the wind is heard; speed: m/s; wings: 0..1, the strength they have left
    move(dt, { air, speed, flying, wings: strength, walking }) {
      if (!ready()) return;
      const rush = unit(speed / 4.5), power = unit(strength); flutter += dt * 26;
      glide(gale.gain, 0.38 * unit(air), 0.07); if (air > 0) glide(gale.filter.frequency, 380 + 900 * rush, 0.1);
      // Tired wings beat slower, weaker and not evenly any more
      glide(wings.gain, flying ? (0.36 + 0.36 * power) * (power < 0.3 ? 0.65 + 0.35 * Math.sin(flutter) : 1) : 0, flying ? 0.03 : 0.05); glide(wings.pace, 0.78 + 0.26 * power + 0.08 * rush, 0.08);
      const pace = walking ? unit(speed / 1.2) : 0; stride = pace ? stride - dt * (5 + 8 * pace) : 0.5;
      if (stride < 0) { stride += 1; hiss(2300 + Math.random() * 1500, 2.2, 0.03 + 0.24 * pace * pace, 0.022); }
    },
    // The plug clicks in at the end, if it meets something, and a burst of air throws the roach after it
    shoot(holds, dart) { hiss(2600, 0.9, 0.34, 0.09); tone(1500, 420, 0.12, 0.08, { type: 'triangle' }); if (holds) hiss(3500, 0.7, 0.34, 0.03, { type: 'highpass', when: 0.07 }); if (dart) hiss(950, 0.6, 0.3, 0.26, { when: 0.07 }); },
    reel() { hiss(1500, 0.8, 0.34, 0.13); tone(500, 1300, 0.09, 0.12, { type: 'triangle' }); },
    land(hard) { const k = unit(hard); hiss(700, 0.8, 0.12 + 0.35 * k, 0.08, { type: 'lowpass' }); tone(150, 60, 0.08 + 0.25 * k, 0.09); },
    step(near) { tone(95, 45, 0.5 * near, 0.14); hiss(300, 0.8, 0.12 * near, 0.07); },
    stomp(near) { tone(120, 34, 0.9 * near, 0.26); hiss(420, 0.6, 0.55 * near, 0.13, { type: 'lowpass' }); hiss(1400, 0.6, 0.25 * near, 0.05); },
    // Somebody gets down beside the hiding place: the knee, cloth, and something that creeps up. Then eye to eye; and the stick
    kneel(near) { tone(85, 40, 0.6 * near, 0.2); hiss(900, 0.7, 0.3 * near, 0.3, { a: 0.1 }); tone(98, 104, 0.3 * near, 0.5, { type: 'triangle', a: 0.9, when: 0.15 }); tone(104, 110, 0.24 * near, 0.5, { type: 'triangle', a: 0.9, when: 0.15 }); },
    spied() { [622, 659, 932, 988].forEach((f) => tone(f * 0.97, f, 0.15, 0.75, { type: 'sawtooth', a: 0.012 })); tone(1976, 1865, 0.1, 0.5, { type: 'triangle', a: 0.01 }); tone(90, 32, 0.9, 0.7); hiss(3200, 0.6, 0.35, 0.3, { type: 'highpass' }); },
    poke(near) { hiss(900, 0.8, 0.5 * near, 0.06); tone(390, 250, 0.5 * near, 0.09, { type: 'triangle' }); tone(150, 70, 0.45 * near, 0.1); },
    slap(near) { hiss(1500, 0.5, 0.8 * near, 0.09); tone(170, 60, 0.7 * near, 0.16); }, hurt() { tone(420, 90, 0.4, 0.3, { type: 'square' }); hiss(900, 0.6, 0.5, 0.15); },
    // The world slows down; a leap aside; a blow that has missed, higher with every one in a row
    sense() { tone(92, 40, 0.55, 0.5); hiss(240, 0.8, 0.35, 0.45, { type: 'lowpass', a: 0.03 }); },
    dart() { hiss(1500, 0.7, 0.42, 0.16, { a: 0.015 }); tone(300, 900, 0.1, 0.1, { type: 'triangle' }); },
    dodged(chain, late) { const f = [523, 587, 659, 784, 880, 1047][Math.min(chain, 6) - 1]; tone(f, f, 0.24, 0.14, { type: 'triangle', when: 0.03 }); tone(f * 1.5, f * 1.5, 0.2, 0.2, { type: 'triangle', when: 0.1 }); if (late) tone(f * 2, f * 2, 0.2, 0.3, { type: 'triangle', when: 0.17 }); },
    wind() { hiss(500, 1.2, 0.1, 0.3, { a: 0.15 }); }, curious() { tone(620, 880, 0.16, 0.16, { type: 'triangle' }); },
    start() { [0, 0.11, 0.22].forEach((w, i) => tone(520 + i * 180, 520 + i * 180, 0.3, 0.16, { type: 'square', when: w })); }, star() { [0, 0.09].forEach((w, i) => tone(780 + i * 260, 780 + i * 260, 0.28, 0.2, { type: 'square', when: w })); },
    lost() { tone(660, 440, 0.16, 0.3, { type: 'triangle' }); }, fewer() { tone(523, 659, 0.14, 0.18, { type: 'triangle' }); }, free() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.2, 0.25, { type: 'triangle', when: i * 0.08 })); },
    cup() { tone(1500, 900, 0.35, 0.25, { type: 'triangle' }); hiss(2500, 2, 0.3, 0.06); }, tap(got) { const k = unit(got); tone(500 + 700 * k, 420 + 700 * k, 0.25, 0.07, { type: 'triangle' }); hiss(3000, 3, 0.16, 0.03); }, out() { tone(300, 1200, 0.35, 0.3, { type: 'triangle' }); hiss(1800, 0.6, 0.4, 0.2); },
    bite() { hiss(2600, 1.5, 0.22, 0.05); }, done() { tone(740, 740, 0.22, 0.1, { type: 'triangle' }); tone(988, 988, 0.22, 0.2, { type: 'triangle', when: 0.09 }); }, kick() { hiss(700, 0.6, 0.7, 0.12); tone(240, 70, 0.6, 0.18); },
    aboard() { hiss(1100, 0.7, 0.26, 0.07); hiss(700, 0.8, 0.2, 0.06, { when: 0.05 }); }, rustle(near) { [0, 0.09, 0.17].forEach((w) => hiss(1600 + 500 * Math.random(), 0.9, 0.2 * near, 0.06, { when: w })); }, panic(near) { [0, 0.12, 0.24, 0.36].forEach((w, i) => tone(i % 2 ? 1250 : 1000, i % 2 ? 1000 : 1250, 0.2 * near, 0.11, { type: 'triangle', when: w })); },
    fresh(near) { tone(880, 1320, 0.13 * near, 0.09, { type: 'triangle' }); tone(1320, 1760, 0.1 * near, 0.12, { type: 'triangle', when: 0.07 }); },
    cough(low) { hiss(1900, 1.1, 0.22, 0.09); tone(low ? 300 : 360, low ? 150 : 210, 0.16, 0.1, { type: 'triangle' }); },
    gun(near) { hiss(900, 0.6, 0.8 * near, 0.16); tone(300, 60, 0.6 * near, 0.17, { type: 'square' }); hiss(2600, 1.1, 0.5 * near, 0.28, { when: 0.06 }); tone(520, 190, 0.25 * near, 0.13, { type: 'triangle', when: 0.1 }); }, pump(near) { hiss(1300, 2, 0.4 * near, 0.09); tone(210, 330, 0.25 * near, 0.09, { type: 'triangle' }); },
    zap(near) { [0, 0.05, 0.1].forEach((w) => hiss(4200, 1.2, 0.5 * near, 0.045, { when: w, type: 'highpass' })); tone(130, 90, 0.35 * near, 0.18, { type: 'sawtooth' }); }, glue() { hiss(500, 1.5, 0.4, 0.1); tone(210, 120, 0.3, 0.18, { type: 'triangle' }); },
    // Something falls, rolls or is kicked; what it is made of, and how hard. And it breaks
    knock(made, k) {
      k = unit(k); const f = 0.92 + 0.16 * Math.random();
      if (made === 'china') { tone(2150 * f, 2050 * f, 0.22 * k, 0.09, { type: 'triangle' }); hiss(3800, 2, 0.2 * k, 0.03); } else if (made === 'tin') { tone(930 * f, 890 * f, 0.2 * k, 0.16, { type: 'triangle' }); tone(2310 * f, 2260 * f, 0.1 * k, 0.1); hiss(3000, 1, 0.2 * k, 0.03); }
      else if (made === 'plastic') { hiss(1900 * f, 1.3, 0.34 * k, 0.045); tone(430 * f, 260, 0.16 * k, 0.05, { type: 'triangle' }); } else if (made === 'machine') { tone(165 * f, 65, 0.5 * k, 0.15); hiss(950, 0.6, 0.4 * k, 0.08); } else hiss(430 * f, 0.7, 0.36 * k, 0.1, { type: 'lowpass' });
    },
    smash(made, k) {
      k = unit(k); const glass = made !== 'plastic'; hiss(glass ? 4600 : 2100, 0.5, 0.65 * k, glass ? 0.2 : 0.09, { type: glass ? 'highpass' : 'bandpass' }); tone(made === 'machine' ? 150 : 320, 60, 0.4 * k, 0.14);
      for (let i = 0; i < 7; i++) { const w = 0.02 + 0.3 * Math.random() ** 1.5; if (glass) { const f = 2300 + 2600 * Math.random(); tone(f, f * 0.97, 0.1 * k, 0.07, { type: 'triangle', when: w }); } else hiss(1500 + 1800 * Math.random(), 2.5, 0.25 * k, 0.025, { when: w }); }
    },
    // The great light: it gathers for `s` seconds, goes off, and is there again
    gather(s) { tone(260, 1900, 0.2, 0.06, { type: 'sawtooth', a: s }); tone(390, 2850, 0.14, 0.06, { a: s }); hiss(3400, 0.8, 0.3, 0.06, { a: s }); },
    flare() { hiss(6000, 0.5, 0.6, 0.9, { type: 'highpass' }); hiss(500, 0.7, 0.6, 0.35); tone(110, 42, 0.6, 0.5); [1568, 2093, 2637, 3136].forEach((f, i) => tone(f, f * 0.985, 0.13, 1.5 - i * 0.2, { when: i * 0.012 })); },
    bright() { [988, 1319, 1976].forEach((f, i) => tone(f, f, 0.16, 0.2, { type: 'triangle', when: i * 0.07 })); },
    spray(near) { hiss(5200, 0.7, 0.35 * near, 0.7, { a: 0.03 }); }, over() { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.28, 0.3, { type: 'triangle', when: i * 0.17 })); }, win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.24, 0.3, { type: 'triangle', when: i * 0.1 })); },
    // The heart of who hides: two beats, faster and louder the closer they look. fear: 0..1
    heart(dt, fear) { if (!ctx || fear < 0.08) { thump = 0.1; return; } thump -= dt * (0.9 + 1.5 * fear); if (thump < 0) { thump += 1; const v = 0.2 + 0.75 * fear; tone(72, 38, v, 0.12); tone(62, 34, v * 0.75, 0.14, { when: 0.15 }); } },
    // Somebody comes in through the door, and the name: a blow on a big drum. The last of them: two blows, and brass
    door() { hiss(420, 0.7, 0.5, 0.22, { type: 'lowpass' }); tone(140, 70, 0.4, 0.2); [0.3, 0.72, 1.12].forEach((w) => { tone(100, 46, 0.5, 0.13, { when: w }); hiss(1300, 0.8, 0.16, 0.05, { when: w }); }); },
    named(last) { tone(86, 30, 1, 0.9); hiss(300, 0.6, 0.6, 0.4, { type: 'lowpass' }); hiss(5200, 0.5, 0.3, 0.7, { type: 'highpass' }); (last ? [110, 131, 165, 220] : [220, 277, 330]).forEach((f) => { tone(f, f * 0.995, 0.16, last ? 1.1 : 0.6, { type: 'sawtooth', a: 0.02 }); }); if (last) { tone(72, 28, 1, 0.9, { when: 0.42 }); hiss(260, 0.6, 0.6, 0.4, { type: 'lowpass', when: 0.42 }); } },
    // The goggles have found something behind a wall: a beep, higher the surer he is. share: 0..1
    scan(share) { const f = 880 + 620 * share; tone(f, f, 0.1 + 0.1 * share, 0.06, { type: 'square' }); tone(f * 1.5, f * 1.5, 0.05 + 0.06 * share, 0.05, { type: 'square', when: 0.07 }); },
    shout(near) { [0, 0.16, 0.3, 0.46].forEach((w, i) => tone([250, 300, 270, 210][i], [290, 240, 300, 150][i], 0.28 * near, 0.13, { type: 'sawtooth', when: w, a: 0.02 })); },
    // The cable, with the teeth; and everything in the office that goes off, or comes back
    gnaw(share) { hiss(3000 + 900 * share, 2.2, 0.34, 0.04); hiss(1500, 1.4, 0.24, 0.05, { when: 0.07 }); tone(190 + 120 * share, 120, 0.14, 0.05, { type: 'triangle' }); },
    offline() { [0, 0.06, 0.11].forEach((w) => hiss(4400, 1.2, 0.5, 0.05, { when: w, type: 'highpass' })); tone(880, 55, 0.4, 0.95, { type: 'sawtooth', when: 0.12 }); tone(440, 40, 0.4, 1.1, { type: 'triangle', when: 0.12 }); [0.9, 1.06].forEach((w) => tone(330, 262, 0.2, 0.13, { type: 'square', when: w })); },
    online() { [392, 523, 784].forEach((f, i) => tone(f, f, 0.18, 0.15, { type: 'triangle', when: i * 0.1 })); },
    // The rival. rasp: its voice, low and rough; the legs on its back through the air; silk, out and where it sticks; a blow on its
    // guard; the gong of a round, and the last blow of one
    rasp(k = 1) { [0, 0.09, 0.2, 0.28].forEach((w, i) => { hiss(700 + 500 * (i % 2), 1.6, 0.36 * k, 0.1, { when: w, a: 0.02 }); tone(96 - 10 * i, 58, 0.3 * k, 0.11, { type: 'sawtooth', when: w, a: 0.02 }); }); hiss(5200, 0.6, 0.2 * k, 0.5, { type: 'highpass', a: 0.08 }); },
    stab(near) { hiss(2400, 1.1, 0.42 * near, 0.06); tone(780, 210, 0.22 * near, 0.07, { type: 'triangle' }); tone(210, 80, 0.4 * near, 0.08); }, lash(near) { hiss(1100, 0.7, 0.5 * near, 0.22, { a: 0.05 }); tone(260, 640, 0.12 * near, 0.2, { type: 'triangle', a: 0.04 }); },
    silk() { hiss(3600, 1.4, 0.36, 0.16, { a: 0.01 }); tone(1900, 700, 0.12, 0.16, { type: 'triangle' }); }, sticks() { hiss(420, 1.6, 0.6, 0.18); tone(240, 120, 0.3, 0.16); hiss(1800, 2, 0.24, 0.1, { when: 0.06 }); },
    guard() { tone(1480, 1420, 0.24, 0.12, { type: 'triangle' }); tone(2210, 2130, 0.14, 0.16, { type: 'triangle' }); hiss(3200, 1.8, 0.4, 0.05); }, thud(k) { tone(150, 48, 0.55 + 0.35 * k, 0.16 + 0.12 * k); hiss(900, 0.7, 0.5 + 0.3 * k, 0.08 + 0.06 * k); },
    lock(on) { tone(on ? 620 : 540, on ? 930 : 360, 0.2, 0.07, { type: 'triangle' }); if (on) tone(1240, 1240, 0.12, 0.05, { type: 'triangle', when: 0.06 }); },
    gong() { [196, 293, 411, 587].forEach((f, i) => tone(f, f * 0.995, 0.34 - 0.06 * i, 1.3 - 0.2 * i, { type: 'triangle' })); hiss(2600, 0.5, 0.3, 0.25); }, knockout() { tone(110, 28, 1, 1.1); hiss(300, 0.6, 0.8, 0.6, { type: 'lowpass' }); tone(660, 82, 0.3, 0.8, { type: 'sawtooth' }); },
    // A pulse that gets faster with the stars
    pulse(dt, stars, hunted) { if (!ctx || !stars) { beat = 0; return; } beat -= dt; if (beat < 0) { beat = [1, 0.52, 0.46, 0.41, 0.37, 0.33][stars] * (hunted ? 1 : 1.9); tone(hunted ? 110 : 82, 55, hunted ? 0.3 : 0.16, 0.16, { type: 'triangle' }); } },
  };
}
