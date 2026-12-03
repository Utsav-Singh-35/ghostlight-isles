/**
 * The demo for guest accounts only (guest-demo spec): a built-up Last Light and a strong fleet for
 * every new guest, and big demo islands only demo guests may raid. Pure and deterministic: every
 * layout comes from a seed, and every spot passes the free-placement rules, so a demo base is an
 * ordinary base that building, moving, sieges and raids take as it is.
 */
import { BATTLE, DEMO, SHAPES, TROOPS, WORLD } from './balance';
import type { BattleSetup, Loadout } from './battle';
import { TOWER_TYPES, type DefenseLevel, type DefenseType, type PlacedDefense, type Point, type TowerType } from './layout';
import { TAU } from './math';
import { homeGround, placementProblem, type PlacementGround } from './placement';
import { createProfile, type Profile } from './profile';
import { createRng, hashSeed, type Rng } from './rng';
import { PLOT_IDS, farReach, hullDiscs, islandShape, landDiscs, type IslandShape } from './shape';
import type { TroopCounts } from './troops';

/** One demo island as `DEMO.islands` lists it. */
export type DemoIslandSpec = (typeof DEMO.islands)[number];

/** A demo island, built from its spec's seed. */
export interface DemoIsland {
  readonly id: string;
  readonly name: string;
  /** The island's seed for its terrain, coastline and layout. */
  readonly seed: number;
  readonly shape: IslandShape | undefined;
  readonly defenses: readonly PlacedDefense[];
  readonly garrison: TroopCounts;
  readonly infamy: number;
}

/** Spots where a tower may stand with nothing else built: a grid over the island's beach. */
function towerCandidates(ground: PlacementGround): Point[] {
  const discs = landDiscs(ground.radius, ground.shape, TROOPS.beach);
  const step = DEMO.grid;
  const minX = Math.min(...discs.map((d) => d.x - d.r));
  const maxX = Math.max(...discs.map((d) => d.x + d.r));
  const minZ = Math.min(...discs.map((d) => d.z - d.r));
  const maxZ = Math.max(...discs.map((d) => d.z + d.r));
  const out: Point[] = [];
  for (let x = Math.ceil(minX / step) * step; x <= maxX; x += step) {
    for (let z = Math.ceil(minZ / step) * step; z <= maxZ; z += step) {
      if (placementProblem('cannonTower', x, z, ground, []) === null) out.push({ x, z });
    }
  }
  return out;
}

/** Spots where a mine may float with nothing else built: along rays round the island, a few gaps off its hull line. */
function mineCandidates(ground: PlacementGround): Point[] {
  const hull = hullDiscs(ground.radius, ground.shape);
  const out: Point[] = [];
  for (let k = 0; k < DEMO.mineRays; k++) {
    const angle = (k / DEMO.mineRays) * TAU;
    const reach = farReach(hull, angle);
    for (const gap of DEMO.mineGaps) {
      const x = Math.sin(angle) * (reach + gap);
      const z = Math.cos(angle) * (reach + gap);
      if (placementProblem('mine', x, z, ground, []) === null) out.push({ x, z });
    }
  }
  return out;
}

/**
 * Farthest-point picking: each pick is the candidate farthest from the keep and from every spot
 * picked so far (ties to the earlier one in a shuffled order), and is checked against the earlier
 * picks by the placement rules. So the spots spread over the whole island, its far hills first.
 */
function spread(type: DefenseType, candidates: readonly Point[], count: number, ground: PlacementGround, rng: Rng): Point[] {
  const order = rng.shuffle(candidates);
  const room = order.map((p) => Math.hypot(p.x, p.z));
  const picked: Point[] = [];
  while (picked.length < count) {
    let best = -1;
    for (let i = 0; i < order.length; i++) if (room[i]! > (best < 0 ? -Infinity : room[best]!)) best = i;
    if (best < 0) break;
    const p = order[best]!;
    room[best] = -Infinity;
    if (placementProblem(type, p.x, p.z, ground, picked) !== null) continue;
    picked.push(p);
    for (let i = 0; i < order.length; i++) {
      if (room[i] !== -Infinity) room[i] = Math.min(room[i]!, Math.hypot(order[i]!.x - p.x, order[i]!.z - p.z));
    }
  }
  return picked;
}

