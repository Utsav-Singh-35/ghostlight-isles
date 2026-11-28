# Design Document: fleet

## Data
- `Profile.fleet?: { ships: ShipClass[]; flagship: number; escorts: number[] }`. Missing means `{ ships: ['brig'], flagship: 0, escorts: [] }`.
- `Weapons.harpoon?` and `Weapons.rockets?`, 0 to 3; missing means 0.
- `Loadout.shipClass?` (default `brig`), `Loadout.escorts?: ShipClass[]` (at most 2), `Loadout.harpoon?`, `Loadout.rockets?`.
- `BattleState.escorts`: like support boats, with a class, health, a reload and an orbit direction.
- `FLAG.harpoon` (256) and `FLAG.rockets` (512).

Old setups have none of the new fields and play exactly as before: a brig with no escorts, no harpoon and no rockets.

## Ship classes
| Class | Hull | Speed | Turning | Broadside shots | Room aboard | Price |
|---|---|---|---|---|---|---|
| Sloop | ×0.75 | ×1.18 | ×1.3 | −1 | −3 | 800 gold |
| Brig | ×1 | ×1 | ×1 | +0 | +0 | 1,200 gold |
| Galleon | ×1.45 | ×0.82 | ×0.75 | +2 | +6 | 2,600 gold + 80 ectoplasm |

The flagship's stats come from `classStats(loadout.shipClass)`, which scales `SHIP` for steering. The hull multiplier is applied in `loadoutOf`, so a setup carries the final hull.

## Escorts
Each escort steers onto a ring `FLEET.escortRing` metres off the shore, circling one way (alternate escorts the other way), so they never strand. Every `FLEET.escortReloadSeconds` an escort fires `balls` cannonballs at the nearest enemy structure, or ghost ship it can see, within `WEAPONS.cannon.range`, using level-1 cannon damage. Towers and ghost ships add escorts to their targets as `living` ships.

## New weapons
- **Harpoon Gun:** range 95 m, any direction, damage 40 / 55 / 75, cooldown 6 s, fast (95 m/s), single target. Full damage to structures and living ships, 75% to ghosts.
- **Rocket Volley:** 6 rockets, range 25 to 85 m, each 10 / 14 / 18 damage with 3 m splash, spread 5 m, 1.1 s flight, cooldown 12 s. Half damage to ghosts. Rockets also hurt enemy troops where they land, at the troop share of damage.

## Correctness properties
**Property 1: Fleet commands keep the fleet whole.** *For any* sequence of buy, flagship and escort commands, the flagship is always one of the ships, escorts are distinct, never the flagship and at most two, the fleet never passes its limit, each accepted purchase costs exactly its price, and refused commands change nothing. Validates Requirements 1.2 to 1.4.

**Property 2: Classes change the ship as the table says.** *For any* profile and flagship class, the loadout's hull is the hull level's health times the class's share (rounded), the broadside's shots are the cannon level's plus the class's change (at least 2), and the room aboard is the hull level's plus the class's change. Validates Requirements 2.1, 2.2.

**Property 3: Escorts keep to the sea and fight only the enemy.** *For any* battle with escorts, every escort stays out of the island's collision circle and inside the arena, and every shot an escort fires is aimed at an enemy structure or ghost ship. Validates Requirement 3.2.

**Property 4: The new weapons fire only when they can.** *For any* inputs, the Harpoon Gun and Rocket Volley fire only when fitted, ready and with a target in range; and no rocket hurts a troop or structure of the player's own side. Validates Requirements 4.1, 4.2.

**Property 5: Battles with fleets replay exactly.** *For any* setup with escorts, ship classes and the new weapons, playing live gives the same result as the server's replay. Validates the fairness pillar.
