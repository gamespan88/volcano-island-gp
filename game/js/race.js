// race.js — the race itself: grid, countdown, laps, positions, timing,
// drift smoke and skid marks, and the finish. Owns every car and the clock.

import {
  buildTrack, buildScenery, createProgress, advanceProgress, pointAtProgress,
  drawIsland, drawTrackSurface, drawScenery,
} from './track.js';
import { createCar, stepCar, collideCars, drawCar } from './car.js';
import { createDriver, driveInput } from './ai.js';

export const LAPS_TOTAL = 3;

const FIELD = [
  { number: 7, name: 'EMBER GT — YOU', color: '#e33d3d', trim: '#2b2f36', style: 1, maxSpeed: 242, accel: 262, isPlayer: true },
  { number: 3, name: 'LAGOON GT', color: '#2ea8a0', trim: '#123c3a', style: 1, maxSpeed: 238, accel: 252 },
  { number: 5, name: 'PALM TAXI', color: '#f2b134', trim: '#4a3205', style: 0, maxSpeed: 234, accel: 258 },
  { number: 9, name: 'DUSK WING', color: '#7a4fd0', trim: '#241239', style: 1, maxSpeed: 240, accel: 248 },
  { number: 2, name: 'FOAM RUNNER', color: '#eef1f2', trim: '#7a8894', style: 2, maxSpeed: 231, accel: 244 },
  { number: 4, name: 'PALM VIPER', color: '#4caf50', trim: '#173d1a', style: 0, maxSpeed: 236, accel: 250 },
];

export function createRace(sound) {
  const track = buildTrack();
  const scenery = buildScenery(track);
  const race = {
    track, scenery, sound,
    state: 'countdown', // countdown -> racing -> finished
    countT: 0,
    lastCount: 4,
    raceTime: 0,
    cars: [],
    drivers: [],
    progress: new Map(),
    lapTimes: new Map(),
    smoke: [],
    skids: [],
    banner: null,
    results: null,
    player: null,
    reset() { setupGrid(this); },
    playerProgress() { return this.progress.get(this.player).total; },
    standings() {
      return [...this.cars].sort((a, b) =>
        this.progress.get(b).total - this.progress.get(a).total);
    },
    playerPosition() {
      return this.standings().indexOf(this.player) + 1;
    },
    playerLap() {
      const total = this.playerProgress();
      return Math.max(1, Math.min(LAPS_TOTAL, Math.floor(total / this.track.length) + 1));
    },
  };
  setupGrid(race);
  return race;
}

function setupGrid(race) {
  race.cars = [];
  race.drivers = [];
  race.progress.clear();
  race.lapTimes.clear();
  race.smoke = [];
  race.skids = [];
  race.state = 'countdown';
  race.countT = 0;
  race.lastCount = 4;
  race.raceTime = 0;
  race.banner = null;
  race.results = null;

  FIELD.forEach((spec, i) => {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const total = -36 - row * 46;
    const lateral = col === 0 ? -23 : 23;
    const p = pointAtProgress(race.track, total);
    const x = p.x + -p.ty * lateral;
    const y = p.y + p.tx * lateral;
    const car = createCar(spec, x, y, Math.atan2(p.ty, p.tx));
    car._hint = p.index;
    const prog = createProgress(race.track);
    prog.index = p.index;
    prog.total = total;
    race.cars.push(car);
    race.progress.set(car, prog);
    race.lapTimes.set(car, { last: null, best: null, lapStart: 0 });
    if (spec.isPlayer) race.player = car;
    else race.drivers.push(createDriver(car, i + 2));
  });
  for (const d of race.drivers) d.progress = race.progress.get(d.car);
}

// Place a car at an exact race distance (used by the screenshot staging).
export function placeCar(race, car, total, lateral = 0, speed = 0, angleOffset = 0) {
  const p = pointAtProgress(race.track, total);
  car.x = p.x + -p.ty * lateral;
  car.y = p.y + p.tx * lateral;
  car.angle = Math.atan2(p.ty, p.tx) + angleOffset;
  car.vx = Math.cos(car.angle) * speed;
  car.vy = Math.sin(car.angle) * speed;
  car.speed = speed;
  car._hint = p.index;
  const prog = race.progress.get(car);
  prog.index = p.index;
  prog.total = total;
}

