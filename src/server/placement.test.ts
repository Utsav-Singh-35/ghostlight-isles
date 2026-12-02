import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { WORLD } from '../sim/balance';
import { defenseCost, homeSpots, slotsFor } from '../sim/base';
import type { DefenseType } from '../sim/layout';
import { homeGround, placementProblem } from '../sim/placement';
import type { Profile } from '../sim/profile';
import { PLOT_IDS } from '../sim/shape';
import { testServer, type TestServer } from './testServer';

const SLOW = 90_000;
const keyOf = (id: string) => `player:${id}`;
const stored = (server: TestServer, id: string): Profile => JSON.parse(server.store.data.get(keyOf(id))!);
const patch = (server: TestServer, id: string, change: Partial<Profile>) => server.store.data.set(keyOf(id), JSON.stringify({ ...stored(server, id), ...change }));
const where = (p: Profile) => homeSpots(p).map((s) => ({ type: s.d.type, level: s.d.level, slot: s.d.slot, x: s.x, z: s.z }));
const isMine = (t: string) => t === 'mine';
const real = (min: number, max: number) => fc.double({ noNaN: true, noDefaultInfinity: true, min, max });
const TYPES = ['cannonTower', 'spiritLantern', 'boneCatapult', 'mine'] as const;

/** Spots worth trying: inland (mostly fine for towers), off the shore (mostly fine for mines), anywhere, and nonsense. */
const inland = fc.tuple(real(-Math.PI, Math.PI), real(12, 44)).map(([a, r]) => ({ x: Math.sin(a) * r, z: Math.cos(a) * r }));
const offshore = fc.tuple(real(-Math.PI, Math.PI), real(58, 82)).map(([a, r]) => ({ x: Math.sin(a) * r, z: Math.cos(a) * r }));
const anywhere = fc.record({ x: real(-140, 140), z: real(-140, 140) });
const nonsense = fc.constant({ x: Number.NaN, z: 1 });
const spotFor = (type: unknown) =>
  type === 'mine'
    ? fc.oneof({ arbitrary: offshore, weight: 6 }, { arbitrary: anywhere, weight: 2 }, { arbitrary: inland, weight: 1 }, { arbitrary: nonsense, weight: 1 })
    : fc.oneof({ arbitrary: inland, weight: 6 }, { arbitrary: anywhere, weight: 2 }, { arbitrary: offshore, weight: 1 }, { arbitrary: nonsense, weight: 1 });
const request = fc.oneof(
  fc.constantFrom<unknown>(...TYPES, 'catapult', 3).chain((type) => spotFor(type).map((spot) => ({ path: '/base/build', type, spot }))),
  // Moves mostly name a defense that exists: every captain starts with a Cannon Tower on slot 0.
  fc.tuple(fc.constantFrom<unknown>('cannonTower', 'cannonTower', 'cannonTower', ...TYPES), fc.integer({ min: 0, max: 3 })).chain(([type, slot]) => spotFor(type).map((spot) => ({ path: '/base/move', type, slot, spot }))),
);

