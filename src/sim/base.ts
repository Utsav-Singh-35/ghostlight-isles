import { COSTS, ECONOMY, FLEET, LAND, LAYOUT, TROOPS, WORLD, type Cost } from './balance';
import { defenseSpot, fixSpots, homeGround, placementProblem } from './placement';
import { homeShape, isPlotId, landCounts } from './shape';
import { flagshipClass } from './fleet';
import { capsFor, describeCost, earn, spend } from './economy';
import { TOWER_TYPES, type DefenseLevel, type DefenseType, type PlacedDefense } from './layout';
import type { Crew, Profile, Weapons } from './profile';
import { LIVING_TROOPS, TROOP_NAMES, isLivingTroop, troopSpace, type LivingTroop, type TroopCounts } from './troops';

export type CommandResult = { readonly ok: true; readonly profile: Profile } | { readonly ok: false; readonly reason: string };
export type ShipPart = keyof Weapons;
export const SHIP_PARTS: readonly ShipPart[] = ['hull', 'cannon', 'salt', 'barrel', 'bats', 'mortar', 'harpoon', 'rockets', 'boats'];
export const DEFENSE_TYPES: readonly DefenseType[] = [...TOWER_TYPES, 'mine'];

export const DEFENSE_NAMES: Readonly<Record<DefenseType, string>> = {
  cannonTower: 'Cannon Tower',
  spiritLantern: 'Spirit Lantern',
  boneCatapult: 'Bone Catapult',
  mine: "Jack-o'-lantern Mine",
};

export const SHIP_PART_NAMES: Readonly<Record<ShipPart, string>> = {
  hull: 'Hull',
  cannon: 'Cannons',
  salt: 'Salt Shot',
  barrel: 'Witchfire Barrel',
  bats: 'Bat Swarm',
  mortar: 'Pumpkin Mortar',
  harpoon: 'Harpoon Gun',
  rockets: 'Rocket Volley',
  boats: 'Support boats',
};

const fail = (reason: string): CommandResult => ({ ok: false, reason });

/** Tower and mine spots at a home level, with the land Last Light owns (island-shapes). */
export function slotsFor(homeLevel: number, land?: readonly string[]): { towers: number; mines: number } {
  const i = Math.min(3, Math.max(1, Math.round(homeLevel))) - 1;
  const owned = landCounts(land);
  return {
    towers: LAYOUT.homeSlots[i]! + owned.headlands * LAND.headlandTowers + (owned.islet ? LAND.isletTowers : 0),
    mines: LAYOUT.homeMineSlots[i]! + (owned.islet ? LAND.isletMines : 0),
  };
}

/** Every defense without a spot fixed where it stands now (free-placement), before anything changes the spot limit. */
export function withFixedSpots(profile: Profile): Profile {
  const slots = slotsFor(profile.homeLevel, profile.land);
  return { ...profile, defenses: fixSpots(profile.defenses, WORLD.homeIslandRadius, slots.towers, slots.mines, homeShape(profile.land)) };
}

/** Where each of a captain's defenses stands on Last Light. */
export function homeSpots(profile: Pick<Profile, 'defenses' | 'homeLevel' | 'land'>): Array<{ readonly d: PlacedDefense; readonly x: number; readonly z: number }> {
  const slots = slotsFor(profile.homeLevel, profile.land);
  const shape = homeShape(profile.land);
  return profile.defenses.map((d) => ({ d, ...defenseSpot(d, WORLD.homeIslandRadius, slots.towers, slots.mines, shape) }));
}

/** Cost to bring a defense to `level` (level 1 is building it). */
export function defenseCost(type: DefenseType, level: number): Cost {
  return COSTS[type][Math.min(3, Math.max(1, level)) - 1]!;
}

/** Everything paid for a defense that has reached `level`. */
export function spentOn(type: DefenseType, level: number): Cost {
  let gold = 0;
  let ectoplasm = 0;
  for (let l = 1; l <= level; l++) {
    const c = defenseCost(type, l);
    gold += c.gold;
    ectoplasm += c.ectoplasm;
  }
  return { gold, ectoplasm };
}

