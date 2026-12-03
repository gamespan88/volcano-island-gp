// track.js — the Volcano Island circuit: one closed loop around a smoking
// volcano. Owns the centreline maths (length, curvature, nearest point) and
// every brush stroke of the island: water, sand, grass, asphalt, palms,
// lighthouse, grandstand and the volcano itself.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TRACK_HALF_WIDTH = 46;

const CX = 640;
const CY = 366;

// Deterministic little RNG so scenery is identical on every load (and in
// every screenshot): mulberry32.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function radiusAt(theta) {
  const rx = 372 + 58 * Math.sin(2 * theta + 0.7) + 34 * Math.sin(3 * theta + 2.1) + 18 * Math.cos(5 * theta + 0.4);
  const ry = 232 + 40 * Math.sin(2 * theta + 2.6) + 26 * Math.cos(3 * theta + 0.9) + 12 * Math.sin(4 * theta + 1.7);
  // The hairpin: pull the east side inward so one corner genuinely bites.
  const d = Math.atan2(Math.sin(theta - 0.55), Math.cos(theta - 0.55));
  const pinch = 97 * Math.exp(-(d * d) / (2 * 0.13 * 0.13));
  return { rx: rx - pinch, ry: ry - pinch * 0.72 };
}

export function buildTrack() {
  const N = 720;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const theta = (i / N) * Math.PI * 2;
    const { rx, ry } = radiusAt(theta);
    pts.push({ x: CX + rx * Math.cos(theta), y: CY + ry * Math.sin(theta), theta });
  }
  // Cumulative length, tangents and curvature per point.
  let length = 0;
  for (let i = 0; i < N; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % N];
    a.segLen = Math.hypot(b.x - a.x, b.y - a.y);
    a.s = length;
    length += a.segLen;
  }
  for (let i = 0; i < N; i++) {
    const prev = pts[(i - 1 + N) % N];
    const next = pts[(i + 1) % N];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    pts[i].tx = dx / m;
    pts[i].ty = dy / m;
    // Signed curvature from the heading change over the local arc.
    const p2 = pts[(i - 2 + N) % N];
    const n2 = pts[(i + 2) % N];
    const h1 = Math.atan2(pts[i].y - p2.y, pts[i].x - p2.x);
    const h2 = Math.atan2(n2.y - pts[i].y, n2.x - pts[i].x);
    let dh = h2 - h1;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    pts[i].curvature = dh / Math.max(pts[i].segLen * 4, 1);
  }
  // Start/finish sits on the bottom straight: the point nearest theta = PI/2.
  let startIndex = 0;
  let best = Infinity;
  for (let i = 0; i < N; i++) {
    const d = Math.abs(Math.atan2(Math.sin(pts[i].theta - Math.PI / 2), Math.cos(pts[i].theta - Math.PI / 2)));
    if (d < best) { best = d; startIndex = i; }
  }
  return { pts, N, length, startIndex, cx: CX, cy: CY, halfWidth: TRACK_HALF_WIDTH };
}

// Index of the centreline point nearest (x, y), searching a window around a
// hint so per-frame cost stays tiny. Returns also the signed side distance.
export function nearestOnTrack(track, x, y, hint) {
  const { pts, N } = track;
  let bestI = hint;
  let bestD = Infinity;
  for (let k = -26; k <= 26; k++) {
    const i = (hint + k + N * 2) % N;
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; bestI = i; }
  }
  const p = pts[bestI];
  const dist = Math.sqrt(bestD);
  const side = (x - p.x) * -p.ty + (y - p.y) * p.tx; // >0 = left of travel
  return { index: bestI, dist, side, point: p };
}

// Continuous race progress: total distance travelled along the loop from the
// start line, accumulated from segment-index deltas so laps just fall out.
export function createProgress(track) {
  return { index: track.startIndex, total: 0, lapStartTotal: 0 };
}

