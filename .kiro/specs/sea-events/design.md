# Design Document: sea-events

## Data
- `SEA` in balance.ts. `Profile.maps?`, `Profile.claimed?` (event ids taken, newest 60), new optional `Stats` counts.
- `BattleMode` gains `ambush`: assault rules with no keep, no defenses, no troops; ghosts always hunt; ends `repelled`, `sunk` or `dawn`.
- Ids: `fog:<round>:<bank>`, `drift:<round>:<index>`, maps get a random id.

## Rules
`sea.ts` works out fog banks (each on its own circle round Last Light), whether a bank holds an ambush this round, drifters (on a 40 m loop at least 90 m off any island), what a drifter holds from a roll, ambush and guardian fleets by the sea's fort level, map riddles and dig spots. The server takes its rolls from `ctx.random`, accepts the round before too (20 s grace), and marks each event claimed when it starts.

## Correctness properties
**Property 1: The sea is the same for everyone.** *For any* world seed and time, fog banks and drifters are fully determined by them: computed twice they are equal, there are six banks and three drifters, banks stay inside the world and drifters stay clear of every island. Validates Requirements 1.1, 2.1.
**Property 2: A drifter's find follows the odds.** *For any* roll in [0, 1), `drifterFind` gives loot below 0.5, a map below 0.75 and a trap above. Validates Requirement 2.3.
**Property 3: Maps read as riddles and fit.** *For any* rolls, a new map names a haunted island, its riddle has three lines and never spells the full name, its dig spot lies off the shore and a captain never holds more than three. Validates Requirements 3.1, 3.2.
**Property 4: Ambushes end by their rules and replay exactly.** *For any* ambush and inputs, there is no keep, the battle ends only as repelled (every ghost sunk), sunk or dawn, and the replay matches. Validates Requirements 4.1, 4.2.
**Property 5: Each sea event is taken once.** The server starts a fog ambush only from a bank that holds one, once per round; boards each drifter once; digs only maps held, and pays a chest only for a win, removing the map. Validates Requirements 1.3, 2.2, 3.3, 4.3.
