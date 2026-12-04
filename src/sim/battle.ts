/**
 * The battle simulation. Pure and deterministic: a BattleSetup plus the player's input events
 * always give the same battle, so the server can replay a fight and trust only its own result.
 */
import {
  BATTLE,
  DAMAGE_VS,
  DEFENSES,
  GHOSTS,
  GHOST_SHIP,
  TICK_SECONDS,
  WEAPONS,
  type ShipStats,
  type ShotKind,
  type TargetClass,
} from './balance';
import {
  cleanDefenses,
  cleanExtras,
  extraPosition,
  isBonus,
  toLevel,
  type BonusType,
  type DefenseLevel,
  type DefenseType,
  type PlacedDefense,
  type PlacedExtra,
} from './layout';
import { TAU, angleDelta, clamp, finiteOr, wrapAngle } from './math';
import { createRng, type Rng } from './rng';
import { stepShip, type ShipInput, type ShipState } from './ship';
import {
  cleanCounts,
  hostile as hostileTroop,
  isGhostTroop,
  spawnGroup,
  stepTroops,
  troopTotal,
  type Gate,
  type GhostTroop,
  type Troop,
  type TroopCounts,
  type TroopEvent,
  type TroopSide,
  type TroopType,
} from './troops';
import { collisionRadius, resolveCollisions, type World } from './world';
import { cleanShape, farReach, hullDiscs, landDiscs, landingSpot, shoreGap, type Disc, type IslandShape } from './shape';
import { defenseSpot } from './placement';
import { ABILITIES, CITADEL, FLEET, KRAKEN, SEA, SUPPORT_BOAT, TROOPS } from './balance';
import { citadelBlocks } from './citadel';
import { classStats, isShipClass, type ShipClass } from './fleet';
import { isAbility, type AbilityId } from './abilities';
import { isUp, spawnTentacles, stepTentacles, type KrakenEvent, type Tentacle } from './kraken';
import {
  abandonShip,
  captainFighting,
  cleanWalk,
  helmManned,
  landingPoint,
  newCaptain,
  rowTicks,
  shipShoreGap,
  shoreReach,
  stepCaptain,
  type CaptainEvent,
  type CaptainState,
} from './captain';

/** Assault: your ship against an island. Siege: the ghost fleet (or the kraken) against Last Light. Ambush: ghost ships against your ship at sea. */
export type BattleMode = 'assault' | 'siege' | 'ambush';
export type CrewState = 'none' | 'living' | 'ghost';
export type Side = 'player' | 'island' | 'ghost';
export type ShotType = ShotKind | 'barrel';

export interface Loadout {
  /** Maximum health of the player's ship. */
  readonly hull: number;
  /** Weapon levels: 1 to 3, or 0 for a weapon not yet unlocked. Cannons are always at least 1. */
  readonly cannon: number;
  readonly salt: number;
  readonly barrel: number;
  readonly bats: number;
  /** The Pumpkin Mortar: 0 (not fitted) to 3. */
  readonly mortar: number;
  readonly gunner: CrewState;
  readonly navigator: CrewState;
  /** Support boats that sail with the ship, 0 to TROOPS.maxBoats. Missing on older setups. */
  readonly boats?: number;
  /** The flagship's class (a brig when missing), and the classes of the escorts beside it. */
  readonly shipClass?: ShipClass;
  readonly escorts?: readonly ShipClass[];
  /** The Harpoon Gun and the Rocket Volley, 0 (not fitted) to 3. */
  readonly harpoon?: number;
  readonly rockets?: number;
  /** The captain's power, used with X. None on older setups. */
  readonly ability?: AbilityId;
}

/** Changes a Blood Moon bargain (or a curse) makes to one battle. Missing fields change nothing. */
export interface BattleModifiers {
  /** Ghost ships' shots do this many times their damage. */
  readonly ghostDamage?: number;
  /** The island's towers reload in this share of their time. */
  readonly towerReload?: number;
  /** The player's ship starts with this share of its hull. */
  readonly startHull?: number;
}

/** A haunted fort's wall ring and gate, from `fortWalls`. */
export interface BattleWalls {
  readonly radius: number;
  readonly gateX: number;
  readonly gateZ: number;
  readonly gateHp: number;
}

export interface BattleIsland {
  readonly radius: number;
  /** True for a living island with a lighthouse keep; false for a haunted ghost light. */
  readonly living: boolean;
  readonly level: number;
  /** Seed for the island's shape. Visual only. */
  readonly seed: number;
  readonly slotCount: number;
  readonly mineSlotCount: number;
  /** Hills beyond the main circle (island-shapes). Missing means round, as in every older setup. */
  readonly shape?: IslandShape;
}

export interface BattleSetup {
  readonly seed: number;
  readonly mode: BattleMode;
  readonly island: BattleIsland;
  readonly defenses: readonly PlacedDefense[];
  readonly loadout: Loadout;
  readonly fleet: { readonly count: number; readonly level: number };
  readonly timeLimitSeconds: number;
  /** A haunted fort's treasure vaults and powder stores. */
  readonly extras?: readonly PlacedExtra[];
  /** The attacker's landing party, aboard until landed. Living troops only. */
  readonly party?: TroopCounts;
  /** The island's troops: a fort's ghosts, a raided captain's crew ashore, or your own in a siege. */
  readonly garrison?: TroopCounts;
  /** A haunted fort's wall ring and gate. */
  readonly walls?: BattleWalls;
  /** Ghost troops each ghost ship lands in a siege. */
  readonly boarders?: number;
  /** The kinds those boarders come in, taken in turn (landing-parties 9.3). Missing means Bone Rattlers, as before. */
  readonly boarderMix?: readonly GhostTroop[];
  readonly modifiers?: BattleModifiers;
  /** A kraken rises off the island (sieges only), at this level. */
  readonly kraken?: { readonly level: number };
  /** The captain can go ashore and fights on after the ship sinks (captain-ashore). Missing on older setups. */
  readonly captain?: boolean;
  /** Last Light's citadel stands round the keep in this siege (base-building 5.5). Missing on older setups: no castle. */
  readonly citadel?: boolean;
}

/** Input flag bits. `captain` is J (go ashore or back aboard); `strike` is Space (the captain's cutlass). */
export const FLAG = { port: 1, starboard: 2, barrel: 4, bats: 8, salt: 16, retreat: 32, mortar: 64, land: 128, harpoon: 256, rockets: 512, ability: 1024, captain: 2048, strike: 4096 } as const;
const ALL_FLAGS = 8191;
/** The Will-o'-Wisp's decoy, as a target id no entity uses. */
export const DECOY_ID = -1;
/** Highest structure or ship id a lock can name. */
const MAX_TARGET_ID = 1000;

export interface BattleInput {
  readonly rudder: number;
  readonly sailLevel: number;
  readonly flags: number;
  /** The locked target's id, or 0 (or left out) for none. */
  readonly target?: number;
  /** The captain's walk code while he is ashore: 0 stands still (captain.ts `walkHeading`). */
  readonly walk?: number;
}

/**
 * A change in the player's input: [tick it applies from, rudder, sail level, flags, locked target, walk code].
 * Old four-number events have no lock, and five-number events no walk code.
 */
export type InputEvent = readonly [tick: number, rudder: number, sailLevel: number, flags: number, target?: number, walk?: number];

/** The input a battle starts with, before the first event. */
export const DEFAULT_INPUT: BattleInput = { rudder: 0, sailLevel: 1, flags: 0, target: 0, walk: 0 };

export interface Combatant {
  readonly id: number;
  readonly kind: 'player' | 'ghost';
  readonly ship: ShipState;
  readonly hp: number;
  readonly maxHp: number;
  /** Ticks until each broadside has reloaded (player only). */
  readonly reloadPort: number;
  readonly reloadStarboard: number;
  /** Ticks until a ghost fires again. */
  readonly cooldown: number;
  /** A ghost is slowed while the tick is below this. */
  readonly slowedUntil: number;
  readonly sunk: boolean;
  /** Which way a ghost circles the island. */
  readonly orbit: 1 | -1;
}

export interface Structure {
  readonly id: number;
  readonly type: DefenseType | 'keep' | BonusType;
  readonly level: DefenseLevel;
  /** Slot index, or −1 for the keep. */
  readonly slot: number;
  readonly x: number;
  readonly z: number;
  readonly hp: number;
  readonly maxHp: number;
  readonly cooldown: number;
  readonly destroyed: boolean;
}

export interface Shot {
  readonly id: number;
  readonly kind: ShotType;
  readonly side: Side;
  readonly fromX: number;
  readonly fromZ: number;
  readonly toX: number;
  readonly toZ: number;
  readonly launchTick: number;
  readonly landTick: number;
  readonly damage: number;
  /** Area radius in metres, or 0 for a shot that hits one target. */
  readonly splash: number;
  readonly level: number;
  /** A ghost Gunner's cannonballs hit ghosts at full strength. */
  readonly pierce: boolean;
}

export interface FireZone {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
  readonly dps: number;
  readonly untilTick: number;
  readonly side: Side;
}

export type BattleEvent =
  | { readonly type: 'fire'; readonly kind: ShotType; readonly side: Side; readonly x: number; readonly z: number; readonly sourceId: number; readonly targetId: number | null }
  | { readonly type: 'land'; readonly kind: ShotType; readonly x: number; readonly z: number; readonly hitId: number | null; readonly splash: number }
  | { readonly type: 'destroyed'; readonly id: number; readonly structure: DefenseType | 'keep' | BonusType; readonly x: number; readonly z: number }
  | { readonly type: 'sunk'; readonly id: number; readonly kind: 'player' | 'ghost' | 'boat'; readonly x: number; readonly z: number }
  | { readonly type: 'grapeshot'; readonly id: number; readonly x: number; readonly z: number; readonly toX: number; readonly toZ: number }
  | TroopEvent
  | { readonly type: 'mine'; readonly id: number; readonly x: number; readonly z: number }
  | { readonly type: 'powder'; readonly id: number; readonly x: number; readonly z: number }
  | { readonly type: 'bats' }
  | KrakenEvent
  | CaptainEvent
  | { readonly type: 'ability'; readonly ability: AbilityId; readonly x: number; readonly z: number; readonly targetId: number | null; readonly count: number };

export type BattleEndReason = 'destroyed' | 'sunk' | 'retreat' | 'time' | 'repelled' | 'overrun' | 'dawn';

export interface BattleResult {
  readonly reason: BattleEndReason;
  readonly ticks: number;
  /** Share of the island destroyed, 0 to 1. The keep counts BATTLE.keepWeight times; mines don't count. */
  readonly destruction: number;
  readonly keepDestroyed: boolean;
  readonly stars: number;
  readonly shipSunk: boolean;
  readonly ghostsSunk: number;
  readonly ghostsTotal: number;
  readonly hull: number;
  readonly maxHull: number;
  /** The captain's troops that died: from the party, and from the garrison when it is theirs (sieges). */
  readonly lost?: { readonly ship: TroopCounts; readonly island: TroopCounts };
  /** Kraken battles only: tentacles cut, of all of them. */
  readonly tentaclesCut?: number;
  readonly tentaclesTotal?: number;
}

