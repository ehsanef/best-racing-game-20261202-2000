// The screenshot scenes behind ?shot=title|race|finish&seed=N. Each one
// plays the real rules forward from a fresh race for a fixed number of
// steps, the player steered by the same racing-line driver the AI uses,
// so the frame is what a real game really looks like and the same seed
// always gives the same frame.

import { STEP } from './config.js';
import { aiDrive } from './cars.js';
import { SCREEN_RACE, SCREEN_FINISH } from './race.js';

const RACE_SECONDS = 38;
const FINISH_LIMIT_SECONDS = 200;

/** Drive the player's car with the racing-line driver, for screenshots. */
function autopilot(race) {
  const player = race.player();
  return aiDrive(player, race.track, race.cars, STEP, race.rng, 1);
}

/**
 * Set `race` to the named scene and return the screen to show. Any other
 * name is the title screen.
 */
export function stageShot(name, race) {
  if (name !== 'race' && name !== 'finish') return;
  race.startRace();
  // Skip the countdown: the green light is already out.
  race.screen = SCREEN_RACE;
  race.raceMs = 0;
  race.cars.forEach((c) => { c.lapStart = 0; });
  const limit = name === 'finish' ? FINISH_LIMIT_SECONDS : RACE_SECONDS;
  for (let step = 0; step < limit / STEP; step += 1) {
    race.update(STEP, autopilot(race));
    if (race.screen === SCREEN_FINISH) break;
  }
  // A finish shot wants the results screen, even if the field is still out.
  if (name === 'finish' && race.screen !== SCREEN_FINISH) {
    race.cars.forEach((c) => { if (!c.finished) { c.finished = true; c.finishMs = race.raceMs; } });
    race.screen = SCREEN_FINISH;
  }
}
