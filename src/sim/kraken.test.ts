import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { KRAKEN } from './balance';
import { DEFAULT_INPUT, FLAG, createBattle, recordInput, runBattle, secondsToTicks, stepBattle, type BattleInput, type BattleSetup, type InputEvent } from './battle';
import { krakenAt, krakenRises, stepTentacles } from './kraken';
import type { DefenseType } from './layout';

const SLOW = 60_000;
const PERIOD = KRAKEN.periodSeconds * 1000;
const OFFSET = KRAKEN.offsetSeconds * 1000;

const krakenSetup: fc.Arbitrary<BattleSetup> = fc
  .record({
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    level: fc.integer({ min: 1, max: 5 }),
    defenses: fc.array(fc.record({ type: fc.constantFrom<DefenseType>('cannonTower', 'spiritLantern', 'boneCatapult'), level: fc.constantFrom<1 | 2 | 3>(1, 2, 3), slot: fc.integer({ min: 0, max: 8 }) }), { maxLength: 6 }),
    seconds: fc.integer({ min: 20, max: 90 }),
    ghosts: fc.integer({ min: 0, max: 1 }),
  })
  .map((r) => ({
    seed: r.seed,
    mode: 'siege',
    island: { radius: 55, living: true, level: 2, seed: r.seed ^ 3, slotCount: 9, mineSlotCount: 3 },
    defenses: r.defenses,
    loadout: { hull: 200, cannon: 2, salt: 1, barrel: 0, bats: 0, mortar: 1, gunner: 'living', navigator: 'living', rockets: 1 },
    fleet: { count: r.ghosts, level: 1 },
    timeLimitSeconds: r.seconds,
    kraken: { level: r.level },
  }));

const plan = fc.array(fc.tuple(fc.integer({ min: 1, max: 150 }), fc.constantFrom(-1, 0, 1), fc.integer({ min: 0, max: 2 }), fc.constantFrom(0, FLAG.port, FLAG.starboard, FLAG.mortar | FLAG.port, FLAG.rockets | FLAG.starboard)), { minLength: 1, maxLength: 8 });
type Plan = ReadonlyArray<readonly [number, number, number, number]>;

function inputAt(p: Plan, index: number): BattleInput {
  let left = index;
  for (const [ticks, rudder, sailLevel, flags] of p) {
    if (left < ticks) return { rudder, sailLevel, flags };
    left -= ticks;
  }
  const last = p[p.length - 1]!;
  return { rudder: last[1], sailLevel: last[2], flags: last[3] };
}

