/**
 * The open sea's events, all worked out from the world seed and the clock, so the client and
 * the server agree on them without talking: drifting fog banks (some hiding a ghost ambush),
 * Mary Celeste drifters, and the treasure maps' buried chests.
 */
import { SEA, WORLD } from './balance';
import type { BattleSetup, Loadout } from './battle';
import { TAU, clamp } from './math';
import type { Profile, TreasureMap } from './profile';
import { createRng, mixSeed } from './rng';
import { fortLevelAt, type Island, type World } from './world';

/** Which round of the sea's clock a time falls in. Drifters and ambushes change every round. */
export function seaWindow(now: number): number {
  return Math.floor(now / (SEA.windowSeconds * 1000));
}

export interface FogBank {
  readonly index: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** The fog banks at a time: each drifts round Last Light on its own circle. */
export function fogBanksAt(worldSeed: number, now: number): FogBank[] {
  const rng = createRng(mixSeed(worldSeed, 0xf06b));
  const seconds = now / 1000;
  const out: FogBank[] = [];
  for (let i = 0; i < SEA.fogBanks; i++) {
    const distance = rng.range(SEA.fogDistance[0], SEA.fogDistance[1]);
    const start = rng.range(0, TAU);
    const radius = rng.range(SEA.fogRadius[0], SEA.fogRadius[1]);
    const speed = rng.range(SEA.fogDrift[0], SEA.fogDrift[1]) * (rng.next() < 0.5 ? 1 : -1);
    // Angular speed times time, reduced first so huge clocks keep their precision.
    const period = TAU / Math.abs(speed / distance);
    const a = start + Math.sign(speed) * ((seconds % period) / period) * TAU;
    out.push({ index: i, x: Math.sin(a) * distance, z: Math.cos(a) * distance, radius });
  }
  return out;
}

/** True when this fog bank hides a ghost ambush in this round. */
export function bankHoldsAmbush(worldSeed: number, bank: number, round: number): boolean {
  return createRng(mixSeed(mixSeed(worldSeed, 0xa3b5), round * 16 + bank)).next() < SEA.ambushChance;
}

export const ambushId = (round: number, bank: number) => `fog:${round}:${bank}`;

/** The fog bank a point lies in, and how deep (0 at the edge, 1 at the heart), or null. */
export function fogAt(banks: readonly FogBank[], x: number, z: number): { bank: FogBank; depth: number } | null {
  let best: { bank: FogBank; depth: number } | null = null;
  for (const bank of banks) {
    const d = Math.hypot(bank.x - x, bank.z - z);
    if (d >= bank.radius) continue;
    const depth = 1 - d / bank.radius;
    if (!best || depth > best.depth) best = { bank, depth };
  }
  return best;
}

export interface Drifter {
  readonly id: string;
  readonly round: number;
  readonly index: number;
  readonly x: number;
  readonly z: number;
  /** Direction it drifts, radians (heading convention). */
  readonly heading: number;
}

export const drifterId = (round: number, index: number) => `drift:${round}:${index}`;

/** The drifting derelicts of a round, each circling slowly on a loop clear of every island. */
export function driftersAt(world: World, now: number): Drifter[] {
  const round = seaWindow(now);
  const t = now / 1000 - round * SEA.windowSeconds;
  const out: Drifter[] = [];
  for (let k = 0; k < SEA.drifters; k++) {
    const rng = createRng(mixSeed(mixSeed(world.seed, 0xd71f), round * 8 + k));
    let cx = 0;
    let cz = 0;
    for (let attempt = 0; attempt < 20; attempt++) {
      const a = rng.range(0, TAU);
      const d = rng.range(SEA.driftDistance[0], SEA.driftDistance[1]);
      cx = Math.sin(a) * d;
      cz = Math.cos(a) * d;
      if (world.islands.every((i) => Math.hypot(i.x - cx, i.z - cz) > i.radius + SEA.driftClearance)) break;
    }
    const dir = rng.next() < 0.5 ? 1 : -1;
    const phase = rng.range(0, TAU) + dir * ((t * SEA.driftSpeed) / SEA.driftLoop);
    const x = cx + Math.sin(phase) * SEA.driftLoop;
    const z = cz + Math.cos(phase) * SEA.driftLoop;
    out.push({ id: drifterId(round, k), round, index: k, x, z, heading: phase + (dir * Math.PI) / 2 });
  }
  return out;
}

/** The drifter with this id, if it is afloat at this time. */
export function findDrifter(world: World, now: number, id: string): Drifter | null {
  return driftersAt(world, now).find((d) => d.id === id) ?? null;
}

export type DrifterFind = 'loot' | 'map' | 'trap';

/** What a drifter holds, from a random number in [0, 1). */
export function drifterFind(roll: number): DrifterFind {
  const r = clamp(roll, 0, 0.999999);
  if (r < SEA.driftOdds.loot) return 'loot';
  if (r < SEA.driftOdds.loot + SEA.driftOdds.map) return 'map';
  return 'trap';
}

/** How hard the sea is at a point: the fort level an island there would have. */
export function seaLevel(x: number, z: number): number {
  return fortLevelAt(Math.hypot(x, z));
}

/** The ghost ships of an ambush at this sea level. */
export function ambushFleet(level: number): { count: number; level: number } {
  const i = clamp(Math.round(level), 1, SEA.ambushGhosts.length) - 1;
  return { count: SEA.ambushGhosts[i]!, level: SEA.ambushLevel[i]! };
}

/** The guardians of a buried chest on an island of this fort level. */
export function guardianFleet(level: number): { count: number; level: number } {
  const i = clamp(Math.round(level), 1, SEA.guardians.length) - 1;
  return { count: SEA.guardians[i]!, level: SEA.guardianLevel[i]! };
}

/** A battle at sea against ghost ships: round a bare reef, or a treasure island's beach. */
export function ambushSetup(seed: number, loadout: Loadout, fleet: { count: number; level: number }, island?: Island): BattleSetup {
  return {
    seed,
    mode: 'ambush',
    island: { radius: island?.radius ?? SEA.reefRadius, living: false, level: 1, seed: island?.seed ?? seed, slotCount: 1, mineSlotCount: 0 },
    defenses: [],
    loadout,
    fleet,
    timeLimitSeconds: SEA.ambushSeconds,
  };
}

/** Where the ship must lie to dig for a map's chest: just off the island's shore. */
export function digSpot(island: Island, angle: number): { x: number; z: number } {
  const r = island.radius + 10;
  return { x: island.x + Math.sin(angle) * r, z: island.z + Math.cos(angle) * r };
}

/** Where the X is marked on the beach. */
export function markSpot(island: Island, angle: number): { x: number; z: number } {
  const r = island.radius * 0.82;
  return { x: island.x + Math.sin(angle) * r, z: island.z + Math.cos(angle) * r };
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;

/** A compass word for a direction on the sea (north is −Z, east is +X). */
export function compassWord(dx: number, dz: number): string {
  const bearing = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return COMPASS[((Math.round(bearing / 45) % 8) + 8) % 8]!;
}

/** The island's name with some letters torn away, the same for every reading of a map. */
export function tornName(name: string, seed: number): string {
  const rng = createRng(seed);
  return [...name].map((c, i) => (/[a-z]/i.test(c) && i > 0 && rng.next() < 0.45 ? '_' : c)).join('');
}

/** A map's riddle, in plain words: a bearing and distance from Last Light, a torn name, and which shore. */
export function mapClue(world: World, map: TreasureMap): string[] {
  const island = world.islands[map.islandId];
  if (!island) return ['The map is too torn to read.'];
  const metres = Math.round(Math.hypot(island.x, island.z) / 100) * 100;
  return [
    `Sail ${compassWord(island.x, island.z)} from ${WORLD.homeName}, about ${metres} m.`,
    `The island's name is torn: "${tornName(island.name, mixSeed(island.seed, map.islandId))}".`,
    `X marks the ${compassWord(Math.sin(map.angle), Math.cos(map.angle))} shore. A ghost guards it.`,
  ];
}

/** A new map from two random numbers in [0, 1): a haunted island and a spot round its shore. */
export function newMap(world: World, id: string, rollIsland: number, rollAngle: number): TreasureMap {
  const haunted = world.islands.filter((i) => i.kind === 'haunted');
  const island = haunted[Math.floor(clamp(rollIsland, 0, 0.999999) * haunted.length)] ?? world.islands[1]!;
  return { id, islandId: island.id, angle: clamp(rollAngle, 0, 1) * TAU };
}

/** The last lines in a drifter's log, one per ship, in the spirit of the Mary Celeste (found adrift and empty, 1872). */
const LOGS = [
  'Fog again. The bell rang by itself at the middle watch.',
  'Cook swears he saw lights under the water. Rations halved.',
  'The compass spins. Mate says we passed the same rock thrice.',
  'Lifeboat gone. Table laid for supper. Nobody aboard.',
  'Heard singing off the bow. The men went to look.',
  'Something knocks on the hull from below. Every night now.',
] as const;

/** The drifter's last log entry, the same for everyone who boards it. */
export function drifterLog(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return LOGS[h % LOGS.length]!;
}

/** Adds a map if there is room. */
export function addMap(profile: Profile, map: TreasureMap): Profile {
  const maps = profile.maps ?? [];
  if (maps.length >= SEA.maxMaps || maps.some((m) => m.id === map.id)) return profile;
  return { ...profile, maps: [...maps, map] };
}

/** Removes a map once its chest is dug up. */
export function removeMap(profile: Profile, id: string): Profile {
  return { ...profile, maps: (profile.maps ?? []).filter((m) => m.id !== id) };
}
