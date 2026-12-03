// Sunset GP: boot, the frame loop and the screens. The simulation runs on
// a fixed step so a race plays the same at any display rate; the renderer
// draws the race's current screen every animation frame.

import { STEP, VIEW, CAR_DEFS } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRace, SCREEN_TITLE, SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_FINISH } from './race.js';
import { drawFrame } from './render.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || '7') || 7;
const shot = params.get('shot') || '';

const input = createInput(canvas);
const audio = createAudio();
const race = createRace(seed);
race.onBeep = (final) => audio.beep(final);
race.onFinish = () => audio.fanfare();

if (shot) stageShot(shot, race);

/** Read the player's driving input from the held keys. */
function playerInput() {
  const up = input.held('ArrowUp', 'KeyW');
  const down = input.held('ArrowDown', 'KeyS');
  const left = input.held('ArrowLeft', 'KeyA');
  const right = input.held('ArrowRight', 'KeyD');
  const brake = input.held('Space');
  return {
    throttle: up ? 1 : 0,
    brake: down || brake ? 1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
  };
}

function announce(text) {
  if (statusLine) statusLine.textContent = text;
}

function titleClick() {
  if (!input.click()) return false;
  const { x, y } = input.mouse;
  for (const card of race.titleCards ?? []) {
    if (x >= card.x && x <= card.x + card.w && y >= card.y && y <= card.y + card.h) {
      race.selectCar(card.index);
      audio.ensure();
      audio.click();
      return true;
    }
  }
  const s = race.titleStart;
  if (s && x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) {
    audio.ensure();
    race.startRace();
    announce('Race started. Three laps of the Ember Circuit.');
    return true;
  }
  return false;
}

let paused = false;
let accumulator = 0;
let last = performance.now();

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  // Global keys, on any screen.
  if (input.pressed('KeyM')) {
    const muted = audio.toggleMute();
    announce(muted ? 'Sound off.' : 'Sound on.');
  }

  if (race.screen === SCREEN_TITLE) {
    if (input.pressed('Digit1')) race.selectCar(0);
    if (input.pressed('Digit2')) race.selectCar(1);
    if (input.pressed('Digit3')) race.selectCar(2);
    if (input.pressed('ArrowLeft')) race.selectCar(race.carDefIndex - 1);
    if (input.pressed('ArrowRight')) race.selectCar(race.carDefIndex + 1);
    titleClick();
    if (input.pressed('Enter') || input.pressed('Space')) {
      audio.ensure();
      race.startRace();
      announce('Race started. Three laps of the Ember Circuit.');
    }
  } else if (race.screen === SCREEN_RACE || race.screen === SCREEN_COUNTDOWN) {
    if (input.pressed('KeyP')) {
      paused = !paused;
      announce(paused ? 'Paused.' : 'Racing.');
    }
    if (input.pressed('KeyR')) {
      race.startRace();
      announce('Race restarted.');
    }
    if (input.pressed('Escape')) {
      race.toTitle();
      announce('Back to car selection.');
    }
  } else if (race.screen === SCREEN_FINISH) {
    if (input.pressed('KeyR')) {
      race.startRace();
      announce('Race started. Three laps of the Ember Circuit.');
    }
    if (input.pressed('Escape')) {
      race.toTitle();
      announce('Back to car selection.');
    }
  }
  input.endFrame();

  if (!paused) {
    accumulator += dt;
    let guard = 0;
    while (accumulator >= STEP && guard < 5) {
      race.update(STEP, playerInput());
      accumulator -= STEP;
      guard += 1;
    }
    if (guard === 5) accumulator = 0;
  }

  // Engine sound follows the player's car while racing.
  const player = race.cars.length > 0 ? race.player() : null;
  if (player && (race.screen === SCREEN_RACE || race.screen === SCREEN_COUNTDOWN)) {
    audio.engine(Math.min(1, Math.abs(player.speed) / 470), player.drifting, race.screen === SCREEN_RACE);
  } else {
    audio.engine(0, false, false);
  }

  drawFrame(ctx, race);
  if (race.screen === SCREEN_RACE && player) {
    const pos = race.playerPosition();
    announce(`Lap ${player.lap} of 3, position ${pos} of 6, ${Math.round(Math.abs(player.speed) * 0.9)} kilometres per hour.`);
  }
  requestAnimationFrame(frame);
}

announce('Sunset GP. Pick a car, then press Enter to race.');
// A handle for playtesting and debugging from the browser console.
window.__race = race;
requestAnimationFrame(frame);
