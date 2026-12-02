// input.js — keyboard + mouse. Keyboard state is a live set; the game
// polls it every frame. Mouse clicks are queued once and consumed by the
// menu / results screens.

const GAME_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ',
  'w', 'W', 'a', 'A', 's', 'S', 'd', 'D', 'p', 'P', 'r', 'R', 'm', 'M',
]);

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set(); // keys pressed since last poll, then cleared
    this.mouse = { x: 0, y: 0, clicked: null };
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.key)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.key);
        this.pressed.add(e.key);
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * canvas.width;
      this.mouse.y = ((e.clientY - r.top) / r.height) * canvas.height;
    });
    canvas.addEventListener('mousedown', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * canvas.width;
      this.mouse.y = ((e.clientY - r.top) / r.height) * canvas.height;
      this.mouse.clicked = { x: this.mouse.x, y: this.mouse.y };
    });
  }

  down(...names) {
    return names.some((k) => this.keys.has(k));
  }

  // True once per physical press.
  wasPressed(...names) {
    return names.some((k) => this.pressed.has(k));
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = null;
  }

  // Driving controls, read as a plain object by car.js.
  driveControls() {
    return {
      throttle: this.down('ArrowUp', 'w', 'W') ? 1 : 0,
      brake: this.down('ArrowDown', 's', 'S') ? 1 : 0,
      reverse: this.down('ArrowDown', 's', 'S') ? 1 : 0,
      steer: (this.down('ArrowLeft', 'a', 'A') ? -1 : 0) + (this.down('ArrowRight', 'd', 'D') ? 1 : 0),
      handbrake: this.down(' '),
    };
  }
}
