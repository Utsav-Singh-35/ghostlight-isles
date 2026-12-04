import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAPTAIN, CITADEL } from '../sim/balance';
import { lastLightGround } from '../sim/captain';
import { citadelStands } from '../sim/citadel';
import { homeGround, placementProblem } from '../sim/placement';
import { PLOT_IDS } from '../sim/shape';
import { lastLightPumpkins, shotLook } from './pumpkins';

const SHOT_KINDS = ['ball', 'salt', 'tower', 'lantern', 'stone', 'bolt', 'barrel', 'fire', 'mine', 'pumpkin', 'harpoon', 'rocket'];

describe('pumpkins spec', () => {
  // Feature: pumpkins, Property 1. Validates: Requirements 1.1, 1.2
  it('Property 1: Pumpkins stay out of the way', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1, max: 5 }), fc.subarray([...PLOT_IDS]), (homeLevel, land) => {
        const pumpkins = lastLightPumpkins(homeLevel);
        const blocks = [{ x: 0, z: 0, radius: CAPTAIN.keepRadius }, ...lastLightGround([], homeLevel).blocks];
        const ground = homeGround(land);
        for (const p of pumpkins) {
          // Inside the citadel's walls counts too: he never gets in (base-building Property 8).
          const walledIn = citadelStands(homeLevel) && Math.abs(p.x) < CITADEL.halfWidth && Math.abs(p.z) < CITADEL.halfDepth;
          if (!walledIn && !blocks.some((b) => Math.hypot(p.x - b.x, p.z - b.z) < b.radius)) return false;
          if (placementProblem('cannonTower', p.x, p.z, ground, []) === null) return false;
        }
        // Wall and gate pumpkins only while the citadel stands.
        const castle = pumpkins.filter((p) => p.castle);
        return citadelStands(homeLevel) ? castle.length > 0 : castle.length === 0;
      }),
      { numRuns: 200 },
    );
  });

  // Feature: pumpkins, Property 2. Validates: Requirements 3.1, 3.3
  it('Property 2: Only Cannon Tower shots become pumpkins', () => {
    fc.assert(
      fc.property(fc.oneof(fc.constantFrom(...SHOT_KINDS), fc.string()), (kind) => {
        const look = shotLook(kind);
        if (['pumpkin', 'glow', 'barrel', 'dark'].filter((l) => l === look).length !== 1) return false;
        if ((look === 'pumpkin') !== (kind === 'tower')) return false;
        // The Mortar's burning pumpkin stays a glow, so the two read apart.
        return kind !== 'pumpkin' || look === 'glow';
      }),
      { numRuns: 200 },
    );
  });

  it('every other shot is drawn as before', () => {
    expect(SHOT_KINDS.map((k) => [k, shotLook(k)])).toEqual([
      ['ball', 'dark'], ['salt', 'glow'], ['tower', 'pumpkin'], ['lantern', 'glow'], ['stone', 'dark'], ['bolt', 'glow'],
      ['barrel', 'barrel'], ['fire', 'dark'], ['mine', 'dark'], ['pumpkin', 'glow'], ['harpoon', 'dark'], ['rocket', 'glow'],
    ]);
    expect(lastLightPumpkins(1)).toHaveLength(13);
    expect(lastLightPumpkins(1).some((p) => p.castle)).toBe(false);
  });
});
