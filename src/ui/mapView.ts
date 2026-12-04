/**
 * What the battle map draws (battle-map spec): a pure function from a battle state to markers,
 * edge arrows and counts in canvas pixels, north up. It only reads the state.
 */
import { isMineVisible, isRevealed, type BattleState } from '../sim/battle';
import { captainSide } from '../sim/captain';
import { landDiscs, type Disc } from '../sim/shape';
import { hostile, isGhostTroop, troopTotal, type TroopSide } from '../sim/troops';

/** The map's numbers. They only change what is drawn, never a battle. */
export const MAP = {
  /** The map reaches the island's farthest land times this, plus this many metres. */
  rangeFactor: 1.1,
  rangeMargin: 30,
  /** Markers and arrows keep this many pixels inside the map's edge. */
  edgePixels: 10,
  /** The canvas is redrawn at most this often. */
  redrawsPerSecond: 15,
} as const;

export type MapTeam = 'mine' | 'enemy' | 'ghost';
export type MapKind = 'troop' | 'captain' | 'ship' | 'boat' | 'tower' | 'store' | 'keep' | 'mine';

export interface MapMarker {
  readonly kind: MapKind;
  readonly team: MapTeam;
  readonly x: number;
  readonly y: number;
  /** Ships and boats: the way they sail, in the simulation's heading convention. */
  readonly heading?: number;
  /** A destroyed structure. */
  readonly dim?: boolean;
  /** The ghost ship's id, for tests. */
  readonly id?: number;
}

export interface MapArrow {
  readonly team: 'enemy' | 'ghost';
  readonly x: number;
  readonly y: number;
  /** Screen angle from the map's centre out toward the ship: 0 points right, π/2 down. */
  readonly angle: number;
  readonly id: number;
}

export interface MapCounts {
  readonly yours: number;
  readonly aboard: number;
  readonly yourShips: number;
  readonly theirs: number;
  readonly theirShips: number;
}

export interface MapView {
  readonly size: number;
  /** Pixels per metre, and the map range in metres. */
  readonly scale: number;
  readonly range: number;
  /** The island's beach discs and fort wall ring, in pixels. */
  readonly land: readonly { readonly x: number; readonly y: number; readonly r: number }[];
  readonly wallRadius: number;
  readonly markers: readonly MapMarker[];
  readonly arrows: readonly MapArrow[];
  readonly counts: MapCounts;
}

const BONUS = new Set(['vault', 'powder']);

/** The farthest any land reaches from the island's centre, in metres. */
function landReach(discs: readonly Disc[]): number {
  return discs.reduce((far, d) => Math.max(far, Math.hypot(d.x, d.z) + d.r), 0);
}

/** The map of a battle, `size` pixels square. */
export function mapView(state: BattleState, size: number): MapView {
  const { setup } = state;
  const siege = setup.mode === 'siege';
  const ambush = setup.mode === 'ambush';
  const mySide: TroopSide = captainSide(siege);
  const discs = ambush ? [] : landDiscs(setup.island.radius, setup.island.shape, 1);
  const range = (ambush ? setup.island.radius : landReach(discs)) * MAP.rangeFactor + MAP.rangeMargin;
  const half = size / 2;
  const scale = Math.max(0, half - MAP.edgePixels) / range;
  // North up: world x goes right, world z goes down.
  const px = (x: number) => half + x * scale;
  const py = (z: number) => half + z * scale;
  const markers: MapMarker[] = [];
  const arrows: MapArrow[] = [];

  const islandTeam: MapTeam = siege ? 'mine' : setup.island.living ? 'enemy' : 'ghost';
  for (const s of state.structures) {
    if (s.type === 'mine') {
      if (!s.destroyed && isMineVisible(state, s)) markers.push({ kind: 'mine', team: islandTeam, x: px(s.x), y: py(s.z) });
      continue;
    }
    const kind: MapKind = s.type === 'keep' ? 'keep' : BONUS.has(s.type) ? 'store' : 'tower';
    markers.push({ kind, team: islandTeam, x: px(s.x), y: py(s.z), ...(s.destroyed ? { dim: true } : {}) });
  }

  const ship = (kind: 'ship' | 'boat', x: number, z: number, heading: number) => markers.push({ kind, team: 'mine', x: px(x), y: py(z), heading });
  let yourShips = 0;
  if (!state.player.sunk) {
    yourShips++;
    ship('ship', state.player.ship.x, state.player.ship.z, state.player.ship.heading);
  }
  for (const e of state.escorts) {
    if (e.sunk) continue;
    yourShips++;
    ship('ship', e.ship.x, e.ship.z, e.ship.heading);
  }
  for (const b of state.boats) {
    if (b.sunk) continue;
    yourShips++;
    ship('boat', b.ship.x, b.ship.z, b.ship.heading);
  }

  let theirShips = 0;
  for (const g of state.ghosts) {
    if (g.sunk) continue;
    theirShips++;
    if (!isRevealed(state, g)) continue;
    const d = Math.hypot(g.ship.x, g.ship.z);
    if (d <= range) {
      markers.push({ kind: 'ship', team: 'ghost', x: px(g.ship.x), y: py(g.ship.z), heading: g.ship.heading, id: g.id });
    } else {
      const angle = Math.atan2(g.ship.z, g.ship.x);
      const edge = half - MAP.edgePixels;
      arrows.push({ team: 'ghost', x: half + Math.cos(angle) * edge, y: half + Math.sin(angle) * edge, angle, id: g.id });
    }
  }

  let yours = 0;
  let theirs = 0;
  for (const t of state.troops) {
    if (t.dead || t.hp <= 0) continue;
    // Allies count as yours: in a siege everyone but the ghosts fights for Last Light.
    if (!hostile(mySide, t.side, siege)) {
      if (t.type === 'captain') {
        markers.push({ kind: 'captain', team: 'mine', x: px(t.x), y: py(t.z) });
        continue;
      }
      yours++;
      markers.push({ kind: 'troop', team: 'mine', x: px(t.x), y: py(t.z) });
      continue;
    }
    theirs++;
    markers.push({ kind: 'troop', team: isGhostTroop(t.type) || t.side === 'ghost' ? 'ghost' : 'enemy', x: px(t.x), y: py(t.z) });
  }

  return {
    size,
    scale,
    range,
    land: discs.map((d) => ({ x: px(d.x), y: py(d.z), r: d.r * scale })),
    wallRadius: state.wallRadius > 0 ? state.wallRadius * scale : 0,
    markers: markers.map((m) => ({ ...m, x: clampTo(m.x, size), y: clampTo(m.y, size) })),
    arrows,
    counts: { yours, aboard: siege ? 0 : troopTotal(state.aboard), yourShips, theirs, theirShips },
  };
}

/** Keeps a marker inside the map: troops and your ships can stray past the range (a ship sailing off). */
function clampTo(v: number, size: number): number {
  return Math.min(size - MAP.edgePixels / 2, Math.max(MAP.edgePixels / 2, v));
}
