# Design Document: Island capture

## Overview
`sim/world.ts` gives each haunted island a fort level, `sim/layout.ts` builds its fort and battle setup, and `server/capture.ts` hands out and settles fort battles. `sim/puzzle.ts` holds the Lantern Lines puzzle, which only the Locker escape uses now. The numbers live in `src/sim/balance.ts`, mostly in `FORTS`. Two client distances live in UI code instead: the 140 m attack range (`ATTACK_RANGE` in `src/game/app.ts`) and the 350 m label range (`LABEL_RANGE` in `src/ui/labels.ts`).

## Data
- `FORTS` (balance.ts): `levels` 5 and `levelReach` 900 m, then by level `islandRadius`, `towers`, `slots`, `mines`, `towerLevels`, `keepLevel`, `catapultShare`, `ghosts` and `timeLimitSeconds` (the table under Rules). `vaults`, `powderStores` and `vaultGold` belong to the fort-assault spec.
- `REWARDS`: `captureGold` and `captureEctoplasm` by level, `infamyPerCapture` 25. `ECONOMY.tributePerMinute` 12.
- `PUZZLE`: `size` 5, `totems` 3, `decoys` 4, `minPath` 9, `minTurns` 3, `attempts` 400.
- `WORLD`: `defaultSeed` `ghostlight-2026` and `islandCount` 14, so the haunted islands have ids 1 to 13. The first haunted island lies 220 to 280 m from Last Light, within 20° of the starting heading.
- `Island { id, name, kind: 'home' | 'haunted', x, z, radius, seed }` and `FortLevel = 1 | 2 | 3 | 4 | 5`.
- `fortSetup` returns a `BattleSetup`: `{ seed, mode: 'assault', island: { radius, living: false, level, seed, slotCount, mineSlotCount }, defenses, loadout, fleet, timeLimitSeconds, extras, party, garrison, walls }`. A captain cursed by The Veil also gets `modifiers: { startHull: 0.7 }`.
- `Profile.captured` (island ids), `tributeAt`, `infamy` and `stats.captures`. A pending capture is `profile.battle = { id, kind: 'capture', setup, puzzleSeed: 0, target: '<island id>', startedAt }`.
- Older saves: `captured` and `tributeAt` have been in every profile since its first version. A `puzzle` ticket left over from before battle-only captures has no setup; `/captures/finish` refuses it and the next start replaces it. A missing `maps` or `cursed` means none.

## Rules

### Fort levels
`fortLevelAt(distance)` in `sim/world.ts` turns an island's distance from Last Light into a level: `1 + floor(min(0.9999, (distance / FORTS.levelReach)²) × 5)`. Squaring the share spreads the levels by area, so each level covers about a fifth of the sea and the first island (220 to 280 m ahead) is always level 1. `generateWorld` picks a distance first, then a shore radius from `FORTS.islandRadius` for that level, so harder islands are visibly bigger. `fortDifficulty(island)` in `sim/layout.ts` reads the level back from the island's position.

| Level | Island radius | Towers (slots) | Tower levels | Catapult chance | Mines | Keep level | Island ghosts | Time limit | Base pay |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 26 to 34 m | 3 (5) | 1 | 0% | 0 | 1 | none | 150 s | 300 gold, 10 ectoplasm |
| 2 | 32 to 42 m | 4 (6) | 1 to 2 | 15% | 1 | 1 | 1 at level 1 | 165 s | 450 gold, 18 ectoplasm |
| 3 | 38 to 50 m | 5 (7) | 2 | 25% | 2 | 2 | 2 at level 1 | 180 s | 650 gold, 28 ectoplasm |
| 4 | 46 to 58 m | 6 (8) | 2 to 3 | 30% | 3 | 3 | 2 at level 2 | 195 s | 900 gold, 40 ectoplasm |
| 5 | 54 to 66 m | 7 (9) | 2 to 3 | 30% | 3 | 3 | 3 at level 2 | 225 s | 1200 gold, 55 ectoplasm |

