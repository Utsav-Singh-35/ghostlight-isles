/**
 * The captain on foot: rowing between the ship and a beach, walking, and fighting with his
 * cutlass. In a battle he is a troop of type `captain` while ashore, moved by the player's input
 * (`stepCaptain`, called by `stepBattle`); at sea he walks the player's own islands (`ShoreWalk`).
 * Pure and deterministic, with no randomness.
 */
import { CAPTAIN, HOME_LANDMARKS, MAX_STEP_SECONDS, TICK_SECONDS, TROOPS } from './balance';
import type { BattleState } from './battle';
import { TAU, angleDelta, clamp, finiteOr, wrapAngle } from './math';
import { hostile, toBeach, wallAllows, type Gate, type Troop, type TroopEvent, type TroopSide } from './troops';
import { citadelBlocks, citadelStands, insideCastle } from './citadel';
import { fortDifficulty, fortWalls } from './layout';
import { collisionRadius, type Island } from './world';
import { hullDiscs, landDiscs, landingSpot, nearShore, shoreGap, toLand, type Disc, type IslandShape } from './shape';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** Where the captain is: at the helm, in the jolly boat either way, on the island, or fallen. */
export type CaptainPlace = 'aboard' | 'rowing' | 'ashore' | 'returning' | 'fallen';

export interface CaptainState {
  readonly place: CaptainPlace;
  /** His troop's id, from the tick he first lands; 0 before. */
  readonly id: number;
  /** His health, kept while he is aboard. */
  readonly hp: number;
  /** The jolly boat's trip: put off at `since` from (fromX, fromZ), arriving at `until` at (x, z). */
  readonly since: number;
  readonly until: number;
  readonly fromX: number;
  readonly fromZ: number;
  readonly x: number;
  readonly z: number;
}

export type CaptainEvent = {
  readonly type: 'captain';
  readonly what: 'rows' | 'lands' | 'returns' | 'aboard' | 'abandons' | 'falls';
  readonly x: number;
  readonly z: number;
};

/** A captain at the helm, at full health. */
export function newCaptain(): CaptainState {
  return { place: 'aboard', id: 0, hp: CAPTAIN.hp, since: 0, until: 0, fromX: 0, fromZ: 0, x: 0, z: 0 };
}

const ticksOf = (seconds: number) => Math.max(1, Math.round(seconds / TICK_SECONDS));

/** The heading a walk code names, or null for standing still. */
export function walkHeading(code: number): number | null {
  if (!Number.isFinite(code) || code < 1) return null;
  return wrapAngle(((Math.round(code) - 1) / CAPTAIN.walkDirections) * TAU);
}

/** The walk code nearest a heading. */
export function walkCode(heading: number): number {
  const steps = CAPTAIN.walkDirections;
  const turn = ((finiteOr(heading, 0) % TAU) + TAU) % TAU;
  return (Math.round((turn / TAU) * steps) % steps) + 1;
}

/** Cleans an untrusted walk code: a whole number from 0 (standing) to `CAPTAIN.walkDirections`. */
export function cleanWalk(raw: unknown): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? clamp(Math.round(raw), 0, CAPTAIN.walkDirections) : 0;
}

/** Seconds the jolly boat takes to row this far: at least `CAPTAIN.rowSeconds`. */
export function rowSeconds(distance: number): number {
  return Math.max(CAPTAIN.rowSeconds, finiteOr(distance, 0) / CAPTAIN.rowSpeed);
}

/** The same in ticks. */
export function rowTicks(distance: number): number {
  return ticksOf(rowSeconds(distance));
}

/** Where the boat grounds on an island centred at the origin, on the line toward (x, z). */
export function landingPoint(x: number, z: number, beach: number): { x: number; z: number } {
  const d = Math.hypot(x, z);
  if (d < 1e-9) return { x: 0, z: beach * 0.95 };
  return { x: (x / d) * beach * 0.95, z: (z / d) * beach * 0.95 };
}

