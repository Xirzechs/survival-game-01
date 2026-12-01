// Emberfall: ambient particles — drifting leaves by day, fireflies by night,
// embers over every campfire. All positions come from the world's seed, so a
// screenshot scene shows the same drift every time it is staged.
import { makeRng, range } from './random.js';
import { WORLD } from './config.js';

const cache = new Map();

function particlesFor(seed) {
  if (cache.has(seed)) return cache.get(seed);
  const rng = makeRng(seed * 101 + 13);
  const leaves = [];
  for (let i = 0; i < 90; i += 1) {
    leaves.push({
      x: range(rng, 0, WORLD.width), y: range(rng, 0, WORLD.height),
      s: range(rng, 1.5, 3.5), v: range(rng, 12, 30), ph: range(rng, 0, Math.PI * 2),
      c: Math.floor(range(rng, 0, 3)),
    });
  }
  const fireflies = [];
  for (let i = 0; i < 70; i += 1) {
    fireflies.push({
      x: range(rng, 0, WORLD.width), y: range(rng, 0, WORLD.height),
      s: range(rng, 0.8, 2.2), v: range(rng, 6, 18), ph: range(rng, 0, Math.PI * 2),
    });
  }
  // Rain streaks: seeded positions, falling fast and slanted by the wind.
  const rain = [];
  for (let i = 0; i < 130; i += 1) {
    rain.push({
      x: range(rng, 0, WORLD.width), y: range(rng, 0, WORLD.height),
      len: range(rng, 14, 26), v: range(rng, 520, 780), ph: range(rng, 0, Math.PI * 2),
    });
  }
  const out = { leaves, fireflies, rain };
  cache.set(seed, out);
  return out;
}

const LEAF_COLS = ['#7fae4e', '#c9a227', '#8a9a4b'];

/**
 * Draw the ambient drift for this frame. `cam` and `view` are screen space;
 * `time` is the render clock; `night` is 0..1 (0 = day, 1 = deep night).
 */
export function drawParticles(ctx, seed, cam, view, time, night) {
  const p = particlesFor(seed);
  if (night >= 0.85) return; // fireflies own the night — see drawFireflies
  // Leaves ride the wind by day and dusk, sinking as night falls.
  const alpha = 0.5 * (1 - night);
  for (const l of p.leaves) {
    const sx = ((l.x + time * l.v) % WORLD.width) - cam.x;
    const sy = (l.y + Math.sin(time * 0.8 + l.ph) * 14) - cam.y;
    if (sx < -8 || sx > view.width + 8 || sy < -8 || sy > view.height + 8) continue;
    ctx.fillStyle = LEAF_COLS[l.c];
    ctx.globalAlpha = alpha;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.sin(time + l.ph) * 0.6);
    ctx.fillRect(-l.s, -l.s * 0.5, l.s * 2, l.s);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

export function drawFireflies(ctx, seed, cam, view, time) {
  const p = particlesFor(seed);
  for (const f of p.fireflies) {
    const sx = (f.x + Math.sin(time * 0.3 + f.ph) * 26) - cam.x;
    const sy = (f.y + Math.cos(time * 0.23 + f.ph) * 18) - cam.y;
    if (sx < -8 || sx > view.width + 8 || sy < -8 || sy > view.height + 8) continue;
    const glow = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.1 + f.ph * 3));
    ctx.fillStyle = `rgba(190,255,120,${glow.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, f.s, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Smoke wisps curling off one campfire. */
export function drawSmoke(ctx, x, y, time) {
  for (let i = 0; i < 4; i += 1) {
    const t = ((time * 0.22 + i * 0.25) % 1);
    const sx = x + Math.sin(i * 5 + time * 0.7) * (4 + t * 14);
    const sy = y - 26 - t * 66;
    ctx.fillStyle = `rgba(200,200,200,${(0.16 * (1 - t)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 3 + t * 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Rain over the clearing: slanted streaks falling fast, with splash rings
 * where they land. Positions come from the world's seed, so a staged scene
 * shows the same rain every time; `intensity` is 0..1.
 */
export function drawRain(ctx, seed, cam, view, time, intensity) {
  if (intensity <= 0) return;
  const p = particlesFor(seed);
  const spanX = view.width + 60;
  const spanY = view.height + 60;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < p.rain.length; i += 1) {
    const d = p.rain[i];
    const sx = (((d.x + time * 90 - cam.x) % spanX) + spanX) % spanX - 30;
    const sy = (((d.y + time * d.v - cam.y) % spanY) + spanY) % spanY - 30;
    ctx.strokeStyle = `rgba(180,200,230,${(0.34 * intensity).toFixed(3)})`;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - 4, sy + d.len);
    ctx.stroke();
    // Every sixth drop lands with a splash ring on the ground.
    if (i % 6 === 0) {
      const t = (time * 1.3 + d.ph) % 1;
      ctx.strokeStyle = `rgba(190,210,240,${(0.3 * intensity * (1 - t)).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(sx - 4, sy + d.len + 4, 2 + t * 7, 1 + t * 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
