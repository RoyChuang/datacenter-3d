// Small synthesized sounds; silent until the first touch
export function createSound() {
  let ctx = null, out = null, noise = null, beat = 0, muted = false;
  const wake = () => { if (!ctx) { ctx = new (window.AudioContext ?? window.webkitAudioContext)(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ctx.destination); noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } if (ctx.state === 'suspended') ctx.resume(); };
  const env = (v, a, d, when = 0) => { const g = ctx.createGain(), t = ctx.currentTime + when; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); g.connect(out); return [g, t, t + a + d + 0.02]; };
  const tone = (from, to, v, d, { type = 'sine', when = 0, a = 0.004 } = {}) => { if (!ctx || v < 0.002) return; const [g, t, end] = env(v, a, d, when), o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + a + d); o.connect(g); o.start(t); o.stop(end); };
  const hiss = (freq, q, v, d, { when = 0, type = 'bandpass', a = 0.002 } = {}) => { if (!ctx || v < 0.002) return; const [g, t, end] = env(v, a, d, when), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; s.connect(f).connect(g); s.start(t, Math.random() * 0.8); s.stop(end); };
  return {
    wake, mute(on) { muted = on; if (out) out.gain.value = on ? 0 : 0.5; },
    step(near) { tone(95, 45, 0.5 * near, 0.14); hiss(300, 0.8, 0.12 * near, 0.07); },
    slap(near) { hiss(1500, 0.5, 0.8 * near, 0.09); tone(170, 60, 0.7 * near, 0.16); }, hurt() { tone(420, 90, 0.4, 0.3, { type: 'square' }); hiss(900, 0.6, 0.5, 0.15); },
    wind() { hiss(500, 1.2, 0.1, 0.3, { a: 0.15 }); }, curious() { tone(620, 880, 0.16, 0.16, { type: 'triangle' }); },
    start() { [0, 0.11, 0.22].forEach((w, i) => tone(520 + i * 180, 520 + i * 180, 0.3, 0.16, { type: 'square', when: w })); }, star() { [0, 0.09].forEach((w, i) => tone(780 + i * 260, 780 + i * 260, 0.28, 0.2, { type: 'square', when: w })); },
    lost() { tone(660, 440, 0.16, 0.3, { type: 'triangle' }); }, free() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.2, 0.25, { type: 'triangle', when: i * 0.08 })); },
    cup() { tone(1500, 900, 0.35, 0.25, { type: 'triangle' }); hiss(2500, 2, 0.3, 0.06); }, tap(k) { tone(500 + 700 * k, 420 + 700 * k, 0.25, 0.07, { type: 'triangle' }); hiss(3000, 3, 0.16, 0.03); }, out() { tone(300, 1200, 0.35, 0.3, { type: 'triangle' }); hiss(1800, 0.6, 0.4, 0.2); },
    bite() { hiss(2600, 1.5, 0.22, 0.05); }, done() { tone(740, 740, 0.22, 0.1, { type: 'triangle' }); tone(988, 988, 0.22, 0.2, { type: 'triangle', when: 0.09 }); }, kick() { hiss(700, 0.6, 0.7, 0.12); tone(240, 70, 0.6, 0.18); },
    spray(near) { hiss(5200, 0.7, 0.35 * near, 0.7, { a: 0.03 }); }, over() { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.97, 0.28, 0.3, { type: 'triangle', when: i * 0.17 })); }, win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.24, 0.3, { type: 'triangle', when: i * 0.1 })); },
    // A pulse that gets faster with the stars
    pulse(dt, stars, hunted) { if (!ctx || !stars) { beat = 0; return; } beat -= dt; if (beat < 0) { beat = [1, 0.52, 0.42, 0.34][stars] * (hunted ? 1 : 1.9); tone(hunted ? 110 : 82, 55, hunted ? 0.3 : 0.16, 0.16, { type: 'triangle' }); } },
  };
}
