// car.js — arcade car physics and the little canvas portraits of the cars.
// One job: given throttle/steer/brake inputs, move a car the way an arcade
// racer should move — grippy until you ask for a drift, then visibly sideways.

import { nearestOnTrack, TRACK_HALF_WIDTH } from './track.js';

export const SPEED_TO_KMH = 0.78;

let nextId = 1;

export function createCar(spec, x, y, angle) {
  return {
    id: nextId++,
    number: spec.number ?? nextId,
    name: spec.name,
    color: spec.color,
    trim: spec.trim,
    style: spec.style, // 0 hatch, 1 wedge with spoiler, 2 rounded tourer
    skill: spec.skill ?? 1,
    x, y, angle,
    vx: 0, vy: 0,
    speed: 0,          // signed speed along the nose, px/s
    steerVis: 0,
    drifting: false,
    offTrack: false,
    scrape: 0,         // frames of visible barrier scrape sparks
    maxSpeed: spec.maxSpeed,
    accel: spec.accel,
    finished: false,
    finishTime: null,
    isPlayer: !!spec.isPlayer,
  };
}

// inputs: { up, down, left, right, drift } each boolean.
// track is consulted only for the off-track slowdown.
export function stepCar(car, input, dt, track) {
  const fwdX = Math.cos(car.angle);
  const fwdY = Math.sin(car.angle);
  const rightX = -fwdY;
  const rightY = fwdX;

  let fwdSpeed = car.vx * fwdX + car.vy * fwdY;
  let latSpeed = car.vx * rightX + car.vy * rightY;

  // Where are we relative to the asphalt?
  const near = nearestOnTrack(track, car.x, car.y, car._hint ?? track.startIndex);
  car._hint = near.index;
  car.offTrack = near.dist > TRACK_HALF_WIDTH + 4;
  const topSpeed = car.maxSpeed * (car.offTrack ? 0.46 : 1);

  // Throttle and brake.
  if (input.up) fwdSpeed += car.accel * dt;
  if (input.down) fwdSpeed -= (fwdSpeed > 8 ? 430 : 150) * dt;
  // Rolling drag + a soft wall at top speed.
  fwdSpeed -= fwdSpeed * 0.55 * dt;
  if (fwdSpeed > topSpeed) fwdSpeed = Math.max(topSpeed, fwdSpeed - 260 * dt);
  if (fwdSpeed < -70) fwdSpeed = -70;

  // Steering: needs speed to bite, and bites harder mid-range.
  const steerIn = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  const speedFactor = Math.min(Math.abs(fwdSpeed) / 60, 1) * (1 - Math.max(0, Math.abs(fwdSpeed) - 190) / 700);
  const turnRate = 2.55 * speedFactor * (input.drift ? 1.3 : 1) * Math.sign(fwdSpeed || 1);
  car.angle += steerIn * turnRate * dt;
  car.steerVis += (steerIn - car.steerVis) * Math.min(1, dt * 10);

  // Drift: handbrake, or steering hard while carrying real speed, breaks the
  // rear loose. While drifting the car keeps more of its sideways velocity.
  const wantDrift = input.drift && Math.abs(fwdSpeed) > 70;
  const hardSteer = Math.abs(steerIn) > 0 && Math.abs(fwdSpeed) > 205;
  car.drifting = wantDrift || (hardSteer && car.drifting) || (wantDrift && car.drifting);
  if (wantDrift) car.drifting = true;
  if (!input.drift && Math.abs(latSpeed) < 14) car.drifting = false;

  // Grip fades as speed climbs: carry too much into a corner and the car
  // pushes wide onto the grass. Braking early is what keeps the lap alive.
  const gripFade = 1 - Math.min(0.45, Math.max(0, Math.abs(fwdSpeed) - 150) / 300);
  const grip = (car.drifting ? 2.1 : 9.5) * gripFade;
  latSpeed -= latSpeed * Math.min(1, grip * dt);
  if (car.drifting) fwdSpeed -= fwdSpeed * 0.32 * dt; // drifting bleeds speed

  // Recompose velocity along the (possibly new) heading.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  car.vx = nfx * fwdSpeed + -nfy * latSpeed;
  car.vy = nfy * fwdSpeed + nfx * latSpeed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = fwdSpeed;
  car.latSpeed = latSpeed;
  if (car.scrape > 0) car.scrape--;
  return car;
}