/** Cost to raise a ship part to its next level, or null at the top. */
export function shipUpgradeCost(profile: Pick<Profile, 'weapons'>, part: ShipPart): Cost | null {
  // Captains saved before a part existed don't have it yet: level 0.
  const current = profile.weapons[part] ?? 0;
  if (current >= (part === 'boats' ? TROOPS.maxBoats : 3)) return null;
  return COSTS[part][current] ?? null;
}

/** Cost to raise Last Light to its next level, or null at the top. */
export function homeUpgradeCost(profile: Pick<Profile, 'homeLevel'>): Cost | null {
  return profile.homeLevel >= 3 ? null : ECONOMY.homeUpgrade[profile.homeLevel - 1]!;
}

const isMine = (type: DefenseType) => type === 'mine';
const sameSlot = (d: PlacedDefense, type: DefenseType, slot: number) => isMine(d.type) === isMine(type) && d.slot === slot;

function validType(type: unknown): type is DefenseType {
  return typeof type === 'string' && (DEFENSE_TYPES as readonly string[]).includes(type);
}

export function buildDefense(profile: Profile, type: unknown, slot: number): CommandResult {
  if (!validType(type)) return fail('That is not a defense you can build.');
  const slots = slotsFor(profile.homeLevel, profile.land);
  const limit = isMine(type) ? slots.mines : slots.towers;
  if (!Number.isInteger(slot) || slot < 0 || slot >= limit) return fail("That slot doesn't exist yet. Upgrade Last Light for more.");
  const unlock = COSTS.unlockLevel[type];
  if (profile.homeLevel < unlock) return fail(`${DEFENSE_NAMES[type]} needs Last Light at level ${unlock}.`);
  if (profile.defenses.some((d) => sameSlot(d, type, slot))) return fail('That slot is taken.');
  const cost = defenseCost(type, 1);
  const resources = spend(profile.resources, cost);
  if (!resources) return fail(`You need ${describeCost(cost)}.`);
  return { ok: true, profile: { ...profile, resources, defenses: [...profile.defenses, { type, level: 1, slot }] } };
}

export function upgradeDefense(profile: Profile, type: unknown, slot: number): CommandResult {
  if (!validType(type)) return fail('That is not a defense.');
  const index = profile.defenses.findIndex((d) => d.type === type && d.slot === slot);
  const d = profile.defenses[index];
  if (!d) return fail('There is nothing there to upgrade.');
  if (d.level >= 3) return fail('It is already at the highest level.');
  const cost = defenseCost(d.type, d.level + 1);
  const resources = spend(profile.resources, cost);
  if (!resources) return fail(`You need ${describeCost(cost)}.`);
  const defenses = profile.defenses.slice();
  defenses[index] = { ...d, level: (d.level + 1) as DefenseLevel };
  return { ok: true, profile: { ...profile, resources, defenses } };
}

export function removeDefense(profile: Profile, type: unknown, slot: number): CommandResult {
  if (!validType(type)) return fail('That is not a defense.');
  const d = profile.defenses.find((x) => x.type === type && x.slot === slot);
  if (!d) return fail('There is nothing there to remove.');
  const spent = spentOn(d.type, d.level);
  const refund = { gold: Math.floor(spent.gold * COSTS.refund), ectoplasm: Math.floor(spent.ectoplasm * COSTS.refund) };
  return {
    ok: true,
    profile: {
      ...profile,
      resources: earn(profile.resources, refund, capsFor(profile.homeLevel)),
      defenses: profile.defenses.filter((x) => x !== d),
    },
  };
}