/** True in the shore band, where the jolly boat can pick him up. */
export function atShore(x: number, z: number, beach: number): boolean {
  return Math.hypot(x, z) >= beach - CAPTAIN.shoreBand;
}

/** Something he can't walk through, centred at (x, z). */
export interface Obstacle {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface Ground {
  /** He stays within this distance of the island's centre. */
  readonly beach: number;
  readonly wallRadius: number;
  readonly gate: Gate | null;
  readonly blocks: readonly Obstacle[];
  /** A shaped island's beach discs (island-shapes); missing on a round island, which keeps `beach`. */
  readonly land?: readonly Disc[];
}

const inside = (x: number, z: number, b: Obstacle) => Math.hypot(x - b.x, z - b.z) < b.radius - 1e-6;

/**
 * One step on foot from (x, z): `distance` metres along `heading`, pushed out of anything
 * standing, pulled back inside the beach, and refused if it would cross a standing wall or end
 * inside something.
 */
export function walkStep(x: number, z: number, heading: number, distance: number, ground: Ground): { x: number; z: number } {
  let vx = Math.sin(heading) * distance;
  let vz = Math.cos(heading) * distance;
  for (const b of ground.blocks) {
    if (!inside(x + vx, z + vz, b)) continue;
    // Slide round its edge rather than stop dead: drop the part of the step that points into it.
    // Dropping a component never lengthens the step (a push out of the circle could).
    const dx = x - b.x;
    const dz = z - b.z;
    const r = Math.hypot(dx, dz);
    if (r < 1e-9) continue;
    const dot = (vx * dx + vz * dz) / r;
    if (dot < 0) {
      vx -= (dot * dx) / r;
      vz -= (dot * dz) / r;
    }
  }
  const p = ground.land ? toLand(x + vx, z + vz, ground.land) : toBeach(x + vx, z + vz, ground.beach);
  if (!wallAllows(x, z, p.x, p.z, ground.wallRadius, ground.gate)) return { x, z };
  if (ground.blocks.some((b) => inside(p.x, p.z, b))) return { x, z };
  return p;
}

/** A point nudged out of anything standing and kept on the beach: where the boat can put him ashore. */
export function settle(x: number, z: number, ground: Ground): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (const b of ground.blocks) {
    const dx = px - b.x;
    const dz = pz - b.z;
    const r = Math.hypot(dx, dz);
    if (r >= b.radius || r < 1e-9) continue;
    px = b.x + (dx / r) * b.radius;
    pz = b.z + (dz / r) * b.radius;
  }
  return ground.land ? toLand(px, pz, ground.land) : toBeach(px, pz, ground.beach);
}

/** A structure as the captain sees it: where it stands, how big it is, whether it fights for him. */
export interface CaptainStructure {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  hp: number;
  readonly destroyed: boolean;
  readonly enemy: boolean;
}

/** Everything the captain's turn needs; `troops` and the structures' and gate's health are changed in place. */
export interface CaptainTurn {
  readonly tick: number;
  /** J this tick, Space this tick, and the walk code. */
  readonly toggle: boolean;
  readonly strike: boolean;
  readonly walk: number;
  readonly siege: boolean;
  /** The island's beach radius (and a shaped island's beach discs), how far the ship is off the hull line, and how far it may be to put him ashore. */
  readonly beach: number;
  readonly land?: readonly Disc[];
  readonly gap: number;
  readonly reach: number;
  readonly wallRadius: number;
  readonly gate: Mutable<Gate> | null;
  readonly ship: { readonly x: number; readonly z: number; readonly sunk: boolean };
  readonly troops: Array<Mutable<Troop>>;
  readonly structures: readonly CaptainStructure[];
  /** More ground he walks round: a siege's citadel walls (base-building 5.6). Missing means none. */
  readonly extraBlocks?: readonly Obstacle[];
  /** True in a siege with the citadel: like every troop, he may not step into the castle's box (base-building 5.6). */
  readonly castle?: boolean;
  readonly nextId: number;
}

