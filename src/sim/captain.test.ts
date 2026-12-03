import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAPTAIN, HOME_LANDMARKS, TICK_SECONDS, TROOPS } from './balance';
import {
  DEFAULT_INPUT,
  FLAG,
  attackersFightOn,
  createBattle,
  recordInput,
  runBattle,
  sanitizeBattleInput,
  sanitizeEvents,
  stepBattle,
  type BattleInput,
  type BattleSetup,
  type BattleState,
  type InputEvent,
} from './battle';
import {
  canGoAboard,
  canGoAshore,
  captainTroop,
  capturedGround,
  cleanWalk,
  lastLightGround,
  rowTicks,
  startShoreWalk,
  stepShoreWalk,
  strikeHits,
  walkCode,
  walkHeading,
  walkStep,
  type CaptainStructure,
  type ShoreGround,
  type ShoreWalk,
} from './captain';
import type { DefenseType } from './layout';
import { TAU } from './math';
import type { Troop, TroopSide, TroopType } from './troops';

const SLOW = 120_000;
const beachOf = (s: BattleState) => s.setup.island.radius * TROOPS.beach;

const defense = fc.record({
  type: fc.constantFrom<DefenseType>('cannonTower', 'spiritLantern', 'boneCatapult'),
  level: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
  slot: fc.integer({ min: 0, max: 8 }),
});

