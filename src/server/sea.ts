/**
 * The open sea's events on the server: fog ambushes, boarding drifters, digging up treasure, and
 * the ambush battles they lead to. The server works out every event from the world seed and its
 * own clock, and pays only what its replay of a battle earns.
 */
import { REWARDS, SEA } from '../sim/balance';
import { runBattle } from '../sim/battle';
import { capsFor, earn } from '../sim/economy';
import { fortDifficulty } from '../sim/layout';
import { addReport, bumpStat, claim, hasClaimed, loadoutOf, publicProfile, type PendingBattle, type Profile } from '../sim/profile';
import {
  addMap,
  ambushFleet,
  ambushId,
  ambushSetup,
  bankHoldsAmbush,
  drifterFind,
  drifterLog,
  findDrifter,
  fogBanksAt,
  guardianFleet,
  mapClue,
  newMap,
  removeMap,
  seaLevel,
  seaWindow,
} from '../sim/sea';
import { afterBattle } from './aftermath';
import { STANDARD_WORLD, requireAfloat } from './capture';
import { saveProfile } from './players';
import { HttpError, intField, randomHex, route, stringField, type ServerContext } from './router';

/** A random number in [0, 1) from the server's source. */
export const roll = (ctx: ServerContext) => ctx.random() / 4294967296;

/** Seconds a drifter or fog bank may have moved on since the client saw it. */
const GRACE_MS = 20_000;

/** A new treasure map, if the captain has room for one. */
export function grantMap(ctx: ServerContext, profile: Profile): { profile: Profile; clue: string[] | null } {
  if ((profile.maps ?? []).length >= SEA.maxMaps) return { profile, clue: null };
  const map = newMap(STANDARD_WORLD, randomHex(ctx, 6), roll(ctx), roll(ctx));
  return { profile: addMap(profile, map), clue: mapClue(STANDARD_WORLD, map) };
}

async function startAmbush(ctx: ServerContext, profile: Profile, target: string, setup: PendingBattle['setup']) {
  const id = randomHex(ctx, 8);
  const battle: PendingBattle = { id, kind: 'ambush', setup, puzzleSeed: 0, target, startedAt: ctx.now() };
  const next = { ...profile, battle };
  await saveProfile(ctx, next);
  return { next, ticket: { id, setup } };
}

route('POST', '/sea/ambush', true, async ({ ctx, body, profile }) => {
  const bank = intField(body, 'bank', 0, SEA.fogBanks - 1);
  requireAfloat(profile);
  const now = ctx.now();
  // The round may have just turned since the client saw the fog: accept the one before too.
  const rounds = [seaWindow(now), seaWindow(now - GRACE_MS)];
  const round = rounds.find((r) => bankHoldsAmbush(STANDARD_WORLD.seed, bank, r) && !hasClaimed(profile, ambushId(r, bank)));
  if (round === undefined) throw new HttpError(409, 'The fog is empty now.');
  const fog = fogBanksAt(STANDARD_WORLD.seed, now)[bank]!;
  const setup = ambushSetup(ctx.random(), loadoutOf(profile), ambushFleet(seaLevel(fog.x, fog.z)));
  const { next, ticket } = await startAmbush(ctx, claim(profile, ambushId(round, bank)), ambushId(round, bank), setup);
  return { profile: publicProfile(next), ticket };
});

