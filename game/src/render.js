// Emberfall: everything the eye sees, drawn in code — no images, no fonts from
// the network. The world, the light of the campfire, the wolves' eyes and the
// HUD all come out of these functions.
import { WORLD, VIEW, FIRE_LIGHT, TORCH_LIGHT, PLAYER, COSTS } from './config.js';
import { makeRng, range } from './random.js';
import { cycleOf, phaseOf, scoreOf, PHASE_DAY, PHASE_DUSK, PHASE_NIGHT } from './world.js';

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
  // Sun by day, moon by night, low on the horizon at dusk and dawn.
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
  if (day < 0.95) {
    const moonX = view.width * 0.78;
    const moonY = view.height * 0.14;
    ctx.save();
    ctx.globalAlpha = 1 - day;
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
}

function drawGround(ctx, state, cam, view) {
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
}

function drawTree(ctx, node, cam, time) {
  const wob = node.shake > 0 ? Math.sin(time * 40) * node.shake * 30 : 0;
  const x = node.x - cam.x + wob;
  const y = node.y - cam.y;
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

function drawRock(ctx, node, cam) {
  const x = node.x - cam.x;
  const y = node.y - cam.y;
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

function drawFire(ctx, fire, cam, time) {
  const x = fire.x - cam.x;
  const y = fire.y - cam.y;
  // Warm halo on the ground.
  const glow = ctx.createRadialGradient(x, y, 8, x, y, FIRE_LIGHT * 0.75);
  glow.addColorStop(0, 'rgba(255,170,60,0.34)');
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - FIRE_LIGHT, y - FIRE_LIGHT, FIRE_LIGHT * 2, FIRE_LIGHT * 2);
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
  flame(15, 34, '#e2481f');
  flame(10, 26, '#f5871f');
  flame(5, 17, '#ffd94d');
  // Rising embers.
  ctx.fillStyle = 'rgba(255,190,80,0.85)';
  for (let i = 0; i < 5; i += 1) {
    const t = ((time * 0.5 + i * 0.2) % 1);
    ctx.beginPath();
    ctx.arc(x + Math.sin(i * 7 + time * 2) * 8, y - 8 - t * 46, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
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
  const bob = Math.sin(time * 10 + wolf.x * 0.05) * 1.5;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(facing, 1);
  ctx.fillStyle = '#2b2e38';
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
  // Tail, raised when it circles the firelight.
  ctx.strokeStyle = '#2b2e38';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-20, -2);
  ctx.quadraticCurveTo(-32, -10, -28, -20);
  ctx.stroke();
  // Legs.
  ctx.strokeStyle = '#23252e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-12, 8);
  ctx.lineTo(-12, 16);
  ctx.moveTo(10, 8);
  ctx.lineTo(10, 16);
  ctx.stroke();
  // Eyes: two embers in the dark.
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.arc(22, -10, 1.8, 0, Math.PI * 2);
  ctx.arc(26, -9, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Health pips after a hit.
  if (wolf.hp < 30) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(x - 16, y - 34, 32, 5);
    ctx.fillStyle = '#d23b4e';
    ctx.fillRect(x - 16, y - 34, 32 * (wolf.hp / 30), 5);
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
  ctx.fillStyle = '#c8ccd2';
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
  const dark = Math.max(0, 1 - day * 1.15) * 0.66 + dusk * 0.1;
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
  for (const fire of state.fires) hole(fire.x - cam.x, fire.y - cam.y, FIRE_LIGHT);
  if (state.player.torchTime > 0) hole(state.player.x - cam.x, state.player.y - cam.y, TORCH_LIGHT);
  hole(state.player.x - cam.x, state.player.y - cam.y, 90);
  ctx.drawImage(lightCanvas, 0, 0);
}

// ---- HUD ----------------------------------------------------------------------

function drawHud(ctx, state, ui, view) {
  const p = state.player;
  const phase = phaseOf(state);
  // Health and hunger.
  bar(ctx, 18, 16, 230, 20, p.hp / PLAYER.maxHp, '#c0392b', `${Math.ceil(p.hp)}`, '♥');
  bar(ctx, 18, 44, 230, 20, p.hunger / PLAYER.maxHunger, '#d97b1e', `${Math.ceil(p.hunger)}`, '●');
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
  // Inventory, bottom left: wood, stone, berries, torches.
  const slots = [
    { key: 'wood', name: 'Wood', col: '#8a5a2b' },
    { key: 'stone', name: 'Stone', col: '#8a8f96' },
    { key: 'berry', name: 'Berries', col: '#d23b4e' },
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
    const bx = view.width / 2 - 190;
    const by = view.height - 172;
    ctx.fillStyle = 'rgba(8,12,10,0.78)';
    rr(ctx, bx, by, 380, 100, 10);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,77,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('BUILD  —  press 1 or 2, B to close', bx + 16, by + 22);
    const fireOk = state.inv.wood >= COSTS.fire.wood && state.inv.stone >= COSTS.fire.stone;
    const shelOk = state.inv.wood >= COSTS.shelter.wood;
    ctx.font = '14px Georgia, serif';
    ctx.fillStyle = fireOk ? '#fff' : '#ff9a9a';
    ctx.fillText(`[1] Campfire — ${COSTS.fire.wood} wood, ${COSTS.fire.stone} stone  ${fireOk ? '✓' : '✗'}`, bx + 16, by + 48);
    ctx.fillStyle = shelOk ? '#fff' : '#ff9a9a';
    ctx.fillText(`[2] Shelter — ${COSTS.shelter.wood} wood  ${shelOk ? '✓' : '✗'}`, bx + 16, by + 72);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '12px Georgia, serif';
    ctx.fillText('Firelight keeps wolves away · shelter heals you at night', bx + 16, by + 92);
  } else {
    ctx.fillStyle = 'rgba(8,12,10,0.55)';
    rr(ctx, view.width / 2 - 150, view.height - 40, 300, 26, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '13px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('B — build   ·   E — gather   ·   F — eat berry   ·   T — torch', view.width / 2, view.height - 26);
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
    ctx.arc(sx, sy, 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (state.gather.progress / 0.55));
    ctx.stroke();
  }
  // Controls hint, bottom right.
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '12px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText('WASD move · Space attack · M mute', view.width - 18, view.height - 16);
}

// ---- screens ------------------------------------------------------------------

function overlay(ctx, view, alpha) {
  ctx.fillStyle = `rgba(4,7,14,${alpha})`;
  ctx.fillRect(0, 0, view.width, view.height);
}

function drawTitle(ctx, state, view) {
  overlay(ctx, view, 0.45);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText('EMBERFALL', view.width / 2, 190);
  ctx.fillStyle = '#fff';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('Survive the Long Night', view.width / 2, 228);
  ctx.font = '16px Georgia, serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  const lines = [
    'Alone in a pine clearing, with night coming and wolves in the trees.',
    'Gather wood, stone and berries by day. Build a campfire before dark —',
    'its light is the only thing the wolves will not cross.',
    '',
    'WASD / arrows — move      E — gather      B — build      F — eat a berry',
    'Space / click — swing your axe      T — light a torch      R — restart',
  ];
  lines.forEach((l, i) => ctx.fillText(l, view.width / 2, 300 + i * 26));
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('Press ENTER or click to begin', view.width / 2, 500);
}

function drawGameOver(ctx, state, view) {
  overlay(ctx, view, 0.62);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff7a6b';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('THE NIGHT TOOK YOU', view.width / 2, 250);
  ctx.fillStyle = '#fff';
  ctx.font = '20px Georgia, serif';
  ctx.fillText(`You survived ${state.nights} night${state.nights === 1 ? '' : 's'} in the clearing.`, view.width / 2, 310);
  ctx.font = 'bold 24px Georgia, serif';
  ctx.fillStyle = '#ffd94d';
  ctx.fillText(`Final score: ${scoreOf(state)}`, view.width / 2, 352);
  ctx.font = '16px Georgia, serif';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText('Gathered ' + state.gathered + ' resources · built ' + state.built + ' structures · drove off ' + state.wolvesBeaten + ' wolves', view.width / 2, 392);
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText('Press R to try again', view.width / 2, 452);
}

// ---- the frame ------------------------------------------------------------------

/**
 * Draw one frame. `ui` is { screen, buildMenu, cam: {x,y}, zoom, time }.
 * The camera is centred on the player, clamped to the clearing.
 */
export function render(ctx, state, ui, view) {
  const zoom = ui.zoom || 1;
  const cam = ui.cam;
  ctx.save();
  if (zoom !== 1) {
    ctx.translate(view.width / 2, view.height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-view.width / 2, -view.height / 2);
  }
  drawSky(ctx, state, view, ui.time);
  drawGround(ctx, state, cam, view);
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
  for (const fire of state.fires) draws.push({ y: fire.y, fn: () => drawFire(ctx, fire, cam, ui.time) });
  for (const wolf of state.wolves) draws.push({ y: wolf.y, fn: () => drawWolf(ctx, wolf, state, cam, ui.time) });
  draws.push({ y: state.player.y, fn: () => drawPlayer(ctx, state, cam, ui.time) });
  draws.sort((a, b) => a.y - b.y);
  for (const d of draws) d.fn();
  drawNight(ctx, state, cam, view);
  ctx.restore();
  // Vignette.
  const vg = ctx.createRadialGradient(view.width / 2, view.height / 2, view.height * 0.42, view.width / 2, view.height / 2, view.height * 0.85);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, view.width, view.height);
  if (ui.screen !== 'title') drawHud(ctx, state, ui, view);
  if (ui.screen === 'title') drawTitle(ctx, state, view);
  if (ui.screen === 'over') drawGameOver(ctx, state, view);
}
