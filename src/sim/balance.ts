/**
 * Every gameplay number lives here. Change balance in this file only, and
 * update Documents/game-design.md in the same change.
 */

/** Simulation ticks per second. */
export const TICK_RATE = 30;
/** Length of one simulation tick, in seconds. */
export const TICK_SECONDS = 1 / TICK_RATE;
/** The simulation clamps every step to at most this many seconds. */
export const MAX_STEP_SECONDS = 0.1;

export const SHIP = {
  /** Top speed at full sail, metres per second (about 27 knots). */
  maxSpeed: 14,
  /** Fastest speed gain, metres per second, per second. */
  accel: 2.2,
  /** Fastest speed loss, metres per second, per second. */
  decel: 3,
  /** How fast the sails unfurl or furl, in deployment per second. */
  sailRate: 0.6,
  /** Highest sail setting: 0 Furled, 1 Half sail, 2 Full sail. */
  maxSailLevel: 2,
  /** Fastest turn with the rudder hard over, radians per second. */
  maxTurnRate: 0.5,
  /** Share of the turn rate available when the ship is at rest. */
  minSteerage: 0.3,
  /** Speed at which steering reaches full strength, metres per second. */
  steerageSpeed: 6,
  /** How fast the rudder swings, in rudder units per second. */
  rudderRate: 2.5,
  /** Share of top speed lost with the rudder hard over. */
  turnDrag: 0.25,
  /** Collision radius of the hull, metres. */
  radius: 4,
} as const;

export const WORLD = {
  /** Default world seed text; hashed with hashSeed(). */
  defaultSeed: 'ghostlight-2026',
  /** Radius of the sea, metres. */
  radius: 1100,
  /** Number of islands, including the home island. */
  islandCount: 14,
  /** Name of the player's home island. */
  homeName: 'Last Light',
  /** Shore radius of the home island, metres. */
  homeIslandRadius: 55,
  /** Smallest and largest shore radius of a haunted island, metres. Each fort level uses a band inside this (FORTS.islandRadius). */
  minIslandRadius: 26,
  maxIslandRadius: 66,
  /** Least open water between the shores of two islands, metres. */
  islandGap: 70,
  /** Least distance from any shore to the edge of the world, metres. */
  edgeMargin: 140,
  /** Collision circle = shore radius × this, so ships can nose into the shallows. */
  collisionScale: 0.9,
  /** A glancing hit on a shore or the world's edge keeps at most this share of top speed. */
  shoreSlide: 0.4,
  /** How far beyond the home island's shore the ship starts, metres. */
  spawnOffset: 30,
  /** The first haunted island sits this far from the centre, metres... */
  firstIslandMinDistance: 220,
  firstIslandMaxDistance: 280,
  /** ...and within this angle of the starting heading, radians (20°). */
  firstIslandMaxAngle: (20 * Math.PI) / 180,
  /** Attempts the generator makes to place islands before giving up. */
  placementAttempts: 5000,
} as const;

/** A ship's handling. The player's ship uses SHIP; ghost ships use GHOST_SHIP. */
export interface ShipStats {
  readonly maxSpeed: number;
  readonly accel: number;
  readonly decel: number;
  readonly sailRate: number;
  readonly maxSailLevel: number;
  readonly maxTurnRate: number;
  readonly minSteerage: number;
  readonly steerageSpeed: number;
  readonly rudderRate: number;
  readonly turnDrag: number;
  readonly radius: number;
}

export const GHOST_SHIP: ShipStats = {
  maxSpeed: 8.5,
  accel: 3,
  decel: 3,
  sailRate: 1,
  maxSailLevel: 2,
  maxTurnRate: 0.65,
  minSteerage: 0.5,
  steerageSpeed: 4,
  rudderRate: 3,
  turnDrag: 0.1,
  radius: 4,
};

/** A support boat: small, quick and nimble, so it keeps up with the ship and holds its station. */
export const SUPPORT_BOAT: ShipStats = {
  maxSpeed: 15,
  accel: 5,
  decel: 5,
  sailRate: 1.5,
  maxSailLevel: 2,
  maxTurnRate: 1.2,
  minSteerage: 0.6,
  steerageSpeed: 3,
  rudderRate: 4,
  turnDrag: 0.1,
  radius: 2.2,
};

// ---- Battles ----------------------------------------------------------------------------

export const BATTLE = {
  /** Radius of the battle arena around the island, metres. */
  arenaRadius: 240,
  /** Default length of a battle, seconds. */
  timeLimitSeconds: 150,
  /** Shortest and longest time limit a setup may ask for, seconds. */
  minTimeLimitSeconds: 5,
  maxTimeLimitSeconds: 300,
  /** Most input events a battle accepts. */
  maxInputEvents: 6000,
  /** In an assault the player starts this far from the island, metres. */
  playerSpawnDistance: 150,
  /** On a shaped island, ships start at least this far beyond its far reach, metres. */
  spawnClearance: 30,
  /** In a siege the player starts this far outside the island's collision circle, metres. */
  siegeSpawnMargin: 24,
  /** Hit circles, metres. */
  shipHitRadius: 4.5,
  structureHitRadius: 3.4,
  /** The player's stern lantern reveals ghosts this close, metres. */
  lanternRevealRadius: 20,
  /** A Navigator widens that, metres. */
  navigatorRevealRadius: { none: 20, living: 30, ghost: 45 },
  /** Hidden mines are drawn only this close to the player, metres, unless revealed. */
  mineSightRadius: 18,
  /** The keep counts this many times an ordinary structure toward destruction. */
  keepWeight: 3,
  /**
   * Broadsides reach the keep, a tall light at the island's heart, this much further than other
   * targets, metres. Without it a ship had to scrape the shore of a big island to hit the keep.
   */
  keepReach: 22,
  /** Broadsides auto-aim inside this angle either side of the beam, radians (55°). */
  firingArc: (55 * Math.PI) / 180,
  /** Safety cap on shots in flight. */
  maxShots: 400,
  /** The player's ship starts each battle at half sail with this speed, m/s. */
  startSpeed: 6,
} as const;

