# Design Document: fleet

## Overview
`src/sim/fleet.ts` holds the ship classes, the fleet commands and `classStats`. `loadoutOf` in `src/sim/profile.ts` turns the fleet into the battle loadout. `stepBattle` in `src/sim/battle.ts` sails the escorts and fires the two weapons. `src/server/base.ts` exposes the fleet commands as routes.

## Data
- `Profile.fleet?: { ships: ShipClass[]; flagship: number; escorts: number[] }`. Missing means `{ ships: ['brig'], flagship: 0, escorts: [] }` (`STARTING_FLEET`). `fleetOf` cleans whatever is stored: it drops unknown classes, keeps at most `FLEET.maxShips` ships, turns a flagship index that doesn't exist into 0, and keeps only distinct escorts that exist and aren't the flagship, at most `FLEET.maxEscorts`.
- `Weapons.harpoon?` and `Weapons.rockets?`, 0 to 3; missing means 0.
- `Loadout.shipClass?` (default `brig`), `Loadout.escorts?: ShipClass[]` (at most 2), `Loadout.harpoon?`, `Loadout.rockets?`. `sanitizeSetup` keeps each only when present: an unknown class becomes a brig, escorts are cut to known classes and at most 2, and the weapons are clamped to 0 to 3.
- `BattleState.escorts`: like support boats, each `{ id, shipClass, ship, hp, maxHp, cooldown, orbit, sunk }`.
- `BattleState.harpoonCooldown` and `BattleState.rocketCooldown`, in ticks.
- `FLAG.harpoon` (256) and `FLAG.rockets` (512).
- Numbers in `balance.ts`: `FLEET.classes`, `FLEET.maxShips` (4), `FLEET.maxEscorts` (2), `FLEET.escortRing` (22 m), `FLEET.escortReloadSeconds` (2.6 s), `FLEET.escortBalls` (3), `WEAPONS.harpoon`, `WEAPONS.rockets`, `COSTS.harpoon`, `COSTS.rockets`, `DAMAGE_VS.harpoon` and `DAMAGE_VS.rocket`.

Old setups have none of the new fields and play exactly as before: a brig with no escorts, no harpoon and no rockets.

## Rules

### Ship classes
| Class | Hull | Speed | Turning | Broadside shots | Room aboard | Escort health | Price |
|---|---|---|---|---|---|---|---|
| Sloop | ×0.75 | ×1.18 | ×1.3 | −1 | −3 | 110 | 800 gold |
| Brig | ×1 | ×1 | ×1 | +0 | +0 | 150 | 1,200 gold |
| Galleon | ×1.45 | ×0.82 | ×0.75 | +2 | +6 | 230 | 2,600 gold + 80 ectoplasm |