/** The side the captain fights for: the attackers in an assault, the garrison in a siege. */
export function captainSide(siege: boolean): TroopSide {
  return siege ? 'island' : 'player';
}

/** His standing troop, while he is ashore and alive. */
export function captainTroop(captain: CaptainState | null, troops: readonly Troop[]): Troop | null {
  if (!captain || captain.place !== 'ashore') return null;
  const me = troops.find((t) => t.id === captain.id && t.type === 'captain');
  return me && !me.dead && me.hp > 0 ? me : null;
}

const blocksOf = (structures: readonly CaptainStructure[]): Obstacle[] => structures.filter((s) => !s.destroyed).map((s) => ({ x: s.x, z: s.z, radius: s.radius }));

/** What one strike from (x, z) hits: enemy troops in the arc, and the nearest enemy structure or gate. */
export function strikeHits(
  x: number,
  z: number,
  facing: number,
  side: TroopSide,
  siege: boolean,
  troops: readonly Troop[],
  structures: readonly CaptainStructure[],
  gate: Gate | null,
): { facing: number; troops: number[]; structure: number | null; gate: boolean } {
  const foes = troops.filter((t) => !t.dead && t.hp > 0 && t.type !== 'captain' && hostile(side, t.side, siege));
  const body = 0.45;
  const reachTroop = CAPTAIN.reach + body;
  const targets = structures.filter((s) => s.enemy && !s.destroyed);
  const gateOpen = !gate || gate.destroyed || !hostile(side, 'island', siege);
  // Turn to the nearest enemy in reach: a troop first, then a structure or the gate.
  let face = facing;
  let best = Infinity;
  for (const t of foes) {
    const d = Math.hypot(t.x - x, t.z - z);
    if (d <= reachTroop && (d < best - 1e-9 || (Math.abs(d - best) <= 1e-9 && best !== Infinity))) {
      best = d;
      if (d > 1e-6) face = Math.atan2(t.x - x, t.z - z);
    }
  }
  if (best === Infinity) {
    let edge = Infinity;
    for (const s of targets) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d - s.radius <= CAPTAIN.reach && d - s.radius < edge && d > 1e-6) {
        edge = d - s.radius;
        face = Math.atan2(s.x - x, s.z - z);
      }
    }
    if (!gateOpen && gate) {
      const d = Math.hypot(gate.x - x, gate.z - z);
      if (d - 1.2 <= CAPTAIN.reach && d - 1.2 < edge && d > 1e-6) face = Math.atan2(gate.x - x, gate.z - z);
    }
  }
  const half = CAPTAIN.arc / 2;
  const inArc = (tx: number, tz: number, near: number) => {
    const d = Math.hypot(tx - x, tz - z);
    return d < near || Math.abs(angleDelta(face, Math.atan2(tx - x, tz - z))) <= half;
  };
  const hit = foes
    .filter((t) => Math.hypot(t.x - x, t.z - z) <= reachTroop && inArc(t.x, t.z, 0.5))
    .map((t) => t.id)
    .sort((a, b) => a - b);
  let structure: number | null = null;
  let edge = Infinity;
  for (const s of targets) {
    const d = Math.hypot(s.x - x, s.z - z) - s.radius;
    if (d <= CAPTAIN.reach && d < edge && inArc(s.x, s.z, s.radius + 0.5)) {
      edge = d;
      structure = s.id;
    }
  }
  let gateHit = false;
  if (!gateOpen && gate) {
    const d = Math.hypot(gate.x - x, gate.z - z) - 1.2;
    if (d <= CAPTAIN.reach && d < edge && inArc(gate.x, gate.z, 1.7)) {
      gateHit = true;
      structure = null;
    }
  }
  return { facing: face, troops: hit, structure, gate: gateHit };
}

