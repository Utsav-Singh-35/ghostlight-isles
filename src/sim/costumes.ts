/** Ship costumes: sails, figurehead, paint and lantern. Looks only; unlocked by playing. */
import { COSTUMES } from './balance';
import type { CommandResult } from './base';
import type { Costume, Profile } from './profile';

export type CostumeSlot = keyof typeof COSTUMES;
export const COSTUME_SLOTS: readonly CostumeSlot[] = ['sail', 'figurehead', 'paint', 'lantern'];
export const COSTUME_SLOT_NAMES: Readonly<Record<CostumeSlot, string>> = { sail: 'Sails', figurehead: 'Figurehead', paint: 'Hull paint', lantern: 'Lanterns' };

export const DEFAULT_COSTUME: Costume = { sail: 'canvas', figurehead: 'none', paint: 'oak', lantern: 'amber' };

type Option = (typeof COSTUMES)[CostumeSlot][number];

/** What each stat counts, for the unlock hints. */
const STAT_WORDS: Readonly<Record<string, string>> = {
  captures: 'capture',
  raidsWon: 'raid won',
  ghostShipsSunk: 'ghost ship sunk',
  krakenSlain: 'kraken driven off',
  visitsAnswered: 'trick-or-treater answered',
  treasuresDug: 'treasure dug up',
  ghostRaidsRepelled: 'ghost siege held',
  driftersBoarded: 'drifter boarded',
  bountiesClaimed: 'bounty claimed',
};

export function isCostumeSlot(s: unknown): s is CostumeSlot {
  return typeof s === 'string' && (COSTUME_SLOTS as readonly string[]).includes(s);
}

/** A stat's count, 0 when missing. */
export function statCount(profile: Pick<Profile, 'stats'>, stat: string): number {
  const n = (profile.stats as unknown as Record<string, number | undefined>)[stat];
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
}

/** Every option for a slot, with whether it is unlocked and, if not, what unlocks it. */
export function costumeOptions(profile: Pick<Profile, 'stats'>, slot: CostumeSlot): Array<{ id: string; name: string; unlocked: boolean; hint: string }> {
  return (COSTUMES[slot] as readonly Option[]).map((o) => {
    const need = 'stat' in o ? o : null;
    const unlocked = !need || statCount(profile, need.stat) >= need.count;
    const words = need ? STAT_WORDS[need.stat] ?? need.stat : '';
    const hint = need ? `Unlocks after ${need.count} ${words}${need.count === 1 ? '' : words.endsWith('s') ? '' : 's'}` : '';
    return { id: o.id, name: o.name, unlocked, hint };
  });
}

export function isUnlocked(profile: Pick<Profile, 'stats'>, slot: CostumeSlot, id: string): boolean {
  return costumeOptions(profile, slot).some((o) => o.id === id && o.unlocked);
}

/** The ship's look; anything unknown or locked shows as the default. */
export function costumeOf(profile: Pick<Profile, 'costume' | 'stats'>): Costume {
  const c = profile.costume;
  const pick = (slot: CostumeSlot) => {
    const id = c?.[slot];
    return typeof id === 'string' && isUnlocked(profile, slot, id) ? id : DEFAULT_COSTUME[slot];
  };
  return { sail: pick('sail'), figurehead: pick('figurehead'), paint: pick('paint'), lantern: pick('lantern') };
}

/** Changes one part of the ship's look. Free, but only to an unlocked option. */
export function setCostume(profile: Profile, slot: unknown, id: unknown): CommandResult {
  if (!isCostumeSlot(slot)) return { ok: false, reason: 'There is no such part of the ship.' };
  const option = costumeOptions(profile, slot).find((o) => o.id === id);
  if (!option) return { ok: false, reason: 'There is no such costume.' };
  if (!option.unlocked) return { ok: false, reason: `${option.name}: ${option.hint.toLowerCase()}.` };
  return { ok: true, profile: { ...profile, costume: { ...costumeOf(profile), [slot]: option.id } } };
}