/** Assaults on forts (some walled) and raids, and sieges, all with a captain; some hulls are weak so the ship sinks. */
const captainSetup: fc.Arbitrary<BattleSetup> = fc
  .record({
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    kind: fc.constantFrom('fort', 'walled', 'raid', 'siege'),
    radius: fc.integer({ min: 28, max: 50 }),
    defenses: fc.array(defense, { minLength: 1, maxLength: 6 }),
    hull: fc.constantFrom(30, 80, 240),
    escorts: fc.constantFrom<Array<'sloop'>>([], ['sloop']),
    boats: fc.integer({ min: 0, max: 1 }),
    seconds: fc.integer({ min: 20, max: 40 }),
  })
  .map((r): BattleSetup => {
    const siege = r.kind === 'siege';
    const living = r.kind === 'raid' || siege;
    const wallR = r.radius * 0.45;
    return {
      seed: r.seed,
      mode: siege ? 'siege' : 'assault',
      island: { radius: r.radius, living, level: 2, seed: r.seed ^ 7, slotCount: 9, mineSlotCount: 3 },
      defenses: r.defenses,
      loadout: { hull: r.hull, cannon: 1, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living', boats: r.boats, escorts: r.escorts, shipClass: 'brig' },
      fleet: { count: siege ? 2 : 1, level: 1 },
      timeLimitSeconds: r.seconds,
      party: { buccaneer: 2, archer: 1, surgeon: 1 },
      garrison: siege ? { buccaneer: 3 } : living ? { buccaneer: 2, archer: 1 } : { rattler: 3, grabber: 1 },
      ...(siege ? { boarders: 2 } : {}),
      ...(r.kind === 'walled' ? { walls: { radius: wallR, gateX: 0, gateZ: wallR, gateHp: 250 } } : {}),
      captain: true,
    };
  });

type Segment = readonly [ticks: number, rudder: number, sail: number, flags: number, walk: number];
type Plan = readonly Segment[];
const FLAGS = [0, FLAG.strike, FLAG.captain, FLAG.strike | FLAG.captain, FLAG.port, FLAG.starboard | FLAG.strike, FLAG.land, FLAG.land | FLAG.captain] as const;

/** Sail in at full sail, press J, then a mix of walking, striking, J, landing and broadsides. */
const plan: fc.Arbitrary<Plan> = fc
  .tuple(
    fc.integer({ min: 60, max: 260 }),
    fc.array(fc.tuple(fc.integer({ min: 1, max: 120 }), fc.constantFrom(-1, 0, 1), fc.integer({ min: 0, max: 2 }), fc.constantFrom(...FLAGS), fc.integer({ min: 0, max: CAPTAIN.walkDirections })), {
      minLength: 2,
      maxLength: 12,
    }),
  )
  .map(([approach, rest]) => [[approach, 0, 2, 0, 0] as const, [1, 0, 0, FLAG.captain, 0] as const, ...rest]);

function inputAt(p: Plan, index: number): BattleInput {
  let left = index;
  for (const [ticks, rudder, sailLevel, flags, walk] of p) {
    if (left < ticks) return { rudder, sailLevel, flags, target: 0, walk };
    left -= ticks;
  }
  const last = p[p.length - 1];
  return last ? { rudder: last[1], sailLevel: last[2], flags: last[3] & ~FLAG.captain, target: 0, walk: last[4] } : DEFAULT_INPUT;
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

const away = (s: BattleState) => s.captain !== null && (s.captain.place === 'rowing' || s.captain.place === 'ashore' || s.captain.place === 'returning');
const insideWall = (x: number, z: number, r: number) => r > 0 && Math.hypot(x, z) < r;
const structureRadius = (type: string) => (type === 'keep' ? TROOPS.keepRadius : type === 'vault' || type === 'powder' ? 1.6 : 2.4);

describe('captain-ashore spec', () => {
  // Feature: captain-ashore, Property 1. Validates: Requirements 4.1
  it('Property 1: the captain stays on his feet\'s ground', () => {
    fc.assert(
      fc.property(captainSetup, plan, (setup, p) => {
        const { problem } = playLive(setup, p, (prev, next) => {
          const me = captainTroop(next.captain, next.troops);
          if (!me) return null;
          const beach = beachOf(next);
          if (Math.hypot(me.x, me.z) > beach + 1e-6) return `off the beach at tick ${next.tick}`;
          const before = captainTroop(prev.captain, prev.troops);
          if (!before) return null;
          const moved = Math.hypot(me.x - before.x, me.z - before.z);
          if (moved > CAPTAIN.speed * TICK_SECONDS + 1e-6) return `moved ${moved} m at tick ${next.tick}`;
          if (moved > 1e-9) {
            for (const s of prev.structures) {
              if (s.destroyed || s.type === 'mine') continue;
              if (Math.hypot(me.x - s.x, me.z - s.z) < structureRadius(s.type) - 1e-6) return `walked into structure ${s.id} at tick ${next.tick}`;
            }
          }
          const r = next.wallRadius;
          if (r > 0 && prev.gate && !prev.gate.destroyed && insideWall(before.x, before.z, r) !== insideWall(me.x, me.z, r)) return `crossed the wall at tick ${next.tick}`;
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 30 },
    );
  }, SLOW);

  // Feature: captain-ashore, Property 2. Validates: Requirements 3.1, 3.3, 3.4, 3.5
  it('Property 2: he goes ashore only when he can, and the helm is unmanned while he is away', () => {
    fc.assert(
      fc.property(captainSetup, plan, (setup, p) => {
        const { problem } = playLive(setup, p, (prev, next, input) => {
          const from = prev.captain!.place;
          const to = next.captain!.place;
          const j = (sanitizeBattleInput(input).flags & FLAG.captain) !== 0;
          const sank = !prev.player.sunk && next.player.sunk;
          if (from === 'aboard' && to === 'rowing' && !sank && !(j && canGoAshore({ ...prev, player: { ...prev.player, ship: next.player.ship } }))) return `rowed off without leave at tick ${next.tick}`;
          if (from === 'ashore' && to === 'returning' && !(j && canGoAboard(prev))) return `rowed back without leave at tick ${next.tick}`;
          if (away(prev)) {
            if (next.events.some((e) => e.type === 'fire' && e.sourceId === prev.player.id)) return `the ship fired with nobody at the helm at tick ${next.tick}`;
            if (!next.player.sunk && next.player.ship.sailLevel !== 0) return `the sails were set with nobody at the helm at tick ${next.tick}`;
          }
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 30 },
    );
  }, SLOW);

  // Feature: captain-ashore, Property 3. Validates: Requirements 4.2, 4.3
  it('Property 3: strikes hit only enemies in front of him and in reach, once a cooldown', () => {
    const troopArb = fc.record({
      id: fc.integer({ min: 2, max: 400 }),
      side: fc.constantFrom<TroopSide>('player', 'island', 'ghost'),
      type: fc.constantFrom<TroopType>('buccaneer', 'rattler', 'archer', 'grabber'),
      x: fc.double({ min: -6, max: 6, noNaN: true }),
      z: fc.double({ min: -6, max: 6, noNaN: true }),
      hp: fc.integer({ min: 0, max: 80 }),
      dead: fc.boolean(),
    });
    fc.assert(
      fc.property(
        fc.array(troopArb, { maxLength: 10 }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.boolean(),
        fc.array(fc.record({ x: fc.double({ min: -6, max: 6, noNaN: true }), z: fc.double({ min: -6, max: 6, noNaN: true }), enemy: fc.boolean(), destroyed: fc.boolean() }), { maxLength: 4 }),
        (raw, facing, siege, rawStructures) => {
          const side: TroopSide = siege ? 'island' : 'player';
          const troops: Troop[] = raw.map((t, i) => ({ ...t, id: 10 + i, maxHp: 80, cooldown: 0, slowedUntil: 0, postX: t.x, postZ: t.z, facing: 0, struckAt: -100 }));
          const structures: CaptainStructure[] = rawStructures.map((s, i) => ({ ...s, id: 100 + i, radius: 2.4, hp: 100 }));
          const hits = strikeHits(0, 0, facing, side, siege, troops, structures, null);
          for (const id of hits.troops) {
            const t = troops.find((o) => o.id === id)!;
            const d = Math.hypot(t.x, t.z);
            const enemy = siege ? t.side === 'ghost' : t.side === 'island';
            if (!enemy || t.dead || t.hp <= 0) return false;
            if (d > CAPTAIN.reach + 0.45 + 1e-9) return false;
            const off = Math.abs(((Math.atan2(t.x, t.z) - hits.facing + 3 * Math.PI) % TAU) - Math.PI);
            if (d >= 0.5 && off > CAPTAIN.arc / 2 + 1e-9) return false;
          }
          if (hits.structure !== null) {
            const s = structures.find((o) => o.id === hits.structure)!;
            if (!s.enemy || s.destroyed || Math.hypot(s.x, s.z) - s.radius > CAPTAIN.reach + 1e-9) return false;
          }
          return true;
        },
      ),
      { numRuns: 300 },
    );
    // And in whole battles: never two strikes inside one cooldown, and his own side never loses health to a strike alone.
    fc.assert(
      fc.property(captainSetup, plan, (setup, p) => {
        let lastStrike = -Infinity;
        const { problem } = playLive(setup, p, (_prev, next) => {
          for (const e of next.events) {
            if (e.type !== 'strike' || e.troop !== 'captain') continue;
            if (next.tick - lastStrike < Math.round(CAPTAIN.strikeSeconds / TICK_SECONDS)) return `two strikes ${next.tick - lastStrike} ticks apart`;
            lastStrike = next.tick;
          }
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 20 },
    );
  }, SLOW);

  // Feature: captain-ashore, Property 4. Validates: Requirements 6.1, 6.2, 6.3
  it('Property 4: an assault lasts while anyone of the attacking side fights on', () => {
    fc.assert(
      fc.property(captainSetup, plan, (setup, p) => {
        const { state } = playLive(setup, p);
        if (state.setup.mode !== 'assault' || state.result?.reason !== 'sunk') return true;
        return state.player.sunk && !attackersFightOn(state.captain!, state.troops, state.landing, state.escorts);
      }),
      { numRuns: 40 },
    );
  }, SLOW);

  // Feature: captain-ashore, Property 5. Validates: Requirements 5.1, 3.6
  it('Property 5: he abandons ship the tick she sinks', () => {
    fc.assert(
      fc.property(captainSetup, plan, (setup, p) => {
        let due = -1;
        const { problem } = playLive(setup, p, (prev, next) => {
          const c = next.captain!;
          if (!prev.player.sunk && next.player.sunk && (prev.captain!.place === 'aboard' || prev.captain!.place === 'returning')) {
            if (c.place !== 'rowing') return `still ${c.place} when she sank at tick ${next.tick}`;
            if (Math.hypot(c.x, c.z) > beachOf(next) + 1e-6) return `rowing for a point off the beach`;
            if (c.until !== next.tick + rowTicks(Math.hypot(c.x - c.fromX, c.z - c.fromZ))) return `the wrong rowing time`;
            due = c.until;
          }
          if (due > 0 && next.tick === due && c.place !== 'ashore' && !next.result) return `not ashore when the boat was due at tick ${next.tick}`;
          // Nothing hits him in the boat: he has no troop to hit.
          if (c.place === 'rowing' && captainTroop(c, next.troops)) return 'a troop in the boat';
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 40 },
    );
  }, SLOW);

  // Feature: captain-ashore, Property 6. Validates: Requirement 7.3
  it('Property 6: old setups play exactly as before', () => {
    fc.assert(
      fc.property(captainSetup, plan, (withCaptain, p) => {
        const { captain: _c, ...old } = withCaptain;
        void _c;
        const plain = playLive(old, p.map(([t, r, s, f]) => [t, r, s, f & ~(FLAG.captain | FLAG.strike), 0] as const));
        const noisy = playLive(old, p.map(([t, r, s, f, w]) => [t, r, s, f | FLAG.captain | FLAG.strike, w || 1] as const));
        expect(noisy.state).toEqual(plain.state);
        expect(plain.state.captain).toBeNull();
        // An old setup's assault ends the tick the ship sinks.
        if (plain.state.setup.mode === 'assault' && plain.state.player.sunk) expect(plain.state.result?.reason === 'sunk' || plain.state.result?.reason === 'destroyed').toBe(true);
      }),
      { numRuns: 25 },
    );
  }, SLOW);

  // Feature: captain-ashore, Property 7. Validates: Requirement 7.1
  it('Property 7: battles with a captain replay exactly', () => {
    fc.assert(
      fc.property(captainSetup, plan, (setup, p) => {
        const live = playLive(setup, p);
        const replay = runBattle(setup, JSON.parse(JSON.stringify(live.events)));
        expect(replay).toEqual(live.state);
      }),
      { numRuns: 25 },
    );
  }, SLOW);

  // Feature: captain-ashore, Property 8. Validates: Requirement 7.2
  it('Property 8: untrusted walk codes and events are cleaned', () => {
    const anything = fc.oneof(fc.double(), fc.integer({ min: -100, max: 200 }), fc.constant(Number.NaN), fc.constant(Infinity), fc.string(), fc.constant(null));
    fc.assert(
      fc.property(anything, (raw) => {
        const walk = sanitizeBattleInput({ rudder: 0, sailLevel: 1, flags: 0, walk: raw as number }).walk;
        return Number.isInteger(walk) && walk >= 0 && walk <= CAPTAIN.walkDirections && cleanWalk(raw) === walk;
      }),
      { numRuns: 300 },
    );
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.array(anything, { maxLength: 8 }), anything), { maxLength: 30 }), (raw) => {
        const out = sanitizeEvents(raw);
        const shaped = raw.filter((e) => Array.isArray(e) && e.length >= 4 && e.length <= 6 && e.every((v) => typeof v === 'number') && Number.isFinite(e[0]));
        if (out.length !== shaped.length) return false;
        for (let i = 0; i < out.length; i++) {
          const e = out[i]!;
          if (e.length !== 5 && e.length !== 6) return false;
          if (e.length === 6 && !(Number.isInteger(e[5]) && e[5]! >= 1 && e[5]! <= CAPTAIN.walkDirections)) return false;
          if (i > 0 && e[0] < out[i - 1]![0]) return false;
        }
        return true;
      }),
      { numRuns: 300 },
    );
  });

  // Feature: captain-ashore, Property 9. Validates: Requirements 4.5, 4.6
  it("Property 9: a fallen captain isn't lost crew, and the helm comes back", () => {
    fc.assert(
      fc.property(captainSetup, plan, (setup, p) => {
        const { state, problem } = playLive(setup, p, (prev, next, input) => {
          if (prev.captain!.place === 'fallen' && !prev.player.sunk && !next.player.sunk && next.player.ship.sailLevel !== sanitizeBattleInput(input).sailLevel) return `the helm ignored the sail order at tick ${next.tick}`;
          return null;
        });
        expect(problem).toBeNull();
        const lost = state.result?.lost;
        expect(lost?.ship.captain).toBeUndefined();
        expect(lost?.island.captain).toBeUndefined();
      }),
      { numRuns: 30 },
    );
  }, SLOW);

  // Feature: captain-ashore, Property 10. Validates: Requirements 2.3
  it('Property 10: at sea he stays on the island', () => {
    fc.assert(
      fc.property(
        fc.record({ x: fc.double({ min: -2000, max: 2000, noNaN: true }), z: fc.double({ min: -2000, max: 2000, noNaN: true }), radius: fc.integer({ min: 15, max: 80 }) }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: CAPTAIN.walkDirections + 3 }), fc.double({ min: 0, max: 0.1, noNaN: true })), { minLength: 1, maxLength: 200 }),
        (spot, bearing, steps) => {
          const island = { id: 1, ...spot };
          const ship = { x: island.x + Math.sin(bearing) * (island.radius + 20), z: island.z + Math.cos(bearing) * (island.radius + 20) };
          let walk: ShoreWalk | null = startShoreWalk(island, ship);
          while (walk && walk.place === 'rowing') walk = stepShoreWalk(walk, island, 0, 0.1);
          const beach = island.radius * TROOPS.beach;
          for (const [code, dt] of steps) {
            const before: ShoreWalk = walk!;
            walk = stepShoreWalk(before, island, code, dt);
            if (!walk) return false;
            const d = Math.hypot(walk.x - island.x, walk.z - island.z);
            if (d > beach + 1e-6 || d < CAPTAIN.keepRadius - 1e-6) return false;
            if (Math.hypot(walk.x - before.x, walk.z - before.z) > CAPTAIN.speed * dt + 1e-6) return false;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });

  // Feature: captain-ashore, Property 12. Validates: Requirements 2.7, 2.8
  it('Property 12: at sea he walks round what stands, and through a wall only at its gate', () => {
    fc.assert(
      fc.property(
        fc.record({ x: fc.double({ min: -2000, max: 2000, noNaN: true }), z: fc.double({ min: -2000, max: 2000, noNaN: true }), radius: fc.integer({ min: 15, max: 80 }) }),
        fc.array(fc.record({ angle: fc.double({ min: 0, max: TAU, noNaN: true }), frac: fc.double({ min: 0, max: 1, noNaN: true }), radius: fc.double({ min: 0.5, max: 7, noNaN: true }) }), { maxLength: 14 }),
        fc.option(fc.record({ frac: fc.double({ min: 0.25, max: 0.8, noNaN: true }), gate: fc.double({ min: 0, max: TAU, noNaN: true }) }), { nil: undefined }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: CAPTAIN.walkDirections + 3 }), fc.double({ min: 0, max: 0.1, noNaN: true })), { minLength: 1, maxLength: 240 }),
        (spot, things, wall, bearing, steps) => {
          const island = { id: 1, ...spot };
          const beach = island.radius * TROOPS.beach;
          const blocks = things.map((b) => ({ x: Math.sin(b.angle) * b.frac * beach, z: Math.cos(b.angle) * b.frac * beach, radius: b.radius }));
          const wallRadius = wall ? Math.max(CAPTAIN.keepRadius + 1, wall.frac * beach) : 0;
          const gate = wall ? { x: Math.sin(wall.gate) * wallRadius, z: Math.cos(wall.gate) * wallRadius, hp: 0, maxHp: 1, destroyed: true } : null;
          const ground: ShoreGround = { blocks, wallRadius, gate };
          const ship = { x: island.x + Math.sin(bearing) * (island.radius + 20), z: island.z + Math.cos(bearing) * (island.radius + 20) };
          let walk: ShoreWalk | null = startShoreWalk(island, ship, ground);
          while (walk && walk.place === 'rowing') walk = stepShoreWalk(walk, island, 0, 0.1, ground);
          const inWall = (x: number, z: number) => wallRadius > 0 && Math.hypot(x, z) < wallRadius;
          for (const [code, dt] of steps) {
            const before: ShoreWalk = walk!;
            walk = stepShoreWalk(before, island, code, dt, ground);
            if (!walk) return false;
            const [bx, bz, ax, az] = [before.x - island.x, before.z - island.z, walk.x - island.x, walk.z - island.z];
            // Into nothing he wasn't already standing in.
            for (const b of blocks) if (Math.hypot(bx - b.x, bz - b.z) >= b.radius - 1e-6 && Math.hypot(ax - b.x, az - b.z) < b.radius - 1e-6) return false;
            // Across the wall only through the gate.
            if (gate && inWall(bx, bz) !== inWall(ax, az) && Math.hypot(ax - gate.x, az - gate.z) > TROOPS.gateHalfWidth + 1e-6) return false;
            if (Math.hypot(ax - bx, az - bz) > CAPTAIN.speed * dt + 1e-6) return false;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
  // The owner's report (Dec 3): ashore on Last Light he walked into the barracks. Now he stops at its yard.
  it('on Last Light he walks up to the barracks yard and no farther', () => {
    const home = { id: 0, x: 0, z: 0, radius: 60 };
    const barracks = HOME_LANDMARKS.find((l) => l.name === 'barracks')!;
    const ground = lastLightGround([]);
    // Start west of the barracks and walk east (heading π/2 points along +X) straight at it.
    let walk: ShoreWalk = { islandId: 0, place: 'ashore', left: 0, total: 0, x: barracks.x - 12, z: barracks.z, fromX: 0, fromZ: 0, facing: 0, moving: false };
    const east = walkCode(Math.PI / 2);
    for (let i = 0; i < 120; i++) walk = stepShoreWalk(walk, home, east, TICK_SECONDS, ground)!;
    expect(Math.hypot(walk.x - barracks.x, walk.z - barracks.z)).toBeGreaterThanOrEqual(barracks.walkRadius - 1e-6);
  });
  it('a tower built where he stands lets him walk out, but not back in', () => {
    const home = { id: 0, x: 0, z: 0, radius: 60 };
    const ground = lastLightGround([{ x: 20, z: 0 }]);
    let walk: ShoreWalk = { islandId: 0, place: 'ashore', left: 0, total: 0, x: 20.5, z: 0, fromX: 0, fromZ: 0, facing: 0, moving: false };
    for (let i = 0; i < 30; i++) walk = stepShoreWalk(walk, home, walkCode(Math.PI / 2), TICK_SECONDS, ground)!;
    expect(walk.x).toBeGreaterThan(20 + CAPTAIN.towerClear);
    for (let i = 0; i < 60; i++) walk = stepShoreWalk(walk, home, walkCode(-Math.PI / 2), TICK_SECONDS, ground)!;
    expect(Math.hypot(walk.x - 20, walk.z)).toBeGreaterThanOrEqual(CAPTAIN.towerClear - 1e-6);
  });
  it("a captured fort's open gate is where its wall ring is", () => {
    const g = capturedGround({ id: 3, kind: 'haunted', name: 'Test', x: 0, z: 0, radius: 40, seed: 77 } as never);
    expect(g.wallRadius).toBeGreaterThan(CAPTAIN.keepRadius);
    expect(g.gate?.destroyed).toBe(true);
    expect(Math.hypot(g.gate!.x, g.gate!.z)).toBeCloseTo(g.wallRadius, 6);
  });
  // Property 1's first counterexample: a push out of a tower's circle made a step 0.17338 m long,
  // past his 0.17333 m a tick. Sliding now drops the step's inward part, which never lengthens it.
  it('walking into a tower slides round it without lengthening the step', () => {
    const ground = { beach: 30, wallRadius: 0, gate: null, blocks: [{ x: 0, z: 3, radius: 2.4 }] };
    const step = CAPTAIN.speed * TICK_SECONDS;
    let x = 0.3;
    let z = 0.5;
    for (let i = 0; i < 60; i++) {
      const p = walkStep(x, z, 0.1, step, ground);
      expect(Math.hypot(p.x - x, p.z - z)).toBeLessThanOrEqual(step + 1e-9);
      expect(Math.hypot(p.x, p.z - 3)).toBeGreaterThanOrEqual(2.4 - 1e-6);
      x = p.x;
      z = p.z;
    }
    // He got past it rather than stopping dead.
    expect(x).toBeGreaterThan(1.5);
  });

  it('walk codes name 64 directions and round-trip', () => {
    for (let code = 1; code <= CAPTAIN.walkDirections; code++) expect(walkCode(walkHeading(code)!)).toBe(code);
    expect(walkHeading(0)).toBeNull();
  });
});

describe('captain-ashore examples', () => {
  /** A raid on a living island, the ship parked by the beach, the captain ashore. */
  function ashore(extra: Partial<BattleSetup> = {}): BattleState {
    const setup: BattleSetup = {
      seed: 11,
      mode: 'assault',
      island: { radius: 36, living: true, level: 1, seed: 3, slotCount: 6, mineSlotCount: 3 },
      defenses: [],
      loadout: { hull: 200, cannon: 1, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' },
      fleet: { count: 0, level: 1 },
      timeLimitSeconds: 120,
      garrison: { buccaneer: 1 },
      captain: true,
      ...extra,
    };
    let state = createBattle(setup);
    // Park the ship 10 m off the shore and send him over the side.
    const shoreR = 36 + 10 + 8;
    state = { ...state, player: { ...state.player, ship: { ...state.player.ship, x: 0, z: shoreR, speed: 0, sail: 0, sailLevel: 0 } } };
    state = stepBattle(state, { rudder: 0, sailLevel: 0, flags: FLAG.captain });
    expect(state.captain?.place).toBe('rowing');
    while (state.captain?.place === 'rowing') state = stepBattle(state, { rudder: 0, sailLevel: 0, flags: 0 });
    expect(state.captain?.place).toBe('ashore');
    return state;
  }

  it('the captain lands and cuts down a defender who comes for him', () => {
    let state = ashore();
    const towardCentre = (s: BattleState) => {
      const me = captainTroop(s.captain, s.troops)!;
      return walkCode(Math.atan2(-me.x, -me.z));
    };
    let fell = false;
    for (let i = 0; i < 900 && !fell && !state.result; i++) {
      state = stepBattle(state, { rudder: 0, sailLevel: 0, flags: FLAG.strike, walk: i % 2 === 0 ? towardCentre(state) : 0 });
      fell = state.troops.some((t) => t.side === 'island' && t.dead);
    }
    expect(fell).toBe(true);
    expect(captainTroop(state.captain, state.troops)).not.toBeNull();
  });

  it('a sunk ship with the captain ashore keeps the assault going; an old setup ends at once', () => {
    const state = ashore();
    const sunk = stepBattle({ ...state, player: { ...state.player, hp: 0 } }, { rudder: 0, sailLevel: 0, flags: 0 });
    expect(sunk.player.sunk).toBe(true);
    expect(sunk.result).toBeNull();
    const { captain: _c, ...old } = state.setup;
    void _c;
    const plain = createBattle(old);
    const gone = stepBattle({ ...plain, player: { ...plain.player, hp: 0 } }, { rudder: 0, sailLevel: 0, flags: 0 });
    expect(gone.result?.reason).toBe('sunk');
  });

  it('J inland does nothing; J at the shore rows him back aboard with his health', () => {
    let state = ashore();
    const me = captainTroop(state.captain, state.troops)!;
    const walkIn = walkCode(Math.atan2(-me.x, -me.z));
    for (let i = 0; i < 90; i++) state = stepBattle(state, { rudder: 0, sailLevel: 0, flags: 0, walk: walkIn });
    expect(canGoAboard(state)).toBe(false);
    const inland = stepBattle(state, { rudder: 0, sailLevel: 0, flags: FLAG.captain });
    expect(inland.captain?.place).toBe('ashore');
    const walkOut = walkCode(Math.atan2(me.x, me.z));
    for (let i = 0; i < 120; i++) state = stepBattle(state, { rudder: 0, sailLevel: 0, flags: 0, walk: walkOut });
    expect(canGoAboard(state)).toBe(true);
    const hp = captainTroop(state.captain, state.troops)!.hp;
    state = stepBattle(state, { rudder: 0, sailLevel: 0, flags: FLAG.captain });
    expect(state.captain?.place).toBe('returning');
    expect(state.captain?.hp).toBe(hp);
    expect(state.troops.some((t) => t.type === 'captain')).toBe(false);
  });
});