/**
 * One tick of the captain's own doings, before the troops take theirs: the jolly boat arrives,
 * J sends him ashore or back aboard, and ashore he walks and strikes.
 */
export function stepCaptain(captain: CaptainState, turn: CaptainTurn): { captain: CaptainState; nextId: number; events: Array<CaptainEvent | TroopEvent> } {
  const c: Mutable<CaptainState> = { ...captain };
  const events: Array<CaptainEvent | TroopEvent> = [];
  let nextId = turn.nextId;
  const { tick, troops, ship } = turn;
  const side = captainSide(turn.siege);
  const ground: Ground = { beach: turn.beach, wallRadius: turn.wallRadius, gate: turn.gate, blocks: [...blocksOf(turn.structures), ...(turn.extraBlocks ?? [])], ...(turn.land ? { land: turn.land } : {}) };

  // The jolly boat arrives.
  if (c.place === 'rowing' && tick >= c.until) {
    if (c.id === 0) c.id = nextId++;
    const p = settle(c.x, c.z, ground);
    troops.push({ id: c.id, type: 'captain', side, x: p.x, z: p.z, hp: c.hp, maxHp: CAPTAIN.hp, cooldown: 0, slowedUntil: 0, postX: p.x, postZ: p.z, facing: Math.atan2(-p.x, -p.z), struckAt: -100, dead: false });
    c.place = 'ashore';
    events.push({ type: 'captain', what: 'lands', x: p.x, z: p.z });
  } else if (c.place === 'returning' && tick >= c.until) {
    c.place = 'aboard';
    events.push({ type: 'captain', what: 'aboard', x: ship.x, z: ship.z });
  }

  // J: over the side, or back aboard.
  if (turn.toggle) {
    if (c.place === 'aboard' && !ship.sunk && turn.gap <= turn.reach) {
      const p = turn.land ? landingSpot(turn.land, ship.x, ship.z, 0.95) : landingPoint(ship.x, ship.z, turn.beach);
      Object.assign(c, { place: 'rowing', since: tick, until: tick + rowTicks(Math.hypot(p.x - ship.x, p.z - ship.z)), fromX: ship.x, fromZ: ship.z, x: p.x, z: p.z });
      events.push({ type: 'captain', what: 'rows', x: ship.x, z: ship.z });
    } else if (c.place === 'ashore' && !ship.sunk) {
      const i = troops.findIndex((t) => t.id === c.id && t.type === 'captain');
      const me = troops[i];
      if (me && !me.dead && me.hp > 0 && (turn.land ? nearShore(turn.land, me.x, me.z, CAPTAIN.shoreBand) : atShore(me.x, me.z, turn.beach))) {
        troops.splice(i, 1);
        Object.assign(c, { place: 'returning', hp: me.hp, since: tick, until: tick + rowTicks(Math.hypot(ship.x - me.x, ship.z - me.z)), fromX: me.x, fromZ: me.z, x: ship.x, z: ship.z });
        events.push({ type: 'captain', what: 'returns', x: me.x, z: me.z });
      }
    }
  }

  // Ashore: walk, then strike.
  if (c.place === 'ashore') {
    const me = troops.find((t) => t.id === c.id && t.type === 'captain');
    if (me && !me.dead && me.hp > 0) {
      me.cooldown = Math.max(0, me.cooldown - 1);
      const heading = walkHeading(turn.walk);
      if (heading !== null) {
        const speed = CAPTAIN.speed * TICK_SECONDS * (me.slowedUntil > tick ? TROOPS.grabSlow : 1);
        const p = walkStep(me.x, me.z, heading, speed, ground);
        // The wall blocks keep him `wallClear` from the walls, nearer than the troops' box; a step into
        // the box is refused, as it is for every other troop.
        if (!turn.castle || insideCastle(me.x, me.z) || !insideCastle(p.x, p.z)) {
          me.x = p.x;
          me.z = p.z;
        }
        me.facing = heading;
      }
      if (turn.strike && me.cooldown === 0) {
        const hits = strikeHits(me.x, me.z, me.facing, side, turn.siege, troops, turn.structures, turn.gate);
        me.facing = hits.facing;
        me.cooldown = ticksOf(CAPTAIN.strikeSeconds);
        me.struckAt = tick;
        for (const id of hits.troops) {
          const t = troops.find((o) => o.id === id);
          if (t) t.hp = Math.max(0, t.hp - CAPTAIN.strikeDamage);
        }
        if (hits.structure !== null) {
          const s = turn.structures.find((o) => o.id === hits.structure);
          if (s) s.hp = Math.max(0, s.hp - CAPTAIN.structureDamage);
        }
        if (hits.gate && turn.gate) turn.gate.hp = Math.max(0, turn.gate.hp - CAPTAIN.structureDamage);
        const toX = me.x + Math.sin(me.facing) * CAPTAIN.reach;
        const toZ = me.z + Math.cos(me.facing) * CAPTAIN.reach;
        events.push({ type: 'strike', id: me.id, troop: 'captain', x: me.x, z: me.z, toX, toZ, ranged: false });
      }
    }
  }
  return { captain: c, nextId, events };
}

