import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAPTAIN, HOME_LANDMARKS, SHAPES, TROOPS, WORLD } from './balance';
import { DEFAULT_INPUT, FLAG, createBattle, recordInput, runBattle, sanitizeSetup, stepBattle, type BattleInput, type BattleSetup, type BattleState, type InputEvent } from './battle';
import { fortSetup, type DefenseType } from './layout';
import { hashSeed } from './rng';
import { PLOT_IDS, cleanShape, homeShape, hullDiscs, insideDiscs, islandShape, joins, landDiscs, landingSpot, shapeReach, shoreGap, toLand, type IslandShape } from './shape';
import { generateWorld, resolveCollisions, shapeWorld, withHomeShape, type World } from './world';

const SLOW = 120_000;
const real = (min: number, max: number) => fc.double({ noNaN: true, noDefaultInfinity: true, min, max });
const seed = fc.integer({ min: 0, max: 0xffffffff });

/** Shapes as the game makes them: from a seed, or Last Light with some of its plots. */
const madeShape: fc.Arbitrary<IslandShape | undefined> = fc.oneof(
  fc.tuple(seed, real(15, 80), real(1, 3)).map(([s, r, room]) => islandShape(s, r, r * room)),
  fc.subarray([...PLOT_IDS]).map((plots) => homeShape(plots)),
);
/** Raw shapes from anywhere: junk, numbers out of range, hills touching nothing. */
const rawShape = fc.oneof(
  fc.record({ hills: fc.array(fc.oneof(fc.record({ x: real(-3, 3), z: real(-3, 3), r: real(-0.5, 1.5), h: real(-1, 2) }), fc.constant(null), fc.string(), fc.record({ x: fc.constant(Number.NaN), z: real(0, 1), r: real(0, 1), h: real(0, 1) })), { maxLength: 16 }) }),
  fc.constant(null),
  fc.constant({ hills: 'many' }),
  fc.string(),
);

const SHAPED: World = shapeWorld(generateWorld(hashSeed(WORLD.defaultSeed)));

