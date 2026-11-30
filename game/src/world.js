// Emberfall: the world and its rules. No drawing here, no input here — just the
// state of the clearing and one pure step function the loop and the screenshot
// autopilot both drive.
import {
  WORLD, DAY_LENGTH, DAY_END, DUSK_END, PLAYER, COSTS, YIELDS,
  FIRE_LIGHT, FIRE_WARMTH, TORCH_LIGHT, TORCH_TIME, WOLF,
  HUNGER_DRAIN, HUNGER_DRAIN_FIRE, STARVE_DAMAGE, BERRY_FOOD, BERRY_HEAL,
  NODE_COUNTS, NODE_RESPAWN,
} from './config.js';
import { makeRng, range, int, pick } from './random.js';

export const EVENT_OVER = 1;
export const KIND_TREE = 'tree';
export const KIND_ROCK = 'rock';
export const KIND_BUSH = 'bush';

export const PHASE_DAY = 'day';
export const PHASE_DUSK = 'dusk';
export const PHASE_NIGHT = 'night';

/** Fraction of the day cycle elapsed, 0..1. */
export function cycleOf(state) {
  return (state.time % DAY_LENGTH) / DAY_LENGTH;
}

/** Which part of the day the clearing is in right now. */
export function phaseOf(state) {
  const c = cycleOf(state);
  if (c < DAY_END) return PHASE_DAY;
  if (c < DUSK_END) return PHASE_DUSK;
  return PHASE_NIGHT;
}

/** Nights the survivor has lived through. */
export function scoreOf(state) {
  return state.nights * 100 + state.gathered * 2 + state.built * 25 + state.wolvesBeaten * 15;
}

function scatterNodes(rng, kind, count) {
  const nodes = [];
  let guard = 0;
  while (nodes.length < count && guard < 4000) {
    guard += 1;
    const x = range(rng, 90, WORLD.width - 90);
    const y = range(rng, 90, WORLD.height - 90);
    const nearCentre = Math.hypot(x - WORLD.width / 2, y - WORLD.height / 2) < 150;
    const crowded = nodes.some((n) => Math.hypot(n.x - x, n.y - y) < 110);
    if (nearCentre || crowded) continue;
    nodes.push({ kind, x, y, amount: 1, respawn: 0, shake: 0, seed: rng() });
  }
  return nodes;
}

/** A fresh clearing for `seed`. */
export function createWorld(seed) {
  const rng = makeRng(seed);
  const state = {
    seed,
    time: 0,
    nights: 0,
    player: {
      x: WORLD.width / 2, y: WORLD.height / 2, facing: 1,
      hp: PLAYER.maxHp, hunger: PLAYER.maxHunger,
      moving: false, swing: 0, hurt: 0, torchTime: 0,
    },
    inv: { wood: 0, stone: 0, berry: 2, torch: 1 },
    nodes: [
      ...scatterNodes(rng, KIND_TREE, NODE_COUNTS.tree),
      ...scatterNodes(rng, KIND_ROCK, NODE_COUNTS.rock),
      ...scatterNodes(rng, KIND_BUSH, NODE_COUNTS.bush),
    ],
    fires: [],
    shelters: [],
    wolves: [],
    gathered: 0,
    built: 0,
    wolvesBeaten: 0,
    spawnTimer: 4,
    gather: { node: null, progress: 0 },
    attackCooldown: 0,
    messages: [],
    over: false,
    hadNight: false,
  };
  pushMessage(state, 'Day 1 — gather wood and stone before dark.');
  return state;
}

/** Put a world back to its first morning. */
export function resetWorld(state, seed) {
  const fresh = createWorld(seed);
  for (const key of Object.keys(fresh)) state[key] = fresh[key];
}

export function pushMessage(state, text) {
  state.messages.push({ text, ttl: 5 });
  if (state.messages.length > 3) state.messages.shift();
}

export function canAfford(state, cost) {
  return Object.entries(cost).every(([item, n]) => state.inv[item] >= n);
}

function payCost(state, cost) {
  for (const [item, n] of Object.entries(cost)) state.inv[item] -= n;
}

function nearestNode(state, kinds) {
  const p = state.player;
  let best = null;
  let bestD = Infinity;
  for (const node of state.nodes) {
    if (node.amount <= 0 || (kinds && !kinds.includes(node.kind))) continue;
    const d = Math.hypot(node.x - p.x, node.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = node;
    }
  }
  return best === null ? null : { node: best, dist: bestD };
}

export function nearestFire(state, x, y) {
  let bestD = Infinity;
  for (const fire of state.fires) {
    const d = Math.hypot(fire.x - x, fire.y - y);
    if (d < bestD) bestD = d;
  }
  return bestD;
}