// Simple circle collision: push apart, share a little momentum, spark if the
// player is involved so a scrape reads on screen.
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = 34;
  if (d === 0 || d >= min) return;
  const push = (min - d) / 2;
  const nx = dx / d, ny = dy / d;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const damp = 0.86;
  a.vx *= damp; a.vy *= damp;
  b.vx *= damp; b.vy *= damp;
  if (a.isPlayer || b.isPlayer) { a.scrape = 6; b.scrape = 6; }
}

export function drawCar(ctx, car, time) {
  ctx.save();
  ctx.translate(car.x, car.y);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 19, 10, car.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(car.angle);
  // Drift tilt: the body yaws a touch beyond the velocity when sliding.
  if (car.drifting) ctx.rotate(Math.sign(car.latSpeed || 1) * 0.06);

  const L = 41, W = 21.5;
  // Tyres.
  ctx.fillStyle = '#14161a';
  const wy = W / 2 - 1;
  const steerA = car.steerVis * 0.42;
  for (const [tx, ty, front] of [[11, -wy, 1], [11, wy, 1], [-11, -wy, 0], [-11, wy, 0]]) {
    ctx.save();
    ctx.translate(tx, ty);
    if (front) ctx.rotate(steerA);
    ctx.fillRect(-4.5, -2.4, 9, 4.8);
    ctx.restore();
  }
  // Body by silhouette style.
  ctx.fillStyle = car.color;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (car.style === 1) {
    // Wedge: pointed nose, wide tail.
    ctx.moveTo(L / 2 + 3, 0);
    ctx.lineTo(L / 2 - 6, -W / 2 + 2);
    ctx.lineTo(-L / 2, -W / 2);
    ctx.lineTo(-L / 2, W / 2);
    ctx.lineTo(L / 2 - 6, W / 2 - 2);
    ctx.closePath();
  } else if (car.style === 2) {
    // Rounded tourer.
    ctx.moveTo(-L / 2, -W / 2 + 3);
    ctx.quadraticCurveTo(-L / 2, -W / 2, -L / 2 + 5, -W / 2);
    ctx.lineTo(L / 2 - 7, -W / 2);
    ctx.quadraticCurveTo(L / 2 + 2, -W / 2, L / 2 + 2, 0);
    ctx.quadraticCurveTo(L / 2 + 2, W / 2, L / 2 - 7, W / 2);
    ctx.lineTo(-L / 2 + 5, W / 2);
    ctx.quadraticCurveTo(-L / 2, W / 2, -L / 2, W / 2 - 3);
    ctx.closePath();
  } else {
    // Hatch.
    ctx.moveTo(-L / 2, -W / 2);
    ctx.lineTo(L / 2 - 4, -W / 2 + 1.5);
    ctx.quadraticCurveTo(L / 2 + 2, 0, L / 2 - 4, W / 2 - 1.5);
    ctx.lineTo(-L / 2, W / 2);
    ctx.quadraticCurveTo(-L / 2 - 2, 0, -L / 2, -W / 2);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  // Cabin / windscreen.
  ctx.fillStyle = car.trim;
  ctx.beginPath();
  ctx.ellipse(-1, 0, 8.6, 6.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(190,230,255,0.85)';
  ctx.beginPath();
  ctx.ellipse(3.4, 0, 3.6, 5.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // Racing stripe + nose detail.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(6, -1.4, 12, 2.8);
  // Roof roundel with the car's number.
  ctx.fillStyle = '#f5f3ee';
  ctx.beginPath();
  ctx.arc(-4.5, 0, 4.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#14161a';
  ctx.font = '900 7.5px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -4.5, 0.4);
  // Spoiler on the wedge.
  if (car.style === 1) {
    ctx.fillStyle = '#14161a';
    ctx.fillRect(-L / 2 - 2, -W / 2 - 1.5, 4.4, W + 3);
  }
  // Headlights.
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(L / 2 - 1, -W / 2 + 3.4, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(L / 2 - 1, W / 2 - 3.4, 1.9, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Player marker: a bobbing chevron so you can always find your car.
  if (car.isPlayer) {
    const bob = Math.sin(time * 5) * 2.4;
    ctx.save();
    ctx.translate(car.x, car.y - 27 + bob);
    ctx.fillStyle = '#ffd23e';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-7, -4);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  // Scrape sparks.
  if (car.scrape > 0) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.fillStyle = '#ffcf4d';
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + time * 31;
      ctx.fillRect(Math.cos(a) * 16, Math.sin(a) * 10, 2.4, 2.4);
    }
    ctx.restore();
  }
}
