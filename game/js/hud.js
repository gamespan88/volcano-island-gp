// hud.js — everything that is not the world: the chunky race panels, the
// countdown lights, the minimap, the title screen and the results table.
// Panels sit over the sea at the edges so the interface stays off the road.

import { LAPS_TOTAL } from './race.js';
import { SPEED_TO_KMH } from './car.js';

export function fmtTime(sec) {
  if (sec == null || !isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(6, 24, 33, 0.78)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.stroke();
}

function label(ctx, text, x, y, size, color = '#bfe3f2', align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `800 ${size}px system-ui, Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

function bigNumber(ctx, text, x, y, size, color = '#ffffff', align = 'left') {
  ctx.font = `900 ${size}px system-ui, Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = size / 9;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

export function drawHud(ctx, race, time) {
  const player = race.player;
  const lt = race.lapTimes.get(player);
  const lap = race.playerLap();
  const pos = race.playerPosition();

  // Lap panel, top-left.
  panel(ctx, 18, 16, 218, 118);
  label(ctx, 'LAP', 38, 48, 19, '#ffd23e');
  bigNumber(ctx, `${lap}/${LAPS_TOTAL}`, 36, 98, 46);
  label(ctx, `TIME ${fmtTime(race.raceTime)}`, 38, 124, 15, '#e8f6fc');

  // Position pill, top-centre, with the live gap to the car ahead.
  panel(ctx, 532, 16, 216, 90);
  label(ctx, 'POS', 640, 42, 15, '#ffd23e', 'center');
  bigNumber(ctx, `${pos}/6`, 640, 74, 34, '#ffffff', 'center');
  // A little arrow when the position just changed: ▲ gained, ▼ lost.
  if (race._shownPos !== undefined && race._shownPos !== pos) {
    race._posFlash = { gained: pos < race._shownPos, at: time };
  }
  race._shownPos = pos;
  if (race._posFlash && time - race._posFlash.at < 1.6 && race.state === 'racing') {
    bigNumber(ctx, race._posFlash.gained ? '▲' : '▼', 716, 74, 24, race._posFlash.gained ? '#7be495' : '#ff8a7a');
  }
  if (race.state === 'racing') {
    const order = race.standings();
    const myTotal = race.progress.get(player).total;
    let gapText = 'IN THE LEAD';
    if (pos > 1) {
      const ahead = order[pos - 2];
      const gapSec = (race.progress.get(ahead).total - myTotal) / Math.max(60, Math.abs(player.speed));
      gapText = `GAP +${gapSec.toFixed(1)}s TO ${ahead.name.split(' ')[0]}`;
    }
    label(ctx, gapText, 640, 97, 12.5, '#bfe3f2', 'center');
  }

  // Speed panel, top-right.
  panel(ctx, 1044, 16, 218, 118);
  label(ctx, 'SPEED', 1242, 48, 19, '#ffd23e', 'right');
  const kmh = Math.round(Math.abs(player.speed) * SPEED_TO_KMH);
  bigNumber(ctx, `${kmh}`, 1180, 100, 52, '#ffffff', 'right');
  label(ctx, 'km/h', 1242, 100, 20, '#bfe3f2', 'right');
  // A little speed bar.
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(1064, 112, 178, 8);
  ctx.fillStyle = player.drifting ? '#ff9a2e' : '#7be495';
  ctx.fillRect(1064, 112, 178 * Math.min(1, Math.abs(player.speed) / player.maxSpeed), 8);

  // Lap times, bottom-left.
  panel(ctx, 18, 606, 250, 96);
  label(ctx, `LAST  ${fmtTime(lt.last)}`, 36, 642, 17, '#e8f6fc');
  label(ctx, `BEST  ${fmtTime(lt.best)}`, 36, 674, 17, '#7be495');

  drawMinimap(ctx, race, time);

  // Centre banner (GO!, FINAL LAP!, ...).
  if (race.banner) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, race.banner.ttl * 2);
    bigNumber(ctx, race.banner.text, 640, 190, 54, race.banner.color, 'center');
    ctx.restore();
  }
  // Drift call-out near the player.
  if (player.drifting && race.state === 'racing') {
    bigNumber(ctx, 'DRIFT!', player.x + 26, player.y - 22, 21, '#ff9a2e');
  }
  // Off-track warning.
  if (player.offTrack && race.state === 'racing') {
    label(ctx, 'OFF TRACK — SLOW!', 640, 640, 20, '#ff8a7a', 'center');
  }
}