/**
 * A base spread over an island: the given towers of each kind (`topShare` of them at level 3, the
 * rest at level 2, kinds and levels dealt out in shuffled order) and mines, in slots 0, 1, 2… of
 * their kind, every one at a spot of its own.
 */
function spreadBase(ground: PlacementGround, towers: Readonly<Record<TowerType, number>>, topShare: number, mines: number, mineLevel: DefenseLevel, rng: Rng): PlacedDefense[] {
  const kinds = rng.shuffle(TOWER_TYPES.flatMap((t) => Array.from({ length: towers[t] }, () => t)));
  const top = Math.floor(kinds.length * topShare);
  const levels = rng.shuffle(kinds.map((_, i): DefenseLevel => (i < top ? 3 : 2)));
  const towerSpots = spread('cannonTower', towerCandidates(ground), kinds.length, ground, rng);
  const mineSpots = spread('mine', mineCandidates(ground), mines, ground, rng);
  return [
    ...towerSpots.map((p, slot): PlacedDefense => ({ type: kinds[slot]!, level: levels[slot]!, slot, x: p.x, z: p.z })),
    ...mineSpots.map((p, slot): PlacedDefense => ({ type: 'mine', level: mineLevel, slot, x: p.x, z: p.z })),
  ];
}

/** A new guest with the demo base and the demo fleet. The layout comes from their id. */
export function demoProfile(id: string, name: string, now: number): Profile {
  const rng = createRng(hashSeed(`demo-base:${id}`));
  return {
    ...createProfile(id, name, '', now),
    resources: { ...DEMO.resources },
    homeLevel: DEMO.homeLevel,
    land: [...PLOT_IDS],
    defenses: spreadBase(homeGround(PLOT_IDS), DEMO.towers, DEMO.topShare, DEMO.mines, DEMO.mineLevel, rng),
    weapons: { ...DEMO.weapons },
    fleet: { ships: [...DEMO.fleet.ships], flagship: DEMO.fleet.flagship, escorts: [...DEMO.fleet.escorts] },
    troops: { ship: { ...DEMO.troops.ship }, island: { ...DEMO.troops.island } },
    trialBattles: 0,
    demo: true,
  };
}

/** A demo island from its spec: its own coastline, and a big base spread over it. It has no barracks or dock. */
export function demoIsland(spec: DemoIslandSpec): DemoIsland {
  const seed = hashSeed(spec.seed);
  const radius = WORLD.homeIslandRadius;
  const shape = islandShape(seed, radius, radius * SHAPES.maxReach);
  const ground: PlacementGround = { radius, ...(shape ? { shape } : {}), landmarks: [] };
  const defenses = spreadBase(ground, spec.towers, spec.topShare, spec.mines, spec.mineLevel, createRng(seed));
  return { id: spec.id, name: spec.name, seed, shape, defenses, garrison: { ...spec.garrison }, infamy: spec.infamy };
}

/** The battle for a demo island: a level-3 living island with its own coastline, fought like a raid on a captain. */
export function demoIslandSetup(island: DemoIsland, loadout: Loadout, seed: number, party: TroopCounts = {}): BattleSetup {
  const towers = island.defenses.filter((d) => d.type !== 'mine').length;
  return {
    seed,
    mode: 'assault',
    island: {
      radius: WORLD.homeIslandRadius,
      living: true,
      level: DEMO.homeLevel,
      seed: island.seed,
      slotCount: Math.max(1, towers),
      mineSlotCount: island.defenses.length - towers,
      ...(island.shape ? { shape: island.shape } : {}),
    },
    defenses: island.defenses,
    loadout,
    fleet: { count: 0, level: 1 },
    timeLimitSeconds: BATTLE.timeLimitSeconds,
    party,
    garrison: { ...island.garrison },
    captain: true,
  };
}
