// Emberfall: the world and its rules. No drawing here, no input here — just the
// state of the clearing and one pure step function the loop and the screenshot
// autopilot both drive.
import {
  WORLD, DAY_LENGTH, DAY_END, DUSK_END, PLAYER, COSTS, YIELDS,
  FIRE_LIGHT, FIRE_WARMTH, TORCH_LIGHT, TORCH_TIME, WOLF, ALPHA, STAMINA,
  POND, FISH_TIME, FISH_FOOD, TRAP_DAMAGE, TRAP_RADIUS, LANTERN_LIGHT,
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
  return state.nights * 100 + state.gathered * 2 + state.built * 25
    + state.wolvesBeaten * 15 + state.alphaBeaten * ALPHA.score;
}

/** A floating "+15" that rises and fades above the world. */
export function pushFloater(state, x, y, text, col) {
  state.floaters.push({ x, y, text, col: col || '#ffd94d', ttl: 1.6 });
  if (state.floaters.length > 8) state.floaters.shift();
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
      hp: PLAYER.maxHp, hunger: PLAYER.maxHunger, stamina: STAMINA.max,
      moving: false, sprinting: false, swing: 0, hurt: 0, torchTime: 0,
    },
    inv: { wood: 0, stone: 0, berry: 2, torch: 1, fish: 0 },
    nodes: [
      ...scatterNodes(rng, KIND_TREE, NODE_COUNTS.tree),
      ...scatterNodes(rng, KIND_ROCK, NODE_COUNTS.rock),
      ...scatterNodes(rng, KIND_BUSH, NODE_COUNTS.bush),
    ],
    fires: [],
    shelters: [],
    traps: [],
    lanterns: [],
    wolves: [],
    floaters: [],
    shake: 0,
    gathered: 0,
    built: 0,
    wolvesBeaten: 0,
    alphaBeaten: 0,
    alphaSpawned: false,
    spawnTimer: 4,
    gather: { node: null, progress: 0 },
    fishing: { progress: 0 },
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

function spawnWolf(state, alpha) {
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
  const stats = alpha ? ALPHA : WOLF;
  state.wolves.push({
    x, y, hp: stats.hp, attackCd: 0, circleDir: rng() < 0.5 ? 1 : -1,
    howled: false, alpha: !!alpha, speed: stats.speed, damage: stats.damage,
    attackRange: stats.attackRange, attackCooldown: stats.attackCooldown,
    phase: rng() * Math.PI * 2,
  });
}

/** Distance to the nearest lantern light. */
export function nearestLantern(state, x, y) {
  let bestD = Infinity;
  for (const l of state.lanterns) {
    const d = Math.hypot(l.x - x, l.y - y);
    if (d < bestD) bestD = d;
  }
  return bestD;
}

/** Is this point on the pond's shore, close enough to fish? */
export function nearPond(x, y) {
  const dx = (x - POND.x) / (POND.rx + 46);
  const dy = (y - POND.y) / (POND.ry + 46);
  return dx * dx + dy * dy <= 1 && dx * dx + dy * dy > 0.55;
}

