# Design Document: Base building

## Overview
`src/sim/base.ts` holds pure commands that take a profile and return `{ ok: true, profile }` or `{ ok: false, reason }`. `src/server/base.ts` exposes them as routes; the client calls the routes and redraws Last Light from the returned profile. The same route file also serves the Tavern (landing-parties spec) and the fleet (fleet spec).

## Data
- `Profile.homeLevel`: 1 to 3. A new captain starts at 1.
- `Profile.defenses: PlacedDefense[]`, each `{ type, level, slot }`. `type` is `cannonTower`, `spiritLantern`, `boneCatapult` or `mine`; `slot` is a tower slot for towers and a mine slot for mines. A new captain has one level-1 Cannon Tower on tower slot 0.
- `Profile.weapons`: `hull`, `cannon`, `salt`, `barrel` and `bats`, plus the optional `mortar`, `harpoon`, `rockets` and `boats`. A missing part means level 0. A new captain starts with the hull, cannons and Salt Shot at 1 and the rest at 0.
- `Profile.trialBattles?`: battles left in the trial. A new captain gets `ECONOMY.trialBattles`. Missing means none, so captains saved before trials keep exactly their owned levels. `trialLeft` reads anything that isn't a finite number as 0, rounds down and never goes below 0.
- The amount spent on a defense is not stored. `spentOn` sums `COSTS[type][0..level-1]`, so refunds can't drift.
- Numbers in `balance.ts`:

  | Constant | Value |
  |---|---|
  | `LAYOUT.homeSlots`, `LAYOUT.homeMineSlots` | 6 / 9 / 12 tower slots and 3 / 4 / 5 mine slots, by home level |
  | `ECONOMY.homeUpgrade` | to level 2: 1,500 gold; to level 3: 4,000 gold and 120 ectoplasm |
  | `ECONOMY.goldCap`, `ECONOMY.ectoplasmCap` | 3,000 / 7,000 / 15,000 gold, 300 / 700 / 1,500 ectoplasm |
  | `ECONOMY.hull` | 160 / 210 / 270 health by hull level, before the flagship class's share (fleet spec) |
  | `COSTS.refund` | 0.5 |
  | `COSTS.unlockLevel` | the Bone Catapult needs home level 2; the rest need level 1 |
  | `ECONOMY.trialBattles` | 3 |

- Defense costs, `COSTS[type]` (level 1 is the build):

  | Defense | Level 1 | Level 2 | Level 3 |
  |---|---|---|---|
  | Cannon Tower | 200 gold | 450 gold | 900 gold |
  | Spirit Lantern | 150 gold, 20 ectoplasm | 350 gold, 40 ectoplasm | 700 gold, 90 ectoplasm |
  | Bone Catapult | 450 gold | 900 gold | 1,700 gold |
  | Jack-o'-lantern Mine | 100 gold | 220 gold | 450 gold |

- Ship part costs, `COSTS[part]` (the price to reach each level; none where a captain starts at that level):

  | Part | New captain | Level 1 | Level 2 | Level 3 |
  |---|---|---|---|---|
  | Hull | 1 | none | 700 gold | 1,800 gold, 60 ectoplasm |
  | Cannons | 1 | none | 600 gold | 1,500 gold |
  | Salt Shot | 1 | none | 300 gold, 30 ectoplasm | 900 gold, 80 ectoplasm |
  | Witchfire Barrel | 0 | 400 gold | 800 gold | 1,600 gold |
  | Bat Swarm | 0 | 60 ectoplasm | 120 ectoplasm | 240 ectoplasm |

  `upgradeShip` sells the Pumpkin Mortar, the Harpoon Gun, the Rocket Volley and support boats on the same rules; their prices are in the fort-assault, fleet and landing-parties specs.

