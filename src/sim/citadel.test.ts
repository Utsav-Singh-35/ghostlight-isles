import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAPTAIN, CITADEL, PLACEMENT, WORLD } from './balance';
import { lastLightGround, startShoreWalk, stepShoreWalk, type ShoreWalk } from './captain';
import { citadelBlocks, citadelPieces, citadelStands } from './citadel';
import { TAU } from './math';
import { PLOT_IDS, homeShape } from './shape';

/** The models' reach from each piece's centre, in their own metres (vinish.dev): the tower's body, the gatehouse's half width. */
const REACH = { tower: 4.2, wall: 5.01, gate: 10.01 } as const;

const plots = fc.subarray([...PLOT_IDS]);
const towers = fc.array(fc.record({ angle: fc.double({ min: 0, max: TAU, noNaN: true, noDefaultInfinity: true }), d: fc.double({ min: 12, max: 60, noNaN: true, noDefaultInfinity: true }) }), { maxLength: 18 });

describe("base-building spec: Last Light's citadel", () => {
  // Feature: base-building, Property 8. Validates: Requirements 5.3
  it('Property 8: the citadel keeps the captain out', () => {
    fc.assert(
      fc.property(
        plots,
        towers,
        fc.integer({ min: 1, max: 3 }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true, noDefaultInfinity: true }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: CAPTAIN.walkDirections }), fc.double({ min: 0, max: 0.1, noNaN: true, noDefaultInfinity: true })), { minLength: 1, maxLength: 400 }),
        (land, spots, homeLevel, bearing, steps) => {
          const shape = homeShape(land);
          const island = { id: 0, x: 0, z: 0, radius: WORLD.homeIslandRadius, ...(shape ? { shape } : {}) };
          const ground = lastLightGround(spots.map((s) => ({ x: Math.sin(s.angle) * s.d, z: Math.cos(s.angle) * s.d })), homeLevel);
          const ship = { x: Math.sin(bearing) * (island.radius + 25), z: Math.cos(bearing) * (island.radius + 25) };
          let walk: ShoreWalk | null = startShoreWalk(island, ship, ground);
          while (walk && walk.place === 'rowing') walk = stepShoreWalk(walk, island, 0, 0.1, ground);
          const inside = (w: ShoreWalk) => Math.abs(w.x) < CITADEL.halfWidth && Math.abs(w.z) < CITADEL.halfDepth;
          // First 300 steps straight at the lighthouse, pressing against the walls, then the random walk.
          const home = walkCodeTowardKeep(walk!);
          const aimed = Array.from({ length: 300 }, () => [home, 0.1] as const);
          for (const [code, dt] of [...aimed, ...steps]) {
            walk = stepShoreWalk(walk!, island, code, dt, ground);
            if (!walk) return false;
            if (citadelStands(homeLevel) && inside(walk)) return false;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('walking straight at the lighthouse stops at the citadel wall', () => {
    const island = { id: 0, x: 0, z: 0, radius: WORLD.homeIslandRadius };
    const ground = lastLightGround([], 3);
    // From the south beach, north (heading π) toward the gatehouse.
    let walk: ShoreWalk = { islandId: 0, place: 'ashore', left: 0, total: 0, x: 0.4, z: 30, fromX: 0, fromZ: 0, facing: Math.PI, moving: false };
    for (let i = 0; i < 300; i++) walk = stepShoreWalk(walk, island, 33, 1 / 30, ground)!;
    expect(walk.z).toBeGreaterThan(CITADEL.halfDepth);
    expect(walk.z).toBeLessThan(CITADEL.halfDepth + CITADEL.gateClear + 0.6);
    // Below the citadel's home level he walks up to the lighthouse as before.
    const open = lastLightGround([], 1);
    let free: ShoreWalk = { ...walk, x: 0.4, z: 30 };
    for (let i = 0; i < 300; i++) free = stepShoreWalk(free, island, 33, 1 / 30, open)!;
    expect(free.z).toBeLessThan(CITADEL.halfDepth);
  });

  it("every piece stands inside the keep's clear ground, so no tower can be placed on the citadel", () => {
    for (const p of citadelPieces()) {
      expect(Math.hypot(p.x, p.z) + REACH[p.kind] * CITADEL.scale).toBeLessThanOrEqual(PLACEMENT.keepClear - 1.5);
    }
    for (const b of citadelBlocks()) expect(Math.hypot(b.x, b.z) + b.radius).toBeLessThanOrEqual(PLACEMENT.keepClear);
    const kinds = citadelPieces().map((p) => p.kind);
    expect(kinds.filter((k) => k === 'tower')).toHaveLength(4);
    expect(kinds.filter((k) => k === 'gate')).toHaveLength(1);
  });
});

/** The walk code that heads from where he stands toward the keep. */
function walkCodeTowardKeep(w: ShoreWalk): number {
  const heading = Math.atan2(-w.x, -w.z);
  const turn = ((heading % TAU) + TAU) % TAU;
  return (Math.round((turn / TAU) * CAPTAIN.walkDirections) % CAPTAIN.walkDirections) + 1;
}