describe('kraken spec', () => {
  // Feature: kraken, Property 1. Validates: Requirement 1.1
  it('Property 1: the clock is shared and steady', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }), (now) => {
        const k = krakenAt(now);
        expect(krakenAt(now)).toEqual(k);
        expect(k.startsAt).toBeLessThanOrEqual(now);
        expect(now).toBeLessThan(k.startsAt + PERIOD);
        expect(k.active).toBe(krakenRises(k.index) && now < k.startsAt + KRAKEN.durationSeconds * 1000);
        expect(k.nextStart).toBeGreaterThan(k.startsAt);
        expect(krakenRises(Math.round((k.nextStart - OFFSET) / PERIOD))).toBe(true);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: kraken, Properties 2, 3 and 4. Validates: Requirements 2.1, 2.2, 2.4, 2.5
  it('Property 2: tentacles rise in turn and are only hit once up; Property 3: they squeeze the keep last; Property 4: the fight ends by its rules and replays exactly', () => {
    fc.assert(
      fc.property(krakenSetup, plan, (setup, p) => {
        let state = createBattle(setup);
        expect(state.tentacles.map((t) => t.riseTick)).toEqual(state.tentacles.map((_, i) => secondsToTicks(KRAKEN.firstRiseSeconds + i * KRAKEN.riseEverySeconds)));
        const events: InputEvent[] = [];
        let last = DEFAULT_INPUT;
        for (let i = 0; !state.result; i++) {
          const input = inputAt(p, i);
          last = recordInput(events, last, state.tick + 1, input);
          const next = stepBattle(state, input);
          next.tentacles.forEach((t, k) => {
            const before = state.tentacles[k]!;
            if (next.tick < t.riseTick) expect(t.hp).toBe(before.hp);
            if (t.grip !== 0 && !t.cut && next.tick >= t.riseTick) {
              const held = next.structures.find((s) => s.id === t.grip)!;
              if (held.type === 'keep') {
                // Judged after the tick: another tentacle may have finished the last tower earlier in it.
                const others = next.structures.filter((s) => s.type !== 'keep' && s.type !== 'mine' && !s.destroyed && s.hp > 0);
                expect(others).toEqual([]);
              }
            }
          });
          state = next;
        }
        const r = state.result!;
        if (r.reason === 'repelled') expect(state.tentacles.every((t) => t.cut)).toBe(true);
        if (r.reason === 'overrun') expect(r.keepDestroyed).toBe(true);
        expect(r.tentaclesTotal).toBe(KRAKEN.tentacles[setup.kraken!.level - 1]);
        expect(runBattle(setup, events).result).toEqual(r);
      }),
      { numRuns: 30 },
    );
  }, SLOW);

  // Shrunk counterexample from Property 3: one tentacle finishes the last tower, the next takes the keep in the same tick.
  it('a tentacle grips the keep once another has just finished the last tower', () => {
    const tentacles = [1, 2].map((id) => ({ id, x: 50, z: 0, hp: 90, maxHp: 90, riseTick: 1, grip: 0, slapCooldown: 0, cut: false }));
    const structures = [
      { id: 10, x: 30, z: 0, hp: 0.1, destroyed: false, keep: false },
      { id: 11, x: 0, z: 0, hp: 260, destroyed: false, keep: true },
    ];
    stepTentacles(5, 1, tentacles, structures, []);
    expect(tentacles[0]!.grip).toBe(10);
    expect(structures[0]!.hp).toBe(0);
    expect(tentacles[1]!.grip).toBe(11);
  });

  it('a siege without a kraken has no tentacles and no kraken counts', () => {
    const setup: BattleSetup = {
      seed: 5,
      mode: 'siege',
      island: { radius: 55, living: true, level: 1, seed: 1, slotCount: 6, mineSlotCount: 3 },
      defenses: [{ type: 'cannonTower', level: 1, slot: 0 }],
      loadout: { hull: 160, cannon: 1, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' },
      fleet: { count: 2, level: 1 },
      timeLimitSeconds: 20,
    };
    const end = runBattle(setup, []);
    expect(end.tentacles).toEqual([]);
    expect(end.result!.tentaclesTotal).toBeUndefined();
    // Kraken fields are ignored outside sieges.
    expect(createBattle({ ...setup, mode: 'assault', kraken: { level: 3 } }).tentacles).toEqual([]);
  });

  it('a strong broadside cuts a tentacle once it has risen', () => {
    const setup: BattleSetup = {
      seed: 9,
      mode: 'siege',
      island: { radius: 55, living: true, level: 1, seed: 1, slotCount: 6, mineSlotCount: 3 },
      defenses: [],
      loadout: { hull: 400, cannon: 3, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' },
      fleet: { count: 0, level: 1 },
      timeLimitSeconds: 120,
      kraken: { level: 1 },
    };
    let s = createBattle(setup);
    const first = s.tentacles[0]!;
    while (s.tick < first.riseTick) s = stepBattle(s, { rudder: 0, sailLevel: 0, flags: 0 });
    // Put the ship beside the tentacle, broadside on, and fire both sides until it is cut.
    s = { ...s, player: { ...s.player, ship: { ...s.player.ship, x: first.x * 1.25, z: first.z * 1.25, heading: Math.atan2(first.x, first.z) + Math.PI / 2, speed: 0 } } };
    for (let i = 0; i < 600 && !s.tentacles[0]!.cut; i++) s = stepBattle(s, { rudder: 0, sailLevel: 0, flags: FLAG.port | FLAG.starboard });
    expect(s.tentacles[0]!.cut).toBe(true);
  });
});
