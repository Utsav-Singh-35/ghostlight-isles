import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEMO, WORLD } from './balance';
import { crewOf, slotsFor, spaceFor, withFixedSpots } from './base';
import { DEFAULT_INPUT, FLAG, createBattle, recordInput, runBattle, stepBattle, type BattleInput, type BattleSetup, type InputEvent } from './battle';
import { demoIsland, demoIslandSetup, demoProfile } from './demo';
import { capsFor } from './economy';
import { fleetOf } from './fleet';
import { TOWER_TYPES, cleanDefenses, type DefenseType, type PlacedDefense } from './layout';
import { hasSpot, homeGround, placementProblem, type PlacementGround } from './placement';
import { createProfile, loadoutOf, trialLeft } from './profile';
import { hashSeed } from './rng';
import { PLOT_IDS } from './shape';
import { troopSpace } from './troops';

const hexId = fc.stringMatching(/^[0-9a-f]{16}$/);
const count = (defenses: readonly PlacedDefense[], type: DefenseType) => defenses.filter((d) => d.type === type).length;

/** Why any defense stands where the placement rules don't allow it, against the others of its kind. Empty when every spot is allowed. */
function spotProblems(defenses: readonly PlacedDefense[], ground: PlacementGround): string[] {
  const problems: string[] = [];
  for (const d of defenses) {
    if (!hasSpot(d)) {
      problems.push(`${d.type} ${d.slot} has no spot`);
      continue;
    }
    const others = defenses.filter((o) => o !== d && (o.type === 'mine') === (d.type === 'mine')).map((o) => ({ x: o.x!, z: o.z! }));
    const problem = placementProblem(d.type, d.x, d.z, ground, others);
    if (problem) problems.push(`${d.type} ${d.slot} at (${d.x}, ${d.z}): ${problem}`);
  }
  return problems;
}

/** A short fight: each segment holds its inputs for its ticks, then the ship retreats. */
interface Segment {
  readonly ticks: number;
  readonly rudder: number;
  readonly sailLevel: number;
  readonly flags: number;
}
const segment: fc.Arbitrary<Segment> = fc.record({
  ticks: fc.integer({ min: 5, max: 90 }),
  rudder: fc.integer({ min: -1, max: 1 }),
  sailLevel: fc.integer({ min: 0, max: 2 }),
  flags: fc.subarray([FLAG.port, FLAG.starboard, FLAG.barrel, FLAG.bats, FLAG.salt, FLAG.mortar, FLAG.land, FLAG.harpoon, FLAG.rockets, FLAG.captain]).map((fs) => fs.reduce((a, b) => a | b, 0)),
});

function fight(setup: BattleSetup, plan: readonly Segment[]): { inputs: InputEvent[]; result: unknown } {
  let state = createBattle(setup);
  const inputs: InputEvent[] = [];
  let last: BattleInput = DEFAULT_INPUT;
  const step = (input: BattleInput) => {
    last = recordInput(inputs, last, state.tick + 1, input);
    state = stepBattle(state, input);
  };
  for (const s of plan) for (let k = 0; k < s.ticks && !state.result; k++) step({ ...DEFAULT_INPUT, rudder: s.rudder, sailLevel: s.sailLevel, flags: s.flags });
  while (!state.result) step({ ...DEFAULT_INPUT, flags: FLAG.retreat });
  return { inputs, result: state.result };
}