function nearestShelter(state, x, y) {
  let bestD = Infinity;
  for (const s of state.shelters) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d < bestD) bestD = d;
  }
  return bestD;
}

function spawnWolf(state) {
  const rng = makeRng((state.seed * 7919 + state.wolves.length * 131 + Math.floor(state.time * 7)) >>> 0);
  const p = state.player;
  let x;
  let y;
  let guard = 0;
  do {
    const edge = int(rng, 0, 3);
    if (edge === 0) { x = range(rng, 60, WORLD.width - 60); y = 60; }
    else if (edge === 1) { x = range(rng, 60, WORLD.width - 60); y = WORLD.height - 60; }
    else if (edge === 2) { x = 60; y = range(rng, 60, WORLD.height - 60); }
    else { x = WORLD.width - 60; y = range(rng, 60, WORLD.height - 60); }
    guard += 1;
  } while (Math.hypot(x - p.x, y - p.y) < 520 && guard < 20);
  state.wolves.push({ x, y, hp: WOLF.hp, attackCd: 0, circleDir: rng() < 0.5 ? 1 : -1, howled: false });
}

/**
 * Advance the world by `dt` seconds. `input` is { mx, my, gather, eat, attack,
 * torch, build } where mx/my are a -1..1 movement wish and build is 'fire',
 * 'shelter' or null. Returns a bitmask of events (EVENT_OVER when the run ends).
 */
