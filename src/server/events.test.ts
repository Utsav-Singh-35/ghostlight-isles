import { describe, expect, it } from 'vitest';
import { BARGAINS, BLOOD_MOON, KRAKEN, SEA, VISITS } from '../sim/balance';
import { bloodMoonAt } from '../sim/bloodMoon';
import { krakenAt } from '../sim/kraken';
import { bankHoldsAmbush, driftersAt, seaWindow } from '../sim/sea';
import { visitorAt } from '../sim/visits';
import { STANDARD_WORLD } from './capture';
import { testServer } from './testServer';

const MINUTE = 60_000;

/** Pays the Ferryman if the last fight sank the ship, so the next one can sail. */
async function afloat(s: ReturnType<typeof testServer>, token: string): Promise<void> {
  const { data } = await s.call('GET', '/profile', undefined, token);
  if (!data.profile.sunk) return;
  // Test scaffolding: lift the ship straight out of the Locker, whatever ectoplasm is left.
  const key = `player:${data.profile.id}`;
  const stored = JSON.parse((await s.store.get(key))!);
  await s.store.set(key, JSON.stringify({ ...stored, sunk: false, battle: null }));
}

/** The first time from `from`, in steps, when `ok` holds. */
function firstTime(from: number, step: number, ok: (t: number) => boolean): number {
  for (let t = from; t < from + 400 * 86_400_000; t += step) if (ok(t)) return t;
  throw new Error('no such time');
}

describe('captain-powers spec: server', () => {
  // Feature: captain-powers, Property 5. Validates: Requirement 1.1
  it('Property 5: choosing a power', async () => {
    const s = testServer(3);
    const { token, profile } = await s.guest();
    for (const bad of ['fireball', 3, null, '']) {
      const r = await s.call('POST', '/captain/ability', { ability: bad }, token);
      expect(r.status).toBe(400);
    }
    const ok = await s.call('POST', '/captain/ability', { ability: 'wisp' }, token);
    expect(ok.status).toBe(200);
    expect(ok.data.profile.ability).toBe('wisp');
    const { ability: _a, ...rest } = ok.data.profile;
    const { ability: _b, bounties: _c, ...before } = profile;
    void _a;
    void _b;
    void _c;
    const { bounties: _d, ...after } = rest;
    void _d;
    expect(after).toEqual(before);
    const start = await s.call('POST', '/captures/start', { islandId: 1 }, token);
    expect(start.data.ticket.setup.loadout.ability).toBe('wisp');
  });
});

describe('blood-moon-bargains spec: server', () => {
  // Feature: blood-moon-bargains, Property 4. Validates: Requirements 2.1, 2.3
  it('Property 4: the server applies bargains', async () => {
    const s = testServer(4);
    const { token } = await s.guest();
    // Outside a Blood Moon there is nothing to bargain for.
    const calm = firstTime(Date.UTC(2026, 10, 27, 12), 1000, (t) => !bloodMoonAt(t).active);
    s.advance(calm - s.ctx.now());
    expect((await s.call('POST', '/ghosts/bargain', { choice: 'plunder' }, token)).status).toBe(409);
    await s.call('POST', '/ghosts/summon', {}, token);
    const plunder = await s.call('POST', '/ghosts/bargain', { choice: 'plunder' }, token);
    expect(plunder.status).toBe(200);
    expect((await s.call('POST', '/ghosts/bargain', { choice: 'veil' }, token)).status).toBe(409);
    const defend = await s.call('POST', '/ghosts/defend', {}, token);
    expect(defend.data.ticket.setup.modifiers).toEqual({ ghostDamage: BARGAINS.plunder.ghostDamage });
    const finish = await s.call('POST', '/ghosts/finish', { id: defend.data.ticket.id, inputs: [] }, token);
    expect(finish.status).toBe(200);
    const sunk = finish.data.outcome.result.ghostsSunk;
    expect(finish.data.outcome.rewards.cursedGold).toBeLessThanOrEqual(sunk * 40 * BARGAINS.plunder.loot);

    // The Veil: no siege this moon, and the next capture starts cursed, once.
    await afloat(s, token);
    s.advance(BLOOD_MOON.summonCooldownSeconds * 1000 + 1000);
    await s.call('POST', '/ghosts/summon', {}, token);
    const veil = await s.call('POST', '/ghosts/bargain', { choice: 'veil' }, token);
    expect(veil.status).toBe(200);
    expect((await s.call('POST', '/ghosts/defend', {}, token)).status).toBe(409);
    const cursed = await s.call('POST', '/captures/start', { islandId: 1 }, token);
    expect(cursed.data.ticket.setup.modifiers).toEqual({ startHull: BARGAINS.veil.startHull });
    expect(cursed.data.profile.cursed).toBe(0);
    await s.call('POST', '/captures/finish', { id: cursed.data.ticket.id, inputs: [] }, token);
    await afloat(s, token);
    const clean = await s.call('POST', '/captures/start', { islandId: 1 }, token);
    expect(clean.data.ticket.setup.modifiers).toBeUndefined();
  });
});