function drawMinimap(ctx, race, time) {
  const x0 = 1062, y0 = 556, w = 200, h = 146;
  panel(ctx, x0, y0, w, h);
  label(ctx, 'VOLCANO ISLAND', x0 + w / 2, y0 + 20, 11.5, '#ffd23e', 'center');
  const sx = (wx) => x0 + 12 + (wx / 1280) * (w - 24);
  const sy = (wy) => y0 + 26 + (wy / 720) * (h - 34);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  const pts = race.track.pts;
  for (let i = 0; i <= pts.length; i += 4) {
    const p = pts[i % pts.length];
    if (i === 0) ctx.moveTo(sx(p.x), sy(p.y)); else ctx.lineTo(sx(p.x), sy(p.y));
  }
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#ff7a26';
  ctx.beginPath();
  ctx.arc(sx(race.track.cx), sy(race.track.cy), 4, 0, Math.PI * 2);
  ctx.fill();
  for (const car of race.cars) {
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(sx(car.x), sy(car.y), car.isPlayer ? 4.6 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffd23e';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(sx(car.x), sy(car.y), 7.4 + Math.sin(time * 5) * 1.1, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

export function drawCountdown(ctx, race) {
  if (race.state !== 'countdown') return;
  const lit = Math.min(3, Math.floor(race.countT) + (race.countT > 0.02 ? 1 : 0));
  const go = race.countT >= 3.0;
  panel(ctx, 490, 250, 300, 128);
  for (let i = 0; i < 3; i++) {
    const x = 565 + i * 75;
    ctx.beginPath();
    ctx.arc(x, 300, 27, 0, Math.PI * 2);
    ctx.fillStyle = !go && i < lit ? '#ff4747' : 'rgba(255,255,255,0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  label(ctx, go ? 'GO!' : 'GET READY…', 640, 360, 24, go ? '#7be495' : '#ffffff', 'center');
}

export function drawTitle(ctx, race, time) {
  // A soft dusk band behind the words, island fully visible below it.
  const grad = ctx.createLinearGradient(0, 0, 0, 250);
  grad.addColorStop(0, 'rgba(4, 18, 26, 0.88)');
  grad.addColorStop(1, 'rgba(4, 18, 26, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1280, 250);
  label(ctx, '★ A 3-LAP SPRINT AROUND A LIVE VOLCANO ★', 640, 56, 19, '#ffd23e', 'center');
  ctx.font = '900 84px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 14;
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  const title = 'VOLCANO ISLAND GP';
  ctx.strokeText(title, 640, 138);
  const tg = ctx.createLinearGradient(0, 62, 0, 140);
  tg.addColorStop(0, '#ffe259');
  tg.addColorStop(0.55, '#ffa751');
  tg.addColorStop(1, '#ff5e3a');
  ctx.fillStyle = tg;
  ctx.fillText(title, 640, 138);
  label(ctx, 'Brake early for the hairpin. Drift the rest. Six cars, one island, no mercy.', 640, 176, 20, '#eaf7fd', 'center');
  if (Math.sin(time * 3.4) > -0.25) {
    bigNumber(ctx, 'PRESS ENTER OR CLICK TO START', 640, 668, 30, '#ffffff', 'center');
  }
  label(ctx, 'ARROWS / WASD drive · SPACE drift · M mute · R restart', 640, 700, 16, '#bfe3f2', 'center');
}

export function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(4, 16, 24, 0.55)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(ctx, 340, 128, 600, 452);
  label(ctx, '🏁  RACE COMPLETE', 640, 182, 26, '#ffd23e', 'center');
  label(ctx, 'VOLCANO ISLAND GP — 3 LAPS', 640, 212, 15, '#bfe3f2', 'center');
  const rows = race.results ?? [];
  rows.forEach((r, i) => {
    const y = 262 + i * 44;
    if (r.car.isPlayer) {
      ctx.fillStyle = 'rgba(255, 210, 62, 0.16)';
      ctx.beginPath();
      ctx.roundRect(362, y - 26, 556, 38, 8);
      ctx.fill();
    }
    bigNumber(ctx, `${i + 1}`, 396, y, 24, i === 0 ? '#ffd23e' : '#ffffff');
    ctx.fillStyle = r.car.color;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.roundRect(424, y - 19, 30, 15, 4);
    ctx.fill();
    ctx.stroke();
    label(ctx, r.car.name, 468, y, 19, '#ffffff');
    const right = r.time != null ? fmtTime(r.time) : `+${Math.round(r.gapMeters)} m`;
    label(ctx, right, 812, y, 19, '#e8f6fc', 'right');
    label(ctx, r.best ? `best ${fmtTime(r.best)}` : '', 906, y, 13.5, '#8fb8c9', 'right');
  });
  if (Math.sin(performance.now() / 380) > -0.3) {
    label(ctx, 'PRESS ENTER — RACE AGAIN', 640, 552, 20, '#7be495', 'center');
  }
}
