import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FLAG, createBattle, runBattle, stepBattle, type BattleInput, type BattleSetup, type BattleState } from './battle';
import { CITADEL, WORLD } from './balance';
import { castleNearest, castleWaypoint, insideCastle } from './citadel';
import { GHOST_TROOPS, type GhostTroop } from './troops';

const crew = fc.constantFrom<'none' | 'living' | 'ghost'>('none', 'living', 'ghost');

/** A siege of a level 2 or 3 Last Light, as `siegeSetup` makes one, with its citadel. */
const siegeArb: fc.Arbitrary<BattleSetup> = fc.record({
  seed: fc.integer({ min: 0, max: 0xffffffff }),
  level: fc.constantFrom(2, 3),
  garrison: fc.record({ buccaneer: fc.integer({ min: 0, max: 4 }), archer: fc.integer({ min: 0, max: 3 }), deckhand: fc.integer({ min: 0, max: 2 }), brute: fc.integer({ min: 0, max: 2 }) }),
  fleet: fc.record({ count: fc.integer({ min: 1, max: 5 }), level: fc.integer({ min: 1, max: 3 }) }),
  boarders: fc.integer({ min: 1, max: 4 }),
  mix: fc.array(fc.constantFrom<GhostTroop>(...GHOST_TROOPS), { minLength: 1, maxLength: 4 }),
  gunner: crew,
}).map(({ seed, level, garrison, fleet, boarders, mix, gunner }) => ({
  seed,
  mode: 'siege' as const,
  island: { radius: WORLD.homeIslandRadius, living: true, level, seed: 7, slotCount: 9, mineSlotCount: 4 },
  defenses: [],
  loadout: { hull: 200, cannon: 2, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner, navigator: 'none' as const },
  fleet,
  timeLimitSeconds: 40,
  garrison,
  boarders,
  boarderMix: mix,
  captain: true,
  citadel: true,
}));

/** Stretches of input: ticks, rudder, sails, J and Space, and the captain's walk code. */
const plan = fc.array(fc.tuple(fc.integer({ min: 10, max: 150 }), fc.constantFrom(-1, 0, 1), fc.integer({ min: 0, max: 2 }), fc.boolean(), fc.boolean(), fc.integer({ min: 0, max: 64 })), { maxLength: 10 });

function inputAt(steps: ReadonlyArray<readonly [number, number, number, boolean, boolean, number]>, i: number): BattleInput {
  let left = i;
  for (const [ticks, rudder, sailLevel, j, space, walk] of steps) {
    if (left < ticks) return { rudder, sailLevel, flags: (j && left === 0 ? FLAG.captain : 0) | (space ? FLAG.strike : 0), target: 0, walk };
    left -= ticks;
  }
  return { rudder: 0, sailLevel: 0, flags: 0, target: 0 };
}

/** The first troop that walked into the castle this tick, or null. */
function walkedIn(prev: BattleState, next: BattleState): string | null {
  const before = new Map(prev.troops.map((t) => [t.id, t]));
  for (const t of next.troops) {
    if (t.dead) continue;
    const was = before.get(t.id);
    // A troop just put ashore may start anywhere on the beach; only moves count.
    if (!was || was.dead) continue;
    if (!insideCastle(was.x, was.z) && insideCastle(t.x, t.z)) return `${t.type} ${t.id} at tick ${next.tick}: (${t.x.toFixed(2)}, ${t.z.toFixed(2)})`;
  }
  return null;
}

