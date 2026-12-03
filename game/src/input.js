// Keyboard and mouse, in one place: the game reads `keys` (held) and
// `mouse` (position and clicks) and never touches the DOM events itself.

export function createInput(canvas) {
  const keys = new Set();
  /** Codes pressed since the last frame; a quick tap is never missed. */
  const queued = new Set();
  const mouse = { x: 0, y: 0, clicked: false, down: false };

  const code = (event) => event.code;
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    if (!event.repeat) {
      keys.add(code(event));
      queued.add(code(event));
    }
  });
  window.addEventListener('keyup', (event) => keys.delete(code(event)));
  window.addEventListener('blur', () => keys.clear());

  const toCanvas = (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  };
  canvas.addEventListener('mousemove', toCanvas);
  canvas.addEventListener('mousedown', (event) => { toCanvas(event); mouse.down = true; mouse.clicked = true; });
  window.addEventListener('mouseup', () => { mouse.down = false; });

  return {
    keys,
    mouse,
    /** True while any of the given codes is held. */
    held(...codes) { return codes.some((c) => keys.has(c)); },
    /** True if the code was pressed since the last frame; consumes it. */
    pressed(codeName) {
      if (queued.has(codeName)) { queued.delete(codeName); return true; }
      return false;
    },
    /** Call once a frame, after the input has been read, so a press is not read twice. */
    endFrame() { queued.clear(); },
    /** True if the mouse was clicked since the last frame; consumes it. */
    click() {
      if (mouse.clicked) { mouse.clicked = false; return true; }
      return false;
    },
  };
}
