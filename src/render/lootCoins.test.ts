import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { BattleMode } from '../sim/battle';
import { TOWER_TYPES, type TowerType } from '../sim/layout';
import { createRng } from '../sim/rng';
import { LOOT_COINS, coinAt, coinLaunch, lootCoins } from './lootCoins';

const isTower = (s: string) => TOWER_TYPES.includes(s as TowerType);
const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

/** Grounds a coin can fall on: flat, sloped, a few round hills clipped to −3..9 m, or the open sea. */
const grounds = fc.oneof(
  num(-3, 9).map((h) => () => h),
  fc.tuple(num(-0.5, 0.5), num(-0.5, 0.5), num(-3, 9)).map(([a, b, c]) => (x: number, z: number) => Math.min(9, Math.max(-3, a * x + b * z + c))),
  fc.array(fc.tuple(num(-8, 8), num(-8, 8), num(0.5, 4), num(-3, 6)), { minLength: 1, maxLength: 6 }).map((hills) => (x: number, z: number) => {
    let h = 0;
    for (const [hx, hz, r, top] of hills) h += top * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (r * r));
    return Math.min(9, Math.max(-3, h));
  }),
  fc.constant(() => -Infinity),
);

describe('combat spec: loot coins', () => {
  // Feature: combat, Property 11. Validates: Requirements 7.1, 7.2
  it('Property 11: Coins come only from loot', () => {
    const modes = fc.constantFrom<BattleMode>('assault', 'siege', 'ambush');
    const structures = fc.constantFrom('cannonTower', 'spiritLantern', 'boneCatapult', 'mine', 'keep', 'vault', 'powder', 'moat', '');
    const levels = fc.oneof(fc.integer({ min: -1, max: 5 }), num(-1, 5), fc.constantFrom(Number.NaN, Infinity));
    fc.assert(
      fc.property(modes, structures, levels, levels, (mode, structure, a, b) => {
        const n = lootCoins(mode, structure, a);
        const loot = mode === 'assault' && (isTower(structure) || structure === 'keep' || structure === 'vault');
        if (loot ? !(n > 0) : n !== 0) return false;
        if (!Number.isInteger(n) || n > LOOT_COINS.pool) return false;
        if (mode === 'assault' && isTower(structure)) {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          if (Number.isFinite(lo) && Number.isFinite(hi) && lootCoins(mode, structure, hi) < lootCoins(mode, structure, lo)) return false;
          // More again for a vault, and most for the keep.
          if (!(lootCoins(mode, 'vault', 1) > lootCoins(mode, structure, 3) && lootCoins(mode, 'keep', 1) > lootCoins(mode, 'vault', 1))) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  // Feature: combat, Property 12. Validates: Requirements 7.3
  it('Property 12: Coins fall and go', () => {
    fc.assert(
      fc.property(fc.integer(), num(-30, 30), num(0, 12), num(-30, 30), grounds, fc.array(num(0, 3), { minLength: 1, maxLength: 24 }), (seed, x, top, z, ground, times) => {
        const c = coinLaunch(createRng(seed), x, top, z, ground);
        if (!(c.land >= 0 && c.land <= c.life && c.life <= LOOT_COINS.life)) return false;
        for (const t of [...times, c.land, c.life, c.life + 0.5]) {
          const p = coinAt(c, t, ground);
          if (![p.x, p.y, p.z, p.flip, p.scale].every(Number.isFinite)) return false;
          const h = ground(p.x, p.z);
          const low = (Number.isFinite(h) ? h : -1.5) + LOOT_COINS.lift;
          if (p.y < low - 1e-9) return false;
          if (Math.hypot(p.x - x, p.z - z) > LOOT_COINS.reach + 1e-9) return false;
          if (p.scale < 0 || p.scale > 1) return false;
          if (t >= c.life && p.scale !== 0) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
  });

  it('a coin lands and lies still before it shrinks, and towers burst 7, 10 and 13', () => {
    const flat = () => 0;
    for (let seed = 1; seed <= 20; seed++) {
      const c = coinLaunch(createRng(seed), 0, 3, 0, flat);
      expect(c.land).toBeLessThan(c.life * LOOT_COINS.fade);
      const down = coinAt(c, c.land + 0.01, flat);
      const later = coinAt(c, c.land + LOOT_COINS.settle + 0.05, flat);
      expect(later.x).toBeCloseTo(down.x, 9);
      expect(later.z).toBeCloseTo(down.z, 9);
      expect(later.y).toBeCloseTo(LOOT_COINS.lift, 9);
      expect(Math.abs(Math.sin(later.flip))).toBeLessThan(1e-9);
      expect(later.scale).toBe(1);
      expect(coinAt(c, c.life, flat).scale).toBe(0);
    }
    expect([1, 2, 3].map((level) => lootCoins('assault', 'cannonTower', level))).toEqual([7, 10, 13]);
    expect(lootCoins('siege', 'keep', 3)).toBe(0);
  });
});
