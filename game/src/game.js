// game.js — state machine (menu / countdown / race / pause / results),
// race setup, lap + checkpoint logic, positions, particles, camera and
// the screenshot "shot" setups. Rendering lives in render.js.

import { CANVAS_W, CANVAS_H, TOTAL_LAPS, TRACKS, CARS, RIVALS, CHECKPOINTS } from './config.js';
import { buildTrack, pointAt, nearestSample, minimapPoints } from './track.js';
import { makeCar, stepCar, forwardSpeed } from './car.js';
import { makeDriver, driveAI, raceProgress } from './ai.js';
import { makeRng, shuffle } from './random.js';
import { buildDecor, drawWorld, drawHUD, drawMenu, drawResults, drawPause } from './render.js';
import { SoundEngine } from './audio.js';

const CONFETTI_COLORS = ['#fbbf24', '#22d3ee', '#e11d48', '#84cc16', '#8b5cf6', '#f97316'];

export class Game {
  constructor(canvas, input, params) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = input;
    this.sound = new SoundEngine();
    this.params = params || {};
    this.time = 0;
    this.state = 'menu';
    this.frozen = false; // screenshot mode: render a fixed frame
    this.totalLaps = Number(this.params.laps) || TOTAL_LAPS;

    this.carIndex = 0;
    this.trackIndex = 0;
    this.carDefs = CARS;
    this.trackDefs = TRACKS;
    this.trackPreviews = TRACKS.map((t) => minimapPoints(buildTrack(t)));

    // UI helper shared with render.js: clickable rects + mouse position.
    this.ui = {
      hot: [],
      mouseIn: (x, y, w, h) => {
        const m = this.input.mouse;
        return m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
      },
    };

    this.camera = { x: 0, y: 0, shake: 0 };
    this.particles = [];
    this.skids = [];
    this.raceTime = 0;
    this.bestLap = null;
    this.playerPosition = 8;
    this.lapFlash = 0;
    this.lapFlashText = '';
    this.countdownT = 0;
    this.countdownLit = 0;
    this.lastBeep = -1;
    this.standings = [];
    this.track = null;
    this.trackDef = TRACKS[0];
    this.decor = [];
    this.cars = [];
    this.drivers = [];
    this.player = null;
    this.prevRear = null;
    this.smokeTimer = 0;
    this.shot = this.params.shot || null;
    this.seed = Number(this.params.seed) || 20261202;

