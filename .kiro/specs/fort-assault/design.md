# Design Document: Fort assault

## Overview
| Where | What changes |
|---|---|
| `sim/balance.ts` | `WEAPONS.mortar`, `DEFENSES.vault` and `DEFENSES.powder`, `DAMAGE_VS.pumpkin`, `COSTS.mortar`, `FORTS.vaults`, `FORTS.powderStores`, `FORTS.vaultGold`, `REWARDS.towerBounty`, `REWARDS.speedBonus`, `REWARDS.islandGhostGold`, `LAYOUT.treasureRing` |
| `sim/battle.ts` | `BattleInput.target`; input events gain an optional fifth number, the locked target; `FLAG.mortar`; the mortar; bonus targets as structures; powder blasts with chain reactions; a `powder` event |
| `sim/layout.ts` | `fortLayout` adds bonus targets on a ring at `LAYOUT.treasureRing` of the radius, from the island's seed; the setup carries them as `extras` |
| `sim/captureRewards.ts` | `captureRewards(state, level)`: the reward breakdown from a finished battle |
| `sim/base.ts`, `sim/profile.ts` | the `mortar` ship part (missing on old profiles means level 0) |
| `server/capture.ts` | pays `captureRewards` from its own replay and returns the breakdown |
| `game/app.ts`, `game/input.ts` | G fires the mortar, T cycles the lock, clicks on health bars lock; label clicks select an island; the fort report |
| `ui/battleHud.ts`, `ui/labels.ts`, `ui/prompt.ts`, `ui/basePanel.ts` | mortar meter, target line, clickable bars, clickable labels, report lines, the mortar at the shipwright |
| `render/` | pumpkin shells, vault and powder-store models, the lock marker, blasts |
| `audio/` | the mortar's thump; powder blasts are explosions, which are never dropped. A vault that breaks sounds like any other structure: there is no treasure sound. |

## Data
- `BattleInput.target` is the locked target's id, or 0 for none, and input events carry it as a fifth number (see Input). `FLAG.mortar` is 64.
- `Loadout.mortar` is 0 (not fitted) to 3. The profile's `weapons.mortar` is missing on captains saved before the mortar, which means level 0.
- `BattleSetup.extras?: PlacedExtra[]`, where `PlacedExtra = { type: 'vault' | 'powder'; slot }` is a place on the treasure ring, halfway between two tower slots. Missing means none.
- `Structure.type` gains `'vault'` and `'powder'`. Bonus targets take the keep's level (`island.level`) for their health.
- `BattleEvent` gains `{ type: 'powder', id, x, z }`.
- `captureRewards(state, level)` returns `{ lines, gold, ectoplasm }`, where each line is `{ label, gold, ectoplasm }`. It reads a `BattleSummary` from the battle (`summarize`): whether the keep fell, the share and the seconds of the dawn clock left, the towers destroyed and their levels added up, the island ghosts sunk and the vaults destroyed.

### Input
`InputEvent = [tick, rudder, sailLevel, flags, target?]`. Old four-number events still replay, with no lock. `sanitizeEvents` keeps four- and five-number events and clamps the target to a whole number from 0 to 1000. A lock on something that isn't there, is destroyed or isn't revealed is ignored, so a bad lock can't change anything a lock-free battle couldn't.

## Rules

### Choosing a fort (the Game)
- Clicking a haunted island's label selects it; clicking it again, or pressing Escape, clears it. The fort report replaces the nearest-island prompt while the selected island's shore is within `LABEL_RANGE` (350 m). Past that, or once the island is the captain's, the selection clears.
- The report's title is "<name> · fort N of 5". Its lines come from `fortReport(island)`: the toughness in stars, the towers by type and the mines from `fortLayout`, the island ghosts, the vaults and their gold, the powder stores, the dawn clock, and every part of the reward.
- While the shore is within `ATTACK_RANGE` (140 m, in `game/app.ts`), the report offers "Attack the fort" on key 1. Farther out it says "Sail N m closer to attack.", with N rounded up to 10 m.

