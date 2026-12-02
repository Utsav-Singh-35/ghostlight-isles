import { FORTS, LAND, SHAPES, SHIP, WORLD } from './balance';
import { clamp } from './math';
import { createRng, mixSeed } from './rng';
import { createShip, stepShip, type ShipInput, type ShipState } from './ship';
import { farReach, hullDiscs, islandShape, type Disc, type IslandShape } from './shape';

export type IslandKind = 'home' | 'haunted';

export interface Island {
  readonly id: number;
  readonly name: string;
  readonly kind: IslandKind;
  readonly x: number;
  readonly z: number;
  /** Shore radius at the waterline, metres. */
  readonly radius: number;
  /** Seed for the island's shape and props. */
  readonly seed: number;
  /** Hills beyond the main circle (island-shapes). Missing means round. */
  readonly shape?: IslandShape;
}

export interface World {
  readonly seed: number;
  readonly radius: number;
  readonly islands: readonly Island[];
  readonly spawn: { readonly x: number; readonly z: number; readonly heading: number };
}

export interface WorldState {
  readonly tick: number;
  readonly ship: ShipState;
}

const HAUNTED_NAMES = [
  'Gallows Key',
  "Widow's Reef",
  'Bonefire Isle',
  'Drowned Bell',
  'Hollow Cay',
  'Saltgrave',
  'Wraith Atoll',
  'Candlewick Rock',
  "Mourner's Rest",
  'Lantern Shoal',
  'Corpse Candle Cay',
  'Grimwater',
  'Banshee Point',
  'Black Spot Isle',
  'Ashen Spit',
  'Coffin Rock',
  'Shroud Island',
  'Revenant Reef',
  'Knell Island',
  'Cinder Cay',
  "Sexton's Shoal",
  "Hangman's Isle",
  'Moonless Key',
  'Owl Light Isle',
] as const;

/** The circle a ship's centre can't enter: shore radius × collisionScale plus the hull radius. */
export function collisionRadius(island: Island): number {
  return island.radius * WORLD.collisionScale + SHIP.radius;
}

/** How hard a haunted fort is, 1 to 5. */
export type FortLevel = 1 | 2 | 3 | 4 | 5;

/** The fort level of a haunted island this far from Last Light. Squaring the share spreads the levels by area. */
export function fortLevelAt(distance: number): FortLevel {
  const share = Number.isFinite(distance) ? Math.max(0, distance) / FORTS.levelReach : 0;
  return (1 + Math.floor(Math.min(0.9999, share * share) * FORTS.levels)) as FortLevel;
}

/** Builds the islands and the starting point for a seed. The same seed always gives the same world. */
export function generateWorld(seed: number): World {
  const rng = createRng(seed);
  const names = rng.shuffle(HAUNTED_NAMES);
  const maxReach = WORLD.radius - WORLD.edgeMargin;

  const islands: Island[] = [
    {
      id: 0,
      name: WORLD.homeName,
      kind: 'home',
      x: 0,
      z: 0,
      radius: WORLD.homeIslandRadius,
      seed: mixSeed(seed, 0),
    },
  ];

  for (let attempt = 0; attempt < WORLD.placementAttempts && islands.length < WORLD.islandCount; attempt++) {
    const id = islands.length;
    // The first haunted island sits ahead of the spawn, so it shows through the fog at once.
    const first = id === 1;
    const angle = first
      ? rng.range(-WORLD.firstIslandMaxAngle, WORLD.firstIslandMaxAngle)
      : rng.range(-Math.PI, Math.PI);
    const distance = first
      ? rng.range(WORLD.firstIslandMinDistance, WORLD.firstIslandMaxDistance)
      : Math.sqrt(rng.next()) * maxReach;
    // Forts get harder further out, and harder islands are bigger.
    const [minRadius, maxRadius] = FORTS.islandRadius[fortLevelAt(distance) - 1]!;
    const radius = rng.range(minRadius, maxRadius);
    const x = Math.sin(angle) * distance;
    const z = Math.cos(angle) * distance;

    if (distance + radius > maxReach) continue;
    const crowded = islands.some(
      (other) => Math.hypot(other.x - x, other.z - z) < other.radius + radius + WORLD.islandGap,
    );
    if (crowded) continue;

    islands.push({
      id,
      name: names[id - 1] as string,
      kind: 'haunted',
      x,
      z,
      radius,
      seed: mixSeed(seed, id),
    });
  }

  return {
    seed,
    radius: WORLD.radius,
    islands,
    spawn: { x: 0, z: WORLD.homeIslandRadius + WORLD.spawnOffset, heading: 0 },
  };
}

/**
 * The world with every haunted island's coastline (island-shapes): each shape comes from the
 * island's own seed and fits the water round it. Positions, radii and seeds don't change.
 */
export function shapeWorld(world: World): World {
  const islands = world.islands;
  return { ...world, islands: islands.map((island) => (island.kind === 'home' ? island : withShape(island, islandShape(island.seed, island.radius, shapeLimit(island, islands))))) };
}

const withShape = (island: Island, shape: IslandShape | undefined): Island => {
  const { shape: _old, ...rest } = island;
  void _old;
  return shape ? { ...rest, shape } : rest;
};