Level 5 started with level-3 towers, 4 mines, level-3 ghosts and 210 s; the balance report showed a fully refitted ship winning 1 run in 12, so it was softened to the numbers above.

### The fort
`fortLayout(island)` draws from `createRng(island.seed ^ 0x5f0f)`:
1. It picks `FORTS.towers` of the level's `FORTS.slots` tower slots.
2. The first tower is a Cannon Tower. Each later one is a Bone Catapult with chance `FORTS.catapultShare`; otherwise it is a Cannon Tower 45% of the time and a Spirit Lantern the rest.
3. Each tower's level is drawn evenly from `FORTS.towerLevels`. `FORTS.mines` mines float at the lowest of those levels, with at least 3 mine slots.
4. Treasure vaults and powder stores take shuffled places on the treasure ring (fort-assault spec).
5. The keep is at `FORTS.keepLevel`.

`fortSetup(island, loadout, seed, party)` turns the layout into the battle: mode `assault`, `living: false`, the island ghosts as `fleet` (`FORTS.ghosts`), the dawn clock `FORTS.timeLimitSeconds`, the bonus targets as `extras`, the attacker's `party`, the fort's ghost troops (`TROOPS.fortGarrison`) and the walls and gate from `fortWalls` (landing-parties spec). The server and the practice battle on the title screen both call it, so they fight the same fort.

Island ghosts are an assault's `fleet` (see the combat spec, Requirement 3.5): they rise on a ring around the island, hunt the attacker and fire only at the player's ship.

### Capturing
1. `/captures/start` checks the island id, the method, that the island isn't already captured and that the ship is afloat. It builds `fortSetup` from the standard sea's island, `loadoutOf(profile)`, the troops aboard and a seed from `ctx.random()`. A captain cursed by The Veil gets `modifiers: { startHull: 0.7 }` and loses one cursed attack in the same save (blood-moon-bargains spec).
2. `/captures/finish` replays the stored setup with the sent inputs and runs `afterBattle`: crew wear, sinking and lost troops apply whether the fort fell or not.
3. If the replay destroyed the keep and the island isn't captured yet:
   1. Settle tribute for the islands already held (`collectTribute`).
   2. Pay `captureRewards(replay, level)`: the base `REWARDS.captureGold` and `REWARDS.captureEctoplasm` for the level, plus the parts the fort-assault spec adds. `earn` stops at the storage caps.
   3. Add the island to `captured`. With the first island, tribute starts counting now (`tributeAt`).
   4. Add `REWARDS.infamyPerCapture` infamy and count the capture.
   5. With chance `SEA.mapFromCapture` (40%), if the captain holds fewer than `SEA.maxMaps` maps, add a treasure map (sea-events spec).
   6. Write the report "<name> is yours": "You broke the level N fort. +G gold, +E ectoplasm."
4. A battle that doesn't destroy the keep captures nothing and pays nothing.
5. **Tribute:** each captured island pays `ECONOMY.tributePerMinute` gold for every whole minute since `tributeAt`, up to the cap, whatever its level (persistence spec).

