// main.js — boot: wire the canvas, input and game together and run the
// animation loop. No network, no libraries, plain ES modules.

import { Game } from './game.js';
import { Input } from './input.js';
import { CANVAS_W, CANVAS_H } from './config.js';

const canvas = document.getElementById('game');
canvas.width = CANVAS_W;
canvas.height = CANVAS_H;

const params = new URLSearchParams(window.location.search);
const game = new Game(canvas, new Input(canvas), {
  shot: params.get('shot'),
  seed: params.get('seed'),
  laps: params.get('laps'),
});

// Read-only debug snapshot for automated play-tests.
window.__race = {
  state: () => game.debugState(),
  game,
};

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  game.update(dt);
  game.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
