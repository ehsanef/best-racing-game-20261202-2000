// The race itself: the countdown, the laps, the positions, the clock and
// the finish. It owns the cars, the skid marks and the particles, and the
// screens the renderer draws are just views of this state.

import { RACE, CAR_DEFS, AI_DRIVERS } from './config.js';
import { buildTrack } from './track.js';
import { makeCar, placeOnGrid, stepCar, collideCars, aiDrive } from './cars.js';
import { makeRng, range } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_FINISH = 'finish';

/** Skid marks fade after this many seconds. */
export const SKID_LIFE = 6;
/** Smoke and spark particles live at most this long. */
const PARTICLE_LIFE = 0.9;

export function createRace(seed = 1) {
  const rng = makeRng(seed);
  const track = buildTrack();
  const race = {
    track,
    seed,
    screen: SCREEN_TITLE,
    cars: [],
    playerIndex: 0,
    carDefIndex: 0,
    countdown: 0,
    countdownStep: -1,
    raceMs: 0,
    finishedCount: 0,
    skids: [],
    particles: [],
    message: '',
    messageUntil: 0,
    rng,
    /** Frame counter, for the renderer's idle animation. */
    frame: 0,
  };

  race.selectCar = (index) => {
    race.carDefIndex = ((index % CAR_DEFS.length) + CAR_DEFS.length) % CAR_DEFS.length;
  };

  race.startRace = () => {
    const def = CAR_DEFS[race.carDefIndex];
    const cars = [];
    const playerDriver = { name: 'YOU', color: def.color, dark: def.dark, skill: 1, bravery: 1, wobble: 0 };
    const player = makeCar(def, playerDriver, true, 0);
    player.lineOffset = 0;
    cars.push(player);
    const defs = [CAR_DEFS[0], CAR_DEFS[1], CAR_DEFS[2], CAR_DEFS[1], CAR_DEFS[0]];
    AI_DRIVERS.forEach((driver, i) => {
      const ai = makeCar(defs[i], driver, false, i + 1);
      ai.lineOffset = range(rng, -30, 30);
      cars.push(ai);
    });
    race.cars = cars;
    race.playerIndex = 0;
    placeOnGrid(cars, track);
    race.skids = [];
    race.particles = [];
    race.raceMs = 0;
    race.finishedCount = 0;
    race.countdown = 3.0;
    race.countdownStep = -1;
    race.screen = SCREEN_COUNTDOWN;
    race.message = '';
  };

  /** The player car. */
  race.player = () => race.cars[race.playerIndex];

  /** Cars ordered by race progress, best first. */
  race.standings = () => [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });

  race.playerPosition = () => race.standings().indexOf(race.player()) + 1;

  function noteLap(car, nowMs) {
    const lapMs = nowMs - car.lapStart;
    car.lastLapMs = lapMs;
    if (car.bestLapMs === null || lapMs < car.bestLapMs) car.bestLapMs = lapMs;
    car.lapStart = nowMs;
  }

  function updateCarProgress(car, before) {
    const near = track.nearest(car.x, car.y, car.sampleIndex);
    car.sampleIndex = near.index;
    const moved = track.advance(before, near.index);
    car.progress += moved;
    // Laps count full loops past the green light, never the grid roll-up.
    const loops = Math.floor((car.progress - car.base) / track.count);
    if (loops > car.lapsDone) {
      car.lapsDone = loops;
      if (car.lapsDone < RACE.laps) {
        car.lap = car.lapsDone + 1;
        noteLap(car, race.raceMs);
        if (car.isPlayer) {
          race.message = car.lap === RACE.laps ? 'FINAL LAP' : `LAP ${car.lap}/${RACE.laps}`;
          race.messageUntil = race.raceMs + 2000;
        }
      } else if (!car.finished) {
        car.finished = true;
        car.finishMs = race.raceMs;
        noteLap(car, race.raceMs);
        race.finishedCount += 1;
        if (car.isPlayer) {
          race.message = 'FINISH!';
          race.messageUntil = race.raceMs + 3000;
        }
      }
    }
  }

  function spawnParticles(car, dt) {
    if (car.drifting) {
      race.particles.push({
        x: car.x - Math.cos(car.angle) * 14, y: car.y - Math.sin(car.angle) * 14,
        vx: (rng() - 0.5) * 30, vy: (rng() - 0.5) * 30,
        life: PARTICLE_LIFE * 0.7, maxLife: PARTICLE_LIFE * 0.7, kind: 'smoke', size: range(rng, 6, 12),
      });
    }
    if (car.sparking) {
      for (let i = 0; i < 3; i += 1) {
        race.particles.push({
          x: car.x, y: car.y,
          vx: range(rng, -160, 160), vy: range(rng, -160, 160),
          life: 0.35, maxLife: 0.35, kind: 'spark', size: 2,
        });
      }
    }
    if (car.offTrack && car.speed > 150 && rng() < dt * 20) {
      race.particles.push({
        x: car.x, y: car.y, vx: (rng() - 0.5) * 40, vy: (rng() - 0.5) * 40,
        life: 0.6, maxLife: 0.6, kind: 'dirt', size: range(rng, 4, 8),
      });
    }
  }

  race.update = (dt, playerInput) => {
    race.frame += 1;
    if (race.screen === SCREEN_COUNTDOWN) {
      race.countdown -= dt;
      const step = Math.ceil(race.countdown);
      if (step !== race.countdownStep) {
        race.countdownStep = step;
        race.onBeep?.(step <= 0);
      }
      if (race.countdown <= 0) {
        race.screen = SCREEN_RACE;
        race.raceMs = 0;
        race.cars.forEach((c) => { c.lapStart = 0; });
      }
      return;
    }
    if (race.screen !== SCREEN_RACE) return;
    race.raceMs += dt * 1000;
    const player = race.player();
    race.cars.forEach((car) => {
      let input;
      if (car.isPlayer) {
        input = playerInput;
      } else {
        // Rubber-band: a rival far ahead eases off, one far behind pushes,
        // so the field stays close for the whole race.
        const gap = player.progress - car.progress;
        const rubber = gap > 300 ? 1.05 : gap < -300 ? 0.95 : 1;
        input = aiDrive(car, track, race.cars, dt, rng, rubber);
      }
      const prevX = car.x;
      const prevY = car.y;
      const prevAngle = car.angle;
      const prevIndex = car.sampleIndex;
      stepCar(car, input, track, dt);
      updateCarProgress(car, prevIndex);
      if (car.drifting) {
        race.skids.push({ x1: prevX, y1: prevY, x2: car.x, y2: car.y, life: SKID_LIFE, angle: prevAngle });
        if (race.skids.length > 900) race.skids.splice(0, race.skids.length - 900);
      }
      spawnParticles(car, dt);
    });
    for (let i = 0; i < race.cars.length; i += 1) {
      for (let j = i + 1; j < race.cars.length; j += 1) {
        collideCars(race.cars[i], race.cars[j]);
      }
    }
    race.skids.forEach((s) => { s.life -= dt; });
    race.skids = race.skids.filter((s) => s.life > 0);
    race.particles.forEach((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    });
    race.particles = race.particles.filter((p) => p.life > 0);
    if (player.finished && race.finishedCount >= race.cars.length) {
      race.screen = SCREEN_FINISH;
      race.onFinish?.();
    } else if (player.finished && race.raceMs - player.finishMs > 20000) {
      // The player is home: give the field twenty seconds, then call it.
      race.cars.forEach((c) => { if (!c.finished) { c.finished = true; c.finishMs = race.raceMs; } });
      race.screen = SCREEN_FINISH;
      race.onFinish?.();
    }
    if (race.raceMs > RACE.maxRaceSeconds * 1000 && race.screen === SCREEN_RACE) {
      race.screen = SCREEN_FINISH;
      race.onFinish?.();
    }
  };

  race.toTitle = () => {
    race.screen = SCREEN_TITLE;
    race.cars = [];
    race.skids = [];
    race.particles = [];
  };

  return race;
}

/** Format milliseconds as M:SS.mmm. */
export function formatTime(ms) {
  if (ms === null || ms === undefined) return '--:--.---';
  const total = Math.max(0, Math.round(ms));
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const rem = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(rem).padStart(3, '0')}`;
}
