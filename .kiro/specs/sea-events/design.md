# Design Document: sea-events

## Overview
`src/sim/sea.ts` works out every sea event from the world seed and a time, and builds ambush setups. `battle.ts` gains the `ambush` mode. `src/server/sea.ts` checks and starts the fights and pays from the replay. On the client, `src/game/events.ts` decides what to show and when to spring a fight, and `src/render/seaEvents.ts` draws it.

## Data
- `SEA` (balance.ts) holds every number below.
- `Profile.maps?: TreasureMap[]` (`{ id, islandId, angle }`); missing means none.
- `Profile.claimed?`: the event ids taken, keeping the newest 60.
- Optional `Stats`: `driftersBoarded`, `treasuresDug`, `ambushesWon`; missing means 0.
- `BattleMode` gains `ambush`. `sanitizeSetup` gives an ambush no defenses, no extras and no troop fields.

## Rules
- **Rounds:** `seaWindow(now) = floor(now / 300 s)`.
- **Fog banks:** `fogBanksAt(seed, now)`. Bank i has a distance from Last Light (300 to 880 m), a start angle, a radius (70 to 120 m) and a drift speed (1.5 to 3.5 m/s, either way round) from `createRng(mixSeed(seed, 0xf06b))`. It circles Last Light at that speed, reduced modulo its period first so large clocks stay precise.
- **Armed:** `bankHoldsAmbush(seed, bank, round)` draws from `createRng(mixSeed(mixSeed(seed, 0xa3b5), round x 16 + bank))` against `ambushChance` 0.5.
- **Drifters:** `driftersAt(world, now)`. Drifter k of a round gets its own stream. It picks a loop centre 260 to 900 m out, trying up to 20 times to stay 90 m clear of every island, and circles a 40 m loop at 1.2 m/s.
- **Finds:** `drifterFind(roll)` gives loot below 0.5, a map below 0.75 and a trap above.
- **Ambush fleets:**
  - By sea level 1 to 5, `ambushFleet` gives 2 / 2 / 2 / 3 / 3 ships at level 1 / 1 / 2 / 2 / 3.
  - `guardianFleet` gives 1 / 1 / 2 / 2 / 3 at 1 / 1 / 2 / 2 / 3, by the treasure island's fort level.
- **Maps:** `newMap(world, id, rollIsland, rollAngle)` picks a haunted island and a shore angle. `mapClue` gives three lines:
  - a bearing (`compassWord`) and a distance rounded to 100 m;
  - the name with about 45% of its letters after the first torn out (`tornName`, seeded by the island);
  - the shore.

  `digSpot` lies 10 m off that shore, and `markSpot` at 82% of the island's radius.
- **The ambush mode** plays by the assault rules, with these differences:
  - No keep: its id is skipped, so the ids of everything else stay.
  - The ship starts 80 m from the reef's edge.
  - Ghosts start on the orbit ring and hunt with unlimited reach.
  - No landing, because there is no party.
  - It ends `sunk`, `repelled` (every ghost sunk) or `dawn`. Retreat works as in an assault.

## Server and client
| Route | Checks | Does |
|---|---|---|
| `POST /sea/ambush { bank }` | bank 0–5; ship afloat; the bank armed and unclaimed this round or the round 20 s ago | claims `fog:<round>:<bank>`, starts an `ambush` at the bank's sea level |
| `POST /sea/board { id }` | ship afloat; the drifter afloat now or 20 s ago; unclaimed | claims it, counts a drifter, rolls the find: loot (earned up to caps), a map, or a trap (an `ambush` targeting the drifter) |
| `POST /maps/dig { mapId }` | ship afloat; the map held | starts an `ambush` round the treasure island with its guardians, targeting `map:<id>` |
| `POST /sea/finish { id, inputs }` | the pending ambush matches | replays; pays wreck loot (40 cursed gold, 8 ectoplasm each); a win pays the chest and removes the map, or 60 gold; counts and reports |

Captures (40%) and raids with stars (25%) also grant maps. Every roll comes from `ctx.random`.

The client:
- **Fog:** draws fog banks as drifting billboards, and thickens the scene's fog by depth. Ghost-lights show in armed banks within 120 m of the edge, faint or (under a flare) bright. An ambush springs at depth 0.6 unless the page is `?calm`.
- **Drifters and maps:** drifters show within 120 m or under a flare. The prompts are "Board her" (1) and "Dig for the treasure" (2), and the Captain's Log has a Maps tab with the riddles.
- **Attention:** only one sea event asks for attention at a time.

## Error handling
| Case | Reply |
|---|---|
| The fog bank isn't armed, or was fought this round | 409 "The fog is empty now." |
| The drifter has drifted off | 409 "That ship has drifted off into the fog." |
| The drifter was searched | 409 "You have already searched that ship." |
| No such map | 404 "You don't hold that map." |
| The ship is in the Locker | 409 "Your ship lies in Davy Jones' Locker. Escape it first." |
| A finish for another fight, or twice | 409 "That fight is already over." |
| Flare recharging | "The next flare is ready in N s." (client only) |

## Replays
Sea events never enter a battle's random numbers. The ambush is a new mode, and assault and siege behave as before (`mode !== 'siege'` is the old `mode === 'assault'` for both). Every earlier battle test passes unchanged.

## Correctness properties
**Property 1: The sea is the same for everyone.** *For any* world seed and time, fog banks and drifters are fully determined by them: computed twice they are equal, there are six banks and three drifters, banks stay inside the world and drifters stay clear of every island. Validates Requirements 1.1, 2.1.
**Property 2: A drifter's find follows the odds.** *For any* roll in [0, 1), `drifterFind` gives loot below 0.5, a map below 0.75 and a trap above. Validates Requirement 2.3.
**Property 3: Maps read as riddles and fit.** *For any* rolls, a new map names a haunted island, its riddle has three lines and never spells the full name, its dig spot lies off the shore and a captain never holds more than three. Validates Requirements 3.1, 3.2.
**Property 4: Ambushes end by their rules and replay exactly.** *For any* ambush and any inputs that don't retreat, there is no keep, no structure and no troop, the battle ends only as repelled (every ghost sunk), sunk or dawn, and the replay matches. Validates Requirements 4.1, 4.2.
**Property 5: Each sea event is taken once.** The server starts a fog ambush only from a bank that holds one, once per round; boards each drifter once; digs only maps held, and pays a chest only for a win, removing the map. Validates Requirements 1.3, 2.2, 3.4, 3.5, 4.3.

## Testing strategy
- `src/sim/sea.test.ts`:
  - Properties 1 to 3: 200 runs each, over the standard sea and random times or rolls.
  - Property 4: 30 random ambushes, at sea and on a treasure beach, at sea levels 1 to 5. The setups have a defense and a party slipped in, to show they're ignored, and the input plans hold L down throughout.
  - An example test pins the fleet tables.
- `src/server/events.test.ts`: Property 5 through the handler, with an empty bank, an armed bank fought then refused, every drifter boarded once, and an unknown map refused.
- Smoke test: the sea holds 6 banks and 3 drifters, F fires a flare, the practice ambush has no structures, and Retreat sails clear.
