import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BARGAINS, BLOOD_MOON, DEFENSES, GHOSTS } from './balance';
import { BARGAIN_IDS, bargainFor, strikeBargain, type BargainId } from './bargains';
import { createBattle, runBattle, secondsToTicks, stepBattle, type BattleSetup } from './battle';
import { bloodMoonAt, fleetCanSail } from './bloodMoon';
import { createProfile, type Profile } from './profile';

const START = Date.UTC(2026, 10, 28, 12, 0, 0);
const PERIOD = BLOOD_MOON.periodSeconds * 1000;

/** A captain with some gold, under a Blood Moon or not, perhaps one they summoned. */
const captain = fc
  .record({
    gold: fc.integer({ min: 0, max: 3000 }),
    cursedGold: fc.integer({ min: 0, max: 400 }),
    offset: fc.integer({ min: 0, max: PERIOD - 1 }),
    summoned: fc.boolean(),
    resting: fc.boolean(),
  })
  .map((r) => {
    const now = Math.floor(START / PERIOD) * PERIOD + r.offset;
    const base = createProfile('0123456789abcdef', 'Test', '', START);
    const profile: Profile = {
      ...base,
      resources: { gold: r.gold, cursedGold: r.cursedGold, ectoplasm: 30 },
      summonedUntil: r.summoned ? now + 60_000 : 0,
      ghostRestUntil: r.resting ? now + 60_000 : 0,
    };
    return { profile, now };
  });

const choice = fc.constantFrom<unknown>(...BARGAIN_IDS, 'nothing', 3, null);

describe('blood-moon-bargains spec', () => {
  // Feature: blood-moon-bargains, Property 1. Validates: Requirements 1.2, 1.3
  it('Property 1: one bargain per Blood Moon', () => {
    fc.assert(
      fc.property(captain, fc.array(choice, { minLength: 1, maxLength: 4 }), ({ profile, now }, choices) => {
        let p = profile;
        let accepted = 0;
        for (const c of choices) {
          const r = strikeBargain(p, c, now);
          if (!r.ok) continue;
          accepted++;
          expect(fleetCanSail(p, now)).toBe(true);
          if (c === 'gunpowder') {
            const share = Math.floor((p.resources.gold + p.resources.cursedGold) * BARGAINS.gunpowder.goldShare);
            expect(p.resources.gold + p.resources.cursedGold - (r.profile.resources.gold + r.profile.resources.cursedGold)).toBe(share);
            expect(r.paid).toBe(share);
          } else {
            expect(r.profile.resources).toEqual(p.resources);
          }
          // The Veil ends a summoned moon, so no moon is left for it to belong to.
          const endedSummon = c === 'veil' && p.summonedUntil > now;
          expect(bargainFor(r.profile, now)).toBe(endedSummon ? null : c);
          p = r.profile;
        }
        expect(accepted).toBeLessThanOrEqual(1);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: blood-moon-bargains, Property 2. Validates: Requirement 1.4
  it('Property 2: the Veil keeps the fleet away and curses the next attack', () => {
    fc.assert(
      fc.property(captain, ({ profile, now }) => {
        const r = strikeBargain(profile, 'veil', now);
        if (!r.ok) return;
        expect(fleetCanSail(r.profile, now)).toBe(false);
        const moon = bloodMoonAt(now);
        if (moon.active) expect(fleetCanSail(r.profile, moon.endsAt - 1)).toBe(false);
        expect(r.profile.cursed ?? 0).toBe((profile.cursed ?? 0) + 1);
      }),
      { numRuns: 200 },
    );
  });

  // Feature: blood-moon-bargains, Property 3. Validates: Requirements 2.1 to 2.4
  it('Property 3: modifiers change the battle as stated', () => {
    const siege = (seed: number, choice: BargainId | null, level: number): BattleSetup => ({
      seed,
      mode: 'siege',
      island: { radius: 55, living: true, level: 1, seed: 7, slotCount: 6, mineSlotCount: 3 },
      defenses: [
        { type: 'cannonTower', level: 1, slot: 0 },
        { type: 'spiritLantern', level: 1, slot: 3 },
      ],
      loadout: { hull: 200, cannon: 1, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' },
      fleet: { count: 3, level },
      timeLimitSeconds: 40,
      ...(choice === 'plunder' ? { modifiers: { ghostDamage: BARGAINS.plunder.ghostDamage } } : choice === 'gunpowder' ? { modifiers: { towerReload: BARGAINS.gunpowder.towerReload } } : {}),
    });
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 0xffffffff }), fc.integer({ min: 1, max: 5 }), (seed, level) => {
        // The Plunder: every ghost bolt carries twice the normal damage.
        let s = createBattle(siege(seed, 'plunder', level));
        for (let i = 0; i < 600 && !s.result; i++) {
          s = stepBattle(s, { rudder: 0, sailLevel: 0, flags: 0 });
          for (const shot of s.shots) if (shot.kind === 'bolt') expect(shot.damage).toBe(GHOSTS.damage[level - 1]! * 2);
        }
        // Dry Powder: a tower that has just fired waits 65% of its usual reload.
        let g = createBattle(siege(seed, 'gunpowder', level));
        for (let i = 0; i < 600 && !g.result; i++) {
          const next = stepBattle(g, { rudder: 0, sailLevel: 0, flags: 0 });
          for (const e of next.events) {
            if (e.type !== 'fire' || e.side !== 'island') continue;
            const st = next.structures.find((x) => x.id === e.sourceId)!;
            const reload = st.type === 'cannonTower' ? DEFENSES.cannonTower.reloadSeconds : DEFENSES.spiritLantern.reloadSeconds;
            expect(st.cooldown).toBe(secondsToTicks(reload * BARGAINS.gunpowder.towerReload));
          }
          g = next;
        }
        // No bargain: exactly the old battle, even with an empty set of modifiers.
        const plain = siege(seed, null, level);
        expect(runBattle({ ...plain, modifiers: {} }, []).result).toEqual(runBattle(plain, []).result);
      }),
      { numRuns: 20 },
    );
  }, 60_000);

  // Shrunk counterexample from Property 1: the Veil under a summoned moon.
  it('the Veil ends a summoned Blood Moon and no second bargain is struck', () => {
    const now = Math.floor(START / PERIOD) * PERIOD + PERIOD / 2;
    const profile: Profile = { ...createProfile('0123456789abcdef', 'Test', '', START), summonedUntil: now + 60_000 };
    const veil = strikeBargain(profile, 'veil', now);
    expect(veil.ok).toBe(true);
    if (!veil.ok) return;
    expect(veil.profile.summonedUntil).toBe(now);
    expect(fleetCanSail(veil.profile, now)).toBe(false);
    expect(strikeBargain(veil.profile, 'plunder', now).ok).toBe(false);
  });

  it('a cursed start begins at 70% of the hull', () => {
    const setup: BattleSetup = {
      seed: 1,
      mode: 'assault',
      island: { radius: 40, living: false, level: 1, seed: 2, slotCount: 5, mineSlotCount: 0 },
      defenses: [],
      loadout: { hull: 210, cannon: 1, salt: 1, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' },
      fleet: { count: 0, level: 1 },
      timeLimitSeconds: 30,
      modifiers: { startHull: BARGAINS.veil.startHull },
    };
    const s = createBattle(setup);
    expect(s.player.hp).toBe(Math.round(210 * BARGAINS.veil.startHull));
    expect(s.player.maxHp).toBe(210);
  });
});