/** Weapon numbers; arrays are indexed by level − 1. */
export const WEAPONS = {
  // Range must reach an island's centre from its shore: 0.9 × 66 m + 4 m ≤ 64 m (see the reach property).
  cannon: { balls: [3, 4, 5], damage: [14, 17, 21], range: 64, reloadSeconds: 2.0, shotSpeed: 70, spread: 1.6, spacing: 2.0 },
  salt: { damage: [12, 15, 18], slowSeconds: [2.5, 3, 3.5] },
  barrel: { cooldownSeconds: 9, throwDistance: 16, flightSeconds: 0.7, radius: [9, 11, 13], dps: [14, 19, 25], burnSeconds: 6 },
  bats: { cooldownSeconds: 25, revealSeconds: [6, 8, 10] },
  /** The Pumpkin Mortar lobs a burning pumpkin where its target stands; it doesn't lead. */
  mortar: { cooldownSeconds: 8, minRange: 15, range: 100, flightSeconds: 1.6, damage: [45, 60, 80], splash: [6, 7, 8], spread: 1.2 },
  /** The Harpoon Gun: one heavy bolt at a target in any direction. */
  harpoon: { cooldownSeconds: 6, range: 95, shotSpeed: 95, damage: [40, 55, 75] },
  /** The Rocket Volley: a spread of small rockets on an area, troops included. */
  rockets: { cooldownSeconds: 12, minRange: 25, range: 85, rockets: 6, flightSeconds: 1.1, damage: [10, 14, 18], splash: 3, spread: 5 },
  /** Reload time multipliers from the Gunner. */
  gunnerReload: { none: 1, living: 0.8, ghost: 0.65 },
} as const;

export const DEFENSES = {
  // Towers slightly outrange a ship's broadside, so a ship can't shell them from safety.
  cannonTower: { hp: [120, 165, 215], damage: [6, 9, 13], range: 70, reloadSeconds: 2.4, shotSpeed: 60 },
  spiritLantern: { hp: [90, 125, 165], damage: [9, 12, 16], range: 60, reloadSeconds: 1.6, shotSpeed: 45 },
  boneCatapult: { hp: [150, 195, 245], damage: [22, 28, 36], range: 96, minRange: 14, reloadSeconds: 4.6, flightSeconds: 2.2, splash: 7 },
  mine: { damage: [30, 40, 52], triggerRadius: 7, splash: 9 },
  keep: { hp: [260, 340, 440] },
  /** Bonus targets on haunted forts. They fire nothing and don't count toward destruction. */
  vault: { hp: [90, 130, 180] },
  /** A powder store explodes when destroyed, hurting every structure and the ship within the blast. */
  powder: { hp: [50, 50, 50], blastRadius: 16, blastDamage: 90, shipDamage: 54 },
} as const;

export const GHOSTS = {
  /** Indexed by fleet level − 1. */
  hp: [55, 75, 95, 120, 150],
  damage: [7, 9, 11, 13, 15],
  // From their ring, ghosts must reach the keep at the island's centre (see the reach property).
  range: 66,
  reloadSeconds: 2.4,
  shotSpeed: 42,
  /** Ghosts circle this far outside the island's collision circle, metres. */
  orbitMargin: 8,
  /** A haunted island's own ghosts hunt an attacker who comes within this far outside their ring, metres. */
  guardReach: 70,
  /** Hunting ghosts close to this distance from the attacker, then circle it, metres. Inside a Navigator's lantern light. */
  huntDistance: 24,
  /** Ghosts appear this far from the island, metres. */
  spawnRadius: 215,
  /** Salt Shot slows a ghost to this share of its top speed. */
  slowFactor: 0.5,
  maxFleet: 8,
  maxLevel: 5,
} as const;

export type ShotKind = 'ball' | 'salt' | 'tower' | 'lantern' | 'stone' | 'bolt' | 'fire' | 'mine' | 'pumpkin' | 'harpoon' | 'rocket';
export type TargetClass = 'living' | 'ghost' | 'structure';

/** Damage multiplier for each kind of shot against each kind of target. */
export const DAMAGE_VS: Readonly<Record<ShotKind, Readonly<Record<TargetClass, number>>>> = {
  ball: { living: 1, ghost: 0.5, structure: 1 },
  salt: { living: 0.4, ghost: 1, structure: 0.4 },
  tower: { living: 1, ghost: 0.5, structure: 0 },
  lantern: { living: 0.4, ghost: 1, structure: 0 },
  stone: { living: 0.8, ghost: 0.8, structure: 0 },
  bolt: { living: 1, ghost: 0, structure: 1 },
  fire: { living: 1, ghost: 1, structure: 1 },
  mine: { living: 1, ghost: 1, structure: 0 },
  // A burning pumpkin is a siege weapon: full damage to stone, less to ships that can dodge it.
  pumpkin: { living: 0.8, ghost: 0.6, structure: 1 },
  // A harpoon bolt is a precise, heavy hit; rockets are a spread that ghosts mostly shrug off.
  harpoon: { living: 1, ghost: 0.75, structure: 1 },
  rocket: { living: 1, ghost: 0.5, structure: 1 },
};

// ---- Progress -------------------------------------------------------------------------

export interface Cost {
  readonly gold: number;
  readonly ectoplasm: number;
}

export const ECONOMY = {
  start: { gold: 600, cursedGold: 0, ectoplasm: 30 },
  /** Storage by home level − 1. Gold and cursed gold share the gold cap. */
  goldCap: [3000, 7000, 15000],
  ectoplasmCap: [300, 700, 1500],
  /** Cost to raise the home island to level 2, then to level 3. */
  homeUpgrade: [
    { gold: 1500, ectoplasm: 0 },
    { gold: 4000, ectoplasm: 120 },
  ],
  /** Gold each captured island pays per minute. */
  tributePerMinute: 12,
  maxReports: 20,
  /** Hull health by hull level − 1. */
  hull: [160, 210, 270],
  /** A new captain carries every ship weapon at level 1 for this many battles. */
  trialBattles: 3,
  nameMinLength: 2,
  nameMaxLength: 20,
} as const;