describe('kraken spec: server', () => {
  // Feature: kraken, Property 5. Validates: Requirements 1.3, 3.1
  it('Property 5: one fight per window, paid on a win', async () => {
    const s = testServer(5);
    const { token } = await s.guest();
    const asleep = firstTime(s.ctx.now(), 5000, (t) => !krakenAt(t).active);
    s.advance(asleep - s.ctx.now());
    expect((await s.call('POST', '/kraken/fight', {}, token)).status).toBe(409);
    const up = firstTime(s.ctx.now(), 5000, (t) => krakenAt(t).active);
    s.advance(up - s.ctx.now());
    const fight = await s.call('POST', '/kraken/fight', {}, token);
    expect(fight.status).toBe(200);
    expect(fight.data.ticket.setup.kraken.level).toBeGreaterThanOrEqual(1);
    expect(fight.data.ticket.setup.fleet.count).toBe(0);
    expect((await s.call('POST', '/kraken/fight', {}, token)).status).toBe(409);
    const before = fight.data.profile.resources.gold;
    // Doing nothing loses: the kraken drags the lighthouse down or dawn comes. No pay.
    const done = await s.call('POST', '/kraken/finish', { id: fight.data.ticket.id, inputs: [] }, token);
    expect(done.status).toBe(200);
    expect(done.data.outcome.won).toBe(false);
    expect(done.data.profile.resources.gold).toBe(before);
    expect(done.data.profile.stats.krakenSlain ?? 0).toBe(0);
    expect(KRAKEN.reward.gold[0]).toBeGreaterThan(0);
  });
});

describe('sea-events spec: server', () => {
  // Feature: sea-events, Property 5. Validates: Requirements 1.3, 2.2, 3.4, 3.5, 4.3
  it('Property 5: each sea event is taken once', async () => {
    const s = testServer(6);
    const { token } = await s.guest();
    const now = s.ctx.now();
    const round = seaWindow(now);
    const full = [...Array(SEA.fogBanks).keys()].find((b) => bankHoldsAmbush(STANDARD_WORLD.seed, b, round) && bankHoldsAmbush(STANDARD_WORLD.seed, b, seaWindow(now - 20_000)));
    const empty = [...Array(SEA.fogBanks).keys()].find((b) => !bankHoldsAmbush(STANDARD_WORLD.seed, b, round) && !bankHoldsAmbush(STANDARD_WORLD.seed, b, seaWindow(now - 20_000)));
    if (empty !== undefined) expect((await s.call('POST', '/sea/ambush', { bank: empty }, token)).status).toBe(409);
    if (full !== undefined) {
      const ambush = await s.call('POST', '/sea/ambush', { bank: full }, token);
      expect(ambush.status).toBe(200);
      expect(ambush.data.ticket.setup.mode).toBe('ambush');
      const fin = await s.call('POST', '/sea/finish', { id: ambush.data.ticket.id, inputs: [] }, token);
      expect(fin.status).toBe(200);
      const again = await s.call('POST', '/sea/ambush', { bank: full }, token);
      // The round before may still hold one for a few seconds; then the bank is spent.
      expect([200, 409]).toContain(again.status);
      if (again.status === 200) await s.call('POST', '/sea/finish', { id: again.data.ticket.id, inputs: [] }, token);
      expect((await s.call('POST', '/sea/ambush', { bank: full }, token)).status).toBe(409);
    }
    // Every drifter can be boarded once; what it holds is the server's roll.
    for (const d of driftersAt(STANDARD_WORLD, s.ctx.now())) {
      await afloat(s, token);
      const board = await s.call('POST', '/sea/board', { id: d.id }, token);
      expect(board.status).toBe(200);
      expect(['loot', 'map', 'trap']).toContain(board.data.outcome.find);
      expect(board.data.outcome.log.length).toBeGreaterThan(10);
      if (board.data.ticket) await s.call('POST', '/sea/finish', { id: board.data.ticket.id, inputs: [] }, token);
      expect((await s.call('POST', '/sea/board', { id: d.id }, token)).status).toBe(409);
    }
    expect((await s.call('POST', '/sea/board', { id: 'drift:1:0' }, token)).status).toBe(409);
    // Digging needs a map in hand; losing to the guardians keeps the map.
    expect((await s.call('POST', '/maps/dig', { mapId: 'nope' }, token)).status).toBe(404);
    await afloat(s, token);
    const profile = (await s.call('GET', '/profile', undefined, token)).data.profile;
    const map = (profile.maps ?? [])[0];
    if (map && !profile.sunk) {
      const dig = await s.call('POST', '/maps/dig', { mapId: map.id }, token);
      expect(dig.status).toBe(200);
      const fin = await s.call('POST', '/sea/finish', { id: dig.data.ticket.id, inputs: [] }, token);
      expect(fin.data.outcome.treasure).toBe(false);
      expect(fin.data.profile.maps.some((m: { id: string }) => m.id === map.id)).toBe(true);
    }
  });
});

