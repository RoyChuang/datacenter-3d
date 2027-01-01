// Stick on the left half of the screen, view on the right half, buttons; or keyboard and mouse.
// more: further keys, { KeyR: 'name of a button' }; far: how far out the stick has to be pulled to dash, 1 = its rim
export function createInput(canvas, more = {}, far = 0.97) {
  const keys = new Set(), down = new Set(), once = new Set(), turn = [0, 0], stick = document.querySelector('#stick'), knob = stick.firstElementChild;
  const api = { touched: false, read };
  const KEY = { Space: 'jump', KeyK: 'kick', KeyF: 'line', KeyH: 'henshin', KeyE: 'eat', KeyT: 'slow', ...more };
  let thumb = null, drag = null;
  const press = (n) => { api.touched = true; if (!down.has(n)) once.add(n); down.add(n); };

  addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (KEY[e.code]) { e.preventDefault(); press(KEY[e.code]); } else if (/^(Key[WASD]|Arrow|Shift)/.test(e.code)) { api.touched = true; keys.add(e.code); } });
  addEventListener('keyup', (e) => { keys.delete(e.code); down.delete(KEY[e.code]); });
  addEventListener('blur', () => { keys.clear(); down.clear(); });
  for (const b of document.querySelectorAll('#pads button')) {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); press(b.id); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { b.classList.remove('on'); down.delete(b.id); });
    b.addEventListener('click', (e) => { if (e.detail === 0) { press(b.id); down.delete(b.id); } }); // from the keyboard
  }
  canvas.addEventListener('pointerdown', (e) => {
    api.touched = true; canvas.setPointerCapture(e.pointerId);
    if (e.pointerType !== 'mouse' && e.clientX < innerWidth / 2 && !thumb) { thumb = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, out: 0 }; stick.style.left = `${e.clientX}px`; stick.style.top = `${e.clientY}px`; } else if (!drag) drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  canvas.addEventListener('pointermove', (e) => {
    if (thumb?.id === e.pointerId) { const x = (e.clientX - thumb.x) / 52, y = (e.clientY - thumb.y) / 52, l = Math.max(1, Math.hypot(x, y)); thumb.out = Math.hypot(x, y); thumb.dx = x / l; thumb.dy = y / l; knob.style.transform = `translate(${thumb.dx * 40}px, ${thumb.dy * 40}px)`; }
    if (drag?.id === e.pointerId) { turn[0] += (e.clientX - drag.x) * 0.006; turn[1] += (e.clientY - drag.y) * 0.005; drag.x = e.clientX; drag.y = e.clientY; }
  });
  for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, (e) => { if (thumb?.id === e.pointerId) { thumb = null; knob.style.transform = stick.style.left = stick.style.top = ''; } if (drag?.id === e.pointerId) drag = null; });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  function read() {
    const k = (...c) => (c.some((x) => keys.has(x)) ? 1 : 0), x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + (thumb?.dx ?? 0), y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - (thumb?.dy ?? 0);
    const out = { x, y, dash: !!k('ShiftLeft', 'ShiftRight') || (thumb?.out ?? 0) > far, jump: once.has('jump'), held: down.has('jump'), kick: once.has('kick'), line: down.has('line'), henshin: once.has('henshin'), eat: down.has('eat'), slow: once.has('slow'), down: new Set(down), once: new Set(once), turn: [...turn] };
    once.clear(); turn[0] = turn[1] = 0;
    return out;
  }
  return api;
}