## Rules
Each command checks in this order and stops at the first refusal.
1. **Build** (`buildDefense(profile, type, slot)`): refuses an unknown type, then a slot that isn't a whole number from 0 to below the home level's count for that kind (`slotsFor`), then a type above the home level (`COSTS.unlockLevel`), then a taken slot, then a cost it can't pay. It adds `{ type, level: 1, slot }`.
2. **Upgrade** (`upgradeDefense`): finds the defense with that type on that slot, so the type tells tower slots from mine slots. It refuses an unknown type, nothing there, level 3, then the cost. It raises the level by one.
3. **Remove** (`removeDefense`): refuses an unknown type or nothing there. It adds floor(`COSTS.refund` × spent) of gold and of ectoplasm with `earn`, as plain gold, up to the caps; what doesn't fit is lost. Removing is never refused for lack of room.
4. **Home** (`upgradeHome`): refuses level 3, then the cost (`homeUpgradeCost`). It raises `homeLevel`. The slots and caps follow from the level (`slotsFor`, `capsFor`). The slot numbers stay, but the ring now holds more slots, so existing defenses move round the island.
5. **Ship** (`upgradeShip`): refuses a name not in `SHIP_PARTS`, then a part at its top (level 3, or `TROOPS.maxBoats` for boats), then the cost (`shipUpgradeCost`, which is `COSTS[part][level]`). It adds one level.
6. **Paying** (`spend`): a cost is paid only when gold plus cursed gold and ectoplasm both cover it. Cursed gold goes first.
7. **Loadout** (`loadoutOf`): when a battle starts, the levels become the loadout: hull health from `ECONOMY.hull` and the flagship's class, and each weapon at its level.
8. **Trial:** while `trialLeft` is above 0, `loadoutOf` lends cannons, Salt Shot, Witchfire, the Bat Swarm, the Pumpkin Mortar, the Harpoon Gun and the Rocket Volley at the higher of 1 and the owned level. The hull, support boats and escorts are not lent. `afterBattle` calls `useTrialBattle` once for every battle the server replays (captures, raids, sieges, ambushes, kraken fights and tricks), whatever the result, so a retreat counts. Practice battles from the title screen never reach the server and use none.

## Server and client
| Route | Command |
|---|---|
| `POST /base/build { type, slot }` | `buildDefense` |
| `POST /base/upgrade { type, slot }` | `upgradeDefense` (type tells tower slots from mine slots) |
| `POST /base/remove { type, slot }` | `removeDefense` |
| `POST /base/home` | `upgradeHome` |
| `POST /ship/upgrade { part }` | `upgradeShip` |

