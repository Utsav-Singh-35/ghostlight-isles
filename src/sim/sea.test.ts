import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SEA, WORLD } from './balance';
import { DEFAULT_INPUT, FLAG, createBattle, recordInput, runBattle, stepBattle, type InputEvent } from './battle';
import { createProfile } from './profile';
import { addMap, ambushFleet, ambushSetup, digSpot, drifterFind, driftersAt, fogBanksAt, guardianFleet, mapClue, newMap } from './sea';
import { hashSeed } from './rng';
import { generateWorld } from './world';

const world = generateWorld(hashSeed(WORLD.defaultSeed));
const time = fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 });
const unit = fc.double({ noNaN: true, noDefaultInfinity: true, min: 0, max: 0.999999 });

describe('sea-events spec', () => {
  // Feature: sea-events, Property 1. Validates: Requirements 1.1, 2.1
  it('Property 1: the sea is the same for everyone', () => {
    fc.assert(
      fc.property(time, (now) => {
        const banks = fogBanksAt(world.seed, now);
        expect(fogBanksAt(world.seed, now)).toEqual(banks);
        expect(banks).toHaveLength(SEA.fogBanks);
        for (const b of banks) expect(Math.hypot(b.x, b.z) + b.radius).toBeLessThanOrEqual(WORLD.radius);
        const drifters = driftersAt(world, now);
        expect(driftersAt(world, now)).toEqual(drifters);
        expect(drifters).toHaveLength(SEA.drifters);
        for (const d of drifters) {
          for (const island of world.islands) expect(Math.hypot(island.x - d.x, island.z - d.z)).toBeGreaterThan(island.radius + 20);
          expect(Math.hypot(d.x, d.z)).toBeLessThan(WORLD.radius);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: sea-events, Property 2. Validates: Requirement 2.3
  it("Property 2: a drifter's find follows the odds", () => {
    fc.assert(
      fc.property(unit, (r) => {
        const find = drifterFind(r);
        expect(find).toBe(r < SEA.driftOdds.loot ? 'loot' : r < SEA.driftOdds.loot + SEA.driftOdds.map ? 'map' : 'trap');
      }),
      { numRuns: 200 },
    );
  });

  // Feature: sea-events, Property 3. Validates: Requirements 3.1, 3.2
  it('Property 3: maps read as riddles and fit', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(unit, unit), { minLength: 1, maxLength: 6 }), (rolls) => {
        let profile = createProfile('0123456789abcdef', 'Test', '', 0);
        rolls.forEach(([a, b], i) => {
          const map = newMap(world, `m${i}`, a, b);
          const island = world.islands[map.islandId]!;
          expect(island.kind).toBe('haunted');
          const clue = mapClue(world, map);
          expect(clue).toHaveLength(3);
          expect(clue.join(' ')).not.toContain(`"${island.name}"`);
          const spot = digSpot(island, map.angle);
          expect(Math.hypot(spot.x - island.x, spot.z - island.z)).toBeGreaterThan(island.radius);
          profile = addMap(profile, map);
          expect((profile.maps ?? []).length).toBeLessThanOrEqual(SEA.maxMaps);
        });
      }),
      { numRuns: 200 },
    );
  });

  // Feature: sea-events, Property 4. Validates: Requirements 4.1, 4.2
  it('Property 4: ambushes end by their rules and replay exactly', () => {
    const plan = fc.array(fc.tuple(fc.integer({ min: 1, max: 120 }), fc.constantFrom(-1, 0, 1), fc.integer({ min: 0, max: 2 }), fc.constantFrom(0, FLAG.port, FLAG.starboard, FLAG.port | FLAG.starboard | FLAG.salt, FLAG.harpoon)), { minLength: 1, maxLength: 8 });
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), fc.integer({ min: 1, max: 5 }), fc.boolean(), plan, (seed, level, onIsland, p) => {
        const island = onIsland ? world.islands[1]! : undefined;
        const fleet = onIsland ? guardianFleet(level) : ambushFleet(level);
        const setup = { ...ambushSetup(seed, { hull: 220, cannon: 2, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living', harpoon: 1 }, fleet, island), defenses: [{ type: 'cannonTower' as const, level: 1 as const, slot: 0 }], party: { buccaneer: 2 } };
        let state = createBattle(setup);
        expect(state.structures).toEqual([]);
        expect(state.troops).toEqual([]);
        const events: InputEvent[] = [];
        let last = DEFAULT_INPUT;
        for (let i = 0; !state.result; i++) {
          let left = i;
          let input = { rudder: p[p.length - 1]![1], sailLevel: p[p.length - 1]![2], flags: p[p.length - 1]![3] | FLAG.land };
          for (const [ticks, rudder, sailLevel, flags] of p) {
            if (left < ticks) {
              input = { rudder, sailLevel, flags: flags | FLAG.land };
              break;
            }
            left -= ticks;
          }
          last = recordInput(events, last, state.tick + 1, input);
          state = stepBattle(state, input);
          expect(state.landing).toBeNull();
        }
        const r = state.result!;
        expect(['repelled', 'sunk', 'dawn']).toContain(r.reason);
        if (r.reason === 'repelled') expect(state.ghosts.every((g) => g.sunk)).toBe(true);
        expect(runBattle(setup, events).result).toEqual(r);
      }),
      { numRuns: 30 },
    );
  }, 60_000);

  it('the first sea level brings two level-1 ghosts, and the guardians grow with the fort', () => {
    expect(ambushFleet(1)).toEqual({ count: 2, level: 1 });
    expect(guardianFleet(5)).toEqual({ count: 3, level: 3 });
    expect(DEFAULT_INPUT.flags).toBe(0);
  });
});
