// Cars: arcade physics for the player and the racing line for the AI.
// A car is a point with a heading and a velocity vector; grip pulls the
// velocity toward the heading, and at high speed with hard steering the
// rear steps out into a drift the player can see and hear.

import { TRACK_HALF_WIDTH } from './config.js';
import { surfaceAt } from './track.js';

/** Length and half-width of a car's body, in world units. */
export const CAR_LENGTH = 34;
export const CAR_HALF_WIDTH = 13;

export function makeCar(def, driver, isPlayer, slot) {
  return {
    def, driver, isPlayer, slot,
    name: driver.name,
    color: driver.color,
    dark: driver.dark,
    x: 0, y: 0, angle: 0,
    vx: 0, vy: 0,
    speed: 0,
    steer: 0,
    drifting: false,
    offTrack: false,
    sparking: false,
    lap: 1,
    progress: 0,
    sampleIndex: 0,
    lapStart: 0,
    lastLapMs: null,
    bestLapMs: null,
    totalMs: 0,
    finished: false,
    finishMs: null,
    /** Per-driver racing-line offset, so the field does not single-file. */
    lineOffset: 0,
    /** AI lookahead target, kept for the autopilot. */
    targetX: 0,
    targetY: 0,
  };
}

/** Place every car on the grid and zero its race state. */
export function placeOnGrid(cars, track) {
  cars.forEach((car, i) => {
    const pose = track.gridPose(i);
    car.x = pose.x;
    car.y = pose.y;
    car.angle = pose.angle;
    car.vx = 0;
    car.vy = 0;
    car.speed = 0;
    car.lap = 1;
    car.progress = -((Math.floor(i / 2) + 1) * 16 + (i % 2) * 0);
    /** Progress at the green light: laps count full loops past it. */
    car.base = car.progress;
    car.lapsDone = 0;
    car.sampleIndex = track.nearest(car.x, car.y).index;
    car.lapStart = 0;
    car.lastLapMs = null;
    car.bestLapMs = null;
    car.totalMs = 0;
    car.finished = false;
    car.finishMs = null;
    car.drifting = false;
    car.offTrack = false;
  });
}

function clampAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * One physics step. `input` is { throttle 0..1, brake 0..1, steer -1..1 }.
 * Returns the surface kind the car is on (0 asphalt, 1 grass, 2 wall).
 */