- Every route needs a signed-in captain. `commit()` saves the new profile (and the captain's public index entry, whose rating the raid list uses) and returns `{ profile }`, or answers 400 with the command's reason and saves nothing.
- A `slot` that isn't a number is read as NaN, which every defense command refuses.
- On success the client plays the build knock and shows a toast: "Spirit Lantern built", "Spirit Lantern upgraded", "Spirit Lantern removed", "Last Light grows stronger" or "Witchfire Barrel refitted". A build also ticks the captain's orders. On a refusal it shows the server's reason.

## Base view
- The panel opens with Tab, the HUD's "Base (Tab)" button or Last Light's "Open your base" prompt. It opens only while sailing, with a captain loaded and no puzzle, result card or Locker showing.
- `CameraMode 'base'` orbits Last Light slowly from above (pitch at least 0.55 rad), aimed 20 m east of the middle of its land (so the island clears the panel), from far enough to see the land it owns (70 m for the round island, up to 130 m with every plot).
- **Dragging the base view** (Dec 3, at the owner's request): a left-button or one-finger drag pans, a right-button or Shift drag turns and tilts as before, and the wheel zooms from 14 m to 160 m (70 m elsewhere). Panning is grab-style: `panBy` (cameraRig.ts) moves the view against the drag by the ground the pointer covered, `2 × zoom × tan(fov / 2) / viewport height` metres per pixel across the screen, divided by the sine of the tilt down it. The point the view looks at stays within `BASE_PAN_MARGIN` (12 m) of Last Light's land: a drag that would leave is pulled back to the nearest edge (`toLand`). The first pan, turn or zoom stops the slow orbit until the panel is opened again; opening resets the pan. A click is a drag of 6 px or less, so clicking to place still works, and grab-panning keeps the clicked ground under the pointer anyway. Opening sets the sails to Furled, so they furl, turns off the sailing keys and hides the island labels and the prompt. Closing (Tab, Escape or "Close (Tab)") brings them back with the chase camera; the sails stay furled until the captain raises them.
- `GameRenderer.setHomeDefenses` draws defenses from the profile, with heights raycast from the island's terrain; mines float on the water. Sieges and raids use the same slot counts (`slotsFor`), so each defense stands in the same place in battle.
- The panel (`ui/basePanel.ts`) has four tabs: Defenses, Shipwright, Tavern (landing-parties spec) and Captain (captain-powers and costumes specs). It builds all its DOM with `el()`, which writes text with `textContent`.
- **Head:** "Last Light · level N", the storage, and "Upgrade Last Light: cost" with the slots and storage it brings, or "Last Light is at its highest level."
- **Defenses tab:** the chapel and the next ghost fleet (ghost-fleet spec), then each tower slot ("Slot N") and mine slot ("Mine N"). A built slot shows its defense, level and what it is strong against, "Upgrade: cost" below level 3 and "Remove: get back refund". An empty slot offers "Build name: cost" for each type that fits it.
- **Shipwright tab:** the trial note ("Your trial: every weapon sails with you at level 1 for N more battles."), one row per ship part ("Hull: level 2 of 3" or "Witchfire Barrel: locked", what it does now and at the next level, and "Unlock: cost" or "Upgrade: cost"), then the fleet (fleet spec) and the crew (davy-jones-locker spec).
- **Captain bar:** "Trial: every weapon for N more battles" while the trial lasts.

## Error handling
The reasons come from `src/sim/base.ts`. The server answers 400 with the reason and changes nothing; the client shows it in a red toast for 6 s. `describeCost` writes costs without thousands separators.

| Case | Reply |
|---|---|
| Build an unknown type | 400 "That is not a defense you can build." |
| Build on a slot the home level doesn't have | 400 "That slot doesn't exist yet. Upgrade Last Light for more." |
| Build a type the home level hasn't unlocked | 400 "Bone Catapult needs Last Light at level 2." |
| Build on a taken slot | 400 "That slot is taken." |
| Upgrade or remove an unknown type | 400 "That is not a defense." |
| Upgrade where no such defense stands | 400 "There is nothing there to upgrade." |
| Upgrade a level-3 defense | 400 "It is already at the highest level." |
| Remove where no such defense stands | 400 "There is nothing there to remove." |
| Upgrade Last Light at level 3 | 400 "Last Light is already at the highest level." |
| Upgrade an unknown ship part | 400 "That is not part of the ship." |
| Upgrade a part at its top level | 400 "Hull is already at the highest level." (the part's name from `SHIP_PART_NAMES`) |
| Can't pay | 400 "You need 400 gold." or "You need 4000 gold and 120 ectoplasm." |
| No valid login | 401 "Sign in again: this device has no valid captain." |
| No answer from the server | Toast "The tide turned and the message was lost. Try again." |

Before anything is sent, the panel disables what can't be done and says why on the button: "Needs 250 more gold", "Needs 30 more ectoplasm" (or both, joined with "and"), or "Needs Last Light at level 2". A built slot has no Build buttons, and a defense or part at its top level has no Upgrade button, so "That slot is taken." and the highest-level refusals only reach a client that sends the request anyway.

## Replays
- A battle's setup is built when it starts, from the defenses, the home level's slot counts and `loadoutOf` (with any lent weapons). The server stores it in `profile.battle` and replays that stored setup at the finish. Building, refitting or the trial running out mid-battle never changes the replay.
- A raid copies the defender's defenses and home level when it starts, so the defender building during the raid changes nothing in it.
- `useTrialBattle` runs after the replay and only changes the profile.
- `sanitizeSetup` reads a missing weapon level as 0 and keeps cannons at 1 to 3, so setups saved before a ship part existed replay as before. Base commands draw no random numbers.

## Correctness Properties

**Property 1: The base stays valid.** *For any* sequence of commands, every defense sits on a slot the home level has, at most one per slot, at level 1 to 3, of a type the home level has unlocked; resources stay valid.
**Validates: Requirements 1.4, 1.5, 2.1**

**Property 2: Costs are exact.** *For any* profile and command, a successful build or upgrade lowers resources by exactly its cost (cursed gold first), and a refused command changes nothing.
**Validates: Requirements 1.1, 1.2, 1.4, 2.1, 2.2**

**Property 3: Refunds are exact.** *For any* defense, removing it returns floor(`COSTS.refund` × spent) of each resource, up to the cap.
**Validates: Requirement 1.3**

**Property 4: The server and the rules agree.** *For any* sequence of base commands sent to the handler, the saved profile equals applying the same pure commands in order: the server applies exactly the rules.
**Validates: Requirements 1.1 to 2.3**

**Property 5: The trial lends every weapon and takes nothing.** *For any* profile, while it has trial battles left its loadout has every weapon at level 1 or more and each at least the owned level; with none left the loadout is exactly the owned one; and each finished battle uses up exactly one trial battle, never going below zero.
**Validates: Requirements 4.2, 4.3**
**Property 6: Panning stays over Last Light.** *For any* land Last Light owns, view angle, tilt, zoom and run of drags, the point the base view looks at stays within `BASE_PAN_MARGIN` of Last Light's land.
**Validates: Requirements 3.6**
**Property 7: The ground follows the pointer.** *For any* view angle, tilt and zoom, a pan that isn't pulled back moves the view against the drag by exactly the ground the pointer covered, and dragging back returns it to where it was.
**Validates: Requirements 3.5**

## Last Light's citadel
- `CITADEL` (balance.ts): `minHomeLevel` 2; the east and west walls `halfWidth` 6.8 m from the keep and the north and south ones `halfDepth` 5.0 m, so the lighthouse's 3 m base has room; the pieces drawn at `scale` 0.36 of their real size; and what the captain keeps clear: `wallClear` 1.0 m from each wall's line, `gateClear` 1.5 m from the gatehouse's and `towerClear` 1.9 m from each corner tower. Its corners reach 10 m from the keep, so `PLACEMENT.keepClear` grew from 10 to 12 m: no tower can be placed over the citadel. Defenses already standing closer stay where they are (spots are never moved), and battles don't check placement.
- `citadelPieces()` in `src/sim/citadel.ts`: four corner towers (each turned so its two wall stubs run along its sides), curtain walls on the east, north and west sides stretched to the gap between the stubs, and the gatehouse on the south side, door outward, facing the dock. `citadelBlocks()`: a circle at each corner and circles every 0.8 m along each wall's line, which `lastLightGround(towers, homeLevel)` adds for the captain. The crew's keep clearance grows from 8 to 10.5 m.
- Drawing (`src/render/citadel.ts`): `scripts/bake-castle.mjs` turned vinish.dev's Curtain Wall, Round Corner Tower and Square Wall Tower into `public/models/vinish/*.glb` (36, 74 and 198 KB): one primitive each with a colour per vertex from its material, textures, UVs and normals dropped, since the game shades flat. The renderer loads them once, places each piece on the lowest ground under it, and merges them into one mesh with the island's prop material: one draw call, plus one in the shadow pass.
**Property 8: The citadel keeps the captain out.** *For any* land, towers, home level and walk from anywhere on Last Light's beach, with any walk codes and step lengths from 0 to 0.1 s, while the citadel stands he never ends a step inside its walls.
**Validates: Requirements 5.3**
## The citadel in sieges
- Data: `BattleSetup.citadel?: true`, set by `siegeSetup` (and so by the kraken and Trick or Treat fights on Last Light) when `citadelStands(profile.homeLevel)`. `sanitizeSetup` keeps it only for a siege of a living island. Missing means no castle, so older setups and every recorded battle play as before.
- The castle for troops is one box round the keep: the citadel's walls (`halfWidth`, `halfDepth`) plus `CITADEL.troopMargin` (1.6 m), which also covers the corner towers. `insideCastle`, `castleNearest` and `castleWaypoint` in `src/sim/citadel.ts` answer for it.
- Moving (`troops.ts`): a step that would take a troop from outside the box to inside it is refused, and so is such a push when troops part. A troop already inside may walk out. When the straight line to where a troop is going crosses the box, it heads first for the box's corner (`CITADEL.cornerOut`, 0.6 m further out) that it can see and that makes the shortest way, so it walks round.
- The keep: while the castle stands, a troop that attacks the keep aims at the box's nearest point to it, and is in reach within its own reach of that point.
- The garrison's ring: `CITADEL.garrisonRing` (12 m), clear of the box's corners (10.7 m), instead of 10 m.
- The captain in a siege walks round `citadelBlocks()`, the same circles as at sea.
- Drawing: the battle layer builds the citadel with `buildCitadel` on the battle island's ground when the setup carries it, and disposes it with the battle.

**Property 9: Nobody walks through the castle.** *For any* siege of Last Light with its citadel, garrison, fleet, boarders and inputs (including the captain going ashore and walking), no troop that starts a tick outside the castle's box ends it inside, and the castle's battle still ends.
**Validates: Requirements 5.6, 5.8**

## Testing strategy
- `src/sim/base.test.ts`: fast-check builds captains with 0 to 15,000 gold, 0 to 3,000 cursed gold and 0 to 1,500 ectoplasm (cut to the level-3 caps), and commands: build, upgrade or remove of any defense type or an unknown `moat` on slots −1 to 13, home upgrades, and ship upgrades of every part or an unknown `sails`.
  - Property 1: 300 runs of up to 40 commands, checking the base after each.
  - Property 2: 400 runs of up to 12 warm-up commands and one checked command. The expected cost is read straight from `COSTS` (the home costs are written out), not through the code under test.
  - Property 3: 50 runs over every type and level, removed from empty storage.
  - Example test: the Bone Catapult at home level 1, the starting tower's slot and a Witchfire Barrel with 10 gold are refused with their exact reasons, and slot 6 at home level 1 is refused.
- `src/server/base.test.ts`: Property 4 runs 60 sequences of up to 25 commands through the real handler, for a captain given 2,500 gold, 500 cursed gold and 300 ectoplasm. Every status (200 or 400) and error text matches the pure command, and the saved profile equals the pure result. An example test checks that after refitting the Witchfire Barrel and the hull, the next capture's setup has `barrel: 1` and `hull: 210`.
- `src/sim/profile.test.ts`: Property 5 runs 200 times over weapon levels (the mortar sometimes missing), trial counts from −2 to 5, NaN, 2.5 or missing, and 0 to 6 finished battles. It checks cannons, Salt Shot, Witchfire, the Bat Swarm and the mortar; no test checks the lent Harpoon Gun and Rocket Volley. An example test checks that a new captain has 3 trial battles and a lent mortar, and the same save without `trialBattles` has neither.
- `src/render/cameraRig.test.ts`: Property 6 runs 200 times over any land, view angle, tilt (0.55 to 1.1 rad), zoom (14 to 160 m) and up to 12 drags of up to 600 px each way, checking the view after every drag; Property 7 runs 200 times with no edge to pull back. An example test drives the rig with pointer events: a left drag pans, a right drag turns, and a click moves nothing.
- Smoke test: Tab opens the base panel; building a Spirit Lantern on "Slot 2" adds a second defense and charges exactly 150 gold and 20 ectoplasm; the Shipwright offers the Pumpkin Mortar, the Harpoon Gun and the Rocket Volley; Tab closes the panel; the captain bar tells a captain early in their trial about it.