/** The flagship has just sunk: a captain aboard, or rowing back to her, makes for the beach instead. */
export function abandonShip(captain: CaptainState, tick: number, wreck: { readonly x: number; readonly z: number }, beach: number, land?: readonly Disc[]): CaptainState {
  if (captain.place === 'aboard') {
    const p = land ? landingSpot(land, wreck.x, wreck.z, 0.95) : landingPoint(wreck.x, wreck.z, beach);
    return { ...captain, place: 'rowing', since: tick, until: tick + rowTicks(Math.hypot(p.x - wreck.x, p.z - wreck.z)), fromX: wreck.x, fromZ: wreck.z, x: p.x, z: p.z };
  }
  if (captain.place === 'returning') {
    // Turn the boat round where it is, back to the beach it left.
    const share = clamp((tick - captain.since) / Math.max(1, captain.until - captain.since), 0, 1);
    const bx = captain.fromX + (captain.x - captain.fromX) * share;
    const bz = captain.fromZ + (captain.z - captain.fromZ) * share;
    return { ...captain, place: 'rowing', since: tick, until: tick + rowTicks(Math.hypot(captain.fromX - bx, captain.fromZ - bz)), fromX: bx, fromZ: bz, x: captain.fromX, z: captain.fromZ };
  }
  return captain;
}

/** True while the captain is still in the fight: in the jolly boat or on his feet. */
export function captainFighting(captain: CaptainState | null): boolean {
  return captain !== null && (captain.place === 'rowing' || captain.place === 'ashore' || captain.place === 'returning');
}

/** True while someone mans the helm: always without a captain, else when he is aboard or has fallen (the crew takes over). */
export function helmManned(captain: CaptainState | null): boolean {
  return captain === null || captain.place === 'aboard' || captain.place === 'fallen';
}

/** How far off the shore the ship may be to put the captain (or the party) ashore. */
export function shoreReach(state: Pick<BattleState, 'boats'>): number {
  return state.boats.some((b) => !b.sunk) ? TROOPS.boatLandReach : TROOPS.landReach;
}

/** How far the flagship is outside the island's hull line: its hills' on a shaped island. */
export function shipShoreGap(state: Pick<BattleState, 'setup' | 'player' | 'arena'>): number {
  const s = state.player.ship;
  const shape = state.setup.island.shape;
  return shape ? shoreGap(hullDiscs(state.setup.island.radius, shape), s.x, s.z) : Math.hypot(s.x, s.z) - collisionRadius(state.arena.islands[0]!);
}

