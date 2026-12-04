import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BLOOD_MOON, CAPTAIN, CITADEL, HOME_LANDMARKS } from '../sim/balance';
import { bloodMoonAt } from '../sim/bloodMoon';
import { lastLightGround } from '../sim/captain';
import { citadelStands } from '../sim/citadel';
import { homeGround, placementProblem } from '../sim/placement';
import { PLOT_IDS } from '../sim/shape';
import { cauldronFill, cauldronSpot, lastLightPumpkins, pumpkinClock, shotLook } from './pumpkins';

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

  // Feature: pumpkins, Property 3. Validates: Requirements 4.1, 4.2
  it('Property 3: The pumpkins count down to the Blood Moon', () => {
    const period = BLOOD_MOON.periodSeconds * 1000;
    const duration = BLOOD_MOON.durationSeconds * 1000;
    fc.assert(
      fc.property(fc.double({ min: 0, max: 10 * 365 * 24 * 3600 * 1000, noNaN: true, noDefaultInfinity: true }), fc.boolean(), (now, summoned) => {
        const lit = pumpkinClock(now, summoned || bloodMoonAt(now).active);
        if (!Number.isInteger(lit) || lit < 0 || lit > 6) return false;
        if ((lit === 6) !== (summoned || bloodMoonAt(now).active)) return false;
        // Walk this period's calm: never falling, and at 5 before the next moon rises.
        const start = Math.floor(now / period) * period + duration;
        let last = -1;
        for (let k = 0; k < 200; k++) {
          const t = start + ((period - duration) * k) / 200;
          const n = pumpkinClock(t, false);
          if (n < last) return false;
          last = n;
        }
        return pumpkinClock(start + period - duration - 1, false) === 5;
      }),
      { numRuns: 200 },
    );
  });

  // Feature: pumpkins, Property 4. Validates: Requirements 5.1
  it('Property 4: The cauldron shows the store', () => {
    const amounts = fc.oneof(fc.double({ min: -100, max: 20000, noNaN: true, noDefaultInfinity: true }), fc.constantFrom(Number.NaN, Infinity, -Infinity, 0));
    fc.assert(
      fc.property(amounts, amounts, amounts, (a, b, cap) => {
        const fill = cauldronFill(a, cap);
        if (!(fill >= 0 && fill <= 1) || Math.abs(fill * 10 - Math.round(fill * 10)) > 1e-9) return false;
        if (!(a > 0) && fill !== 0) return false;
        if (cap > 0 && a >= cap && fill !== 1) return false;
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        return !(lo <= hi) || cauldronFill(lo, cap) <= cauldronFill(hi, cap);
      }),
      { numRuns: 200 },
    );
  });

  it('the cauldron stands in the barracks yard, where the captain never walks', () => {
    const barracks = HOME_LANDMARKS.find((l) => l.name === 'barracks')!;
    const pot = cauldronSpot();
    expect(Math.hypot(pot.x - barracks.x, pot.z - barracks.z) + 0.82).toBeLessThan(barracks.walkRadius);
    expect(cauldronFill(300, 1500)).toBe(0.2);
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
