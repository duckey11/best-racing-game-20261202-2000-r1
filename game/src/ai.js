// ai.js — rival drivers: follow the racing line with a per-driver mistake
// wobble, brake for corners ahead, and gentle rubber-banding so the field
// stays close for the whole race.

import { pointAt } from './track.js';

export function makeDriver(rivalDef, rng) {
  return {
    rival: rivalDef,
    // Each driver aims slightly off the centreline, with a slow wobble,
    // so no two rivals take exactly the same line.
    lineOffset: (rng() - 0.5) * 44,
    wobblePhase: rng() * Math.PI * 2,
    wobbleSpeed: 0.5 + rng() * 0.7,
    aggression: 0.9 + rng() * 0.2,
  };
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Decide throttle / brake / steer for one rival this frame.
// `player` is the player car (for rubber-banding); `time` is race time.
export function driveAI(car, driver, track, player, time, dt) {
  const def = car.def;
  const speed = Math.abs(car.speed);
  const n = track.n;

  // Lookahead grows with speed so fast cars aim further down the road.
  const lookSamples = Math.round(6 + speed * 0.028);
  const targetIdx = (car.sampleIndex + lookSamples) % n;
  const tp = track.pts[targetIdx];

  // Wobble the aim point sideways: the driver's personal racing line.
  const wob = Math.sin(time * driver.wobbleSpeed + driver.wobblePhase) * driver.rival.wobble * 30;
  const tx = tp.x - Math.sin(track.angle[targetIdx]) * (driver.lineOffset + wob);
  const ty = tp.y + Math.cos(track.angle[targetIdx]) * (driver.lineOffset + wob);

  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const diff = angleDiff(wantAngle, car.angle);
  const steer = Math.max(-1, Math.min(1, diff * 2.2));

  // Corner ahead? Compare the tangent now with the tangent further on;
  // a big change means brake before the corner, not in it.
  const aheadIdx = (car.sampleIndex + Math.round(14 + speed * 0.05)) % n;
  let corner = Math.abs(angleDiff(track.angle[aheadIdx], track.angle[car.sampleIndex]));
  if (corner > Math.PI) corner = Math.PI * 2 - corner;
  const cornerSpeed = 620 - corner * 420; // tighter corner, slower target

  // Rubber-banding: a rival far ahead of the player eases off a touch,
  // one far behind finds a little extra pace. Small, so it never feels fake.
  const gap = raceProgress(player, track) - raceProgress(car, track);
  let band = 1;
  if (gap > 500) band = 1.06; // rival behind the player: catch up a little
  else if (gap < -500) band = 0.94; // rival ahead: ease off a little

  const targetSpeed = Math.min(
    def.topSpeed * driver.rival.skill * driver.aggression * band,
    cornerSpeed * driver.aggression,
  );

  let throttle = 0;
  let brake = 0;
  if (speed < targetSpeed) throttle = 1;
  else if (speed > targetSpeed + 40) brake = 1;

  // Unstick: if a rival is crawling and pointing the wrong way, reverse out.
  if (speed < 25 && Math.abs(diff) > 2.2) {
    throttle = 0;
    brake = 1; // brake doubles as reverse at low speed
  }

  return {
    throttle,
    brake,
    reverse: 1,
    steer,
    handbrake: false,
  };
}

// Total race distance covered, for ranking and rubber-banding. `progress`
// is unwrapped: it grows continuously across the start line, unlike the
// raw arc distance which wraps back to zero there.
export function raceProgress(car, track) {
  return car.progress;
}
