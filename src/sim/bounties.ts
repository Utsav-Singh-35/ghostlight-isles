/**
 * Bounties: three tasks a day, picked from a pool by the captain's id and the day. Progress is
 * a stat's count now minus its count when the day began; each bounty pays once.
 */
import { BOUNTIES } from './balance';
import type { CommandResult } from './base';
import { statCount } from './costumes';
import { capsFor, earn } from './economy';
import { bumpStat, type Profile } from './profile';
import { createRng, hashSeed } from './rng';

export type Bounty = (typeof BOUNTIES.pool)[number];

const DAY = 86_400_000;

export function bountyDay(now: number): number {
  return Math.floor(now / DAY);
}

/** Today's bounties for a captain. */
export function bountiesFor(profileId: string, day: number): Bounty[] {
  return createRng(hashSeed(`${profileId}:bounty:${day}`)).shuffle(BOUNTIES.pool).slice(0, BOUNTIES.perDay);
}

/** Starts a new day's board when the day has turned, counting from the stats as they stand. */
export function refreshBounties(profile: Profile, now: number): Profile {
  const day = bountyDay(now);
  if (profile.bounties?.day === day) return profile;
  const base: Record<string, number> = {};
  for (const b of bountiesFor(profile.id, day)) base[b.stat] = statCount(profile, b.stat);
  return { ...profile, bounties: { day, base, claimed: [] } };
}

export interface BountyProgress {
  readonly bounty: Bounty;
  readonly progress: number;
  readonly done: boolean;
  readonly claimed: boolean;
}

/** Each of today's bounties with how far along it is. */
export function bountyBoard(profile: Profile, now: number): BountyProgress[] {
  const fresh = refreshBounties(profile, now);
  const board = fresh.bounties!;
  return bountiesFor(profile.id, board.day).map((bounty) => {
    const progress = Math.max(0, Math.min(bounty.goal, statCount(fresh, bounty.stat) - (board.base[bounty.stat] ?? 0)));
    return { bounty, progress, done: progress >= bounty.goal, claimed: board.claimed.includes(bounty.id) };
  });
}

/** Pays a finished bounty, once. */
export function claimBounty(profile: Profile, id: unknown, now: number): CommandResult & { paid?: { gold: number; ectoplasm: number } } {
  const fresh = refreshBounties(profile, now);
  const entry = bountyBoard(fresh, now).find((b) => b.bounty.id === id);
  if (!entry) return { ok: false, reason: "That isn't one of today's bounties." };
  if (entry.claimed) return { ok: false, reason: 'That bounty is already paid.' };
  if (!entry.done) return { ok: false, reason: `Not yet: ${entry.progress} of ${entry.bounty.goal}.` };
  const before = fresh.resources;
  const resources = earn(before, { gold: entry.bounty.gold, ectoplasm: entry.bounty.ectoplasm }, capsFor(fresh.homeLevel));
  const board = fresh.bounties!;
  const next = bumpStat({ ...fresh, resources, bounties: { ...board, claimed: [...board.claimed, entry.bounty.id] } }, 'bountiesClaimed');
  return { ok: true, profile: next, paid: { gold: resources.gold - before.gold, ectoplasm: resources.ectoplasm - before.ectoplasm } };
}