/** Building costs: level 1 is the cost to build, levels 2 and 3 the cost to upgrade. */
export const COSTS = {
  cannonTower: [{ gold: 200, ectoplasm: 0 }, { gold: 450, ectoplasm: 0 }, { gold: 900, ectoplasm: 0 }],
  spiritLantern: [{ gold: 150, ectoplasm: 20 }, { gold: 350, ectoplasm: 40 }, { gold: 700, ectoplasm: 90 }],
  boneCatapult: [{ gold: 450, ectoplasm: 0 }, { gold: 900, ectoplasm: 0 }, { gold: 1700, ectoplasm: 0 }],
  mine: [{ gold: 100, ectoplasm: 0 }, { gold: 220, ectoplasm: 0 }, { gold: 450, ectoplasm: 0 }],
  /** Ship upgrades: cost to reach level 1 (unlock), 2 and 3. Null where a ship starts with that level. */
  cannon: [null, { gold: 600, ectoplasm: 0 }, { gold: 1500, ectoplasm: 0 }],
  salt: [null, { gold: 300, ectoplasm: 30 }, { gold: 900, ectoplasm: 80 }],
  barrel: [{ gold: 400, ectoplasm: 0 }, { gold: 800, ectoplasm: 0 }, { gold: 1600, ectoplasm: 0 }],
  bats: [{ gold: 0, ectoplasm: 60 }, { gold: 0, ectoplasm: 120 }, { gold: 0, ectoplasm: 240 }],
  mortar: [{ gold: 500, ectoplasm: 20 }, { gold: 1000, ectoplasm: 40 }, { gold: 2000, ectoplasm: 80 }],
  harpoon: [{ gold: 550, ectoplasm: 0 }, { gold: 1100, ectoplasm: 30 }, { gold: 2200, ectoplasm: 70 }],
  rockets: [{ gold: 650, ectoplasm: 10 }, { gold: 1300, ectoplasm: 40 }, { gold: 2500, ectoplasm: 90 }],
  /** Support boats: the first and the second. */
  boats: [{ gold: 450, ectoplasm: 0 }, { gold: 900, ectoplasm: 20 }],
  hull: [null, { gold: 700, ectoplasm: 0 }, { gold: 1800, ectoplasm: 60 }],
  /** Removing a defense returns this share of everything spent on it. */
  refund: 0.5,
  /** Lowest home level that can build each defense. */
  unlockLevel: { cannonTower: 1, spiritLantern: 1, boneCatapult: 2, mine: 1 },
} as const;

/**
 * Haunted forts by fort level − 1 (levels 1 to 5). Islands further from Last Light have higher
 * levels: bigger islands, more and stronger towers, mines, ghost ships and a longer dawn clock.
 */
export const FORTS = {
  levels: 5,
  /** The level is 1 + floor((distance / levelReach)² × 5), metres. Squaring spreads levels by area. */
  levelReach: 900,
  /** Shore radius band of an island at each level, metres. */
  islandRadius: [
    [26, 34],
    [32, 42],
    [38, 50],
    [46, 58],
    [54, 66],
  ],
  towers: [3, 4, 5, 6, 7],
  slots: [5, 6, 7, 8, 9],
  mines: [0, 1, 2, 3, 3],
  /** Lowest and highest tower level at each fort level. */
  towerLevels: [
    [1, 1],
    [1, 2],
    [2, 2],
    [2, 3],
    [2, 3],
  ],
  keepLevel: [1, 1, 2, 3, 3],
  /** Chance that a tower after the first is a Bone Catapult; the rest split between Cannon Towers and Spirit Lanterns. */
  catapultShare: [0, 0.15, 0.25, 0.3, 0.3],
  /** Ghost ships that rise from the island to hunt the attacker. */
  ghosts: [
    { count: 0, level: 1 },
    { count: 1, level: 1 },
    { count: 2, level: 1 },
    { count: 2, level: 2 },
    { count: 3, level: 2 },
  ],
  /** The fort must fall before dawn, seconds. */
  timeLimitSeconds: [150, 165, 180, 195, 225],
  /** Bonus targets: treasure vaults pay `vaultGold` each when destroyed; powder stores blow up their neighbours. */
  vaults: [1, 1, 1, 2, 2],
  powderStores: [0, 1, 1, 2, 2],
  vaultGold: [80, 120, 180, 260, 360],
} as const;

export const REWARDS = {
  /** Capturing a fort, by its fort level − 1. */
  captureGold: [300, 450, 650, 900, 1200],
  captureEctoplasm: [10, 18, 28, 40, 55],
  /** A capture also pays this much gold per level of every tower destroyed. */
  towerBounty: 15,
  /** A capture pays up to this share of its base gold more, by the share of the dawn clock left. */
  speedBonus: 0.5,
  /** A capture pays this much gold for each of the island's own ghost ships sunk (plus ghostShipEctoplasm). */
  islandGhostGold: 15,
  /** A raid takes at most this share of the defender's storage, scaled by destruction. */
  raidShare: 0.3,
  infamyPerStar: 10,
  infamyPerCapture: 25,
  infamyPerGhostShip: 5,
  /** An island raided by a player can't be raided again for this long. */
  raidProtectionHours: 4,
  /** Loot from each ghost ship sunk. */
  ghostShipCursedGold: 40,
  ghostShipEctoplasm: 8,
  /** Rival captains' storage refills to this share of their cap. */
  rivalFill: 0.6,
} as const;

