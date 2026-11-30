import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ABILITIES } from './balance';
import { ABILITY_IDS, type AbilityId } from './abilities';
import { DEFAULT_INPUT, FLAG, createBattle, recordInput, runBattle, secondsToTicks, stepBattle, type BattleInput, type BattleSetup, type BattleState, type InputEvent } from './battle';
import type { DefenseType } from './layout';

const SLOW = 60_000;
const defense = fc.record({
  type: fc.constantFrom<DefenseType>('cannonTower', 'spiritLantern', 'boneCatapult'),
  level: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
  slot: fc.integer({ min: 0, max: 8 }),
});

/** Random battles with a power: fort assaults with a landing party, or sieges with a garrison. */
const powerSetup: fc.Arbitrary<BattleSetup> = fc
  .record({
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    siege: fc.boolean(),
    ability: fc.constantFrom<AbilityId>(...ABILITY_IDS),
    radius: fc.integer({ min: 28, max: 50 }),
    defenses: fc.array(defense, { minLength: 1, maxLength: 6 }),
    fleet: fc.integer({ min: 1, max: 3 }),
    seconds: fc.integer({ min: 20, max: 40 }),
  })
  .map((r) => ({
    seed: r.seed,
    mode: r.siege ? 'siege' : 'assault',
    island: { radius: r.radius, living: r.siege, level: 2, seed: r.seed ^ 5, slotCount: 9, mineSlotCount: 3 },
    defenses: r.defenses,
    loadout: { hull: 220, cannon: 1, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living', ability: r.ability },
    fleet: { count: r.siege ? r.fleet : 1, level: 1 },
    timeLimitSeconds: r.seconds,
    party: { buccaneer: 3, archer: 1 },
    garrison: r.siege ? { buccaneer: 3 } : { rattler: 3 },
    boarders: r.siege ? 2 : undefined,
  }));

/** [ticks, rudder, sail, flags]: sail in, then a mix of landing, firing and the power. */
const plan = fc
  .tuple(
    fc.integer({ min: 60, max: 240 }),
    fc.array(fc.tuple(fc.integer({ min: 1, max: 150 }), fc.constantFrom(-1, 0, 1), fc.integer({ min: 0, max: 2 }), fc.constantFrom(0, FLAG.ability, FLAG.land, FLAG.port | FLAG.ability, FLAG.land | FLAG.ability, FLAG.starboard)), { maxLength: 8 }),
  )
  .map(([approach, rest]) => [[approach, 0, 2, FLAG.ability] as const, ...rest]);
type Plan = ReadonlyArray<readonly [number, number, number, number]>;

function inputAt(p: Plan, index: number): BattleInput {
  let left = index;
  for (const [ticks, rudder, sailLevel, flags] of p) {
    if (left < ticks) return { rudder, sailLevel, flags, target: 0 };
    left -= ticks;
  }
  const last = p[p.length - 1];
  return last ? { rudder: last[1], sailLevel: last[2], flags: last[3], target: 0 } : DEFAULT_INPUT;
}

function playLive(setup: BattleSetup, p: Plan, onStep?: (prev: BattleState, next: BattleState, input: BattleInput) => string | null) {
  let state = createBattle(setup);
  const events: InputEvent[] = [];
  let last = DEFAULT_INPUT;
  let problem: string | null = null;
  for (let i = 0; !state.result; i++) {
    const input = inputAt(p, i);
    last = recordInput(events, last, state.tick + 1, input);
    const next = stepBattle(state, input);
    problem ??= onStep?.(state, next, input) ?? null;
    state = next;
  }
  return { state, events, problem };
}

describe('captain-powers spec', () => {
  // Feature: captain-powers, Property 1. Validates: Requirements 2.1, 2.6
  it('Property 1: powers fire only when they can', () => {
    fc.assert(
      fc.property(powerSetup, plan, (setup, p) => {
        const { problem } = playLive(setup, p, (prev, next, input) => {
          const started = next.abilityCooldown > Math.max(0, prev.abilityCooldown - 1);
          if (started && (!(input.flags & FLAG.ability) || prev.abilityCooldown !== 0)) return `cooldown started at tick ${next.tick} without a ready press`;
          if (started && !next.events.some((e) => e.type === 'ability')) return `cooldown started at tick ${next.tick} but nothing happened`;
          if (prev.abilityCooldown > 0 && next.abilityCooldown !== prev.abilityCooldown - 1) return `cooldown jumped at tick ${next.tick}`;
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 40 },
    );
  }, SLOW);

  // Feature: captain-powers, Property 2. Validates: Requirement 2.2
  it("Property 2: Dead Man's Call raises only your own dead, once, and they stay lost", () => {
    fc.assert(
      fc.property(powerSetup.map((s) => ({ ...s, loadout: { ...s.loadout, ability: 'deadMansCall' as const } })), plan, (setup, p) => {
        const raised = new Map<number, string>();
        const { state, problem } = playLive(setup, p, (prev, next) => {
          const mine = setup.mode === 'siege' ? 'island' : 'player';
          for (const t of next.troops) {
            const before = prev.troops.find((u) => u.id === t.id);
            if (t.risenUntil === undefined) continue;
            if (before?.risenUntil !== undefined) {
              if (before.risenUntil !== t.risenUntil) return `troop ${t.id} raised twice`;
              continue;
            }
            // A troop may fall and be raised in the same tick: its fallen event says so.
            const fell = before?.dead === true || next.events.some((e) => e.type === 'fallen' && e.id === t.id);
            if (!before || !fell || before.side !== mine || before.type === 'deckhand') return `troop ${t.id} was not one of your dead`;
            raised.set(t.id, t.type);
          }
          return null;
        });
        expect(problem).toBeNull();
        const lost = setup.mode === 'siege' ? state.result!.lost!.island : state.result!.lost!.ship;
        const counts = new Map<string, number>();
        for (const type of raised.values()) counts.set(type, (counts.get(type) ?? 0) + 1);
        for (const [type, n] of counts) expect((lost as Record<string, number>)[type] ?? 0).toBeGreaterThanOrEqual(n);
      }),
      { numRuns: 40 },
    );
  }, SLOW);

  it("Dead Man's Call raises a fallen garrison in a siege", () => {
    const setup: BattleSetup = {
      seed: 11,
      mode: 'siege',
      island: { radius: 55, living: true, level: 1, seed: 3, slotCount: 6, mineSlotCount: 3 },
      defenses: [{ type: 'cannonTower', level: 1, slot: 0 }],
      loadout: { hull: 160, cannon: 1, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living', ability: 'deadMansCall' },
      fleet: { count: 2, level: 1 },
      timeLimitSeconds: 60,
      garrison: { buccaneer: 3, deckhand: 1 },
    };
    const start = createBattle(setup);
    const fallen = { ...start, troops: start.troops.map((t) => ({ ...t, dead: true, hp: 0 })) };
    const next = stepBattle(fallen, { rudder: 0, sailLevel: 1, flags: FLAG.ability });
    const risen = next.troops.filter((t) => !t.dead);
    expect(risen.map((t) => t.type).sort()).toEqual(['buccaneer', 'buccaneer', 'buccaneer']);
    expect(risen.every((t) => t.risenUntil === next.tick + secondsToTicks(ABILITIES.deadMansCall.seconds))).toBe(true);
    expect(next.abilityCooldown).toBe(secondsToTicks(ABILITIES.cooldownSeconds));
  });

  // Feature: captain-powers, Property 3. Validates: Requirement 2.3
  it('Property 3: the Wisp draws every shot away from the ship', () => {
    fc.assert(
      fc.property(powerSetup.map((s) => ({ ...s, loadout: { ...s.loadout, ability: 'wisp' as const } })), plan, (setup, p) => {
        const { problem } = playLive(setup, p, (_prev, next) => {
          if (!next.wisp) return null;
          for (const e of next.events) {
            if (e.type === 'fire' && e.side !== 'player' && e.targetId === next.player.id) return `${e.side} aimed at the ship at tick ${next.tick}`;
          }
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 40 },
    );
  }, SLOW);

  it('Black Spot marks the nearest enemy in reach', () => {
    const setup: BattleSetup = {
      seed: 4,
      mode: 'assault',
      island: { radius: 30, living: false, level: 1, seed: 9, slotCount: 5, mineSlotCount: 0 },
      defenses: [{ type: 'cannonTower', level: 1, slot: 0 }],
      loadout: { hull: 400, cannon: 1, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living', ability: 'blackSpot' },
      fleet: { count: 0, level: 1 },
      timeLimitSeconds: 60,
    };
    const start = createBattle(setup);
    const near = { ...start, player: { ...start.player, ship: { ...start.player.ship, x: 0, z: 45 } } };
    const marked = stepBattle(near, { rudder: 0, sailLevel: 0, flags: FLAG.ability, target: 0 });
    expect(marked.marked).not.toBe(0);
    expect(marked.events.some((e) => e.type === 'ability' && e.ability === 'blackSpot')).toBe(true);
  });

  // Feature: captain-powers, Property 4. Validates: Requirements 3.1, 3.2
  it('Property 4: battles with powers replay exactly', () => {
    fc.assert(
      fc.property(powerSetup, plan, (setup, p) => {
        const live = playLive(setup, p);
        const replay = runBattle(setup, live.events);
        expect(replay.result).toEqual(live.state.result);
      }),
      { numRuns: 40 },
    );
  }, SLOW);
});
