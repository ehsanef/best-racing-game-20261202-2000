// Everything the eye sees: the circuit, the cars, the particles and the
// HUD, all drawn on one canvas. The camera stays north-up and follows the
// player; the track's shape is the picture, so it is drawn to be read at
// a glance, even shrunk to a contact sheet.

import { VIEW, COLORS, TRACK_HALF_WIDTH, CAR_DEFS, RACE } from './config.js';
import { CAR_LENGTH, CAR_HALF_WIDTH } from './cars.js';
import { formatTime, SCREEN_TITLE, SCREEN_COUNTDOWN, SCREEN_FINISH, SKID_LIFE } from './race.js';
import { makeRng, range } from './random.js';

const W = VIEW.width;
const H = VIEW.height;

/** World bounds the background is painted over. */
const WORLD = { x: 220, y: 400, w: 2380, h: 1220 };
/** The painted grass runs past the world edge, so the camera never shows the page behind it. */
const BG = { x: WORLD.x - 600, y: WORLD.y - 600, w: WORLD.w + 1200, h: WORLD.h + 1200 };

let background = null;

/** Paint the grass, trees, tyre stacks and grandstand once, offscreen. */
function paintBackground(track) {
  const c = document.createElement('canvas');
  c.width = BG.w;
  c.height = BG.h;
  const g = c.getContext('2d');
  g.fillStyle = COLORS.grassDark;
  g.fillRect(0, 0, BG.w, BG.h);
  // Mowing stripes.
  g.fillStyle = COLORS.grassLight;
  for (let i = 0; i < 12; i += 2) {
    g.fillRect(0, (i * BG.h) / 12, BG.w, BG.h / 12);
  }
  const rng = makeRng(20261202);
  const ox = BG.x;
  const oy = BG.y;
  // Grandstand beside the start straight.
  g.fillStyle = COLORS.grandstand;
  g.fillRect(1180 - ox, 1560 - oy, 560, 46);
  g.fillStyle = '#7d8b9a';
  for (let i = 0; i < 8; i += 1) g.fillRect(1196 - ox + i * 68, 1568 - oy, 52, 30);
  g.fillStyle = '#ffd23e';
  g.font = 'bold 20px system-ui, sans-serif';
  g.fillText('SUNSET GP', 1330 - ox, 1552 - oy);
  // Trees and tyre stacks, kept clear of the asphalt.
  for (let i = 0; i < 260; i += 1) {
    const x = range(rng, WORLD.x + 30, WORLD.x + WORLD.w - 30);
    const y = range(rng, WORLD.y + 30, WORLD.y + WORLD.h - 30);
    const near = track.nearest(x, y);
    if (near.dist < TRACK_HALF_WIDTH + 95) continue;
    if (rng() < 0.72) {
      g.fillStyle = rng() < 0.5 ? COLORS.tree : COLORS.treeDark;
      g.beginPath();
      g.arc(x - ox, y - oy, range(rng, 10, 18), 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath();
      g.arc(x - ox + 3, y - oy + 4, range(rng, 8, 14), 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = '#22252a';
      g.beginPath();
      g.arc(x - ox, y - oy, 9, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e8e8e8';
      g.beginPath();
      g.arc(x - ox, y - oy, 4, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c;
}

/** A point on the track's left or right edge, `off` out from the centreline. */
function edgePoint(track, i, off) {
  const s = track.samples[i];
  return [s.x + s.nx * off, s.y + s.ny * off];
}

function strokePath(ctx, points, width, color, dash = null, dashOffset = 0) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dash) { ctx.setLineDash(dash); ctx.lineDashOffset = dashOffset; }
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawTrack(ctx, track) {
  const n = track.count;
  const centre = track.samples.map((s) => [s.x, s.y]);
  // Asphalt.
  strokePath(ctx, centre, TRACK_HALF_WIDTH * 2, COLORS.asphalt);
  // Centre dashes, faint, so the direction of travel reads.
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  ctx.moveTo(centre[0][0], centre[0][1]);
  for (let i = 1; i < centre.length; i += 1) ctx.lineTo(centre[i][0], centre[i][1]);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
  // White edge lines.
  const left = [];
  const right = [];
  for (let i = 0; i < n; i += 1) {
    left.push(edgePoint(track, i, -TRACK_HALF_WIDTH + 3));
    right.push(edgePoint(track, i, TRACK_HALF_WIDTH - 3));
  }
  strokePath(ctx, left, 4, COLORS.asphaltEdge);
  strokePath(ctx, right, 4, COLORS.asphaltEdge);
  // Red/white curbs on the corners: runs of samples that turn hard.
  let run = [];
  const flush = () => {
    if (run.length < 6) { run = []; return; }
    const l = run.map((i) => edgePoint(track, i, -TRACK_HALF_WIDTH - 5));
    const r = run.map((i) => edgePoint(track, i, TRACK_HALF_WIDTH + 5));
    strokePath(ctx, l, 10, COLORS.curbRed, [20, 20], 0);
    strokePath(ctx, l, 10, COLORS.curbWhite, [20, 20], 20);
    strokePath(ctx, r, 10, COLORS.curbRed, [20, 20], 0);
    strokePath(ctx, r, 10, COLORS.curbWhite, [20, 20], 20);
    run = [];
  };
  for (let i = 0; i < n; i += 1) {
    if (Math.abs(track.samples[i].curve) > 0.045) run.push(i);
    else flush();
  }
  flush();
  // Start/finish: a checkered band across the asphalt at sample 0.
  const s0 = track.samples[0];
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(Math.atan2(s0.ty, s0.tx));
  const cols = 8;
  const rows = 2;
  const cw = (TRACK_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(-7 + r * 7, -TRACK_HALF_WIDTH + c * cw, 7, cw);
    }
  }
  ctx.restore();
}

function drawCar(ctx, car, isPlayer) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  if (isPlayer) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Wheels.
  ctx.fillStyle = '#14161a';
  const wy = CAR_HALF_WIDTH - 1;
  ctx.fillRect(-13, -wy - 4, 12, 7);
  ctx.fillRect(5, -wy - 4, 12, 7);
  ctx.fillRect(-13, wy - 3, 12, 7);
  ctx.fillRect(5, wy - 3, 12, 7);
  // Body: nose to the right, with a centre stripe and a cockpit.
  ctx.fillStyle = car.dark;
  roundRect(ctx, -CAR_LENGTH / 2 - 1, -CAR_HALF_WIDTH - 1, CAR_LENGTH + 2, CAR_HALF_WIDTH * 2 + 2, 8);
  ctx.fill();
  ctx.fillStyle = car.color;
  roundRect(ctx, -CAR_LENGTH / 2, -CAR_HALF_WIDTH, CAR_LENGTH, CAR_HALF_WIDTH * 2, 7);
  ctx.fill();
  ctx.fillStyle = car.def?.accent ?? '#ffffff';
  ctx.fillRect(-6, -3, CAR_LENGTH - 4, 6);
  ctx.fillStyle = '#10151c';
  roundRect(ctx, -4, -8, 13, 16, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(2, -8, 3, 16);
  // Headlights and number.
  ctx.fillStyle = '#fff8c9';
  ctx.fillRect(CAR_LENGTH / 2 - 2, -CAR_HALF_WIDTH + 3, 3, 5);
  ctx.fillRect(CAR_LENGTH / 2 - 2, CAR_HALF_WIDTH - 8, 3, 5);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(car.isPlayer ? '1' : String(car.slot ?? ''), -12, 0);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawParticles(ctx, race) {
  for (const p of race.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(220,220,220,${0.35 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = `rgba(255,210,62,${a})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(138,107,70,${0.5 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = COLORS.hudPanel;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
}

function drawHud(ctx, race) {
  const player = race.player();
  const pos = race.playerPosition();
  ctx.textBaseline = 'alphabetic';
  // Top-left: lap, position, times.
  panel(ctx, 16, 14, 250, 108);
  ctx.fillStyle = COLORS.hudText;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 30, 48);
  ctx.fillStyle = pos === 1 ? COLORS.gold : COLORS.hudText;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText(`P${pos}/6`, 168, 48);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(`TIME ${formatTime(race.raceMs)}`, 30, 76);
  ctx.fillText(`BEST ${formatTime(player.bestLapMs)}`, 30, 100);
  // Top-right: speed.
  const kmh = Math.round(Math.abs(player.speed) * 0.9);
  panel(ctx, W - 196, 14, 180, 84);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.hudText;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(String(kmh), W - 66, 62);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillText('km/h', W - 28, 62);
  ctx.textAlign = 'left';
  // Standings tower, right edge.
  const order = race.standings();
  panel(ctx, W - 196, 112, 180, order.length * 26 + 16);
  ctx.font = 'bold 15px system-ui, sans-serif';
  order.forEach((car, i) => {
    const y = 112 + 24 + i * 26;
    ctx.fillStyle = car.color;
    ctx.fillRect(W - 184, y - 11, 12, 12);
    ctx.fillStyle = car.isPlayer ? COLORS.gold : COLORS.hudText;
    ctx.fillText(`${i + 1}  ${car.name}`, W - 166, y);
    if (car.finished) {
      ctx.fillStyle = COLORS.hudDim;
      ctx.fillText(formatTime(car.finishMs), W - 84, y);
    }
  });
  // Bottom-left: car and hints.
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText(`${player.def.name}  ·  WASD / arrows to drive  ·  SPACE brake  ·  P pause  ·  M sound`, 18, H - 16);
  // Centre message.
  if (race.message && race.raceMs < race.messageUntil) {
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText(race.message, W / 2, 150);
    ctx.textAlign = 'left';
  }
  drawMinimap(ctx, race);
}

function drawMinimap(ctx, race) {
  const track = race.track;
  const mw = 220;
  const mh = 150;
  const mx = W - mw - 16;
  const my = H - mh - 16;
  panel(ctx, mx - 8, my - 8, mw + 16, mh + 16);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of track.samples) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }
  const scale = Math.min(mw / (maxX - minX), mh / (maxY - minY));
  const px = (x) => mx + (x - minX) * scale + (mw - (maxX - minX) * scale) / 2;
  const py = (y) => my + (y - minY) * scale + (mh - (maxY - minY) * scale) / 2;
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  track.samples.forEach((s, i) => { if (i === 0) ctx.moveTo(px(s.x), py(s.y)); else ctx.lineTo(px(s.x), py(s.y)); });
  ctx.closePath();
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.isPlayer ? COLORS.gold : car.color;
    ctx.beginPath();
    ctx.arc(px(car.x), py(car.y), car.isPlayer ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

function drawCountdown(ctx, race) {
  const lit = race.countdown > 0 ? Math.max(0, 3 - Math.floor(race.countdown)) : 0;
  const cx = W / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.hudText;
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('GET READY', cx, 170);
  for (let i = 0; i < 3; i += 1) {
    const x = cx - 90 + i * 90;
    ctx.fillStyle = '#22262c';
    ctx.beginPath();
    ctx.arc(x, 220, 34, 0, Math.PI * 2);
    ctx.fill();
    if (i < lit) {
      ctx.fillStyle = '#ff2e2e';
      ctx.beginPath();
      ctx.arc(x, 220, 28, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.textAlign = 'left';
}

function drawTitle(ctx, race) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#1b1030');
  grad.addColorStop(0.55, '#3d1a3d');
  grad.addColorStop(1, '#c2410c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // A faint watermark of the circuit behind everything.
  ctx.save();
  ctx.translate(W / 2, H / 2 + 30);
  ctx.scale(0.34, 0.34);
  ctx.translate(-1420, -1000);
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 110;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  race.track.samples.forEach((s, i) => { if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y); });
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('SUNSET GP', W / 2, 150);
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('EMBER CIRCUIT  ·  3 LAPS  ·  6 CARS', W / 2, 196);

  // Car cards.
  const cardW = 300;
  const cardH = 210;
  const gap = 28;
  const totalW = cardW * 3 + gap * 2;
  const x0 = (W - totalW) / 2;
  CAR_DEFS.forEach((def, i) => {
    const x = x0 + i * (cardW + gap);
    const y = 250;
    const selected = race.carDefIndex === i;
    ctx.fillStyle = selected ? 'rgba(255,210,62,0.22)' : 'rgba(10,14,20,0.6)';
    roundRect(ctx, x, y, cardW, cardH, 14);
    ctx.fill();
    ctx.strokeStyle = selected ? COLORS.gold : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = selected ? 3 : 1;
    roundRect(ctx, x, y, cardW, cardH, 14);
    ctx.stroke();
    // Top-down car preview.
    ctx.save();
    ctx.translate(x + cardW / 2, y + 78);
    ctx.rotate(-Math.PI / 2);
    ctx.scale(1.6, 1.6);
    drawCar(ctx, { x: 0, y: 0, angle: 0, color: def.color, dark: def.dark, def, isPlayer: false, slot: i + 1 }, false);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(def.name, x + cardW / 2, y + 140);
    ctx.fillStyle = COLORS.hudDim;
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(def.tag, x + cardW / 2, y + 166);
    ctx.fillStyle = COLORS.hudDim;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`TOP ${Math.round(def.topSpeed * 0.9)} km/h`, x + cardW / 2, y + 184);
    if (selected) {
      ctx.fillStyle = COLORS.gold;
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText('▼ SELECTED', x + cardW / 2, y + cardH - 8);
    }
  });
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('CLICK A CAR OR PRESS 1 – 3, THEN ENTER TO RACE', W / 2, 520);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('WASD or arrow keys to drive · SPACE to brake · brake early, carry speed through the corners', W / 2, 552);
  ctx.fillText('Beat five rivals over three laps of the Ember Circuit. Fastest lap wins the bragging rights.', W / 2, 578);
  ctx.textAlign = 'left';
  // Clickable card bounds, for the main loop.
  race.titleCards = CAR_DEFS.map((_, i) => ({
    x: x0 + i * (cardW + gap), y: 250, w: cardW, h: cardH, index: i,
  }));
  race.titleStart = { x: W / 2 - 130, y: 600, w: 260, h: 52 };
  ctx.fillStyle = COLORS.gold;
  roundRect(ctx, race.titleStart.x, race.titleStart.y, race.titleStart.w, race.titleStart.h, 12);
  ctx.fill();
  ctx.fillStyle = '#1b1030';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('START RACE', W / 2, 600 + 34);
  ctx.textAlign = 'left';
}

function drawFinish(ctx, race) {
  ctx.fillStyle = 'rgba(8,10,16,0.72)';
  ctx.fillRect(0, 0, W, H);
  const order = race.standings();
  const player = race.player();
  const pos = order.indexOf(player) + 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = pos === 1 ? COLORS.gold : '#ffffff';
  ctx.font = 'bold 56px system-ui, sans-serif';
  ctx.fillText(pos === 1 ? 'YOU WIN!' : `P${pos} — RACE OVER`, W / 2, 120);
  ctx.fillStyle = COLORS.hudDim;
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(`Ember Circuit · 3 laps · your best lap ${formatTime(player.bestLapMs)}`, W / 2, 156);
  const pw = 640;
  const px = (W - pw) / 2;
  panel(ctx, px, 190, pw, order.length * 40 + 24);
  ctx.font = 'bold 20px system-ui, sans-serif';
  order.forEach((car, i) => {
    const y = 190 + 34 + i * 40;
    ctx.fillStyle = car.color;
    ctx.fillRect(px + 22, y - 14, 16, 16);
    ctx.fillStyle = car.isPlayer ? COLORS.gold : COLORS.hudText;
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}  ${car.name}`, px + 52, y);
    ctx.textAlign = 'right';
    ctx.fillText(car.finished ? formatTime(car.finishMs) : 'DNF', px + pw - 168, y);
    ctx.fillStyle = COLORS.hudDim;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText(`best ${formatTime(car.bestLapMs)}`, px + pw - 24, y);
    ctx.font = 'bold 20px system-ui, sans-serif';
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('R — RACE AGAIN      ESC — CHANGE CAR', W / 2, 190 + order.length * 40 + 72);
  ctx.textAlign = 'left';
}

/** The camera: where it looks and how far it is zoomed out. It stays inside
 * the painted grass, so the frame never shows the page behind the world. */
function cameraFor(race) {
  const player = race.player();
  if (!player) return { x: 1420, y: 1000, zoom: 0.42 };
  const speed01 = Math.min(1, Math.abs(player.speed) / 470);
  const zoom = 0.98 - speed01 * 0.16;
  const lookX = player.x + Math.cos(player.angle) * 60 * speed01;
  const lookY = player.y + Math.sin(player.angle) * 60 * speed01;
  const halfW = W / 2 / zoom;
  const halfH = H / 2 / zoom;
  const clamp = (v, lo, hi) => (hi <= lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  return {
    x: clamp(lookX, BG.x + halfW, BG.x + BG.w - halfW),
    y: clamp(lookY, BG.y + halfH, BG.y + BG.h - halfH),
    zoom,
  };
}

/** Draw one frame for the race's current screen. */
export function drawFrame(ctx, race) {
  ctx.clearRect(0, 0, W, H);
  if (race.screen === SCREEN_TITLE) {
    drawTitle(ctx, race);
    return;
  }
  if (!background) background = paintBackground(race.track);
  const cam = cameraFor(race);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  ctx.drawImage(background, BG.x, BG.y);
  drawTrack(ctx, race.track);
  // Skid marks under the cars.
  for (const s of race.skids) {
    ctx.strokeStyle = `rgba(20,20,24,${0.5 * (s.life / SKID_LIFE)})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
  }
  const order = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of order) {
    drawCar(ctx, car, car.isPlayer);
    if (car.isPlayer) {
      // A small chevron above the player's car so it is never lost.
      ctx.save();
      ctx.translate(car.x, car.y - 34);
      ctx.fillStyle = COLORS.gold;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.lineTo(-8, -4);
      ctx.lineTo(8, -4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  drawParticles(ctx, race);
  ctx.restore();
  if (race.screen === SCREEN_COUNTDOWN) drawCountdown(ctx, race);
  if (race.screen === SCREEN_FINISH) drawFinish(ctx, race);
  else if (race.cars.length > 0) drawHud(ctx, race);
  // Vignette: speed you can see at the edges of the frame.
  const player = race.player();
  if (player) {
    const speed01 = Math.min(1, Math.abs(player.speed) / 470);
    if (speed01 > 0.75) {
      const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.75);
      v.addColorStop(0, 'rgba(0,0,0,0)');
      v.addColorStop(1, `rgba(0,0,0,${(speed01 - 0.75) * 1.2})`);
      ctx.fillStyle = v;
      ctx.fillRect(0, 0, W, H);
    }
  }
}
