// Emberfall: Survive the Long Night — the loop that ties the world, the input,
// the sound and the renderer together. Served from game/ with no build step:
// open index.html in a desktop browser and play.
import { WORLD, VIEW, PLAYER, COSTS } from './config.js';
import { createWorld, resetWorld, stepWorld, phaseOf, canAfford, scoreOf, EVENT_OVER } from './world.js';
import { render } from './render.js';
import { Input } from './input.js';
import { ensureAudio, sfx, toggleMute } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SEED = Number(params.get('seed') || '20261201') >>> 0;
const SHOT = params.get('shot');

const view = { width: VIEW.width, height: VIEW.height };
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  view.width = w;
  view.height = h;
}
window.addEventListener('resize', resize);
resize();

const input = new Input(canvas);
input.onFirstGesture = () => ensureAudio();
const state = createWorld(SEED);

const ui = {
  screen: 'title', // title | play | over
  buildMenu: false,
  paused: false,
  zoom: 1,
  time: 0,
  cam: { x: 0, y: 0 },
  best: 0,
  isBest: false,
};

function loadBest() {
  try {
    return Number(window.localStorage.getItem('emberfall-best') || '0') || 0;
  } catch {
    return 0;
  }
}

function saveBest(score) {
  try {
    window.localStorage.setItem('emberfall-best', String(score));
  } catch {
    // A best score is garnish; storage failing must never break the game.
  }
}

ui.best = loadBest();

let moveTarget = null; // world point a mouse click is walking the survivor to
let lastGathered = 0;
let lastBuilt = 0;
let lastHp = state.player.hp;
let lastPhase = phaseOf(state);
let lastTraps = 0;
let lastLanterns = 0;
let lastFish = 0;
let lastAlpha = 0;
let lastBears = 0;
let lastAxe = false;

function updateCamera() {
  // The zoom pivots on the screen centre, so the player is centred when the
  // camera sits half a screen away — at any zoom. The clamp keeps the visible
  // world (which is narrower than the screen when zoomed) inside the clearing.
  const p = state.player;
  const z = ui.zoom;
  const minX = view.width / (2 * z) - view.width / 2;
  const maxX = WORLD.width - view.width / 2 - view.width / (2 * z);
  const minY = view.height / (2 * z) - view.height / 2;
  const maxY = WORLD.height - view.height / 2 - view.height / (2 * z);
  ui.cam.x = Math.min(maxX, Math.max(minX, p.x - view.width / 2));
  ui.cam.y = Math.min(maxY, Math.max(minY, p.y - view.height / 2));
}

function announce(text) {
  statusEl.textContent = text;
}

function startGame() {
  if (ui.screen !== 'title') return;
  resetWorld(state, SEED);
  ui.screen = 'play';
  ui.buildMenu = false;
  ui.paused = false;
  ui.isBest = false;
  lastGathered = 0;
  lastBuilt = 0;
  lastHp = state.player.hp;
  lastPhase = phaseOf(state);
  lastTraps = 0;
  lastLanterns = 0;
  lastFish = 0;
  lastAlpha = 0;
  lastBears = 0;
  lastAxe = false;
  announce('Day 1. Gather wood and stone before dark.');
  ensureAudio();
  sfx('pickup');
}