/** The captain on foot: in battle (a troop of type `captain`) and on the player's islands at sea. */
export const CAPTAIN = {
  hp: 420,
  /** Walking speed ashore, metres per second. */
  speed: 5.2,
  /** One cutlass strike: damage to each enemy troop in the arc, and to one structure or the gate. */
  strikeDamage: 34,
  structureDamage: 14,
  /** How far the cutlass reaches (metres, to a troop's body or a structure's edge) and how wide it sweeps (radians). */
  reach: 2.6,
  arc: 2.1,
  strikeSeconds: 0.55,
  /** The jolly boat takes at least this long, and longer from farther out at this speed (m/s). */
  rowSeconds: 3,
  rowSpeed: 9,
  /** He can row back to the ship from this close to the beach's edge, metres. */
  shoreBand: 7,
  /** How many walking directions an input can name. */
  walkDirections: 64,
  /** At sea: how far off an island's shore the ship can put him ashore, and the ground kept clear round its centre. */
  seaLandReach: 30,
  keepRadius: 4.5,
  /** On Last Light he keeps this far from each tower's centre: a tower's footprint in battle. */
  towerClear: 2.4,
} as const;
/**
 * Troops: the landing party aboard, the garrison ashore and a fort's ghost troops. Health, damage
 * per hit, reach (metres to the target's edge), seconds between hits, walking speed (m/s), space
 * taken, and the price at the Tavern. Ghost troops can't be recruited. The captain is listed for
 * code that reads any troop's stats; he is never recruited or counted.
 */
export const TROOPS = {
  types: {
    captain: { hp: CAPTAIN.hp, damage: CAPTAIN.strikeDamage, range: CAPTAIN.reach, cooldownSeconds: CAPTAIN.strikeSeconds, speed: CAPTAIN.speed, space: 0, cost: { gold: 0, ectoplasm: 0 }, minHome: 9 },
    deckhand: { hp: 40, damage: 0, range: 1.6, cooldownSeconds: 1, speed: 3.0, space: 1, cost: { gold: 40, ectoplasm: 0 }, minHome: 1 },
    buccaneer: { hp: 70, damage: 12, range: 1.6, cooldownSeconds: 1, speed: 3.4, space: 1, cost: { gold: 50, ectoplasm: 0 }, minHome: 1 },
    shieldbearer: { hp: 220, damage: 6, range: 1.8, cooldownSeconds: 1, speed: 2.4, space: 3, cost: { gold: 120, ectoplasm: 0 }, minHome: 1 },
    archer: { hp: 35, damage: 9, range: 14, cooldownSeconds: 1.2, speed: 3.0, space: 1, cost: { gold: 70, ectoplasm: 0 }, minHome: 1 },
    powderMonkey: { hp: 30, damage: 120, range: 1.4, cooldownSeconds: 1, speed: 4.6, space: 1, cost: { gold: 90, ectoplasm: 0 }, minHome: 1 },
    brute: { hp: 480, damage: 30, range: 2.2, cooldownSeconds: 2, speed: 1.9, space: 5, cost: { gold: 300, ectoplasm: 15 }, minHome: 2 },
    surgeon: { hp: 50, damage: 0, range: 6, cooldownSeconds: 1, speed: 3.0, space: 2, cost: { gold: 110, ectoplasm: 0 }, minHome: 1 },
    rattler: { hp: 50, damage: 10, range: 1.6, cooldownSeconds: 1, speed: 3.0, space: 1, cost: { gold: 0, ectoplasm: 0 }, minHome: 9 },
    grabber: { hp: 90, damage: 7, range: 1.6, cooldownSeconds: 1, speed: 2.6, space: 1, cost: { gold: 0, ectoplasm: 0 }, minHome: 9 },
    wraithArcher: { hp: 30, damage: 8, range: 12, cooldownSeconds: 1.3, speed: 3.2, space: 1, cost: { gold: 0, ectoplasm: 0 }, minHome: 9 },
    bosun: { hp: 400, damage: 28, range: 2.2, cooldownSeconds: 2, speed: 2.0, space: 3, cost: { gold: 0, ectoplasm: 0 }, minHome: 9 },
    /** Fast, and goes first for ranged troops and Surgeons in sight. */
    hound: { hp: 40, damage: 9, range: 1.4, cooldownSeconds: 0.8, speed: 5.0, space: 1, cost: { gold: 0, ectoplasm: 0 }, minHome: 9 },
    /** Her wail hurts and slows every enemy troop within TROOPS.wailRadius of her. */
    banshee: { hp: 70, damage: 7, range: 3.5, cooldownSeconds: 2.2, speed: 2.4, space: 1, cost: { gold: 0, ectoplasm: 0 }, minHome: 9 },
  },
  /** Space aboard by hull level, and ashore by home level. */
  shipSpace: [8, 12, 16],
  islandSpace: [6, 10, 14],
  /** A new captain's crew. */
  start: { ship: { buccaneer: 3, archer: 1 }, island: { buccaneer: 2, deckhand: 1 } },
  /** The party can row ashore from this far off the shore, metres; farther with a support boat. */
  landReach: 25,
  boatLandReach: 60,
  rowSeconds: 3,
  /** Each Deckhand aboard repairs the hull this much per second; ashore, a tower this much. */
  deckhandShipRepair: 1.2,
  deckhandTowerRepair: 1.5,
  /** A Surgeon heals this much per second. */
  surgeonHeal: 10,
  /** Enemy troops within this of a Shieldbearer must fight it. */
  tauntRadius: 8,
  /** Defenders leave their posts for enemies within this of the post. */
  sight: 22,
  /** A Powder Monkey's blast: damage to the gate, to troops around it, and its radius. */
  powderGateDamage: 400,
  powderTroopDamage: 40,
  powderSplash: 3,
  /** An Anchor Brute's and a Headless Bosun's swing hits enemy troops this far round the target. */
  heavySplash: 2,
  /** A Drowned Grabber slows what it hits to this share of its speed, for this long. */
  grabSlow: 0.6,
  grabSeconds: 2,
  /** Shots from towers and ghost ships deal this share of their damage to a troop: guns are made for ships. */
  shotDamageShare: 0.5,
  /** Troops keep this far apart, and towers hit a troop within this of where a shot lands. */
  spacing: 0.9,
  hitRadius: 1.0,
  /** The keep's edge, for troops attacking it, metres from the centre. */
  keepRadius: 4,
  /** How far inland the beach reaches: troops stay within this share of the island's radius. */
  beach: 0.86,
  /** The gate: health by fort level, and how far either side of it a troop may pass once it falls. */
  gateHp: [250, 350, 450, 560, 700],
  gateHalfWidth: 1.8,
  /** A fort's ghost troops by fort level − 1. */
  fortGarrison: [
    { rattler: 3 },
    { rattler: 4, grabber: 1, hound: 1 },
    { rattler: 4, grabber: 2, wraithArcher: 2, hound: 2 },
    { rattler: 5, grabber: 2, wraithArcher: 3, bosun: 1, hound: 2, banshee: 1 },
    { rattler: 6, grabber: 3, wraithArcher: 3, bosun: 2, hound: 3, banshee: 2 },
  ],
  /** A Wailing Banshee's wail hurts and slows every enemy troop this close to her, metres. */
  wailRadius: 4,
  /** The kinds a siege's boarders come in, taken in turn, by the ghost fleet's level − 1. */
  boarderMix: [['rattler'], ['rattler', 'hound'], ['rattler', 'hound', 'banshee'], ['rattler', 'hound', 'banshee'], ['rattler', 'hound', 'banshee', 'hound']],
  /** Ghost boarders each ghost ship lands in a siege, by fleet level − 1. */
  boarders: [1, 2, 2, 3, 3],
  /** At most this many troops in one battle. */
  maxTroops: 48,
  /** Support boats: how many a ship can have (prices in COSTS.boats), their health and grapeshot. */
  maxBoats: 2,
  boatHp: 70,
  boatStation: 12,
  grapeshot: { pellets: 4, damage: 6, range: 30, reloadSeconds: 1.5 },
} as const;

