// car.js — arcade car physics: velocity-vector model with lateral grip,
// handbrake drift, off-track drag and wall bounces. One car = one object
// shared by the player and the AI drivers.

import { nearestSample, inBoost } from './track.js';

export function makeCar(def, x, y, angle) {
  return {
    def,
    name: def.name || 'Car',
    x,
    y,
    angle,
    vx: 0,
    vy: 0,
    // Race state, maintained by game.js.
    lap: 1,
    s: 0, // arc distance along the centreline this frame
    nextCheckpoint: 0, // index into track.checkpoints
    lapStart: 0,
    lapTimes: [],
    totalTime: null,
    finished: false,
    // Feel state.
    drifting: false,
    offTrack: false,
    boosting: false,
    scrape: 0, // 0..1, wall scrape intensity this frame
    speed: 0, // forward speed px/s
    sampleIndex: 0,
    distFromLine: 0,
  };
}

export function forwardSpeed(car) {
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  return car.vx * fx + car.vy * fy;
}

export function speedOf(car) {
  return Math.hypot(car.vx, car.vy);
}

// One physics step. `ctl` is { throttle 0..1, brake 0..1, reverse 0..1,
// steer -1..1, handbrake bool }. `track` supplies the surface.
export function stepCar(car, ctl, track, dt) {
  const def = car.def;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const lx = -fy;
  const ly = fx;
  let fSpeed = car.vx * fx + car.vy * fy;
  let lSpeed = car.vx * lx + car.vy * ly;

  // Where are we relative to the road?
  const near = nearestSample(track, car.x, car.y);
  car.sampleIndex = near.index;
  car.distFromLine = near.dist;
  car.s = near.s;
  const halfW = track.halfWidth;
  const onRoad = near.dist <= halfW;
  car.offTrack = !onRoad;
  car.boosting = onRoad && inBoost(track, near.s);

  // Steering fades at very high speed and needs some motion to bite.
  const speedRatio = Math.min(1, Math.abs(fSpeed) / def.topSpeed);
  const steerAuthority = (0.35 + 0.65 * (1 - speedRatio * 0.55)) * Math.min(1, Math.abs(fSpeed) / 60 + 0.15);
  const driftYaw = car.drifting ? 1.55 : 1;
  car.angle += ctl.steer * def.steer * steerAuthority * driftYaw * dt * (fSpeed >= 0 ? 1 : -1);

  // Recompute axes after the turn.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const nlx = -nfy;
  const nly = nfx;
  fSpeed = car.vx * nfx + car.vy * nfy;
  lSpeed = car.vx * nlx + car.vy * nly;

  // Engine / brake / reverse.
  const top = def.topSpeed * (car.boosting ? 1.28 : 1);
  if (ctl.throttle > 0) {
    const accel = def.accel * (onRoad ? 1 : 0.38) * (car.boosting ? 1.5 : 1);
    if (fSpeed < top) fSpeed += accel * ctl.throttle * dt;
  }
  if (ctl.brake > 0) {
    if (fSpeed > 8) fSpeed -= def.brake * ctl.brake * dt;
    else fSpeed -= def.accel * 0.55 * ctl.reverse * dt; // reverse out
    if (fSpeed < -160) fSpeed = -160;
  }
  if (ctl.reverse > 0 && fSpeed <= 8) {
    fSpeed -= def.accel * 0.55 * ctl.reverse * dt;
    if (fSpeed < -160) fSpeed = -160;
  }

  // Drag and rolling resistance; grass and sand drag hard.
  const drag = onRoad ? 0.12 : 1.15;
  fSpeed -= fSpeed * drag * dt;
  if (fSpeed > top) fSpeed = Math.max(top, fSpeed - 900 * dt);

  // Lateral grip: strong on the road, weak while drifting, so the tail
  // steps out and the car slides. Drift also bleeds a little speed.
  const grip = car.drifting ? def.grip * 0.22 : def.grip;
  lSpeed *= Math.exp(-grip * dt);
  if (car.drifting) fSpeed *= Math.exp(-0.25 * dt);

  car.vx = nfx * fSpeed + nlx * lSpeed;
  car.vy = nfy * fSpeed + nly * lSpeed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = fSpeed;

  // Wall: the track edge is a soft barrier. Push the car back inside and
  // kill only the outward velocity, so the car slides along the wall
  // instead of getting stuck against it.
  car.scrape = 0;
  const after = nearestSample(track, car.x, car.y);
  const limit = halfW + 16;
  if (after.dist > limit) {
    const p = track.pts[after.index];
    let nx = car.x - p.x;
    let ny = car.y - p.y;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    car.x = p.x + nx * limit;
    car.y = p.y + ny * limit;
    const outward = car.vx * nx + car.vy * ny;
    if (outward > 0) {
      car.vx -= nx * outward * 1.5;
      car.vy -= ny * outward * 1.5;
      car.vx *= 0.92;
      car.vy *= 0.92;
      car.scrape = Math.min(1, outward / 500);
    }
    car.s = after.s;
    car.sampleIndex = after.index;
    car.distFromLine = limit;
  }
  return car;
}
