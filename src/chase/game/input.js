// Keyboard and mouse, or touch: the left thumb moves, the right one looks, also while it holds one of the buttons.
// The mouse is locked; where the browser refuses that (embedded ones do), its plain movement turns the view, and the view
// keeps turning while the pointer rests near an edge of the picture.
const MOVE = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const PRESS = { Space: 'jump', KeyF: 'line', KeyK: 'kick', KeyC: 'lie', KeyQ: 'sun' };
const BUTTON = ['line', null, 'kick']; // of the mouse
const MOUSE = 0.0024; // rad per pixel
const FINGER = 0.006;
const EDGE = 0.1; // part of the picture in which a mouse that is not locked keeps turning the view
const EDGE_TURN = 2.4; // rad/s
const STICK = 52; // px of full deflection
const DASH = 1.45; // and how much further out it dashes
const clamp = (v) => Math.max(-1, Math.min(1, v));

export function createInput(canvas) {
  const stick = document.querySelector('#stick'), knob = stick.firstElementChild;
  const keys = new Set(), down = new Map(), once = new Set(); // down: what is held -> by what
  const thumb = { id: null, x: 0, y: 0, dx: 0, dy: 0, out: 0 }, look = { id: null, x: 0, y: 0 };
  const pointer = { free: false, x: null, y: 0, armed: false }; // free: a mouse that could not be locked; armed: it has left the margins since the start
  const locked = () => document.pointerLockElement === canvas;
  let active = false, turn = 0, tilt = 0;

  const press = (name, by) => { if (!down.has(name)) once.add(name); down.set(name, by); };
  const release = (by) => { for (const [name, who] of down) if (who === by) down.delete(name); };

  addEventListener('keydown', (e) => {
    if (!active || e.ctrlKey || e.metaKey || e.altKey) return;
    if (PRESS[e.code]) press(PRESS[e.code], e.code); else if (MOVE[e.code] || e.code.startsWith('Shift')) keys.add(e.code); else return;
    e.preventDefault();
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); release(e.code); });
  // The click that asks for the lock is not a shot yet
  canvas.addEventListener('mousedown', (e) => { if (active && BUTTON[e.button] && (locked() || pointer.free)) press(BUTTON[e.button], `mouse${e.button}`); });
  addEventListener('mouseup', (e) => release(`mouse${e.button}`));
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (!active) return;
    if (e.pointerType === 'mouse') { if (!locked() && !pointer.free) lock(); return; }
    if (e.clientX < innerWidth * 0.45 && thumb.id === null) {
      Object.assign(thumb, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, out: 0 });
      stick.style.left = `${e.clientX}px`; stick.style.top = `${e.clientY}px`;
    } else if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
  });
  for (const button of document.querySelectorAll('#pads button, #sun')) {
    button.addEventListener('pointerdown', (e) => {
      if (!active) return;
      e.preventDefault();
      button.classList.add('on');
      press(button.id, e.pointerId);
      if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
    });
    for (const type of ['pointerup', 'pointercancel']) button.addEventListener(type, () => button.classList.remove('on'));
  }
  addEventListener('pointermove', (e) => {
    if (!active) return;
    if (e.pointerType === 'mouse') {
      if (locked()) { turn -= e.movementX * MOUSE; tilt += e.movementY * MOUSE; return; }
      if (pointer.free && pointer.x !== null) { turn -= (e.clientX - pointer.x) * MOUSE; tilt += (e.clientY - pointer.y) * MOUSE; }
      Object.assign(pointer, { x: e.clientX, y: e.clientY, armed: pointer.armed || !(margin(e.clientX, innerWidth) || margin(e.clientY, innerHeight)) });
    } else if (e.pointerId === thumb.id) {
      const x = (e.clientX - thumb.x) / STICK, y = (e.clientY - thumb.y) / STICK, out = Math.hypot(x, y), k = 1 / Math.max(1, out);
      Object.assign(thumb, { dx: x * k, dy: y * k, out });
      knob.style.transform = `translate(${thumb.dx * 40}px, ${thumb.dy * 40}px)`;
    } else if (e.pointerId === look.id) {
      turn -= (e.clientX - look.x) * FINGER; tilt += (e.clientY - look.y) * FINGER;
      Object.assign(look, { x: e.clientX, y: e.clientY });
    }
  });
  const lift = (e) => {
    release(e.pointerId);
    if (e.pointerId === look.id) look.id = null;
    if (e.pointerId === thumb.id) dropThumb();
  };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
  document.documentElement.addEventListener('mouseleave', () => { pointer.x = null; });
  document.addEventListener('pointerlockchange', () => { if (locked()) pointer.free = false; });

  function dropThumb() { Object.assign(thumb, { id: null, dx: 0, dy: 0, out: 0 }); knob.style.transform = stick.style.left = stick.style.top = ''; }

  function lock() {
    const ask = (refused) => { try { canvas.requestPointerLock()?.catch?.(refused); } catch { refused(); } };
    // It is also refused for a second after Esc, therefore a second try
    ask(() => { pointer.free = true; setTimeout(() => { if (active && !locked()) ask(() => {}); }, 1300); });
  }

  // -1..1: how far into the margin at the low or the high end
  const margin = (x, size) => Math.max(0, 1 - (size - x) / (size * EDGE)) - Math.max(0, 1 - x / (size * EDGE));

  return {
    lock, locked,
    setActive(on) {
      active = on;
      keys.clear(); down.clear(); once.clear(); dropThumb();
      look.id = null; turn = tilt = 0;
      Object.assign(pointer, { x: null, armed: false });
      if (!on && locked()) document.exitPointerLock();
    },
    // What happened since the last call. x to the right, y ahead; turn to the left, tilt downwards (rad)
    read(dt) {
      let x = thumb.dx, y = -thumb.dy;
      for (const code of keys) if (MOVE[code]) { x += MOVE[code][0]; y += MOVE[code][1]; }
      if (pointer.free && pointer.armed && pointer.x !== null && !locked()) { turn -= margin(pointer.x, innerWidth) * EDGE_TURN * dt; tilt += margin(pointer.y, innerHeight) * dt; }
      const out = { x: clamp(x), y: clamp(y), dash: keys.has('ShiftLeft') || keys.has('ShiftRight') || thumb.out > DASH, jump: once.has('jump'), fly: down.has('jump'), kick: once.has('kick'), line: down.has('line'), lie: down.has('lie'), sun: once.has('sun'), turn, tilt };
      once.clear(); turn = tilt = 0;
      return out;
    },
  };
}