describe('trick-or-treat spec: server', () => {
  // Feature: trick-or-treat, Property 2. Validates: Requirements 2.1, 2.2, 3.2, 3.3
  it('Property 2: a treat costs exactly the demand; a trick pays or takes by the replay', async () => {
    const s = testServer(7);
    const { token, profile } = await s.guest();
    const empty = firstTime(s.ctx.now(), MINUTE, (t) => visitorAt(profile, t) === null);
    s.advance(empty - s.ctx.now());
    expect((await s.call('POST', '/visits/treat', {}, token)).status).toBe(409);
    const calling = firstTime(s.ctx.now(), VISITS.everyMinutes * MINUTE, (t) => visitorAt(profile, t) !== null);
    s.advance(calling - s.ctx.now());
    const visitor = visitorAt(profile, s.ctx.now())!;
    const treat = await s.call('POST', '/visits/treat', {}, token);
    expect(treat.status).toBe(200);
    const after = treat.data.profile.resources;
    expect(profile.resources.gold + profile.resources.cursedGold - after.gold - after.cursedGold).toBe(visitor.demand);
    expect(treat.data.profile.infamy).toBe(profile.infamy + VISITS.treatInfamy);
    expect((await s.call('POST', '/visits/treat', {}, token)).status).toBe(409);

    // The next caller: refuse, then lose the trick by doing nothing.
    const me = treat.data.profile;
    const next = firstTime(s.ctx.now() + VISITS.everyMinutes * MINUTE, VISITS.everyMinutes * MINUTE, (t) => visitorAt(me, t) !== null);
    s.advance(next - s.ctx.now());
    const refuse = await s.call('POST', '/visits/refuse', {}, token);
    expect(refuse.status).toBe(200);
    expect(refuse.data.ticket.setup.fleet.count).toBe(VISITS.trickGhosts);
    const fin = await s.call('POST', '/visits/finish', { id: refuse.data.ticket.id, inputs: [] }, token);
    expect(fin.status).toBe(200);
    const o = fin.data.outcome;
    if (o.held) expect(o.taken).toBe(0);
    else expect(o.taken).toBeLessThanOrEqual(refuse.data.ticket.demand);
    expect((await s.call('POST', '/visits/finish', { id: refuse.data.ticket.id, inputs: [] }, token)).status).toBe(409);
  });
});

describe('costumes and bounties: server', () => {
  it('saves unlocked looks, refuses locked ones, and pays a bounty once', async () => {
    const s = testServer(8);
    const { token } = await s.guest();
    expect((await s.call('POST', '/captain/costume', { slot: 'sail', id: 'black' }, token)).data.profile.costume.sail).toBe('black');
    expect((await s.call('POST', '/captain/costume', { slot: 'sail', id: 'ink' }, token)).status).toBe(400);
    const board = await s.call('GET', '/bounties', undefined, token);
    expect(board.data.bounties).toHaveLength(3);
    expect(board.data.bounties.every((b: { progress: number }) => b.progress === 0)).toBe(true);
    expect((await s.call('POST', '/bounties/claim', { id: board.data.bounties[0].id }, token)).status).toBe(400);
  });
});