function restart() {
  resetWorld(state, SEED);
  ui.screen = 'play';
  ui.buildMenu = false;
  ui.paused = false;
  ui.isBest = false;
  moveTarget = null;
  lastGathered = 0;
  lastBuilt = 0;
  lastHp = state.player.hp;
  lastPhase = phaseOf(state);
  lastTraps = 0;
  lastLanterns = 0;
  lastFish = 0;
  lastAlpha = 0;
  lastBears = 0;
  lastAxe = false;
  announce('A new dawn. Gather wood and stone before dark.');
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - (frame.last || now)) / 1000 || 0.016);
  frame.last = now;
  ui.time += dt;

  // --- one-shot keys ---
  if (input.wasPressed('enter') && ui.screen === 'title') startGame();
  if (input.wasPressed('r') && ui.screen !== 'title') restart();
  if (input.wasPressed('m')) {
    const muted = toggleMute();
    announce(muted ? 'Sound off.' : 'Sound on.');
  }
  if (input.wasPressed('p') && ui.screen === 'play') {
    ui.paused = !ui.paused;
    announce(ui.paused ? 'Paused. Press P to keep surviving.' : 'Back to the clearing.');
  }
  if (ui.screen === 'play' && !ui.paused) {
    if (input.wasPressed('b')) ui.buildMenu = !ui.buildMenu;
    if (ui.buildMenu && input.wasPressed('1') && canAfford(state, COSTS.fire)) {
      state._build = 'fire';
    }
    if (ui.buildMenu && input.wasPressed('2') && canAfford(state, COSTS.shelter)) {
      state._build = 'shelter';
    }
    if (ui.buildMenu && input.wasPressed('3') && canAfford(state, COSTS.trap)) {
      state._build = 'trap';
    }
    if (ui.buildMenu && input.wasPressed('4') && canAfford(state, COSTS.lantern)) {
      state._build = 'lantern';
    }
    if (ui.buildMenu && input.wasPressed('5') && !state.axeUpgraded && canAfford(state, COSTS.axe)) {
      state._build = 'axe';
    }
  }
  if (input.mouse.clicked) {
    if (ui.screen === 'title') startGame();
    else if (ui.screen === 'play' && !ui.paused) {
      // A click walks the survivor there; a click close by swings the axe.
      const wx = input.mouse.x / ui.zoom + ui.cam.x;
      const wy = input.mouse.y / ui.zoom + ui.cam.y;
      const d = Math.hypot(wx - state.player.x, wy - state.player.y);
      if (d < PLAYER.attackRange) state._attack = true;
      else moveTarget = { x: wx, y: wy };
    }
  }

  // --- movement: keys win over a mouse target ---
  let wish = input.move();
  if (wish.mx === 0 && wish.my === 0 && moveTarget && ui.screen === 'play') {
    const dx = moveTarget.x - state.player.x;
    const dy = moveTarget.y - state.player.y;
    const d = Math.hypot(dx, dy);
    if (d < 8) moveTarget = null;
    else {
      wish = { mx: dx / d, my: dy / d };
    }
  }
  if (wish.mx !== 0 || wish.my !== 0) moveTarget = null;

  // --- step the world (frozen while paused) ---
  if (ui.screen === 'play' && !ui.paused) {
    const stepInput = {
      mx: wish.mx,
      my: wish.my,
      gather: input.held('e'),
      eat: input.wasPressed('f'),
      attack: input.wasPressed(' ') || state._attack === true,
      torch: input.wasPressed('t'),
      build: state._build || null,
      sprint: input.held('shift'),
    };
    state._build = null;
    state._attack = false;
    const events = stepWorld(state, stepInput, dt);
    // Sound on the things that changed.
    if (state.gathered > lastGathered) sfx('chop');
    if (state.built > lastBuilt) sfx('build');
    if (state.player.hp < lastHp) sfx('hurt');
    if (state.traps.length < lastTraps) sfx('trap');
    if (state.lanterns.length > lastLanterns) sfx('lantern');
    if (state.inv.fish > lastFish) sfx('fish');
    if (state.alphaBeaten > lastAlpha) sfx('alpha');
    if (state.bears.length > lastBears) sfx('bear');
    if (state.axeUpgraded && !lastAxe) sfx('upgrade');
    const phase = phaseOf(state);
    if (phase !== lastPhase) {
      if (phase === 'night') sfx('night');
      if (phase === 'night') announce('Night falls — the wolves are coming.');
    }
    lastGathered = state.gathered;
    lastBuilt = state.built;
    lastHp = state.player.hp;
    lastPhase = phase;
    lastTraps = state.traps.length;
    lastLanterns = state.lanterns.length;
    lastFish = state.inv.fish;
    lastAlpha = state.alphaBeaten;
    lastBears = state.bears.length;
    lastAxe = state.axeUpgraded;
    if (events & EVENT_OVER) {
      ui.screen = 'over';
      ui.buildMenu = false;
      const finalScore = scoreOf(state);
      ui.isBest = finalScore > ui.best;
      if (ui.isBest) {
        ui.best = finalScore;
        saveBest(finalScore);
      }
      sfx('over');
      announce(`The night took you. Final score ${finalScore}. Press R to try again.`);
    }
  }

  updateCamera();
  render(ctx, state, ui, view);
  input.endFrame();
}

if (SHOT) {
  // A staged scene for a screenshot: play the real rules forward once, draw one
  // frame, and stop. No loop, no clock — the frame is deterministic.
  const staged = stageShot(SHOT, state);
  ui.screen = staged.screen;
  ui.buildMenu = staged.buildMenu;
  ui.zoom = staged.zoom;
  ui.time = state.time;
  updateCamera();
  render(ctx, state, ui, view);
  window.__emberfallReady = true;
  window.__emberfall = { state, ui };
} else {
  updateCamera();
  render(ctx, state, ui, view);
  window.__emberfall = { state, ui };
  requestAnimationFrame(frame);
}
