const LEVEL = 0.5, unit = (v) => (v > 0 ? Math.min(1, v) : 0); // also turns NaN into silence

// Small synthesized sounds; silent until the first touch
export function createSound() {
  let ctx = null, out = null, noise = null, gale = null, wings = null, beat = 0, stride = 0, flutter = 0, muted = false, paused = false;
  const ready = () => ctx && !paused; // what is started in a pause would all sound at once after it

  function wake() {
    if (!ctx) {
      ctx = new (window.AudioContext ?? window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = muted ? 0 : LEVEL / 2; out.connect(limiter()).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const wind = ctx.createBufferSource(); wind.buffer = noise; wind.loop = true; gale = loop(wind, 'bandpass', 420, 0.6); wind.start();
      const pair = [0, 1].map(() => { const o = ctx.createOscillator(); o.type = 'sawtooth'; return o; }); wings = loop(pair[0], 'lowpass', 850, 0.7); pair[1].connect(wings.filter); wings.pitch = pair.map((o) => o.frequency); pair.forEach((o) => o.start());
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
      const rush = unit(speed / 4.5), power = unit(strength); flutter += dt * 42;
      glide(gale.gain, 0.38 * unit(air), 0.07); if (air > 0) glide(gale.filter.frequency, 380 + 900 * rush, 0.1);
      // Tired wings beat slower, weaker and not evenly any more
      glide(wings.gain, flying ? (0.035 + 0.065 * power) * (power < 0.3 ? 0.7 + 0.3 * Math.sin(flutter) : 1) : 0, flying ? 0.03 : 0.05); wings.pitch.forEach((f, i) => glide(f, (88 + 40 * power) * (1 + 0.027 * i), 0.06));
      const pace = walking ? unit(speed / 1.2) : 0; stride = pace ? stride - dt * (5 + 8 * pace) : 0.5;
      if (stride < 0) { stride += 1; hiss(2300 + Math.random() * 1500, 2.2, 0.03 + 0.24 * pace * pace, 0.022); }
    },
    shoot() { hiss(2600, 0.9, 0.34, 0.09); tone(1500, 420, 0.12, 0.08, { type: 'triangle' }); hiss(3500, 0.7, 0.34, 0.03, { type: 'highpass', when: 0.07 }); }, // the plug clicks in at the end
    reel() { hiss(1500, 0.8, 0.34, 0.13); tone(500, 1300, 0.09, 0.12, { type: 'triangle' }); },
    land(hard) { const k = unit(hard); hiss(700, 0.8, 0.12 + 0.35 * k, 0.08, { type: 'lowpass' }); tone(150, 60, 0.08 + 0.25 * k, 0.09); },
    step(near) { tone(95, 45, 0.5 * near, 0.14); hiss(300, 0.8, 0.12 * near, 0.07); },
    slap(near) { hiss(1500, 0.5, 0.8 * near, 0.09); tone(170, 60, 0.7 * near, 0.16); }, hurt() { tone(420, 90, 0.4, 0.3, { type: 'square' }); hiss(900, 0.6, 0.5, 0.15); },
    wind() { hiss(500, 1.2, 0.1, 0.3, { a: 0.15 }); }, curious() { tone(620, 880, 0.16, 0.16, { type: 'triangle' }); },
    start() { [0, 0.11, 0.22].forEach((w, i) => tone(520 + i * 180, 520 + i * 180, 0.3, 0.16, { type: 'square', when: w })); }, star() { [0, 0.09].forEach((w, i) => tone(780 + i * 260, 780 + i * 260, 0.28, 0.2, { type: 'square', when: w })); },
    lost() { tone(660, 440, 0.16, 0.3, { type: 'triangle' }); }, free() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.2, 0.25, { type: 'triangle', when: i * 0.08 })); },
    cup() { tone(1500, 900, 0.35, 0.25, { type: 'triangle' }); hiss(2500, 2, 0.3, 0.06); }, tap(got) { const k = unit(got); tone(500 + 700 * k, 420 + 700 * k, 0.25, 0.07, { type: 'triangle' }); hiss(3000, 3, 0.16, 0.03); }, out() { tone(300, 1200, 0.35, 0.3, { type: 'triangle' }); hiss(1800, 0.6, 0.4, 0.2); },
    bite() { hiss(2600, 1.5, 0.22, 0.05); }, done() { tone(740, 740, 0.22, 0.1, { type: 'triangle' }); tone(988, 988, 0.22, 0.2, { type: 'triangle', when: 0.09 }); }, kick() { hiss(700, 0.6, 0.7, 0.12); tone(240, 70, 0.6, 0.18); },
    spray(near) { hiss(5200, 0.7, 0.35 * near, 0.7, { a: 0.03 }); }, over() { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.28, 0.3, { type: 'triangle', when: i * 0.17 })); }, win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.24, 0.3, { type: 'triangle', when: i * 0.1 })); },
    // A pulse that gets faster with the stars
    pulse(dt, stars, hunted) { if (!ctx || !stars) { beat = 0; return; } beat -= dt; if (beat < 0) { beat = [1, 0.52, 0.42, 0.34][stars] * (hunted ? 1 : 1.9); tone(hunted ? 110 : 82, 55, hunted ? 0.3 : 0.16, 0.16, { type: 'triangle' }); } },
  };
}
