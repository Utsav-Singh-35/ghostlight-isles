import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FLEET } from '../sim/balance';
import { SHIP_CLASSES, fleetOf } from '../sim/fleet';
import type { Profile } from '../sim/profile';
import { testServer, type TestServer } from './testServer';

const keyOf = (id: string) => `player:${id}`;
const stored = (server: TestServer, id: string): Profile => JSON.parse(server.store.data.get(keyOf(id))!);
const patch = (server: TestServer, id: string, change: Partial<Profile>) => server.store.data.set(keyOf(id), JSON.stringify({ ...stored(server, id), ...change }));

const command = fc.oneof(
  fc.record({ path: fc.constant('/fleet/buy'), shipClass: fc.constantFrom(...SHIP_CLASSES, 'raft') }),
  fc.record({ path: fc.constant('/fleet/flagship'), index: fc.integer({ min: -1, max: 4 }) }),
  fc.record({ path: fc.constant('/fleet/escort'), index: fc.integer({ min: -1, max: 4 }), sail: fc.oneof(fc.boolean(), fc.constant('maybe')) }),
);

describe('fleet spec: the server', () => {
  // Feature: fleet, Property 1. Validates: Requirements 1.2 to 1.4
  it('Property 1: fleet commands keep the fleet whole', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(command, { maxLength: 20 }), fc.integer({ min: 0, max: 8000 }), async (commands, gold) => {
        const server = testServer(4);
        const { token, profile } = await server.guest();
        patch(server, profile.id, { resources: { gold, cursedGold: 0, ectoplasm: 300 }, homeLevel: 3 });
        for (const c of commands) {
          const before = server.store.snapshot();
          const was = stored(server, profile.id);
          const answer = await server.call('POST', c.path, c, token);
          const now = stored(server, profile.id);
          const f = fleetOf(now);
          // The stored fleet is already whole: cleaning it changes nothing.
          expect(now.fleet ?? f).toEqual(f);
          expect(f.ships.length).toBeLessThanOrEqual(FLEET.maxShips);
          expect(f.escorts.length).toBeLessThanOrEqual(FLEET.maxEscorts);
          expect(f.escorts).not.toContain(f.flagship);
          expect(new Set(f.escorts).size).toBe(f.escorts.length);
          if (answer.status !== 200) {
            expect(answer.status).toBe(400);
            expect(server.store.snapshot()).toEqual(before);
            continue;
          }
          const paid = { gold: was.resources.gold - now.resources.gold, ectoplasm: was.resources.ectoplasm - now.resources.ectoplasm };
          if (c.path === '/fleet/buy') expect(paid).toEqual(FLEET.classes[c.shipClass as keyof typeof FLEET.classes].cost);
          else expect(paid).toEqual({ gold: 0, ectoplasm: 0 });
        }
      }),
      { numRuns: 120 },
    );
  }, 60_000);

  it('a new captain sails one brig, and the flagship decides the loadout', async () => {
    const server = testServer(6);
    const { token, profile } = await server.guest();
    expect(fleetOf(stored(server, profile.id))).toEqual({ ships: ['brig'], flagship: 0, escorts: [] });
    patch(server, profile.id, { resources: { gold: 5000, cursedGold: 0, ectoplasm: 200 } });
    expect((await server.call('POST', '/fleet/buy', { shipClass: 'galleon' }, token)).status).toBe(200);
    // The brig is the flagship, so it can't also be an escort until the galleon takes over.
    expect((await server.call('POST', '/fleet/escort', { index: 0, sail: true }, token)).status).toBe(400);
    expect((await server.call('POST', '/fleet/flagship', { index: 1 }, token)).status).toBe(200);
    expect((await server.call('POST', '/fleet/escort', { index: 0, sail: true }, token)).status).toBe(200);
    const start = await server.call('POST', '/captures/start', { islandId: 1 }, token);
    expect(start.data.ticket.setup.loadout.shipClass).toBe('galleon');
    expect(start.data.ticket.setup.loadout.escorts).toEqual(['brig']);
  });
});