/** Ship classes and the fleet: a captain's flagship and the escorts that sail with it. */
export const FLEET = {
  classes: {
    sloop: { name: 'Sloop', hull: 0.75, speed: 1.18, turn: 1.3, balls: -1, space: -3, escortHp: 110, scale: 0.8, cost: { gold: 800, ectoplasm: 0 } },
    brig: { name: 'Brig', hull: 1, speed: 1, turn: 1, balls: 0, space: 0, escortHp: 150, scale: 1, cost: { gold: 1200, ectoplasm: 0 } },
    galleon: { name: 'Galleon', hull: 1.45, speed: 0.82, turn: 0.75, balls: 2, space: 6, escortHp: 230, scale: 1.3, cost: { gold: 2600, ectoplasm: 80 } },
  },
  /** Most ships a captain can own, and most that sail as escorts. */
  maxShips: 4,
  maxEscorts: 2,
  /** Escorts circle this far off the shore, and fire a volley this often. */
  escortRing: 22,
  escortReloadSeconds: 2.6,
  /** An escort's broadside: its class's shots on top of this, at level-1 cannon damage. */
  escortBalls: 3,
} as const;

export const ACCOUNTS = {
  /** Usernames: this many letters, digits or underscores, starting with a letter. */
  usernameMinLength: 3,
  usernameMaxLength: 16,
  passwordMinLength: 8,
  /** Long enough for passphrases; capped so hashing a huge body can't tie up the server. */
  passwordMaxLength: 72,
  /** PBKDF2-SHA256 rounds for new password hashes (OWASP's advice in 2023). */
  passwordIterations: 600_000,
  /** How long a login lasts. */
  tokenDays: 30,
  /** This many failed logins within the window locks the username for the lockout. */
  maxLoginFailures: 5,
  loginWindowMinutes: 15,
  lockoutMinutes: 15,
} as const;

export const BLOOD_MOON = {
  /** A Blood Moon rises every period and stays red for its duration, for every player at once. */
  periodSeconds: 840,
  durationSeconds: 360,
  /** A player may summon their own Blood Moon this often. */
  summonCooldownSeconds: 120,
  /** The warning before the fleet reaches Last Light: under the shared moon, and after a summon (long enough to read the bargains). */
  warningSeconds: 20,
  summonWarningSeconds: 15,
  /** Ghost fleet size: this many ships, plus one per this much cursed gold held. */
  baseFleet: 2,
  cursedGoldPerExtraShip: 150,
  /**
   * After a ghost raid the fleet leaves the island alone this long, unless summoned. At least the
   * moon's 6 minutes, so one Blood Moon brings one siege; at most the 8 minutes between moons, so a
   * siege never swallows the next Blood Moon.
   */
  restMinutes: 6,
  /** Cleansing cursed gold at the chapel takes this long. */
  cleanseSeconds: 600,
} as const;

export const CREW = {
  /** A crew member who dies returns as a ghost for this many battles. */
  ghostBattles: 3,
  /** Keeping a ghost crew member for another round of battles. */
  keepGhostCost: { gold: 0, ectoplasm: 40 },
  /** Hiring a new living crew member. */
  hireCost: { gold: 150, ectoplasm: 0 },
} as const;

export const LOCKER = {
  /** Time to solve the escape puzzle, seconds. */
  puzzleSeconds: 90,
  ferrymanCost: { gold: 0, ectoplasm: 30 },
  /** Failing to escape costs this share of your gold. */
  goldLostOnFailure: 0.2,
} as const;

export const PUZZLE = {
  size: 5,
  totems: 3,
  decoys: 4,
  minPath: 9,
  minTurns: 3,
  /** Attempts the generator makes before falling back to a simple layout. */
  attempts: 400,
} as const;

/** Where towers and mines stand. */
export const LAYOUT = {
  /** Tower slots sit on a ring at this share of the island's radius. */
  slotRing: 0.6,
  /** A fort's treasure vaults and powder stores sit on this ring, between the tower slots. */
  treasureRing: 0.47,
  /** Mines float this far outside the island's collision circle, metres. */
  mineMargin: 10,
  /** Tower and mine slots on the home island, by home level. */
  homeSlots: [6, 9, 12],
  homeMineSlots: [3, 4, 5],
} as const;