### In battle
1. T (the Game) locks the next target by distance from the ship, ties going to the lower id, among revealed ghosts and, in an assault, standing structures except mines; after the last one it clears the lock. Clicking a health bar locks that target, or clears the lock if it already is the lock. The Game clears a lock whose target is destroyed or sunk, and sends the lock with every tick's input.
2. A broadside aims at the lock when it is among the player's targets this tick (standing, and revealed if it is a ghost), within range (plus `BATTLE.keepReach` for the keep) and inside that side's arc. Otherwise it aims at the nearest target, as before.
3. With G held, the mortar fitted and its cooldown at 0, the mortar picks the lock if it lies between `WEAPONS.mortar.minRange` and `WEAPONS.mortar.range`, else the nearest structure (or, in a kraken siege, risen tentacle) in that band. It lobs a pumpkin at where the target stands, scattered by `WEAPONS.mortar.spread`, landing after `WEAPONS.mortar.flightSeconds` with `WEAPONS.mortar.damage` and `WEAPONS.mortar.splash` for its level. Then the `WEAPONS.mortar.cooldownSeconds` cooldown starts. With nothing in reach it doesn't fire, and no cooldown is spent.
4. When structures reach 0 health, each is marked destroyed. A powder store that falls deals `DEFENSES.powder.blastDamage` to every other standing structure except mines within `DEFENSES.powder.blastRadius`, and `DEFENSES.powder.shipDamage` to the player's ship if it is that close. The check repeats until no new powder store falls, so a chain goes off in one tick. The blast doesn't hurt ghosts, boats, escorts or troops.
5. Destruction, stars and the end of an assault skip bonus targets (combat spec, `scoreIsland`).

### After the battle (the Handler)
`summarize` reads the server's replay. The fort is won when the keep fell (`keepDestroyed`). The share of the dawn clock left is `(limit − ticks) / limit`, and the towers destroyed are the destroyed Cannon Towers, Spirit Lanterns and Bone Catapults. `rewardsFor` then builds the lines below. Each amount is rounded down to a whole number, and a line that pays nothing is left out (the first line always shows).

| Line | Pays |
|---|---|
| "Level N fort broken" | the base reward |
| "N guns silenced" | `REWARDS.towerBounty` gold per level of every tower destroyed |
| "Done with m:ss left before dawn" | the base gold × `REWARDS.speedBonus` × the share of the clock left |
| "N of the island's ghost ships sunk" | `REWARDS.islandGhostGold` gold and `REWARDS.ghostShipEctoplasm` ectoplasm each |
| "N treasure vaults cracked" | the level's `FORTS.vaultGold` each |

A battle that doesn't destroy the keep pays nothing and has no lines.

## Numbers
| | |
|---|---|
| Mortar | range 15 to 100 m, 8 s cooldown, 1.6 s flight, damage 45 / 60 / 80, splash 6 / 7 / 8 m, scatter 1.2 m; 0.8 against living ships and 0.6 against ghosts; costs 500 gold + 20 ecto, 1,000 + 40, 2,000 + 80 |
| Treasure vault | health 90 / 130 / 180 by keep level; pays 80 / 120 / 180 / 260 / 360 gold by fort level |
| Powder store | health 50; blast 16 m, 90 damage to structures, 54 to the ship |
| Vaults per level | 1, 1, 1, 2, 2 |
| Powder stores per level | 0, 1, 1, 2, 2 |
| Rewards | base + 15 gold per tower level destroyed + up to 50% of base for time left + 8 ectoplasm and 15 gold per island ghost + vault gold |

The mortar's 100 m reach is just beyond a Bone Catapult's 96 m. A ship close enough to shell the nearest tower is at most about 10 m outside the reach at which island ghosts start hunting (`GHOSTS.guardReach` beyond their ring), so standing off is slow and, at higher levels, not safe.

## Server and client
- `POST /captures/start { islandId }` builds `fortSetup(island, loadoutOf(profile), seed, crew aboard)` in the standard sea, adds the Veil's curse if the captain carries one, and stores it as the pending battle. The island-capture spec owns its other checks.
- `POST /captures/finish { id, inputs }` replays the stored setup with `runBattle`. If the keep fell and the island isn't already the captain's, it pays `captureRewards(replay, level)` up to the storage caps. It answers `rewards: { gold, ectoplasm, lines, full }`: what was actually added, the lines, and whether storage was full.
- The result card shows the battle's lines, then one line per reward part as "<label>: +N gold, +M ectoplasm", then "In all: +N gold, +M ectoplasm", then the tribute the island will pay.
- The battle HUD names the lock ("T: locked on <name>, N m. Broadsides and the mortar fire at it when they can.") and the Renderer marks it. The mortar has its own meter (G). The shipwright lists the Pumpkin Mortar with its range, damage, splash and cooldown.