export function advanceProgress(track, prog, x, y) {
  const near = nearestOnTrack(track, x, y, prog.index);
  const { pts, N } = track;
  let di = near.index - prog.index;
  if (di > N / 2) di -= N;
  if (di < -N / 2) di += N;
  // Walk the segments between the old and new index, signed.
  let delta = 0;
  if (di > 0) {
    for (let k = 0; k < di; k++) delta += pts[(prog.index + k) % N].segLen;
  } else if (di < 0) {
    for (let k = -1; k >= di; k--) delta -= pts[(prog.index + k + N) % N].segLen;
  }
  prog.total += delta;
  prog.index = near.index;
  return near;
}

// A point at a given total progress (grid slots, AI lookahead, staging).
export function pointAtProgress(track, total) {
  const { pts, N, length } = track;
  let s = ((total % length) + length) % length;
  // Binary search over cumulative s.
  let lo = 0, hi = N - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pts[mid].s <= s) lo = mid; else hi = mid - 1;
  }
  const p = pts[lo];
  const frac = p.segLen > 0 ? (s - p.s) / p.segLen : 0;
  const q = pts[(lo + 1) % N];
  return {
    x: p.x + (q.x - p.x) * frac,
    y: p.y + (q.y - p.y) * frac,
    tx: p.tx, ty: p.ty, index: lo,
    curvature: p.curvature,
  };
}

// The slowest corner speed the geometry asks for near a progress value:
// AI drivers and the player's brake hint both read this.
export function cornerSpeedAt(track, total, lookAhead = 130) {
  let worst = Infinity;
  for (let d = 0; d <= lookAhead; d += 22) {
    const p = pointAtProgress(track, total + d);
    const k = Math.abs(p.curvature);
    if (k > 0.0004) worst = Math.min(worst, Math.sqrt(980 / k));
  }
  return worst;
}

// ---------- scenery (precomputed once, deterministic) ----------

export function buildScenery(track, seed = 7) {
  const rand = rng(seed);
  const palms = [];
  let guard = 0;
  while (palms.length < 64 && guard++ < 3000) {
    const x = 60 + rand() * (VIEW_W - 120);
    const y = 46 + rand() * (VIEW_H - 92);
    const near = nearestOnTrack(track, x, y, nearestHint(track, x, y));
    if (near.dist < TRACK_HALF_WIDTH + 20) continue;
    if (Math.hypot(x - CX, y - CY) < 128) continue; // keep the volcano clear
    if (!insideIsland(track, x, y, 0.99)) continue;
    palms.push({ x, y, s: 0.75 + rand() * 0.6, lean: (rand() - 0.5) * 0.5 });
  }
  const rocks = [];
  guard = 0;
  while (rocks.length < 26 && guard++ < 1500) {
    const x = 20 + rand() * (VIEW_W - 40);
    const y = 16 + rand() * (VIEW_H - 32);
    if (insideIsland(track, x, y, 1.1)) continue;
    rocks.push({ x, y, s: 4 + rand() * 9, r: rand() * Math.PI });
  }
  // Bushes: dark blobs that give the infield its texture.
  const bushes = [];
  guard = 0;
  while (bushes.length < 30 && guard++ < 3000) {
    const x = 60 + rand() * (VIEW_W - 120);
    const y = 46 + rand() * (VIEW_H - 92);
    const near = nearestOnTrack(track, x, y, nearestHint(track, x, y));
    if (near.dist < TRACK_HALF_WIDTH + 14) continue;
    if (Math.hypot(x - CX, y - CY) < 122) continue;
    if (!insideIsland(track, x, y, 0.99)) continue;
    bushes.push({ x, y, s: 4.5 + rand() * 5.5 });
  }
  // Beach umbrellas dotted along the sand ring.
  const umbrellas = [];
  for (let i = 0; i < 8; i++) {
    const p = track.pts[Math.floor(rand() * track.N)];
    umbrellas.push({
      x: CX + (p.x - CX) * 1.222,
      y: CY + (p.y - CY) * 1.222,
      color: ['#ff5d5d', '#ffd23e', '#5db9ff', '#ff8ac2'][i % 4],
    });
  }
  // Lighthouse: first good grass spot in the north-east, off the road.
  let lighthouse = { x: 1078, y: 108 };
  for (let t = 0; t < 400; t++) {
    const x = 950 + rand() * 240;
    const y = 56 + rand() * 130;
    const near = nearestOnTrack(track, x, y, nearestHint(track, x, y));
    if (near.dist > TRACK_HALF_WIDTH + 30 && insideIsland(track, x, y, 1.0)) { lighthouse = { x, y }; break; }
  }
  return { palms, rocks, lighthouse, bushes, umbrellas };
}

