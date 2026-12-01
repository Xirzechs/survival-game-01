// Emberfall: Survive the Long Night — tuning constants. One place for every number
// the rules use, so balancing never means hunting through the simulation.
export const WORLD = { width: 2600, height: 1800 };
export const VIEW = { width: 1280, height: 720 };

export const DAY_LENGTH = 120; // seconds in one full day/night cycle
export const DAY_END = 0.42; // fraction of the cycle that is bright day
export const DUSK_END = 0.55; // fraction where dusk ends and night begins

export const PLAYER = {
  speed: 195,
  radius: 16,
  maxHp: 100,
  maxHunger: 100,
  gatherRange: 62,
  gatherTime: 0.55, // seconds of holding E at a node to collect it
  attackRange: 84,
  attackDamage: 25,
  attackCooldown: 0.45,
};

export const COSTS = {
  fire: { wood: 5, stone: 3 },
  shelter: { wood: 8 },
  torch: { wood: 1 },
  trap: { wood: 3, stone: 1 },
  lantern: { wood: 2, stone: 2 },
  axe: { wood: 2, stone: 2 },
};

export const AXE_DAMAGE = 40; // a stone axe swings harder than the starting hatchet
export const AXE_GATHER_TIME = 0.4; // and harvests faster, too

export const RAIN = {
  fireLightMult: 0.85, // rain shrinks the fire's safe light
  wolfSpeedMult: 0.9, // and slows the wolves in the mud
};

export const YIELDS = {
  tree: { wood: 3 },
  rock: { stone: 2 },
  bush: { berry: 4 },
};

export const FIRE_LIGHT = 265; // wolves will not cross inside this radius
export const FIRE_WARMTH = 130; // standing this close to a fire heals at night
export const TORCH_LIGHT = 155;
export const TORCH_TIME = 30; // seconds one lit torch burns
export const LANTERN_LIGHT = 205; // a hung lantern's safe radius, forever
export const TRAP_DAMAGE = 35; // what a spike trap deals to one wolf
export const TRAP_RADIUS = 30; // how close a wolf must step to spring it

export const WOLF = {
  speed: 128,
  damage: 10,
  hp: 30,
  attackRange: 30,
  attackCooldown: 1.0,
};

export const ALPHA = {
  speed: 142,
  damage: 16,
  hp: 90,
  attackRange: 34,
  attackCooldown: 0.9,
  score: 45, // bonus points for driving off the alpha
};

export const BEAR = {
  speed: 85,
  damage: 22,
  hp: 150,
  attackRange: 36,
  attackCooldown: 1.4,
  score: 80, // bonus points for driving off the bear
};

export const STAMINA = {
  max: 100,
  sprintMult: 1.55, // how much faster sprinting is
  drain: 22, // per second while sprinting
  regen: 12, // per second while not sprinting
};

export const POND = { x: 2050, y: 1380, rx: 190, ry: 120 }; // the fishing pond
export const FISH_TIME = 2.2; // seconds of holding E at the pond to catch one
export const FISH_FOOD = 40; // hunger restored by eating a caught fish

export const HUNGER_DRAIN = 0.3; // hunger points lost per second
export const HUNGER_DRAIN_FIRE = 0.2; // slower while warm by a fire
export const STARVE_DAMAGE = 2; // hp lost per second at zero hunger
export const BERRY_FOOD = 30; // hunger restored by eating one berry
export const BERRY_HEAL = 5;

export const NODE_COUNTS = { tree: 26, rock: 16, bush: 14 };
export const NODE_RESPAWN = 45; // seconds before a harvested node grows back
