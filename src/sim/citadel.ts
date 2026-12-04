/**
 * Last Light's citadel (base-building 5): where each castle piece stands round the lighthouse, and
 * what the captain ashore walks round. Metres from the keep; north is −Z, the dock lies south (+Z).
 * The renderer draws the pieces from vinish.dev's models; nothing here touches battles.
 */
import { CITADEL } from './balance';
import type { Obstacle } from './captain';

/** One piece: a corner tower, a curtain wall section or the gatehouse, turned `yaw` about Y (three.js `rotation.y`). */
export interface CitadelPiece {
  readonly kind: 'tower' | 'wall' | 'gate';
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

/** True when Last Light at this home level has its citadel. */
export function citadelStands(homeLevel: number): boolean {
  return homeLevel >= CITADEL.minHomeLevel;
}

/**
 * The pieces' footprints in the models' own sizes (vinish.dev): a curtain section is 10.02 m long,
 * a corner tower's wall stubs run 9.01 m from its centre, and the gatehouse is 20.02 m wide.
 */
const WALL_LENGTH = 10.02;
const STUB_LENGTH = 9.01;

export function citadelPieces(): CitadelPiece[] {
  const { halfWidth: w, halfDepth: d, scale } = CITADEL;
  const pieces: CitadelPiece[] = [
    // Each corner tower turned so its two stubs (the model's −X and −Z) run along its two sides.
    { kind: 'tower', x: w, z: d, yaw: 0 },
    { kind: 'tower', x: w, z: -d, yaw: Math.PI / 2 },
    { kind: 'tower', x: -w, z: -d, yaw: Math.PI },
    { kind: 'tower', x: -w, z: d, yaw: -Math.PI / 2 },
    // The gatehouse on the south side, its door (the model's +Z) facing the dock.
    { kind: 'gate', x: 0, z: d, yaw: 0 },
  ];
  // Curtain sections fill each other side between the stubs, their arrow slits (the model's +Z) outward.
  const section = WALL_LENGTH * scale;
  const fill = (from: number, to: number, place: (at: number) => { x: number; z: number }, yaw: number) => {
    const span = to - from;
    const count = Math.max(1, Math.round(span / section));
    for (let k = 0; k < count; k++) pieces.push({ kind: 'wall', ...place(from + (span * (k + 0.5)) / count), yaw });
  };
  const stub = STUB_LENGTH * scale;
  fill(-d + stub, d - stub, (z) => ({ x: w, z }), Math.PI / 2);
  fill(-d + stub, d - stub, (z) => ({ x: -w, z }), -Math.PI / 2);
  fill(-w + stub, w - stub, (x) => ({ x, z: -d }), Math.PI);
  return pieces;
}

/** The castle's box for troops in a siege (base-building 5.6): the walls plus `troopMargin`, half sizes. */
const boxX = () => CITADEL.halfWidth + CITADEL.troopMargin;
const boxZ = () => CITADEL.halfDepth + CITADEL.troopMargin;

/** True when (x, z) is inside the castle's box. */
export function insideCastle(x: number, z: number): boolean {
  return Math.abs(x) < boxX() && Math.abs(z) < boxZ();
}

/** The point of the castle's box nearest (x, z): where a troop outside it attacks the keep from. */
export function castleNearest(x: number, z: number): { x: number; z: number } {
  const [hx, hz] = [boxX(), boxZ()];
  if (!insideCastle(x, z)) return { x: Math.max(-hx, Math.min(hx, x)), z: Math.max(-hz, Math.min(hz, z)) };
  // From inside, the nearest edge.
  const toX = hx - Math.abs(x);
  const toZ = hz - Math.abs(z);
  return toX < toZ ? { x: Math.sign(x || 1) * hx, z } : { x, z: Math.sign(z || 1) * hz };
}

/** True when the segment from (x0, z0) to (x1, z1) passes through the inside of the castle's box. */
function crossesCastle(x0: number, z0: number, x1: number, z1: number): boolean {
  const [hx, hz] = [boxX(), boxZ()];
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dz = z1 - z0;
  // Liang-Barsky against the open box; touching an edge doesn't count.
  for (const [p, q] of [[-dx, x0 + hx], [dx, hx - x0], [-dz, z0 + hz], [dz, hz - z0]] as const) {
    if (Math.abs(p) < 1e-12) {
      if (q <= 1e-9) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 >= t1 - 1e-9) return false;
  }
  return t1 - t0 > 1e-9;
}

/**
 * Where a troop outside the castle should head to reach (toX, toZ): null when the straight way is
 * clear, else the box corner it can see that makes the shortest way round.
 */
export function castleWaypoint(fromX: number, fromZ: number, toX: number, toZ: number): { x: number; z: number } | null {
  if (insideCastle(fromX, fromZ) || !crossesCastle(fromX, fromZ, toX, toZ)) return null;
  const cx = boxX() + CITADEL.cornerOut;
  const cz = boxZ() + CITADEL.cornerOut;
  let best: { x: number; z: number } | null = null;
  let bestCost = Infinity;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const) {
    const c = { x: sx * cx, z: sz * cz };
    if (crossesCastle(fromX, fromZ, c.x, c.z)) continue;
    // A corner from which the rest of the way is clear beats one that needs another turn.
    const onward = crossesCastle(c.x, c.z, toX, toZ) ? 2 * (cx + cz) : 0;
    const cost = Math.hypot(c.x - fromX, c.z - fromZ) + Math.hypot(toX - c.x, toZ - c.z) + onward;
    if (cost < bestCost - 1e-9) {
      best = c;
      bestCost = cost;
    }
  }
  return best;
}

/** What the captain walks round: circles along every wall's line, wider along the gatehouse, and one at each corner tower. */
export function citadelBlocks(): Obstacle[] {
  const { halfWidth: w, halfDepth: d, wallClear, gateClear, towerClear, blockSpacing } = CITADEL;
  const out: Obstacle[] = [];
  const line = (x0: number, z0: number, x1: number, z1: number, radius: number) => {
    const length = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(length / blockSpacing));
    for (let k = 0; k <= steps; k++) out.push({ x: x0 + ((x1 - x0) * k) / steps, z: z0 + ((z1 - z0) * k) / steps, radius });
  };
  line(w, -d, w, d, wallClear);
  line(-w, -d, -w, d, wallClear);
  line(-w, -d, w, -d, wallClear);
  line(-w, d, w, d, gateClear);
  for (const [x, z] of [[w, d], [w, -d], [-w, -d], [-w, d]] as const) out.push({ x, z, radius: towerClear });
  return out;
}
