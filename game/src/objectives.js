// Emberfall: the objectives panel. One goal at a time, picked from what the
// survivor still needs, so a new player always knows the next thing to do.
import { COSTS } from './config.js';
import { phaseOf, canAfford, PHASE_NIGHT } from './world.js';

/**
 * The current goal: { title, detail, done, total } — `done`/`total` are the
 * progress numbers the HUD draws as a bar.
 */
export function objectiveOf(state) {
  const inv = state.inv;
  const phase = phaseOf(state);
  if (state.fires.length === 0) {
    const wood = Math.min(inv.wood, COSTS.fire.wood);
    const stone = Math.min(inv.stone, COSTS.fire.stone);
    return {
      title: 'Build a campfire before dark',
      detail: `Gather ${COSTS.fire.wood} wood and ${COSTS.fire.stone} stone, then press B`,
      done: wood + stone,
      total: COSTS.fire.wood + COSTS.fire.stone,
    };
  }
  if (state.shelters.length === 0) {
    return {
      title: 'Raise a shelter by the fire',
      detail: `Gather ${COSTS.shelter.wood} wood, then press B`,
      done: Math.min(inv.wood, COSTS.shelter.wood),
      total: COSTS.shelter.wood,
    };
  }
  if (!state.axeUpgraded && canAfford(state, COSTS.axe)) {
    return {
      title: 'Upgrade to a stone axe',
      detail: 'Press B, then 5 — harder swings, faster gathering',
      done: 0,
      total: 1,
    };
  }
  if (phase !== PHASE_NIGHT) {
    return {
      title: 'Stock up for the night',
      detail: 'Gather berries and fish — eat with F when hunger falls',
      done: Math.min(inv.berry + inv.fish, 8),
      total: 8,
    };
  }
  if (state.bears.length > 0) {
    return {
      title: `Survive night ${state.nights + 1} — the bear is here`,
      detail: 'A bear lumbers through the firelight — kite it, swing when it closes in.',
      done: state.bearBeaten,
      total: Math.max(state.bearBeaten + 1, 1),
    };
  }
  return {
    title: `Survive night ${state.nights + 1} — hold the firelight`,
    detail: 'Wolves will not cross the light. Swing your axe if one gets close.',
    done: state.wolvesBeaten,
    total: Math.max(state.wolvesBeaten + 1, 3),
  };
}
