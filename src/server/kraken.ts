/** The kraken off Last Light, and trick-or-treat callers: two events that come to the captain's island. */
import { KRAKEN, REWARDS, VISITS } from '../sim/balance';
import { runBattle, type BattleSetup } from '../sim/battle';
import { capsFor, earn, spend } from '../sim/economy';
import { krakenAt, krakenLevel } from '../sim/kraken';
import { addReport, bumpStat, claim, hasClaimed, publicProfile, type PendingBattle, type Profile } from '../sim/profile';
import { visitorAt } from '../sim/visits';
import { afterBattle } from './aftermath';
import { requireAfloat } from './capture';
import { siegeSetup } from './ghosts';
import { saveProfile } from './players';
import { HttpError, randomHex, route, stringField } from './router';
import { grantMap, roll } from './sea';

/** The kraken rising off Last Light: your towers, ship and fleet against its tentacles. */
export function krakenSetup(profile: Profile, seed: number): BattleSetup {
  const level = krakenLevel(profile.homeLevel, profile.stats.krakenSlain ?? 0);
  return { ...siegeSetup(profile, seed), fleet: { count: 0, level: 1 }, boarders: 0, kraken: { level }, timeLimitSeconds: KRAKEN.timeLimitSeconds };
}

/** A caller's trick: their haunted crew comes for Last Light. */
export function trickSetup(profile: Profile, seed: number): BattleSetup {
  return { ...siegeSetup(profile, seed), fleet: { count: VISITS.trickGhosts, level: profile.homeLevel }, boarders: VISITS.trickBoarders, timeLimitSeconds: VISITS.trickSeconds };
}

route('POST', '/kraken/fight', true, async ({ ctx, profile }) => {
  const now = ctx.now();
  requireAfloat(profile);
  const kraken = krakenAt(now);
  const key = `kraken:${kraken.index}`;
  if (!kraken.active) throw new HttpError(409, 'The kraken sleeps. It rises again later.');
  if (hasClaimed(profile, key)) throw new HttpError(409, 'You have already fought the kraken this time.');
  const id = randomHex(ctx, 8);
  const setup = krakenSetup(profile, ctx.random());
  const battle: PendingBattle = { id, kind: 'kraken', setup, puzzleSeed: 0, target: key, startedAt: now };
  const next = claim({ ...profile, battle }, key);
  await saveProfile(ctx, next);
  return { profile: publicProfile(next), ticket: { id, setup } };
});

route('POST', '/kraken/finish', true, async ({ ctx, body, profile }) => {
  const id = stringField(body, 'id', 64);
  const pending = profile.battle;
  if (!pending || pending.id !== id || pending.kind !== 'kraken' || !pending.setup) throw new HttpError(409, 'That fight is already over.');
  const result = runBattle(pending.setup, body.inputs).result!;
  const won = result.reason === 'repelled';
  let next: Profile = afterBattle({ ...profile, battle: null }, result, pending.setup.seed);
  const level = pending.setup.kraken?.level ?? 1;
  const before = next.resources;
  const resources = won ? earn(before, { gold: KRAKEN.reward.gold[level - 1]!, ectoplasm: KRAKEN.reward.ectoplasm[level - 1]! }, capsFor(next.homeLevel)) : before;
  const rewards = { gold: resources.gold - before.gold, ectoplasm: resources.ectoplasm - before.ectoplasm };
  next = { ...next, resources, infamy: next.infamy + (won ? REWARDS.infamyPerCapture : 0) };
  if (won) next = bumpStat(next, 'krakenSlain');
  next = addReport(next, {
    at: ctx.now(),
    title: won ? 'You drove off the kraken' : 'The kraken dragged Last Light down',
    detail: `${result.tentaclesCut ?? 0} of ${result.tentaclesTotal ?? 0} tentacles cut.${won ? ` +${rewards.gold} gold, +${rewards.ectoplasm} ectoplasm.` : ''}`,
    tone: won ? 'good' : 'bad',
  });
  await saveProfile(ctx, next);
  return { profile: publicProfile(next), outcome: { result, won, rewards } };
});

