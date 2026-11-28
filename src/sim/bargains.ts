/**
 * Blood Moon bargains: when the fleet is sighted, a captain may strike one bargain for that
 * Blood Moon. Each trades a risk for a gain, and the server applies it to the siege.
 */
import { BARGAINS, BLOOD_MOON } from './balance';
import type { BattleModifiers } from './battle';
import { bloodMoonAt, fleetCanSail, moonEndsAt, moonIsUp } from './bloodMoon';
import { spend } from './economy';
import type { Profile } from './profile';

export type BargainId = keyof typeof BARGAINS;
export const BARGAIN_IDS: readonly BargainId[] = ['plunder', 'gunpowder', 'veil'];

export const BARGAIN_NAMES: Readonly<Record<BargainId, string>> = {
  plunder: "The Drowned King's Plunder",
  gunpowder: 'Dry Powder',
  veil: 'The Veil',
};

/** What each bargain does, in plain words, with its numbers. */
export const BARGAIN_TEXT: Readonly<Record<BargainId, string>> = {
  plunder: `Double loot from every ghost ship, but their shots hit ${BARGAINS.plunder.ghostDamage} times as hard.`,
  gunpowder: `Your towers reload ${Math.round((1 - BARGAINS.gunpowder.towerReload) * 100)}% faster this siege. Costs ${Math.round(BARGAINS.gunpowder.goldShare * 100)}% of your gold now.`,
  veil: `The fleet passes Last Light by. Your next capture or raid starts with ${Math.round(BARGAINS.veil.startHull * 100)}% of your hull.`,
};

export function isBargain(b: unknown): b is BargainId {
  return typeof b === 'string' && (BARGAIN_IDS as readonly string[]).includes(b);
}

/** Names the Blood Moon a captain is under: a summoned one, or the shared one by its index. */
export function moonKey(profile: Pick<Profile, 'summonedUntil'>, now: number): string {
  return profile.summonedUntil > now ? `s${profile.summonedUntil}` : `m${bloodMoonAt(now).index}`;
}

/** The bargain struck for the Blood Moon that is up now, if any. */
export function bargainFor(profile: Pick<Profile, 'bargain' | 'summonedUntil'>, now: number): BargainId | null {
  const b = profile.bargain;
  return b && isBargain(b.choice) && b.moon === moonKey(profile, now) ? b.choice : null;
}

export type BargainResult = { readonly ok: true; readonly profile: Profile; readonly paid: number } | { readonly ok: false; readonly reason: string };

/** Strikes a bargain for this Blood Moon: only while the fleet may still sail, and only once. */
export function strikeBargain(profile: Profile, choice: unknown, now: number): BargainResult {
  if (!isBargain(choice)) return { ok: false, reason: 'There is no such bargain.' };
  if (!moonIsUp(profile, now) || !fleetCanSail(profile, now)) return { ok: false, reason: 'Bargains are struck while the ghost fleet is on its way.' };
  if (bargainFor(profile, now)) return { ok: false, reason: 'You have already struck a bargain this Blood Moon.' };
  let next: Profile = { ...profile, bargain: { moon: moonKey(profile, now), choice } };
  let paid = 0;
  if (choice === 'gunpowder') {
    paid = Math.floor((profile.resources.gold + profile.resources.cursedGold) * BARGAINS.gunpowder.goldShare);
    next = { ...next, resources: spend(profile.resources, { gold: paid, ectoplasm: 0 }) ?? profile.resources };
  } else if (choice === 'veil') {
    // The fleet passes by: no siege this Blood Moon, and a curse on the next attack.
    const ends = Math.max(moonEndsAt(profile, now), now + BLOOD_MOON.restMinutes * 60_000);
    next = { ...next, summonedUntil: profile.summonedUntil > now ? now : profile.summonedUntil, ghostRestUntil: Math.max(profile.ghostRestUntil, ends), cursed: (profile.cursed ?? 0) + BARGAINS.veil.cursedBattles };
  }
  return { ok: true, profile: next, paid };
}

/** What a bargain changes in the siege it was struck for. */
export function siegeModifiers(choice: BargainId | null): BattleModifiers | undefined {
  if (choice === 'plunder') return { ghostDamage: BARGAINS.plunder.ghostDamage };
  if (choice === 'gunpowder') return { towerReload: BARGAINS.gunpowder.towerReload };
  return undefined;
}

/** How many times the siege's loot is multiplied. */
export function lootMultiplier(choice: BargainId | null): number {
  return choice === 'plunder' ? BARGAINS.plunder.loot : 1;
}

/** A cursed captain's next capture or raid starts short of its hull. */
export function curseModifiers(profile: Pick<Profile, 'cursed'>): BattleModifiers | undefined {
  return (profile.cursed ?? 0) > 0 ? { startHull: BARGAINS.veil.startHull } : undefined;
}

/** Uses up one cursed battle. */
export function liftCurse(profile: Profile): Profile {
  const left = profile.cursed ?? 0;
  return left > 0 ? { ...profile, cursed: left - 1 } : profile;
}
