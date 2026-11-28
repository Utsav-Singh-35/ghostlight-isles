import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ECONOMY, FLEET, TROOPS, WEAPONS } from './balance';
import { spaceFor } from './base';
import { DEFAULT_INPUT, FLAG, createBattle, recordInput, runBattle, stepBattle, type BattleInput, type BattleSetup, type BattleState, type InputEvent } from './battle';
import { SHIP_CLASSES, type ShipClass } from './fleet';
import type { DefenseType } from './layout';
import { createProfile, loadoutOf, type Profile } from './profile';
import { collisionRadius } from './world';

const SLOW = 60_000;
const shipClass = fc.constantFrom<ShipClass>(...SHIP_CLASSES);
const defense = fc.record({
  type: fc.constantFrom<DefenseType>('cannonTower', 'spiritLantern', 'boneCatapult', 'mine'),
  level: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
  slot: fc.integer({ min: 0, max: 8 }),
});

/** Random battles with a flagship class, escorts and the new weapons, in either mode. */
const fleetSetup: fc.Arbitrary<BattleSetup> = fc
  .record({
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    siege: fc.boolean(),
    living: fc.boolean(),
    radius: fc.integer({ min: 28, max: 60 }),
    defenses: fc.array(defense, { maxLength: 8 }),
    shipClass,
    escorts: fc.array(shipClass, { maxLength: 2 }),
    harpoon: fc.integer({ min: 0, max: 3 }),
    rockets: fc.integer({ min: 0, max: 3 }),
    fleet: fc.integer({ min: 0, max: 3 }),
    garrison: fc.record({ rattler: fc.integer({ min: 0, max: 4 }) }, { requiredKeys: [] }),
    seconds: fc.integer({ min: 20, max: 45 }),
  })
  .map((r) => ({
    seed: r.seed,
    mode: r.siege ? 'siege' : 'assault',
    island: { radius: r.radius, living: r.siege || r.living, level: 2, seed: r.seed ^ 77, slotCount: 9, mineSlotCount: 3 },
    defenses: r.defenses,
    loadout: { hull: 200, cannon: 1, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living', shipClass: r.shipClass, escorts: r.escorts, harpoon: r.harpoon, rockets: r.rockets },
    fleet: { count: r.siege ? Math.max(1, r.fleet) : r.fleet, level: 1 },
    timeLimitSeconds: r.seconds,
    garrison: r.siege || r.living ? {} : r.garrison,
    party: { buccaneer: 2 },
  }));

/** [ticks, rudder, sail, flags], always sailing in first. */
const plan = fc
  .tuple(
    fc.integer({ min: 60, max: 300 }),
    fc.array(fc.tuple(fc.integer({ min: 1, max: 120 }), fc.constantFrom(-1, 0, 1), fc.integer({ min: 0, max: 2 }), fc.constantFrom(0, FLAG.harpoon, FLAG.rockets, FLAG.harpoon | FLAG.rockets | FLAG.port, FLAG.land | FLAG.rockets)), { maxLength: 8 }),
  )
  .map(([approach, rest]) => [[approach, 0, 2, FLAG.harpoon] as const, ...rest]);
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

describe('fleet spec: ships and weapons', () => {
  // Feature: fleet, Property 2. Validates: Requirements 2.1, 2.2
  it('Property 2: classes change the ship as the table says', () => {
    fc.assert(
      fc.property(shipClass, fc.integer({ min: 1, max: 3 }), fc.integer({ min: 1, max: 3 }), (cls, hull, cannon) => {
        const base = createProfile('0123456789abcdef', 'T', '', 0);
        const profile: Profile = { ...base, weapons: { ...base.weapons, hull, cannon }, fleet: { ships: ['brig', cls], flagship: 1, escorts: [0] } };
        const loadout = loadoutOf(profile);
        const c = FLEET.classes[cls];
        expect(loadout.shipClass).toBe(cls);
        expect(loadout.hull).toBe(Math.round(ECONOMY.hull[hull - 1]! * c.hull));
        expect(loadout.escorts).toEqual(['brig']);
        expect(spaceFor(profile).ship).toBe(Math.max(2, TROOPS.shipSpace[hull - 1]! + c.space));
        // The broadside's shots, seen in a battle's first volley.
        const setup: BattleSetup = {
          seed: 1,
          mode: 'assault',
          island: { radius: 30, living: true, level: 1, seed: 2, slotCount: 6, mineSlotCount: 3 },
          defenses: [{ type: 'cannonTower', level: 1, slot: 0 }],
          loadout: { ...loadout, escorts: [] },
          fleet: { count: 0, level: 1 },
          timeLimitSeconds: 20,
        };
        const before = createBattle(setup);
        const after = stepBattle(before, { rudder: 0, sailLevel: 0, flags: FLAG.port | FLAG.starboard, target: 0 });
        const fired = after.shots.filter((s) => s.kind === 'ball').length;
        expect(fired).toBe(2 * Math.max(2, WEAPONS.cannon.balls[cannon - 1]! + c.balls));
      }),
      { numRuns: 120 },
    );
  });

  // Feature: fleet, Property 3. Validates: Requirement 3.2
  it('Property 3: escorts keep to the sea and fight only the enemy', () => {
    fc.assert(
      fc.property(fleetSetup.filter((s) => (s.loadout.escorts ?? []).length > 0), plan, (setup, p) => {
        const { problem } = playLive(setup, p, (prev, next) => {
          const island = next.arena.islands[0]!;
          for (const e of next.escorts) {
            if (Math.hypot(e.ship.x, e.ship.z) < collisionRadius(island) - 1e-6) return `escort ${e.id} ran aground`;
            if (Math.hypot(e.ship.x, e.ship.z) > next.arena.radius + 1e-6) return `escort ${e.id} left the arena`;
          }
          const escortIds = new Set(next.escorts.map((e) => e.id));
          const enemies = new Set([...prev.structures.filter((s) => s.type !== 'mine').map((s) => s.id), ...prev.ghosts.map((g) => g.id)]);
          for (const ev of next.events) {
            if (ev.type !== 'fire' || !escortIds.has(ev.sourceId)) continue;
            if (ev.side !== 'player' || ev.targetId === null || !enemies.has(ev.targetId)) return `escort ${ev.sourceId} fired at ${ev.targetId}`;
            if (setup.mode === 'siege' && prev.structures.some((s) => s.id === ev.targetId)) return 'an escort fired at Last Light';
          }
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 40 },
    );
  }, SLOW);

  // Feature: fleet, Property 4. Validates: Requirements 4.1, 4.2
  it('Property 4: the new weapons fire only when they can', () => {
    fc.assert(
      fc.property(fleetSetup, plan, (setup, p) => {
        const { problem } = playLive(setup, p, (prev, next, input) => {
          for (const ev of next.events) {
            if (ev.type !== 'fire' || ev.sourceId !== prev.player.id) continue;
            if (ev.kind === 'harpoon') {
              if (!(input.flags & FLAG.harpoon) || !setup.loadout.harpoon || prev.harpoonCooldown > 1) return 'the harpoon fired when it could not';
              if (ev.targetId === null) return 'the harpoon fired at nothing';
            }
            if (ev.kind === 'rocket') {
              if (!(input.flags & FLAG.rockets) || !setup.loadout.rockets || prev.rocketCooldown > 1) return 'rockets fired when they could not';
              if (ev.targetId === null) return 'rockets fired at nothing';
            }
          }
          // Rockets never hurt the player's own troops: in an assault the party, in a siege the garrison.
          const own = setup.mode === 'siege' ? 'island' : 'player';
          const rocketsLanded = next.events.some((ev) => ev.type === 'land' && ev.kind === 'rocket');
          if (rocketsLanded) {
            for (const t of next.troops) {
              const before = prev.troops.find((o) => o.id === t.id);
              if (before && t.side === own && t.hp < before.hp && !next.events.some((ev) => ev.type === 'strike' || ev.type === 'blast' || (ev.type === 'land' && ev.kind !== 'rocket'))) {
                return `a rocket hurt troop ${t.id} of the player's own side`;
              }
            }
          }
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 40 },
    );
  }, SLOW);

  // Feature: fleet, Property 5. Validates: the fairness pillar
  it('Property 5: battles with fleets replay exactly', () => {
    fc.assert(
      fc.property(fleetSetup, plan, (setup, p) => {
        const live = playLive(setup, p);
        const replay = runBattle(setup, live.events);
        expect(replay.result).toEqual(live.state.result);
        expect(replay.escorts).toEqual(live.state.escorts);
        expect(replay.structures).toEqual(live.state.structures);
      }),
      { numRuns: 40 },
    );
  }, SLOW);

  it('a setup without fleet fields sails a lone brig, as before', () => {
    const plain = createBattle({
      seed: 3,
      mode: 'assault',
      island: { radius: 30, living: true, level: 1, seed: 2, slotCount: 6, mineSlotCount: 3 },
      defenses: [],
      loadout: { hull: 160, cannon: 1, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' },
      fleet: { count: 0, level: 1 },
      timeLimitSeconds: 20,
    });
    expect(plain.escorts).toEqual([]);
    expect(plain.setup.loadout.shipClass).toBeUndefined();
  });
});