describe('island-shapes spec: shapes', () => {
  // Feature: island-shapes, Property 1. Validates: Requirements 1.1, 1.2, 1.3
  it('Property 1: shapes are one piece and keep their limits', () => {
    fc.assert(
      fc.property(seed, real(15, 80), real(0.5, 3.5), (s, radius, room) => {
        const limit = radius * room;
        const shape = islandShape(s, radius, limit);
        if (!shape) return true;
        if (shape.hills.length > SHAPES.maxHills) return false;
        if (shape.hills.some((h, i) => !joins(h, shape.hills.slice(0, i)))) return false;
        const reach = shapeReach(shape);
        return reach <= SHAPES.maxReach + 1e-9 && reach * radius <= Math.max(radius, limit) + 1e-6;
      }),
      { numRuns: 200 },
    );
  });

  // Feature: island-shapes, Property 2. Validates: Requirements 1.2, 4.7
  it('Property 2: the standard sea keeps its islands apart', () => {
    const round = generateWorld(hashSeed(WORLD.defaultSeed));
    const dock = { x: 0, z0: WORLD.homeIslandRadius * 0.8, z1: WORLD.homeIslandRadius * 1.3 };
    const barracks = HOME_LANDMARKS.find((l) => l.name === 'barracks')!;
    const spawn = round.spawn;
    expect(SHAPED.islands.filter((i) => i.shape).length).toBeGreaterThan(6);
    for (let mask = 0; mask < 1 << PLOT_IDS.length; mask++) {
      const plots = PLOT_IDS.filter((_, k) => mask & (1 << k));
      const world = withHomeShape(SHAPED, homeShape(plots));
      world.islands.forEach((island, k) => {
        const was = round.islands[k]!;
        expect([island.x, island.z, island.radius, island.seed]).toEqual([was.x, was.z, was.radius, was.seed]);
      });
      for (let a = 0; a < world.islands.length; a++) {
        for (let b = a + 1; b < world.islands.length; b++) {
          const A = world.islands[a]!;
          const B = world.islands[b]!;
          for (const da of landDiscs(A.radius, A.shape, 1, A)) {
            for (const db of landDiscs(B.radius, B.shape, 1, B)) {
              const apart = Math.hypot(da.x - db.x, da.z - db.z) - da.r - db.r;
              if (apart < SHAPES.clearance - 1e-6) throw new Error(`${A.name} and ${B.name} come within ${apart.toFixed(1)} m (plots ${plots.join(',')})`);
            }
          }
        }
      }
      const home = world.islands[0]!;
      for (const hill of landDiscs(home.radius, home.shape, 1).slice(1)) {
        const dz = Math.min(Math.max(hill.z, dock.z0), dock.z1);
        expect(Math.hypot(hill.x - dock.x, hill.z - dz)).toBeGreaterThan(hill.r);
        expect(Math.hypot(hill.x - barracks.x, hill.z - barracks.z)).toBeGreaterThan(hill.r + barracks.radius);
      }
      expect(shoreGap(hullDiscs(home.radius, home.shape), spawn.x, spawn.z)).toBeGreaterThan(5);
    }
  });

  // Feature: island-shapes, Property 3. Validates: Requirement 3.1
  it('Property 3: points go to the beach', () => {
    fc.assert(
      fc.property(madeShape, real(15, 80), real(-250, 250), real(-250, 250), (shape, radius, x, z) => {
        const beach = landDiscs(radius, shape, TROOPS.beach);
        const p = toLand(x, z, beach);
        if (!insideDiscs(beach, p.x, p.z, -1e-6)) return false;
        if (insideDiscs(beach, x, z)) return p.x === x && p.z === z;
        return Math.hypot(p.x - x, p.z - z) <= shoreGap(beach, x, z) + 1e-6;
      }),
      { numRuns: 200 },
    );
  });

  // Feature: island-shapes, Property 4. Validates: Requirement 2.1
  it('Property 4: ships stay out of the land', () => {
    fc.assert(
      fc.property(madeShape, real(15, 80), real(-500, 500), real(-500, 500), real(-200, 200), real(-200, 200), real(-Math.PI, Math.PI), real(0, 14), (shape, radius, ix, iz, dx, dz, heading, speed) => {
        const world: World = { seed: 1, radius: 5000, islands: [{ id: 0, name: 'test', kind: 'haunted', x: ix, z: iz, radius, seed: 1, ...(shape ? { shape } : {}) }], spawn: { x: 0, z: 0, heading: 0 } };
        const ship = resolveCollisions(world, { x: ix + dx, z: iz + dz, heading, speed, sailLevel: 2, sail: 1, rudder: 0 });
        return hullDiscs(radius, shape, { x: ix, z: iz }).every((d) => Math.hypot(ship.x - d.x, ship.z - d.z) >= d.r - 1e-6);
      }),
      { numRuns: 300 },
    );
  });

  // Feature: island-shapes, Property 5. Validates: Requirement 3.1
  it('Property 5: landing points are on the beach', () => {
    fc.assert(
      fc.property(madeShape, real(15, 80), real(-Math.PI, Math.PI), real(0, 200), (shape, radius, angle, off) => {
        const hull = hullDiscs(radius, shape);
        const beach = landDiscs(radius, shape, TROOPS.beach);
        // A ship somewhere off the island.
        let x = Math.sin(angle) * (radius * 3 + off);
        let z = Math.cos(angle) * (radius * 3 + off);
        if (shoreGap(hull, x, z) < 0) return true;
        const p = landingSpot(beach, x, z, 0.95);
        return insideDiscs(beach, p.x, p.z, -1e-6);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: island-shapes, Property 10. Validates: Requirement 3.5
  it('Property 10: malformed shapes are cleaned', () => {
    fc.assert(
      fc.property(rawShape, (raw) => {
        const setup = sanitizeSetup({ ...BASE_RAID, island: { ...BASE_RAID.island, shape: raw as never } });
        const shape = setup.island.shape;
        if (shape) {
          if (shape.hills.length === 0 || shape.hills.length > SHAPES.maxHills) return false;
          for (const [i, h] of shape.hills.entries()) {
            if (![h.x, h.z, h.r, h.h].every(Number.isFinite)) return false;
            if (h.r < 0.08 || h.r > 0.9 || h.h < 0.05 || h.h > 1.5) return false;
            if (Math.hypot(h.x, h.z) + h.r > SHAPES.maxReach + 1e-9) return false;
            if (!joins(h, shape.hills.slice(0, i))) return false;
          }
        }
        expect(cleanShape(raw)).toEqual(shape);
        let state = createBattle(setup);
        for (let t = 0; t < 30; t++) state = stepBattle(state, { rudder: 0, sailLevel: 2, flags: FLAG.port });
        return state.tick === 30;
      }),
      { numRuns: 200 },
    );
  });
});

const BASE_RAID: BattleSetup = {
  seed: 5,
  mode: 'assault',
  island: { radius: 40, living: true, level: 2, seed: 9, slotCount: 9, mineSlotCount: 3 },
  defenses: [{ type: 'cannonTower', level: 1, slot: 0 }],
  loadout: { hull: 200, cannon: 1, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' },
  fleet: { count: 1, level: 1 },
  timeLimitSeconds: 30,
};

const defense = fc.record({
  type: fc.constantFrom<DefenseType>('cannonTower', 'spiritLantern', 'boneCatapult', 'mine'),
  level: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
  slot: fc.integer({ min: 0, max: 8 }),
});

/** Battles on shaped islands: forts of the standard sea, raids on a seeded coastline, and sieges of Last Light with land. */
const shapedSetup: fc.Arbitrary<BattleSetup> = fc
  .record({
    seed,
    kind: fc.constantFrom('fort', 'raid', 'siege'),
    fort: fc.integer({ min: 1, max: SHAPED.islands.length - 1 }),
    shapeSeed: seed,
    plots: fc.subarray([...PLOT_IDS], { minLength: 1 }),
    radius: real(30, 55),
    hull: fc.constantFrom(40, 120, 260),
    boats: fc.integer({ min: 0, max: 1 }),
    escorts: fc.constantFrom<Array<'sloop'>>([], ['sloop']),
    defenses: fc.array(defense, { minLength: 1, maxLength: 6 }),
  })
  .map((r): BattleSetup => {
    const loadout = { hull: r.hull, cannon: 1, salt: 1, barrel: 1, bats: 0, mortar: 1, gunner: 'living' as const, navigator: 'living' as const, boats: r.boats, escorts: r.escorts };
    const party = { buccaneer: 2, archer: 1, surgeon: 1 };
    if (r.kind === 'fort') return { ...fortSetup(SHAPED.islands[r.fort]!, loadout, r.seed, party), captain: true, timeLimitSeconds: 40 };
    if (r.kind === 'raid') {
      const shape = islandShape(r.shapeSeed, r.radius, r.radius * 2.4);
      return { seed: r.seed, mode: 'assault', island: { radius: r.radius, living: true, level: 2, seed: r.shapeSeed, slotCount: 9, mineSlotCount: 3, ...(shape ? { shape } : {}) }, defenses: r.defenses, loadout, fleet: { count: 0, level: 1 }, timeLimitSeconds: 40, party, garrison: { buccaneer: 2 }, captain: true };
    }
    const shape = homeShape(r.plots);
    return { seed: r.seed, mode: 'siege', island: { radius: WORLD.homeIslandRadius, living: true, level: 2, seed: 3, slotCount: 12, mineSlotCount: 5, ...(shape ? { shape } : {}) }, defenses: r.defenses, loadout, fleet: { count: 2, level: 1 }, timeLimitSeconds: 40, party, garrison: { buccaneer: 2, deckhand: 1 }, boarders: 2, captain: true };
  });

type Segment = readonly [ticks: number, rudder: number, sail: number, flags: number, walk: number];
const FLAGS = [0, FLAG.land, FLAG.captain, FLAG.strike, FLAG.port | FLAG.starboard, FLAG.land | FLAG.captain, FLAG.mortar] as const;
const plan: fc.Arbitrary<readonly Segment[]> = fc
  .tuple(fc.integer({ min: 60, max: 300 }), fc.array(fc.tuple(fc.integer({ min: 1, max: 150 }), fc.constantFrom(-1, 0, 1), fc.integer({ min: 0, max: 2 }), fc.constantFrom(...FLAGS), fc.integer({ min: 0, max: CAPTAIN.walkDirections })), { minLength: 2, maxLength: 12 }))
  .map(([approach, rest]) => [[approach, 0, 2, 0, 0] as const, [2, 0, 1, FLAG.land | FLAG.captain, 0] as const, ...rest]);

function inputAt(p: readonly Segment[], index: number): BattleInput {
  let left = index;
  for (const [ticks, rudder, sailLevel, flags, walk] of p) {
    if (left < ticks) return { rudder, sailLevel, flags, target: 0, walk };
    left -= ticks;
  }
  const last = p[p.length - 1];
  return last ? { rudder: last[1], sailLevel: last[2], flags: last[3] & ~FLAG.captain, target: 0, walk: last[4] } : DEFAULT_INPUT;
}

function playLive(setup: BattleSetup, p: readonly Segment[], onStep?: (next: BattleState) => string | null) {
  let state = createBattle(setup);
  const events: InputEvent[] = [];
  let last = DEFAULT_INPUT;
  let problem: string | null = null;
  for (let i = 0; !state.result; i++) {
    const input = inputAt(p, i);
    last = recordInput(events, last, state.tick + 1, input);
    state = stepBattle(state, input);
    problem ??= onStep?.(state) ?? null;
  }
  return { state, events, problem };
}

describe('island-shapes spec: battles', () => {
  // Feature: island-shapes, Property 6. Validates: Requirements 3.1, 3.2
  it('Property 6: battles keep to the shape', () => {
    fc.assert(
      fc.property(shapedSetup, plan, (setup, p) => {
        const clean = sanitizeSetup(setup);
        const beach = landDiscs(clean.island.radius, clean.island.shape, TROOPS.beach);
        const hull = hullDiscs(clean.island.radius, clean.island.shape);
        const { problem } = playLive(setup, p, (s) => {
          for (const t of s.troops) if (!t.dead && !insideDiscs(beach, t.x, t.z, -1e-6)) return `${t.type} ${t.id} off the beach at tick ${s.tick}`;
          if (!s.player.sunk && shoreGap(hull, s.player.ship.x, s.player.ship.z) < -1e-6) return `the flagship inside the land at tick ${s.tick}`;
          return null;
        });
        expect(problem).toBeNull();
      }),
      { numRuns: 25 },
    );
  }, SLOW);

  // Feature: island-shapes, Property 7. Validates: Requirement 3.3
  it('Property 7: battles on shaped islands replay exactly', () => {
    fc.assert(
      fc.property(shapedSetup, plan, (setup, p) => {
        const live = playLive(setup, p);
        expect(runBattle(setup, JSON.parse(JSON.stringify(live.events)))).toEqual(live.state);
      }),
      { numRuns: 25 },
    );
  }, SLOW);

  it('a fort of the standard sea fights on its own coastline', () => {
    const island = SHAPED.islands.find((i) => i.shape && i.shape.hills.length >= 2)!;
    const setup = fortSetup(island, BASE_RAID.loadout, 7);
    expect(setup.island.shape).toEqual(island.shape);
    const state = createBattle(setup);
    const hull = hullDiscs(island.radius, island.shape);
    expect(shoreGap(hull, state.player.ship.x, state.player.ship.z)).toBeGreaterThan(20);
    for (const g of state.ghosts) expect(shoreGap(hull, g.ship.x, g.ship.z)).toBeGreaterThan(0);
  });
});
