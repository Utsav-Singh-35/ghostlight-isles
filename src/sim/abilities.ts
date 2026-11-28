/** Captain's powers: one active power a captain takes into battle and uses with X. */
import type { Profile } from './profile';

export type AbilityId = 'deadMansCall' | 'wisp' | 'blackSpot';
export const ABILITY_IDS: readonly AbilityId[] = ['deadMansCall', 'wisp', 'blackSpot'];

export const ABILITY_NAMES: Readonly<Record<AbilityId, string>> = {
  deadMansCall: "Dead Man's Call",
  wisp: "Will-o'-Wisp",
  blackSpot: 'Black Spot',
};

/** What each power does, in plain words for the base panel and the battle HUD. */
export const ABILITY_TEXT: Readonly<Record<AbilityId, string>> = {
  deadMansCall: 'Your fallen troops rise as ghosts and fight on for 12 seconds.',
  wisp: 'A false light out at sea: towers and ghost ships aim at it instead of you for 7 seconds.',
  blackSpot: 'Marks your locked target (or the nearest enemy) to take double damage for 10 seconds.',
};

export function isAbility(a: unknown): a is AbilityId {
  return typeof a === 'string' && (ABILITY_IDS as readonly string[]).includes(a);
}

/** The power a captain has chosen. Captains saved before powers have the Black Spot. */
export function abilityOf(profile: Pick<Profile, 'ability'>): AbilityId {
  return isAbility(profile.ability) ? profile.ability : 'blackSpot';
}
