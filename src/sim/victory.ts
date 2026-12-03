/**
 * Who won a battle, and who celebrates (victory spec). Pure: it reads a finished battle and
 * changes nothing, so every battle replays as before.
 */
import type { BattleResult, BattleSetup, BattleState } from './battle';
import type { TroopSide } from './troops';

/**
 * True when the result card calls the battle a win: the kraken or a fog ambush when every enemy is
 * sunk; any other siege (and a trick-or-treat raid) when the keep still stands; a capture when the
 * fort's keep falls; a raid with at least one star.
 */
export function battleWon(setup: Pick<BattleSetup, 'mode' | 'island' | 'kraken'>, result: Pick<BattleResult, 'reason' | 'keepDestroyed' | 'stars'>): boolean {
  if (setup.mode === 'ambush' || (setup.mode === 'siege' && setup.kraken)) return result.reason === 'repelled';
  if (setup.mode === 'siege') return !result.keepDestroyed;
  return setup.island.living ? result.stars > 0 : result.keepDestroyed;
}

/** The captain's side: the party in an assault; in a siege everyone but the ghosts. */
export function winningSides(mode: BattleSetup['mode']): readonly TroopSide[] {
  return mode === 'siege' ? ['player', 'island'] : ['player'];
}

/** The ids of the troops who celebrate, in id order: the living winners of a won battle, or none. */
export function celebrants(state: Pick<BattleState, 'setup' | 'result' | 'troops'>): number[] {
  if (!state.result || !battleWon(state.setup, state.result)) return [];
  const sides = winningSides(state.setup.mode);
  return state.troops
    .filter((t) => sides.includes(t.side) && !t.dead && t.hp > 0)
    .map((t) => t.id)
    .sort((a, b) => a - b);
}