export function stepCar(car, input, track, dt) {
  const def = car.def;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const forwardSpeed = car.vx * fx + car.vy * fy;

  // Steering: sharper at low speed, and only while the car is moving. A
  // slow car can still pivot its wheels, so it can escape a wall.
  const speedAbs = Math.abs(forwardSpeed);
  const steerAuthority = (0.35 + 0.65 * Math.min(1, speedAbs / 60)) * (1 / (1 + speedAbs / 260));
  car.steer += (input.steer - car.steer) * Math.min(1, dt * 10);
  const turnRate = car.steer * def.turn * steerAuthority * Math.sign(forwardSpeed || 1);
  car.angle += turnRate * dt;

  // Throttle, brake and drag.
  let accel = 0;
  if (input.throttle > 0) accel += def.accel * input.throttle;
  if (input.brake > 0) {
    accel -= forwardSpeed > 12 ? def.brake * input.brake : def.accel * 0.55 * input.brake;
  }
  const surface = surfaceAt(track, car.x, car.y, car.sampleIndex);
  car.offTrack = surface.kind === 1;
  const drag = 0.35 + speedAbs * 0.0011 + (car.offTrack ? 1.5 : 0);
  accel -= forwardSpeed * drag;
  const top = car.offTrack ? def.topSpeed * 0.45 : def.topSpeed;
  const newForward = forwardSpeed + accel * dt;
  const clampedForward = Math.max(-130, Math.min(top, newForward));

  // Grip pulls velocity toward the heading; a hard steer at speed leaves a slip angle: a drift.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  const slip = Math.atan2(car.vx * nfy - car.vy * nfx, car.vx * nfx + car.vy * nfy);
  const grip = def.grip * (car.offTrack ? 0.55 : 1);
  const keep = Math.exp(-grip * dt);
  let vx = car.vx * keep + nfx * clampedForward * (1 - keep);
  let vy = car.vy * keep + nfy * clampedForward * (1 - keep);
  // Preserve the along-heading speed the drag model already settled.
  const along = vx * nfx + vy * nfy;
  const fix = clampedForward - along;
  vx += nfx * fix;
  vy += nfy * fix;
  car.vx = vx;
  car.vy = vy;
  car.speed = Math.hypot(vx, vy);
  car.drifting = Math.abs(slip) > 0.24 && car.speed > 200;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // The tyre wall: push the car back onto the runoff, kill only the part
  // of its velocity that points into the wall, and scrub a little speed,
  // so it slides along the wall instead of stopping dead against it.
  const after = surfaceAt(track, car.x, car.y, car.sampleIndex);
  car.sparking = false;
  if (after.kind === 2) {
    const s = track.samples[after.near.index];
    const over = Math.abs(after.near.lateral) - (TRACK_HALF_WIDTH + 42);
    const side = after.near.lateral > 0 ? 1 : -1;
    car.x -= s.nx * side * over;
    car.y -= s.ny * side * over;
    const into = car.vx * s.nx * side + car.vy * s.ny * side;
    if (into > 0) {
      car.vx -= s.nx * side * into;
      car.vy -= s.ny * side * into;
    }
    car.vx *= 0.85;
    car.vy *= 0.85;
    car.speed = Math.hypot(car.vx, car.vy);
    car.sparking = true;
  }
  car.sampleIndex = track.nearest(car.x, car.y, car.sampleIndex).index;
  return after.kind;
}

/** Push two overlapping cars apart so they cannot drive through each other. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR_LENGTH * 0.82;
  if (d === 0 || d >= min) return;
  const push = (min - d) / 2;
  const nx = dx / d;
  const ny = dy / d;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.4;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
}

/**
 * Drive a car along the racing line: steer at a point ahead on the track,
 * brake for the bend coming up, lift when a slower car is right ahead.
 * `rubber` nudges the target speed to keep the field close.
 */
export function aiDrive(car, track, cars, dt, rng, rubber = 1) {
  const def = car.def;
  const look = 26 + car.speed * 0.22;
  const stepsAhead = Math.round(look / 3);
  const target = track.samples[(car.sampleIndex + stepsAhead) % track.count];
  const tx = target.x + target.nx * car.lineOffset;
  const ty = target.y + target.ny * car.lineOffset;
  car.targetX = tx;
  car.targetY = ty;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const wobble = car.driver.wobble ?? 0;
  let steer = clampAngle(wantAngle - car.angle) / 0.6;
  steer = Math.max(-1, Math.min(1, steer + (rng() - 0.5) * wobble * 4));

  const bend = track.curveAhead(car.sampleIndex, Math.round(90 + car.speed * 0.25));
  const cornerSpeed = 480 - Math.min(1, bend * 6) * 260;
  let targetSpeed = Math.min(def.topSpeed * car.driver.skill, cornerSpeed) * rubber;

  // Lift for a slower car directly ahead.
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = Math.abs(dx * -Math.sin(car.angle) + dy * Math.cos(car.angle));
    if (ahead > 0 && ahead < 70 && side < 26) {
      const otherForward = other.vx * Math.cos(other.angle) + other.vy * Math.sin(other.angle);
      if (otherForward < car.speed - 20) targetSpeed = Math.min(targetSpeed, Math.max(120, otherForward));
    }
  }

  const forward = car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
  return {
    throttle: forward < targetSpeed ? 1 : 0,
    brake: forward > targetSpeed + 12 ? 1 : 0,
    steer,
  };
}
