// Emberfall: everything the eye sees, drawn in code — no images, no fonts from
// the network. The world, the light of the campfire, the wolves' eyes and the
// HUD all come out of these functions.
import { WORLD, VIEW, FIRE_LIGHT, TORCH_LIGHT, LANTERN_LIGHT, PLAYER, COSTS, POND, STAMINA, BEAR } from './config.js';
import { makeRng, range } from './random.js';
import { cycleOf, phaseOf, scoreOf, fireLightOf, gatherTimeOf, PHASE_DAY, PHASE_DUSK, PHASE_NIGHT } from './world.js';
import { drawParticles, drawSmoke, drawFireflies, drawRain } from './particles.js';
import { objectiveOf } from './objectives.js';

// ---- palette helpers -------------------------------------------------------

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function css(c, alpha = 1) {
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}

const SKY_DAY = { top: [111, 183, 232], bot: [207, 238, 247] };
const SKY_DUSK = { top: [90, 58, 110], bot: [255, 140, 66] };
const SKY_NIGHT = { top: [5, 9, 20], bot: [20, 28, 58] };
const GROUND_DAY = [105, 168, 79];
const GROUND_DUSK = [107, 74, 53];
const GROUND_NIGHT = [29, 47, 36];

/** How bright the world is (1 = noon, 0 = deep night) and how orange dusk is. */
function lightOf(state) {
  const c = cycleOf(state);
  let day = 1;
  if (c >= 0.4 && c < 0.55) day = 1 - (c - 0.4) / 0.15;
  else if (c >= 0.55 && c < 0.93) day = 0;
  else if (c >= 0.93) day = (c - 0.93) / 0.07;
  let dusk = 0;
  if (c >= 0.4 && c < 0.48) dusk = (c - 0.4) / 0.08;
  else if (c >= 0.48 && c < 0.56) dusk = 1 - (c - 0.48) / 0.08;
  else if (c >= 0.93) dusk = 0.7 * (1 - Math.abs(c - 0.965) / 0.035);
  return { day: Math.max(0, Math.min(1, day)), dusk: Math.max(0, Math.min(1, dusk)) };
}

// ---- deterministic decoration ----------------------------------------------

const decorCache = new Map();
function decorations(seed) {
  if (decorCache.has(seed)) return decorCache.get(seed);
  const rng = makeRng(seed * 31 + 7);
  const tufts = [];
  for (let i = 0; i < 420; i += 1) {
    tufts.push({ x: range(rng, 30, WORLD.width - 30), y: range(rng, 30, WORLD.height - 30), s: range(rng, 0.6, 1.4), a: range(rng, 0, Math.PI) });
  }
  const flowers = [];
  for (let i = 0; i < 60; i += 1) {
    flowers.push({ x: range(rng, 40, WORLD.width - 40), y: range(rng, 40, WORLD.height - 40), c: Math.floor(range(rng, 0, 3)) });
  }
  const stars = [];
  for (let i = 0; i < 110; i += 1) {
    stars.push({ x: range(rng, 0, 1), y: range(rng, 0, 0.55), r: range(rng, 0.6, 1.9), p: range(rng, 0, Math.PI * 2) });
  }
  const out = { tufts, flowers, stars };
  decorCache.set(seed, out);
  return out;
}