export function upgradeHome(rawProfile: Profile): CommandResult {
  // More spots come with the new level: fix every defense where it stands first (free-placement).
  const profile = withFixedSpots(rawProfile);
  const cost = homeUpgradeCost(profile);
  if (!cost) return fail('Last Light is already at the highest level.');
  const resources = spend(profile.resources, cost);
  if (!resources) return fail(`You need ${describeCost(cost)}.`);
  return { ok: true, profile: { ...profile, resources, homeLevel: (profile.homeLevel + 1) as DefenseLevel } };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Builds a defense on a spot of Last Light (free-placement): the lowest free slot of its kind, checked, then paid for. */
export function placeDefense(rawProfile: Profile, type: unknown, x: unknown, z: unknown): CommandResult {
  if (!validType(type)) return fail('That is not a defense you can build.');
  const unlock = COSTS.unlockLevel[type];
  if (rawProfile.homeLevel < unlock) return fail(`${DEFENSE_NAMES[type]} needs Last Light at level ${unlock}.`);
  if (!finite(x) || !finite(z)) return fail('Pick a spot on the island.');
  const profile = withFixedSpots(rawProfile);
  const slots = slotsFor(profile.homeLevel, profile.land);
  const limit = isMine(type) ? slots.mines : slots.towers;
  const used = new Set(profile.defenses.filter((d) => isMine(d.type) === isMine(type)).map((d) => d.slot));
  let slot = 0;
  while (slot < limit && used.has(slot)) slot++;
  if (slot >= limit) return fail('Every spot is taken. Raise Last Light or buy land for more.');
  const others = homeSpots(profile).filter((s) => isMine(s.d.type) === isMine(type));
  const problem = placementProblem(type, x, z, homeGround(profile.land), others);
  if (problem) return fail(problem);
  const cost = defenseCost(type, 1);
  const resources = spend(profile.resources, cost);
  if (!resources) return fail(`You need ${describeCost(cost)}.`);
  return { ok: true, profile: { ...profile, resources, defenses: [...profile.defenses, { type, level: 1, slot, x, z }] } };
}

/** Moves a defense to another spot on Last Light, for free. Only its spot changes. */
export function moveDefense(rawProfile: Profile, type: unknown, slot: number, x: unknown, z: unknown): CommandResult {
  if (!validType(type)) return fail('That is not a defense.');
  const profile = withFixedSpots(rawProfile);
  const index = profile.defenses.findIndex((d) => d.type === type && d.slot === slot);
  const d = profile.defenses[index];
  if (!d) return fail('There is nothing there to move.');
  if (!finite(x) || !finite(z)) return fail('Pick a spot on the island.');
  const others = homeSpots(profile).filter((s) => s.d !== d && isMine(s.d.type) === isMine(type));
  const problem = placementProblem(type, x, z, homeGround(profile.land), others);
  if (problem) return fail(problem);
  const defenses = profile.defenses.slice();
  defenses[index] = { ...d, x, z };
  return { ok: true, profile: { ...profile, defenses } };
}

/** What a plot of land costs this captain now: headlands by how many are owned, the islet its own price. */
export function landCost(profile: Pick<Profile, 'land'>, plot: string): Cost {
  if (plot === 'islet') return LAND.isletCost;
  return LAND.headlandCost[Math.min(LAND.headlandCost.length - 1, landCounts(profile.land).headlands)]!;
}

/** Buys a plot of land for Last Light (island-shapes). Defenses are fixed where they stand first. */
export function buyLand(rawProfile: Profile, plot: unknown): CommandResult {
  if (!isPlotId(plot)) return fail('There is no such land.');
  if ((rawProfile.land ?? []).includes(plot)) return fail('You already own that land.');
  if (plot === 'islet' && rawProfile.homeLevel < LAND.isletLevel) return fail(`Lantern Islet needs Last Light at level ${LAND.isletLevel}.`);
  const profile = withFixedSpots(rawProfile);
  const cost = landCost(profile, plot);
  const resources = spend(profile.resources, cost);
  if (!resources) return fail(`You need ${describeCost(cost)}.`);
  return { ok: true, profile: { ...profile, resources, land: [...(profile.land ?? []), plot] } };
}

export function upgradeShip(profile: Profile, part: unknown): CommandResult {
  if (typeof part !== 'string' || !(SHIP_PARTS as readonly string[]).includes(part)) return fail('That is not part of the ship.');
  const p = part as ShipPart;
  const cost = shipUpgradeCost(profile, p);
  if (!cost) return fail(`${SHIP_PART_NAMES[p]} is already at the highest level.`);
  const resources = spend(profile.resources, cost);
  if (!resources) return fail(`You need ${describeCost(cost)}.`);
  return { ok: true, profile: { ...profile, resources, weapons: { ...profile.weapons, [p]: (profile.weapons[p] ?? 0) + 1 } } };
}

// ---- The Tavern: recruiting and posting troops ------------------------------------------

export type Post = 'ship' | 'island';

/** The captain's fighters (none for a captain saved before troops existed). */
export function crewOf(profile: Pick<Profile, 'troops'>): Crew {
  return profile.troops ?? { ship: {}, island: {} };
}

/** Room aboard (by hull level) and ashore (by home level). */
export function spaceFor(profile: Pick<Profile, 'weapons' | 'homeLevel' | 'fleet'>): { ship: number; island: number } {
  const hull = Math.min(3, Math.max(1, Math.round(profile.weapons.hull))) - 1;
  const home = Math.min(3, Math.max(1, Math.round(profile.homeLevel))) - 1;
  // A galleon carries more, a sloop less.
  return { ship: Math.max(2, TROOPS.shipSpace[hull]! + FLEET.classes[flagshipClass(profile)].space), island: TROOPS.islandSpace[home]! };
}

const validPost = (p: unknown): p is Post => p === 'ship' || p === 'island';

function withCount(counts: TroopCounts, type: LivingTroop, delta: number): TroopCounts {
  const n = (counts[type] ?? 0) + delta;
  const out: TroopCounts = { ...counts };
  if (n > 0) out[type] = n;
  else delete out[type];
  return out;
}

function roomLeft(profile: Profile, post: Post, crew: Crew): number {
  return spaceFor(profile)[post] - troopSpace(crew[post]);
}

export function recruitTroop(profile: Profile, type: unknown, post: unknown): CommandResult {
  if (!isLivingTroop(type)) return fail('Nobody of that kind drinks at this tavern.');
  if (!validPost(post)) return fail('Post them aboard or ashore.');
  const stats = TROOPS.types[type];
  if (profile.homeLevel < stats.minHome) return fail(`An ${TROOP_NAMES[type]} needs Last Light at level ${stats.minHome}.`);
  const crew = crewOf(profile);
  if (roomLeft(profile, post, crew) < stats.space) return fail(post === 'ship' ? 'There is no room aboard. A bigger hull holds more.' : 'There is no room ashore. Upgrade Last Light for more.');
  const resources = spend(profile.resources, stats.cost);
  if (!resources) return fail(`You need ${describeCost(stats.cost)}.`);
  return { ok: true, profile: { ...profile, resources, troops: { ...crew, [post]: withCount(crew[post], type, 1) } } };
}

export function moveTroop(profile: Profile, type: unknown, from: unknown): CommandResult {
  if (!isLivingTroop(type)) return fail('There is nobody like that in your crew.');
  if (!validPost(from)) return fail('Move them from aboard or ashore.');
  const to: Post = from === 'ship' ? 'island' : 'ship';
  const crew = crewOf(profile);
  if ((crew[from][type] ?? 0) < 1) return fail(`You have no ${TROOP_NAMES[type]} ${from === 'ship' ? 'aboard' : 'ashore'}.`);
  if (roomLeft(profile, to, crew) < TROOPS.types[type].space) return fail(to === 'ship' ? 'There is no room aboard.' : 'There is no room ashore.');
  return { ok: true, profile: { ...profile, troops: { [from]: withCount(crew[from], type, -1), [to]: withCount(crew[to], type, 1) } as unknown as Crew } };
}

export function dismissTroop(profile: Profile, type: unknown, from: unknown): CommandResult {
  if (!isLivingTroop(type)) return fail('There is nobody like that in your crew.');
  if (!validPost(from)) return fail('Dismiss them from aboard or ashore.');
  const crew = crewOf(profile);
  if ((crew[from][type] ?? 0) < 1) return fail(`You have no ${TROOP_NAMES[type]} ${from === 'ship' ? 'aboard' : 'ashore'}.`);
  return { ok: true, profile: { ...profile, troops: { ...crew, [from]: withCount(crew[from], type, -1) } } };
}

/** Every recruitable troop type, in Tavern order. */
export const TAVERN: readonly LivingTroop[] = LIVING_TROOPS;