/**
 * Island shapes (island-shapes spec): an island is its old circle (the main hill) plus extra hills,
 * each given in shares of the island's radius. Lumps, rim lobes, a long spine or a twin islet.
 */
export const SHAPES = {
  /** At most this many hills besides the main one. */
  maxHills: 8,
  /** No hill reaches farther than this many radii from the keep. */
  maxReach: 2.5,
  /** Open water each island keeps between its land and its neighbours' share of the gap, metres. */
  clearance: 15,
  /** Land stays this far inside the edge of the sea, metres. */
  edgeRoom: 40,
  /** How likely each style is, in order: round with lumps, lobed, long, twin. */
  styleWeights: [0.22, 0.3, 0.2, 0.28],
  lump: { count: [1, 2], at: [0.8, 0.92], r: [0.2, 0.3], h: [0.5, 0.8] },
  lobe: { count: [2, 4], at: [0.7, 0.95], r: [0.28, 0.45], h: [0.55, 0.95] },
  long: { at: [0.55, 0.7], r: [0.5, 0.6], h: [0.7, 1.0] },
  /** A twin: an islet this far out, joined by a causeway of low sand hills `causewayStep` apart. */
  twin: { at: [1.45, 1.7], r: [0.42, 0.58], h: [0.75, 1.05], causewayR: 0.17, causewayStep: 0.22, causewayStart: 0.97, sand: 0.12 },
} as const;

/** Land Last Light can buy (island-shapes): four headlands and Lantern Islet with its causeway, in shares of its radius. */
export const LAND = {
  plots: [
    { id: 'eastPoint', name: 'East Point', hills: [{ x: 0.893, z: 0.325, r: 0.42, h: 0.7 }] },
    { id: 'barracksPoint', name: 'Barracks Point', hills: [{ x: 0.672, z: -0.672, r: 0.42, h: 0.75 }] },
    { id: 'westPoint', name: 'West Point', hills: [{ x: -0.946, z: -0.083, r: 0.42, h: 0.7 }] },
    { id: 'wreckersPoint', name: "Wreckers' Point", hills: [{ x: -0.611, z: 0.728, r: 0.4, h: 0.65 }] },
    {
      id: 'islet',
      name: 'Lantern Islet',
      hills: [
        { x: 0, z: -0.98, r: 0.17, h: 0.12 },
        { x: 0, z: -1.22, r: 0.17, h: 0.12 },
        { x: 0, z: -1.46, r: 0.17, h: 0.12 },
        { x: 0, z: -1.88, r: 0.46, h: 0.85 },
      ],
    },
  ],
  /** Each headland costs more than the last: the price by how many you already own. */
  headlandCost: [
    { gold: 300, ectoplasm: 0 },
    { gold: 700, ectoplasm: 0 },
    { gold: 1200, ectoplasm: 10 },
    { gold: 1800, ectoplasm: 30 },
  ],
  isletCost: { gold: 2200, ectoplasm: 60 },
  /** Lantern Islet needs Last Light at this level. */
  isletLevel: 2,
  /** Spots each plot adds to the limits by home level. */
  headlandTowers: 1,
  isletTowers: 2,
  isletMines: 1,
  /** Last Light's farthest reach with every plot, in shares of its radius: Lantern Islet's far shore. */
  homeReach: 2.34,
} as const;

/** Things on Last Light a tower may not stand on, metres from the keep. The renderer draws them here too. */
export const HOME_LANDMARKS = [
  // walkRadius: how close the captain may walk to its centre; 0 means he may walk on it (the dock).
  { name: 'barracks', x: 14, z: -10, radius: 6.5, walkRadius: 6 },
  { name: 'dock', x: 0, z: 47, radius: 5, walkRadius: 0 },
] as const;

/**
 * Last Light's citadel round the lighthouse (base-building 5), from home level 2: corner towers,
 * curtain walls and a gatehouse facing the dock, built from vinish.dev's castle pieces at `scale`
 * of their real size. Metres from the keep: the east and west walls stand `halfWidth` out, the
 * north and south ones `halfDepth`. The captain keeps `wallClear` from each wall's line, `gateClear`
 * from the gatehouse's and `towerClear` from each corner tower, checked at circles `blockSpacing` apart.
 */
export const CITADEL = {
  minHomeLevel: 2,
  halfWidth: 6.8,
  halfDepth: 5.0,
  scale: 0.36,
  wallClear: 1.0,
  towerClear: 1.9,
  gateClear: 1.5,
  blockSpacing: 0.8,
  /** In sieges (Dec 4): troops keep out of the walls' box widened by this, which covers the corner towers... */
  troopMargin: 1.6,
  /** ...head for its corners this far further out to walk round it... */
  cornerOut: 0.6,
  /** ...and Last Light's garrison starts in a ring this far from the keep, clear of the box's corners. */
  garrisonRing: 12,
} as const;
/** Where defenses may be placed on Last Light (free-placement spec). Metres. */
export const PLACEMENT = {
  /** Towers stand at least this far inside the beach's edge... */
  coastMargin: 3,
  /** ...this far from the keep's centre (12 m since Dec 4, so no tower stands in Last Light's citadel)... */
  keepClear: 12,
  /** ...and this far from each other. */
  towerSpacing: 6,
  /** Mines float between these distances outside the hull line, and this far apart. */
  mineMin: 4,
  mineMax: 30,
  mineSpacing: 6,
  /** A spot farther than this from the keep is ignored in a battle setup. */
  maxSpot: 400,
  /** The placement marker's footprint. */
  footprint: 2.4,
} as const;
/**
 * The demo for guest accounts only (guest-demo spec): every new guest starts with this built-up
 * Last Light and fleet, and only demo guests raid the demo islands. Captains who sign up start fresh.
 */
