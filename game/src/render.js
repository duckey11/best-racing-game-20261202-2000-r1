// render.js — everything drawn on the canvas: the world (ground, track,
// start line, boost strips, skid marks, particles, cars), the HUD, the
// menu, the countdown, the pause overlay and the results screen.
// All art is drawn from code; there are no image assets.

import { CANVAS_W, CANVAS_H, KMH, TOTAL_LAPS } from './config.js';
import { pointAt, nearestSample, minimapPoints } from './track.js';
import { makeRng, range } from './random.js';

// ---------------------------------------------------------------- helpers --

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.-';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

function trackSeed(track) {
  let h = 7;
  for (const ch of track.def.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

// ------------------------------------------------------------ decorations --
// Deterministic scenery scattered outside the road: palms and umbrellas on
// the beach, pines and peaks in the mountains, lit blocks in the city.
export function buildDecor(track) {
  const rng = makeRng(trackSeed(track));
  const items = [];
  const b = track.bounds;
  const kind = track.def.decor;
  const count = kind === 'city' ? 46 : 64;
  let tries = 0;
  while (items.length < count && tries < count * 12) {
    tries++;
    const x = range(rng, b.minX - 120, b.maxX + 120);
    const y = range(rng, b.minY - 120, b.maxY + 120);
    if (nearestSample(track, x, y).dist < track.halfWidth + 70) continue;
    if (kind === 'beach') {
      items.push({ kind: rng() < 0.55 ? 'palm' : 'umbrella', x, y, s: range(rng, 0.8, 1.4), rot: rng() * Math.PI * 2 });
    } else if (kind === 'mountain') {
      items.push({ kind: rng() < 0.5 ? 'pine' : 'rock', x, y, s: range(rng, 0.8, 1.8), rot: rng() * Math.PI * 2 });
    } else {
      items.push({ kind: 'building', x, y, s: range(rng, 0.7, 1.5), rot: 0, lit: rng() });
    }
  }
  return items;
}

function drawDecorItem(ctx, it) {
  ctx.save();
  ctx.translate(it.x, it.y);
  ctx.rotate(it.rot || 0);
  if (it.kind === 'palm') {
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 5 * it.s;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -26 * it.s);
    ctx.stroke();
    ctx.fillStyle = '#2f7d32';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 12 * it.s, -28 * it.s + Math.sin(a) * 5, 15 * it.s, 5 * it.s, a, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (it.kind === 'umbrella') {
    ctx.fillStyle = '#ff7043';
    ctx.beginPath();
    ctx.arc(0, 0, 16 * it.s, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff3e0';
    ctx.beginPath();
    ctx.arc(0, 0, 16 * it.s, Math.PI * 1.25, Math.PI * 1.75);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#8d6e63';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 14 * it.s);
    ctx.stroke();
  } else if (it.kind === 'pine') {
    ctx.fillStyle = '#1b4d2e';
    ctx.beginPath();
    ctx.moveTo(0, -30 * it.s);
    ctx.lineTo(16 * it.s, 6 * it.s);
    ctx.lineTo(-16 * it.s, 6 * it.s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2e7d32';
    ctx.beginPath();
    ctx.moveTo(0, -20 * it.s);
    ctx.lineTo(12 * it.s, 10 * it.s);
    ctx.lineTo(-12 * it.s, 10 * it.s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d4037';
    ctx.fillRect(-3 * it.s, 8 * it.s, 6 * it.s, 10 * it.s);
  } else if (it.kind === 'rock') {
    ctx.fillStyle = '#6b7280';
    ctx.beginPath();
    ctx.moveTo(0, -22 * it.s);
    ctx.lineTo(20 * it.s, 12 * it.s);
    ctx.lineTo(-18 * it.s, 14 * it.s);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#9ca3af';
    ctx.beginPath();
    ctx.moveTo(0, -22 * it.s);
    ctx.lineTo(8 * it.s, 10 * it.s);
    ctx.lineTo(-8 * it.s, 12 * it.s);
    ctx.closePath();
    ctx.fill();
  } else if (it.kind === 'building') {
    const w = 60 * it.s;
    const h = 46 * it.s;
    ctx.fillStyle = '#232733';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = it.lit > 0.5 ? '#ffd54f' : '#37e0ff';
    for (let wy = -h / 2 + 8; wy < h / 2 - 6; wy += 12) {
      for (let wx = -w / 2 + 8; wx < w / 2 - 6; wx += 14) {
        if (((wx * 7 + wy * 13) % 5) < 2) ctx.fillRect(wx, wy, 7, 8);
      }
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------------- cars --

export function drawCar(ctx, car, isPlayer) {
  const def = car.def;
  const L = def.length;
  const W = def.width;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(2, 3, L / 2 + 2, W / 2 + 3, 0, 0, Math.PI * 2);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#111';
  const wy = W / 2 - 2;
  const wx = L / 2 - 9;
  ctx.fillRect(-wx - 4, -wy - 3, 10, 6);
  ctx.fillRect(wx - 5, -wy - 3, 10, 6);
  ctx.fillRect(-wx - 4, wy - 3, 10, 6);
  ctx.fillRect(wx - 5, wy - 3, 10, 6);
  // Body by silhouette.
  ctx.fillStyle = def.color;
  ctx.strokeStyle = def.dark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (def.shape === 'longnose') {
    ctx.moveTo(-L / 2, -W / 2 + 4);
    ctx.lineTo(L / 2 - 8, -W / 2);
    ctx.lineTo(L / 2, -W / 4);
    ctx.lineTo(L / 2, W / 4);
    ctx.lineTo(L / 2 - 8, W / 2);
    ctx.lineTo(-L / 2, W / 2 - 4);
    ctx.quadraticCurveTo(-L / 2 - 4, 0, -L / 2, -W / 2 + 4);
  } else if (def.shape === 'boxy') {
    rr(ctx, -L / 2, -W / 2, L, W, 4);
  } else {
    rr(ctx, -L / 2, -W / 2, L, W, 11);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Cabin / windshield.
  ctx.fillStyle = 'rgba(20,30,45,0.85)';
  if (def.shape === 'boxy') {
    ctx.fillRect(-6, -W / 2 + 4, 16, W - 8);
    ctx.fillStyle = def.light;
    ctx.fillRect(-2, -W / 2 + 4, 3, W - 8);
  } else {
    ctx.beginPath();
    ctx.ellipse(2, 0, 11, W / 2 - 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(180,220,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(7, 0, 5, W / 2 - 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Spoiler for the fast shapes, roof stripe for the boxy one.
  if (def.shape !== 'boxy') {
    ctx.fillStyle = def.dark;
    ctx.fillRect(-L / 2 - 2, -W / 2 - 1, 5, W + 2);
  } else {
    ctx.fillStyle = def.light;
    ctx.fillRect(-L / 2 + 4, -2, L - 10, 4);
  }
  // Headlights.
  ctx.fillStyle = '#fff9c4';
  ctx.fillRect(L / 2 - 3, -W / 2 + 3, 3, 4);
  ctx.fillRect(L / 2 - 3, W / 2 - 7, 3, 4);
  // Player marker: white ring so the eye finds its own car.
  if (isPlayer) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, L / 2 + 7, W / 2 + 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

// ------------------------------------------------------------------ world --

export function drawWorld(ctx, game) {
  const track = game.track;
  const def = track.def;
  const cam = game.camera;

  ctx.save();
  // Camera: follow the player with lookahead, plus a decaying shake.
  const shx = (Math.random() * 2 - 1) * cam.shake;
  const shy = (Math.random() * 2 - 1) * cam.shake;
  ctx.translate(CANVAS_W / 2 - cam.x + shx, CANVAS_H / 2 - cam.y + shy);

  // Ground.
  ctx.fillStyle = def.ground;
  ctx.fillRect(cam.x - CANVAS_W, cam.y - CANVAS_H, CANVAS_W * 2, CANVAS_H * 2);
  // Sea / sand band on Ember Coast, drawn as a big soft shape off-track.
  if (def.decor === 'beach') {
    ctx.fillStyle = def.sea;
    ctx.beginPath();
    ctx.ellipse(1900, 2100, 2100, 420, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(1900, 2060, 1900, 300, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const it of game.decor) drawDecorItem(ctx, it);

  // Track: edge, asphalt, centre dashes.
  if (!track.path) {
    const p = new Path2D();
    p.moveTo(track.pts[0].x, track.pts[0].y);
    for (let i = 1; i < track.n; i++) p.lineTo(track.pts[i].x, track.pts[i].y);
    p.closePath();
    track.path = p;
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = def.edge;
  ctx.lineWidth = track.width + 10;
  ctx.stroke(track.path);
  ctx.strokeStyle = def.asphalt;
  ctx.lineWidth = track.width;
  ctx.stroke(track.path);
  ctx.strokeStyle = def.asphaltAlt;
  ctx.lineWidth = track.width - 22;
  ctx.stroke(track.path);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 36]);
  ctx.stroke(track.path);
  ctx.setLineDash([]);

  // Boost strips: glowing chevrons along the straight.
  for (const z of track.boosts) {
    ctx.save();
    ctx.strokeStyle = '#22d3ee';
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(game.time * 6);
    ctx.lineWidth = track.width * 0.5;
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = 22;
    const p = new Path2D();
    p.moveTo(track.pts[z.start].x, track.pts[z.start].y);
    for (let i = z.start + 1; i <= z.end; i++) p.lineTo(track.pts[i].x, track.pts[i].y);
    ctx.stroke(p);
    ctx.restore();
    ctx.fillStyle = '#a5f3fc';
    for (let i = z.start + 10; i < z.end; i += 18) {
      const pt = track.pts[i];
      const a = track.angle[i];
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(8, -14);
      ctx.lineTo(20, 0);
      ctx.lineTo(8, 14);
      ctx.lineTo(2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Start / finish: a checkered band across the road at s = 0.
  const fp = pointAt(track, 0);
  ctx.save();
  ctx.translate(fp.x, fp.y);
  ctx.rotate(fp.angle);
  const cols = 8;
  const cw = track.width / cols;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f8fafc';
      ctx.fillRect(-cw * cols / 2 + c * cw, -13 + r * 13, cw, 13);
    }
  }
  ctx.restore();

  // Skid marks left by drifting.
  ctx.lineCap = 'round';
  for (const m of game.skids) {
    ctx.strokeStyle = `rgba(15,15,15,${0.7 * m.life})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }

  // Particles: smoke, sparks, confetti.
  for (const p of game.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.type === 'smoke') {
      ctx.fillStyle = `rgba(200,200,200,${0.35 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'spark') {
      ctx.fillStyle = `rgba(255,180,60,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a + 1, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = a;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  // Cars, back to front by progress so the leader draws on top.
  const sorted = game.cars.slice().sort((a, b) => a.s - b.s);
  for (const car of sorted) drawCar(ctx, car, car === game.player);

  ctx.restore();

  // Speed lines at high speed: streaks rushing in from the frame edges.
  const ratio = Math.min(1, Math.abs(game.player.speed) / game.player.def.topSpeed);
  if (game.state === 'race' && ratio > 0.72) {
    const alpha = (ratio - 0.72) / 0.28;
    ctx.strokeStyle = `rgba(255,255,255,${0.35 * alpha})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const side = i % 4;
      const t = (game.time * 3 + i * 0.37) % 1;
      let x1;
      let y1;
      let x2;
      let y2;
      if (side === 0) { x1 = 0; y1 = ((i * 97) % CANVAS_H); x2 = 90 * t + 40; y2 = y1; }
      else if (side === 1) { x1 = CANVAS_W; y1 = ((i * 131) % CANVAS_H); x2 = CANVAS_W - (90 * t + 40); y2 = y1; }
      else if (side === 2) { x1 = ((i * 173) % CANVAS_W); y1 = 0; x2 = x1; y2 = 90 * t + 40; }
      else { x1 = ((i * 149) % CANVAS_W); y1 = CANVAS_H; x2 = x1; y2 = CANVAS_H - (90 * t + 40); }
      ctx.globalAlpha = alpha * (1 - t);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

// -------------------------------------------------------------------- HUD --

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(8,10,18,0.62)';
  rr(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function drawHUD(ctx, game) {
  const player = game.player;
  const lap = Math.min(player.lap, TOTAL_LAPS);
  panel(ctx, 16, 14, 210, 86);
  ctx.fillStyle = '#fff';
  ctx.font = '800 30px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`LAP ${lap}/${TOTAL_LAPS}`, 30, 50);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(`POS ${game.playerPosition}/8`, 30, 84);

  panel(ctx, CANVAS_W - 236, 14, 220, 104);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText(`${Math.round(Math.abs(player.speed) * KMH)}`, CANVAS_W - 76, 56);
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('km/h', CANVAS_W - 30, 56);
  ctx.textAlign = 'left';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText(`TIME ${fmtTime(game.raceTime)}`, CANVAS_W - 222, 82);
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`BEST ${fmtTime(game.bestLap)}`, CANVAS_W - 222, 102);

  // Boost indicator.
  if (player.boosting) {
    ctx.fillStyle = '#22d3ee';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BOOST!', CANVAS_W / 2, 118);
  }

  drawMinimap(ctx, game);

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SPACE drift   ·   P pause   ·   R restart   ·   M mute', 18, CANVAS_H - 14);

  // Lap flash.
  if (game.lapFlash > 0) {
    ctx.globalAlpha = Math.min(1, game.lapFlash);
    ctx.textAlign = 'center';
    ctx.font = '800 64px system-ui, sans-serif';
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 8;
    const msg = game.lapFlashText;
    ctx.strokeText(msg, CANVAS_W / 2, CANVAS_H / 2 - 60);
    ctx.fillText(msg, CANVAS_W / 2, CANVAS_H / 2 - 60);
    ctx.globalAlpha = 1;
  }

  // Countdown lights.
  if (game.state === 'countdown') {
    const lit = game.countdownLit; // 0..3, 3 = GO
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const x = CANVAS_W / 2 + (i - 1) * 86;
      const y = 150;
      ctx.fillStyle = 'rgba(8,10,18,0.7)';
      ctx.beginPath();
      ctx.arc(x, y, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = i < lit ? '#ef4444' : '#334155';
      ctx.beginPath();
      ctx.arc(x, y, 26, 0, Math.PI * 2);
      ctx.fill();
      if (i < lit) {
        ctx.fillStyle = 'rgba(239,68,68,0.35)';
        ctx.beginPath();
        ctx.arc(x, y, 32, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (lit >= 3) {
      ctx.font = '800 72px system-ui, sans-serif';
      ctx.fillStyle = '#22c55e';
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 8;
      ctx.strokeText('GO!', CANVAS_W / 2, 260);
      ctx.fillText('GO!', CANVAS_W / 2, 260);
    }
  }
}

function drawMinimap(ctx, game) {
  const track = game.track;
  const pts = minimapPoints(track);
  const mw = 200;
  const mh = 132;
  const mx = CANVAS_W - mw - 16;
  const my = CANVAS_H - mh - 16;
  panel(ctx, mx, my, mw, mh);
  ctx.save();
  ctx.translate(mx + 12, my + 10);
  const sx = (mw - 24);
  const sy = (mh - 40);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach(([px, py], i) => {
    if (i === 0) ctx.moveTo(px * sx, py * sy);
    else ctx.lineTo(px * sx, py * sy);
  });
  ctx.closePath();
  ctx.stroke();
  // Start line tick.
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(pts[0][0] * sx - 3, pts[0][1] * sy - 3, 6, 6);
  for (const car of game.cars) {
    const b = track.bounds;
    const px = ((car.x - b.minX) / (b.maxX - b.minX)) * sx;
    const py = ((car.y - b.minY) / (b.maxY - b.minY)) * sy;
    ctx.fillStyle = car.def.color;
    ctx.beginPath();
    ctx.arc(px, py, car === game.player ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car === game.player) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(track.def.name.toUpperCase(), mx + 12, my + mh - 8);
}

// ------------------------------------------------------------------- menu --

function drawStatBar(ctx, x, y, w, label, frac, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y + 4);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  rr(ctx, x + 64, y - 6, w - 64, 10, 5);
  ctx.fill();
  ctx.fillStyle = color;
  rr(ctx, x + 64, y - 6, (w - 64) * Math.max(0.08, Math.min(1, frac)), 10, 5);
  ctx.fill();
}

export function drawMenu(ctx, game) {
  const selTrack = game.trackDef;
  ctx.fillStyle = '#0d0f1a';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  // Sunset band behind the title.
  const grad = ctx.createLinearGradient(0, 0, 0, 300);
  grad.addColorStop(0, '#2b1a33');
  grad.addColorStop(0.6, '#7c2d3e');
  grad.addColorStop(1, '#e2703a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, CANVAS_W, 300);
  // Decorative mini track outline behind the title.
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(CANVAS_W / 2, 150, 520, 90, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = '800 58px system-ui, sans-serif';
  ctx.fillText('EMBER COAST', CANVAS_W / 2, 92);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText('G R A N D   P R I X', CANVAS_W / 2, 138);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('3 laps · 8 cars · you start last — fight your way to the front', CANVAS_W / 2, 172);

  game.ui.hot = [];
  // Car cards.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText('CHOOSE YOUR CAR', 60, 218);
  const carDefs = game.carDefs;
  carDefs.forEach((def, i) => {
    const x = 60 + i * 400;
    const y = 232;
    const w = 380;
    const h = 150;
    const sel = i === game.carIndex;
    ctx.fillStyle = sel ? 'rgba(251,191,36,0.18)' : 'rgba(255,255,255,0.07)';
    rr(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = sel ? '#fbbf24' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = sel ? 3 : 1;
    ctx.stroke();
    // Car preview.
    ctx.save();
    ctx.translate(x + 70, y + 52);
    ctx.rotate(-0.12);
    drawCar(ctx, { def, x: 0, y: 0, angle: 0 }, false);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = '800 22px system-ui, sans-serif';
    ctx.fillText(def.name, x + 150, y + 40);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(def.tagline, x + 150, y + 62);
    drawStatBar(ctx, x + 20, y + 96, w - 40, 'SPEED', def.topSpeed / 700, def.color);
    drawStatBar(ctx, x + 20, y + 118, w - 40, 'ACCEL', def.accel / 400, def.color);
    drawStatBar(ctx, x + 20, y + 140, w - 40, 'GRIP', def.grip / 8.5, def.color);
    game.ui.hot.push({ x, y, w, h, action: { type: 'car', index: i } });
  });

  // Track cards.
  ctx.fillStyle = '#fff';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText('CHOOSE YOUR TRACK', 60, 420);
  game.trackDefs.forEach((tdef, i) => {
    const x = 60 + i * 400;
    const y = 434;
    const w = 380;
    const h = 118;
    const sel = i === game.trackIndex;
    ctx.fillStyle = sel ? 'rgba(251,191,36,0.18)' : 'rgba(255,255,255,0.07)';
    rr(ctx, x, y, w, h, 12);
    ctx.fill();
    ctx.strokeStyle = sel ? '#fbbf24' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = sel ? 3 : 1;
    ctx.stroke();
    // Mini outline of the track shape.
    const mini = game.trackPreviews[i];
    ctx.strokeStyle = tdef.edge;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    mini.forEach(([px, py], j) => {
      const mx = x + 24 + px * 110;
      const my = y + 18 + py * 62;
      if (j === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.fillText(tdef.name, x + 150, y + 38);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '600 12px system-ui, sans-serif';
    wrapText(ctx, tdef.tagline, x + 150, y + 60, w - 170, 15);
    game.ui.hot.push({ x, y, w, h, action: { type: 'track', index: i } });
  });

  // Start button.
  const bx = CANVAS_W / 2 - 150;
  const by = 580;
  const hover = game.ui.mouseIn(bx, by, 300, 62);
  ctx.fillStyle = hover ? '#f59e0b' : '#fbbf24';
  rr(ctx, bx, by, 300, 62, 12);
  ctx.fill();
  ctx.fillStyle = '#1a1207';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START RACE', CANVAS_W / 2, by + 41);
  game.ui.hot.push({ x: bx, y: by, w: 300, h: 62, action: { type: 'start' } });

  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('W / ↑ gas · S / ↓ brake · A D steer · SPACE drift · P pause · R restart · M mute', CANVAS_W / 2, 678);
  ctx.fillText('Arrow keys switch car and track · Enter starts the race', CANVAS_W / 2, 700);
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

// ---------------------------------------------------------------- results --

export function drawResults(ctx, game) {
  ctx.fillStyle = 'rgba(5,6,12,0.82)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const standings = game.standings;
  const playerPos = standings.findIndex((s) => s.isPlayer) + 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = playerPos === 1 ? '#fbbf24' : '#fff';
  ctx.font = '800 52px system-ui, sans-serif';
  ctx.fillText(playerPos === 1 ? 'YOU WIN!' : 'RACE COMPLETE', CANVAS_W / 2, 96);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(`${game.trackDef.name}  ·  you finished P${playerPos} of 8`, CANVAS_W / 2, 128);

  // Standings table.
  const tx = CANVAS_W / 2 - 330;
  const ty = 150;
  const tw = 660;
  const rowH = 44;
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  rr(ctx, tx, ty, tw, 56 + rowH * 8, 12);
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText('POS', tx + 20, ty + 24);
  ctx.fillText('DRIVER', tx + 80, ty + 24);
  ctx.fillText('TOTAL', tx + 380, ty + 24);
  ctx.fillText('BEST LAP', tx + 500, ty + 24);
  standings.forEach((s, i) => {
    const y = ty + 56 + i * rowH;
    if (s.isPlayer) {
      ctx.fillStyle = 'rgba(251,191,36,0.16)';
      rr(ctx, tx + 6, y - 26, tw - 12, rowH - 4, 8);
      ctx.fill();
    }
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillStyle = i === 0 ? '#fbbf24' : '#fff';
    ctx.fillText(`${i + 1}`, tx + 20, y);
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(tx + 66, y - 7, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = s.isPlayer ? '800 19px system-ui, sans-serif' : '600 19px system-ui, sans-serif';
    ctx.fillText(s.name + (s.isPlayer ? '  (YOU)' : ''), tx + 84, y);
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(fmtTime(s.totalTime), tx + 380, y);
    ctx.fillText(fmtTime(s.bestLap), tx + 500, y);
  });

  // Player lap times.
  const pl = game.player;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText(
    `Your laps: ${pl.lapTimes.map((t) => fmtTime(t)).join('  ·  ')}`,
    CANVAS_W / 2,
    ty + 56 + 8 * rowH + 28,
  );

  // Buttons.
  game.ui.hot = [];
  const b1 = { x: CANVAS_W / 2 - 320, y: 610, w: 300, h: 56 };
  const b2 = { x: CANVAS_W / 2 + 20, y: 610, w: 300, h: 56 };
  ctx.fillStyle = game.ui.mouseIn(b1.x, b1.y, b1.w, b1.h) ? '#f59e0b' : '#fbbf24';
  rr(ctx, b1.x, b1.y, b1.w, b1.h, 12);
  ctx.fill();
  ctx.fillStyle = '#1a1207';
  ctx.font = '800 22px system-ui, sans-serif';
  ctx.fillText('RACE AGAIN', CANVAS_W / 2 - 170, b1.y + 37);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  rr(ctx, b2.x, b2.y, b2.w, b2.h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillText('CHANGE TRACK', CANVAS_W / 2 + 170, b2.y + 37);
  game.ui.hot.push({ ...b1, action: { type: 'again' } });
  game.ui.hot.push({ ...b2, action: { type: 'menu' } });
}

// ------------------------------------------------------------------ pause --

export function drawPause(ctx) {
  ctx.fillStyle = 'rgba(5,6,12,0.6)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = '800 56px system-ui, sans-serif';
  ctx.fillText('PAUSED', CANVAS_W / 2, CANVAS_H / 2 - 10);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText('P to resume · R to restart · M to mute', CANVAS_W / 2, CANVAS_H / 2 + 34);
}
