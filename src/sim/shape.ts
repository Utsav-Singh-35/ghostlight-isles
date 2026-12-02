/**
 * Island shapes (island-shapes spec). An island is the union of round hills: its main hill (the old
 * circle, centred on the keep) and the extra hills of its shape, in shares of its radius. Rules that
 * asked "inside the circle?" ask the union here. Pure and deterministic.
 */
import { LAND, SHAPES, SHIP, TROOPS, WORLD } from './balance';
import { TAU, clamp } from './math';
import { createRng, type Rng } from './rng';

/** One round hill: centre and radius in shares of the island's radius, and its height share. */
export interface Hill {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly h: number;
}

/** The hills an island has besides its main one. */
export interface IslandShape {
  readonly hills: readonly Hill[];
}

/** A circle in metres. */
export interface Disc {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

/** The main hill, as a hill. */
const MAIN: Hill = { x: 0, z: 0, r: 1, h: 1 };

/** The island's hills in metres from the keep, each at `share` of its radius: `TROOPS.beach` for the beach, 1 for the waterline. */
export function landDiscs(radius: number, shape: IslandShape | undefined, share: number, at: { x: number; z: number } = { x: 0, z: 0 }): Disc[] {
  const out: Disc[] = [{ x: at.x, z: at.z, r: radius * share }];
  for (const h of shape?.hills ?? []) out.push({ x: at.x + h.x * radius, z: at.z + h.z * radius, r: h.r * radius * share });
  return out;
}

/** Where a ship's centre runs aground: each hill's radius × `WORLD.collisionScale` plus the hull. */
export function hullDiscs(radius: number, shape: IslandShape | undefined, at: { x: number; z: number } = { x: 0, z: 0 }): Disc[] {
  const out: Disc[] = [{ x: at.x, z: at.z, r: radius * WORLD.collisionScale + SHIP.radius }];
  for (const h of shape?.hills ?? []) out.push({ x: at.x + h.x * radius, z: at.z + h.z * radius, r: h.r * radius * WORLD.collisionScale + SHIP.radius });
  return out;
}

/** True when the point is inside some disc, each shrunk by `margin`. */
export function insideDiscs(discs: readonly Disc[], x: number, z: number, margin = 0): boolean {
  return discs.some((d) => Math.hypot(x - d.x, z - d.z) <= d.r - margin);
}

/** The disc whose edge is nearest a point (the most negative when the point is inside). */
function nearestDisc(discs: readonly Disc[], x: number, z: number): { disc: Disc; gap: number } {
  let best = discs[0]!;
  let gap = Infinity;
  for (const d of discs) {
    const g = Math.hypot(x - d.x, z - d.z) - d.r;
    if (g < gap) {
      gap = g;
      best = d;
    }
  }
  return { disc: best, gap };
}

/** A point brought onto the discs: unchanged when on them, else to the nearest disc's edge. */
export function toLand(x: number, z: number, discs: readonly Disc[]): { x: number; z: number } {
  if (insideDiscs(discs, x, z)) return { x, z };
  const { disc } = nearestDisc(discs, x, z);
  const dx = x - disc.x;
  const dz = z - disc.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-9) return { x: disc.x, z: disc.z };
  return { x: disc.x + (dx / d) * disc.r, z: disc.z + (dz / d) * disc.r };
}

/** How far a point is outside the discs (negative inside): the least distance to an edge. */
export function shoreGap(discs: readonly Disc[], x: number, z: number): number {
  return nearestDisc(discs, x, z).gap;
}

/** Where a boat from (x, z) grounds: on the disc whose edge is nearest, `inset` of the way from its centre toward the boat. */
export function landingSpot(discs: readonly Disc[], x: number, z: number, inset: number): { x: number; z: number } {
  const { disc } = nearestDisc(discs, x, z);
  const dx = x - disc.x;
  const dz = z - disc.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-9) return { x: disc.x, z: disc.z + disc.r * inset };
  return { x: disc.x + (dx / d) * disc.r * inset, z: disc.z + (dz / d) * disc.r * inset };
}

/** True within `band` of the discs' outer edge: some point `band` away (of 16 round about) is off them. */
export function nearShore(discs: readonly Disc[], x: number, z: number, band: number): boolean {
  if (!insideDiscs(discs, x, z)) return true;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    if (!insideDiscs(discs, x + Math.sin(a) * band, z + Math.cos(a) * band)) return true;
  }
  return false;
}

/** How far the discs reach from the keep along a direction: the farthest point of any disc on that ray. */
export function farReach(discs: readonly Disc[], angle: number): number {
  const ux = Math.sin(angle);
  const uz = Math.cos(angle);
  let far = 0;
  for (const d of discs) {
    const along = d.x * ux + d.z * uz;
    const across2 = d.x * d.x + d.z * d.z - along * along;
    const left = d.r * d.r - across2;
    if (left < 0) continue;
    far = Math.max(far, along + Math.sqrt(left));
  }
  return far;
}

/** How far the shape reaches at most, in radii (1 for a round island). */
export function shapeReach(shape: IslandShape | undefined): number {
  let reach = 1;
  for (const h of shape?.hills ?? []) reach = Math.max(reach, Math.hypot(h.x, h.z) + h.r);
  return reach;
}

/** True when two hills' beaches overlap, so troops can walk from one to the other. */
function beachesMeet(a: Hill, b: Hill): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) < (a.r + b.r) * TROOPS.beach;
}

/** True when a hill joins the main hill or one of `earlier` (its beach meets theirs). */
export function joins(hill: Hill, earlier: readonly Hill[]): boolean {
  return beachesMeet(hill, MAIN) || earlier.some((e) => beachesMeet(hill, e));
}