export const DEMO = {
  /** The demo base: Last Light at this level with every plot of land. */
  homeLevel: 3,
  /** Towers of each kind on it (16 of its 18 tower spots); this share of them is level 3 and the rest level 2. */
  towers: { cannonTower: 6, spiritLantern: 5, boneCatapult: 5 },
  topShare: 0.6,
  /** Mines (5 of its 6 mine spots), and their level. */
  mines: 5,
  mineLevel: 2,
  /** Spots the demo base leaves free, so a demo guest can still place defenses. */
  freeTowerSpots: 2,
  freeMineSpots: 1,
  resources: { gold: 4000, cursedGold: 0, ectoplasm: 300 },
  /** The demo fleet: each ship part's level, the ships, and the crew aboard (20 of a galleon's 22 places) and ashore (13 of 14). */
  weapons: { hull: 3, cannon: 3, salt: 3, barrel: 2, bats: 2, mortar: 2, harpoon: 2, rockets: 2, boats: 2 },
  fleet: { ships: ['galleon', 'brig', 'sloop'], flagship: 0, escorts: [1, 2] },
  troops: {
    ship: { buccaneer: 4, shieldbearer: 1, archer: 3, powderMonkey: 2, brute: 1, surgeon: 1, deckhand: 1 },
    island: { buccaneer: 3, archer: 2, shieldbearer: 1, brute: 1 },
  },
  /** Spreading defenses over an island: tower candidates on a grid this many metres apart; mine candidates along this many rays, these many metres off the hull line. */
  grid: 3,
  mineRays: 60,
  mineGaps: [8, 13, 18],
  /** Big bases run by the game, from easiest to hardest: a lobed island, a long one and a twin. `seed` is hashed for the coastline and the layout. Garrisons of 16, 22 and 28 (Dec 4: the owner found guest raids had too few defenders); with the demo galleon's 13 aboard, the biggest battle holds 41 of `TROOPS.maxTroops`. */
  islands: [
    { id: 'demo-thorne', name: 'Rhea Thorne', seed: 'demo-thorne-41', towers: { cannonTower: 5, spiritLantern: 4, boneCatapult: 3 }, topShare: 0.25, mines: 4, mineLevel: 1, garrison: { buccaneer: 8, archer: 5, shieldbearer: 2, surgeon: 1 }, infamy: 260 },
    { id: 'demo-wake', name: 'Silas Wake', seed: 'demo-wake-19', towers: { cannonTower: 6, spiritLantern: 4, boneCatapult: 5 }, topShare: 0.5, mines: 5, mineLevel: 2, garrison: { buccaneer: 9, archer: 6, shieldbearer: 3, brute: 2, surgeon: 2 }, infamy: 420 },
    { id: 'demo-harrow', name: 'Bess Harrow', seed: 'demo-harrow-49', towers: { cannonTower: 7, spiritLantern: 5, boneCatapult: 6 }, topShare: 0.8, mines: 6, mineLevel: 3, garrison: { buccaneer: 11, archer: 8, shieldbearer: 4, brute: 3, surgeon: 2 }, infamy: 640 },
  ],
} as const;

// ---- Sea events, the kraken, visitors, captain's powers, costumes and bounties ----------

/** Captain's powers: one is chosen at Last Light and used once per cooldown in battle with X. */
export const ABILITIES = {
  cooldownSeconds: 40,
  /** Dead Man's Call: your fallen troops rise as ghosts at this share of their health, for this long. */
  deadMansCall: { seconds: 12, hpShare: 0.6 },
  /** Will-o'-Wisp: towers and ghost ships aim at a decoy this far out to sea from the ship, for this long. */
  wisp: { seconds: 7, distance: 30 },
  /** Black Spot: the locked (or nearest) enemy within range takes this much more damage, for this long. */
  blackSpot: { seconds: 10, damage: 2, range: 110 },
} as const;

/** Blood Moon bargains: chosen when the fleet is sighted, for that Blood Moon only. */
export const BARGAINS = {
  /** Double loot from the fleet, but ghost shots hit twice as hard. */
  plunder: { ghostDamage: 2, loot: 2 },
  /** Your towers reload faster, for a share of your gold paid now. */
  gunpowder: { towerReload: 0.65, goldShare: 0.1 },
  /** The fleet passes Last Light by; your next capture or raid starts with this share of the hull. */
  veil: { cursedBattles: 1, startHull: 0.7 },
} as const;

/** The kraken rises off Last Light on a shared clock, on some windows only. */
export const KRAKEN = {
  periodSeconds: 660,
  durationSeconds: 150,
  /** Shifted from the Blood Moon's clock so the two rarely meet. */
  offsetSeconds: 300,
  /** Share of windows in which it rises (the same for every player). */
  chance: 0.7,
  /** By kraken level − 1: tentacles in all, health each, squeeze damage per second, slap damage. */
  tentacles: [4, 5, 6, 7, 8],
  hp: [90, 120, 150, 185, 220],
  squeezeDps: [5, 7, 9, 11, 13],
  slapDamage: [10, 13, 16, 19, 22],
  slapRange: 16,
  slapSeconds: 3,
  /** The first tentacle rises this long after the battle starts; the next one this often after. */
  firstRiseSeconds: 3,
  riseEverySeconds: 7,
  hitRadius: 2.6,
  timeLimitSeconds: 180,
  reward: { gold: [250, 350, 450, 600, 800], ectoplasm: [30, 40, 50, 65, 80] },
} as const;

