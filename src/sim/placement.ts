/**
 * Where defenses may stand on Last Light (free-placement spec): towers on the beach away from its
 * edge, the keep, the landmarks and each other; mines in open water near the shore. Pure.
 */
import { HOME_LANDMARKS, PLACEMENT, TROOPS, WORLD } from './balance';
import { mineSlotPosition, slotPosition, type DefenseType, type PlacedDefense, type Point } from './layout';
import { homeShape, hullDiscs, insideDiscs, landDiscs, shoreGap, type IslandShape } from './shape';

/** What a spot is checked against: the island's radius and shape, and what may not be built on. */
export interface PlacementGround {
  readonly radius: number;
  readonly shape?: IslandShape;
  readonly landmarks: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
}

/** Last Light with the land it owns. */
export function homeGround(land: readonly string[] | undefined): PlacementGround {
  const shape = homeShape(land);
  return { radius: WORLD.homeIslandRadius, ...(shape ? { shape } : {}), landmarks: HOME_LANDMARKS };
}

export const isTowerType = (type: DefenseType) => type !== 'mine';

/**
 * Why a defense of `type` can't stand at (x, z), or null when it can. `others` are the spots of the
 * other defenses of the same kind (towers for a tower, mines for a mine).
 */
export function placementProblem(type: DefenseType, x: number, z: number, ground: PlacementGround, others: readonly Point[]): string | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 'Pick a spot on the island.';
  if (isTowerType(type)) {
    if (!insideDiscs(landDiscs(ground.radius, ground.shape, TROOPS.beach), x, z, PLACEMENT.coastMargin)) return "Towers stand on dry land, away from the water's edge.";
    if (Math.hypot(x, z) < PLACEMENT.keepClear) return 'Too close to the lighthouse.';
    if (ground.landmarks.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius)) return 'Leave the barracks and the dock clear.';
    if (others.some((o) => Math.hypot(x - o.x, z - o.z) < PLACEMENT.towerSpacing)) return 'Too close to another tower.';
    return null;
  }
  const gap = shoreGap(hullDiscs(ground.radius, ground.shape), x, z);
  if (gap < PLACEMENT.mineMin) return 'Mines float in open water, off the shore.';
  if (gap > PLACEMENT.mineMax) return `Too far out: mines must lie within ${PLACEMENT.mineMax} m of the shore.`;
  if (others.some((o) => Math.hypot(x - o.x, z - o.z) < PLACEMENT.mineSpacing)) return 'Too close to another mine.';
  return null;
}

/** True when a defense has a clean spot of its own. */
export function hasSpot(d: Pick<PlacedDefense, 'x' | 'z'>): d is { x: number; z: number } {
  return typeof d.x === 'number' && typeof d.z === 'number' && Number.isFinite(d.x) && Number.isFinite(d.z) && Math.hypot(d.x, d.z) <= PLACEMENT.maxSpot;
}

/** Where a defense stands: its spot, or else its slot position (as before spots existed). */
export function defenseSpot(d: PlacedDefense, radius: number, slotCount: number, mineSlotCount: number, shape?: IslandShape): Point {
  if (hasSpot(d)) return { x: d.x, z: d.z };
  return d.type === 'mine' ? mineSlotPosition(radius, d.slot, mineSlotCount, shape) : slotPosition(radius, d.slot, slotCount);
}

/** Every defense without a spot fixed where it stands now, so a change in the spot limit never moves it. */
export function fixSpots(defenses: readonly PlacedDefense[], radius: number, slotCount: number, mineSlotCount: number, shape?: IslandShape): PlacedDefense[] {
  return defenses.map((d) => {
    if (hasSpot(d)) return d;
    const p = defenseSpot(d, radius, slotCount, mineSlotCount, shape);
    return { ...d, x: p.x, z: p.z };
  });
}