function nearestHint(track, x, y) {
  // Coarse hint for scenery-time searches only: scan every 12th point.
  let best = 0, bestD = Infinity;
  for (let i = 0; i < track.N; i += 12) {
    const dx = track.pts[i].x - x, dy = track.pts[i].y - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// Is (x, y) inside the island blob? The island is the centreline loop scaled
// outward from its centre; test by angle against the loop radius.
export function insideIsland(track, x, y, scale) {
  const dx = x - CX, dy = y - CY;
  const theta = Math.atan2(dy, dx);
  const { rx, ry } = radiusAt(theta < 0 ? theta + Math.PI * 2 : theta);
  const ex = (dx / (rx * 1.24 * scale));
  const ey = (dy / (ry * 1.24 * scale));
  return ex * ex + ey * ey <= 1;
}

function loopPath(ctx, track, scale) {
  const { pts, N } = track;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const p = pts[i % N];
    const x = CX + (p.x - CX) * scale;
    const y = CY + (p.y - CY) * scale;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// ---------- drawing ----------

export function drawIsland(ctx, track, scenery, time) {
  // Water.
  const water = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  water.addColorStop(0, '#11658c');
  water.addColorStop(1, '#0a4468');
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Lazy wave flecks.
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 46; i++) {
    const wx = ((i * 173.3) % 1240) + 20;
    const wy = ((i * 97.7) % 680) + 20;
    const wob = Math.sin(time * 0.7 + i * 1.7) * 3;
    ctx.moveTo(wx, wy + wob);
    ctx.quadraticCurveTo(wx + 9, wy - 3 + wob, wx + 18, wy + wob);
  }
  ctx.stroke();
  for (const r of scenery.rocks) {
    ctx.save();
    ctx.translate(r.x, r.y);
    ctx.rotate(r.r);
    ctx.fillStyle = '#5d6d74';
    ctx.beginPath();
    ctx.ellipse(0, 0, r.s, r.s * 0.66, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.ellipse(-r.s * 0.25, -r.s * 0.2, r.s * 0.5, r.s * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Sand ring, then grass.
  loopPath(ctx, track, 1.245);
  ctx.fillStyle = '#ecd28a';
  ctx.fill();
  loopPath(ctx, track, 1.185);
  const grass = ctx.createRadialGradient(CX, CY, 80, CX, CY, 560);
  grass.addColorStop(0, '#57a047');
  grass.addColorStop(1, '#3c7f36');
  ctx.fillStyle = grass;
  ctx.fill();
}

export function drawTrackSurface(ctx, track) {
  const { pts, N } = track;
  const trace = (width, style) => {
    ctx.beginPath();
    for (let i = 0; i <= N; i++) {
      const p = pts[i % N];
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };
  trace(TRACK_HALF_WIDTH * 2 + 26, '#7a4a2b');       // dirt shoulder
  trace(TRACK_HALF_WIDTH * 2 + 16, '#e8e4da');       // white edge band
  trace(TRACK_HALF_WIDTH * 2 + 4, '#40454d');        // asphalt
  trace(54, 'rgba(18,19,23,0.14)');                  // the worn racing line
  // Rumble strips: alternating red/white dashes just inside the edges.
  ctx.lineWidth = 5;
  for (let i = 0; i < N; i += 4) {
    const p = pts[i];
    const q = pts[(i + 2) % N];
    ctx.strokeStyle = (i / 4) % 2 === 0 ? '#d8443c' : '#f2efe8';
    for (const sideSign of [-1, 1]) {
      const ox = -p.ty * sideSign * (TRACK_HALF_WIDTH - 3);
      const oy = p.tx * sideSign * (TRACK_HALF_WIDTH - 3);
      const ox2 = -q.ty * sideSign * (TRACK_HALF_WIDTH - 3);
      const oy2 = q.tx * sideSign * (TRACK_HALF_WIDTH - 3);
      ctx.beginPath();
      ctx.moveTo(p.x + ox, p.y + oy);
      ctx.lineTo(q.x + ox2, q.y + oy2);
      ctx.stroke();
    }
  }
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 22]);
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const p = pts[i % N];
    if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);
  drawStartLine(ctx, track);
  drawGridSlots(ctx, track);
  drawGantry(ctx, track);
}

// The painted grid: six empty boxes behind the line, waiting for the field.
function drawGridSlots(ctx, track) {
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const total = -36 - row * 46;
    const lateral = col === 0 ? -23 : 23;
    const p = pointAtProgress(track, total);
    ctx.save();
    ctx.translate(p.x + -p.ty * lateral, p.y + p.tx * lateral);
    ctx.rotate(Math.atan2(p.ty, p.tx));
    ctx.strokeRect(-21, -11, 42, 22);
    ctx.restore();
  }
}

export function drawStartLine(ctx, track) {
  const p = pointAtProgress(track, 0);
  const nx = -p.ty, ny = p.tx;
  const rows = 3, cols = 10;
  const w = TRACK_HALF_WIDTH * 2;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const along = -w / 2 + (c + 0.5) * (w / cols);
      const back = (r - 1) * 7;
      const x = p.x + nx * along - p.tx * back;
      const y = p.y + ny * along - p.ty * back;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#14161a' : '#f5f3ee';
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.fillRect(-w / cols / 2, -3.5, w / cols, 7);
      ctx.restore();
    }
  }
}