// ---- small drawing helpers --------------------------------------------------

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, frac, fill, label, icon) {
  ctx.fillStyle = 'rgba(8,12,10,0.62)';
  rr(ctx, x - 2, y - 2, w + 4, h + 4, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  rr(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.fillStyle = fill;
  if (frac > 0) {
    rr(ctx, x, y, Math.max(6, w * frac), h, 5);
    ctx.fill();
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${icon} ${label}`, x + 8, y + h / 2 + 0.5);
}

// ---- the world ---------------------------------------------------------------

function drawSky(ctx, state, view, time) {
  const { day, dusk } = lightOf(state);
  let top = mix(SKY_NIGHT.top, SKY_DAY.top, day);
  let bot = mix(SKY_NIGHT.bot, SKY_DAY.bot, day);
  top = mix(top, SKY_DUSK.top, dusk * 0.75);
  bot = mix(bot, SKY_DUSK.bot, dusk * 0.75);
  const g = ctx.createLinearGradient(0, 0, 0, view.height);
  g.addColorStop(0, css(top));
  g.addColorStop(1, css(bot));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, view.width, view.height);
  // Stars come out as the light goes.
  const decor = decorations(state.seed);
  const starAlpha = Math.max(0, 1 - day * 1.4 - dusk * 0.4);
  if (starAlpha > 0.02) {
    for (const s of decor.stars) {
      const tw = 0.55 + 0.45 * Math.sin(time * 1.7 + s.p);
      ctx.fillStyle = `rgba(255,255,240,${(starAlpha * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x * view.width, s.y * view.height, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Sun by day, low on the horizon at dusk and dawn. The moon is drawn over
  // the night dark (drawMoon) so it shines instead of sinking in it.
  const c = cycleOf(state);
  const sunX = view.width * (0.12 + 0.76 * c);
  const sunY = view.height * (0.16 + 0.22 * Math.sin(c * Math.PI));
  if (day > 0.05) {
    ctx.save();
    ctx.globalAlpha = day;
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 60);
    glow.addColorStop(0, 'rgba(255,236,160,0.9)');
    glow.addColorStop(1, 'rgba(255,236,160,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 60, sunY - 60, 120, 120);
    ctx.fillStyle = '#ffdf6b';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawGround(ctx, state, cam, view, time) {
  const { day, dusk } = lightOf(state);
  let g = mix(GROUND_NIGHT, GROUND_DAY, day);
  g = mix(g, GROUND_DUSK, dusk * 0.6);
  ctx.fillStyle = css(g);
  ctx.fillRect(0, 0, view.width, view.height);
  // Soft mottling so the grass is not one flat slab.
  const decor = decorations(state.seed);
  ctx.fillStyle = `rgba(0,0,0,${(0.05 + 0.05 * (1 - day)).toFixed(3)})`;
  for (let i = 0; i < 46; i += 1) {
    const t = decor.tufts[i * 9];
    const sx = t.x - cam.x;
    const sy = t.y - cam.y;
    if (sx < -80 || sx > view.width + 80 || sy < -80 || sy > view.height + 80) continue;
    ctx.beginPath();
    ctx.ellipse(sx, sy, 46 * t.s, 30 * t.s, t.a, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grass tufts and flowers.
  for (const t of decor.tufts) {
    const sx = t.x - cam.x;
    const sy = t.y - cam.y;
    if (sx < -10 || sx > view.width + 10 || sy < -10 || sy > view.height + 10) continue;
    ctx.strokeStyle = `rgba(20,60,25,${(0.35 + 0.2 * day).toFixed(3)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - 3 * t.s, sy - 7 * t.s);
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + 3 * t.s, sy - 8 * t.s);
    ctx.stroke();
  }
  if (day > 0.4) {
    const cols = ['#e86a8a', '#f2d24b', '#ffffff'];
    for (const f of decor.flowers) {
      const sx = f.x - cam.x;
      const sy = f.y - cam.y;
      if (sx < -6 || sx > view.width + 6 || sy < -6 || sy > view.height + 6) continue;
      ctx.fillStyle = cols[f.c];
      ctx.beginPath();
      ctx.arc(sx, sy, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // The dark forest hemming the clearing in.
  ctx.fillStyle = `rgba(16,42,22,${(0.5 + 0.3 * (1 - day)).toFixed(3)})`;
  ctx.fillRect(0, 0, view.width, Math.max(0, 26 - cam.y));
  ctx.fillRect(0, Math.max(0, WORLD.height - 26 - cam.y), view.width, 26);
  ctx.fillRect(0, 0, Math.max(0, 26 - cam.x), view.height);
  ctx.fillRect(Math.max(0, WORLD.width - 26 - cam.x), 0, 26, view.height);
  // The pond, south-east of the clearing — fish here with E.
  drawPond(ctx, cam, time, day);
}

function drawTree(ctx, node, cam, time) {
  const wob = node.shake > 0 ? Math.sin(time * 40) * node.shake * 30 : 0;
  const x = node.x - cam.x + wob;
  const y = node.y - cam.y;
  const variant = Math.floor((node.seed || 0.3) * 3) % 3;
  if (variant === 1) {
    // Oak: broad round canopy, gnarled trunk.
    ctx.fillStyle = '#4a3220';
    ctx.fillRect(x - 6, y - 4, 12, 32);
    ctx.fillStyle = '#4d7a2e';
    ctx.beginPath();
    ctx.arc(x - 20, y - 22, 22, 0, Math.PI * 2);
    ctx.arc(x + 20, y - 22, 22, 0, Math.PI * 2);
    ctx.arc(x, y - 42, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6a9a3a';
    ctx.beginPath();
    ctx.arc(x - 10, y - 34, 16, 0, Math.PI * 2);
    ctx.arc(x + 12, y - 30, 14, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (variant === 2) {
    // Birch: pale trunk, yellow-green leaves.
    ctx.fillStyle = '#ddd6c4';
    ctx.fillRect(x - 4, y - 8, 8, 36);
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(x - 4, y + 2, 8, 3);
    ctx.fillRect(x - 4, y + 14, 8, 3);
    ctx.fillStyle = '#7a9a2e';
    ctx.beginPath();
    ctx.arc(x - 12, y - 22, 17, 0, Math.PI * 2);
    ctx.arc(x + 12, y - 22, 17, 0, Math.PI * 2);
    ctx.arc(x, y - 38, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a8b83a';
    ctx.beginPath();
    ctx.arc(x - 6, y - 32, 12, 0, Math.PI * 2);
    ctx.arc(x + 9, y - 28, 10, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  // Pine: tall stacked cones, the clearing's classic.
  ctx.fillStyle = '#5d3a22';
  ctx.fillRect(x - 5, y - 6, 10, 34);
  ctx.fillStyle = '#2c5a2e';
  ctx.beginPath();
  ctx.arc(x - 14, y - 18, 20, 0, Math.PI * 2);
  ctx.arc(x + 14, y - 18, 20, 0, Math.PI * 2);
  ctx.arc(x, y - 36, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3f7a37';
  ctx.beginPath();
  ctx.arc(x - 8, y - 30, 15, 0, Math.PI * 2);
  ctx.arc(x + 10, y - 26, 13, 0, Math.PI * 2);
  ctx.fill();
}

function drawPond(ctx, cam, time, day) {
  const x = POND.x - cam.x;
  const y = POND.y - cam.y;
  if (x < -POND.rx - 40 || x > VIEW.width + POND.rx + 40 || y < -POND.ry - 40 || y > VIEW.height + POND.ry + 40) return;
  // Water: deep blue by day, a black mirror by night.
  const water = day > 0.5 ? '#3f7fb8' : day > 0.15 ? '#2a5a80' : '#101c30';
  ctx.fillStyle = water;
  ctx.beginPath();
  ctx.ellipse(x, y, POND.rx, POND.ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = day > 0.5 ? '#5a9ed0' : '#1c3a58';
  ctx.beginPath();
  ctx.ellipse(x - 20, y - 12, POND.rx * 0.72, POND.ry * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // Shimmer rings drifting across the water.
  ctx.strokeStyle = `rgba(255,255,255,${(0.12 + 0.1 * day).toFixed(3)})`;
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i += 1) {
    const t = ((time * 0.12 + i * 0.33) % 1);
    ctx.beginPath();
    ctx.ellipse(x + Math.sin(i * 9) * 60, y + Math.cos(i * 7) * 30, 12 + t * 46, 6 + t * 22, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Reeds and cattails on the near shore.
  ctx.strokeStyle = '#2e6b2f';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 7; i += 1) {
    const rx = x - POND.rx + 20 + i * 52;
    const ry = y + POND.ry * 0.82 - (i % 3) * 6;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.quadraticCurveTo(rx + 4, ry - 22, rx + (i % 2 ? 8 : -6), ry - 34);
    ctx.stroke();
    if (i % 2 === 0) {
      ctx.fillStyle = '#6b4a2a';
      ctx.fillRect(rx + (i % 2 ? 8 : -6) - 2, ry - 40, 4, 10);
    }
  }
  // Sandy rim.
  ctx.strokeStyle = 'rgba(210,190,140,0.5)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(x, y, POND.rx + 3, POND.ry + 3, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawRock(ctx, node, cam) {
  const x = node.x - cam.x;
  const y = node.y - cam.y;
  const mossy = (node.seed || 0.3) > 0.55;
  ctx.fillStyle = '#8a8f96';
  ctx.beginPath();
  ctx.moveTo(x - 20, y + 10);
  ctx.lineTo(x - 14, y - 12);
  ctx.lineTo(x + 6, y - 18);
  ctx.lineTo(x + 20, y - 4);
  ctx.lineTo(x + 14, y + 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#a9adb3';
  ctx.beginPath();
  ctx.moveTo(x - 14, y - 12);
  ctx.lineTo(x + 6, y - 18);
  ctx.lineTo(x + 12, y - 6);
  ctx.lineTo(x - 6, y - 2);
  ctx.closePath();
  ctx.fill();
  if (mossy) {
    // A mossy cap on the old stones.
    ctx.fillStyle = '#4d7a2e';
    ctx.beginPath();
    ctx.ellipse(x - 2, y - 12, 12, 6, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6a9a3a';
    ctx.beginPath();
    ctx.ellipse(x + 6, y - 8, 7, 4, 0.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBush(ctx, node, cam) {
  const x = node.x - cam.x;
  const y = node.y - cam.y;
  ctx.fillStyle = '#2e6b2f';
  ctx.beginPath();
  ctx.arc(x - 12, y, 14, 0, Math.PI * 2);
  ctx.arc(x + 12, y, 14, 0, Math.PI * 2);
  ctx.arc(x, y - 10, 16, 0, Math.PI * 2);
  ctx.fill();
  if (node.amount > 0) {
    ctx.fillStyle = '#d23b4e';
    for (let i = 0; i < 5; i += 1) {
      const a = node.seed * 6.28 + i * 1.256;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * 11, y - 6 + Math.sin(a) * 8, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawFire(ctx, fire, cam, time, state) {
  const x = fire.x - cam.x;
  const y = fire.y - cam.y;
  const light = fireLightOf(state);
  // Warm halo on the ground, breathing with the flame — rain shrinks it.
  const pulse = 1 + Math.sin(time * 7) * 0.05 + Math.sin(time * 13) * 0.03;
  const glow = ctx.createRadialGradient(x, y, 8, x, y, light * 0.78 * pulse);
  glow.addColorStop(0, 'rgba(255,170,60,0.4)');
  glow.addColorStop(0.55, 'rgba(255,140,40,0.16)');
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - light, y - light, light * 2, light * 2);
  // Stone ring and crossed logs.
  ctx.fillStyle = '#7d838a';
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * 22, y + Math.sin(a) * 14, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#4a2c14';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 6);
  ctx.lineTo(x + 13, y - 4);
  ctx.moveTo(x + 13, y + 6);
  ctx.lineTo(x - 13, y - 4);
  ctx.stroke();
  // The flame: three licks, flickering with time.
  const flick = Math.sin(time * 9) * 3 + Math.sin(time * 23) * 1.5;
  const flame = (w, h, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x - w, y - 2);
    ctx.quadraticCurveTo(x - w * 0.7, y - h * 0.6, x + flick * 0.4, y - h);
    ctx.quadraticCurveTo(x + w * 0.7, y - h * 0.6, x + w, y - 2);
    ctx.closePath();
    ctx.fill();
  };
  flame(16, 38, '#e2481f');
  flame(11, 29, '#f5871f');
  flame(6, 19, '#ffd94d');
  // Rising embers and curling smoke.
  ctx.fillStyle = 'rgba(255,190,80,0.85)';
  for (let i = 0; i < 8; i += 1) {
    const t = ((time * 0.5 + i * 0.13) % 1);
    ctx.beginPath();
    ctx.arc(x + Math.sin(i * 7 + time * 2) * 10, y - 8 - t * 56, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  drawSmoke(ctx, x, y, time);
}

function drawTrap(ctx, trap, cam) {
  const x = trap.x - cam.x;
  const y = trap.y - cam.y;
  // A ring of sharpened stakes, lashed together — a wolf will not see them
  // until it is too late.
  ctx.strokeStyle = '#8a6a3a';
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i += 1) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const sx = x + Math.cos(a) * 13;
    const sy = y + Math.sin(a) * 9;
    ctx.beginPath();
    ctx.moveTo(sx, sy + 6);
    ctx.lineTo(sx + Math.cos(a) * 4, sy - 12);
    ctx.stroke();
    ctx.fillStyle = '#c8b28a';
    ctx.beginPath();
    ctx.moveTo(sx + Math.cos(a) * 4 - 3, sy - 12);
    ctx.lineTo(sx + Math.cos(a) * 4 + 3, sy - 12);
    ctx.lineTo(sx + Math.cos(a) * 4, sy - 18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#5d3a22';
  ctx.beginPath();
  ctx.ellipse(x, y + 6, 16, 6, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawLantern(ctx, lamp, cam, time) {
  const x = lamp.x - cam.x;
  const y = lamp.y - cam.y;
  // A wooden post with a hung lamp, its light never going out.
  const flick = Math.sin(time * 11) * 1.5;
  const glow = ctx.createRadialGradient(x, y - 26, 4, x, y - 26, LANTERN_LIGHT * 0.7);
  glow.addColorStop(0, 'rgba(255,200,110,0.32)');
  glow.addColorStop(1, 'rgba(255,200,110,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - LANTERN_LIGHT, y - 26 - LANTERN_LIGHT, LANTERN_LIGHT * 2, LANTERN_LIGHT * 2);
  ctx.strokeStyle = '#4a2c14';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, y + 8);
  ctx.lineTo(x, y - 30);
  ctx.lineTo(x + 14, y - 30);
  ctx.stroke();
  ctx.fillStyle = '#2b2e38';
  ctx.fillRect(x + 8, y - 40, 12, 14);
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(x + 14, y - 33 + flick * 0.4, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(x + 14, y - 33, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawShelter(ctx, s, cam) {
  const x = s.x - cam.x;
  const y = s.y - cam.y;
  ctx.fillStyle = '#6b4a2a';
  ctx.beginPath();
  ctx.moveTo(x - 34, y + 12);
  ctx.lineTo(x, y - 34);
  ctx.lineTo(x + 34, y + 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#c9a06a';
  ctx.beginPath();
  ctx.moveTo(x - 26, y + 12);
  ctx.lineTo(x, y - 24);
  ctx.lineTo(x + 26, y + 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#241505';
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 12);
  ctx.lineTo(x, y - 8);
  ctx.lineTo(x + 10, y + 12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#4a2c14';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 34, y + 12);
  ctx.lineTo(x, y - 34);
  ctx.lineTo(x + 34, y + 12);
  ctx.stroke();
}

function drawWolf(ctx, wolf, state, cam, time) {
  const x = wolf.x - cam.x;
  const y = wolf.y - cam.y;
  const facing = state.player.x >= wolf.x ? 1 : -1;
  const scale = wolf.alpha ? 1.35 : 1;
  const run = Math.sin(time * 12 + (wolf.phase || 0));
  const bob = Math.sin(time * 10 + wolf.x * 0.05) * 1.5;
  const fur = wolf.alpha ? '#1a1c26' : '#2b2e38';
  const furDark = wolf.alpha ? '#101118' : '#23252e';
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(facing * scale, scale);
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.ellipse(0, 0, 26, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(23, -9, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -16);
  ctx.lineTo(17, -26);
  ctx.lineTo(21, -16);
  ctx.closePath();
  ctx.moveTo(24, -16);
  ctx.lineTo(28, -25);
  ctx.lineTo(30, -15);
  ctx.closePath();
  ctx.fill();
  // Tail, raised when it circles the firelight, wagging as it runs.
  ctx.strokeStyle = fur;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-20, -2);
  ctx.quadraticCurveTo(-32, -10 + run * 3, -28, -20);
  ctx.stroke();
  // Legs, alternating with the run.
  ctx.strokeStyle = furDark;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-12, 8);
  ctx.lineTo(-12 + run * 5, 16);
  ctx.moveTo(-6, 8);
  ctx.lineTo(-6 - run * 5, 16);
  ctx.moveTo(8, 8);
  ctx.lineTo(8 - run * 5, 16);
  ctx.moveTo(14, 8);
  ctx.lineTo(14 + run * 5, 16);
  ctx.stroke();
  // Eyes: two embers in the dark — red and larger for the alpha.
  ctx.fillStyle = wolf.alpha ? '#ff3b2e' : '#ffb02e';
  ctx.beginPath();
  ctx.arc(22, -10, wolf.alpha ? 2.6 : 1.8, 0, Math.PI * 2);
  ctx.arc(26, -9, wolf.alpha ? 2.6 : 1.8, 0, Math.PI * 2);
  ctx.fill();
  if (wolf.alpha) {
    ctx.fillStyle = 'rgba(255,59,46,0.25)';
    ctx.beginPath();
    ctx.arc(24, -9.5, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  if (wolf.alpha) {
    // A pale scar across the alpha's muzzle, and a bristling mane.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(18, -14);
    ctx.lineTo(26, -6);
    ctx.stroke();
    ctx.fillStyle = furDark;
    ctx.beginPath();
    ctx.moveTo(-4, -12);
    ctx.lineTo(2, -22);
    ctx.lineTo(8, -12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Health pips after a hit.
  const maxHp = wolf.alpha ? 90 : 30;
  if (wolf.hp < maxHp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x - 16, y - 34 * scale, 32, 5);
    ctx.fillStyle = wolf.alpha ? '#ff3b2e' : '#d23b4e';
    ctx.fillRect(x - 16, y - 34 * scale, 32 * (wolf.hp / maxHp), 5);
  }
}

function drawBear(ctx, bear, state, cam, time) {
  const x = bear.x - cam.x;
  const y = bear.y - cam.y;
  const facing = state.player.x >= bear.x ? 1 : -1;
  const lumber = Math.sin(time * 3 + (bear.phase || 0));
  const fur = '#5a3d24';
  const furDark = '#3e2a18';
  ctx.save();
  ctx.translate(x, y + lumber * 1.5);
  ctx.scale(facing, 1);
  // The bulk: a big brown body with a shoulder hump, nothing like a wolf.
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.ellipse(0, -6, 42, 26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-6, -26, 20, 0, Math.PI * 2);
  ctx.fill();
  // Head, snout and small round ears.
  ctx.beginPath();
  ctx.arc(36, -24, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a5a34';
  ctx.beginPath();
  ctx.ellipse(48, -18, 10, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1a0c';
  ctx.beginPath();
  ctx.arc(56, -19, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = furDark;
  ctx.beginPath();
  ctx.arc(28, -36, 6, 0, Math.PI * 2);
  ctx.arc(40, -38, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8a6a44';
  ctx.beginPath();
  ctx.arc(28, -36, 2.6, 0, Math.PI * 2);
  ctx.arc(40, -38, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Legs, heavy and slow, with pale claws.
  ctx.strokeStyle = furDark;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-24, 12);
  ctx.lineTo(-24 + lumber * 4, 26);
  ctx.moveTo(-8, 14);
  ctx.lineTo(-8 - lumber * 4, 28);
  ctx.moveTo(16, 14);
  ctx.lineTo(16 - lumber * 4, 28);
  ctx.moveTo(30, 12);
  ctx.lineTo(30 + lumber * 4, 26);
  ctx.stroke();
  ctx.strokeStyle = '#d8cbb0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-24 + lumber * 4 - 4, 26);
  ctx.lineTo(-24 + lumber * 4 - 7, 31);
  ctx.moveTo(30 + lumber * 4 + 2, 26);
  ctx.lineTo(30 + lumber * 4 + 5, 31);
  ctx.stroke();
  // Eyes: small and amber, watching the survivor.
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.arc(34, -27, 2.4, 0, Math.PI * 2);
  ctx.arc(41, -26, 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Health pips after a hit.
  if (bear.hp < BEAR.hp) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x - 24, y - 56, 48, 6);
    ctx.fillStyle = '#e8a34c';
    ctx.fillRect(x - 24, y - 56, 48 * (bear.hp / BEAR.hp), 6);
  }
}

function drawPlayer(ctx, state, cam, time) {
  const p = state.player;
  const x = p.x - cam.x;
  const y = p.y - cam.y;
  const step = p.moving ? Math.sin(time * 11) * 3 : 0;
  ctx.save();
  if (p.hurt > 0) ctx.globalAlpha = 0.65 + 0.35 * Math.sin(time * 30);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath();
  ctx.ellipse(x, y + 16, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  ctx.fillStyle = '#1f4d3a';
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 15);
  ctx.quadraticCurveTo(x - 15, y - 6, x - 6, y - 10);
  ctx.lineTo(x + 6, y - 10);
  ctx.quadraticCurveTo(x + 15, y - 6, x + 13, y + 15);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2c6b4f';
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 15);
  ctx.quadraticCurveTo(x - 8, y + 2, x, y - 2);
  ctx.quadraticCurveTo(x + 8, y + 2, x + 13, y + 15);
  ctx.closePath();
  ctx.fill();
  // Hood and face.
  ctx.fillStyle = '#16382a';
  ctx.beginPath();
  ctx.arc(x, y - 16, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8b88a';
  ctx.beginPath();
  ctx.arc(x + p.facing * 3, y - 15, 5.5, 0, Math.PI * 2);
  ctx.fill();
  // Boots.
  ctx.fillStyle = '#3a2413';
  ctx.fillRect(x - 9, y + 12 + step, 7, 5);
  ctx.fillRect(x + 2, y + 12 - step, 7, 5);
  // A bedroll strapped to the back — the survivor carries their home with them.
  ctx.fillStyle = '#7a5a2e';
  rr(ctx, x - p.facing * 14 - 5, y - 8, 10, 14, 3);
  ctx.fill();
  ctx.fillStyle = '#a8b83a';
  ctx.fillRect(x - p.facing * 14 - 5, y - 4, 10, 3);
  // Dust puffs kicked up while sprinting.
  if (p.sprinting && p.moving) {
    ctx.fillStyle = 'rgba(200,190,160,0.4)';
    for (let i = 0; i < 3; i += 1) {
      const t = ((time * 1.4 + i * 0.33) % 1);
      ctx.beginPath();
      ctx.arc(x - p.facing * 10 - t * 22, y + 14 - t * 6, 2 + t * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // The axe, mid-swing when attacking.
  const swing = p.swing > 0 ? (0.22 - p.swing) / 0.22 : 0;
  const ang = -0.9 + swing * 2.4;
  ctx.save();
  ctx.translate(x + p.facing * 10, y + 2);
  ctx.rotate(p.facing * ang * 0.5);
  ctx.strokeStyle = '#6b4a2a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(p.facing * 14, -14);
  ctx.stroke();
  // A stone axe has a grey head; the starting hatchet is bright silver.
  ctx.fillStyle = state.axeUpgraded ? '#8a8f96' : '#c8ccd2';
  ctx.beginPath();
  ctx.moveTo(p.facing * 14, -14);
  ctx.lineTo(p.facing * 22, -10);
  ctx.lineTo(p.facing * 14, -6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // A lit torch in the other hand.
  if (p.torchTime > 0) {
    const fx = x - p.facing * 12;
    const fy = y - 2;
    ctx.strokeStyle = '#4a2c14';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(fx, fy + 8);
    ctx.lineTo(fx, fy);
    ctx.stroke();
    ctx.fillStyle = '#f5871f';
    ctx.beginPath();
    ctx.arc(fx, fy - 3 + Math.sin(time * 12) * 1.5, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.beginPath();
    ctx.arc(fx, fy - 3, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ---- night light ------------------------------------------------------------

let lightCanvas = null;
function drawNight(ctx, state, cam, view) {
  const { day, dusk } = lightOf(state);
  const dark = Math.min(0.92, Math.max(0, 1 - day * 1.15) * 0.66 + dusk * 0.1 + state.rain * 0.08);
  if (dark <= 0.02) return;
  if (!lightCanvas) lightCanvas = document.createElement('canvas');
  if (lightCanvas.width !== view.width || lightCanvas.height !== view.height) {
    lightCanvas.width = view.width;
    lightCanvas.height = view.height;
  }
  const lc = lightCanvas.getContext('2d');
  lc.clearRect(0, 0, view.width, view.height);
  lc.globalCompositeOperation = 'source-over';
  lc.fillStyle = `rgba(4,7,26,${dark.toFixed(3)})`;
  lc.fillRect(0, 0, view.width, view.height);
  lc.globalCompositeOperation = 'destination-out';
  const hole = (sx, sy, r) => {
    const g = lc.createRadialGradient(sx, sy, r * 0.15, sx, sy, r);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    lc.fillStyle = g;
    lc.beginPath();
    lc.arc(sx, sy, r, 0, Math.PI * 2);
    lc.fill();
  };
  for (const fire of state.fires) hole(fire.x - cam.x, fire.y - cam.y, fireLightOf(state));
  for (const lamp of state.lanterns) hole(lamp.x - cam.x, lamp.y - 26 - cam.y, LANTERN_LIGHT);
  if (state.player.torchTime > 0) hole(state.player.x - cam.x, state.player.y - cam.y, TORCH_LIGHT);
  hole(state.player.x - cam.x, state.player.y - cam.y, 90);
  ctx.drawImage(lightCanvas, 0, 0);
}

// ---- HUD ----------------------------------------------------------------------

function drawHud(ctx, state, ui, view) {
  const p = state.player;
  const phase = phaseOf(state);
  // Health, hunger and stamina.
  bar(ctx, 18, 16, 230, 20, p.hp / PLAYER.maxHp, '#c0392b', `${Math.ceil(p.hp)}`, '♥');
  bar(ctx, 18, 44, 230, 20, p.hunger / PLAYER.maxHunger, '#d97b1e', `${Math.ceil(p.hunger)}`, '●');
  bar(ctx, 18, 72, 230, 12, p.stamina / STAMINA.max, '#3fa7d6', p.sprinting ? 'Sprinting…' : 'Stamina', '»');
  // The current objective, under the bars.
  const obj = objectiveOf(state);
  ctx.fillStyle = 'rgba(8,12,10,0.62)';
  rr(ctx, 18, 94, 268, 52, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,77,0.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`◆ ${obj.title}`, 30, 110);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '12px Georgia, serif';
  ctx.fillText(obj.detail, 30, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  rr(ctx, 30, 136, 244, 5, 2);
  ctx.fill();
  ctx.fillStyle = '#ffd94d';
  rr(ctx, 30, 136, Math.max(6, 244 * (obj.done / obj.total)), 5, 2);
  ctx.fill();
  // Day clock, top centre.
  const c = cycleOf(state);
  const label = phase === PHASE_DAY ? `Day ${state.nights + 1} — daylight` : phase === PHASE_DUSK ? `Day ${state.nights + 1} — dusk` : `Night ${state.nights + 1}`;
  ctx.fillStyle = 'rgba(8,12,10,0.62)';
  rr(ctx, view.width / 2 - 150, 14, 300, 46, 9);
  ctx.fill();
  ctx.fillStyle = phase === PHASE_NIGHT ? '#e8ecf5' : '#ffdf6b';
  ctx.beginPath();
  ctx.arc(view.width / 2 - 122, 37, 11, 0, Math.PI * 2);
  ctx.fill();
  if (phase === PHASE_NIGHT) {
    ctx.fillStyle = '#c3cad9';
    ctx.beginPath();
    ctx.arc(view.width / 2 - 126, 34, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(view.width / 2 - 122, 37, 15, Math.PI, 0);
  ctx.stroke();
  const ang = Math.PI + c * Math.PI;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(view.width / 2 - 122 + Math.cos(ang) * 15, 37 - Math.sin(ang) * 15, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, view.width / 2 - 100, 30);
  ctx.font = '13px Georgia, serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(`Score ${scoreOf(state)}`, view.width / 2 - 100, 49);
  // Nights survived, top right.
  ctx.fillStyle = 'rgba(8,12,10,0.62)';
  rr(ctx, view.width - 218, 14, 200, 46, 9);
  ctx.fill();
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(`☾ Nights survived: ${state.nights}`, view.width - 30, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '13px Georgia, serif';
  ctx.fillText(`Wolves driven off: ${state.wolvesBeaten}`, view.width - 30, 49);
  // Inventory, bottom left: wood, stone, berries, fish, torches.
  const slots = [
    { key: 'wood', name: 'Wood', col: '#8a5a2b' },
    { key: 'stone', name: 'Stone', col: '#8a8f96' },
    { key: 'berry', name: 'Berries', col: '#d23b4e' },
    { key: 'fish', name: 'Fish', col: '#5a9ed0' },
    { key: 'torch', name: 'Torches', col: '#f5871f' },
  ];
  ctx.textAlign = 'center';
  slots.forEach((s, i) => {
    const x = 18 + i * 74;
    const y = view.height - 66;
    ctx.fillStyle = 'rgba(8,12,10,0.66)';
    rr(ctx, x, y, 64, 54, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = s.col;
    ctx.beginPath();
    if (s.key === 'wood') ctx.fillRect(x + 22, y + 10, 20, 8);
    else if (s.key === 'stone') { ctx.beginPath(); ctx.arc(x + 32, y + 14, 9, 0, Math.PI * 2); ctx.fill(); }
    else if (s.key === 'berry') { ctx.beginPath(); ctx.arc(x + 26, y + 14, 5, 0, Math.PI * 2); ctx.arc(x + 38, y + 14, 5, 0, Math.PI * 2); ctx.fill(); }
    else if (s.key === 'fish') {
      ctx.beginPath();
      ctx.ellipse(x + 32, y + 14, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 42, y + 14);
      ctx.lineTo(x + 48, y + 9);
      ctx.lineTo(x + 48, y + 19);
      ctx.closePath();
      ctx.fill();
    }
    else { ctx.beginPath(); ctx.arc(x + 32, y + 12, 6, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.fillText(String(state.inv[s.key]), x + 32, y + 36);
    ctx.font = '11px Georgia, serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText(s.name, x + 32, y + 48);
  });
  // Build menu.
  if (ui.buildMenu) {
    const bx = view.width / 2 - 210;
    const by = view.height - 240;
    ctx.fillStyle = 'rgba(8,12,10,0.78)';
    rr(ctx, bx, by, 420, 172, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,77,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('BUILD  —  press 1–5, B to close', bx + 16, by + 22);
    const fireOk = state.inv.wood >= COSTS.fire.wood && state.inv.stone >= COSTS.fire.stone;
    const shelOk = state.inv.wood >= COSTS.shelter.wood;
    const trapOk = state.inv.wood >= COSTS.trap.wood && state.inv.stone >= COSTS.trap.stone;
    const lantOk = state.inv.wood >= COSTS.lantern.wood && state.inv.stone >= COSTS.lantern.stone;
    const axeOk = !state.axeUpgraded && state.inv.wood >= COSTS.axe.wood && state.inv.stone >= COSTS.axe.stone;
    ctx.font = '14px Georgia, serif';
    ctx.fillStyle = fireOk ? '#fff' : '#ff9a9a';
    ctx.fillText(`[1] Campfire — ${COSTS.fire.wood} wood, ${COSTS.fire.stone} stone  ${fireOk ? '✓' : '✗'}`, bx + 16, by + 48);
    ctx.fillStyle = shelOk ? '#fff' : '#ff9a9a';
    ctx.fillText(`[2] Shelter — ${COSTS.shelter.wood} wood  ${shelOk ? '✓' : '✗'}`, bx + 16, by + 72);
    ctx.fillStyle = trapOk ? '#fff' : '#ff9a9a';
    ctx.fillText(`[3] Spike trap — ${COSTS.trap.wood} wood, ${COSTS.trap.stone} stone  ${trapOk ? '✓' : '✗'}`, bx + 16, by + 96);
    ctx.fillStyle = lantOk ? '#fff' : '#ff9a9a';
    ctx.fillText(`[4] Lantern — ${COSTS.lantern.wood} wood, ${COSTS.lantern.stone} stone  ${lantOk ? '✓' : '✗'}`, bx + 16, by + 120);
    ctx.fillStyle = state.axeUpgraded ? '#9fd8ff' : axeOk ? '#fff' : '#ff9a9a';
    ctx.fillText(`[5] Stone axe — ${COSTS.axe.wood} wood, ${COSTS.axe.stone} stone  ${state.axeUpgraded ? 'owned ✓' : axeOk ? '✓' : '✗'}`, bx + 16, by + 144);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '12px Georgia, serif';
    ctx.fillText('Firelight and lanterns keep wolves away · traps wound them · shelter heals', bx + 16, by + 164);
  } else {
    ctx.fillStyle = 'rgba(8,12,10,0.55)';
    rr(ctx, view.width / 2 - 210, view.height - 40, 420, 26, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('B — build   ·   E — gather / fish   ·   F — eat   ·   T — torch   ·   Shift — sprint   ·   P — pause', view.width / 2, view.height - 26);
  }
  // Messages.
  ctx.textAlign = 'center';
  state.messages.forEach((m, i) => {
    ctx.globalAlpha = Math.min(1, m.ttl);
    ctx.fillStyle = 'rgba(8,12,10,0.6)';
    const w = ctx.measureText(m.text).width + 24;
    rr(ctx, view.width / 2 - w / 2, 72 + i * 28, w, 22, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '13px Georgia, serif';
    ctx.fillText(m.text, view.width / 2, 83 + i * 28);
    ctx.globalAlpha = 1;
  });
  // Gather progress ring over the node being harvested.
  if (state.gather.node) {
    const n = state.gather.node;
    const sx = n.x - ui.cam.x;
    const sy = n.y - ui.cam.y - 52;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffd94d';
    ctx.beginPath();
    ctx.arc(sx, sy, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (state.gather.progress / gatherTimeOf(state)));
    ctx.stroke();
  }
  // Fishing progress ring over the survivor at the pond's shore.
  if (state.fishing.progress > 0) {
    const sx = state.player.x - ui.cam.x;
    const sy = state.player.y - ui.cam.y - 52;
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#5a9ed0';
    ctx.beginPath();
    ctx.arc(sx, sy, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (state.fishing.progress / 2.2));
    ctx.stroke();
    ctx.fillStyle = '#9fd8ff';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('FISHING…', sx, sy - 20);
  }
  // Controls hint, bottom right.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '12px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText('WASD move · Shift sprint · Space attack · P pause · M mute', view.width - 18, view.height - 16);
}

// ---- screens ------------------------------------------------------------------

function overlay(ctx, view, alpha) {
  ctx.fillStyle = `rgba(4,7,14,${alpha})`;
  ctx.fillRect(0, 0, view.width, view.height);
}

function drawTitle(ctx, state, view, best) {
  overlay(ctx, view, 0.45);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 72px Georgia, serif';
  ctx.fillText('EMBERFALL', view.width / 2, 170);
  ctx.fillStyle = '#fff';
  ctx.font = 'italic 24px Georgia, serif';
  ctx.fillText('Survive the Long Night', view.width / 2, 210);
  ctx.font = '16px Georgia, serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  const lines = [
    'Alone in a pine clearing, with night coming and wolves in the trees.',
    'Gather wood, stone and berries by day — fish the pond when hunger bites.',
    'Build a campfire before dark: its light is the only thing wolves will not cross.',
    'Raise a shelter to heal, set traps, hang lanterns — beware the alpha. From night 3, a bear lumbers through the firelight itself.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, view.width / 2, 268 + i * 26));
  // Controls, two neat columns.
  ctx.fillStyle = 'rgba(8,12,10,0.6)';
  rr(ctx, view.width / 2 - 330, 410, 660, 96, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,77,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '15px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText('HOW TO PLAY', view.width / 2 - 310, 434);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText('WASD / arrows — move      Shift — sprint      E — gather / fish', view.width / 2 - 310, 460);
  ctx.fillText('B — build (1 fire · 2 shelter · 3 trap · 4 lantern · 5 stone axe)', view.width / 2 - 310, 484);
  ctx.fillText('Space / click — swing axe      F — eat      T — torch      P — pause', view.width / 2 - 310, 508);
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  const pulse = 0.75 + 0.25 * Math.sin(Date.now() / 350);
  ctx.globalAlpha = pulse;
  ctx.fillText('Press ENTER or click to begin', view.width / 2, 556);
  ctx.globalAlpha = 1;
  if (best > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '15px Georgia, serif';
    ctx.fillText(`Best score: ${best}`, view.width / 2, 590);
  }
}

function drawGameOver(ctx, state, view, best, isBest) {
  overlay(ctx, view, 0.62);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff7a6b';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('THE NIGHT TOOK YOU', view.width / 2, 190);
  ctx.fillStyle = '#fff';
  ctx.font = '20px Georgia, serif';
  ctx.fillText(`You survived ${state.nights} night${state.nights === 1 ? '' : 's'} in the clearing.`, view.width / 2, 232);
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(`Final score: ${scoreOf(state)}`, view.width / 2, 280);
  if (isBest) {
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 18px Georgia, serif';
    ctx.fillText('★ NEW BEST SCORE! ★', view.width / 2, 312);
  } else if (best > 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '15px Georgia, serif';
    ctx.fillText(`Best score: ${best}`, view.width / 2, 312);
  }
  // Full stats, four boxes.
  const stats = [
    { n: state.gathered, l: 'resources gathered' },
    { n: state.built, l: 'structures built' },
    { n: state.wolvesBeaten, l: 'wolves driven off' },
    { n: state.alphaBeaten, l: 'alphas driven off' },
  ];
  stats.forEach((s, i) => {
    const x = view.width / 2 - 330 + i * 170;
    ctx.fillStyle = 'rgba(8,12,10,0.66)';
    rr(ctx, x, 344, 150, 66, 9);
    ctx.fill();
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 26px Georgia, serif';
    ctx.fillText(String(s.n), x + 75, 372);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '13px Georgia, serif';
    ctx.fillText(s.l, x + 75, 398);
  });
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('Press R to try again', view.width / 2, 462);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '14px Georgia, serif';
  ctx.fillText('Tip: a lantern’s light never goes out, and a spike trap wounds the alpha.', view.width / 2, 492);
}

function drawPaused(ctx, view) {
  overlay(ctx, view, 0.55);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 48px Georgia, serif';
  ctx.fillText('PAUSED', view.width / 2, 330);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '18px Georgia, serif';
  ctx.fillText('Press P to keep surviving', view.width / 2, 372);
}

/** Floating "+15" score texts, rising above the world. */
function drawFloaters(ctx, state, cam) {
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px Georgia, serif';
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.min(1, f.ttl);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(f.text, f.x - cam.x + 1, f.y - cam.y + 1);
    ctx.fillStyle = f.col;
    ctx.fillText(f.text, f.x - cam.x, f.y - cam.y);
  }
  ctx.globalAlpha = 1;
}

/** The moon, drawn over the night dark so it shines instead of sinking in it. */
function drawMoon(ctx, view, day) {
  if (day > 0.9) return;
  const moonX = view.width * 0.78;
  const moonY = view.height * 0.14;
  const a = 1 - day;
  ctx.save();
  ctx.globalAlpha = a;
  const glow = ctx.createRadialGradient(moonX, moonY, 10, moonX, moonY, 64);
  glow.addColorStop(0, 'rgba(220,228,245,0.35)');
  glow.addColorStop(1, 'rgba(220,228,245,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(moonX - 64, moonY - 64, 128, 128);
  ctx.fillStyle = '#e8ecf5';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c3cad9';
  ctx.beginPath();
  ctx.arc(moonX - 6, moonY - 3, 4, 0, Math.PI * 2);
  ctx.arc(moonX + 5, moonY + 6, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---- the frame ------------------------------------------------------------------

/**
 * Draw one frame. `ui` is { screen, buildMenu, cam: {x,y}, zoom, time }.
 * The camera is centred on the player, clamped to the clearing.
 */
export function render(ctx, state, ui, view) {
  const zoom = ui.zoom || 1;
  const cam = ui.cam;
  const { day } = lightOf(state);
  ctx.save();
  if (zoom !== 1) {
    ctx.translate(view.width / 2, view.height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-view.width / 2, -view.height / 2);
  }
  // Screen shake on a hit: a small offset that dies with state.shake.
  if (state.shake > 0.01) {
    const s = state.shake * 7;
    ctx.translate(Math.sin(ui.time * 71) * s, Math.cos(ui.time * 63) * s);
  }
  drawSky(ctx, state, view, ui.time);
  drawGround(ctx, state, cam, view, ui.time);
  drawParticles(ctx, state.seed, cam, view, ui.time, 1 - day);
  // Entities, near-to-far by y so the survivor can walk behind a tree.
  const draws = [];
  for (const node of state.nodes) {
    if (node.amount <= 0) continue;
    draws.push({ y: node.y, fn: () => {
      if (node.kind === 'tree') drawTree(ctx, node, cam, ui.time);
      else if (node.kind === 'rock') drawRock(ctx, node, cam);
      else drawBush(ctx, node, cam);
    } });
  }
  for (const s of state.shelters) draws.push({ y: s.y, fn: () => drawShelter(ctx, s, cam) });
  for (const t of state.traps) draws.push({ y: t.y, fn: () => drawTrap(ctx, t, cam) });
  for (const l of state.lanterns) draws.push({ y: l.y, fn: () => drawLantern(ctx, l, cam, ui.time) });
  for (const fire of state.fires) draws.push({ y: fire.y, fn: () => drawFire(ctx, fire, cam, ui.time, state) });
  for (const wolf of state.wolves) draws.push({ y: wolf.y, fn: () => drawWolf(ctx, wolf, state, cam, ui.time) });
  for (const bear of state.bears) draws.push({ y: bear.y, fn: () => drawBear(ctx, bear, state, cam, ui.time) });
  draws.push({ y: state.player.y, fn: () => drawPlayer(ctx, state, cam, ui.time) });
  draws.sort((a, b) => a.y - b.y);
  for (const d of draws) d.fn();
  drawNight(ctx, state, cam, view);
  drawMoon(ctx, view, day);
  if (day < 0.6) drawFireflies(ctx, state.seed, cam, view, ui.time);
  if (state.rain > 0) drawRain(ctx, state.seed, cam, view, ui.time, state.rain);
  drawFloaters(ctx, state, cam);
  ctx.restore();
  // Vignette.
  const vg = ctx.createRadialGradient(view.width / 2, view.height / 2, view.height * 0.42, view.width / 2, view.height / 2, view.height * 0.85);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, view.width, view.height);
  // Damage flash: a red edge when a wolf lands a bite.
  if (state.player.hurt > 0) {
    const flash = ctx.createRadialGradient(view.width / 2, view.height / 2, view.height * 0.3, view.width / 2, view.height / 2, view.height * 0.8);
    flash.addColorStop(0, 'rgba(200,30,20,0)');
    flash.addColorStop(1, `rgba(200,30,20,${(state.player.hurt * 0.55).toFixed(3)})`);
    ctx.fillStyle = flash;
    ctx.fillRect(0, 0, view.width, view.height);
  }
  if (ui.screen !== 'title') drawHud(ctx, state, ui, view);
  if (ui.screen === 'title') drawTitle(ctx, state, view, ui.best || 0);
  if (ui.screen === 'over') drawGameOver(ctx, state, view, ui.best || 0, ui.isBest);
  if (ui.paused) drawPaused(ctx, view);
}