route('POST', '/visits/treat', true, async ({ ctx, profile }) => {
  const now = ctx.now();
  const visitor = visitorAt(profile, now);
  if (!visitor) throw new HttpError(409, 'Nobody is calling at Last Light.');
  const resources = spend(profile.resources, { gold: visitor.demand, ectoplasm: 0 });
  if (!resources) throw new HttpError(400, `You haven't got ${visitor.demand} gold. Refuse them, or come back richer.`);
  let next: Profile = bumpStat(claim({ ...profile, resources, infamy: profile.infamy + VISITS.treatInfamy }, visitor.id), 'visitsAnswered');
  let clue: string[] | null = null;
  if (roll(ctx) < VISITS.treatMapChance) {
    const granted = grantMap(ctx, next);
    next = granted.profile;
    clue = granted.clue;
  }
  next = addReport(next, {
    at: now,
    title: `You gave ${visitor.name} a treat`,
    detail: `${visitor.demand} gold, and they left in peace.${clue ? ' They left a torn treasure map in thanks.' : ''}`,
    tone: 'neutral',
  });
  await saveProfile(ctx, next);
  return { profile: publicProfile(next), outcome: { paid: visitor.demand, clue } };
});

route('POST', '/visits/refuse', true, async ({ ctx, profile }) => {
  const now = ctx.now();
  requireAfloat(profile);
  const visitor = visitorAt(profile, now);
  if (!visitor) throw new HttpError(409, 'Nobody is calling at Last Light.');
  const id = randomHex(ctx, 8);
  const setup = trickSetup(profile, ctx.random());
  const battle: PendingBattle = { id, kind: 'trick', setup, puzzleSeed: 0, target: `${visitor.id}|${visitor.demand}|${visitor.name}`, startedAt: now };
  const next = bumpStat(claim({ ...profile, battle }, visitor.id), 'visitsAnswered');
  await saveProfile(ctx, next);
  return { profile: publicProfile(next), ticket: { id, setup, name: visitor.name, demand: visitor.demand } };
});

route('POST', '/visits/finish', true, async ({ ctx, body, profile }) => {
  const id = stringField(body, 'id', 64);
  const pending = profile.battle;
  if (!pending || pending.id !== id || pending.kind !== 'trick' || !pending.setup) throw new HttpError(409, 'That trick is already over.');
  const [, demandText, name = 'The caller'] = pending.target.split('|');
  const demand = Math.max(0, Math.floor(Number(demandText) || 0));
  const result = runBattle(pending.setup, body.inputs).result!;
  const held = result.reason === 'repelled' || (result.reason === 'dawn' && !result.keepDestroyed);
  let next: Profile = afterBattle({ ...profile, battle: null }, result, pending.setup.seed);
  const sunk = result.ghostsSunk;
  const before = next.resources;
  let resources = earn(before, { ectoplasm: sunk * REWARDS.ghostShipEctoplasm, gold: result.reason === 'repelled' ? Math.round(demand * VISITS.trickBounty) : 0 }, capsFor(next.homeLevel));
  let taken = 0;
  if (!held) {
    // The trick worked: they take what they asked for, or all the gold there is.
    taken = Math.min(demand, resources.gold + resources.cursedGold);
    resources = spend(resources, { gold: taken, ectoplasm: 0 }) ?? resources;
  }
  const rewards = { gold: Math.max(0, resources.gold + resources.cursedGold - before.gold - before.cursedGold), ectoplasm: resources.ectoplasm - before.ectoplasm };
  next = { ...next, resources, stats: { ...next.stats, ghostShipsSunk: next.stats.ghostShipsSunk + sunk } };
  next = addReport(next, {
    at: ctx.now(),
    title: held ? `You saw off ${name}'s trick` : `${name}'s trick worked`,
    detail: held ? `${sunk} of ${result.ghostsTotal} of their haunted ships sunk. +${rewards.gold} gold.` : `They took ${taken} gold.`,
    tone: held ? 'good' : 'bad',
  });
  await saveProfile(ctx, next);
  return { profile: publicProfile(next), outcome: { result, held, rewards, taken, name } };
});
