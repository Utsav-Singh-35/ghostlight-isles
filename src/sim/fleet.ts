/** Ship classes and the captain's fleet: which ship is the flagship and which sail as escorts. */
import { FLEET, SHIP, type ShipStats } from './balance';
import { describeCost, spend } from './economy';
import type { Profile } from './profile';

export type ShipClass = keyof typeof FLEET.classes;
export const SHIP_CLASSES: readonly ShipClass[] = ['sloop', 'brig', 'galleon'];

export interface Fleet {
  readonly ships: readonly ShipClass[];
  /** Index of the flagship in `ships`. */
  readonly flagship: number;
  /** Indices of the ships that sail as escorts. */
  readonly escorts: readonly number[];
}

/** A captain saved before fleets sails one brig. */
export const STARTING_FLEET: Fleet = { ships: ['brig'], flagship: 0, escorts: [] };

export function isShipClass(c: unknown): c is ShipClass {
  return typeof c === 'string' && (SHIP_CLASSES as readonly string[]).includes(c);
}

/** The captain's fleet, cleaned: known classes only, a flagship that exists, distinct escorts that aren't it. */
export function fleetOf(profile: Pick<Profile, 'fleet'>): Fleet {
  const raw = profile.fleet;
  if (!raw || !Array.isArray(raw.ships)) return STARTING_FLEET;
  const ships = raw.ships.filter(isShipClass).slice(0, FLEET.maxShips);
  if (ships.length === 0) return STARTING_FLEET;
  const flagship = Number.isInteger(raw.flagship) && raw.flagship >= 0 && raw.flagship < ships.length ? raw.flagship : 0;
  const escorts: number[] = [];
  for (const e of Array.isArray(raw.escorts) ? raw.escorts : []) {
    if (Number.isInteger(e) && e >= 0 && e < ships.length && e !== flagship && !escorts.includes(e) && escorts.length < FLEET.maxEscorts) escorts.push(e);
  }
  return { ships, flagship, escorts };
}

/** The flagship's class. */
export function flagshipClass(profile: Pick<Profile, 'fleet'>): ShipClass {
  const f = fleetOf(profile);
  return f.ships[f.flagship]!;
}

/** The classes of the ships sailing as escorts. */
export function escortClasses(profile: Pick<Profile, 'fleet'>): ShipClass[] {
  const f = fleetOf(profile);
  return f.escorts.map((i) => f.ships[i]!);
}

/** Steering stats for a ship of this class. */
export function classStats(shipClass: ShipClass | undefined): ShipStats {
  const c = FLEET.classes[shipClass ?? 'brig'];
  if (c.speed === 1 && c.turn === 1) return SHIP;
  return { ...SHIP, maxSpeed: SHIP.maxSpeed * c.speed, accel: SHIP.accel * c.speed, maxTurnRate: SHIP.maxTurnRate * c.turn };
}

type Result = { readonly ok: true; readonly profile: Profile } | { readonly ok: false; readonly reason: string };
const fail = (reason: string): Result => ({ ok: false, reason });

export function buyShip(profile: Profile, shipClass: unknown): Result {
  if (!isShipClass(shipClass)) return fail('The shipwright builds sloops, brigs and galleons.');
  const fleet = fleetOf(profile);
  if (fleet.ships.length >= FLEET.maxShips) return fail(`Your harbour holds ${FLEET.maxShips} ships.`);
  const cost = FLEET.classes[shipClass].cost;
  const resources = spend(profile.resources, cost);
  if (!resources) return fail(`You need ${describeCost(cost)}.`);
  return { ok: true, profile: { ...profile, resources, fleet: { ...fleet, ships: [...fleet.ships, shipClass] } } };
}

export function setFlagship(profile: Profile, index: unknown): Result {
  const fleet = fleetOf(profile);
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= fleet.ships.length) return fail('You have no such ship.');
  if (index === fleet.flagship) return fail('That ship is already your flagship.');
  return { ok: true, profile: { ...profile, fleet: { ...fleet, flagship: index, escorts: fleet.escorts.filter((e) => e !== index) } } };
}

/** Sets whether a ship sails as an escort (`sail` true) or stays in port. */
export function setEscort(profile: Profile, index: unknown, sail: unknown): Result {
  const fleet = fleetOf(profile);
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= fleet.ships.length) return fail('You have no such ship.');
  if (index === fleet.flagship) return fail('Your flagship always sails.');
  const sailing = fleet.escorts.includes(index);
  if (sail === true) {
    if (sailing) return fail('That ship already sails with you.');
    if (fleet.escorts.length >= FLEET.maxEscorts) return fail(`At most ${FLEET.maxEscorts} escorts can sail with you.`);
    return { ok: true, profile: { ...profile, fleet: { ...fleet, escorts: [...fleet.escorts, index] } } };
  }
  if (sail === false) {
    if (!sailing) return fail('That ship is already in port.');
    return { ok: true, profile: { ...profile, fleet: { ...fleet, escorts: fleet.escorts.filter((e) => e !== index) } } };
  }
  return fail('Say whether the ship sails or stays.');
}