/** A battle island's beach discs, or undefined for a round island. */
export function battleLand(setup: { readonly island: { readonly radius: number; readonly shape?: IslandShape } }): Disc[] | undefined {
  return setup.island.shape ? landDiscs(setup.island.radius, setup.island.shape, TROOPS.beach) : undefined;
}

/** True when J would send the captain ashore now. */
export function canGoAshore(state: BattleState): boolean {
  const c = state.captain;
  if (!c || c.place !== 'aboard' || state.player.sunk || state.result) return false;
  return shipShoreGap(state) <= shoreReach(state);
}

/** True when J would row the captain back aboard now. */
export function canGoAboard(state: BattleState): boolean {
  const me = captainTroop(state.captain, state.troops);
  if (me === null || state.player.sunk || state.result) return false;
  const land = battleLand(state.setup);
  return land ? nearShore(land, me.x, me.z, CAPTAIN.shoreBand) : atShore(me.x, me.z, state.setup.island.radius * TROOPS.beach);
}

// ---- At sea ----

/** An island at sea, as the captain walks it. */
export interface ShoreIsland {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  /** Its hills beyond the main circle (island-shapes). */
  readonly shape?: IslandShape;
}

/** The captain on one of the player's islands at sea, in world coordinates and seconds. */
export interface ShoreWalk {
  readonly islandId: number;
  readonly place: 'rowing' | 'ashore' | 'returning';
  /** Seconds left in the jolly boat, of the trip's `total`. */
  readonly left: number;
  readonly total: number;
  /** Where he stands ashore, or where the boat is going. */
  readonly x: number;
  readonly z: number;
  /** Where the boat put off. */
  readonly fromX: number;
  readonly fromZ: number;
  readonly facing: number;
  /** True on a step he walked. */
  readonly moving: boolean;
}

const seaBeach = (island: ShoreIsland) => island.radius * TROOPS.beach;
/** A sea island's beach discs, from its keep, or undefined for a round island. */
const seaLand = (island: ShoreIsland) => (island.shape ? landDiscs(island.radius, island.shape, TROOPS.beach) : undefined);
/** What stands on an island at sea besides its keep, in the island's own coordinates: things he walks round, and a fort wall he crosses only at its gate. */
export interface ShoreGround {
  readonly blocks: readonly Obstacle[];
  readonly wallRadius: number;
  readonly gate: Gate | null;
}
const OPEN_GROUND: ShoreGround = { blocks: [], wallRadius: 0, gate: null };

/** Last Light as he walks it: round the barracks, every tower (`towers` in the island's coordinates; mines float off the beach) and its citadel once `homeLevel` raises one. */
export function lastLightGround(towers: ReadonlyArray<{ readonly x: number; readonly z: number }>, homeLevel = 1): ShoreGround {
  const landmarks = HOME_LANDMARKS.filter((l) => l.walkRadius > 0).map((l) => ({ x: l.x, z: l.z, radius: l.walkRadius }));
  // From its home level, Last Light's citadel stands round the lighthouse (base-building 5).
  const citadel = citadelStands(homeLevel) ? citadelBlocks() : [];
  return { blocks: [...landmarks, ...citadel, ...towers.map((t) => ({ x: t.x, z: t.z, radius: CAPTAIN.towerClear }))], wallRadius: 0, gate: null };
}

/** A captured island as he walks it: the fort wall you see, crossed only through its open gate. Its towers lie in rubble. */
export function capturedGround(island: Island): ShoreGround {
  const walls = fortWalls(island.radius, fortDifficulty(island), island.seed);
  return { blocks: [], wallRadius: walls.radius, gate: { x: walls.gateX, z: walls.gateZ, hp: 0, maxHp: 1, destroyed: true } };
}