describe('free-placement spec: the server', () => {
  // Feature: free-placement, Property 2. Validates: Requirements 2.1, 2.3
  // Feature: free-placement, Property 3. Validates: Requirements 2.2, 2.3
  it('Property 2: building on a spot, and Property 3: moving is free and moves only the spot', async () => {
    const accepted = { build: 0, move: 0 };
    await fc.assert(
      fc.asyncProperty(fc.array(request, { minLength: 1, maxLength: 14 }), fc.integer({ min: 300, max: 4000 }), fc.constantFrom<1 | 2 | 3>(1, 2, 3), fc.subarray([...PLOT_IDS]), async (requests, gold, homeLevel, land) => {
        const server = testServer(7);
        const { token, profile } = await server.guest();
        patch(server, profile.id, { resources: { gold, cursedGold: 0, ectoplasm: 300 }, homeLevel, land });
        for (const r of requests) {
          const before = stored(server, profile.id);
          const body = { type: r.type, ...r.spot, ...('slot' in r ? { slot: r.slot } : {}) };
          const answer = await server.call('POST', r.path, body, token);
          const after = stored(server, profile.id);
          if (answer.status !== 200) {
            expect(answer.status).toBe(400);
            expect(after).toEqual(before);
            continue;
          }
          accepted[r.path === '/base/build' ? 'build' : 'move']++;
          const type = r.type as DefenseType;
          const was = where(before);
          const now = where(after);
          const ground = homeGround(after.land);
          if (r.path === '/base/build') {
            // One more defense, at level 1, on the lowest free slot of its kind, where asked, paid for.
            expect(now.slice(0, was.length)).toEqual(was);
            expect(now).toHaveLength(was.length + 1);
            const added = now[now.length - 1]!;
            const taken = new Set(was.filter((d) => isMine(d.type) === isMine(type)).map((d) => d.slot));
            let lowest = 0;
            while (taken.has(lowest)) lowest++;
            // JSON has no -0, so a spot sent as -0 arrives as 0: compare with the sign of zero dropped.
            expect(added).toEqual({ type, level: 1, slot: lowest, x: r.spot.x + 0, z: r.spot.z + 0 });
            const limit = slotsFor(after.homeLevel, after.land)[isMine(type) ? 'mines' : 'towers'];
            expect(lowest).toBeLessThan(limit);
            expect(placementProblem(type, r.spot.x, r.spot.z, ground, was.filter((d) => isMine(d.type) === isMine(type)))).toBeNull();
            const cost = defenseCost(type, 1);
            expect(after.resources.gold).toBe(before.resources.gold - cost.gold);
            expect(after.resources.ectoplasm).toBe(before.resources.ectoplasm - cost.ectoplasm);
          } else {
            // The same defenses, levels and slots, nothing paid; one of them now stands at the new spot.
            expect(after.resources).toEqual(before.resources);
            expect(now.map((d) => [d.type, d.level, d.slot])).toEqual(was.map((d) => [d.type, d.level, d.slot]));
            const slot = (r as { slot: number }).slot;
            const i = now.findIndex((d) => d.type === type && d.slot === slot);
            expect(i).toBeGreaterThanOrEqual(0);
            expect([now[i]!.x, now[i]!.z]).toEqual([r.spot.x + 0, r.spot.z + 0]);
            now.forEach((d, k) => {
              if (k !== i) expect([d.x, d.z]).toEqual([was[k]!.x, was[k]!.z]);
            });
            const others = was.filter((d, k) => k !== i && isMine(d.type) === isMine(type));
            expect(placementProblem(type, r.spot.x, r.spot.z, ground, others)).toBeNull();
          }
        }
      }),
      { numRuns: 60 },
    );
    // The properties were tested on real builds and moves, not only on refusals.
    expect(accepted.build).toBeGreaterThan(20);
    expect(accepted.move).toBeGreaterThan(5);
  }, SLOW);

  // Property 2's counterexample (Dec 2): a mine built at x = -0 is saved at x = 0, since JSON has no -0.
  it('a spot sent as -0 is saved as 0, and the mine stands there', async () => {
    const server = testServer(9);
    const { token, profile } = await server.guest();
    patch(server, profile.id, { resources: { gold: 300, cursedGold: 0, ectoplasm: 0 } });
    const answer = await server.call('POST', '/base/build', { type: 'mine', x: -0, z: 58 }, token);
    expect(answer.status).toBe(200);
    expect(stored(server, profile.id).defenses.find((d) => d.type === 'mine')).toMatchObject({ x: 0, z: 58 });
  });

  it('building by slot without a spot works as before', async () => {
    const server = testServer(8);
    const { token, profile } = await server.guest();
    patch(server, profile.id, { resources: { gold: 2000, cursedGold: 0, ectoplasm: 100 } });
    const answer = await server.call('POST', '/base/build', { type: 'cannonTower', slot: 3 }, token);
    expect(answer.status).toBe(200);
    const d = stored(server, profile.id).defenses.find((x) => x.slot === 3)!;
    expect(d.x).toBeUndefined();
    expect(Math.hypot(where(stored(server, profile.id)).find((x) => x.slot === 3)!.x, 0)).toBeLessThan(WORLD.homeIslandRadius);
  });
});
