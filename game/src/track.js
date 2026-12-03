// The circuit: a closed Catmull-Rom spline through the control points,
// sampled every few world units, with a spatial grid so any point on the
// map can find its nearest place on the track in a few lookups.

import { TRACK_POINTS, TRACK_HALF_WIDTH } from './config.js';

/** Distance between two samples along the spline, in world units. */
const SAMPLE_STEP = 3;
/** Cell size of the nearest-sample grid. */
const CELL = 240;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/**
 * Build the track from the control points. Returns the samples (each with
 * position, tangent, normal, distance along the loop and curvature), the
 * loop length, the grid, and helpers to query them.
 */
export function buildTrack(points = TRACK_POINTS) {
  const n = points.length;
  const samples = [];
  let length = 0;
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(4, Math.round(segLen / SAMPLE_STEP));
    for (let s = 0; s < steps; s += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, s / steps);
      const prev = samples[samples.length - 1];
      if (prev) length += Math.hypot(x - prev.x, y - prev.y);
      samples.push({ x, y, tx: 0, ty: 0, nx: 0, ny: 0, dist: length, curve: 0 });
    }
  }
  const count = samples.length;
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const s = samples[i];
    s.tx = dx / len;
    s.ty = dy / len;
    s.nx = -s.ty;
    s.ny = s.tx;
  }
  // Curvature: how sharply the tangent turns, smoothed over a short window
  // so one tight sample does not make the AI brake for the whole corner.
  const rawCurve = [];
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 6 + count) % count];
    const b = samples[(i + 6) % count];
    const turn = Math.atan2(
      a.tx * b.ty - a.ty * b.tx,
      a.tx * b.tx + a.ty * b.ty,
    );
    rawCurve.push(turn);
  }
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let o = -10; o <= 10; o += 1) sum += rawCurve[(i + o + count) % count];
    samples[i].curve = sum / 21;
  }

  // Spatial grid: cell key -> sample indices inside it.
  const grid = new Map();
  const key = (x, y) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`;
  samples.forEach((s, i) => {
    const k = key(s.x, s.y);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  });

  const track = { samples, count, length, grid, cell: CELL };

  /**
   * The nearest sample to (x, y). `hint` is a sample index near the point
   * (a car keeps its last one); the grid answers first, the hint's
   * neighbourhood is the fallback. Returns { index, dist, lateral } where
   * lateral is the signed distance off the centreline (positive left).
   */
  track.nearest = (x, y, hint = -1) => {
    let best = -1;
    let bestD2 = Infinity;
    const cx = Math.floor(x / CELL);
    const cy = Math.floor(y / CELL);
    for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
      for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
        const cell = grid.get(`${gx},${gy}`);
        if (!cell) continue;
        for (const i of cell) {
          const s = samples[i];
          const d2 = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
          if (d2 < bestD2) { bestD2 = d2; best = i; }
        }
      }
    }
    if (best === -1 && hint >= 0) {
      for (let o = -40; o <= 40; o += 1) {
        const i = (hint + o + count) % count;
        const s = samples[i];
        const d2 = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (d2 < bestD2) { bestD2 = d2; best = i; }
      }
    }
    if (best === -1) {
      for (let i = 0; i < count; i += 1) {
        const s = samples[i];
        const d2 = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (d2 < bestD2) { bestD2 = d2; best = i; }
      }
    }
    const s = samples[best];
    const lateral = (x - s.x) * s.nx + (y - s.y) * s.ny;
    return { index: best, dist: Math.sqrt(bestD2), lateral };
  };

  /** Signed progress change when a car moves from sample `from` to `to`. */
  track.advance = (from, to) => {
    let d = to - from;
    if (d > count / 2) d -= count;
    if (d < -count / 2) d += count;
    return d;
  };

  /** Where a car stands on the grid: slot 0 is pole, the rest two abreast behind the line. */
  track.gridPose = (slot) => {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const idx = (count - 26 - row * 16 + count) % count;
    const s = samples[idx];
    const x = s.x + s.nx * side * 26;
    const y = s.y + s.ny * side * 26;
    return { x, y, angle: Math.atan2(s.ty, s.tx) };
  };

  /** The sharpest bend in the next `ahead` samples after `index`. */
  track.curveAhead = (index, ahead) => {
    let worst = 0;
    for (let o = 0; o < ahead; o += 1) {
      const c = Math.abs(samples[(index + o) % count].curve);
      if (c > worst) worst = c;
    }
    return worst;
  };

  return track;
}

/** Is (x, y) on the asphalt? Returns 0 on it, 1 on grass, 2 past the wall. */
export function surfaceAt(track, x, y, hint) {
  const near = track.nearest(x, y, hint);
  const off = Math.abs(near.lateral);
  if (off <= TRACK_HALF_WIDTH) return { kind: 0, near };
  if (off <= TRACK_HALF_WIDTH + 42) return { kind: 1, near };
  return { kind: 2, near };
}