### Lantern Lines
`src/sim/puzzle.ts` (pure), used by the Locker escape:
```ts
type CellKind = 'empty' | 'mirror' | 'totem' | 'rock';
type Orientation = 0 | 1; // 0 is '/', 1 is '\'
interface Puzzle { size: number; sourceRow: number; cells: CellKind[]; start: Orientation[]; solution: Orientation[] }
generatePuzzle(seed): Puzzle
trace(puzzle, orientation): { steps: TraceStep[]; lit: number[]; blocked: boolean; exited: boolean }
isSolved(puzzle, orientation): boolean
sanitizeOrientation(puzzle, raw: unknown): Orientation[]
totemsOf(puzzle): number[]
reflect(orientation, dir): Dir
```
Generation walks a beam from the source with a seeded random number generator, turning at some cells (which become mirrors set to make that turn) and never revisiting a cell. Totems go on straight cells of the path; rocks and decoy mirrors go off the path. The start layout flips path mirrors until the puzzle is unsolved. A reflection maps direction (dr, dc) to (−dc, −dr) for `/` and (dc, dr) for `\`.

In more detail:
- `generatePuzzle` seeds `createRng(seed ^ 0x1a7e)` and makes up to `PUZZLE.attempts` attempts, then tries fixed seeds, so every seed gets a puzzle.
- An attempt is kept only if its beam leaves the grid after at least `minPath` cells and `minTurns` turns, `PUZZLE.totems` totems fit on its straight cells, its solution lights them all, and its start can be left unsolved. `PUZZLE.decoys` decoy mirrors and two rocks go off the path.
- `trace` stops at a rock (`blocked`), at the edge (`exited`) or after size² × 4 steps. `isSolved` is true when the trace lights every totem.
- `sanitizeOrientation` keeps a 1 only on mirror cells and makes every other value 0, so a sent layout can't turn a rock or a totem.

## Server and client
```mermaid
sequenceDiagram
  participant P as Player
  participant G as Game
  participant S as Handler
  P->>G: near a haunted island, press 1
  G->>S: POST /captures/start { islandId }
  S-->>G: { profile, ticket: { id, setup, islandId } }
  G->>P: the fort battle
  P->>G: finishes, retreats, sinks or dawn comes
  G->>S: POST /captures/finish { id, inputs }
  S->>S: runBattle(setup, inputs)
  S-->>G: { profile, outcome: { won, islandId, result, rewards } }
