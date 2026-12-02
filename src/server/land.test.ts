import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LAND, WORLD } from '../sim/balance';
import { homeSpots, landCost, slotsFor } from '../sim/base';
import type { Profile } from '../sim/profile';
import { PLOT_IDS, homeShape, type PlotId } from '../sim/shape';
import { siegeSetup } from './ghosts';
import { raidSetup } from './raids';
import { testServer, type TestServer } from './testServer';

const SLOW = 60_000;
const keyOf = (id: string) => `player:${id}`;
const stored = (server: TestServer, id: string): Profile => JSON.parse(server.store.data.get(keyOf(id))!);
const patch = (server: TestServer, id: string, change: Partial<Profile>) => server.store.data.set(keyOf(id), JSON.stringify({ ...stored(server, id), ...change }));
const where = (p: Profile) => homeSpots(p).map((s) => [s.d.type, s.d.slot, s.x, s.z]);
/** Everything but what buying land may change. */
const rest = (p: Profile) => {
  const { resources: _r, land: _l, defenses: _d, ...others } = p;
  void _r;
  void _l;
  void _d;
  return others;
};

describe('island-shapes spec: buying land', () => {
  // Feature: island-shapes, Property 9. Validates: Requirements 4.2, 4.3, 4.4, 4.6
  it('Property 9: buying land', async () => {
    let bought = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.oneof(fc.constantFrom<unknown>(...PLOT_IDS), fc.constantFrom<unknown>('atlantis', 7, null, '')), { minLength: 1, maxLength: 8 }),
        fc.integer({ min: 0, max: 9000 }),
        fc.integer({ min: 0, max: 200 }),
        fc.constantFrom<1 | 2 | 3>(1, 2, 3),
        async (plots, gold, ectoplasm, homeLevel) => {
          const server = testServer(5);
          const { token, profile } = await server.guest();
          patch(server, profile.id, { resources: { gold, cursedGold: 0, ectoplasm }, homeLevel });
          for (const plot of plots) {
            const before = stored(server, profile.id);
            const answer = await server.call('POST', '/base/land', { plot }, token);
            const after = stored(server, profile.id);
            if (answer.status !== 200) {
              expect(answer.status).toBe(400);
              expect(after).toEqual(before);
              continue;
            }
            bought++;
            // Only a real plot, not owned, with the islet's level, paid at the price for this captain.
            expect(PLOT_IDS).toContain(plot);
            expect(before.land ?? []).not.toContain(plot);
            if (plot === 'islet') expect(before.homeLevel).toBeGreaterThanOrEqual(LAND.isletLevel);
            const cost = landCost(before, plot as string);
            expect(after.resources.gold).toBe(before.resources.gold - cost.gold);
            expect(after.resources.ectoplasm).toBe(before.resources.ectoplasm - cost.ectoplasm);
            expect(after.land).toEqual([...(before.land ?? []), plot]);
            expect(rest(after)).toEqual(rest(before));
            // Nothing built moves, and the spots grow by the plot's share.
            expect(where(after)).toEqual(where(before));
            const grew = slotsFor(after.homeLevel, after.land).towers - slotsFor(before.homeLevel, before.land).towers;
            expect(grew).toBe(plot === 'islet' ? LAND.isletTowers : LAND.headlandTowers);
          }
        },
      ),
      { numRuns: 40 },
    );
    expect(bought).toBeGreaterThan(15);
  }, SLOW);

  it('raids and sieges fight on the land the captain owns', () => {
    const land: PlotId[] = ['islet', 'eastPoint'];
    const raid = raidSetup(2, [{ type: 'cannonTower', level: 1, slot: 0, x: 0, z: -86 }], 9, { hull: 200, cannon: 1, salt: 0, barrel: 0, bats: 0, mortar: 0, gunner: 'living', navigator: 'living' }, 4, {}, {}, land);
    expect(raid.island.shape).toEqual(homeShape(land));
    expect(raid.island.slotCount).toBe(slotsFor(2, land).towers);
    expect(raid.defenses[0]).toMatchObject({ x: 0, z: -86 });
    const server = testServer(2);
    return server.guest().then(({ profile }) => {
      patch(server, profile.id, { land, homeLevel: 2 });
      const siege = siegeSetup(stored(server, profile.id), 3);
      expect(siege.island.shape).toEqual(homeShape(land));
      expect(siege.island.radius).toBe(WORLD.homeIslandRadius);
    });
  });
});