- The flagship's stats come from `classStats(loadout.shipClass)`. It scales `SHIP`'s top speed and acceleration by the class's speed and its turn rate by the class's turning; a brig gets `SHIP` itself.
- The hull share is applied in `loadoutOf`, so a setup carries the final hull: round(`ECONOMY.hull[hull level]` × share).
- Each broadside fires max(2, `WEAPONS.cannon.balls[cannon level]` + the class's change) shots.
- Room aboard is max(2, `TROOPS.shipSpace[hull level]` + the class's change) (`spaceFor`).
- Each class also has a `scale`: 0.8, 1 and 1.3. It sizes the ship's model and an escort's hit circle.

### Fleet commands
Each checks in this order and stops at the first refusal.
1. `buyShip(profile, shipClass)`: refuses an unknown class, then a full fleet, then a price the captain can't pay (`spend`, cursed gold first). The new ship joins in port.
2. `setFlagship(profile, index)`: refuses an index that isn't one of the ships, then the current flagship. The new flagship leaves the escorts; the old one stays in port.
3. `setEscort(profile, index, sail)`: refuses an index that isn't one of the ships, then the flagship. With `sail: true` it refuses a ship already sailing, then a third escort. With `sail: false` it refuses a ship already in port. Any other `sail` is refused.

### Escorts
1. **Start:** the first escort starts 16 m to port of the flagship and the second 16 m to starboard, with the flagship's heading and speed. Their first volleys come after 1 s and 1.6 s. Escort ids come after the garrison and the support boats, and before the kraken's tentacles.
2. **Sailing** (each tick, after the troops and support boats): each escort steers onto a ring `FLEET.escortRing` outside the island's collision circle with `ghostSteer`, the first circling one way and the second the other, with its own class's handling. `resolveCollisions` keeps it off the shore and inside the arena.
3. **Firing** (after the flagship's weapons): each afloat escort counts down its reload. When ready, it picks the nearest target the player may shoot within `WEAPONS.cannon.range` (64 m, plus the keep's extra reach). In an assault or an ambush that is a standing structure other than a mine, or a revealed ghost ship; in a siege, a revealed ghost ship or a risen tentacle. It fires max(2, `FLEET.escortBalls` + the class's change) cannonballs at level-1 cannon damage, aimed ahead of a moving target with the cannon's spread, then waits `FLEET.escortReloadSeconds`.
4. **Taking fire:** towers and ghost ships add afloat escorts to their targets as `living` ships, with a hit circle of `BATTLE.shipHitRadius` × `scale`. Tentacles slap them. An escort at 0 health sinks, with a `sunk` event of kind `boat`. The profile's fleet is untouched, so it sails again next battle.

### The Harpoon Gun and the Rocket Volley
- **Harpoon Gun:** range 95 m (plus the keep's extra reach), any direction, damage 40 / 55 / 75, cooldown 6 s, fast (95 m/s), single target. It fires at the locked target if that is in range, or else the nearest target in range: a structure, a revealed ghost ship or a risen tentacle. It aims where a moving target will be. Full damage to structures and living ships, 75% to ghosts. With nothing in range it doesn't fire and the cooldown doesn't start.
- **Rocket Volley:** 6 rockets, range 25 to 85 m, each 10 / 14 / 18 damage with 3 m splash, spread 5 m, 1.1 s flight, cooldown 12 s. It fires at the locked target if that is 25 to 85 m away, or else the nearest structure or risen tentacle in that band. The rockets leave one per tick and land where the target stood, give or take the spread. Half damage to ghosts. Rockets also hurt enemy troops where they land, at `TROOPS.shotDamageShare` (half) of their damage: the island's troops in an assault, ghost boarders in a siege. They never hit the player's own troops or Last Light.
- **Prices:** `COSTS.harpoon` is 550 gold, then 1,100 gold + 30 ectoplasm, then 2,200 gold + 70 ectoplasm. `COSTS.rockets` is 650 gold + 10 ectoplasm, then 1,300 + 40, then 2,500 + 90. Both start at 0, and the trial lends both at level 1 or more (`loadoutOf`).

## Server and client
| Route | Command |
|---|---|
| `POST /fleet/buy { shipClass }` | `buyShip` |
| `POST /fleet/flagship { index }` | `setFlagship` |
| `POST /fleet/escort { index, sail }` | `setEscort` |

- Each route needs a signed-in captain. It saves and returns `{ profile }`, or answers 400 with the reason and saves nothing (`commit` in `src/server/base.ts`).
- The Harpoon Gun and the Rocket Volley are bought with `POST /ship/upgrade { part: 'harpoon' }` and `{ part: 'rockets' }` (base-building spec).
- Every battle start calls `loadoutOf`, so captures, raids, sieges, ambushes, kraken fights and tricks all carry the flagship's class, the escorts and the new weapons.
- **Shipwright:** the "Your fleet" section lists each ship as "Brig 1: your flagship", "sails with you" or "in port", with its class in words. Every other ship has "Make flagship" and "Sail with me" or "Keep in port". While the fleet has fewer than 4 ships, a "Build a ship" row has one price button per class. The Harpoon Gun and the Rocket Volley rows sit with the other ship parts.
- **Toasts:** "A new Galleon joins your fleet" (with coins), "You take command of a new flagship", "The ship will sail with you" and "The ship stays in port".
- **Battle:** H and V fire while held (`FLAG.harpoon`, `FLAG.rockets`). The HUD's "Harpoon" (H) and "Rockets" (V) meters say "Not fitted", the seconds left or "Ready".
- **Drawing:** `GameRenderer.setShip` rebuilds the open-sea ship for the flagship's class. The battle layer draws each escort in its class, plain and flying the blue flag, and sinks it when it is holed. Harpoon bolts fly flat and steel-grey; rockets glow gold and burst where they land.
- **Sound:** a harpoon shot plays the catapult's cue and a rocket volley the mortar's; a sinking escort is an explosion (sound spec).

## Error handling
The reasons come from `src/sim/fleet.ts`. The server answers 400 and changes nothing; the client shows the reason in a red toast for 6 s.

| Case | Reply |
|---|---|
| Buy an unknown class | 400 "The shipwright builds sloops, brigs and galleons." |
| Buy with 4 ships already | 400 "Your harbour holds 4 ships." |
| Buy without the price | 400 "You need 800 gold." or "You need 2600 gold and 80 ectoplasm." |
| Flagship or escort for a ship that isn't there | 400 "You have no such ship." |
| Make the flagship the flagship again | 400 "That ship is already your flagship." |
| Sail the flagship as an escort, or send it to port | 400 "Your flagship always sails." |
| Sail a ship that already sails | 400 "That ship already sails with you." |
| Sail a third escort | 400 "At most 2 escorts can sail with you." |
| Send to port a ship already there | 400 "That ship is already in port." |
| `sail` is neither true nor false | 400 "Say whether the ship sails or stays." |
| No valid login | 401 "Sign in again: this device has no valid captain." |

The Shipwright offers "Make flagship" and "Sail with me" only on ships other than the flagship. "Sail with me" says "At most 2 escorts" and is disabled while two sail, and the build buttons say "Needs 400 more gold" (or ectoplasm) when the captain is short. In battle, H or V without the weapon fitted, while it reloads or with nothing in reach does nothing; the HUD meter shows why.

## Replays
- A setup without `shipClass`, `escorts`, `harpoon` and `rockets` is a brig: `classStats` returns `SHIP` itself and the broadside change is 0, so every older setup steers and fires as before.
- Escorts take their ids after the structures, the ship, the ghost ships, the troops and the support boats. With no escorts no ids are used, so no old id moves.
- Escort volleys and rocket spreads draw from the battle's main random stream, but only when an escort or a fitted Rocket Volley fires. A setup without them never draws those numbers. The harpoon aims exactly and draws none.
- The setup stored when the battle starts carries the final hull, the class and the escorts' classes, so the server's replay uses exactly what the live battle used, even if the captain changes the fleet before the finish.

## Correctness properties
**Property 1: Fleet commands keep the fleet whole.** *For any* sequence of buy, flagship and escort commands, the flagship is always one of the ships, escorts are distinct, never the flagship and at most two, the fleet never passes its limit, each accepted purchase costs exactly its price, and refused commands change nothing. Validates Requirements 1.2 to 1.4.

**Property 2: Classes change the ship as the table says.** *For any* profile and flagship class, the loadout's hull is the hull level's health times the class's share (rounded), the broadside's shots are the cannon level's plus the class's change (at least 2), and the room aboard is the hull level's plus the class's change. Validates Requirements 2.1, 2.2.

**Property 3: Escorts keep to the sea and fight only the enemy.** *For any* battle with escorts, every escort stays out of the island's collision circle and inside the arena, and every shot an escort fires is aimed at an enemy structure or ghost ship. Validates Requirement 3.2.

**Property 4: The new weapons fire only when they can.** *For any* inputs, the Harpoon Gun and Rocket Volley fire only when fitted, ready and with a target in range; and no rocket hurts a troop or structure of the player's own side. Validates Requirements 4.1, 4.2.

**Property 5: Battles with fleets replay exactly.** *For any* setup with escorts, ship classes and the new weapons, playing live gives the same result as the server's replay. Validates the fairness pillar.

## Ship models
- `shipLayout(shipClass)` in `src/render/shipMesh.ts` says where things stand on each class: its raised decks (each a span of the keel line from `z0` to `z1` and a `rise`), the helm, the lookout and both lanterns. `deckTop(layout, z)` is the deck's height at `z` with any raised deck on it. The model and the test both read it.
- Raised decks: a brig's forecastle from z 3.7 to the bow (rise 0.7 m) and quarterdeck from the stern to z −4.3 (0.75 m); a galleon's forecastle (0.75 m) and a stern castle from the stern to z −4.3 (1.3 m) with an upper tier to z −5.0 (2.1 m). Each is built from quads that follow the hull's own width, so it never sticks out of the side. The helm stays at z −3.75 on the main deck, clear of every raised deck; the lookout and the bow lantern stand on the forecastle where there is one.
- Detail on every class, in the hull's colours so costumes still apply: a wale in `trim` along each side at the first bend of the hull's profile; railing posts every 0.7 m and a top rail in `trim` on the bulwarks and the raised decks; a crow's nest behind the mainmast just below the main topsail; a pennant in `PALETTE.flag` at the fore and mizzen mastheads (the mainmast keeps its waving flag). A galleon adds a second row of five gun ports 0.9 m below the first, and a second row of stern windows on its castle.
- All of it goes through the hull's `MeshBuilder`, so each ship is still one hull mesh, its sails and its flag. Ghost ships use the brig's hull and get the same detail, see-through.

**Property 6: The crew stand on the decks.** *For any* ship class, the helm, the lookout and both lanterns stand at or above the deck under them, the helm stands on the main deck with no raised deck over it, and every raised deck lies within the hull from stern to bow.
**Validates: Requirements 5.2, 5.3**

## Testing strategy
- `src/server/fleet.test.ts`: Property 1 runs 120 sequences of up to 20 commands through the real handler, for a captain with 0 to 8,000 gold, 300 ectoplasm and home level 3. Commands buy any class or an unknown `raft`, and pick flagships and escorts with indices −1 to 4 and `sail` true, false or `maybe`. After each, the stored fleet is already clean and within its limits; a refusal is a 400 that leaves the store unchanged; a purchase costs exactly the class's price and the other commands cost nothing. An example test checks that a new captain sails one brig, that the brig can't escort while it is the flagship, and that after the galleon takes over, the next capture's loadout has a galleon with a brig escort.
- `src/sim/fleet.test.ts`:
  - Property 2: 120 runs over class, hull level and cannon level. It checks the loadout's hull and escorts, the room aboard, and the shots in the first double broadside of a battle.
  - Properties 3 to 5: 40 runs each. fast-check builds assaults and sieges with an island of 28 to 60 m, up to 8 defenses, a flagship class, 0 to 2 escorts, harpoon and rockets at 0 to 3, 0 to 3 ghost ships (at least one in a siege), sometimes a ghost garrison, a 20 to 45 s limit and two Buccaneers aboard. The input plans sail in at full sail with H held, then mix rudder, sails, H, V, the broadside and landing.
  - Property 3 checks every tick that no escort is inside the collision circle or outside the arena, and that each escort volley is aimed at a structure other than a mine or at a ghost ship, and never at Last Light in a siege.
  - Property 4 checks each harpoon and rocket shot against the input, the fitted level, the cooldown and a target, and that no troop of the player's own side loses health on a tick when rockets landed and no blow, blast or other shot did.
  - Property 5 compares the live battle with `runBattle` on the recorded inputs: the result, the escorts and the structures.
  - An example test checks that a setup without fleet fields has no escorts and no ship class.
- No test checks that the trial lends the Harpoon Gun and the Rocket Volley (Requirement 4.3), or what the rockets do to enemy troops.
- Smoke test: the Shipwright lists "Brig 1: your flagship" and a galleon to build, and the practice fort battle has one sloop escort afloat.
