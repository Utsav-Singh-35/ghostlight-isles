/**
 * The crew ashore walking about Last Light (landing-parties Requirement 8). Drawn only: nothing
 * here changes the game. Each walker picks a spot on the beach and keeps it only if the spot and
 * the straight walk there stay on the beach and clear of every obstacle (checked every metre). It
 * walks there, waits, and picks again. Every step is checked the same way, so a walker never
 * crosses water or walks through a building, even if the ground changes under it. Pure: random
 * numbers come from an Rng the caller owns.
 */
import { TAU } from '../sim/math';
import type { Rng } from '../sim/rng';
import { insideDiscs, type Disc } from '../sim/shape';

/** Something a walker keeps out of: the lighthouse, the barracks, the dock, a defense. */
export interface RoamObstacle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/** Where walkers may go: the beach (each hill's walkable disc) and what to keep out of. Metres. */
export interface RoamGround {
  readonly beach: readonly Disc[];
  readonly obstacles: readonly RoamObstacle[];
}

export interface Roamer {
  readonly x: number;
  readonly z: number;
  /** The spot it walks to; its own spot while it waits. */
  readonly toX: number;
  readonly toZ: number;
  readonly walking: boolean;
  /** Seconds left to wait before it picks the next spot. */
  readonly wait: number;
  /** The way it faces, radians (heading convention). */
  readonly facing: number;
}

/** Walkers keep this far inside the beach's edge. Metres. */
const EDGE = 1;
/** Walks are checked at points this far apart. Metres. */
export const ROAM_CHECK = 1;
/** Spots tried before a walker waits a little and tries again. */
const TRIES = 12;

/** True where a walker may stand. */
export function clearAt(ground: RoamGround, x: number, z: number): boolean {
  return insideDiscs(ground.beach, x, z, EDGE) && ground.obstacles.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r);
}

/** True when the straight walk from (ax, az) to (bx, bz) is clear at points no more than `ROAM_CHECK` apart, the last one at the end. */
export function clearPath(ground: RoamGround, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / ROAM_CHECK));
  for (let k = 1; k <= n; k++) {
    const f = k / n;
    if (!clearAt(ground, ax + (bx - ax) * f, az + (bz - az) * f)) return false;
  }
  return true;
}

/** A random point on the beach: a hill chosen by its area, then a point in it. */
function randomSpot(ground: RoamGround, rng: Rng): { x: number; z: number } {
  const areas = ground.beach.map((d) => d.r * d.r);
  let pick = rng.next() * areas.reduce((a, b) => a + b, 0);
  let disc = ground.beach[ground.beach.length - 1]!;
  for (let i = 0; i < ground.beach.length; i++) {
    pick -= areas[i]!;
    if (pick <= 0) {
      disc = ground.beach[i]!;
      break;
    }
  }
  const a = rng.range(0, TAU);
  const r = Math.sqrt(rng.next()) * Math.max(0, disc.r - EDGE);
  return { x: disc.x + Math.sin(a) * r, z: disc.z + Math.cos(a) * r };
}

/** A walker at a clear spot, waiting a moment; null when the ground has no clear spot to give. */
export function placeRoamer(ground: RoamGround, rng: Rng): Roamer | null {
  if (ground.beach.length === 0) return null;
  for (let k = 0; k < TRIES * 4; k++) {
    const p = randomSpot(ground, rng);
    if (clearAt(ground, p.x, p.z)) return { x: p.x, z: p.z, toX: p.x, toZ: p.z, walking: false, wait: rng.range(0, 3), facing: rng.range(0, TAU) };
  }
  return null;
}

/**
 * One frame for a walker at `speed` m/s for `dt` seconds: walk on toward its spot, wait, or pick the
 * next spot. A step that isn't clear (the ground changed) stops it where it is; a walker found on
 * ground that isn't clear is placed again.
 */
export function stepRoamer(w: Roamer, ground: RoamGround, speed: number, dt: number, rng: Rng): Roamer | null {
  if (!clearAt(ground, w.x, w.z)) return placeRoamer(ground, rng);
  const step = Math.max(0, speed) * Math.max(0, dt);
  if (w.walking) {
    const dx = w.toX - w.x;
    const dz = w.toZ - w.z;
    const d = Math.hypot(dx, dz);
    const arrive = d <= step;
    const nx = arrive ? w.toX : w.x + (dx / d) * step;
    const nz = arrive ? w.toZ : w.z + (dz / d) * step;
    if (!clearPath(ground, w.x, w.z, nx, nz)) return { ...w, toX: w.x, toZ: w.z, walking: false, wait: rng.range(0.5, 1.5) };
    if (arrive) return { ...w, x: nx, z: nz, walking: false, wait: rng.range(1, 4) };
    return { ...w, x: nx, z: nz, facing: Math.atan2(dx, dz) };
  }
  if (w.wait > dt) return { ...w, wait: w.wait - dt };
  for (let k = 0; k < TRIES; k++) {
    const p = randomSpot(ground, rng);
    if (Math.hypot(p.x - w.x, p.z - w.z) < 3) continue;
    if (clearAt(ground, p.x, p.z) && clearPath(ground, w.x, w.z, p.x, p.z)) {
      return { ...w, toX: p.x, toZ: p.z, walking: true, wait: 0, facing: Math.atan2(p.x - w.x, p.z - w.z) };
    }
  }
  return { ...w, wait: rng.range(0.5, 1.5) };
}