function drawGantry(ctx, track) {
  const p = pointAtProgress(track, 26);
  const nx = -p.ty, ny = p.tx;
  const w = TRACK_HALF_WIDTH + 16;
  const x1 = p.x + nx * w, y1 = p.y + ny * w;
  const x2 = p.x - nx * w, y2 = p.y - ny * w;
  ctx.fillStyle = '#26303a';
  ctx.beginPath(); ctx.arc(x1, y1, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x2, y2, 6, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(ny, nx));
  if (nx < 0) ctx.rotate(Math.PI); // keep the words readable from the stands
  ctx.fillStyle = '#1d2733';
  ctx.fillRect(-w, -9, w * 2, 18);
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 12px system-ui, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ VOLCANO ISLAND GP ★', 0, 0.5);
  ctx.restore();
}

export function drawScenery(ctx, track, scenery, time) {
  drawLavaFlow(ctx, time);
  drawBoats(ctx, time);
  // Bushes under everything else on the grass.
  for (const b of scenery.bushes) {
    ctx.fillStyle = '#2f6b2c';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.s, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a7d35';
    ctx.beginPath(); ctx.arc(b.x - b.s * 0.3, b.y - b.s * 0.3, b.s * 0.62, 0, Math.PI * 2); ctx.fill();
  }
  // Beach umbrellas on the sand.
  for (const u of scenery.umbrellas) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(u.x + 2, u.y + 3, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = u.color;
    ctx.beginPath();
    ctx.moveTo(u.x - 8, u.y);
    ctx.lineTo(u.x + 8, u.y);
    ctx.lineTo(u.x, u.y - 8);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#7a4a2b';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(u.x, u.y - 7); ctx.lineTo(u.x, u.y + 3); ctx.stroke();
  }
  // Grandstand + pit boxes along the start straight (outside = south).
  const s = pointAtProgress(track, -70);
  const nx = -s.ty, ny = s.tx; // points left of travel (infield side is -?)
  // Stands sit outside the loop: use the side away from the island centre.
  const toC = Math.hypot(CX - s.x, CY - s.y) || 1;
  const outX = (s.x - CX) / toC, outY = (s.y - CY) / toC;
  const gx = s.x + outX * (TRACK_HALF_WIDTH + 30);
  const gy = s.y + outY * (TRACK_HALF_WIDTH + 30);
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(Math.atan2(s.ty, s.tx));
  ctx.fillStyle = '#31404e';
  ctx.fillRect(-86, -13, 172, 26);
  const rand = rng(99);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 26; c++) {
      ctx.fillStyle = ['#ff5d5d', '#ffd23e', '#5db9ff', '#f2f2f2', '#7be495'][Math.floor(rand() * 5)];
      ctx.fillRect(-80 + c * 6.3, -9 + r * 7, 3.6, 3.6);
    }
  }
  ctx.fillStyle = '#e8e4da';
  ctx.fillRect(-90, -17, 180, 5);
  ctx.restore();
  // Pit boxes inside the loop near the start.
  for (let i = 0; i < 5; i++) {
    const pp = pointAtProgress(track, 60 + i * 34);
    const px = pp.x - outX * (TRACK_HALF_WIDTH + 24);
    const py = pp.y - outY * (TRACK_HALF_WIDTH + 24);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.atan2(pp.ty, pp.tx));
    ctx.fillStyle = ['#e33d3d', '#2ea8a0', '#f2b134', '#7a4fd0', '#e8e8e8'][i];
    ctx.fillRect(-13, -8, 26, 16);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-13, -8, 26, 5);
    ctx.restore();
  }
  // Palms.
  for (const palm of scenery.palms) drawPalm(ctx, palm);
  // Lighthouse with a slow sweeping beam.
  const lh = scenery.lighthouse;
  ctx.save();
  ctx.translate(lh.x, lh.y);
  const beam = Math.sin(time * 0.45) * 0.9;
  ctx.rotate(beam);
  const grad = ctx.createLinearGradient(0, 0, 120, 0);
  grad.addColorStop(0, 'rgba(255,240,170,0.30)');
  grad.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(120, -20);
  ctx.lineTo(120, 20);
  ctx.lineTo(0, 6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(lh.x, lh.y);
  ctx.fillStyle = '#5d6d74';
  ctx.beginPath(); ctx.ellipse(0, 8, 17, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f2efe8';
  ctx.fillRect(-6, -22, 12, 30);
  ctx.fillStyle = '#d8443c';
  ctx.fillRect(-6, -22, 12, 7);
  ctx.fillRect(-6, -8, 12, 7);
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath(); ctx.arc(0, -25, 5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  drawVolcano(ctx, time);
}

function drawLavaFlow(ctx, time) {
  // A glowing stream crawling from the crater rim down the south-east
  // slope, ending in a steaming pool on the grass. It never reaches the road.
  const pulse = 0.82 + Math.sin(time * 2.2) * 0.18;
  ctx.save();
  ctx.translate(CX, CY);
  ctx.rotate(0.72);
  const grad = ctx.createLinearGradient(0, 0, 178, 0);
  grad.addColorStop(0, `rgba(255,122,38,${0.95 * pulse})`);
  grad.addColorStop(1, `rgba(255,60,20,${0.75 * pulse})`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(16, -7);
  ctx.quadraticCurveTo(90, -13, 168, 3);
  ctx.quadraticCurveTo(90, 12, 18, 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = `rgba(255,170,60,${0.85 * pulse})`;
  ctx.beginPath();
  ctx.ellipse(178, 4, 15, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBoats(ctx, time) {
  const boats = [
    { x: 168, y: 128, a: 0.6, sail: '#ffffff' },
    { x: 1108, y: 622, a: -2.25, sail: '#ffd23e' },
  ];
  for (const b of boats) {
    ctx.save();
    ctx.translate(b.x, b.y + Math.sin(time * 1.3 + b.x) * 1.6);
    ctx.rotate(b.a);
    // Wake.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14, 3);
    ctx.quadraticCurveTo(-30, 6, -46, 3 + Math.sin(time * 2 + b.x) * 2);
    ctx.moveTo(-14, -3);
    ctx.quadraticCurveTo(-30, -6, -46, -3 - Math.cos(time * 2 + b.x) * 2);
    ctx.stroke();
    // Hull and sail.
    ctx.fillStyle = '#8a4b2a';
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(13, 0);
    ctx.lineTo(8, 6);
    ctx.lineTo(-8, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = b.sail;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -17);
    ctx.lineTo(10, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawPalm(ctx, palm) {
  ctx.save();
  ctx.translate(palm.x, palm.y);
  ctx.scale(palm.s, palm.s);
  ctx.strokeStyle = '#7a4a2b';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(palm.lean * 8, -8, palm.lean * 12, -15);
  ctx.stroke();
  ctx.strokeStyle = '#2e8b3a';
  ctx.lineWidth = 2.6;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + palm.lean;
    ctx.beginPath();
    ctx.moveTo(palm.lean * 12, -15);
    ctx.quadraticCurveTo(
      palm.lean * 12 + Math.cos(a) * 9, -15 + Math.sin(a) * 5 - 3,
      palm.lean * 12 + Math.cos(a) * 14, -15 + Math.sin(a) * 8 + 3,
    );
    ctx.stroke();
  }
  ctx.fillStyle = '#6b4423';
  ctx.beginPath(); ctx.arc(palm.lean * 12 - 3, -13, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(palm.lean * 12 + 3, -12, 2.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawVolcano(ctx, time) {
  ctx.save();
  ctx.translate(CX, CY);
  // Cone with a few shading facets.
  const cone = ctx.createRadialGradient(-18, -22, 12, 0, 0, 108);
  cone.addColorStop(0, '#8a6a52');
  cone.addColorStop(0.55, '#6e5138');
  cone.addColorStop(1, '#54402c');
  ctx.fillStyle = cone;
  ctx.beginPath(); ctx.arc(0, 0, 104, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath(); ctx.ellipse(26, 18, 74, 58, 0.6, 0, Math.PI * 2); ctx.fill();
  // Lava cracks.
  ctx.strokeStyle = '#ff7a26';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  const rand = rng(4);
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2;
    ctx.moveTo(Math.cos(a) * 20, Math.sin(a) * 16);
    ctx.lineTo(Math.cos(a + 0.24) * 52, Math.sin(a + 0.24) * 44);
    ctx.lineTo(Math.cos(a - 0.12) * 84, Math.sin(a - 0.12) * 70);
  }
  ctx.stroke();
  // Crater + glow.
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
  glow.addColorStop(0, '#ffd23e');
  glow.addColorStop(0.6, '#ff7a26');
  glow.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2a1c';
  ctx.beginPath(); ctx.ellipse(0, 0, 17, 12, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff9a2e';
  ctx.beginPath(); ctx.ellipse(0, 0, 11, 7, 0.3, 0, Math.PI * 2); ctx.fill();
  // Smoke puffs drifting up-left.
  for (let i = 0; i < 6; i++) {
    const ph = ((time * 0.14 + i / 6) % 1);
    const sx = -ph * 66 + Math.sin(ph * 9 + i) * 5;
    const sy = -14 - ph * 74;
    ctx.fillStyle = `rgba(228,228,228,${0.34 * (1 - ph)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 7 + ph * 17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