    if (this.shot) this.applyShot(this.shot);
  }

  // ------------------------------------------------------------ setup ----

  setupRace() {
    this.trackDef = TRACKS[this.trackIndex];
    this.track = buildTrack(this.trackDef);
    this.decor = buildDecor(this.track);
    const rng = makeRng(this.seed);
    const carDef = CARS[this.carIndex];
    const rivalDefs = shuffle(rng, RIVALS).map((r) => ({
      ...r,
      topSpeed: 600 + rng() * 60,
      accel: 300 + rng() * 60,
      brake: 500,
      grip: 5.5 + rng() * 2.5,
      steer: 2.5,
      length: 46,
      width: 24,
    }));

    // Grid: 8 slots behind the start line, two columns, player last (P8).
    this.cars = [];
    this.drivers = [];
    const slots = [];
    for (let i = 0; i < 8; i++) {
      const row = Math.floor(i / 2);
      const col = i % 2;
      slots.push({ s: -50 - row * 62, side: col === 0 ? -30 : 30 });
    }
    // Player goes in the last slot; rivals fill the rest by skill order.
    const order = rivalDefs.map((d, i) => ({ def: d, rival: d, slot: slots[i] }));
    order.push({ def: carDef, rival: null, slot: slots[7] });
    for (const entry of order) {
      const pos = pointAt(this.track, this.track.total + entry.slot.s);
      const nx = -Math.sin(pos.angle);
      const ny = Math.cos(pos.angle);
      const car = makeCar(entry.def, pos.x + nx * entry.slot.side, pos.y + ny * entry.slot.side, pos.angle);
      car.s = ((entry.slot.s % this.track.total) + this.track.total) % this.track.total;
      car.progress = entry.slot.s;
      car.prevS = car.s;
      car.name = entry.rival ? entry.rival.name : 'You';
      this.cars.push(car);
      if (entry.rival) {
        this.drivers.push(makeDriver(entry.rival, rng));
      } else {
        this.drivers.push(null);
        this.player = car;
      }
    }
    this.raceTime = 0;
    this.bestLap = null;
    this.lapFlash = 0;
    this.playerPosition = 8;
    this.particles = [];
    this.skids = [];
    this.prevRear = null;
    this.countdownT = 0;
    this.countdownLit = 0;
    this.lastBeep = -1;
    this.standings = [];
    this.camera.x = this.player.x;
    this.camera.y = this.player.y;
    this.camera.shake = 0;
  }

  startRace() {
    this.setupRace();
    this.state = 'countdown';
    this.sound.ensure();
  }

  // ------------------------------------------------------ screenshot mode ----

  applyShot(name) {
    this.trackIndex = 0;
    this.carIndex = 0;
    this.frozen = true;
    if (name === 'grid') {
      this.setupRace();
      this.state = 'countdown';
      this.countdownT = 1.85; // two red lights lit
      this.countdownLit = 2;
      return;
    }
    if (name === 'cover') {
      this.setupRace();
      this.state = 'race';
      this.raceTime = 62.4;
      this.bestLap = 41.2;
      // Player on the start straight, just before the finish line, at speed.
      this.placeCarAt(this.player, this.track.total - 170, 0, 520);
      this.player.lapTimes = [41.2];
      this.player.lap = 1;
      this.player.progress = this.track.total - 170;
      const rivals = this.cars.filter((c) => c !== this.player);
      rivals.forEach((car, i) => {
        this.placeCarAt(car, this.track.total - 340 - i * 130, i % 2 === 0 ? -26 : 26, 470 + i * 12);
        car.lap = 1;
      });
      this.updatePositions();
      this.snapCamera();
      return;
    }
    if (name === 'drift') {
      this.setupRace();
      this.state = 'race';
      this.raceTime = 88.0;
      this.bestLap = 40.6;
      // Hairpin on Ember Coast, near control point (920, 520).
      const near = nearestSample(this.track, 920, 520);
      const hairpinS = this.track.cum[near.index];
      this.placeCarAt(this.player, hairpinS, 10, 380);
      this.player.drifting = true;
      this.player.lap = 2;
      this.player.lapTimes = [40.6];
      this.player.progress = this.track.total + hairpinS;
      // Seed skid marks along the curve behind the player.
      for (let i = 1; i <= 16; i++) {
        const p = pointAt(this.track, hairpinS - i * 16);
        const nx = -Math.sin(p.angle);
        const ny = Math.cos(p.angle);
        const bx = p.x + nx * 14;
        const by = p.y + ny * 14;
        const q = pointAt(this.track, hairpinS - (i + 1) * 16);
        const qx = q.x + -Math.sin(q.angle) * 14;
        const qy = q.y + Math.cos(q.angle) * 14;
        this.skids.push({ x1: bx, y1: by, x2: qx, y2: qy, life: 1 });
      }
      for (let i = 0; i < 10; i++) {
        this.particles.push({
          type: 'smoke', x: this.player.x - Math.cos(this.player.angle) * (20 + i * 9),
          y: this.player.y - Math.sin(this.player.angle) * (20 + i * 9) + (i % 3 - 1) * 12,
          vx: 0, vy: 0, life: 0.8, maxLife: 0.8, size: 14 + i,
        });
      }
      this.updatePositions();
      this.snapCamera();
      return;
    }
    if (name === 'finish') {
      this.setupRace();
      this.state = 'results';
      this.raceTime = 119.2;
      this.player.lapTimes = [40.8, 39.5, 38.9];
      this.player.totalTime = 119.2;
      this.player.bestLap = 38.9;
      this.bestLap = 38.9;
      const order = this.cars.filter((c) => c !== this.player);
      this.standings = this.cars.map((car) => {
        const isPlayer = car === this.player;
        const idx = isPlayer ? 0 : 1 + order.indexOf(car);
        return {
          name: car.name,
          color: car.def.color,
          isPlayer,
          totalTime: 119.2 + idx * 2.4 + (idx === 0 ? 0 : 0.7),
          bestLap: 38.9 + idx * 0.8,
        };
      }).sort((a, b) => a.totalTime - b.totalTime);
      for (let i = 0; i < 90; i++) {
        this.particles.push({
          type: 'confetti', x: 200 + Math.random() * 880, y: 60 + Math.random() * 200,
          vx: (Math.random() - 0.5) * 40, vy: 30 + Math.random() * 60,
          life: 2, maxLife: 2, size: 8 + Math.random() * 8,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length], rot: Math.random() * Math.PI,
        });
      }
      return;
    }
    // Unknown shot name: fall back to the menu.
    this.frozen = false;
  }

  placeCarAt(car, s, side, speed) {
    const pos = pointAt(this.track, s);
    const nx = -Math.sin(pos.angle);
    const ny = Math.cos(pos.angle);
    car.x = pos.x + nx * side;
    car.y = pos.y + ny * side;
    car.angle = pos.angle;
    car.vx = Math.cos(pos.angle) * speed;
    car.vy = Math.sin(pos.angle) * speed;
    car.speed = speed;
    car.s = pos.s;
    car.prevS = pos.s;
    car.sampleIndex = pos.index;
  }

  snapCamera() {
    this.camera.x = this.player.x + this.player.vx * 0.25;
    this.camera.y = this.player.y + this.player.vy * 0.25;
  }

  // ------------------------------------------------------------ update ----

  update(dt) {
    this.time += dt;
    // Global keys, available in every state.
    if (this.input.wasPressed('m', 'M')) {
      this.sound.setMuted(!this.sound.muted);
    }
    if (this.input.wasPressed('p', 'P')) {
      if (this.state === 'race') this.state = 'pause';
      else if (this.state === 'pause') this.state = 'race';
    }
    if (this.input.wasPressed('r', 'R')) {
      if (this.state === 'race' || this.state === 'pause' || this.state === 'results') {
        this.startRace();
      }
    }
    if (this.input.keys.size > 0 || this.input.mouse.clicked) this.sound.ensure();

    if (this.state === 'menu') this.updateMenu();
    else if (this.state === 'countdown') this.updateCountdown(dt);
    else if (this.state === 'race') this.updateRace(dt);
    else if (this.state === 'pause') this.updatePause();
    else if (this.state === 'results') this.updateResults();

    this.updateParticles(dt);
    this.updateSkids(dt);
    this.input.endFrame();
  }

  updateMenu() {
    const click = this.input.mouse.clicked;
    if (click) {
      for (const h of this.ui.hot) {
        if (click.x >= h.x && click.x <= h.x + h.w && click.y >= h.y && click.y <= h.y + h.h) {
          if (h.action.type === 'car') this.carIndex = h.action.index;
          else if (h.action.type === 'track') this.trackIndex = h.action.index;
          else if (h.action.type === 'start') this.startRace();
        }
      }
    }
    if (this.input.wasPressed('ArrowLeft')) this.carIndex = (this.carIndex + 2) % 3;
    if (this.input.wasPressed('ArrowRight')) this.carIndex = (this.carIndex + 1) % 3;
    if (this.input.wasPressed('ArrowUp')) this.trackIndex = (this.trackIndex + 2) % 3;
    if (this.input.wasPressed('ArrowDown')) this.trackIndex = (this.trackIndex + 1) % 3;
    if (this.input.wasPressed('Enter', ' ')) this.startRace();
  }

  updateCountdown(dt) {
    if (!this.frozen) {
      this.countdownT += dt;
      const lit = Math.min(3, Math.floor(this.countdownT / 0.9));
      if (lit !== this.countdownLit) {
        this.countdownLit = lit;
        if (lit < 3) this.sound.countdownBeep(false);
        else this.sound.countdownBeep(true);
      }
      if (this.countdownT >= 3.6) {
        this.state = 'race';
        this.raceTime = 0;
        for (const car of this.cars) car.lapStart = 0;
      }
    }
    // Cars sit on the grid, engines idling.
    this.sound.update(0, false, false);
  }

  updateRace(dt) {
    if (!this.frozen) this.raceTime += dt;
    const ctl = this.input.driveControls();
    const frozenCtl = { throttle: 0, brake: 0, reverse: 0, steer: 0, handbrake: false };

    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      const isPlayer = car === this.player;
      const c = this.frozen ? frozenCtl : isPlayer ? ctl : driveAI(car, this.drivers[i], this.track, this.player, this.raceTime, dt);
      const prevS = car.s;
      if (!this.frozen) {
        car.drifting = !!c.handbrake && Math.abs(forwardSpeed(car)) > 140;
        stepCar(car, c, this.track, dt);
      } else {
        car.speed = forwardSpeed(car);
      }

      // Continuous progress (unwrapped across the start line).
      let delta = car.s - prevS;
      if (delta < -this.track.total / 2) delta += this.track.total;
      else if (delta > this.track.total / 2) delta -= this.track.total;
      if (!this.frozen) car.progress += delta;

      // Drift feel: skid marks + smoke from the rear wheels.
      if (car.drifting && isPlayer && !this.frozen) {
        const bx = car.x - Math.cos(car.angle) * car.def.length * 0.4;
        const by = car.y - Math.sin(car.angle) * car.def.length * 0.4;
        if (this.prevRear) {
          this.skids.push({ x1: this.prevRear.x, y1: this.prevRear.y, x2: bx, y2: by, life: 1 });
          if (this.skids.length > 500) this.skids.shift();
        }
        this.prevRear = { x: bx, y: by };
        this.smokeTimer -= dt;
        if (this.smokeTimer <= 0) {
          this.smokeTimer = 0.03;
          this.particles.push({
            type: 'smoke', x: bx, y: by, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
            life: 0.9, maxLife: 0.9, size: 10 + Math.random() * 8,
          });
        }
      } else if (!car.drifting && isPlayer) {
        this.prevRear = null;
      }

      // Wall scrape: sparks + a small camera shake.
      if (car.scrape > 0.15 && isPlayer) {
        this.camera.shake = Math.min(9, car.scrape * 9);
        for (let k = 0; k < 5; k++) {
          this.particles.push({
            type: 'spark', x: car.x + (Math.random() - 0.5) * 20, y: car.y + (Math.random() - 0.5) * 20,
            vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260,
            life: 0.4, maxLife: 0.4, size: 3 + Math.random() * 3,
          });
        }
      }
      // Boost trail.
      if (car.boosting && isPlayer && !this.frozen) {
        this.particles.push({
          type: 'spark', x: car.x - Math.cos(car.angle) * 26, y: car.y - Math.sin(car.angle) * 26,
          vx: -Math.cos(car.angle) * 120, vy: -Math.sin(car.angle) * 120,
          life: 0.3, maxLife: 0.3, size: 4,
        });
      }

      // Lap + checkpoint logic (skipped for finished cars and frozen shots).
      if (!this.frozen && !car.finished) this.updateLap(car);
    }

    // Camera follows the player with velocity lookahead.
    const look = 0.3;
    const tx = this.player.x + this.player.vx * look;
    const ty = this.player.y + this.player.vy * look;
    const k = 1 - Math.exp(-4.5 * dt);
    this.camera.x += (tx - this.camera.x) * k;
    this.camera.y += (ty - this.camera.y) * k;
    this.camera.shake *= Math.exp(-6 * dt);

    if (this.lapFlash > 0) this.lapFlash -= dt;
    this.updatePositions();

    const ratio = Math.min(1, Math.abs(this.player.speed) / this.player.def.topSpeed);
    this.sound.update(ratio, this.player.drifting, true);

    // Player finished: build the standings and show results.
    if (this.player.finished && !this.frozen) {
      this.finishRace();
    }
  }

  updateLap(car) {
    const total = this.track.total;
    // Checkpoints: each one is an arc-distance threshold inside the lap.
    // A lap only counts once every checkpoint was passed in order.
    const lapStartProgress = (car.lap - 1) * total;
    const intoLap = car.progress - lapStartProgress;
    while (car.nextCheckpoint < CHECKPOINTS) {
      const cpS = ((car.nextCheckpoint + 1) / CHECKPOINTS) * total;
      if (intoLap >= cpS) car.nextCheckpoint++;
      else break;
    }
    // Finish line: full lap and every checkpoint passed.
    if (intoLap >= total && car.nextCheckpoint >= CHECKPOINTS) {
      const lapTime = this.raceTime - car.lapStart;
      car.lapTimes.push(lapTime);
      if (car === this.player) {
        if (this.bestLap == null || lapTime < this.bestLap) this.bestLap = lapTime;
        this.lapFlash = 1.6;
        this.lapFlashText = car.lap + 1 >= this.totalLaps ? 'FINAL LAP' : `LAP ${car.lap + 1}`;
      }
      car.lap++;
      car.lapStart = this.raceTime;
      car.nextCheckpoint = 0;
      if (car.lap > this.totalLaps) {
        car.finished = true;
        car.totalTime = this.raceTime;
      }
    }
  }

  updatePositions() {
    const rank = (car) => (car.finished ? 1e12 - car.totalTime * 1000 : raceProgress(car, this.track));
    const sorted = this.cars.slice().sort((a, b) => rank(b) - rank(a));
    this.playerPosition = sorted.indexOf(this.player) + 1;
  }

  finishRace() {
    // Rivals still out there get an estimated total from their pace.
    for (const car of this.cars) {
      if (!car.finished) {
        const remaining = Math.max(0, this.totalLaps * this.track.total - car.progress);
        const pace = Math.max(220, Math.abs(car.speed) || 300);
        car.totalTime = this.raceTime + remaining / pace;
      }
    }
    const rank = (car) => car.totalTime;
    this.standings = this.cars.slice().sort((a, b) => rank(a) - rank(b)).map((car) => ({
      name: car === this.player ? 'You' : car.name,
      color: car.def.color,
      isPlayer: car === this.player,
      totalTime: car.totalTime,
      bestLap: car.lapTimes.length ? Math.min(...car.lapTimes) : null,
    }));
    this.state = 'results';
    this.sound.fanfare();
    if (this.playerPosition === 1) {
      for (let i = 0; i < 120; i++) {
        this.particles.push({
          type: 'confetti', x: this.player.x + (Math.random() - 0.5) * 500, y: this.player.y + (Math.random() - 0.5) * 300,
          vx: (Math.random() - 0.5) * 60, vy: 40 + Math.random() * 80,
          life: 2.5, maxLife: 2.5, size: 8 + Math.random() * 8,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length], rot: Math.random() * Math.PI,
        });
      }
    }
  }

  updatePause() {
    this.sound.update(0, false, false);
  }

  updateResults() {
    const click = this.input.mouse.clicked;
    if (click) {
      for (const h of this.ui.hot) {
        if (click.x >= h.x && click.x <= h.x + h.w && click.y >= h.y && click.y <= h.y + h.h) {
          if (h.action.type === 'again') this.startRace();
          else if (h.action.type === 'menu') this.state = 'menu';
        }
      }
    }
    if (this.input.wasPressed('Enter')) this.startRace();
    if (this.input.wasPressed('Escape', 'c', 'C')) this.state = 'menu';
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.type === 'confetti') {
        p.vy += 60 * dt;
        p.rot = (p.rot || 0) + dt * 3;
      }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
  }

  updateSkids(dt) {
    for (const m of this.skids) m.life -= dt * 0.12;
    this.skids = this.skids.filter((m) => m.life > 0);
  }

  // ------------------------------------------------------------- render ----

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    if (this.state === 'menu') {
      drawMenu(ctx, this);
      return;
    }
    if (this.state === 'results') {
      drawWorld(ctx, this);
      drawResults(ctx, this);
      return;
    }
    drawWorld(ctx, this);
    drawHUD(ctx, this);
    if (this.state === 'pause') drawPause(ctx);
  }

  // Debug handle for automated play-tests (read-only snapshot).
  debugState() {
    return {
      state: this.state,
      lap: this.player ? this.player.lap : 0,
      position: this.playerPosition,
      speed: this.player ? Math.round(Math.abs(this.player.speed)) : 0,
      raceTime: Math.round(this.raceTime * 10) / 10,
      totalLaps: this.totalLaps,
      track: this.trackDef ? this.trackDef.name : null,
      cars: this.cars.map((c) => ({
        name: c.name, lap: c.lap, progress: Math.round(c.progress),
        finished: c.finished, speed: Math.round(Math.abs(c.speed)),
      })),
    };
  }
}