/** The ground at sea; anything he already stands in (a tower built on his spot) lets him walk out of it. */
const seaGround = (island: ShoreIsland, extra: ShoreGround = OPEN_GROUND, at?: { readonly x: number; readonly z: number }): Ground => {
  const land = seaLand(island);
  const blocks = [{ x: 0, z: 0, radius: CAPTAIN.keepRadius }, ...extra.blocks].filter((b) => !at || !inside(at.x, at.z, b));
  return { beach: seaBeach(island), wallRadius: extra.wallRadius, gate: extra.gate, blocks, ...(land ? { land } : {}) };
};

/** True when the ship can put the captain ashore here: one of the player's islands, close enough. */
export function canGoAshoreAtSea(island: ShoreIsland, ship: { readonly x: number; readonly z: number }, owned: boolean): boolean {
  const off = island.shape ? shoreGap(landDiscs(island.radius, island.shape, 1, { x: island.x, z: island.z }), ship.x, ship.z) : Math.hypot(ship.x - island.x, ship.z - island.z) - island.radius;
  return owned && off <= CAPTAIN.seaLandReach;
}

/** The captain puts off for the beach nearest the ship, clear of anything standing there. */
export function startShoreWalk(island: ShoreIsland, ship: { readonly x: number; readonly z: number }, extra: ShoreGround = OPEN_GROUND): ShoreWalk {
  const land = seaLand(island);
  const local = land ? landingSpot(land, ship.x - island.x, ship.z - island.z, 0.95) : landingPoint(ship.x - island.x, ship.z - island.z, seaBeach(island));
  const p = settle(local.x, local.z, seaGround(island, extra));
  const x = island.x + p.x;
  const z = island.z + p.z;
  const total = rowSeconds(Math.hypot(x - ship.x, z - ship.z));
  return { islandId: island.id, place: 'rowing', left: total, total, x, z, fromX: ship.x, fromZ: ship.z, facing: Math.atan2(island.x - x, island.z - z), moving: false };
}

/** True when the captain is in the island's shore band, where the boat can take him off. */
export function shoreWalkAtShore(walk: ShoreWalk, island: ShoreIsland): boolean {
  if (walk.place !== 'ashore') return false;
  const land = seaLand(island);
  return land ? nearShore(land, walk.x - island.x, walk.z - island.z, CAPTAIN.shoreBand) : atShore(walk.x - island.x, walk.z - island.z, seaBeach(island));
}

/** The captain rows back to the ship, if he is at the shore; otherwise nothing changes. */
export function returnAboard(walk: ShoreWalk, island: ShoreIsland, ship: { readonly x: number; readonly z: number }): ShoreWalk {
  if (!shoreWalkAtShore(walk, island)) return walk;
  const total = rowSeconds(Math.hypot(ship.x - walk.x, ship.z - walk.z));
  return { ...walk, place: 'returning', left: total, total, fromX: walk.x, fromZ: walk.z, x: ship.x, z: ship.z, moving: false };
}

/** One step at sea: the boat rows, or he walks (round extra's blocks, and through its wall only at the gate). Returns null once he is back aboard. */
export function stepShoreWalk(walk: ShoreWalk, island: ShoreIsland, code: number, dtIn: number, extra: ShoreGround = OPEN_GROUND): ShoreWalk | null {
  const dt = clamp(finiteOr(dtIn, 0), 0, MAX_STEP_SECONDS);
  if (walk.place !== 'ashore') {
    const left = walk.left - dt;
    if (left > 0) return { ...walk, left, moving: false };
    return walk.place === 'returning' ? null : { ...walk, place: 'ashore', left: 0, moving: false };
  }
  const heading = walkHeading(cleanWalk(code));
  if (heading === null) return walk.moving ? { ...walk, moving: false } : walk;
  const local = { x: walk.x - island.x, z: walk.z - island.z };
  const p = walkStep(local.x, local.z, heading, CAPTAIN.speed * dt, seaGround(island, extra, local));
  return { ...walk, x: island.x + p.x, z: island.z + p.z, facing: heading, moving: true };
}
