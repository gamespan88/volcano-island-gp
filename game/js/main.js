// main.js — boot, screens and the frame loop. Also the screenshot staging:
// open the game with ?shot=title|start|race|drift|finish&seed=1 and it poses
// a real, deterministic scene of itself for the entry's screenshots.

import { createInput } from './input.js';
import { createSound } from './sound.js';
import { createRace, updateRace, drawWorld, placeCar, LAPS_TOTAL } from './race.js';
import { pointAtProgress } from './track.js';
import { drawHud, drawCountdown, drawTitle, drawResults, fmtTime } from './hud.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') ?? 1) || 1;

const sound = createSound(!shot);
const input = createInput();
const race = createRace(sound);

let screen = shot ? 'race' : 'title';
if (shot === 'title') screen = 'title';

addEventListener('pointerdown', () => {
  sound.unlock();
  confirmPressed = true;
});
let confirmPressed = false;
let prevMute = false;
let prevRestart = false;

// ---------- screenshot staging ----------

function stageShot() {
  const L = race.track.length;
  const player = race.player;
  const byName = (frag) => race.cars.find((c) => c.name.includes(frag));
  const setPlayerFacts = (raceTime, last, best) => {
    race.raceTime = raceTime;
    const lt = race.lapTimes.get(player);
    lt.last = last;
    lt.best = best;
    lt.lapStart = raceTime - 12;
  };

  if (shot === 'start') {
    race.state = 'countdown';
    race.countT = 1.15; // two red lights lit
    race.lastCount = 2;
  } else if (shot === 'race') {
    race.state = 'racing';
    const pTotal = L + (L - 70);
    placeCar(race, byName('LAGOON'), pTotal + 58, -9, 236);
    placeCar(race, player, pTotal, 6, 240);
    placeCar(race, byName('TAXI'), pTotal - 150, -14, 228);
    placeCar(race, byName('DUSK'), pTotal - 305, 12, 231);
    placeCar(race, byName('FOAM'), pTotal - 520, -6, 222);
    placeCar(race, byName('VIPER'), pTotal - 770, 10, 226);
    setPlayerFacts(84.316, 41.208, 40.874);
    // Old battles leave their marks: faint skids through the hairpin.
    let hs = 0, hk = 0;
    race.track.pts.forEach((p) => {
      if (Math.abs(p.curvature) > hk) { hk = Math.abs(p.curvature); hs = p.s; }
    });
    for (let d = -70; d < 90; d += 7) {
      const p = pointAtProgress(race.track, hs + d);
      const nx = -p.ty, ny = p.tx;
      race.skids.push({ x: p.x + nx * 6, y: p.y + ny * 6, a: 0.34 });
      race.skids.push({ x: p.x - nx * 6, y: p.y - ny * 6, a: 0.34 });
    }
  } else if (shot === 'drift') {
    race.state = 'racing';
    // The sharpest point on the loop is the hairpin: stage the drift there.
    let hi = 0, hs = 0;
    race.track.pts.forEach((p) => {
      if (Math.abs(p.curvature) > Math.abs(hi)) { hi = p.curvature; hs = p.s; }
    });
    const pTotal = L + hs;
    placeCar(race, byName('LAGOON'), pTotal + L * 0.55, 0, 200);
    placeCar(race, byName('DUSK'), pTotal + 95, -10, 196);
    placeCar(race, player, pTotal, 4, 181, 0.42);
    player.drifting = true;
    player.latSpeed = 42;
    placeCar(race, byName('TAXI'), pTotal - 165, 8, 205);
    placeCar(race, byName('FOAM'), pTotal - 335, -12, 198);
    placeCar(race, byName('VIPER'), pTotal - 545, 5, 202);
    // Twin skid marks trailing the slide, and a mouthful of smoke.
    for (let d = 10; d < 170; d += 7) {
      const p = pointAtProgress(race.track, pTotal - d);
      const nx = -p.ty, ny = p.tx;
      const slide = Math.sin((d / 170) * Math.PI) * 10;
      race.skids.push({ x: p.x + nx * (7 + slide), y: p.y + ny * (7 + slide), a: 0.55 });
      race.skids.push({ x: p.x + nx * (-7 + slide), y: p.y + ny * (-7 + slide), a: 0.55 });
    }
    for (let i = 0; i < 13; i++) {
      race.smoke.push({
        x: player.x - Math.cos(player.angle) * (12 + i * 3.4) + (i % 3 - 1) * 5,
        y: player.y - Math.sin(player.angle) * (12 + i * 3.4) + (i % 4 - 1.5) * 4,
        r: 5 + i * 1.5, life: 0.55 - i * 0.03, max: 0.55,
      });
    }
    setPlayerFacts(88.02, 42.105, 40.874);
  } else if (shot === 'finish') {
    race.state = 'finished';
    const full = LAPS_TOTAL * L;
    const finish = (car, total, time, best) => {
      placeCar(race, car, total, 0, 0);
      car.finished = true;
      car.finishTime = time;
      race.lapTimes.get(car).best = best;
      race.lapTimes.get(car).last = best + 0.9;
    };
    finish(byName('LAGOON'), full + 80, 122.977, 39.982);
    finish(player, full + 45, 124.318, 40.874);
    finish(byName('DUSK'), full + 18, 126.54, 40.611);
    finish(byName('TAXI'), full + 2, 128.204, 41.733);
    placeCar(race, byName('VIPER'), full - 96, 0, 190);
    race.lapTimes.get(byName('VIPER')).best = 42.31;
    placeCar(race, byName('FOAM'), full - 210, 0, 176);
    race.lapTimes.get(byName('FOAM')).best = 43.05;
    race.raceTime = 124.318;
    race.results = race.standings().map((car) => ({
      car,
      time: car.finished ? car.finishTime : null,
      gapMeters: car.finished ? 0 : Math.max(0, full - race.progress.get(car).total),
      best: race.lapTimes.get(car).best,
    }));
  }
  void seed;
}

// ---------- frame loop ----------

function draw(time) {
  drawWorld(ctx, race, time);
  if (screen === 'title') {
    drawTitle(ctx, race, time);
  } else {
    drawHud(ctx, race, time);
    drawCountdown(ctx, race);
    if (race.state === 'finished') drawResults(ctx, race);
  }
}

if (shot) {
  stageShot();
  const frozenTime = shot === 'title' ? 2.1 : 3.7;
  const renderFrozen = () => {
    draw(frozenTime);
    requestAnimationFrame(renderFrozen);
  };
  renderFrozen();
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    const time = now / 1000;

    const confirm = input.confirm || confirmPressed;
    confirmPressed = false;
    if (input.mute && !prevMute) sound.toggleMute();
    prevMute = input.mute;

    if (screen === 'title') {
      if (confirm) {
        sound.unlock();
        race.reset();
        screen = 'race';
        input.clearConfirm();
      }
    } else {
      if (input.restart && !prevRestart) race.reset();
      if (race.state === 'finished' && confirm) {
        race.reset();
        input.clearConfirm();
      }
      if (race.state !== 'finished') updateRace(race, input, dt, time);
    }
    prevRestart = input.restart;
    draw(time);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void fmtTime;