describe("base-building spec: the citadel in sieges", () => {
  // Feature: base-building, Property 9. Validates: Requirements 5.6, 5.8
  it('Property 9: Nobody walks through the castle', () => {
    fc.assert(
      fc.property(siegeArb, plan, (setup, steps) => {
        let state = createBattle(setup);
        for (const t of state.troops) if (insideCastle(t.x, t.z)) return false;
        for (let i = 0; !state.result && i < 1500; i++) {
          const next = stepBattle(state, inputAt(steps, i));
          if (walkedIn(state, next)) return false;
          state = next;
        }
        return true;
      }),
      { numRuns: 25 },
    );
  }, 120_000);

  // Property 9's shrunk counterexample (Dec 5): the captain, walking past the castle's south-west
  // corner, stepped 1.0 m from the wall, inside the troops' 1.6 m box. A step into the box is now refused.
  it('the captain walking past a corner does not step into the castle', () => {
    const setup: BattleSetup = {
      seed: 2799311511,
      mode: 'siege',
      island: { radius: WORLD.homeIslandRadius, living: true, level: 2, seed: 7, slotCount: 9, mineSlotCount: 4 },
      defenses: [],
      loadout: { hull: 200, cannon: 2, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'none', navigator: 'none' },
      fleet: { count: 1, level: 1 },
      timeLimitSeconds: 40,
      garrison: { buccaneer: 0, archer: 0, deckhand: 0, brute: 0 },
      boarders: 1,
      boarderMix: ['rattler'],
      captain: true,
      citadel: true,
    };
    const steps = [[62, -1, 0, true, false, 0], [22, -1, 0, false, false, 0], [135, -1, 0, false, false, 6], [129, -1, 0, false, false, 61]] as const;
    let state = createBattle(setup);
    for (let i = 0; !state.result && i < 1500; i++) {
      const next = stepBattle(state, inputAt(steps, i));
      expect(walkedIn(state, next)).toBeNull();
      state = next;
    }
  });

  it('ghosts break the lighthouse from the castle walls', () => {
    const setup: BattleSetup = {
      seed: 11,
      mode: 'siege',
      island: { radius: WORLD.homeIslandRadius, living: true, level: 3, seed: 7, slotCount: 9, mineSlotCount: 4 },
      defenses: [],
      loadout: { hull: 400, cannon: 1, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'none', navigator: 'none' },
      fleet: { count: 4, level: 3 },
      timeLimitSeconds: 120,
      boarders: 4,
      boarderMix: ['rattler'],
      citadel: true,
    };
    let state = createBattle(setup);
    const keepHp = state.structures.find((s) => s.type === 'keep')!.hp;
    for (let i = 0; !state.result && i < 3600; i++) state = stepBattle(state, { rudder: 0, sailLevel: 0, flags: 0, target: 0 });
    expect(state.structures.find((s) => s.type === 'keep')!.hp).toBeLessThan(keepHp);
    for (const t of state.troops) if (!t.dead) expect(insideCastle(t.x, t.z)).toBe(false);
  });

  it('a siege without the mark is the same battle as before, and the mark is kept only for sieges', () => {
    const base: BattleSetup = {
      seed: 5,
      mode: 'siege',
      island: { radius: WORLD.homeIslandRadius, living: true, level: 3, seed: 7, slotCount: 9, mineSlotCount: 4 },
      defenses: [],
      loadout: { hull: 200, cannon: 1, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'none', navigator: 'none' },
      fleet: { count: 2, level: 1 },
      timeLimitSeconds: 20,
      garrison: { buccaneer: 3 },
      boarders: 2,
    };
    const plain = runBattle(base, []);
    const marked = runBattle({ ...base, citadel: false as unknown as true }, []);
    expect(marked.tick).toBe(plain.tick);
    expect(marked.troops).toEqual(plain.troops);
    expect(createBattle({ ...base, citadel: true }).setup.citadel).toBe(true);
    expect(createBattle({ ...base, mode: 'assault', citadel: true }).setup.citadel).toBeUndefined();
  });

  it('the way round the castle goes by a corner, and the nearest point is on its edge', () => {
    const [hx, hz] = [CITADEL.halfWidth + CITADEL.troopMargin, CITADEL.halfDepth + CITADEL.troopMargin];
    expect(castleWaypoint(0, 20, 0, -20)).not.toBeNull();
    expect(castleWaypoint(20, 20, 20, -20)).toBeNull();
    const p = castleNearest(0, 30);
    expect(p).toEqual({ x: 0, z: hz });
    expect(insideCastle(hx - 0.01, 0)).toBe(true);
    expect(insideCastle(hx + 0.01, 0)).toBe(false);
  });
});
