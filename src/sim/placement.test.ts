import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOME_LANDMARKS, PLACEMENT, TROOPS, WORLD } from './balance';
import { buyLand, homeSpots, slotsFor, upgradeHome, withFixedSpots } from './base';
import { createBattle, sanitizeSetup, type BattleSetup } from './battle';
import { mineSlotPosition, slotPosition, type DefenseType, type PlacedDefense, type Point } from './layout';
import { defenseSpot, homeGround, placementProblem } from './placement';
import { createProfile, type Profile } from './profile';
import { PLOT_IDS, homeShape, hullDiscs, insideDiscs, landDiscs, shoreGap } from './shape';

const real = (min: number, max: number) => fc.double({ noNaN: true, noDefaultInfinity: true, min, max });
const TYPES: readonly DefenseType[] = ['cannonTower', 'spiritLantern', 'boneCatapult', 'mine'];
const plots = fc.subarray([...PLOT_IDS]);
const point = fc.record({ x: real(-160, 160), z: real(-160, 160) });

/** The rules of Requirement 1, written out again: the first one a spot breaks, or null. */
function expected(type: DefenseType, x: number, z: number, land: readonly string[], others: readonly Point[]): string | null {
  const shape = homeShape(land);
  const R = WORLD.homeIslandRadius;
  if (type !== 'mine') {
    const beach = landDiscs(R, shape, TROOPS.beach);
    if (!beach.some((d) => Math.hypot(x - d.x, z - d.z) <= d.r - PLACEMENT.coastMargin)) return "Towers stand on dry land, away from the water's edge.";
    if (Math.hypot(x, z) < PLACEMENT.keepClear) return 'Too close to the lighthouse.';
    if (HOME_LANDMARKS.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius)) return 'Leave the barracks and the dock clear.';
    if (others.some((o) => Math.hypot(x - o.x, z - o.z) < PLACEMENT.towerSpacing)) return 'Too close to another tower.';
    return null;
  }
  const gap = Math.min(...hullDiscs(R, shape).map((d) => Math.hypot(x - d.x, z - d.z) - d.r));
  if (gap < PLACEMENT.mineMin) return 'Mines float in open water, off the shore.';
  if (gap > PLACEMENT.mineMax) return `Too far out: mines must lie within ${PLACEMENT.mineMax} m of the shore.`;
  if (others.some((o) => Math.hypot(x - o.x, z - o.z) < PLACEMENT.mineSpacing)) return 'Too close to another mine.';
  return null;
}

/** A captain with some defenses on slots (no spots yet), as every save before placement has. */
const oldCaptain = fc
  .record({
    level: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
    land: plots,
    towers: fc.uniqueArray(fc.integer({ min: 0, max: 11 }), { maxLength: 8 }),
    mines: fc.uniqueArray(fc.integer({ min: 0, max: 4 }), { maxLength: 4 }),
    gold: fc.integer({ min: 0, max: 6000 }),
  })
  .map((r): Profile => {
    const base = createProfile('p1', 'Test', '', 0);
    const slots = slotsFor(r.level, r.land);
    const defenses: PlacedDefense[] = [
      ...r.towers.filter((s) => s < slots.towers).map((slot) => ({ type: 'cannonTower' as const, level: 1 as const, slot })),
      ...r.mines.filter((s) => s < slots.mines).map((slot) => ({ type: 'mine' as const, level: 1 as const, slot })),
    ];
    return { ...base, homeLevel: r.level, land: r.land, defenses, resources: { gold: r.gold, cursedGold: 0, ectoplasm: 500 } };
  });

