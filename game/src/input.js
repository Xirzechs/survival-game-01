// Keyboard and mouse, read once a frame. Held keys steer; pressed keys fire once
// and are consumed, so a single tap never builds two campfires.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, clicked: false, down: false };
    this.onFirstGesture = null;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.key.toLowerCase());
      this.keys.add(e.key.toLowerCase());
      if (this.onFirstGesture) { const f = this.onFirstGesture; this.onFirstGesture = null; f(); }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.mouse.down = true;
      this.mouse.clicked = true;
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
      if (this.onFirstGesture) { const f = this.onFirstGesture; this.onFirstGesture = null; f(); }
    });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });
  }

  held(key) {
    return this.keys.has(key);
  }

  wasPressed(key) {
    return this.pressed.has(key);
  }

  /** Movement wish from WASD or the arrow keys, -1..1 on each axis. */
  move() {
    let mx = 0;
    let my = 0;
    if (this.held('a') || this.held('arrowleft')) mx -= 1;
    if (this.held('d') || this.held('arrowright')) mx += 1;
    if (this.held('w') || this.held('arrowup')) my -= 1;
    if (this.held('s') || this.held('arrowdown')) my += 1;
    return { mx, my };
  }

  /** Clear the one-shot presses after the frame has read them. */
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }
}
