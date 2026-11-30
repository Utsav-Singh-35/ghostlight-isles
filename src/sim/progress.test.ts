import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BOUNTIES, COSTUMES, VISITS } from './balance';
import { bountiesFor, bountyBoard, bountyDay, claimBounty, refreshBounties } from './bounties';
import { COSTUME_SLOTS, costumeOf, costumeOptions, setCostume, type CostumeSlot } from './costumes';
import { claim, createProfile, loadoutOf, type Profile } from './profile';
import { visitorAt } from './visits';

const id = fc.stringMatching(/^[0-9a-f]{16}$/);
const time = fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 });
const stats = fc.record({
  raidsWon: fc.integer({ min: 0, max: 5 }),
  captures: fc.integer({ min: 0, max: 5 }),
  ghostRaidsRepelled: fc.integer({ min: 0, max: 3 }),
  ghostShipsSunk: fc.integer({ min: 0, max: 15 }),
  timesSunk: fc.constant(0),
  driftersBoarded: fc.integer({ min: 0, max: 3 }),
  treasuresDug: fc.integer({ min: 0, max: 2 }),
  ambushesWon: fc.integer({ min: 0, max: 2 }),
  krakenSlain: fc.integer({ min: 0, max: 2 }),
  visitsAnswered: fc.integer({ min: 0, max: 3 }),
  bountiesClaimed: fc.integer({ min: 0, max: 4 }),
});
const captain = fc.record({ id, stats, gold: fc.integer({ min: 0, max: 8000 }), cursed: fc.integer({ min: 0, max: 500 }) }).map(
  (r): Profile => ({ ...createProfile(r.id, 'Test', '', 0), stats: r.stats, resources: { gold: r.gold, cursedGold: r.cursed, ectoplasm: 50 } }),
);

describe('trick-or-treat spec', () => {
  // Feature: trick-or-treat, Property 1. Validates: Requirements 1.1, 1.4
  it('Property 1: callers come from the id and the clock', () => {
    fc.assert(
      fc.property(captain, time, fc.boolean(), (profile, now, sunk) => {
        const p = { ...profile, sunk };
        const v = visitorAt(p, now);
        expect(visitorAt(p, now)).toEqual(v);
        if (sunk) expect(v).toBeNull();
        if (!v) return;
        expect(v.demand % 10).toBe(0);
        expect(v.demand).toBeGreaterThanOrEqual(VISITS.minDemand);
        expect(v.demand).toBeLessThanOrEqual(VISITS.maxDemand);
        expect(now).toBeLessThan(v.leavesAt);
        expect(visitorAt(claim(p, v.id), now)).toBeNull();
      }),
      { numRuns: 200 },
    );
  });
});

const request = fc.tuple(fc.constantFrom<unknown>(...COSTUME_SLOTS, 'mast', 7), fc.constantFrom<unknown>(...Object.values(COSTUMES).flatMap((list) => list.map((o) => o.id)), 'gold', null));

describe('costumes spec', () => {
  // Feature: costumes, Property 1. Validates: Requirements 1.2 to 1.4
  it('Property 1: only unlocked looks are worn', () => {
    fc.assert(
      fc.property(captain, fc.array(request, { maxLength: 8 }), (start, requests) => {
        let profile = start;
        for (const [slot, choice] of requests) {
          const before = costumeOf(profile);
          const r = setCostume(profile, slot, choice);
          if (!r.ok) {
            expect(costumeOf(profile)).toEqual(before);
            continue;
          }
          const after = costumeOf(r.profile);
          for (const s of COSTUME_SLOTS) if (s !== slot) expect(after[s]).toBe(before[s]);
          expect(after[slot as CostumeSlot]).toBe(choice);
          profile = r.profile;
        }
        const worn = costumeOf(profile);
        for (const s of COSTUME_SLOTS) expect(costumeOptions(profile, s).find((o) => o.id === worn[s])!.unlocked).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: costumes, Property 2. Validates: Requirement 2.2
  it('Property 2: costumes never change a battle', () => {
    fc.assert(
      fc.property(captain, fc.record({ sail: fc.string(), figurehead: fc.string(), paint: fc.string(), lantern: fc.string() }), (profile, costume) => {
        expect(loadoutOf({ ...profile, costume })).toEqual(loadoutOf(profile));
      }),
      { numRuns: 200 },
    );
  });

  it('a locked look is refused and an old captain wears the default', () => {
    const fresh = createProfile('0123456789abcdef', 'Test', '', 0);
    expect(setCostume(fresh, 'sail', 'ink').ok).toBe(false);
    expect(costumeOf({ ...fresh, costume: { sail: 'ink', figurehead: 'kraken', paint: 'nope', lantern: 'witch' } })).toEqual({ sail: 'canvas', figurehead: 'none', paint: 'oak', lantern: 'amber' });
  });
});

describe('bounties spec', () => {
  // Feature: bounties, Property 1. Validates: Requirements 1.1, 1.2
  it('Property 1: the board is steady for the day', () => {
    fc.assert(
      fc.property(captain, time, fc.integer({ min: 0, max: 86_399_999 }), (profile, now, later) => {
        const day = bountyDay(now);
        const picks = bountiesFor(profile.id, day);
        expect(new Set(picks.map((b) => b.id)).size).toBe(BOUNTIES.perDay);
        expect(bountiesFor(profile.id, bountyDay(day * 86_400_000 + later)).map((b) => b.id)).toEqual(picks.map((b) => b.id));
        const board = bountyBoard(refreshBounties(profile, now), now);
        for (const b of board) {
          expect(b.progress).toBeGreaterThanOrEqual(0);
          expect(b.progress).toBeLessThanOrEqual(b.bounty.goal);
          expect(b.progress).toBe(0);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: bounties, Property 2. Validates: Requirement 2.1
  it('Property 2: a bounty pays once', () => {
    fc.assert(
      fc.property(captain, time, fc.array(fc.tuple(fc.constantFrom(...BOUNTIES.pool.map((b) => b.stat)), fc.integer({ min: 0, max: 4 }), fc.constantFrom<unknown>(...BOUNTIES.pool.map((b) => b.id), 'nope')), { maxLength: 10 }), (start, now, steps) => {
        let profile = refreshBounties(start, now);
        const paid = new Set<string>();
        for (const [stat, add, bountyId] of steps) {
          profile = { ...profile, stats: { ...profile.stats, [stat]: ((profile.stats as unknown as Record<string, number>)[stat] ?? 0) + add } };
          const before = profile;
          const entry = bountyBoard(profile, now).find((b) => b.bounty.id === bountyId);
          const r = claimBounty(profile, bountyId, now);
          if (!r.ok) {
            expect(entry === undefined || entry.claimed || !entry.done).toBe(true);
            continue;
          }
          expect(paid.has(String(bountyId))).toBe(false);
          paid.add(String(bountyId));
          expect(entry!.done).toBe(true);
          expect(r.profile.resources.gold - before.resources.gold).toBe(r.paid!.gold);
          expect(r.paid!.gold).toBeLessThanOrEqual(entry!.bounty.gold);
          profile = r.profile;
        }
      }),
      { numRuns: 200 },
    );
  });
});