/**
 * How far a haunted island's land may reach from its keep, metres: within `SHAPES.maxReach` radii,
 * inside the sea's edge, and leaving `SHAPES.clearance` of open water to each neighbour's share of the
 * gap (Last Light counts at its largest, with every plot of land it could buy).
 */
export function shapeLimit(island: Island, islands: readonly Island[]): number {
  const d = Math.hypot(island.x, island.z);
  let limit = Math.min(island.radius * SHAPES.maxReach, WORLD.radius - SHAPES.edgeRoom - d);
  for (const other of islands) {
    if (other === island) continue;
    const apart = Math.hypot(other.x - island.x, other.z - island.z);
    if (other.kind === 'home') {
      // Last Light's land is fixed: this island may use all the water left, less the clearance.
      limit = Math.min(limit, apart - other.radius * LAND.homeReach - SHAPES.clearance);
    } else {
      const gap = apart - other.radius - island.radius;
      limit = Math.min(limit, island.radius + gap / 2 - SHAPES.clearance);
    }
  }
  return Math.max(island.radius, limit);
}

/** The world with Last Light's land as its shape (or round without any). */
export function withHomeShape(world: World, shape: IslandShape | undefined): World {
  return { ...world, islands: world.islands.map((island) => (island.kind === 'home' ? withShape(island, shape) : island)) };
}

/** A shaped island's hull discs in world coordinates, worked out once per island. */
const hullCache = new WeakMap<Island, Disc[]>();
function islandHull(island: Island): Disc[] {
  let discs = hullCache.get(island);
  if (!discs) {
    discs = hullDiscs(island.radius, island.shape, { x: island.x, z: island.z });
    hullCache.set(island, discs);
  }
  return discs;
}

export function createWorldState(world: World): WorldState {
  return { tick: 0, ship: createShip(world.spawn.x, world.spawn.z, world.spawn.heading) };
}

/** Advances the world by one tick. */
export function stepWorld(world: World, state: WorldState, input: ShipInput, dt: number): WorldState {
  const ship = resolveCollisions(world, stepShip(state.ship, input, dt));
  return { tick: state.tick + 1, ship };
}

/** How close a ship centre may sit inside a collision circle before it is pushed out. */
const PUSH_TOLERANCE = 1e-7;

/**
 * Pushes the ship out of any island and back inside the world's edge.
 * A head-on hit stops the ship; a glancing hit lets it slide along the shore.
 */
export function resolveCollisions(world: World, ship: ShipState): ShipState {
  let { x, z, speed } = ship;
  const fx = Math.sin(ship.heading);
  const fz = Math.cos(ship.heading);
  const slideCap = (impact: number) => SHIP.maxSpeed * WORLD.shoreSlide * (1 - impact);

  const pushOut = (cx: number, cz: number, limit: number) => {
    const dx = x - cx;
    const dz = z - cz;
    const distance = Math.hypot(dx, dz);
    if (distance >= limit - PUSH_TOLERANCE) return;
    // Outward from the hill's centre; straight back along the heading if exactly at the centre.
    const nx = distance > 1e-9 ? dx / distance : -fx;
    const nz = distance > 1e-9 ? dz / distance : -fz;
    x = cx + nx * limit;
    z = cz + nz * limit;
    const impact = clamp(-(fx * nx + fz * nz), 0, 1);
    speed = Math.min(speed, slideCap(impact));
  };
  for (const island of world.islands) {
    if (!island.shape) {
      pushOut(island.x, island.z, collisionRadius(island));
      continue;
    }
    // A shaped island: out of each hill in turn; more passes catch a push into a neighbour.
    const discs = islandHull(island);
    for (let pass = 0; pass < 3; pass++) for (const d of discs) pushOut(d.x, d.z, d.r);
    // In the crevice where two hills meet the pushes can trade the ship back and forth: then it goes
    // out along the line from the island's centre, past every hill on that line.
    if (discs.some((d) => Math.hypot(x - d.x, z - d.z) < d.r - PUSH_TOLERANCE)) {
      const angle = Math.atan2(x - island.x, z - island.z);
      const local = discs.map((d) => ({ x: d.x - island.x, z: d.z - island.z, r: d.r }));
      const out = farReach(local, angle) + 1e-6;
      x = island.x + Math.sin(angle) * out;
      z = island.z + Math.cos(angle) * out;
      speed = Math.min(speed, slideCap(1));
    }
  }

  const fromCentre = Math.hypot(x, z);
  if (fromCentre > world.radius) {
    const nx = x / fromCentre;
    const nz = z / fromCentre;
    x = nx * world.radius;
    z = nz * world.radius;
    const impact = clamp(fx * nx + fz * nz, 0, 1);
    speed = Math.min(speed, slideCap(impact));
  }

  if (x === ship.x && z === ship.z && speed === ship.speed) return ship;
  return { ...ship, x, z, speed };
}

/** True when the ship is touching an island's collision circle (run aground). */
export function isAground(world: World, ship: ShipState): Island | null {
  for (const island of world.islands) {
    if (!island.shape) {
      if (Math.hypot(ship.x - island.x, ship.z - island.z) <= collisionRadius(island) + 0.05) return island;
    } else if (islandHull(island).some((d) => Math.hypot(ship.x - d.x, ship.z - d.z) <= d.r + 0.05)) {
      return island;
    }
  }
  return null;
}