export function updateRace(race, input, dt, time) {
  const { track } = race;

  if (race.state === 'countdown') {
    race.countT += dt;
    const count = Math.ceil(3 - race.countT + 0.999);
    if (count !== race.lastCount && count >= 0) {
      race.lastCount = count;
      race.sound.count(count === 0);
    }
    if (race.countT >= 3.05) {
      race.state = 'racing';
      race.banner = { text: 'GO!', ttl: 0.9, color: '#7be495' };
    }
    return;
  }
  if (race.state !== 'racing') return;

  race.raceTime += dt;
  race.frame = (race.frame || 0) + 1;
  if (race.banner) {
    race.banner.ttl -= dt;
    if (race.banner.ttl <= 0) race.banner = null;
  }

  // Inputs: the player from the keyboard, the field from their drivers.
  const inputs = new Map();
  inputs.set(race.player, input);
  for (const d of race.drivers) inputs.set(d.car, driveInput(d, track, race, dt, time));

  for (const car of race.cars) {
    const before = race.progress.get(car).total;
    stepCar(car, inputs.get(car), dt, track);
    const near = advanceProgress(track, race.progress.get(car), car.x, car.y);
    car._nearDist = near.dist;
    const prog = race.progress.get(car);
    // Lap bookkeeping.
    const lapBefore = Math.floor(before / track.length);
    const lapAfter = Math.floor(prog.total / track.length);
    if (lapAfter > lapBefore && prog.total > 0) {
      const lt = race.lapTimes.get(car);
      const lapTime = race.raceTime - lt.lapStart;
      if (lapBefore >= 0 && lapTime > 3) {
        lt.last = lapTime;
        if (!lt.best || lapTime < lt.best) lt.best = lapTime;
      }
      lt.lapStart = race.raceTime;
      if (car.isPlayer) {
        if (lapAfter === LAPS_TOTAL - 1) {
          race.banner = { text: 'FINAL LAP!', ttl: 2.2, color: '#ffd23e' };
          race.sound.lap();
        } else if (lapAfter < LAPS_TOTAL) {
          race.banner = { text: `LAP ${lapAfter + 1}`, ttl: 1.6, color: '#ffffff' };
          race.sound.lap();
        }
      }
    }
    if (!car.finished && prog.total >= LAPS_TOTAL * track.length) {
      car.finished = true;
      car.finishTime = race.raceTime;
      if (car.isPlayer) finishRace(race);
    }
    // Exhaust puffs while a car is working hard off the line.
    const inp = inputs.get(car);
    if (inp.up && Math.abs(car.speed) < 95 && ((race.frame + car.id * 3) % 8 === 0)) {
      race.smoke.push({
        x: car.x - Math.cos(car.angle) * 17,
        y: car.y - Math.sin(car.angle) * 17,
        r: 2.6, life: 0.3, max: 0.3,
      });
    }
    // Drift dressing: smoke at the rear axle, twin skid marks.
    if (car.drifting && Math.abs(car.speed) > 55) {
      const bx = car.x - Math.cos(car.angle) * 13;
      const by = car.y - Math.sin(car.angle) * 13;
      race.smoke.push({ x: bx, y: by, r: 4, life: 0.55, max: 0.55 });
      race.skids.push({ x: bx + -Math.sin(car.angle) * 7, y: by + Math.cos(car.angle) * 7, a: 0.5 });
      race.skids.push({ x: bx - -Math.sin(car.angle) * 7, y: by - Math.cos(car.angle) * 7, a: 0.5 });
      if (race.skids.length > 1400) race.skids.splice(0, race.skids.length - 1400);
    }
  }
  // Collisions, pairwise.
  for (let i = 0; i < race.cars.length; i++) {
    for (let j = i + 1; j < race.cars.length; j++) collideCars(race.cars[i], race.cars[j]);
  }
  // Smoke life.
  for (let i = race.smoke.length - 1; i >= 0; i--) {
    const s = race.smoke[i];
    s.life -= dt;
    s.r += 26 * dt;
    s.y -= 6 * dt;
    if (s.life <= 0) race.smoke.splice(i, 1);
  }
  race.sound.engine(Math.abs(race.player.speed) / race.player.maxSpeed, race.player.drifting);
}

function finishRace(race) {
  race.state = 'finished';
  const order = race.standings();
  race.results = order.map((car) => {
    const prog = race.progress.get(car).total;
    const lt = race.lapTimes.get(car);
    return {
      car,
      time: car.finished ? car.finishTime : null,
      gapMeters: car.finished ? 0 : Math.max(0, LAPS_TOTAL * race.track.length - prog),
      best: lt.best,
    };
  });
  race.sound.jingle();
}

export function drawWorld(ctx, race, time) {
  drawIsland(ctx, race.track, race.scenery, time);
  drawTrackSurface(ctx, race.track);
  // Skid marks under everything that moves.
  ctx.fillStyle = '#26262a';
  for (const s of race.skids) {
    ctx.globalAlpha = s.a * 0.55;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawScenery(ctx, race.track, race.scenery, time);
  for (const car of race.cars) drawCar(ctx, car, time);
  // Smoke over the cars.
  for (const s of race.smoke) {
    ctx.fillStyle = `rgba(235,235,235,${0.4 * (s.life / s.max)})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
}
