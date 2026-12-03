import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HOME_LANDMARKS, TROOPS, WORLD } from '../sim/balance';
import { createRng } from '../sim/rng';
import { PLOT_IDS, homeShape, landDiscs } from '../sim/shape';
import { clearAt, clearPath, placeRoamer, stepRoamer, type RoamGround } from './roam';

const real = (min: number, max: number) => fc.double({ noNaN: true, noDefaultInfinity: true, min, max });

/** Last Light with some land, its lighthouse and landmarks, and defenses at some spots. */
function homeGround(plots: readonly string[], spots: ReadonlyArray<readonly [number, number]>): RoamGround {
  return {
    beach: landDiscs(WORLD.homeIslandRadius, homeShape(plots), TROOPS.beach),
    obstacles: [{ x: 0, z: 0, r: 8 }, ...HOME_LANDMARKS.map((l) => ({ x: l.x, z: l.z, r: l.radius + 1 })), ...spots.map(([x, z]) => ({ x, z, r: 3 }))],
  };
}

describe('landing-parties spec: the crew about Last Light', () => {
  // Feature: landing-parties, Property 9. Validates: Requirements 8.1, 8.2
  it('Property 9: the crew walks on dry land', () => {
    fc.assert(
      fc.property(
        fc.subarray([...PLOT_IDS]),
        fc.array(fc.tuple(real(-80, 80), real(-130, 60)), { maxLength: 18 }),
        fc.integer({ min: 0, max: 0x7fffffff }),
        real(1.9, 5.2),
        fc.array(real(0, 0.1), { minLength: 1, maxLength: 400 }),
        (plots, spots, seed, speed, steps) => {
          const ground = homeGround(plots, spots);
          const rng = createRng(seed);
          let w = placeRoamer(ground, rng);
          if (!w) return true;
          if (!clearAt(ground, w.x, w.z)) return false;
          for (const dt of steps) {
            const next = stepRoamer(w, ground, speed, dt, rng);
            if (!next) return false;
            const moved = Math.hypot(next.x - w.x, next.z - w.z);
            if (!clearAt(ground, next.x, next.z) || moved > speed * dt + 1e-9) return false;
            if (moved > 0 && !clearPath(ground, w.x, w.z, next.x, next.z)) return false;
            w = next;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('walkers really do go about the island, not stand still', () => {
    const ground = homeGround([...PLOT_IDS], []);
    const rng = createRng(7);
    let w = placeRoamer(ground, rng)!;
    const start = { x: w.x, z: w.z };
    let far = 0;
    for (let k = 0; k < 30 * 60; k++) {
      w = stepRoamer(w, ground, 3, 1 / 30, rng)!;
      far = Math.max(far, Math.hypot(w.x - start.x, w.z - start.z));
    }
    expect(far).toBeGreaterThan(25);
  });

  it('a walker caught on ground that changed under it is placed again on clear ground', () => {
    const rng = createRng(3);
    const ground = homeGround([], []);
    const w = placeRoamer(ground, rng)!;
    const built = { ...ground, obstacles: [...ground.obstacles, { x: w.x, z: w.z, r: 3 }] };
    const moved = stepRoamer(w, built, 3, 1 / 30, rng)!;
    expect(clearAt(built, moved.x, moved.z)).toBe(true);
  });
});
