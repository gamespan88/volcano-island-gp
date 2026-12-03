// ai.js — the rival drivers. Each one follows the centreline with its own
// lane offset and courage, brakes for the corners the geometry makes slow,
// and is rubber-banded just enough that the field stays close all race.

import { pointAtProgress, cornerSpeedAt } from './track.js';

export function createDriver(car, styleSeed) {
  return {
    car,
    laneBase: (styleSeed % 3 - 1) * 15,       // preferred side of the road
    lanePhase: styleSeed * 1.93,
    courage: 0.9 + (styleSeed % 5) * 0.035,   // how much of a corner speed it dares
    progress: null,                            // attached by race.js
  };
}

// Returns an input object in the same shape the player's keyboard produces.
export function driveInput(driver, track, race, dt, time) {
  const car = driver.car;
  const prog = driver.progress.total;
  // Look ahead further the faster we go.
  const look = 46 + Math.abs(car.speed) * 0.42;
  const target = pointAtProgress(track, prog + look);
  const lane = driver.laneBase + Math.sin(time * 0.35 + driver.lanePhase) * 7;
  const tx = target.x + -target.ty * lane;
  const ty = target.y + target.tx * lane;

  // Avoidance: if a car sits just ahead, step aside a little and lift.
  let avoidX = 0, avoidY = 0, lift = false;
  for (const other of race.cars) {
    if (other === car) continue;
    const dx = other.x - car.x, dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 4 && ahead < 52 && Math.abs(side) < 20) {
      avoidX += -Math.sign(side || 1) * Math.cos(car.angle + Math.PI / 2) * 26;
      avoidY += -Math.sign(side || 1) * Math.sin(car.angle + Math.PI / 2) * 26;
      lift = true;
    }
  }

  const aimX = tx + avoidX, aimY = ty + avoidY;
  const want = Math.atan2(aimY - car.y, aimX - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  // Corner speed the geometry demands, softened by this driver's courage and
  // by the rubber band: a rival far behind the player finds a little pace, a
  // rival far ahead eases off, so nobody runs away with the race.
  const playerProg = race.playerProgress();
  const gap = prog - playerProg; // + = ahead of the player
  const band = Math.max(0.9, Math.min(1.09, 1 - gap / 9000));
  const corner = cornerSpeedAt(track, prog, 150) * driver.courage;
  const targetSpeed = Math.min(car.maxSpeed * band, corner * band + 26);

  const input = { up: false, down: false, left: false, right: false, drift: false };
  if (diff > 0.06) input.right = true;
  else if (diff < -0.06) input.left = true;
  if (car.speed < targetSpeed - 4 && !lift) input.up = true;
  else if (car.speed > targetSpeed + 16) input.down = true;
  // A rival only drifts when a corner arrives far too hot.
  if (Math.abs(diff) > 0.5 && car.speed > 200) input.drift = true;
  return input;
}