/** A support boat. */
export interface SupportBoat {
  readonly id: number;
  readonly ship: ShipState;
  readonly hp: number;
  readonly maxHp: number;
  readonly cooldown: number;
  readonly sunk: boolean;
}

/** One of the captain's other ships, sailing beside the flagship and fighting by itself. */
export interface Escort {
  readonly id: number;
  readonly shipClass: ShipClass;
  readonly ship: ShipState;
  readonly hp: number;
  readonly maxHp: number;
  readonly cooldown: number;
  /** Which way it circles the island. */
  readonly orbit: 1 | -1;
  readonly sunk: boolean;
}

/** The landing: where and when the party comes ashore. */
export interface Landing {
  readonly tick: number;
  readonly x: number;
  readonly z: number;
  /** True once the party is ashore. */
  readonly done: boolean;
  /** The tick the boats put off, when that isn't `TROOPS.rowSeconds` before `tick` (abandoning a sunk ship). */
  readonly start?: number;
}

export interface BattleState {
  readonly tick: number;
  /** The battle ends at this tick. */
  readonly limit: number;
  /** Random number generator state. */
  readonly rng: number;
  readonly setup: BattleSetup;
  readonly arena: World;
  readonly player: Combatant;
  readonly ghosts: readonly Combatant[];
  readonly structures: readonly Structure[];
  readonly shots: readonly Shot[];
  readonly fires: readonly FireZone[];
  readonly barrelCooldown: number;
  readonly batsCooldown: number;
  readonly mortarCooldown: number;
  /** Bats reveal everything while the tick is below this. */
  readonly revealUntil: number;
  readonly nextId: number;
  /** What happened during the last tick, for effects and sound. */
  readonly events: readonly BattleEvent[];
  readonly result: BattleResult | null;
  /** Every troop in the battle, living or fallen. */
  readonly troops: readonly Troop[];
  /** The party still aboard. Deckhands never leave the ship. */
  readonly aboard: TroopCounts;
  readonly landing: Landing | null;
  readonly gate: Gate | null;
  readonly wallRadius: number;
  readonly boats: readonly SupportBoat[];
  readonly escorts: readonly Escort[];
  readonly harpoonCooldown: number;
  readonly rocketCooldown: number;
  /** Ghost ships that have landed their boarders. */
  readonly boarded: readonly number[];
  /** Random number state for troop spawns, kept apart from the ships'. */
  readonly troopRng: number;
  /** The kraken's tentacles, if one rises. */
  readonly tentacles: readonly Tentacle[];
  /** Ticks until the captain's power is ready, and the tick its effect ends. */
  readonly abilityCooldown: number;
  readonly abilityUntil: number;
  /** Where the Will-o'-Wisp's decoy burns, while it does. */
  readonly wisp: { readonly x: number; readonly z: number } | null;
  /** The Black Spot's mark, or 0. */
  readonly marked: number;
  /** The captain, in setups that have him (captain-ashore); null in old setups and ambushes. */
  readonly captain: CaptainState | null;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const SLOWED_GHOST: ShipStats = { ...GHOST_SHIP, maxSpeed: GHOST_SHIP.maxSpeed * GHOSTS.slowFactor };
const ARC_COS = Math.cos(BATTLE.firingArc);

/** Seconds to whole ticks, at least one. */
export function secondsToTicks(seconds: number): number {
  return Math.max(1, Math.round(seconds / TICK_SECONDS));
}

const weaponLevel = (n: number): number => clamp(Math.round(finiteOr(n, 0)), 0, 3);
const crewState = (c: unknown): CrewState => (c === 'living' || c === 'ghost' ? c : 'none');
const at = <T>(list: readonly T[], level: number): T => list[clamp(level, 1, list.length) - 1] as T;

/** The troop parts of a setup, cleaned. Fields a setup leaves out stay out, so older setups play as before. */
function troopFields(raw: BattleSetup): Pick<BattleSetup, 'party' | 'garrison' | 'walls' | 'boarders' | 'boarderMix'> {
  const out: { party?: TroopCounts; garrison?: TroopCounts; walls?: BattleWalls; boarders?: number; boarderMix?: GhostTroop[] } = {};
  const living = raw.island.living === true;
  const radius = clamp(finiteOr(raw.island.radius, 40), 15, 80);
  if (raw.party !== undefined) out.party = cleanCounts(raw.party, false);
  // Haunted islands are held by ghosts; living ones by living crews.
  if (raw.garrison !== undefined) out.garrison = cleanCounts(raw.garrison, !living, TROOPS.maxTroops - troopTotal(out.party ?? {}));
  if (raw.walls && !living && raw.mode !== 'siege') {
    const w = raw.walls;
    const wallRadius = clamp(finiteOr(w.radius, 0), 4, radius * 0.6);
    let gx = finiteOr(w.gateX, 0);
    let gz = finiteOr(w.gateZ, wallRadius);
    const d = Math.hypot(gx, gz);
    // The gate sits on the wall ring, whatever was asked.
    if (d < 1e-6) {
      gx = 0;
      gz = wallRadius;
    } else if (Math.abs(d - wallRadius) > 1e-9) {
      gx = (gx / d) * wallRadius;
      gz = (gz / d) * wallRadius;
    }
    out.walls = { radius: wallRadius, gateX: gx, gateZ: gz, gateHp: clamp(finiteOr(w.gateHp, 300), 1, 5000) };
  }
  if (raw.boarders !== undefined && raw.mode === 'siege') out.boarders = clamp(Math.round(finiteOr(raw.boarders, 0)), 0, 6);
  // Ghost kinds only, at most six; anything else is dropped (an empty mix means Rattlers).
  if (Array.isArray(raw.boarderMix) && raw.mode === 'siege') out.boarderMix = raw.boarderMix.filter(isGhostTroop).slice(0, 6);
  // An ambush at sea has no troops and no walls.
  if (raw.mode === 'ambush') return {};
  return out;
}

const MODES: readonly BattleMode[] = ['assault', 'siege', 'ambush'];

/** Bargain modifiers and the kraken, cleaned. Left out when the setup has none, so older setups play as before. */
function eventFields(raw: BattleSetup, mode: BattleMode): Pick<BattleSetup, 'modifiers' | 'kraken'> {
  const out: { modifiers?: BattleModifiers; kraken?: { level: number } } = {};
  const m = raw.modifiers;
  if (m && typeof m === 'object') {
    const mods: { ghostDamage?: number; towerReload?: number; startHull?: number } = {};
    if (m.ghostDamage !== undefined) mods.ghostDamage = clamp(finiteOr(m.ghostDamage, 1), 0.5, 3);
    if (m.towerReload !== undefined) mods.towerReload = clamp(finiteOr(m.towerReload, 1), 0.3, 2);
    if (m.startHull !== undefined) mods.startHull = clamp(finiteOr(m.startHull, 1), 0.2, 1);
    out.modifiers = mods;
  }
  if (raw.kraken && mode === 'siege') out.kraken = { level: clamp(Math.round(finiteOr(raw.kraken.level, 1)), 1, KRAKEN.tentacles.length) };
  return out;
}

/** Clamps every number in a setup into range, so any setup is safe to run. */
export function sanitizeSetup(raw: BattleSetup): BattleSetup {
  const island = raw.island;
  // Up to 20 tower spots: a level 3 Last Light with all its land has 18 (island-shapes).
  const slotCount = clamp(Math.round(finiteOr(island.slotCount, 6)), 1, 20);
  const mineSlotCount = clamp(Math.round(finiteOr(island.mineSlotCount, 3)), 0, 8);
  const mode: BattleMode = MODES.includes(raw.mode) ? raw.mode : 'assault';
  const ambush = mode === 'ambush';
  return {
    seed: Math.floor(finiteOr(raw.seed, 0)) >>> 0,
    mode,
    island: {
      radius: clamp(finiteOr(island.radius, 40), 15, 80),
      living: island.living === true,
      level: toLevel(island.level),
      seed: Math.floor(finiteOr(island.seed, 0)) >>> 0,
      slotCount,
      mineSlotCount,
      // A shape, cleaned (island-shapes); none at sea in an ambush, and none when nothing in it is sound.
      ...(!ambush && cleanShape(island.shape) ? { shape: cleanShape(island.shape)! } : {}),
    },
    defenses: ambush ? [] : cleanDefenses(raw.defenses ?? [], slotCount, mineSlotCount),
    loadout: {
      hull: clamp(finiteOr(raw.loadout.hull, 160), 1, 1000),
      cannon: clamp(weaponLevel(raw.loadout.cannon), 1, 3),
      salt: weaponLevel(raw.loadout.salt),
      barrel: weaponLevel(raw.loadout.barrel),
      bats: weaponLevel(raw.loadout.bats),
      mortar: weaponLevel(raw.loadout.mortar),
      gunner: crewState(raw.loadout.gunner),
      navigator: crewState(raw.loadout.navigator),
      ...(raw.loadout.boats !== undefined ? { boats: clamp(Math.round(finiteOr(raw.loadout.boats, 0)), 0, TROOPS.maxBoats) } : {}),
      ...(raw.loadout.shipClass !== undefined ? { shipClass: isShipClass(raw.loadout.shipClass) ? raw.loadout.shipClass : 'brig' } : {}),
      ...(raw.loadout.escorts !== undefined ? { escorts: (Array.isArray(raw.loadout.escorts) ? raw.loadout.escorts : []).filter(isShipClass).slice(0, FLEET.maxEscorts) } : {}),
      ...(raw.loadout.harpoon !== undefined ? { harpoon: weaponLevel(raw.loadout.harpoon) } : {}),
      ...(raw.loadout.rockets !== undefined ? { rockets: weaponLevel(raw.loadout.rockets) } : {}),
      ...(raw.loadout.ability !== undefined && isAbility(raw.loadout.ability) ? { ability: raw.loadout.ability } : {}),
    },
    ...troopFields(raw),
    ...eventFields(raw, mode),
    // The captain goes ashore in assaults and sieges; an ambush at sea has no shore for him.
    ...(raw.captain === true && !ambush ? { captain: true } : {}),
    // Last Light's citadel stands only in a siege of a living island (base-building 5.5).
    ...(raw.citadel === true && mode === 'siege' && island.living === true ? { citadel: true } : {}),
    fleet: {
      count: clamp(Math.round(finiteOr(raw.fleet.count, 0)), 0, GHOSTS.maxFleet),
      level: clamp(Math.round(finiteOr(raw.fleet.level, 1)), 1, GHOSTS.maxLevel),
    },
    timeLimitSeconds: clamp(finiteOr(raw.timeLimitSeconds, BATTLE.timeLimitSeconds), BATTLE.minTimeLimitSeconds, BATTLE.maxTimeLimitSeconds),
    // Only haunted forts have treasure and powder.
    extras: raw.island.living === true || ambush ? [] : cleanExtras(Array.isArray(raw.extras) ? raw.extras : [], slotCount),
  };
}

/** Damage a shot deals to one kind of target. */
export function shotDamage(kind: ShotKind, base: number, target: TargetClass, pierce = false): number {
  const multiplier = kind === 'ball' && target === 'ghost' && pierce ? 1 : DAMAGE_VS[kind][target];
  return base * multiplier;
}

/** How far the player's lantern reveals ghosts, metres. */
export function revealRadius(loadout: Loadout): number {
  return BATTLE.navigatorRevealRadius[loadout.navigator];
}

function revealed(
  tick: number,
  revealUntil: number,
  player: Combatant,
  structures: readonly Structure[],
  loadout: Loadout,
  ghost: Combatant,
): boolean {
  if (ghost.kind !== 'ghost' || tick < revealUntil) return true;
  const g = ghost.ship;
  if (!player.sunk && Math.hypot(player.ship.x - g.x, player.ship.z - g.z) <= revealRadius(loadout)) return true;
  for (const s of structures) {
    if (!s.destroyed && s.type === 'spiritLantern' && Math.hypot(s.x - g.x, s.z - g.z) <= DEFENSES.spiritLantern.range) return true;
  }
  return false;
}

/** True when a ghost can be seen and aimed at: near a standing Spirit Lantern, near the player's lantern, or under the Bat Swarm. */
export function isRevealed(state: BattleState, ghost: Combatant): boolean {
  return revealed(state.tick, state.revealUntil, state.player, state.structures, state.setup.loadout, ghost);
}

/** True when a mine should be drawn: near the player's ship or under the Bat Swarm (or when the player owns it). */
export function isMineVisible(state: BattleState, mine: Structure): boolean {
  if (state.setup.mode === 'siege' || state.tick < state.revealUntil) return true;
  const p = state.player.ship;
  const sight = state.setup.loadout.navigator === 'ghost' ? Infinity : BATTLE.mineSightRadius;
  return Math.hypot(p.x - mine.x, p.z - mine.z) <= sight;
}

/** Seconds left before the battle ends at dawn. */
export function timeLeft(state: BattleState): number {
  return Math.max(0, (state.limit - state.tick) * TICK_SECONDS);
}

/** Ticks a full broadside reload takes with this loadout. */
export function reloadTicks(loadout: Loadout): number {
  return secondsToTicks(WEAPONS.cannon.reloadSeconds * WEAPONS.gunnerReload[loadout.gunner]);
}

function makeArena(setup: BattleSetup): World {
  const { island } = setup;
  return {
    seed: setup.seed,
    radius: BATTLE.arenaRadius,
    islands: [{ id: 0, name: 'battle', kind: island.living ? 'home' : 'haunted', x: 0, z: 0, radius: island.radius, seed: island.seed, ...(island.shape ? { shape: island.shape } : {}) }],
    spawn: { x: 0, z: 0, heading: 0 },
  };
}

function orbitRing(arena: World): number {
  return collisionRadius(arena.islands[0]!) + GHOSTS.orbitMargin;
}

/** A shaped battle island's hull and beach discs, worked out once per setup; null for a round island (island-shapes). */
const shapedCache = new WeakMap<BattleSetup, { readonly hull: Disc[]; readonly beach: Disc[] } | null>();
function shapedOf(setup: BattleSetup): { readonly hull: Disc[]; readonly beach: Disc[] } | null {
  let shaped = shapedCache.get(setup);
  if (shaped === undefined) {
    const shape = setup.island.shape;
    shaped = shape ? { hull: hullDiscs(setup.island.radius, shape), beach: landDiscs(setup.island.radius, shape, TROOPS.beach) } : null;
    shapedCache.set(setup, shaped);
  }
  return shaped;
}

/** Sets up a battle. The setup is sanitized first. */
export function createBattle(rawSetup: BattleSetup): BattleState {
  const setup = sanitizeSetup(rawSetup);
  const rng = createRng(setup.seed);
  const arena = makeArena(setup);
  const { island, loadout } = setup;
  let nextId = 1;

  const structures: Structure[] = [];
  const keepHp = at(DEFENSES.keep.hp, island.level);
  const ambush = setup.mode === 'ambush';
  // An ambush at sea is fought round a bare reef (or a treasure island's beach): no keep.
  if (!ambush) structures.push({ id: nextId++, type: 'keep', level: toLevel(island.level), slot: -1, x: 0, z: 0, hp: keepHp, maxHp: keepHp, cooldown: 0, destroyed: false });
  else nextId++;
  for (const d of setup.defenses) {
    // A placed spot (free-placement), or the slot position as before.
    const p = defenseSpot(d, island.radius, island.slotCount, island.mineSlotCount, island.shape);
    const hp = d.type === 'mine' ? 1 : at(DEFENSES[d.type].hp, d.level);
    structures.push({ id: nextId++, type: d.type, level: d.level, slot: d.slot, x: p.x, z: p.z, hp, maxHp: hp, cooldown: secondsToTicks(0.4 + rng.next()), destroyed: false });
  }
  // Bonus targets come after every defense, so adding them never moves a defense's id.
  for (const e of setup.extras ?? []) {
    const p = extraPosition(island.radius, e.slot, island.slotCount);
    const hp = at(DEFENSES[e.type].hp, island.level);
    structures.push({ id: nextId++, type: e.type, level: toLevel(island.level), slot: e.slot, x: p.x, z: p.z, hp, maxHp: hp, cooldown: 0, destroyed: false });
  }

  const angle = rng.range(-Math.PI, Math.PI);
  // An ambush is fought like an assault with nothing ashore: the island's ghosts come for the ship.
  const assault = setup.mode !== 'siege';
  const spawnDistance = ambush ? collisionRadius(arena.islands[0]!) + SEA.ambushSpawn - SEA.reefRadius : assault ? BATTLE.playerSpawnDistance : collisionRadius(arena.islands[0]!) + BATTLE.siegeSpawnMargin;
  // A shaped island's hills may reach past the usual start: start beyond them (island-shapes).
  const shaped = shapedOf(setup);
  const startAt = shaped ? Math.max(spawnDistance, farReach(shaped.hull, angle) + BATTLE.spawnClearance) : spawnDistance;
  const ship: ShipState = {
    x: Math.sin(angle) * startAt,
    z: Math.cos(angle) * startAt,
    heading: wrapAngle(assault ? angle + Math.PI : angle + Math.PI / 2),
    speed: BATTLE.startSpeed,
    sailLevel: 1,
    sail: 0.5,
    rudder: 0,
  };
  const player: Combatant = {
    id: nextId++,
    kind: 'player',
    ship,
    // A cursed start (the veil bargain) leaves the ship short of its full hull.
    hp: setup.modifiers?.startHull !== undefined ? Math.max(1, Math.round(loadout.hull * setup.modifiers.startHull)) : loadout.hull,
    maxHp: loadout.hull,
    reloadPort: 0,
    reloadStarboard: 0,
    cooldown: 0,
    slowedUntil: 0,
    sunk: false,
    orbit: 1,
  };

  // A siege's fleet sails in from the edge of the arena. In an assault the ghosts are the fort's
  // own: they rise on the ring around the island and hunt the attacker.
  const ghosts: Combatant[] = [];
  const { count, level } = setup.fleet;
  if (!assault || count > 0) {
    const hp = at(GHOSTS.hp, level);
    const offset = rng.range(-Math.PI, Math.PI);
    const spawnRadius = assault ? orbitRing(arena) : GHOSTS.spawnRadius;
    for (let i = 0; i < count; i++) {
      const a = offset + (i / Math.max(1, count)) * TAU + rng.range(-0.3, 0.3);
      const orbit = i % 2 === 0 ? 1 : -1;
      const spawnAt = !shaped ? spawnRadius : assault ? farReach(shaped.hull, a) + GHOSTS.orbitMargin : Math.max(spawnRadius, farReach(shaped.hull, a) + BATTLE.spawnClearance);
      ghosts.push({
        id: nextId++,
        kind: 'ghost',
        ship: {
          x: Math.sin(a) * spawnAt,
          z: Math.cos(a) * spawnAt,
          heading: wrapAngle(assault ? a + (orbit * Math.PI) / 2 : a + Math.PI),
          speed: GHOST_SHIP.maxSpeed * 0.6,
          sailLevel: 2,
          sail: 1,
          rudder: 0,
        },
        hp,
        maxHp: hp,
        reloadPort: 0,
        reloadStarboard: 0,
        cooldown: secondsToTicks(1 + rng.next() * 1.5),
        slowedUntil: 0,
        sunk: false,
        orbit,
      });
    }
  }

  // Troops draw on their own random stream, so a garrison never changes the ships' battle.
  const troopRng = createRng(setup.seed ^ 0x7f00d);
  const beach = beachRadius(island.radius);
  const troops: Troop[] = [];
  const garrison = setup.garrison ?? {};
  const posted = troopTotal(garrison);
  if (posted > 0) {
    // Defenders stand guard in a ring round the keep: inside the walls on a fort.
    const walls = setup.walls;
    // With Last Light's citadel standing in a siege, outside its walls (base-building 5.8).
    const ringR = walls ? (TROOPS.keepRadius + walls.radius) / 2 + 0.5 : Math.min(beach - 2, setup.citadel ? CITADEL.garrisonRing : TROOPS.keepRadius + 6);
    const offset = troopRng.range(0, TAU);
    let k = 0;
    for (const type of Object.keys(garrison) as TroopType[]) {
      for (let i = 0; i < (garrison[type] ?? 0); i++) {
        const a = offset + (k++ / posted) * TAU;
        const group = spawnGroup({ [type]: 1 }, 'island', Math.sin(a) * ringR, Math.cos(a) * ringR, 0.6, nextId++, troopRng, beach, shaped?.beach);
        troops.push(...group);
      }
    }
  }
  const gate: Gate | null = setup.walls ? { x: setup.walls.gateX, z: setup.walls.gateZ, hp: setup.walls.gateHp, maxHp: setup.walls.gateHp, destroyed: false } : null;

  // Support boats start behind the ship, one on each quarter.
  const boats: SupportBoat[] = [];
  for (let b = 0; b < (loadout.boats ?? 0); b++) {
    const side = b % 2 === 0 ? 1 : -1;
    const back = 12 + 4 * Math.floor(b / 2);
    const fx = Math.sin(ship.heading);
    const fz = Math.cos(ship.heading);
    boats.push({
      id: nextId++,
      ship: { ...ship, x: ship.x - fx * back + Math.cos(ship.heading) * side * 7, z: ship.z - fz * back - Math.sin(ship.heading) * side * 7 },
      hp: TROOPS.boatHp,
      maxHp: TROOPS.boatHp,
      cooldown: 0,
      sunk: false,
    });
  }

  // Escorts start abreast of the flagship, one on each side.
  const escorts: Escort[] = (loadout.escorts ?? []).map((shipClass, e) => {
    const side = e % 2 === 0 ? 1 : -1;
    const hp = FLEET.classes[shipClass].escortHp;
    return {
      id: nextId++,
      shipClass,
      ship: { ...ship, x: ship.x + Math.cos(ship.heading) * side * 16, z: ship.z - Math.sin(ship.heading) * side * 16 },
      hp,
      maxHp: hp,
      cooldown: secondsToTicks(1 + e * 0.6),
      orbit: side,
      sunk: false,
    };
  });

  // The kraken's tentacles wait under the water beside the island's towers, after every other id.
  const towers = structures.filter((s) => s.type !== 'keep' && s.type !== 'mine' && !isBonus(s.type));
  const tentacles = setup.kraken ? spawnTentacles(setup.kraken.level, island.radius, towers, setup.seed, nextId, island.shape) : [];
  nextId += tentacles.length;

  return {
    tick: 0,
    limit: secondsToTicks(setup.timeLimitSeconds),
    rng: rng.state(),
    setup,
    arena,
    player,
    ghosts,
    structures,
    shots: [],
    fires: [],
    barrelCooldown: 0,
    batsCooldown: 0,
    mortarCooldown: 0,
    revealUntil: 0,
    nextId,
    events: [],
    result: null,
    troops,
    aboard: setup.party ?? {},
    landing: null,
    gate,
    wallRadius: setup.walls?.radius ?? 0,
    boats,
    escorts,
    harpoonCooldown: 0,
    rocketCooldown: 0,
    boarded: [],
    troopRng: troopRng.state(),
    tentacles,
    abilityCooldown: 0,
    abilityUntil: 0,
    wisp: null,
    marked: 0,
    captain: setup.captain ? newCaptain() : null,
  };
}

/** True while the captain's power is working. */
export function abilityActive(state: Pick<BattleState, 'tick' | 'abilityUntil'>): boolean {
  return state.tick < state.abilityUntil;
}

/** How far inland troops may stand on an island of this radius. */
export function beachRadius(islandRadius: number): number {
  return islandRadius * TROOPS.beach;
}

/** True when the ship is close enough to the shore to land the party (farther with a support boat afloat). */
export function canLand(state: BattleState): boolean {
  if (state.landing || state.player.sunk || state.setup.mode !== 'assault') return false;
  if (troopTotal(withoutDeckhands(state.aboard)) === 0) return false;
  const reach = state.boats.some((b) => !b.sunk) ? TROOPS.boatLandReach : TROOPS.landReach;
  return shipShoreGap(state) <= reach;
}

function withoutDeckhands(counts: TroopCounts): TroopCounts {
  const { deckhand: _stay, ...rest } = counts;
  void _stay;
  return rest;
}

/** Steers a support boat to a point, slowing as it arrives. */
function boatSteer(boat: SupportBoat, x: number, z: number): ShipInput {
  const s = boat.ship;
  const dx = x - s.x;
  const dz = z - s.z;
  const d = Math.hypot(dx, dz);
  const desired = Math.atan2(dx, dz);
  return { rudder: clamp(-angleDelta(s.heading, desired) * 2.5, -1, 1), sailLevel: d > 14 ? 2 : d > 4 ? 1 : 0 };
}

/** Steers a ghost onto a ring around the island, circling one way. */
function ghostSteer(ghost: Combatant, ring: number): ShipInput {
  const { x, z, heading } = ghost.ship;
  const d = Math.hypot(x, z);
  const around = Math.atan2(x, z);
  const error = d - ring;
  const lean = error > 0 ? Math.min(0.9, error * 0.02) : -Math.min(0.6, -error * 0.05);
  const desired = around + ghost.orbit * (Math.PI / 2 + lean);
  return { rudder: clamp(-angleDelta(heading, desired) * 2.5, -1, 1), sailLevel: 2 };
}

/** A fort's own ghost: patrols the ring around its island, and hunts the attacker once it comes within `reach` of the ring. */
function guardSteer(ghost: Combatant, player: Combatant, ring: number, reach: number = GHOSTS.guardReach, playerRing = ring): ShipInput {
  const p = player.ship;
  if (player.sunk || Math.hypot(p.x, p.z) > playerRing + reach) return ghostSteer(ghost, ring);
  const { x, z, heading } = ghost.ship;
  const dx = p.x - x;
  const dz = p.z - z;
  const toward = Math.atan2(dx, dz);
  // Close in, then circle the attacker inside its lantern light.
  const desired = Math.hypot(dx, dz) > GHOSTS.huntDistance ? toward : toward + ghost.orbit * (Math.PI / 2);
  return { rudder: clamp(-angleDelta(heading, desired) * 2.5, -1, 1), sailLevel: 2 };
}

/** Clamps one tick of input into range. */
export function sanitizeBattleInput(input: BattleInput): Required<BattleInput> {
  return {
    rudder: clamp(finiteOr(input.rudder, 0), -1, 1),
    sailLevel: clamp(Math.round(finiteOr(input.sailLevel, 1)), 0, 2),
    flags: Math.round(clamp(finiteOr(input.flags, 0), 0, ALL_FLAGS)) & ALL_FLAGS,
    target: clamp(Math.round(finiteOr(input.target ?? 0, 0)), 0, MAX_TARGET_ID),
    walk: cleanWalk(input.walk ?? 0),
  };
}

interface Target {
  readonly id: number;
  readonly cls: TargetClass;
  readonly x: number;
  readonly z: number;
  readonly vx: number;
  readonly vz: number;
  readonly radius: number;
  /** Extra broadside range against this target, metres (the keep). */
  readonly reach: number;
}

function shipTarget(c: Combatant): Target {
  const s = c.ship;
  return {
    id: c.id,
    cls: c.kind === 'player' ? 'living' : 'ghost',
    x: s.x,
    z: s.z,
    vx: Math.sin(s.heading) * s.speed,
    vz: Math.cos(s.heading) * s.speed,
    radius: BATTLE.shipHitRadius,
    reach: 0,
  };
}

function boatTarget(b: SupportBoat): Target {
  const s = b.ship;
  return { id: b.id, cls: 'living', x: s.x, z: s.z, vx: Math.sin(s.heading) * s.speed, vz: Math.cos(s.heading) * s.speed, radius: SUPPORT_BOAT.radius + 0.5, reach: 0 };
}

function escortTarget(e: Escort): Target {
  const s = e.ship;
  return { id: e.id, cls: 'living', x: s.x, z: s.z, vx: Math.sin(s.heading) * s.speed, vz: Math.cos(s.heading) * s.speed, radius: BATTLE.shipHitRadius * FLEET.classes[e.shipClass].scale, reach: 0 };
}

function troopTarget(t: Troop): Target {
  return { id: t.id, cls: isGhostTroop(t.type) ? 'ghost' : 'living', x: t.x, z: t.z, vx: 0, vz: 0, radius: TROOPS.hitRadius, reach: 0 };
}

/** The kinds of `n` boarders: the mix taken in turn, or Bone Rattlers when there is none (as in every older setup). */
export function boarderCounts(mix: readonly GhostTroop[] | undefined, n: number): TroopCounts {
  const kinds = mix && mix.length > 0 ? mix : (['rattler'] as const);
  const out: TroopCounts = {};
  for (let k = 0; k < n; k++) {
    const type = kinds[k % kinds.length]!;
    out[type] = (out[type] ?? 0) + 1;
  }
  return out;
}

/** At most `room` troops from some counts, taking types in a fixed order. */
function capCounts(counts: TroopCounts, room: number): TroopCounts {
  const out: TroopCounts = {};
  let left = room;
  for (const type of Object.keys(counts).sort() as TroopType[]) {
    const n = Math.min(left, counts[type] ?? 0);
    if (n > 0) out[type] = n;
    left -= n;
  }
  return out;
}

function structureTarget(s: Structure): Target {
  return { id: s.id, cls: 'structure', x: s.x, z: s.z, vx: 0, vz: 0, radius: BATTLE.structureHitRadius, reach: s.type === 'keep' ? BATTLE.keepReach : 0 };
}

function nearest(targets: readonly Target[], x: number, z: number, accept: (t: Target, d: number) => boolean): Target | null {
  let best: Target | null = null;
  let bestD = Infinity;
  for (const t of targets) {
    const d = Math.hypot(t.x - x, t.z - z);
    if (d < bestD && accept(t, d)) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

function flightTicks(distance: number, speed: number): number {
  return Math.max(1, Math.round(distance / speed / TICK_SECONDS));
}

/** Where to aim so a shot of this speed meets a moving target. */
function leadPoint(t: Target, fromX: number, fromZ: number, speed: number): { x: number; z: number } {
  const flight = flightTicks(Math.hypot(t.x - fromX, t.z - fromZ), speed) * TICK_SECONDS;
  return { x: t.x + t.vx * flight, z: t.z + t.vz * flight };
}

/** Advances a battle by one tick. Returns the same state once the battle has ended. */
export function stepBattle(state: BattleState, rawInput: BattleInput): BattleState {
  if (state.result) return state;
  const { setup, arena } = state;
  const { loadout } = setup;
  // An ambush plays by the assault's rules with nothing ashore.
  const assault = setup.mode !== 'siege';
  const ambush = setup.mode === 'ambush';
  const tick = state.tick + 1;
  const input = sanitizeBattleInput(rawInput);
  const rng: Rng = createRng(state.rng);
  const events: BattleEvent[] = [];

  const player: Mutable<Combatant> = { ...state.player };
  const ghosts: Array<Mutable<Combatant>> = state.ghosts.map((g) => ({ ...g }));
  const structures: Array<Mutable<Structure>> = state.structures.map((s) => ({ ...s }));

  if (assault && input.flags & FLAG.retreat) {
    return finish({ ...state, tick, events: [] }, 'retreat');
  }

  // Reveal status at the start of the tick decides what towers may aim at this tick.
  const visible = new Set<number>();
  for (const g of state.ghosts) if (!g.sunk && isRevealed(state, g)) visible.add(g.id);

  // 1. Ships move. With the captain away, nobody is at the helm: she furls her sails and holds.
  const manned = helmManned(state.captain);
  if (!player.sunk) {
    const order = manned ? { rudder: input.rudder, sailLevel: input.sailLevel } : { rudder: 0, sailLevel: 0 };
    player.ship = resolveCollisions(arena, stepShip(player.ship, order, TICK_SECONDS, classStats(loadout.shipClass)));
  }
  const ring = orbitRing(arena);
  // Round a shaped island the ring follows its hills (island-shapes); a round one keeps the old circle.
  const shaped = shapedOf(setup);
  const ringAt = (x: number, z: number) => (shaped ? farReach(shaped.hull, Math.atan2(x, z)) + GHOSTS.orbitMargin : ring);
  for (const g of ghosts) {
    if (g.sunk) continue;
    const stats = g.slowedUntil > tick ? SLOWED_GHOST : GHOST_SHIP;
    // Ambushers hunt the ship wherever it sails.
    const own = ringAt(g.ship.x, g.ship.z);
    const steer = assault ? guardSteer(g, player, own, ambush ? Infinity : GHOSTS.guardReach, ringAt(player.ship.x, player.ship.z)) : ghostSteer(g, own);
    g.ship = resolveCollisions(arena, stepShip(g.ship, steer, TICK_SECONDS, stats));
  }

  // 1b. The party lands, boarders come ashore, troops fight, and support boats keep station.
  let nextId = state.nextId;
  const siege = !assault;
  const shore = collisionRadius(arena.islands[0]!);
  const beach = beachRadius(setup.island.radius);
  const troopRng = createRng(state.troopRng);
  const troops: Array<Mutable<Troop>> = state.troops.map((t) => ({ ...t }));
  const gate: Mutable<Gate> | null = state.gate ? { ...state.gate } : null;
  const boats: Array<Mutable<SupportBoat>> = state.boats.map((b) => ({ ...b }));
  const boarded = state.boarded.slice();
  const escorts: Array<Mutable<Escort>> = state.escorts.map((e) => ({ ...e }));
  let harpoonCooldown = Math.max(0, state.harpoonCooldown - 1);
  let rocketCooldown = Math.max(0, state.rocketCooldown - 1);
  let aboard = state.aboard;
  let landing = state.landing;
  const room = () => Math.max(0, TROOPS.maxTroops - troops.length);

  if (input.flags & FLAG.land && canLand(state)) {
    const s = state.player.ship;
    const d = Math.max(1e-6, Math.hypot(s.x, s.z));
    // On a shaped island the boats make for the nearest beach (island-shapes).
    const at = shaped ? landingSpot(shaped.beach, s.x, s.z, 0.95) : { x: (s.x / d) * beach * 0.95, z: (s.z / d) * beach * 0.95 };
    landing = { tick: tick + secondsToTicks(TROOPS.rowSeconds), x: at.x, z: at.z, done: false };
  }
  if (landing && !landing.done && tick >= landing.tick) {
    const party = capCounts(withoutDeckhands(aboard), room());
    const group = spawnGroup(party, 'player', landing.x, landing.z, 3, nextId, troopRng, beach, shaped?.beach);
    nextId += group.length;
    troops.push(...group);
    aboard = aboard.deckhand ? { deckhand: aboard.deckhand } : {};
    landing = { ...landing, done: true };
    events.push({ type: 'landed', x: landing.x, z: landing.z, count: group.length });
  }
  // Each ghost ship lands its boarders once, on the shore nearest it.
  if (siege && (setup.boarders ?? 0) > 0) {
    for (const g of ghosts) {
      if (g.sunk || boarded.includes(g.id) || Math.hypot(g.ship.x, g.ship.z) > ringAt(g.ship.x, g.ship.z) + 6) continue;
      boarded.push(g.id);
      const n = Math.min(room(), setup.boarders ?? 0);
      if (n === 0) continue;
      const d = Math.max(1e-6, Math.hypot(g.ship.x, g.ship.z));
      const spot = shaped ? landingSpot(shaped.beach, g.ship.x, g.ship.z, 0.95) : { x: (g.ship.x / d) * beach * 0.95, z: (g.ship.z / d) * beach * 0.95 };
      const { x, z } = spot;
      const group = spawnGroup(boarderCounts(setup.boarderMix, n), 'ghost', x, z, 2, nextId, troopRng, beach, shaped?.beach);
      nextId += group.length;
      troops.push(...group);
      events.push({ type: 'landed', x, z, count: group.length });
    }
  }
  // The dead raised by Dead Man's Call go back to their rest.
  for (const tr of troops) {
    if (tr.risenUntil !== undefined && !tr.dead && tick >= tr.risenUntil) {
      tr.dead = true;
      tr.hp = 0;
      events.push({ type: 'fallen', id: tr.id, troop: tr.type, side: tr.side, x: tr.x, z: tr.z });
    }
  }
  // The captain's own turn: the jolly boat, J, walking and his cutlass (captain.ts).
  let captain = state.captain;
  if (captain) {
    const ofCaptain = structures
      .filter((s) => s.type !== 'mine')
      .map((s) => ({ id: s.id, x: s.x, z: s.z, radius: s.type === 'keep' ? TROOPS.keepRadius : isBonus(s.type) ? 1.6 : 2.4, hp: s.hp, destroyed: s.destroyed, enemy: assault }));
    const turn = stepCaptain(captain, {
      tick,
      toggle: (input.flags & FLAG.captain) !== 0,
      strike: (input.flags & FLAG.strike) !== 0,
      walk: input.walk,
      siege,
      beach,
      ...(shaped ? { land: shaped.beach } : {}),
      gap: shaped ? shoreGap(shaped.hull, player.ship.x, player.ship.z) : Math.hypot(player.ship.x, player.ship.z) - shore,
      reach: shoreReach(state),
      wallRadius: state.wallRadius,
      gate,
      ship: { x: player.ship.x, z: player.ship.z, sunk: player.sunk },
      troops,
      structures: ofCaptain,
      // He walks round a siege's citadel as he does at sea (base-building 5.6).
      ...(state.setup.citadel ? { extraBlocks: citadelBlocks(), castle: true } : {}),
      nextId,
    });
    captain = turn.captain;
    nextId = turn.nextId;
    events.push(...turn.events);
    const byStructure = new Map(structures.map((s) => [s.id, s]));
    for (const s of ofCaptain) byStructure.get(s.id)!.hp = s.hp;
  }
  if (troops.length > 0) {
    const byStructure = new Map(structures.map((s) => [s.id, s]));
    const forTroops = structures
      .filter((s) => !s.destroyed && s.type !== 'mine')
      .map((s) => ({ id: s.id, x: s.x, z: s.z, radius: s.type === 'keep' ? TROOPS.keepRadius : isBonus(s.type) ? 1.6 : 2.4, hp: s.hp, maxHp: s.maxHp, destroyed: false, side: 'island' as TroopSide, ...(s.type === 'keep' ? { keep: true } : {}), repairable: !(s.type === 'keep' || isBonus(s.type)) }));
    events.push(...stepTroops({ tick, siege, beachRadius: beach, wallRadius: state.wallRadius, structures: forTroops, ...(shaped ? { land: shaped.beach } : {}), ...(state.setup.citadel ? { castle: true } : {}) }, troops, gate));
    for (const ts of forTroops) byStructure.get(ts.id)!.hp = ts.hp;
  }
  // Support boats: in formation behind the ship, then on station off the shore; grapeshot at troops only.
  boats.forEach((b, i) => {
    if (b.sunk) return;
    const p = player.ship;
    let tx: number;
    let tz: number;
    if (landing || (shaped ? shoreGap(shaped.hull, p.x, p.z) : Math.hypot(p.x, p.z) - shore) < 70) {
      const ref = landing ?? p;
      const spreadSide = (i % 2 === 0 ? 1 : -1) * (0.22 + 0.2 * Math.floor(i / 2));
      const a = Math.atan2(ref.x, ref.z) + spreadSide;
      const station = shaped ? farReach(shaped.hull, a) + TROOPS.boatStation : shore + TROOPS.boatStation;
      tx = Math.sin(a) * station;
      tz = Math.cos(a) * station;
    } else {
      const side = i % 2 === 0 ? 1 : -1;
      tx = p.x - Math.sin(p.heading) * 12 + Math.cos(p.heading) * side * 7;
      tz = p.z - Math.cos(p.heading) * 12 - Math.sin(p.heading) * side * 7;
    }
    b.ship = resolveCollisions(arena, stepShip(b.ship, boatSteer(b, tx, tz), TICK_SECONDS, SUPPORT_BOAT));
    b.cooldown = Math.max(0, b.cooldown - 1);
    if (b.cooldown > 0) return;
    const { pellets, damage, range, reloadSeconds } = TROOPS.grapeshot;
    const foes = troops.filter((t) => !t.dead && t.hp > 0 && hostileTroop('player', t.side, siege) && Math.hypot(t.x - b.ship.x, t.z - b.ship.z) <= range);
    if (foes.length === 0) return;
    foes.sort((u, v) => Math.hypot(u.x - b.ship.x, u.z - b.ship.z) - Math.hypot(v.x - b.ship.x, v.z - b.ship.z) || u.id - v.id);
    const aim = foes[0]!;
    const near = foes.filter((t) => Math.hypot(t.x - aim.x, t.z - aim.z) <= 3).slice(0, pellets);
    for (let k = 0; k < pellets; k++) {
      const t = near[k % near.length]!;
      t.hp = Math.max(0, t.hp - damage);
    }
    b.cooldown = secondsToTicks(reloadSeconds);
    events.push({ type: 'grapeshot', id: b.id, x: b.ship.x, z: b.ship.z, toX: aim.x, toZ: aim.z });
  });

  // Escorts sail a ring off the shore, each its own way round, so they never strand.
  const escortRing = shore + FLEET.escortRing;
  for (const e of escorts) {
    if (e.sunk) continue;
    const steer = ghostSteer({ ship: e.ship, orbit: e.orbit } as Combatant, shaped ? farReach(shaped.hull, Math.atan2(e.ship.x, e.ship.z)) + FLEET.escortRing : escortRing);
    e.ship = resolveCollisions(arena, stepShip(e.ship, steer, TICK_SECONDS, classStats(e.shipClass)));
  }

  // 1c. The kraken's tentacles rise, squeeze what stands and slap ships that come close.
  const tentacles: Array<Mutable<Tentacle>> = state.tentacles.map((t) => ({ ...t }));
  if (tentacles.length > 0) {
    const squeezable = structures
      .filter((s) => s.type !== 'mine' && !isBonus(s.type))
      .map((s) => ({ id: s.id, x: s.x, z: s.z, hp: s.hp, destroyed: s.destroyed, keep: s.type === 'keep' }));
    const slappable = [
      { id: player.id, x: player.ship.x, z: player.ship.z, hp: player.hp, sunk: player.sunk },
      ...escorts.map((e) => ({ id: e.id, x: e.ship.x, z: e.ship.z, hp: e.hp, sunk: e.sunk })),
      ...boats.map((b) => ({ id: b.id, x: b.ship.x, z: b.ship.z, hp: b.hp, sunk: b.sunk })),
    ];
    events.push(...stepTentacles(tick, setup.kraken?.level ?? 1, tentacles, squeezable, slappable));
    const byStructure = new Map(structures.map((s) => [s.id, s]));
    for (const s of squeezable) byStructure.get(s.id)!.hp = s.hp;
    player.hp = slappable[0]!.hp;
    escorts.forEach((e, i) => (e.hp = slappable[1 + i]!.hp));
    boats.forEach((b, i) => (b.hp = slappable[1 + escorts.length + i]!.hp));
  }

  // Who each side can hit, after movement. In an assault the island's ghosts fight for the island.
  const boatTargets = [...boats.filter((b) => !b.sunk).map(boatTarget), ...escorts.filter((e) => !e.sunk).map(escortTarget)];
  const troopTargets = (side: TroopSide) => troops.filter((t) => !t.dead && t.hp > 0 && t.side === side).map(troopTarget);
  for (const t of troops) if (!t.dead) visible.add(t.id);
  const living = player.sunk ? boatTargets : [shipTarget(player), ...boatTargets];
  const ghostTargets = ghosts.filter((g) => !g.sunk).map(shipTarget);
  const standing = structures.filter((s) => !s.destroyed && s.type !== 'mine').map(structureTarget);
  // Tentacles are flesh: living targets for the player and, in a siege, for the towers.
  const tentacleTargets: Target[] = tentacles
    .filter((t) => isUp(t, tick) && t.hp > 0)
    .map((t) => ({ id: t.id, cls: 'living', x: t.x, z: t.z, vx: 0, vz: 0, radius: KRAKEN.hitRadius, reach: 0 }));
  const monsters = new Set(tentacleTargets.map((t) => t.id));
  const hostileToPlayer = assault ? [...standing, ...ghostTargets] : [...ghostTargets, ...tentacleTargets];
  // Towers also fire at enemy troops ashore; nothing else aims at troops but other troops and boats.
  const hostileToIsland = assault ? [...living, ...troopTargets('player')] : [...ghostTargets, ...tentacleTargets, ...troopTargets('ghost')];
  const hostileToGhosts = assault ? living : [...living, ...standing];
  const targetsOf = (side: Side): readonly Target[] => (side === 'player' ? hostileToPlayer : side === 'island' ? hostileToIsland : hostileToGhosts);

  const shots: Shot[] = state.shots.slice();
  const fires: FireZone[] = state.fires.filter((f) => f.untilTick > tick);
  let barrelCooldown = Math.max(0, state.barrelCooldown - 1);
  let batsCooldown = Math.max(0, state.batsCooldown - 1);
  let mortarCooldown = Math.max(0, state.mortarCooldown - 1);
  let revealUntil = state.revealUntil;
  let abilityCooldown = Math.max(0, state.abilityCooldown - 1);
  let abilityUntil = state.abilityUntil;
  let wisp = state.wisp;
  let marked = state.marked;

  const launch = (shot: Omit<Shot, 'id'>) => {
    shots.push({ ...shot, id: nextId++ });
    if (shots.length > BATTLE.maxShots) shots.shift();
  };

  // 2. The player's weapons.
  player.reloadPort = Math.max(0, player.reloadPort - 1);
  player.reloadStarboard = Math.max(0, player.reloadStarboard - 1);
  // The guns answer only a manned helm; the captain's power only the captain himself, aboard.
  if (!player.sunk && manned) {
    const s = player.ship;
    const fx = Math.sin(s.heading);
    const fz = Math.cos(s.heading);
    const useSalt = (input.flags & FLAG.salt) !== 0 && loadout.salt > 0;
    const kind: ShotKind = useSalt ? 'salt' : 'ball';
    const damage = useSalt ? at(WEAPONS.salt.damage, loadout.salt) : at(WEAPONS.cannon.damage, loadout.cannon);
    const balls = Math.max(2, at(WEAPONS.cannon.balls, loadout.cannon) + FLEET.classes[loadout.shipClass ?? 'brig'].balls);
    const reload = reloadTicks(loadout);
    const candidates = targetsOf('player').filter((t) => t.cls !== 'ghost' || visible.has(t.id));
    // The locked target counts only while it stands and can be seen.
    const locked = input.target ? (candidates.find((t) => t.id === input.target) ?? null) : null;

    const broadside = (sign: 1 | -1) => {
      // Port is (cos h, −sin h); starboard is the opposite.
      const sx = Math.cos(s.heading) * sign;
      const sz = -Math.sin(s.heading) * sign;
      const covers = (t: Target, d: number) => {
        if (d > WEAPONS.cannon.range + t.reach) return false;
        if (d < 1e-6) return true;
        return ((t.x - s.x) * sx + (t.z - s.z) * sz) / d >= ARC_COS;
      };
      const target = locked && covers(locked, Math.hypot(locked.x - s.x, locked.z - s.z)) ? locked : nearest(candidates, s.x, s.z, covers);
      for (let i = 0; i < balls; i++) {
        const along = (i - (balls - 1) / 2) * WEAPONS.cannon.spacing;
        const fromX = s.x + fx * along + sx * 2;
        const fromZ = s.z + fz * along + sz * 2;
        const aim = target ? leadPoint(target, fromX, fromZ, WEAPONS.cannon.shotSpeed) : { x: fromX + sx * 30, z: fromZ + sz * 30 };
        const toX = aim.x + rng.range(-WEAPONS.cannon.spread, WEAPONS.cannon.spread);
        const toZ = aim.z + rng.range(-WEAPONS.cannon.spread, WEAPONS.cannon.spread);
        launch({
          kind,
          side: 'player',
          fromX,
          fromZ,
          toX,
          toZ,
          launchTick: tick,
          landTick: tick + flightTicks(Math.hypot(toX - fromX, toZ - fromZ), WEAPONS.cannon.shotSpeed),
          damage,
          splash: 0,
          level: useSalt ? loadout.salt : loadout.cannon,
          pierce: loadout.gunner === 'ghost',
        });
      }
      events.push({ type: 'fire', kind, side: 'player', x: s.x + sx * 2, z: s.z + sz * 2, sourceId: player.id, targetId: target?.id ?? null });
    };

    if (input.flags & FLAG.port && player.reloadPort === 0) {
      broadside(1);
      player.reloadPort = reload;
    }
    if (input.flags & FLAG.starboard && player.reloadStarboard === 0) {
      broadside(-1);
      player.reloadStarboard = reload;
    }
    if (input.flags & FLAG.barrel && loadout.barrel > 0 && barrelCooldown === 0) {
      const fromX = s.x - fx * 6;
      const fromZ = s.z - fz * 6;
      launch({
        kind: 'barrel',
        side: 'player',
        fromX,
        fromZ,
        toX: fromX - fx * WEAPONS.barrel.throwDistance + rng.range(-1, 1),
        toZ: fromZ - fz * WEAPONS.barrel.throwDistance + rng.range(-1, 1),
        launchTick: tick,
        landTick: tick + secondsToTicks(WEAPONS.barrel.flightSeconds),
        damage: at(WEAPONS.barrel.dps, loadout.barrel),
        splash: at(WEAPONS.barrel.radius, loadout.barrel),
        level: loadout.barrel,
        pierce: false,
      });
      barrelCooldown = secondsToTicks(WEAPONS.barrel.cooldownSeconds);
      events.push({ type: 'fire', kind: 'barrel', side: 'player', x: fromX, z: fromZ, sourceId: player.id, targetId: null });
    }
    if (input.flags & FLAG.bats && loadout.bats > 0 && batsCooldown === 0) {
      revealUntil = tick + secondsToTicks(at(WEAPONS.bats.revealSeconds, loadout.bats));
      batsCooldown = secondsToTicks(WEAPONS.bats.cooldownSeconds);
      events.push({ type: 'bats' });
    }
    // The Pumpkin Mortar: at the lock if it's in reach, else at the nearest structure in reach.
    if (input.flags & FLAG.mortar && loadout.mortar > 0 && mortarCooldown === 0) {
      const { minRange, range } = WEAPONS.mortar;
      const reachable = (t: Target) => {
        const d = Math.hypot(t.x - s.x, t.z - s.z);
        return d >= minRange && d <= range;
      };
      const target = locked && reachable(locked) ? locked : nearest(candidates, s.x, s.z, (t) => (t.cls === 'structure' || monsters.has(t.id)) && reachable(t));
      if (target) {
        const level = loadout.mortar;
        launch({
          kind: 'pumpkin',
          side: 'player',
          fromX: s.x,
          fromZ: s.z,
          toX: target.x + rng.range(-WEAPONS.mortar.spread, WEAPONS.mortar.spread),
          toZ: target.z + rng.range(-WEAPONS.mortar.spread, WEAPONS.mortar.spread),
          launchTick: tick,
          landTick: tick + secondsToTicks(WEAPONS.mortar.flightSeconds),
          damage: at(WEAPONS.mortar.damage, level),
          splash: at(WEAPONS.mortar.splash, level),
          level,
          pierce: false,
        });
        mortarCooldown = secondsToTicks(WEAPONS.mortar.cooldownSeconds);
        events.push({ type: 'fire', kind: 'pumpkin', side: 'player', x: s.x, z: s.z, sourceId: player.id, targetId: target.id });
      }
    }
    // The Harpoon Gun: one heavy bolt at the lock, or the nearest target in range, any direction.
    const harpoon = loadout.harpoon ?? 0;
    if (input.flags & FLAG.harpoon && harpoon > 0 && harpoonCooldown === 0) {
      const { range, shotSpeed } = WEAPONS.harpoon;
      const inRange = (t: Target) => Math.hypot(t.x - s.x, t.z - s.z) <= range + t.reach;
      const target = locked && inRange(locked) ? locked : nearest(candidates, s.x, s.z, (t) => inRange(t));
      if (target) {
        const aim = leadPoint(target, s.x, s.z, shotSpeed);
        launch({
          kind: 'harpoon',
          side: 'player',
          fromX: s.x + fx * 4,
          fromZ: s.z + fz * 4,
          toX: aim.x,
          toZ: aim.z,
          launchTick: tick,
          landTick: tick + flightTicks(Math.hypot(aim.x - s.x, aim.z - s.z), shotSpeed),
          damage: at(WEAPONS.harpoon.damage, harpoon),
          splash: 0,
          level: harpoon,
          pierce: false,
        });
        harpoonCooldown = secondsToTicks(WEAPONS.harpoon.cooldownSeconds);
        events.push({ type: 'fire', kind: 'harpoon', side: 'player', x: s.x, z: s.z, sourceId: player.id, targetId: target.id });
      }
    }
    // The Rocket Volley: a spread of rockets on the lock, or the nearest structure in range.
    const rocketLevel = loadout.rockets ?? 0;
    if (input.flags & FLAG.rockets && rocketLevel > 0 && rocketCooldown === 0) {
      const r = WEAPONS.rockets;
      const reachable = (t: Target) => {
        const d = Math.hypot(t.x - s.x, t.z - s.z);
        return d >= r.minRange && d <= r.range;
      };
      const target = locked && reachable(locked) ? locked : nearest(candidates, s.x, s.z, (t) => (t.cls === 'structure' || monsters.has(t.id)) && reachable(t));
      if (target) {
        for (let k = 0; k < r.rockets; k++) {
          launch({
            kind: 'rocket',
            side: 'player',
            fromX: s.x,
            fromZ: s.z,
            toX: target.x + rng.range(-r.spread, r.spread),
            toZ: target.z + rng.range(-r.spread, r.spread),
            launchTick: tick + k,
            landTick: tick + k + secondsToTicks(r.flightSeconds),
            damage: at(r.damage, rocketLevel),
            splash: r.splash,
            level: rocketLevel,
            pierce: false,
          });
        }
        rocketCooldown = secondsToTicks(r.cooldownSeconds);
        events.push({ type: 'fire', kind: 'rocket', side: 'player', x: s.x, z: s.z, sourceId: player.id, targetId: target.id });
      }
    }
    // The captain's power (X). It is spent only when it does something.
    const power = loadout.ability;
    if (input.flags & FLAG.ability && power && abilityCooldown === 0 && (captain === null || captain.place === 'aboard')) {
      let used = false;
      if (power === 'deadMansCall') {
        // Your own fallen rise once each: the party in an assault, the garrison in a siege.
        const mine: TroopSide = assault ? 'player' : 'island';
        const raised = troops.filter((t) => t.dead && t.side === mine && t.risenUntil === undefined && t.type !== 'deckhand' && t.type !== 'captain');
        for (const t of raised) {
          t.dead = false;
          t.hp = Math.max(1, Math.round(t.maxHp * ABILITIES.deadMansCall.hpShare));
          t.cooldown = 0;
          t.risenUntil = tick + secondsToTicks(ABILITIES.deadMansCall.seconds);
        }
        if (raised.length > 0) {
          used = true;
          abilityUntil = tick + secondsToTicks(ABILITIES.deadMansCall.seconds);
          events.push({ type: 'ability', ability: power, x: s.x, z: s.z, targetId: null, count: raised.length });
        }
      } else if (power === 'wisp') {
        // A false light out to sea, away from the island, where the enemy's guns will aim.
        const d = Math.max(1e-6, Math.hypot(s.x, s.z));
        wisp = { x: s.x + (s.x / d) * ABILITIES.wisp.distance, z: s.z + (s.z / d) * ABILITIES.wisp.distance };
        used = true;
        abilityUntil = tick + secondsToTicks(ABILITIES.wisp.seconds);
        events.push({ type: 'ability', ability: power, x: wisp.x, z: wisp.z, targetId: null, count: 1 });
      } else {
        const inRange = (t: Target) => Math.hypot(t.x - s.x, t.z - s.z) <= ABILITIES.blackSpot.range + t.reach;
        const target = locked && inRange(locked) ? locked : nearest(candidates, s.x, s.z, (t) => inRange(t));
        if (target) {
          marked = target.id;
          used = true;
          abilityUntil = tick + secondsToTicks(ABILITIES.blackSpot.seconds);
          events.push({ type: 'ability', ability: power, x: target.x, z: target.z, targetId: target.id, count: 1 });
        }
      }
      if (used) abilityCooldown = secondsToTicks(ABILITIES.cooldownSeconds);
    }
  }
  if (tick >= abilityUntil) {
    wisp = null;
    marked = 0;
  }

  // 2b. Escorts fire volleys at the nearest enemy structure or ghost ship they can see.
  {
    const prey = targetsOf('player').filter((t) => t.cls !== 'ghost' || visible.has(t.id));
    for (const e of escorts) {
      if (e.sunk) continue;
      e.cooldown = Math.max(0, e.cooldown - 1);
      if (e.cooldown > 0) continue;
      const s = e.ship;
      const target = nearest(prey, s.x, s.z, (t, d) => d <= WEAPONS.cannon.range + t.reach);
      if (!target) continue;
      const balls = Math.max(2, FLEET.escortBalls + FLEET.classes[e.shipClass].balls);
      for (let i = 0; i < balls; i++) {
        const aim = leadPoint(target, s.x, s.z, WEAPONS.cannon.shotSpeed);
        const toX = aim.x + rng.range(-WEAPONS.cannon.spread, WEAPONS.cannon.spread);
        const toZ = aim.z + rng.range(-WEAPONS.cannon.spread, WEAPONS.cannon.spread);
        launch({
          kind: 'ball',
          side: 'player',
          fromX: s.x,
          fromZ: s.z,
          toX,
          toZ,
          launchTick: tick,
          landTick: tick + flightTicks(Math.hypot(toX - s.x, toZ - s.z), WEAPONS.cannon.shotSpeed),
          damage: at(WEAPONS.cannon.damage, 1),
          splash: 0,
          level: 1,
          pierce: false,
        });
      }
      e.cooldown = secondsToTicks(FLEET.escortReloadSeconds);
      events.push({ type: 'fire', kind: 'ball', side: 'player', x: s.x, z: s.z, sourceId: e.id, targetId: target.id });
    }
  }

  // While the Will-o'-Wisp burns, enemy guns aim at its false light instead of the ship.
  const decoy: Target | null = wisp ? { id: DECOY_ID, cls: 'living', x: wisp.x, z: wisp.z, vx: 0, vz: 0, radius: BATTLE.shipHitRadius, reach: 0 } : null;
  const fooled = (list: readonly Target[]): readonly Target[] => (decoy ? list.map((t) => (t.id === player.id ? decoy : t)) : list);

  // 3. The island's defenses fire.
  const islandTargets = fooled(targetsOf('island'));
  const towerReload = setup.modifiers?.towerReload ?? 1;
  for (const st of structures) {
    if (st.destroyed || st.type === 'keep' || st.type === 'mine' || isBonus(st.type)) continue;
    st.cooldown = Math.max(0, st.cooldown - 1);
    if (st.cooldown > 0) continue;
    const type = st.type;
    const target = nearest(islandTargets, st.x, st.z, (t, d) => {
      if (type === 'boneCatapult') {
        if (d > DEFENSES.boneCatapult.range || d < DEFENSES.boneCatapult.minRange) return false;
      } else if (d > DEFENSES[type].range) {
        return false;
      }
      // Only Spirit Lanterns can aim at veiled ghosts.
      return t.cls !== 'ghost' || type === 'spiritLantern' || visible.has(t.id);
    });
    if (!target) continue;
    let toX: number;
    let toZ: number;
    let landTick: number;
    let kind: ShotKind;
    let splash = 0;
    let damage: number;
    if (type === 'boneCatapult') {
      toX = target.x + rng.range(-2, 2);
      toZ = target.z + rng.range(-2, 2);
      landTick = tick + secondsToTicks(DEFENSES.boneCatapult.flightSeconds);
      kind = 'stone';
      splash = DEFENSES.boneCatapult.splash;
      damage = at(DEFENSES.boneCatapult.damage, st.level);
    } else {
      const speed = DEFENSES[type].shotSpeed;
      const aim = leadPoint(target, st.x, st.z, speed);
      toX = aim.x + rng.range(-0.8, 0.8);
      toZ = aim.z + rng.range(-0.8, 0.8);
      landTick = tick + flightTicks(Math.hypot(toX - st.x, toZ - st.z), speed);
      kind = type === 'cannonTower' ? 'tower' : 'lantern';
      damage = at(DEFENSES[type].damage, st.level);
    }
    launch({ kind, side: 'island', fromX: st.x, fromZ: st.z, toX, toZ, launchTick: tick, landTick, damage, splash, level: st.level, pierce: false });
    st.cooldown = secondsToTicks((type === 'boneCatapult' ? DEFENSES.boneCatapult.reloadSeconds : DEFENSES[type].reloadSeconds) * towerReload);
    events.push({ type: 'fire', kind, side: 'island', x: st.x, z: st.z, sourceId: st.id, targetId: target.id });
  }

  // 4. Ghost ships fire: at structures and the ship in a siege, at the attacker in an assault.
  {
    const level = setup.fleet.level;
    const prey = fooled(targetsOf('ghost'));
    const ghostDamage = setup.modifiers?.ghostDamage ?? 1;
    for (const g of ghosts) {
      if (g.sunk) continue;
      g.cooldown = Math.max(0, g.cooldown - 1);
      if (g.cooldown > 0) continue;
      const target = nearest(prey, g.ship.x, g.ship.z, (_t, d) => d <= GHOSTS.range);
      if (!target) continue;
      const aim = leadPoint(target, g.ship.x, g.ship.z, GHOSTS.shotSpeed);
      const toX = aim.x + rng.range(-1, 1);
      const toZ = aim.z + rng.range(-1, 1);
      launch({
        kind: 'bolt',
        side: 'ghost',
        fromX: g.ship.x,
        fromZ: g.ship.z,
        toX,
        toZ,
        launchTick: tick,
        landTick: tick + flightTicks(Math.hypot(toX - g.ship.x, toZ - g.ship.z), GHOSTS.shotSpeed),
        damage: at(GHOSTS.damage, level) * ghostDamage,
        splash: 0,
        level,
        pierce: false,
      });
      g.cooldown = secondsToTicks(GHOSTS.reloadSeconds);
      events.push({ type: 'fire', kind: 'bolt', side: 'ghost', x: g.ship.x, z: g.ship.z, sourceId: g.id, targetId: target.id });
    }
  }

  // Damage goes to the working copies.
  const byId = new Map<number, Mutable<Structure> | Mutable<Combatant> | Mutable<Troop> | Mutable<SupportBoat> | Mutable<Escort>>();
  for (const st of structures) byId.set(st.id, st);
  byId.set(player.id, player);
  for (const g of ghosts) byId.set(g.id, g);
  for (const tr of troops) byId.set(tr.id, tr);
  for (const bt of boats) byId.set(bt.id, bt);
  for (const es of escorts) byId.set(es.id, es);
  for (const tn of tentacles) byId.set(tn.id, tn as unknown as Mutable<SupportBoat>);
  const hurt = (t: Target, kind: ShotKind, base: number, pierce: boolean, level: number) => {
    const entity = byId.get(t.id);
    if (!entity) return;
    // Guns are made for ships: a troop takes a share of a shot's damage. The Black Spot's mark takes more.
    const spot = marked !== 0 && t.id === marked ? ABILITIES.blackSpot.damage : 1;
    const amount = shotDamage(kind, base, t.cls, pierce) * ('side' in entity ? TROOPS.shotDamageShare : 1) * spot;
    if (amount <= 0) return;
    entity.hp = Math.max(0, entity.hp - amount);
    if (kind === 'salt' && t.cls === 'ghost' && 'slowedUntil' in entity) {
      entity.slowedUntil = Math.max(entity.slowedUntil, tick + secondsToTicks(at(WEAPONS.salt.slowSeconds, level)));
    }
  };

  // 5. Shots land.
  const flying: Shot[] = [];
  for (const shot of shots) {
    if (shot.landTick > tick) {
      flying.push(shot);
      continue;
    }
    if (shot.kind === 'barrel') {
      fires.push({
        id: nextId++,
        x: shot.toX,
        z: shot.toZ,
        radius: shot.splash,
        dps: shot.damage,
        untilTick: tick + secondsToTicks(WEAPONS.barrel.burnSeconds),
        side: shot.side,
      });
      events.push({ type: 'land', kind: 'barrel', x: shot.toX, z: shot.toZ, hitId: null, splash: shot.splash });
      continue;
    }
    const kind = shot.kind;
    // Rockets also scatter the enemy's troops ashore (never the player's own).
    const targets = kind === 'rocket' && shot.side === 'player' ? [...targetsOf('player'), ...troopTargets(assault ? 'island' : 'ghost')] : targetsOf(shot.side);
    let hitId: number | null = null;
    if (shot.splash > 0) {
      for (const t of targets) {
        if (Math.hypot(t.x - shot.toX, t.z - shot.toZ) <= shot.splash + t.radius) {
          hurt(t, kind, shot.damage, shot.pierce, shot.level);
          hitId ??= t.id;
        }
      }
    } else {
      const t = nearest(targets, shot.toX, shot.toZ, (target, d) => d <= target.radius);
      if (t) {
        hurt(t, kind, shot.damage, shot.pierce, shot.level);
        hitId = t.id;
      }
    }
    events.push({ type: 'land', kind, x: shot.toX, z: shot.toZ, hitId, splash: shot.splash });
  }

  // 6. Witchfire burns.
  for (const f of fires) {
    for (const t of targetsOf(f.side)) {
      if (Math.hypot(t.x - f.x, t.z - f.z) <= f.radius + t.radius * 0.5) hurt(t, 'fire', f.dps * TICK_SECONDS, false, 1);
    }
  }

  // 7. Mines go off under hostile ships.
  const mineVictims = assault ? living : ghostTargets;
  for (const m of structures) {
    if (m.destroyed || m.type !== 'mine') continue;
    if (!mineVictims.some((v) => Math.hypot(v.x - m.x, v.z - m.z) <= DEFENSES.mine.triggerRadius)) continue;
    for (const v of mineVictims) {
      if (Math.hypot(v.x - m.x, v.z - m.z) <= DEFENSES.mine.splash) hurt(v, 'mine', at(DEFENSES.mine.damage, m.level), false, m.level);
    }
    m.hp = 0;
    m.destroyed = true;
    events.push({ type: 'mine', id: m.id, x: m.x, z: m.z });
  }

  // 8. Destroyed structures; a powder store that falls blows up everything near it, which can
  // set off other powder stores in the same tick.
  for (let changed = true; changed; ) {
    changed = false;
    for (const st of structures) {
      if (st.destroyed || st.hp > 0) continue;
      st.destroyed = true;
      events.push({ type: 'destroyed', id: st.id, structure: st.type, x: st.x, z: st.z });
      if (st.type !== 'powder') continue;
      changed = true;
      events.push({ type: 'powder', id: st.id, x: st.x, z: st.z });
      const { blastRadius, blastDamage, shipDamage } = DEFENSES.powder;
      for (const other of structures) {
        if (other.destroyed || other.type === 'mine') continue;
        if (Math.hypot(other.x - st.x, other.z - st.z) <= blastRadius) other.hp = Math.max(0, other.hp - blastDamage);
      }
      if (!player.sunk && Math.hypot(player.ship.x - st.x, player.ship.z - st.z) <= blastRadius) player.hp = Math.max(0, player.hp - shipDamage);
    }
  }
  // Deckhands aboard patch the hull, never past its full strength.
  const hands = aboard.deckhand ?? 0;
  if (hands > 0 && !player.sunk && player.hp > 0) player.hp = Math.min(player.maxHp, player.hp + hands * TROOPS.deckhandShipRepair * TICK_SECONDS);
  for (const c of [player, ...ghosts]) {
    if (!c.sunk && c.hp <= 0) {
      c.sunk = true;
      c.ship = { ...c.ship, speed: 0, sail: 0, sailLevel: 0, rudder: 0 };
      events.push({ type: 'sunk', id: c.id, kind: c.kind, x: c.ship.x, z: c.ship.z });
    }
  }
  // The flagship went down this tick: her captain takes to the jolly boat for the nearest beach,
  // and in an assault the party still aboard rows ashore with him.
  if (captain && player.sunk && !state.player.sunk) {
    const wreck = player.ship;
    const before = captain.place;
    captain = abandonShip(captain, tick, wreck, beach, shaped?.beach);
    if (captain.place !== before) events.push({ type: 'captain', what: 'abandons', x: wreck.x, z: wreck.z });
    if (assault && !landing && troopTotal(withoutDeckhands(aboard)) > 0) {
      const p = shaped ? landingSpot(shaped.beach, wreck.x, wreck.z, 0.95) : landingPoint(wreck.x, wreck.z, beach);
      landing = { tick: tick + rowTicks(Math.hypot(p.x - wreck.x, p.z - wreck.z)), x: p.x, z: p.z, done: false, start: tick };
    }
  }
  for (const bt of [...boats, ...escorts]) {
    if (!bt.sunk && bt.hp <= 0) {
      bt.sunk = true;
      bt.ship = { ...bt.ship, speed: 0, sail: 0, sailLevel: 0, rudder: 0 };
      events.push({ type: 'sunk', id: bt.id, kind: 'boat', x: bt.ship.x, z: bt.ship.z });
    }
  }
  // Troops struck down by shots and grapeshot this tick.
  for (const tr of troops) {
    if (!tr.dead && tr.hp <= 0) {
      tr.dead = true;
      events.push({ type: 'fallen', id: tr.id, troop: tr.type, side: tr.side, x: tr.x, z: tr.z });
    }
  }
  // The captain fell: he stays down, and the crew takes the helm if she still floats.
  if (captain && captain.place === 'ashore') {
    const id = captain.id;
    const me = troops.find((t) => t.id === id && t.type === 'captain');
    if (!me || me.dead) {
      captain = { ...captain, place: 'fallen', hp: 0 };
      events.push({ type: 'captain', what: 'falls', x: me?.x ?? 0, z: me?.z ?? 0 });
    }
  }
  // Tentacles cut this tick sink back for good.
  for (const tn of tentacles) {
    if (!tn.cut && tn.hp <= 0 && tick >= tn.riseTick) {
      tn.cut = true;
      events.push({ type: 'cut', id: tn.id, x: tn.x, z: tn.z });
    }
  }

  const next: BattleState = {
    ...state,
    tick,
    rng: rng.state(),
    player,
    ghosts,
    structures,
    shots: flying,
    fires,
    barrelCooldown,
    batsCooldown,
    mortarCooldown,
    revealUntil,
    nextId,
    events,
    result: null,
    troops,
    aboard,
    landing,
    gate,
    boats,
    escorts,
    harpoonCooldown,
    rocketCooldown,
    boarded,
    troopRng: troopRng.state(),
    tentacles,
    abilityCooldown,
    abilityUntil,
    wisp,
    marked,
    captain,
  };

  // 9. Has the battle ended? Treasure vaults and powder stores don't count.
  let reason: BattleEndReason | null = null;
  if (ambush) {
    if (player.sunk) reason = 'sunk';
    else if (ghosts.every((g) => g.sunk)) reason = 'repelled';
    else if (tick >= state.limit) reason = 'dawn';
  } else if (assault) {
    if (structures.every((s) => s.type === 'mine' || isBonus(s.type) || s.destroyed)) reason = 'destroyed';
    // With a captain, a sunk ship ends the assault only once nobody of the attacking side fights on.
    else if (player.sunk && !(captain && attackersFightOn(captain, troops, landing, escorts))) reason = 'sunk';
    else if (tick >= state.limit) reason = 'time';
  } else if (structures.some((s) => s.type === 'keep' && s.destroyed)) {
    reason = 'overrun';
  } else if (ghosts.every((g) => g.sunk) && tentacles.every((t) => t.cut)) {
    reason = 'repelled';
  } else if (tick >= state.limit) {
    reason = 'dawn';
  }
  return reason ? finish(next, reason) : next;
}

/** Scores the island: destruction from 0 to 1 and stars from 0 to 3. */
export function scoreIsland(structures: readonly Structure[]): { destruction: number; keepDestroyed: boolean; stars: number } {
  let total = 0;
  let destroyed = 0;
  let keepDestroyed = false;
  for (const s of structures) {
    if (s.type === 'mine' || isBonus(s.type)) continue;
    const weight = s.type === 'keep' ? BATTLE.keepWeight : 1;
    total += weight;
    if (s.destroyed) {
      destroyed += weight;
      if (s.type === 'keep') keepDestroyed = true;
    }
  }
  const destruction = total > 0 ? destroyed / total : 0;
  const stars = (destruction >= 0.5 ? 1 : 0) + (keepDestroyed ? 1 : 0) + (destruction >= 1 ? 1 : 0);
  return { destruction, keepDestroyed, stars };
}

function finish(state: BattleState, reason: BattleEndReason): BattleState {
  const score = scoreIsland(state.structures);
  return {
    ...state,
    result: {
      reason,
      ticks: state.tick,
      destruction: score.destruction,
      keepDestroyed: score.keepDestroyed,
      stars: score.stars,
      shipSunk: state.player.sunk,
      ghostsSunk: state.ghosts.filter((g) => g.sunk).length,
      ghostsTotal: state.ghosts.length,
      hull: state.player.hp,
      maxHull: state.player.maxHp,
      lost: troopLosses(state),
      ...(state.tentacles.length > 0 ? { tentaclesCut: state.tentacles.filter((t) => t.cut).length, tentaclesTotal: state.tentacles.length } : {}),
    },
  };
}

/**
 * True while anyone of the attacking side still fights: the captain in the jolly boat or on his
 * feet, a troop of the party alive ashore, the party rowing in, or an escort afloat.
 */
export function attackersFightOn(captain: CaptainState, troops: readonly Troop[], landing: Landing | null, escorts: readonly Escort[]): boolean {
  if (captainFighting(captain)) return true;
  if (troops.some((t) => t.side === 'player' && t.type !== 'captain' && !t.dead && t.hp > 0)) return true;
  if (landing && !landing.done) return true;
  return escorts.some((e) => !e.sunk);
}

/** The captain's troops that died: the party's, and in a siege the garrison's (it is theirs). */
function troopLosses(state: BattleState): { ship: TroopCounts; island: TroopCounts } {
  const ship: TroopCounts = {};
  const island: TroopCounts = {};
  for (const t of state.troops) {
    // The captain is never lost crew.
    if (t.type === 'captain') continue;
    // A troop raised by Dead Man's Call is still one of the dead.
    if (!t.dead && t.risenUntil === undefined) continue;
    if (t.side === 'player') ship[t.type] = (ship[t.type] ?? 0) + 1;
    else if (t.side === 'island' && state.setup.mode === 'siege') island[t.type] = (island[t.type] ?? 0) + 1;
  }
  return { ship, island };
}

function sameInput(a: BattleInput, b: BattleInput): boolean {
  return a.rudder === b.rudder && a.sailLevel === b.sailLevel && a.flags === b.flags && (a.target ?? 0) === (b.target ?? 0) && (a.walk ?? 0) === (b.walk ?? 0);
}

/**
 * Records an input change for replay. Call it before stepping into `tick` with the input used
 * for that tick. Returns the input to compare against next time.
 */
export function recordInput(events: InputEvent[], last: BattleInput, tick: number, rawInput: BattleInput): BattleInput {
  const input = sanitizeBattleInput(rawInput);
  if (!sameInput(input, last)) events.push(input.walk ? [tick, input.rudder, input.sailLevel, input.flags, input.target, input.walk] : [tick, input.rudder, input.sailLevel, input.flags, input.target]);
  return input;
}

/** Turns untrusted input events into a clean list: well formed, clamped, sorted by tick and capped. */
export function sanitizeEvents(raw: unknown): InputEvent[] {
  if (!Array.isArray(raw)) return [];
  const limit = secondsToTicks(BATTLE.maxTimeLimitSeconds);
  const out: InputEvent[] = [];
  for (const entry of raw.slice(0, BATTLE.maxInputEvents)) {
    // Four numbers (no lock), five (with the locked target) or six (with the captain's walk code).
    if (!Array.isArray(entry) || entry.length < 4 || entry.length > 6) continue;
    const [tick, rudder, sailLevel, flags, target = 0, walk = 0] = entry as unknown[];
    if (typeof tick !== 'number' || typeof rudder !== 'number' || typeof sailLevel !== 'number' || typeof flags !== 'number' || typeof target !== 'number' || typeof walk !== 'number') continue;
    if (!Number.isFinite(tick)) continue;
    const input = sanitizeBattleInput({ rudder, sailLevel, flags, target, walk });
    out.push(input.walk ? [clamp(Math.round(tick), 1, limit), input.rudder, input.sailLevel, input.flags, input.target, input.walk] : [clamp(Math.round(tick), 1, limit), input.rudder, input.sailLevel, input.flags, input.target]);
  }
  // A stable sort keeps the original order of events on the same tick; the last one wins.
  return out.sort((a, b) => a[0] - b[0]);
}

/** Replays a battle from its setup and input events, to the end. */
export function runBattle(setup: BattleSetup, rawEvents: unknown): BattleState {
  const events = sanitizeEvents(rawEvents);
  let state = createBattle(setup);
  let input = DEFAULT_INPUT;
  let i = 0;
  while (!state.result) {
    const tick = state.tick + 1;
    while (i < events.length && events[i]![0] <= tick) {
      const e = events[i]!;
      input = { rudder: e[1], sailLevel: e[2], flags: e[3], target: e[4] ?? 0, walk: e[5] ?? 0 };
      i++;
    }
    state = stepBattle(state, input);
  }
  return state;
}