/** Cleans an untrusted shape: finite hills in range, at most `SHAPES.maxHills`, each joining the island. Undefined for none. */
export function cleanShape(raw: unknown): IslandShape | undefined {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as { hills?: unknown }).hills)) return undefined;
  const kept: Hill[] = [];
  for (const entry of ((raw as { hills: unknown[] }).hills).slice(0, SHAPES.maxHills * 2)) {
    if (kept.length >= SHAPES.maxHills) break;
    if (!entry || typeof entry !== 'object') continue;
    const { x, z, r, h } = entry as Record<string, unknown>;
    if (typeof x !== 'number' || typeof z !== 'number' || typeof r !== 'number' || typeof h !== 'number') continue;
    if (![x, z, r, h].every(Number.isFinite)) continue;
    const hill: Hill = { x, z, r: clamp(r, 0.08, 0.9), h: clamp(h, 0.05, 1.5) };
    if (Math.hypot(hill.x, hill.z) + hill.r > SHAPES.maxReach) continue;
    if (!joins(hill, kept)) continue;
    kept.push(hill);
  }
  return kept.length > 0 ? { hills: kept } : undefined;
}

const between = (rng: Rng, range: readonly [number, number] | readonly number[]) => rng.range(range[0]!, range[1]!);
const polar = (angle: number, at: number, r: number, h: number): Hill => ({ x: Math.sin(angle) * at, z: Math.cos(angle) * at, r, h });

type Style = 'round' | 'lobed' | 'long' | 'twin';
const STYLES: readonly Style[] = ['round', 'lobed', 'long', 'twin'];

function buildStyle(style: Style, rng: Rng): Hill[] {
  const turn = rng.range(0, TAU);
  if (style === 'round') {
    const n = rng.int(SHAPES.lump.count[0], SHAPES.lump.count[1]);
    return Array.from({ length: n }, (_, k) => polar(turn + k * rng.range(2.2, 3.4), between(rng, SHAPES.lump.at), between(rng, SHAPES.lump.r), between(rng, SHAPES.lump.h)));
  }
  if (style === 'lobed') {
    const n = rng.int(SHAPES.lobe.count[0], SHAPES.lobe.count[1]);
    const hills: Hill[] = [];
    for (let k = 0; k < n; k++) {
      const a = turn + (k / n) * TAU + rng.range(-0.35, 0.35);
      hills.push(polar(a, between(rng, SHAPES.lobe.at), between(rng, SHAPES.lobe.r), between(rng, SHAPES.lobe.h)));
    }
    return hills;
  }
  if (style === 'long') {
    const back = turn + Math.PI + rng.range(-0.3, 0.3);
    return [polar(turn, between(rng, SHAPES.long.at), between(rng, SHAPES.long.r), between(rng, SHAPES.long.h)), polar(back, between(rng, SHAPES.long.at), between(rng, SHAPES.long.r), between(rng, SHAPES.long.h))];
  }
  // A twin: the islet, and a causeway of sand from the main hill's shore until the islet's beach is in reach.
  const t = SHAPES.twin;
  const at = between(rng, t.at);
  const r = between(rng, t.r);
  const islet = polar(turn, at, r, between(rng, t.h));
  const hills: Hill[] = [];
  for (let p = t.causewayStart; hills.length < 5; p += t.causewayStep) {
    const sand = polar(turn, p, t.causewayR, t.sand);
    hills.push(sand);
    if (at - p < (t.causewayR + r) * TROOPS.beach * 0.9) break;
  }
  return [...hills, islet];
}

/**
 * An island's shape from its seed, reaching at most `limit` metres from its keep. Styles that don't
 * fit fall back to smaller ones; a round island with no room at all gets no hills.
 */
export function islandShape(seed: number, radius: number, limit: number): IslandShape | undefined {
  const rng = createRng((seed ^ 0x5a9e) >>> 0);
  const room = Math.min(SHAPES.maxReach, limit / Math.max(1e-6, radius));
  let roll = rng.next();
  let start = STYLES.length - 1;
  for (let i = 0; i < STYLES.length; i++) {
    roll -= SHAPES.styleWeights[i]!;
    if (roll < 0) {
      start = i;
      break;
    }
  }
  for (let i = start; i >= 0; i--) {
    const hills = buildStyle(STYLES[i]!, rng).filter((h) => Math.hypot(h.x, h.z) + h.r <= room);
    // A twin without its islet, or without its causeway, isn't a twin.
    if (STYLES[i] === 'twin' && hills.length < 2) continue;
    const shape = cleanShape({ hills });
    if (shape) return shape;
  }
  return undefined;
}

// ---- Last Light's land ----

export type PlotId = (typeof LAND.plots)[number]['id'];
export const PLOT_IDS: readonly PlotId[] = LAND.plots.map((p) => p.id);

export function isPlotId(id: unknown): id is PlotId {
  return typeof id === 'string' && (PLOT_IDS as readonly string[]).includes(id);
}

/** Last Light's shape with the plots it owns, in catalogue order (buying order doesn't matter). */
export function homeShape(land: readonly string[] | undefined): IslandShape | undefined {
  const owned = new Set(land ?? []);
  const hills = LAND.plots.filter((p) => owned.has(p.id)).flatMap((p) => p.hills.map((h) => ({ ...h })));
  return hills.length > 0 ? { hills } : undefined;
}

/** How many headlands a land list holds, and whether Lantern Islet is among them. */
export function landCounts(land: readonly string[] | undefined): { headlands: number; islet: boolean } {
  const owned = new Set((land ?? []).filter(isPlotId));
  return { headlands: [...owned].filter((id) => id !== 'islet').length, islet: owned.has('islet') };
}
