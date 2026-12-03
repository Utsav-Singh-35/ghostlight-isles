import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEMO, REWARDS } from '../sim/balance';
import { demoProfile } from '../sim/demo';
import { takeShare } from '../sim/economy';
import { createProfile, publicProfile, type Profile } from '../sim/profile';
import { readIndex, saveProfile } from './players';
import { RIVALS, demoStorage, rivalProtectedUntil } from './rivals';
import { autopilot } from './testAutopilot';
import { testServer, type TestServer } from './testServer';

const SLOW = 120_000;
const PASSWORD = 'lanterns-burn-late';
const stored = (server: TestServer, id: string): Profile => JSON.parse(server.store.data.get(`player:${id}`)!);
/** Changes a saved captain the way the game would, index entry and all. */
const update = (server: TestServer, id: string, change: Partial<Profile>) => saveProfile(server.ctx, { ...stored(server, id), ...change });
const DEMO_IDS = DEMO.islands.map((d) => d.id);

interface Captain {
  readonly id: string;
  readonly token: string;
  readonly name: string;
  readonly username?: string;
  readonly demo: boolean;
  readonly shielded: boolean;
}

describe('guest-demo spec: the demo on the server', () => {
  // Feature: guest-demo, Property 2. Validates: Requirements 1.1, 1.5
  it('Property 2: a fresh start is the old start', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.option(fc.constantFrom('Mara Vane', 'Bo', "Kit O'Hara"), { nil: undefined }),
        fc.constantFrom<unknown>(true, false, 1, 'true', null, undefined, {}),
        async (seed, name, fresh) => {
          const server = testServer(seed);
          const made = await server.call('POST', '/guest', { ...(name === undefined ? {} : { name }), ...(fresh === undefined ? {} : { fresh }) });
          expect(made.status).toBe(200);
          const p = made.data.profile;
          if (name) expect(p.name).toBe(name);
          // Only `fresh: true` asks for the old start; anything else is the demo.
          const want = fresh === true ? createProfile(p.id, p.name, '', server.ctx.now()) : demoProfile(p.id, p.name, server.ctx.now());
          expect(p).toEqual(publicProfile(want));
          expect((await readIndex(server.store))[p.id]?.demo).toBe(fresh === true ? undefined : true);
        },
      ),
      { numRuns: 40 },
    );
  });

  // Feature: guest-demo, Property 4. Validates: Requirements 2.3, 2.4
  it('Property 4: demo islands never close', async () => {
    let paid = 0;
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.array(fc.record({ island: fc.integer({ min: 0, max: DEMO.islands.length - 1 }), raider: fc.integer({ min: 0, max: 1 }), ticks: fc.integer({ min: 0, max: 900 }) }), { minLength: 1, maxLength: 3 }),
        async (seed, raids) => {
          const server = testServer(seed);
          const raiders = [await server.guest('Demo One', { demo: true }), await server.guest('Demo Two', { demo: true })];
          const other = await server.guest('Fresh One');
          for (const r of raids) {
            const spec = DEMO.islands[r.island]!;
            const raider = raiders[r.raider]!;
            // Someone not playing the demo is refused, and nothing is saved.
            const before = stored(server, other.profile.id);
            const refused = await server.call('POST', '/raids/start', { targetId: spec.id }, other.token);
            expect(refused.status).toBe(403);
            expect(stored(server, other.profile.id)).toEqual(before);
            // The island is listed for every demo guest, never protected.
            const listed = (await server.call('GET', '/raids/targets', undefined, raider.token)).data.targets.find((t: { id: string }) => t.id === spec.id);
            expect(listed).toMatchObject({ id: spec.id, kind: 'demo' });
            expect(listed.protectedUntil ?? 0).toBe(0);
            const start = await server.call('POST', '/raids/start', { targetId: spec.id }, raider.token);
            if (stored(server, raider.profile.id).sunk) {
              // A ship sunk in an earlier raid lies in the Locker; that refusal is the Locker's, not the island's.
              expect(start.status).toBe(409);
              continue;
            }
            expect(start.status).toBe(200);
            const { inputs } = autopilot(start.data.ticket.setup, undefined, r.ticks);
            const finish = await server.call('POST', '/raids/finish', { id: start.data.ticket.id, inputs }, raider.token);
            expect(finish.status).toBe(200);
            const { result, loot } = finish.data.outcome;
            expect(loot).toEqual(takeShare(demoStorage(), REWARDS.raidShare * result.destruction).taken);
            if (loot.gold > 0) paid++;
          }
          for (const id of DEMO_IDS) expect(await rivalProtectedUntil(server.store, id)).toBe(0);
        },
      ),
      { numRuns: 20 },
    );
    // The runs must include raids that destroyed something, or the loot check proves nothing.
    expect(paid).toBeGreaterThan(0);
  }, SLOW);

  // Feature: guest-demo, Property 5. Validates: Requirements 2.1, 3.1, 3.2, 3.3
  it('Property 5: demo captains and other captains never meet', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.array(fc.record({ demo: fc.boolean(), registered: fc.boolean(), shielded: fc.boolean(), infamy: fc.integer({ min: 0, max: 900 }) }), { minLength: 2, maxLength: 5 }),
        async (seed, people) => {
          const server = testServer(seed);
          const now = server.ctx.now();
          const captains: Captain[] = [];
          for (const [i, who] of people.entries()) {
            let { token, profile } = await server.guest(`Cap ${i}`, { demo: who.demo });
            // A demo guest who signs up is no longer one (Property 6), so either side can have registered captains.
            if (who.registered) ({ token, profile } = (await server.call('POST', '/register', { username: `Cap${i}x`, password: PASSWORD }, token)).data);
            await update(server, profile.id, { infamy: who.infamy, protectedUntil: who.shielded ? now + 3_600_000 : 0 });
            const p = stored(server, profile.id);
            captains.push({ id: p.id, token, name: p.name, ...(p.username ? { username: p.username } : {}), demo: p.demo === true, shielded: who.shielded });
          }
          for (const me of captains) {
            const targets: Array<{ id: string; kind: string }> = (await server.call('GET', '/raids/targets', undefined, me.token)).data.targets;
            // Demo islands, first, for a demo caller only.
            if (me.demo) expect(targets.slice(0, DEMO_IDS.length).map((t) => [t.id, t.kind])).toEqual(DEMO_IDS.map((id) => [id, 'demo']));
            else expect(targets.some((t) => t.kind === 'demo')).toBe(false);
            // Every unprotected captain on the caller's side, and nobody from the other.
            const listed = targets.filter((t) => t.kind === 'captain').map((t) => t.id).sort();
            expect(listed).toEqual(captains.filter((c) => c !== me && c.demo === me.demo && !c.shielded).map((c) => c.id).sort());
            // Every raid start across the line is refused, and saves nothing.
            for (const them of captains.filter((c) => c.demo !== me.demo)) {
              const before = [stored(server, me.id), stored(server, them.id)];
              expect((await server.call('POST', '/raids/start', { targetId: them.id }, me.token)).status).toBe(403);
              expect([stored(server, me.id), stored(server, them.id)]).toEqual(before);
              if (me.demo && them.username) expect((await server.call('GET', `/raids/find/${them.username}`, undefined, me.token)).status).toBe(403);
            }
            if (!me.demo) {
              const before = stored(server, me.id);
              for (const id of DEMO_IDS) expect((await server.call('POST', '/raids/start', { targetId: id }, me.token)).status).toBe(403);
              expect(stored(server, me.id)).toEqual(before);
            }
            // The leaderboard shows no demo captain but the caller.
            const board = (await server.call('GET', '/leaderboard', undefined, me.token)).data;
            const names: string[] = board.entries.map((e: { name: string }) => e.name);
            for (const c of captains) if (c.demo && c !== me) expect(names).not.toContain(c.name);
            expect(board.you.of).toBe(RIVALS.length + captains.filter((c) => !c.demo || c === me).length);
            expect(board.you.rank).toBeGreaterThanOrEqual(1);
          }
        },
      ),
      { numRuns: 25 },
    );
  }, SLOW);

  // Feature: guest-demo, Property 6. Validates: Requirements 4.1, 4.2
  it('Property 6: signing up leaves the demo with guests', async () => {
    const type = fc.constantFrom('cannonTower', 'spiritLantern', 'boneCatapult', 'mine');
    const command = fc.oneof(
      fc.record({ path: fc.constant('/base/upgrade'), body: fc.record({ type, slot: fc.integer({ min: 0, max: 17 }) }) }),
      fc.record({ path: fc.constant('/base/remove'), body: fc.record({ type, slot: fc.integer({ min: 0, max: 17 }) }) }),
      fc.record({ path: fc.constant('/base/build'), body: fc.record({ type, x: fc.integer({ min: -80, max: 80 }), z: fc.integer({ min: -140, max: 60 }) }) }),
      fc.record({ path: fc.constant('/troops/dismiss'), body: fc.record({ type: fc.constantFrom('buccaneer', 'archer'), from: fc.constantFrom('ship', 'island') }) }),
      fc.record({ path: fc.constant('/collect'), body: fc.constant({}) }),
    );
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 1_000_000 }), fc.boolean(), fc.array(command, { maxLength: 4 }), async (seed, demo, commands) => {
        const server = testServer(seed);
        const guest = await server.guest('Cap Test', { demo });
        for (const c of commands) await server.call('POST', c.path, c.body, guest.token);
        const before = stored(server, guest.profile.id);
        const answer = await server.call('POST', '/register', { username: 'Tester', password: PASSWORD }, guest.token);
        expect(answer.status).toBe(200);
        const after = stored(server, guest.profile.id);
        expect([after.id, after.username, after.name, after.demo]).toEqual([before.id, 'Tester', 'Tester', undefined]);
        const { credentials: _c, username: _u, name: _n, tokenVersion: _v, ...rest } = after;
        void [_c, _u, _n, _v];
        // A demo guest gets the fresh start; any other guest keeps everything but the login.
        const { name: _bn, tokenVersion: _bv, ...kept } = demo ? createProfile(before.id, 'Tester', '', server.ctx.now()) : before;
        void [_bn, _bv];
        expect(rest).toEqual(kept);
        expect(answer.data.profile).toEqual(publicProfile(after));
        expect((await readIndex(server.store))[before.id]?.demo).toBeUndefined();
      }),
      { numRuns: 25 },
    );
  }, SLOW);

  it('each refusal says why', async () => {
    const server = testServer(3);
    const demo = await server.guest('Demo Cap', { demo: true });
    const fresh = await server.guest('Fresh Cap');
    const signed = await server.guest('Signed Cap');
    expect((await server.call('POST', '/register', { username: 'SignedCap', password: PASSWORD }, signed.token)).status).toBe(200);
    const said = async (path: string, body: unknown, token: string, method: 'GET' | 'POST' = 'POST') => {
      const answer = await server.call(method, path, body, token);
      return [answer.status, answer.data.error];
    };
    expect(await said('/raids/start', { targetId: DEMO_IDS[0] }, fresh.token)).toEqual([403, 'Demo islands are only for guests playing the demo.']);
    expect(await said('/raids/start', { targetId: fresh.profile.id }, demo.token)).toEqual([403, 'Demo guests raid demo islands, rivals and other demo guests. Sign up to raid other captains.']);
    expect(await said('/raids/find/SignedCap', undefined, demo.token, 'GET')).toEqual([403, 'Demo guests raid demo islands, rivals and other demo guests. Sign up to raid other captains.']);
    expect(await said('/raids/start', { targetId: demo.profile.id }, fresh.token)).toEqual([403, "That captain is a guest playing the demo, so their island can't be raided."]);
    // A demo guest still raids rivals, and the sign-up starts them fresh.
    expect((await server.call('POST', '/raids/start', { targetId: RIVALS[0]!.id }, demo.token)).status).toBe(200);
  });
});
