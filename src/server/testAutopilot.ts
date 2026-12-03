import { DEFAULT_INPUT, FLAG, createBattle, recordInput, stepBattle, type BattleSetup, type BattleState, type InputEvent } from '../sim/battle';
import { angleDelta, clamp } from '../sim/math';
import { collisionRadius } from '../sim/world';
import { farReach, hullDiscs } from '../sim/shape';

/**
 * A scripted captain for tests: circles the island 14 m outside its shore (its hills' shore on a shaped island) with the island to
 * port, firing both broadsides, and retreats from tick `retreatAfter` on (an assault only). Returns the recorded inputs and the final state.
 */
export function autopilot(setup: BattleSetup, flags = FLAG.port | FLAG.starboard, retreatAfter = Infinity): { inputs: InputEvent[]; state: BattleState } {
  let state = createBattle(setup);
  const ring = collisionRadius(state.arena.islands[0]!) + 14;
  // Round a shaped island, the ring follows its hills (island-shapes).
  const shape = state.setup.island.shape;
  const hull = shape ? hullDiscs(state.setup.island.radius, shape) : null;
  const inputs: InputEvent[] = [];
  let last = DEFAULT_INPUT;
  while (!state.result) {
    const { x, z, heading } = state.player.ship;
    const error = Math.hypot(x, z) - (hull ? farReach(hull, Math.atan2(x, z)) + 14 : ring);
    const desired = Math.atan2(x, z) - (Math.PI / 2 + clamp(error * 0.03, -0.6, 0.9));
    // Round the rudder so input changes stay few, like a player's keys.
    const rudder = Math.round(clamp(-angleDelta(heading, desired) * 2.5, -1, 1));
    const input = { rudder, sailLevel: 1, flags: state.tick >= retreatAfter ? flags | FLAG.retreat : flags };
    last = recordInput(inputs, last, state.tick + 1, input);
    state = stepBattle(state, input);
  }
  return { inputs, state };
}