/** The open sea: drifting fog banks, flares, Mary Celeste drifters, fog ambushes and buried treasure. */
export const SEA = {
  /** Drifters and fog ambushes change every window, seconds. */
  windowSeconds: 300,
  fogBanks: 6,
  fogRadius: [70, 120],
  fogDistance: [300, 880],
  /** Fog banks drift round Last Light at this many metres per second. */
  fogDrift: [1.5, 3.5],
  /** Share of fog banks that hide a ghost ambush in each window, and how deep in it springs. */
  ambushChance: 0.5,
  ambushDepth: 0.6,
  /** A flare (F at sea) lights the sea this far for this long. */
  flare: { cooldownSeconds: 20, seconds: 8, radius: 260 },
  /** Drifters and treasure marks show through the fog this close without a flare, metres. */
  sight: 120,
  drifters: 3,
  /** Drifters circle slowly on a loop this big, metres, at driftSpeed m/s, well clear of islands. */
  driftSpeed: 1.2,
  driftLoop: 40,
  driftClearance: 90,
  driftDistance: [260, 900],
  boardReach: 24,
  /** What a drifter holds: loot, a treasure map or a ghost crew. Shares add to 1. */
  driftOdds: { loot: 0.5, map: 0.25, trap: 0.25 },
  driftGold: [80, 220],
  driftEctoplasm: [6, 18],
  /** An ambush at sea: a reef this big, ghost ships by the sea's fort level − 1, and a time limit. */
  reefRadius: 16,
  ambushGhosts: [2, 2, 2, 3, 3],
  ambushLevel: [1, 1, 2, 2, 3],
  ambushSeconds: 120,
  /** In an ambush the ship starts this far from the reef or island, metres. */
  ambushSpawn: 80,
  /** Gold for sinking every ghost of an ambush, on top of each wreck's loot. */
  ambushBounty: 60,
  /** Treasure maps: most held, chance of one from a capture, a raid with stars, and digging reach. */
  maxMaps: 3,
  mapFromCapture: 0.4,
  mapFromRaid: 0.25,
  digReach: 30,
  /** Guardians and the chest, by the island's fort level − 1. */
  guardians: [1, 1, 2, 2, 3],
  guardianLevel: [1, 1, 2, 2, 3],
  chestGold: [250, 350, 480, 650, 900],
  chestEctoplasm: [15, 20, 30, 40, 55],
} as const;

/** Trick or Treat: rival captains call at Last Light with a demand. */
export const VISITS = {
  everyMinutes: 6,
  /** Share of windows with a caller. */
  chance: 0.6,
  /** They ask this share of your gold, within these bounds. */
  demandShare: 0.08,
  minDemand: 60,
  maxDemand: 400,
  /** A treat earns infamy and sometimes a treasure map. */
  treatInfamy: 3,
  treatMapChance: 0.3,
  /** Refusing brings a trick: a small ghost raid. Beating it pays this many times the demand. */
  trickGhosts: 2,
  trickBoarders: 1,
  trickBounty: 1.5,
  trickSeconds: 120,
} as const;

/** Bounties: three a day, from this pool, each paid once. */
export const BOUNTIES = {
  perDay: 3,
  pool: [
    { id: 'ghostShips', stat: 'ghostShipsSunk', goal: 5, text: 'Sink 5 ghost ships', gold: 200, ectoplasm: 20 },
    { id: 'capture', stat: 'captures', goal: 1, text: 'Capture a fort', gold: 250, ectoplasm: 15 },
    { id: 'raid', stat: 'raidsWon', goal: 1, text: 'Win a raid', gold: 200, ectoplasm: 10 },
    { id: 'siege', stat: 'ghostRaidsRepelled', goal: 1, text: 'Hold Last Light against the ghost fleet', gold: 200, ectoplasm: 25 },
    { id: 'drifters', stat: 'driftersBoarded', goal: 2, text: 'Board 2 drifting ships', gold: 150, ectoplasm: 15 },
    { id: 'treasure', stat: 'treasuresDug', goal: 1, text: 'Dig up buried treasure', gold: 200, ectoplasm: 20 },
    { id: 'ambush', stat: 'ambushesWon', goal: 1, text: 'Beat a ghost ambush in the fog', gold: 180, ectoplasm: 20 },
    { id: 'kraken', stat: 'krakenSlain', goal: 1, text: 'Drive off the kraken', gold: 300, ectoplasm: 30 },
    { id: 'visits', stat: 'visitsAnswered', goal: 2, text: 'Answer 2 trick-or-treaters', gold: 120, ectoplasm: 10 },
  ],
} as const;

/**
 * Ship costumes: looks only, never stats. Each option is free, or unlocked once a count in the
 * captain's stats reaches `count`. Colours live in src/render/palette.ts.
 */
export const COSTUMES = {
  sail: [
    { id: 'canvas', name: 'Canvas' },
    { id: 'black', name: 'Black sails' },
    { id: 'patched', name: 'Patched sails', stat: 'captures', count: 1 },
    { id: 'skull', name: 'Skull and bones', stat: 'raidsWon', count: 1 },
    { id: 'batwing', name: 'Bat-wing sails', stat: 'ghostShipsSunk', count: 5 },
    { id: 'ink', name: 'Kraken-ink sails', stat: 'krakenSlain', count: 1 },
  ],
  figurehead: [
    { id: 'none', name: 'None' },
    { id: 'skull', name: 'Skull' },
    { id: 'raven', name: 'Raven', stat: 'captures', count: 3 },
    { id: 'pumpkin', name: 'Jack-o-lantern', stat: 'visitsAnswered', count: 1 },
    { id: 'maiden', name: 'Drowned maiden', stat: 'treasuresDug', count: 1 },
    { id: 'kraken', name: 'Kraken', stat: 'krakenSlain', count: 1 },
  ],
  paint: [
    { id: 'oak', name: 'Oak' },
    { id: 'tar', name: 'Tar black' },
    { id: 'bone', name: 'Bone white', stat: 'ghostRaidsRepelled', count: 1 },
    { id: 'moss', name: 'Drowned moss', stat: 'driftersBoarded', count: 1 },
    { id: 'gilded', name: 'Gilded', stat: 'bountiesClaimed', count: 3 },
  ],
  lantern: [
    { id: 'amber', name: 'Amber' },
    { id: 'candle', name: 'Candlelight' },
    { id: 'pumpkin', name: 'Pumpkin orange', stat: 'treasuresDug', count: 1 },
    { id: 'witch', name: 'Witch violet', stat: 'ghostShipsSunk', count: 10 },
  ],
} as const;