route('POST', '/sea/board', true, async ({ ctx, body, profile }) => {
  const id = stringField(body, 'id', 40);
  requireAfloat(profile);
  const now = ctx.now();
  const drifter = findDrifter(STANDARD_WORLD, now, id) ?? findDrifter(STANDARD_WORLD, now - GRACE_MS, id);
  if (!drifter) throw new HttpError(409, 'That ship has drifted off into the fog.');
  if (hasClaimed(profile, id)) throw new HttpError(409, 'You have already searched that ship.');
  let next = bumpStat(claim(profile, id), 'driftersBoarded');
  const log = drifterLog(id);
  let find = drifterFind(roll(ctx));
  if (find === 'map' && (next.maps ?? []).length >= SEA.maxMaps) find = 'loot';
  if (find === 'trap') {
    const setup = ambushSetup(ctx.random(), loadoutOf(next), ambushFleet(seaLevel(drifter.x, drifter.z)));
    const started = await startAmbush(ctx, next, id, setup);
    return { profile: publicProfile(started.next), outcome: { find, log }, ticket: started.ticket };
  }
  if (find === 'map') {
    const granted = grantMap(ctx, next);
    next = addReport(granted.profile, { at: now, title: 'You found a treasure map on a drifting ship', detail: (granted.clue ?? []).join(' '), tone: 'good' });
    await saveProfile(ctx, next);
    return { profile: publicProfile(next), outcome: { find, log, clue: granted.clue } };
  }
  const gold = SEA.driftGold[0] + Math.floor(roll(ctx) * (SEA.driftGold[1] - SEA.driftGold[0] + 1));
  const ectoplasm = SEA.driftEctoplasm[0] + Math.floor(roll(ctx) * (SEA.driftEctoplasm[1] - SEA.driftEctoplasm[0] + 1));
  const before = next.resources;
  const resources = earn(before, { gold, ectoplasm }, capsFor(next.homeLevel));
  const got = { gold: resources.gold - before.gold, ectoplasm: resources.ectoplasm - before.ectoplasm };
  next = addReport({ ...next, resources }, { at: now, title: 'You searched a drifting ship', detail: `Nobody aboard. You took ${got.gold} gold and ${got.ectoplasm} ectoplasm.`, tone: 'good' });
  await saveProfile(ctx, next);
  return { profile: publicProfile(next), outcome: { find, log, ...got } };
});

route('POST', '/maps/dig', true, async ({ ctx, body, profile }) => {
  const mapId = stringField(body, 'mapId', 40);
  requireAfloat(profile);
  const map = (profile.maps ?? []).find((m) => m.id === mapId);
  if (!map) throw new HttpError(404, "You don't hold that map.");
  const island = STANDARD_WORLD.islands[map.islandId]!;
  const setup = ambushSetup(ctx.random(), loadoutOf(profile), guardianFleet(fortDifficulty(island)), island);
  const { next, ticket } = await startAmbush(ctx, profile, `map:${map.id}`, setup);
  return { profile: publicProfile(next), ticket, islandName: island.name };
});

route('POST', '/sea/finish', true, async ({ ctx, body, profile }) => {
  const id = stringField(body, 'id', 64);
  const pending = profile.battle;
  if (!pending || pending.id !== id || pending.kind !== 'ambush' || !pending.setup) throw new HttpError(409, 'That fight is already over.');
  const now = ctx.now();
  const result = runBattle(pending.setup, body.inputs).result!;
  const won = result.reason === 'repelled';
  let next: Profile = afterBattle({ ...profile, battle: null }, result, pending.setup.seed);
  const sunk = result.ghostsSunk;
  const treasure = pending.target.startsWith('map:') ? (next.maps ?? []).find((m) => `map:${m.id}` === pending.target) ?? null : null;
  const gain = { gold: 0, cursedGold: sunk * REWARDS.ghostShipCursedGold, ectoplasm: sunk * REWARDS.ghostShipEctoplasm };
  if (won && treasure) {
    const level = fortDifficulty(STANDARD_WORLD.islands[treasure.islandId]!);
    gain.gold += SEA.chestGold[level - 1]!;
    gain.ectoplasm += SEA.chestEctoplasm[level - 1]!;
  } else if (won) {
    gain.gold += SEA.ambushBounty;
  }
  const before = next.resources;
  const resources = earn(before, gain, capsFor(next.homeLevel));
  const rewards = { gold: resources.gold - before.gold, cursedGold: resources.cursedGold - before.cursedGold, ectoplasm: resources.ectoplasm - before.ectoplasm };
  next = {
    ...next,
    resources,
    infamy: next.infamy + REWARDS.infamyPerGhostShip * sunk,
    stats: { ...next.stats, ghostShipsSunk: next.stats.ghostShipsSunk + sunk },
  };
  if (won && treasure) next = bumpStat(removeMap(next, treasure.id), 'treasuresDug');
  else if (won) next = bumpStat(next, 'ambushesWon');
  const what = treasure ? 'the treasure guardians' : 'the ghost ambush';
  next = addReport(next, {
    at: now,
    title: won ? (treasure ? 'You dug up the buried treasure' : 'You beat the ghost ambush') : `You fled ${what}`,
    detail: `${sunk} of ${result.ghostsTotal} ghost ships sunk. +${rewards.gold} gold, +${rewards.cursedGold} cursed gold, +${rewards.ectoplasm} ectoplasm.`,
    tone: won ? 'good' : 'bad',
  });
  await saveProfile(ctx, next);
  return { profile: publicProfile(next), outcome: { result, won, treasure: treasure !== null && won, rewards } };
});
