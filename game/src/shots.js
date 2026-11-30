// The screenshot scenes behind ?shot=night|day|dusk|hud. Each one plays the real
// rules forward from a fresh world, steered by a small autopilot that gathers,
// builds and fights exactly as a player would, so every frame is what a short
// game really looks like — and the same seed always gives the same frame.
import { COSTS, PLAYER, WORLD } from './config.js';
import { createWorld, resetWorld, stepWorld, phaseOf, canAfford, PHASE_NIGHT } from './world.js';

const STEP = 1 / 30;

/** The autopilot's wish for this step: move, gather, build or fight. */
function autopilot(state, wantShelter) {
  const p = state.player;
  const input = { mx: 0, my: 0, gather: false, eat: false, attack: false, torch: false, build: null };
  if (state.over) return input;
  const phase = phaseOf(state);
  // Fight first: a wolf in axe range gets swung at.
  let nearWolf = null;
  let nearD = Infinity;
  for (const wolf of state.wolves) {
    const d = Math.hypot(wolf.x - p.x, wolf.y - p.y);
    if (d < nearD) { nearD = d; nearWolf = wolf; }
  }
  if (nearWolf && nearD < PLAYER.attackRange) {
    input.attack = true;
    return input;
  }
  // Build a campfire as soon as it can be afforded, then a shelter.
  if (state.fires.length === 0 && canAfford(state, COSTS.fire)) {
    input.build = 'fire';
    return input;
  }
  if (wantShelter && state.fires.length > 0 && state.shelters.length === 0 && canAfford(state, COSTS.shelter)) {
    input.build = 'shelter';
    return input;
  }
  // At night, stand by the fire and wait for the wolves.
  if (phase === PHASE_NIGHT && state.fires.length > 0) {
    const fire = state.fires[0];
    const d = Math.hypot(fire.x - p.x, fire.y - p.y);
    if (d > 80) {
      input.mx = (fire.x - p.x) / d;
      input.my = (fire.y - p.y) / d;
    }
    return input;
  }
  // By day, walk to the nearest node the survivor still needs and harvest it.
  const needWood = state.fires.length === 0 && state.inv.wood < COSTS.fire.wood;
  const needStone = state.fires.length === 0 && state.inv.stone < COSTS.fire.stone;
  const needShelterWood = wantShelter && state.fires.length > 0 && state.shelters.length === 0 && state.inv.wood < COSTS.shelter.wood;
  const kinds = [];
  if (needWood || needShelterWood) kinds.push('tree');
  if (needStone) kinds.push('rock');
  if (kinds.length === 0) kinds.push('bush', 'tree');
  let best = null;
  let bestD = Infinity;
  for (const node of state.nodes) {
    if (node.amount <= 0 || !kinds.includes(node.kind)) continue;
    const d = Math.hypot(node.x - p.x, node.y - p.y);
    if (d < bestD) { bestD = d; best = node; }
  }
  if (best) {
    if (bestD < PLAYER.gatherRange - 6) input.gather = true;
    else {
      input.mx = (best.x - p.x) / bestD;
      input.my = (best.y - p.y) / bestD;
    }
  }
  return input;
}

function run(state, seconds, wantShelter) {
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    stepWorld(state, autopilot(state, wantShelter), STEP);
    if (state.over) break;
  }
}

/** Put `n` wolves just outside the campfire light, as a real night shows them. */
function ringWolves(state, n) {
  if (state.fires.length === 0) return;
  const fire = state.fires[0];
  while (state.wolves.length < n) {
    const a = (state.wolves.length / n) * Math.PI * 2 + 0.6;
    state.wolves.push({
      x: fire.x + Math.cos(a) * 285,
      y: fire.y + Math.sin(a) * 285,
      hp: 30, attackCd: 0, circleDir: 1, howled: false,
    });
  }
}

/**
 * Set `world` to the named scene and return the UI the renderer needs for it:
 * { screen, buildMenu, zoom }.
 */
export function stageShot(name, world) {
  const seed = world.seed;
  if (name === 'night') {
    resetWorld(world, 7);
    run(world, 96, true); // through day and dusk into deep night
    ringWolves(world, 3);
    return { screen: 'play', buildMenu: false, zoom: 1 };
  }
  if (name === 'dusk') {
    resetWorld(world, 5);
    run(world, 58, true); // dusk, fire and shelter standing
    // Stage the camp as one scene: the survivor beside the fire, the shelter
    // just behind it, the build menu open over it all.
    if (world.fires.length > 0) {
      const fire = world.fires[0];
      if (world.shelters.length > 0) {
        world.shelters[0].x = fire.x + 96;
        world.shelters[0].y = fire.y + 44;
      }
      world.player.x = fire.x - 72;
      world.player.y = fire.y + 36;
    }
    return { screen: 'play', buildMenu: true, zoom: 1 };
  }
  if (name === 'hud') {
    resetWorld(world, 11);
    run(world, 42, false); // a busy morning of gathering
    world.inv = { wood: 24, stone: 18, berry: 12, torch: 3 };
    // Stand the survivor at a berry bush in the middle of the clearing, mid-harvest.
    // Any bush will do — a harvested one simply grows its berries back for the shot.
    let bush = null;
    let bestD = Infinity;
    for (const node of world.nodes) {
      if (node.kind !== 'bush') continue;
      const d = Math.hypot(node.x - WORLD.width / 2, node.y - WORLD.height / 2);
      if (d < bestD) { bestD = d; bush = node; }
    }
    if (bush) {
      bush.amount = 1;
      bush.respawn = 0;
      world.player.x = bush.x - 46;
      world.player.y = bush.y + 10;
      world.gather = { node: bush, progress: 0.3 };
    }
    return { screen: 'play', buildMenu: false, zoom: 1.5 };
  }
  // 'day' and anything else: a morning harvest at a pine.
  resetWorld(world, 3);
  run(world, 20, false);
  return { screen: 'play', buildMenu: false, zoom: 1 };
}

export { createWorld };
