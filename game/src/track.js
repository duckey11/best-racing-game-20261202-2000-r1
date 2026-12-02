// track.js — centreline geometry for a track: Catmull-Rom smoothing of the
// control points, arc-length samples, checkpoints, the start/finish line,
// boost zones and the minimap outline.

import { CHECKPOINTS } from './config.js';

const SAMPLES_PER_SEGMENT = 24;

// Smooth a closed loop of control points with Catmull-Rom and sample it.
function sampleLoop(points, perSegment) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < perSegment; j++) {
      const t = j / perSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        y: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
  return out;
}

export function buildTrack(def) {
  const pts = sampleLoop(def.points, SAMPLES_PER_SEGMENT);
  const n = pts.length;
  // Cumulative arc length and per-sample tangents.
  const cum = new Array(n + 1);
  cum[0] = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    cum[i + 1] = cum[i] + Math.hypot(b.x - a.x, b.y - a.y);
  }
  const total = cum[n];
  const angle = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[(i + 1) % n];
    angle[i] = Math.atan2(b.y - a.y, b.x - a.x);
  }
  // Bounding box, for the minimap and camera clamps.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  // Checkpoints: evenly spaced fractions of the loop. A lap only counts
  // after the car has passed every checkpoint in order, so cutting a
  // corner across the infield can never skip a lap.
  const checkpoints = [];
  for (let i = 0; i < CHECKPOINTS; i++) {
    checkpoints.push(Math.floor(((i + 1) / CHECKPOINTS) * n) % n);
  }
  // Boost zones as sample ranges.
  const boosts = (def.boosts || []).map(([a, b]) => ({
    start: Math.floor(a * n),
    end: Math.floor(b * n),
  }));
  return {
    def,
    pts,
    n,
    cum,
    total,
    angle,
    width: def.width,
    halfWidth: def.width / 2,
    checkpoints,
    boosts,
    bounds: { minX, minY, maxX, maxY },
  };
}

// Position + tangent angle at arc distance s (wraps around the loop).
export function pointAt(track, s) {
  const total = track.total;
  let d = ((s % total) + total) % total;
  // Binary search the sample whose cumulative length brackets d.
  let lo = 0;
  let hi = track.n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < d) lo = mid + 1;
    else hi = mid;
  }
  const i = lo % track.n;
  const j = (i + 1) % track.n;
  const segLen = track.cum[i + 1] - track.cum[i] || 1;
  const t = Math.min(1, Math.max(0, (d - track.cum[i]) / segLen));
  const a = track.pts[i];
  const b = track.pts[j];
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: track.angle[i],
    index: i,
    s: d,
  };
}

// Nearest centreline sample to (x, y). Full scan: 300-400 samples, cheap
// for 8 cars, and it never loses the car the way a windowed search can.
export function nearestSample(track, x, y) {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < track.n; i++) {
    const p = track.pts[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return { index: best, dist: Math.sqrt(bestD), s: track.cum[best] };
}

// Is arc distance s inside a boost zone?
export function inBoost(track, s) {
  const total = track.total;
  const d = ((s % total) + total) % total;
  for (const z of track.boosts) {
    if (d >= track.cum[z.start] && d <= track.cum[z.end]) return true;
  }
  return false;
}

// Normalised minimap points (0..1) for a canvas box.
export function minimapPoints(track) {
  const b = track.bounds;
  const w = b.maxX - b.minX || 1;
  const h = b.maxY - b.minY || 1;
  return track.pts.map((p) => [(p.x - b.minX) / w, (p.y - b.minY) / h]);
}
