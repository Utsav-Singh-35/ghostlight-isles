/**
 * Trick or Treat: now and then a rival captain drops anchor at Last Light with a demand. Give a
 * treat and they leave (with a gift, sometimes); refuse and their haunted crew plays a trick.
 * Who calls, and when, comes from the captain's id and the clock alone.
 */
import { VISITS } from './balance';
import { clamp } from './math';
import { hasClaimed, type Profile } from './profile';
import { createRng, hashSeed } from './rng';

const CALLERS = [
  'Mortimer Gloam',
  'Widow Thatch',
  'Silas Crook',
  'Peg-Leg Orla',
  'Jonah Fenwick',
  'Old Mother Brine',
  'Ezekiel Rook',
  'Bartholomew Vane',
] as const;

export interface Visitor {
  readonly id: string;
  readonly round: number;
  readonly name: string;
  readonly demand: number;
  /** The caller leaves when the round ends. */
  readonly leavesAt: number;
}

const WINDOW = VISITS.everyMinutes * 60_000;

export const visitId = (round: number) => `visit:${round}`;

/** What a caller demands: a share of the captain's gold, rounded to tens, within bounds. */
export function demandFor(resources: Profile['resources']): number {
  const share = (resources.gold + resources.cursedGold) * VISITS.demandShare;
  return clamp(Math.round(share / 10) * 10, VISITS.minDemand, VISITS.maxDemand);
}

/** The caller at Last Light now, or null when nobody calls or the call was answered. */
export function visitorAt(profile: Pick<Profile, 'id' | 'resources' | 'claimed' | 'sunk'>, now: number): Visitor | null {
  const round = Math.floor(now / WINDOW);
  if (profile.sunk || hasClaimed(profile, visitId(round))) return null;
  const rng = createRng(hashSeed(`${profile.id}:visit:${round}`));
  if (rng.next() >= VISITS.chance) return null;
  return { id: visitId(round), round, name: `Captain ${rng.pick(CALLERS)}`, demand: demandFor(profile.resources), leavesAt: (round + 1) * WINDOW };
}