```
`/captures/start` accepts an optional `method`, and refuses anything but `"fort"`. The server uses the standard sea (`WORLD.defaultSeed`), so island ids, levels and seeds are the same for everyone.

| Route | Checks | Does |
|---|---|---|
| `POST /captures/start { islandId, method? }` | `islandId` a whole number from 1 to 13; `method` missing or `"fort"`; the island not yet yours; the ship afloat | Stores a `capture` battle (Capturing, step 1), replacing any battle still pending |
| `POST /captures/finish { id, inputs }` | `id` names the pending `capture` battle | Replays and settles it (steps 2 to 4). `rewards` holds `gold`, `ectoplasm`, the reward `lines`, `full` and sometimes a `map` riddle |
| `POST /collect` | none | Pays tribute; answers `{ profile, gold, cleansed, now }` |

The client (`src/game/app.ts` and `src/ui/`):
- **Prompt:** within 140 m of a haunted island's shore (`ATTACK_RANGE` in `app.ts`), the prompt "<name>, haunted" shows `fortDetail`, for example "Fort level 1 of 5: 3 towers. Break it within 2:30 for 300 gold and 12 gold a minute.", and offers "Attack the fort" on key 1. Clicking the island's label opens the full fort report (fort-assault spec).
- **Labels:** "Haunted · fort L" with its toughness stars and distance; "Yours" for captured islands; "Your home" for Last Light.
- **Battle:** "Assault on <name>, a level L fort". The clock reads "m:ss until dawn" and, in the last 30 s, turns urgent and adds ": the fort must fall before the sun rises".
- **Result:** a win shows "<name> is yours" with a line for each part of the reward, "In all: +G gold, +E ectoplasm" (adding "(your storage is full, so some was left behind)" when the caps cut it) and "It pays 12 gold a minute in tribute." A loss shows "<name> stays haunted".
- **Captured islands:** warm lantern light instead of ghost lights, the fort's defenses drawn as rubble, and the prompt "<name>, yours": "Pays 12 gold a minute in tribute."
- **Tribute:** every 60 s, while the captain holds an island, the client calls `/collect` and toasts "+N gold in tribute from your islands".
- **Custom seed:** with `?seed`, no island shows as yours, fort reports don't open, and the prompt says "Captures need the standard sea. Remove ?seed from the address to play for real."

## Fort graphics
`addFort` in `render/fortMeshes.ts` adds a haunted fort to a merged mesh, in a style and stone chosen from the island's seed. `fortStyle(level, seed)` gives a wooden palisade (levels 1 and 2 only), a ruin, a curtain wall or a star fort (mostly at levels 3 to 5). The corners and gate come from `fortWalls`, the same ones the battle's troops use: a star fort points a bastion at each tower slot, the others have 5 + level sides. Wall height, thickness and turret size grow with the level, and so do the braziers, gibbets and beach clutter. The keep is a ghost spire at levels 1 and 2, a broken lighthouse at level 3 and a skull tower at levels 4 and 5 (`hauntedKeepGeometry`), scaled by keep level. The open sea shows every haunted island's fort and keep in one merged mesh (`haunted-forts`), with its towers and treasure, which turn to rubble once captured. The battle view adds rocks, graves and dead trees as instanced props.

## Error handling
| Case | Status and message |
|---|---|
| `islandId` isn't a whole number from 1 to 13 (Last Light is 0) | 400 `"islandId" must be a whole number from 1 to 13.` |
| A `method` other than `"fort"`, such as `"puzzle"` | 400 "Islands are taken by breaking their fort in battle." |
| The island is already captured | 409 "That island is already yours." |
| The ship lies in the Locker | 409 "Your ship lies in Davy Jones' Locker. Escape it first." |
| A finish whose `id` is missing or too long | 400 `"id" must be text of at most 64 characters.` |
| A finish for another ticket, a used ticket or a leftover puzzle ticket | 409 "That capture is already over." |
| The fort still stands (retreat, sunk or dawn) | Not refused: 200 with `won: false`. Result card "<name> stays haunted". |
| The storage caps cut the reward | The result card adds "(your storage is full, so some was left behind)". |
| A custom `?seed` sea | Client only: no attack action, and the prompt "Captures need the standard sea. Remove ?seed from the address to play for real." |
| The selected fort is too far away | Client only: the fort report adds "Sail N m closer to attack." |
| The finish request fails | Result card "The tide turned": "The battle could not be saved. Your progress is unchanged." |
| A tribute request fails | Nothing shows; tribute waits for the next minute. |

## Replays
- **The server trusts only its own replay.** `/captures/start` builds the setup from the standard sea, the stored profile and its own seed, and stores it with the ticket. `/captures/finish` takes only `{ id, inputs }` and replays `runBattle(pending.setup, inputs)`. The capture, the reward lines and the result the card shows all come from that replay; the client never sends its live result. `runBattle` cleans the inputs (`sanitizeEvents`: malformed events dropped, ticks clamped and sorted, at most `BATTLE.maxInputEvents`) and the setup (`sanitizeSetup`).
- **A ticket replays the fort it was given.** The setup is stored whole, so a later change to `FORTS` or to the layout code changes only new tickets.
- **Older setups replay exactly.** The fields added since fort levels (`extras`, `party`, `garrison`, `walls`, `modifiers`) are optional, and `sanitizeSetup` leaves a missing one out. Island ghosts draw random numbers only when `fleet.count` is above 0, so a level-1 fort draws the same numbers as a fort from before island ghosts. Bonus targets take ids after every defense, troops draw on their own random stream (`seed ^ 0x7f00d`), and the walls and gate draw none.
- **A puzzle ticket from before battle-only captures** has no setup, so `/captures/finish` refuses it and nothing is replayed or paid.

## Correctness Properties

**Property 1: Every puzzle has a solution.** *For any* seed, the generated solution lights every totem.
**Validates: Requirements 1.1, 1.2**

**Property 2: No puzzle starts solved.** *For any* seed, the starting layout is not solved.
**Validates: Requirement 1.2**

**Property 3: The beam behaves.** *For any* seed and any mirror layout, the trace ends within size² × 4 steps, never enters a rock, and is the same every time.
**Validates: Requirements 1.3, 1.4**

**Property 4: Solved means every totem is lit.** *For any* seed and layout, `isSolved` is true exactly when the trace lights every totem, and values on non-mirror cells make no difference.
**Validates: Requirement 1.4**

**Property 5: Only a real win captures a fort.** *For any* recorded inputs, finishing a fort ticket captures the island exactly when the server's replay destroys the keep.
**Validates: Requirement 2.3**

**Property 6: Tickets are single-use and captures happen once.** *For any* sequence of start and finish calls, with any method, an island is captured at most once, a ticket is accepted at most once, only fort battles start, and Last Light can never be captured.
**Validates: Requirements 2.4, 2.5**

**Property 7: Forts get harder further out.** *For any* world seed, a haunted island further from Last Light never has a lower fort level than a nearer one, and every haunted island's radius lies inside its level's range.
**Validates: Requirements 3.1, 3.2**

**Property 8: Each level is a stronger fort.** *For any* haunted island, its battle setup has exactly the towers, tower levels, mines, keep level, island ghosts and time limit `FORTS` sets for its level, and none of them is weaker than at the level before.
**Validates: Requirements 3.3, 3.4, 3.5**

## Testing strategy
- `src/sim/puzzle.test.ts`: Properties 1 to 4, 300 runs each, over seeds from 0 to 2³² − 1. Properties 3 and 4 add random layouts of 25 zeros and ones, and Property 4 random values on the cells that aren't mirrors. Example tests: mirrors reflect the way they look, and the same seed always gives the same puzzle.
- `src/server/capture.test.ts`, through the handler with `testServer` (memory store, fake clock, seeded random numbers):
  - Property 5: 30 runs against the first island, with a server seed from 1 to 1,000,000. The inputs come from the scripted captain (port, starboard or both broadsides) or are up to 30 random input events.
  - Property 6: 25 runs of up to 14 steps. A start names an island id from −1 to 15 and a method of `"fort"`, none, `"puzzle"` or `"swim"`; a finish sends the current or the previous ticket, with a winning or a retreating plan. Only `assault` setups start, island 0 and the other methods answer 400, a used ticket answers 409, and `captured` never repeats an island or holds 0.
  - Example tests: breaking the first fort captures it and pays its level-1 reward (the reward lines equal `captureRewards` of the replay, +25 infamy, the report, then 409 for a second finish and for a new start); a `"puzzle"` start is refused and leaves no pending battle; every island in the standard sea gets its level's island ghosts and dawn clock.
- `src/sim/layout.test.ts`: Property 7 runs 200 random world seeds, plus 200 pairs of distances for `fortLevelAt`. Property 8 runs 200 random haunted islands (any distance, angle, radius and seed) with a starter loadout and a random battle seed, and also checks that `sanitizeSetup` leaves the setup unchanged. The same test then checks that no `FORTS` column falls from one level to the next and that every radius band lies inside `WORLD`'s.
- `src/server/balance.test.ts` sails the scripted captain 14 m off the shore of the standard sea's forts, firing broadsides, Witchfire and the Bat Swarm. The sea has forts of every level; a new ship takes every level-1 fort; it loses at level 3, where a refitted ship (level-2 cannons, Salt Shot and hull) wins; level 4 needs a fully refitted ship, and that ship takes every level-5 fort. A regression test keeps a level-1 fort on the biggest island (66 m) within a new ship's reach.
- Smoke test (`scripts/smoke.mjs`), in the standard sea: sailing toward the first island shows a "haunted" prompt with "Fort level 1 of 5" and no Lantern Lines button. Clicking its label opens the fort report, and pressing 1 starts the battle. A keyboard copy of the scripted captain breaks the fort; the server records the capture and pays more than the starting 600 gold, and the result card lists the guns silenced and "In all:". Screenshots 07 to 09 show the battle, the result and the warm island.