describe('free-placement spec', () => {
  // Feature: free-placement, Property 1. Validates: Requirements 1.1, 1.2, 1.3
  it('Property 1: the rules are exactly the rules', () => {
    fc.assert(
      fc.property(fc.constantFrom(...TYPES), point, plots, fc.array(point, { maxLength: 6 }), (type, { x, z }, land, others) => {
        expect(placementProblem(type, x, z, homeGround(land), others)).toBe(expected(type, x, z, land, others));
      }),
      { numRuns: 400 },
    );
    // And spots made to sit right on each rule's edge.
    expect(placementProblem('cannonTower', 0, PLACEMENT.keepClear, homeGround([]), [])).toBeNull();
    expect(placementProblem('cannonTower', 0, PLACEMENT.keepClear - 0.01, homeGround([]), [])).toBe('Too close to the lighthouse.');
    expect(placementProblem('mine', Number.NaN, 0, homeGround([]), [])).toBe('Pick a spot on the island.');
  });

  // Feature: free-placement, Property 4. Validates: Requirements 2.5, 4.3
  it('Property 4: fixing spots never moves a defense', () => {
    fc.assert(
      fc.property(oldCaptain, fc.constantFrom(...PLOT_IDS), (captain, plot) => {
        const where = (p: Profile) => homeSpots(p).map((s) => [s.d.type, s.d.slot, s.x, s.z]);
        const before = where(captain);
        expect(where(withFixedSpots(captain))).toEqual(before);
        // Raising Last Light or buying land adds spots, and moves nothing already built.
        for (const result of [upgradeHome(captain), buyLand(captain, plot)]) {
          if (result.ok) expect(where(result.profile)).toEqual(before);
          else expect(result.reason.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Feature: free-placement, Property 5. Validates: Requirements 4.1, 4.2
  it('Property 5: battles stand defenses where they were placed', () => {
    const spot = fc.oneof(point, fc.record({ x: fc.constantFrom(Number.NaN, Infinity, 1e6), z: real(-10, 10) }), fc.constant({}));
    fc.assert(
      fc.property(fc.uniqueArray(fc.record({ type: fc.constantFrom(...TYPES), slot: fc.integer({ min: 0, max: 8 }), spot }), { selector: (d) => `${d.type === 'mine'}:${d.slot}`, maxLength: 8 }), plots, (raw, land) => {
        const shape = homeShape(land);
        const defenses = raw.map((d) => ({ type: d.type, level: 1 as const, slot: d.slot, ...d.spot })) as PlacedDefense[];
        const setup: BattleSetup = {
          seed: 3,
          mode: 'siege',
          island: { radius: WORLD.homeIslandRadius, living: true, level: 2, seed: 1, slotCount: 9, mineSlotCount: 9, ...(shape ? { shape } : {}) },
          defenses,
          loadout: { hull: 200, cannon: 1, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' },
          fleet: { count: 1, level: 1 },
          timeLimitSeconds: 30,
        };
        const state = createBattle(setup);
        // The battle's own (cleaned) spot counts: mine spots are capped at 8.
        const clean = sanitizeSetup(setup);
        const { slotCount, mineSlotCount } = clean.island;
        // Slots past the caps are dropped, as before spots; every defense kept stands where asked.
        expect(clean.defenses.length).toBe(defenses.filter((d) => d.slot < (d.type === 'mine' ? mineSlotCount : slotCount)).length);
        for (const d of clean.defenses) {
          const s = state.structures.find((st) => st.slot === d.slot && (st.type === 'mine') === (d.type === 'mine'))!;
          const spotted = typeof d.x === 'number' && typeof d.z === 'number' && Number.isFinite(d.x) && Number.isFinite(d.z) && Math.hypot(d.x, d.z) <= PLACEMENT.maxSpot;
          const want = spotted ? { x: d.x!, z: d.z! } : d.type === 'mine' ? mineSlotPosition(WORLD.homeIslandRadius, d.slot, mineSlotCount, shape) : slotPosition(WORLD.homeIslandRadius, d.slot, slotCount);
          expect({ x: s.x, z: s.z }).toEqual(want);
          expect(defenseSpot(d, WORLD.homeIslandRadius, slotCount, mineSlotCount, shape)).toEqual(want);
        }
      }),
      { numRuns: 200 },
    );
  });

  // Found from Property 5's counterexample (a mine on slot 1 of 9, Dec 2): the battle caps spot counts,
  // and its tower cap of 16 would have dropped two towers of a level 3 Last Light with all its land (18).
  it('a level 3 Last Light with all its land keeps all 18 towers in a battle', () => {
    const spots = slotsFor(3, [...PLOT_IDS]);
    expect(spots.towers).toBe(18);
    const defenses = Array.from({ length: spots.towers }, (_, slot) => ({ type: 'cannonTower' as const, level: 1 as const, slot }));
    const setup = sanitizeSetup({ seed: 1, mode: 'siege', island: { radius: WORLD.homeIslandRadius, living: true, level: 3, seed: 1, slotCount: spots.towers, mineSlotCount: spots.mines }, defenses, loadout: { hull: 200, cannon: 1, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' }, fleet: { count: 1, level: 1 }, timeLimitSeconds: 30 });
    expect(setup.defenses).toHaveLength(18);
  });

  it('slot positions on Last Light are allowed spots, so old layouts stay legal', () => {
    for (const land of [[], [...PLOT_IDS]]) {
      const ground = homeGround(land);
      for (let s = 0; s < 12; s++) {
        const p = slotPosition(WORLD.homeIslandRadius, s, 12);
        expect(insideDiscs(landDiscs(ground.radius, ground.shape, TROOPS.beach), p.x, p.z, PLACEMENT.coastMargin)).toBe(true);
      }
      for (let m = 0; m < 6; m++) {
        const p = mineSlotPosition(WORLD.homeIslandRadius, m, 6, ground.shape);
        expect(shoreGap(hullDiscs(ground.radius, ground.shape), p.x, p.z)).toBeGreaterThanOrEqual(PLACEMENT.mineMin);
      }
    }
  });
});