describe('guest-demo spec: the demo base and the demo islands', () => {
  // Feature: guest-demo, Property 1. Validates: Requirements 1.1, 1.2, 1.3, 1.4
  it('Property 1: a guest starts with a demo base that obeys the base rules', () => {
    fc.assert(
      fc.property(hexId, fc.string({ minLength: 2, maxLength: 20 }), fc.integer({ min: 0, max: 4_000_000_000_000 }), (id, name, now) => {
        const p = demoProfile(id, name, now);
        expect([p.id, p.name, p.createdAt, p.demo]).toEqual([id, name, now, true]);
        expect(p.homeLevel).toBe(DEMO.homeLevel);
        expect([...(p.land ?? [])].sort()).toEqual([...PLOT_IDS].sort());
        const towers = p.defenses.filter((d) => d.type !== 'mine');
        const mines = p.defenses.filter((d) => d.type === 'mine');
        for (const type of TOWER_TYPES) expect({ type, count: count(p.defenses, type) }).toEqual({ type, count: DEMO.towers[type] });
        expect(mines.length).toBe(DEMO.mines);
        expect(towers.filter((d) => d.level === 3).length).toBe(Math.floor(towers.length * DEMO.topShare));
        expect(towers.every((d) => d.level === 2 || d.level === 3)).toBe(true);
        expect(mines.every((d) => d.level === DEMO.mineLevel)).toBe(true);
        // Slots that exist, none used twice, with spots left to build on.
        const slots = slotsFor(p.homeLevel, p.land);
        for (const [list, limit] of [[towers, slots.towers], [mines, slots.mines]] as const) {
          const used = list.map((d) => d.slot);
          expect(new Set(used).size).toBe(used.length);
          expect(used.every((s) => Number.isInteger(s) && s >= 0 && s < limit)).toBe(true);
        }
        expect(slots.towers - towers.length).toBeGreaterThanOrEqual(DEMO.freeTowerSpots);
        expect(slots.mines - mines.length).toBeGreaterThanOrEqual(DEMO.freeMineSpots);
        // Every spot passes the placement rules, so the base is an ordinary one: fixing spots and a battle's cleaning leave it as it is.
        expect(spotProblems(p.defenses, homeGround(p.land))).toEqual([]);
        expect(withFixedSpots(p).defenses).toEqual(p.defenses);
        expect(cleanDefenses(p.defenses, slots.towers, slots.mines)).toEqual(p.defenses);
        // The demo fleet, inside its room, and storage inside its caps.
        const room = spaceFor(p);
        expect(troopSpace(crewOf(p).ship)).toBeLessThanOrEqual(room.ship);
        expect(troopSpace(crewOf(p).island)).toBeLessThanOrEqual(room.island);
        expect(fleetOf(p)).toEqual(DEMO.fleet);
        expect(p.weapons).toEqual(DEMO.weapons);
        const caps = capsFor(p.homeLevel);
        expect(p.resources).toEqual(DEMO.resources);
        expect(p.resources.gold + p.resources.cursedGold).toBeLessThanOrEqual(caps.gold);
        expect(p.resources.ectoplasm).toBeLessThanOrEqual(caps.ectoplasm);
        expect(trialLeft(p)).toBe(0);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: guest-demo, Property 3. Validates: Requirements 2.2
  it('Property 3: demo islands are big, legal and the same every time', () => {
    const ships = [loadoutOf(createProfile('a', 'New', '', 0)), loadoutOf(demoProfile('0123456789abcdef', 'Demo', 0))];
    fc.assert(
      fc.property(fc.constantFrom(...DEMO.islands), fc.integer({ min: 0, max: 0x7fffffff }), fc.constantFrom(...ships), fc.array(segment, { minLength: 1, maxLength: 8 }), (spec, seed, loadout, plan) => {
        const island = demoIsland(spec);
        const setup = demoIslandSetup(island, loadout, seed, { buccaneer: 2, archer: 1 });
        expect([setup.mode, setup.island.living, setup.island.level, setup.island.seed]).toEqual(['assault', true, DEMO.homeLevel, hashSeed(spec.seed)]);
        expect(setup.island.shape?.hills.length ?? 0).toBeGreaterThan(0);
        for (const type of TOWER_TYPES) expect({ type, count: count(setup.defenses, type) }).toEqual({ type, count: spec.towers[type] });
        expect(count(setup.defenses, 'mine')).toBe(spec.mines);
        const ground: PlacementGround = { radius: WORLD.homeIslandRadius, ...(setup.island.shape ? { shape: setup.island.shape } : {}), landmarks: [] };
        expect(spotProblems(setup.defenses, ground)).toEqual([]);
        // Every raid meets the same island, and the battle takes every defense as it is.
        expect(demoIsland(spec)).toEqual(island);
        expect(cleanDefenses(setup.defenses, setup.island.slotCount, setup.island.mineSlotCount)).toEqual(setup.defenses);
        // The server's replay of the recorded inputs ends the same way.
        const { inputs, result } = fight(setup, plan);
        expect(runBattle(setup, inputs).result).toEqual(result);
      }),
      { numRuns: 30 },
    );
  }, 120_000);
});