export function stepWorld(state, input, dt) {
  if (state.over) return 0;
  let events = 0;
  const p = state.player;
  const phase = phaseOf(state);
  if (phase === PHASE_NIGHT) state.hadNight = true;

  // --- clock: a survived night counts when the cycle turns over ---
  const before = cycleOf(state);
  state.time += dt;
  if (cycleOf(state) < before && state.hadNight) {
    state.nights += 1;
    state.hadNight = false;
    pushMessage(state, `Dawn of day ${state.nights + 1} — you survived the night.`);
  }
  if (phase === PHASE_DUSK && before < DUSK_END && cycleOf(state) >= DUSK_END) {
    pushMessage(state, 'Night falls — the wolves are coming.');
  }

  // --- movement ---
  const len = Math.hypot(input.mx || 0, input.my || 0);
  p.moving = len > 0.01;
  if (p.moving) {
    const nx = (input.mx || 0) / len;
    const ny = (input.my || 0) / len;
    p.x = Math.min(WORLD.width - 24, Math.max(24, p.x + nx * PLAYER.speed * dt));
    p.y = Math.min(WORLD.height - 24, Math.max(24, p.y + ny * PLAYER.speed * dt));
    if (Math.abs(nx) > 0.2) p.facing = nx > 0 ? 1 : -1;
  }
  p.swing = Math.max(0, p.swing - dt);
  p.hurt = Math.max(0, p.hurt - dt);
  state.attackCooldown = Math.max(0, state.attackCooldown - dt);
  if (p.torchTime > 0) p.torchTime -= dt;

  // --- hunger and warmth ---
  const nearFire = nearestFire(state, p.x, p.y) < FIRE_WARMTH;
  const inShelter = nearestShelter(state, p.x, p.y) < 70;
  p.hunger = Math.max(0, p.hunger - (nearFire ? HUNGER_DRAIN_FIRE : HUNGER_DRAIN) * dt);
  if (p.hunger <= 0) p.hp -= STARVE_DAMAGE * dt;
  if (phase === PHASE_NIGHT && nearFire) p.hp = Math.min(PLAYER.maxHp, p.hp + 1.5 * dt);
  if (phase === PHASE_NIGHT && inShelter) p.hp = Math.min(PLAYER.maxHp, p.hp + 3 * dt);

  // --- eat a berry ---
  if (input.eat && state.inv.berry > 0 && p.hunger < PLAYER.maxHunger) {
    state.inv.berry -= 1;
    p.hunger = Math.min(PLAYER.maxHunger, p.hunger + BERRY_FOOD);
    p.hp = Math.min(PLAYER.maxHp, p.hp + BERRY_HEAL);
    pushMessage(state, 'Ate a berry — hunger restored.');
  }

  // --- light a torch ---
  if (input.torch && state.inv.torch > 0 && p.torchTime <= 0) {
    state.inv.torch -= 1;
    p.torchTime = TORCH_TIME;
    pushMessage(state, 'Torch lit — its light holds the wolves back.');
  }

  // --- build ---
  if (input.build === 'fire' && canAfford(state, COSTS.fire)) {
    payCost(state, COSTS.fire);
    state.fires.push({ x: p.x + p.facing * 44, y: p.y + 26, fuel: 1 });
    state.built += 1;
    pushMessage(state, 'Campfire built — its light keeps wolves away.');
  }
  if (input.build === 'shelter' && canAfford(state, COSTS.shelter)) {
    payCost(state, COSTS.shelter);
    state.shelters.push({ x: p.x + p.facing * 60, y: p.y + 30 });
    state.built += 1;
    pushMessage(state, 'Shelter built — rest in it at night to heal.');
  }

  // --- gathering: hold E beside a node and the harvest fills up ---
  const near = nearestNode(state, null);
  if (input.gather && near && near.dist < PLAYER.gatherRange && near.node.amount > 0) {
    if (state.gather.node !== near.node) state.gather = { node: near.node, progress: 0 };
    state.gather.progress += dt;
    near.node.shake = 0.12;
    if (state.gather.progress >= PLAYER.gatherTime) {
      const gain = YIELDS[near.node.kind];
      for (const [item, n] of Object.entries(gain)) state.inv[item] += n;
      state.gathered += Object.values(gain).reduce((a, b) => a + b, 0);
      const label = near.node.kind === KIND_TREE ? 'wood' : near.node.kind === KIND_ROCK ? 'stone' : 'berries';
      pushMessage(state, `Gathered ${Object.values(gain)[0]} ${label}.`);
      near.node.amount = 0;
      near.node.respawn = NODE_RESPAWN;
      state.gather = { node: null, progress: 0 };
    }
  } else {
    state.gather = { node: null, progress: 0 };
  }
  for (const node of state.nodes) {
    node.shake = Math.max(0, node.shake - dt);
    if (node.amount <= 0) {
      node.respawn -= dt;
      if (node.respawn <= 0) node.amount = 1;
    }
  }

  // --- axe swing ---
  if (input.attack && state.attackCooldown <= 0) {
    state.attackCooldown = PLAYER.attackCooldown;
    p.swing = 0.22;
    for (const wolf of state.wolves) {
      const d = Math.hypot(wolf.x - p.x, wolf.y - p.y);
      if (d < PLAYER.attackRange) {
        wolf.hp -= PLAYER.attackDamage;
        wolf.x += ((wolf.x - p.x) / (d || 1)) * 46;
        wolf.y += ((wolf.y - p.y) / (d || 1)) * 46;
      }
    }
  }

  // --- wolves: spawn at night, hunt the survivor, fear the firelight ---
  if (phase === PHASE_NIGHT) {
    state.spawnTimer -= dt;
    const maxWolves = Math.min(2 + state.nights, 6);
    if (state.spawnTimer <= 0 && state.wolves.length < maxWolves) {
      spawnWolf(state);
      state.spawnTimer = 9;
    }
  }
  for (let i = state.wolves.length - 1; i >= 0; i -= 1) {
    const wolf = state.wolves[i];
    if (wolf.hp <= 0) {
      state.wolves.splice(i, 1);
      state.wolvesBeaten += 1;
      pushMessage(state, 'Wolf driven off.');
      continue;
    }
    wolf.attackCd = Math.max(0, wolf.attackCd - dt);
    const dFire = nearestFire(state, wolf.x, wolf.y);
    const dPlayer = Math.hypot(wolf.x - p.x, wolf.y - p.y);
    const torchLit = p.torchTime > 0 && dPlayer < TORCH_LIGHT;
    if (dFire < FIRE_LIGHT * 0.92 || torchLit) {
      // Circle the edge of the light, waiting — never step into it.
      const cx = state.fires.length > 0 && dFire < FIRE_LIGHT ? state.fires[0].x : p.x;
      const cy = state.fires.length > 0 && dFire < FIRE_LIGHT ? state.fires[0].y : p.y;
      const ang = Math.atan2(wolf.y - cy, wolf.x - cx) + wolf.circleDir * dt * 0.9;
      const r = (dFire < FIRE_LIGHT ? FIRE_LIGHT * 0.98 : TORCH_LIGHT * 0.98);
      wolf.x = cx + Math.cos(ang) * r;
      wolf.y = cy + Math.sin(ang) * r;
    } else {
      const dx = (p.x - wolf.x) / (dPlayer || 1);
      const dy = (p.y - wolf.y) / (dPlayer || 1);
      wolf.x += dx * WOLF.speed * dt;
      wolf.y += dy * WOLF.speed * dt;
    }
    if (dPlayer < WOLF.attackRange && wolf.attackCd <= 0) {
      wolf.attackCd = WOLF.attackCooldown;
      p.hp -= WOLF.damage;
      p.hurt = 0.4;
      pushMessage(state, 'A wolf bit you!');
    }
  }

  // --- messages fade ---
  for (const m of state.messages) m.ttl -= dt;
  state.messages = state.messages.filter((m) => m.ttl > 0);

  // --- the run ends when health does ---
  if (p.hp <= 0) {
    p.hp = 0;
    state.over = true;
    events |= EVENT_OVER;
  }
  return events;
}