## Error handling
| Case | What the player sees |
|---|---|
| The selected fort's shore is more than 140 m away | "Sail N m closer to attack." instead of the Attack button |
| It is beyond the label range, or already the captain's | The report closes |
| A custom sea (`?seed=`) | No report opens. Near a fort the prompt says "Captures need the standard sea. Remove ?seed from the address to play for real." |
| The ship lies in Davy Jones' Locker | The report says "Your ship lies in Davy Jones' Locker." and offers no attack. The server would answer 409 "Your ship lies in Davy Jones' Locker. Escape it first." |
| `islandId` isn't a haunted island of the standard sea | 400 "\"islandId\" must be a whole number from 1 to 13." |
| Any `method` but `fort` | 400 "Islands are taken by breaking their fort in battle." |
| The island is already the captain's | 409 "That island is already yours." |
| A finish for another battle, or a second finish | 409 "That capture is already over." The card says "The tide turned" and "The battle could not be saved. Your progress is unchanged." |
| Storage is full | Only what fits is paid, and the "In all" line adds "(your storage is full, so some was left behind)". |
| A lock on nothing, or on a destroyed or veiled target | Ignored: the guns fire at the nearest target, as with no lock. |
| G with the mortar not fitted, or nothing in reach | Nothing fires and no cooldown is spent. The meter says "Not fitted", "Ready" or the seconds left. |
| Refitting the mortar without the price | The shipwright's button is disabled and says what is missing, such as "Needs 120 more gold". The server would answer 400 "You need 500 gold and 20 ectoplasm." (the next level's price). |
| Refitting a level-3 mortar | The shipwright offers no refit. The server would answer 400 "Pumpkin Mortar is already at the highest level." |

## Replays
- The lock is part of the recorded input, the fifth number of an input event, so the server's replay aims the same way. A four-number event from before the lock replays with no lock.
- A lock on an id that isn't a target on that tick changes nothing. Property 2 replays every battle with all its locks set to 999 and to 0, and checks the two match.
- `FLAG.mortar` (64) is a bit no input used before.
- Bonus targets come after every defense, so adding them never moves a defense's id. A setup without `extras` has none, and `sanitizeSetup` drops them from living islands and ambushes.
- The mortar draws on the ships' random stream only when it fires, so a loadout without a mortar draws exactly what it did before. Powder blasts use no random numbers.
- The reward is worked out from the server's replay alone.

## Correctness Properties

**Property 1: Rewards add up.** *For any* finished fort battle and level, every part of the reward is a whole number of at least 0, the total is the sum of the parts, the speed bonus never exceeds `REWARDS.speedBonus` of the base, and finishing with more time left never pays less.
**Validates: Requirement 5.1**

**Property 2: Locked targets are honoured.** *For any* battle and inputs with locks, whenever a broadside fires while its lock is standing, revealed, in range and in the arc, it aims at the lock; and a battle whose locks all point at nothing plays exactly like the same battle without locks.
**Validates: Requirements 2.2, 2.3**

**Property 3: The mortar only fires at what it can reach.** *For any* battle, every mortar shot is aimed at a target between the minimum and maximum range at the moment it fires, and no two mortar shots are closer together than the cooldown.
**Validates: Requirements 3.2, 3.3**

**Property 4: Powder stores blow up their neighbours.** *For any* battle, on a tick when a powder store goes off, every other structure within the blast radius loses at least the blast damage (or is destroyed) and nothing further away loses health from it; every powder store goes off at most once.
**Validates: Requirement 4.2**

**Property 5: Bonus targets don't decide the battle.** *For any* battle, destruction, stars and whether the fort has fallen are the same as if bonus targets weren't counted at all.
**Validates: Requirement 4.3**

## Testing strategy
- **`src/sim/captureRewards.test.ts`:** Property 1 runs 200 times. fast-check generates battle summaries (won or not, any share of the clock left, 0 to 10 towers worth 0 to 30 levels, 0 to 4 island ghosts, 0 to 3 vaults), every fort level and a later finish time. The test checks each line, the sums, the speed cap, that more time left never pays less, and the exact total. An example reads a real battle: a retreat on the first tick pays nothing and destroys nothing.
- **`src/sim/battle.test.ts`** ("fort-assault spec"): Properties 2 to 5 run 60 times each, with a 60 s timeout. They use real forts from `fortSetup`, on islands 0 to 820 m from Last Light (so every level) with radius 26 to 66 m, complete with treasure, powder and island ghosts. The loadout has the mortar at level 1 to 3, and the clock is 25 to 45 s. Each plan sails straight in for 200 to 420 ticks, then plays up to 12 stretches with any mix of the first seven flags except retreat, and locks on ids 0 to 30 that may or may not exist. An example: a powder store set off by the mortar damages the towers beside it.
- **`src/server/capture.test.ts`** (island-capture's tests): breaking the first fort pays exactly `captureRewards` of the server's replay, line by line.
- **Smoke test:** clicking a fort's name opens its fort report with its toughness in stars; T locks a target in the practice fort; breaking the first fort in the standard sea captures it, pays, and shows a result card with "silenced" and "In all:".
