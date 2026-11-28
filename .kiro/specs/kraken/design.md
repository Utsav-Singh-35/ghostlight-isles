# Design Document: kraken

## Data
- `KRAKEN` in balance.ts: clock (660 s period, 150 s up, 300 s offset, 70% chance), and by level: tentacles 4 to 8, health 90 to 220, squeeze 5 to 13 per second, slap 10 to 22.
- `BattleSetup.kraken?: { level }` (sieges only); `BattleState.tentacles`. `krakenLevel` = home level + 1 per 2 krakens slain, at most 5.
- Tentacles use their own random stream (`seed ^ 0x6b72`) and take ids after everything else, so no other id moves.

## Rules
`kraken.ts` holds the clock, `spawnTentacles` and `stepTentacles`. `stepBattle` runs the tentacles after movement, adds risen ones to the player's and the towers' targets as living flesh, and ends a siege as repelled only when every ghost ship is sunk and every tentacle cut.

## Correctness properties
**Property 1: The clock is shared and steady.** *For any* time, `krakenAt` says the kraken is up only inside a window that has one, for exactly its duration, and `nextStart` is the start of a later window that has one. Validates Requirement 1.1.
**Property 2: Tentacles rise in turn and are only hit once up.** *For any* kraken battle and inputs, no tentacle loses health before its rise tick, and rise ticks follow the schedule. Validates Requirement 2.1.
**Property 3: Tentacles squeeze the keep last.** *For any* kraken battle, a tentacle grips the keep only on ticks when no other structure that can be squeezed stands. Validates Requirement 2.2.
**Property 4: The fight ends by its rules and replays exactly.** *For any* kraken battle and inputs, a repelled result means every tentacle is cut, an overrun means the keep fell, and the replay matches the live battle. Validates Requirements 2.4, 2.5.
**Property 5: One fight per window, paid on a win.** The server starts a kraken fight only while the kraken is up, once per window, and pays and counts only a win from its own replay. Validates Requirements 1.2, 3.1.