/**
 * Advance the world by `dt` seconds. `input` is { mx, my, gather, eat, attack,
 * torch, build, sprint } where mx/my are a -1..1 movement wish, sprint holds
 * Shift for a burst of speed, and build is 'fire', 'shelter', 'trap',
 * 'lantern' or null. Returns a bitmask of events (EVENT_OVER when the run ends).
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
    state.alphaSpawned = false;
    pushMessage(state, `Dawn of day ${state.nights + 1} — you survived the night.`);
    pushFloater(state, p.x, p.y - 40, `+${100}  Night survived!`, '#ffd94d');
  }
  if (phase === PHASE_DUSK && before < DUSK_END && cycleOf(state) >= DUSK_END) {
    pushMessage(state, 'Night falls — the wolves are coming.');
  }

  // --- movement: Shift sprints while stamina lasts ---
  const len = Math.hypot(input.mx || 0, input.my || 0);
  p.moving = len > 0.01;
  p.sprinting = p.moving && input.sprint && p.stamina > 1;
  if (p.sprinting) p.stamina = Math.max(0, p.stamina - STAMINA.drain * dt);
  else p.stamina = Math.min(STAMINA.max, p.stamina + STAMINA.regen * dt);
  if (p.moving) {
    const nx = (input.mx || 0) / len;
    const ny = (input.my || 0) / len;
    const speed = PLAYER.speed * (p.sprinting ? STAMINA.sprintMult : 1);
    p.x = Math.min(WORLD.width - 24, Math.max(24, p.x + nx * speed * dt));
    p.y = Math.min(WORLD.height - 24, Math.max(24, p.y + ny * speed * dt));
    if (Math.abs(nx) > 0.2) p.facing = nx > 0 ? 1 : -1;
  }
  p.swing = Math.max(0, p.swing - dt);
  p.hurt = Math.max(0, p.hurt - dt);
  state.attackCooldown = Math.max(0, state.attackCooldown - dt);
  if (p.torchTime > 0) p.torchTime -= dt;
  state.shake = Math.max(0, state.shake - dt * 1.8);
  for (const f of state.floaters) { f.ttl -= dt; f.y -= 22 * dt; }
  state.floaters = state.floaters.filter((f) => f.ttl > 0);

  // --- hunger and warmth ---
  const nearFire = nearestFire(state, p.x, p.y) < FIRE_WARMTH;
  const inShelter = nearestShelter(state, p.x, p.y) < 70;
  p.hunger = Math.max(0, p.hunger - (nearFire ? HUNGER_DRAIN_FIRE : HUNGER_DRAIN) * dt);
  if (p.hunger <= 0) p.hp -= STARVE_DAMAGE * dt;
  if (phase === PHASE_NIGHT && nearFire) p.hp = Math.min(PLAYER.maxHp, p.hp + 1.5 * dt);
  if (phase === PHASE_NIGHT && inShelter) p.hp = Math.min(PLAYER.maxHp, p.hp + 3 * dt);

  // --- eat: a berry first, a caught fish if the berries are gone ---
  if (input.eat && p.hunger < PLAYER.maxHunger) {
    if (state.inv.berry > 0) {
      state.inv.berry -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + BERRY_FOOD);
      p.hp = Math.min(PLAYER.maxHp, p.hp + BERRY_HEAL);
      pushMessage(state, 'Ate a berry — hunger restored.');
    } else if (state.inv.fish > 0) {
      state.inv.fish -= 1;
      p.hunger = Math.min(PLAYER.maxHunger, p.hunger + FISH_FOOD);
      p.hp = Math.min(PLAYER.maxHp, p.hp + 8);
      pushMessage(state, 'Ate a grilled fish — a full meal.');
    }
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
    pushFloater(state, p.x, p.y - 40, 'Campfire built!', '#ffb02e');
  }
  if (input.build === 'shelter' && canAfford(state, COSTS.shelter)) {
    payCost(state, COSTS.shelter);
    state.shelters.push({ x: p.x + p.facing * 60, y: p.y + 30 });
    state.built += 1;
    pushMessage(state, 'Shelter built — rest in it at night to heal.');
    pushFloater(state, p.x, p.y - 40, 'Shelter built!', '#ffd94d');
  }
  if (input.build === 'trap' && canAfford(state, COSTS.trap)) {
    payCost(state, COSTS.trap);
    state.traps.push({ x: p.x + p.facing * 52, y: p.y + 30, armed: true });
    state.built += 1;
    pushMessage(state, 'Spike trap set — a wolf that steps on it will regret it.');
  }
  if (input.build === 'lantern' && canAfford(state, COSTS.lantern)) {
    payCost(state, COSTS.lantern);
    state.lanterns.push({ x: p.x + p.facing * 52, y: p.y + 30 });
    state.built += 1;
    pushMessage(state, 'Lantern hung — its light never goes out.');
    pushFloater(state, p.x, p.y - 40, 'Lantern hung!', '#9fd8ff');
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
      pushFloater(state, near.node.x, near.node.y - 40, `+${Object.values(gain)[0]} ${label}`, '#b8e986');
      near.node.amount = 0;
      near.node.respawn = NODE_RESPAWN;
      state.gather = { node: null, progress: 0 };
    }
  } else {
    state.gather = { node: null, progress: 0 };
    // --- fishing: hold E on the pond's shore and a catch fills up ---
    if (input.gather && nearPond(p.x, p.y)) {
      state.fishing.progress += dt;
      if (state.fishing.progress >= FISH_TIME) {
        state.fishing.progress = 0;
        state.inv.fish += 1;
        state.gathered += 1;
        pushMessage(state, 'Caught a fish! Eat it with F when hungry.');
        pushFloater(state, p.x, p.y - 40, '+1 Fish', '#9fd8ff');
      }
    } else {
      state.fishing.progress = 0;
    }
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

  // --- wolves: spawn at night, more and faster each night; from the second
  // night on, the first wolf of the night is the alpha — bigger, harder, and
  // worth a bonus when driven off. ---
  if (phase === PHASE_NIGHT) {
    state.spawnTimer -= dt;
    const maxWolves = Math.min(3 + state.nights, 8);
    if (state.spawnTimer <= 0 && state.wolves.length < maxWolves) {
      const alpha = !state.alphaSpawned && state.nights >= 1;
      spawnWolf(state, alpha);
      if (alpha) {
        state.alphaSpawned = true;
        pushMessage(state, 'The ALPHA wolf hunts tonight — bigger, faster, meaner.');
      }
      state.spawnTimer = Math.max(5, 9 - state.nights);
    }
  }
  for (let i = state.wolves.length - 1; i >= 0; i -= 1) {
    const wolf = state.wolves[i];
    if (wolf.hp <= 0) {
      state.wolves.splice(i, 1);
      if (wolf.alpha) {
        state.alphaBeaten += 1;
        pushMessage(state, 'The alpha is driven off! +45');
        pushFloater(state, wolf.x, wolf.y - 30, `+${15 + ALPHA.score}  Alpha driven off!`, '#ff9a5c');
      } else {
        state.wolvesBeaten += 1;
        pushMessage(state, 'Wolf driven off.');
        pushFloater(state, wolf.x, wolf.y - 30, '+15  Wolf driven off!', '#ffd94d');
      }
      continue;
    }
    wolf.attackCd = Math.max(0, wolf.attackCd - dt);
    const dFire = nearestFire(state, wolf.x, wolf.y);
    const dLantern = nearestLantern(state, wolf.x, wolf.y);
    const dPlayer = Math.hypot(wolf.x - p.x, wolf.y - p.y);
    const torchLit = p.torchTime > 0 && dPlayer < TORCH_LIGHT;
    // A spike trap springs when a wolf steps on it — one wolf, one trap.
    for (let t = state.traps.length - 1; t >= 0; t -= 1) {
      const trap = state.traps[t];
      if (trap.armed && Math.hypot(wolf.x - trap.x, wolf.y - trap.y) < TRAP_RADIUS) {
        trap.armed = false;
        state.traps.splice(t, 1);
        wolf.hp -= TRAP_DAMAGE;
        const kd = Math.hypot(wolf.x - trap.x, wolf.y - trap.y) || 1;
        wolf.x += ((wolf.x - trap.x) / kd) * 60;
        wolf.y += ((wolf.y - trap.y) / kd) * 60;
        pushFloater(state, trap.x, trap.y - 26, `-${TRAP_DAMAGE}  Trap!`, '#ff7a6b');
        pushMessage(state, 'A spike trap springs — the wolf yelps and reels back.');
        break;
      }
    }
    if (dFire < FIRE_LIGHT * 0.92 || dLantern < LANTERN_LIGHT * 0.92 || torchLit) {
      // Circle the edge of the light, waiting — never step into it.
      const cx = dFire < FIRE_LIGHT && state.fires.length > 0 ? state.fires[0].x
        : dLantern < LANTERN_LIGHT && state.lanterns.length > 0 ? state.lanterns[0].x : p.x;
      const cy = dFire < FIRE_LIGHT && state.fires.length > 0 ? state.fires[0].y
        : dLantern < LANTERN_LIGHT && state.lanterns.length > 0 ? state.lanterns[0].y : p.y;
      const ang = Math.atan2(wolf.y - cy, wolf.x - cx) + wolf.circleDir * dt * 0.9;
      const r = dFire < FIRE_LIGHT ? FIRE_LIGHT * 0.98
        : dLantern < LANTERN_LIGHT ? LANTERN_LIGHT * 0.98 : TORCH_LIGHT * 0.98;
      wolf.x = cx + Math.cos(ang) * r;
      wolf.y = cy + Math.sin(ang) * r;
    } else {
      const dx = (p.x - wolf.x) / (dPlayer || 1);
      const dy = (p.y - wolf.y) / (dPlayer || 1);
      wolf.x += dx * wolf.speed * dt;
      wolf.y += dy * wolf.speed * dt;
    }
    if (dPlayer < wolf.attackRange && wolf.attackCd <= 0) {
      wolf.attackCd = wolf.attackCooldown;
      p.hp -= wolf.damage;
      p.hurt = 0.4;
      state.shake = 0.5;
      pushMessage(state, wolf.alpha ? 'The alpha bites hard!' : 'A wolf bit you!');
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
