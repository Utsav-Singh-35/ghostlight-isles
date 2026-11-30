# Design Document: kraken

## Overview
`src/sim/kraken.ts` holds the clock and the tentacle rules. `battle.ts` spawns tentacles for sieges whose setup asks for a kraken, steps them after movement each tick, and treats risen ones as targets. `src/server/kraken.ts` starts and settles fights.

## Data
- `KRAKEN` (balance.ts):
  - The clock: 660 s period, 150 s up, 300 s offset from the Blood Moon's clock, 70% chance.
  - By level 1 to 5: tentacles 4 / 5 / 6 / 7 / 8, health 90 / 120 / 150 / 185 / 220, squeeze 5 to 13 per second, slap 10 to 22.
  - Slap reach 16 m every 3 s; first rise at 3 s, then every 7 s; hit radius 2.6 m.
  - Time limit 180 s. Pay 250 to 800 gold and 30 to 80 ectoplasm.
- `BattleSetup.kraken?: { level }`, kept by `sanitizeSetup` for sieges only and clamped to 1–5.
- `BattleState.tentacles: Tentacle[]` with `{ id, x, z, hp, maxHp, riseTick, grip, slapCooldown, cut }`.
- `BattleResult.tentaclesCut?` and `tentaclesTotal?`, present only when tentacles exist.
- `Stats.krakenSlain?`; missing means 0.

## Rules
- **Clock:** `krakenAt(now)`: index = floor((now − offset) / period). `krakenRises(index)` draws one number from `createRng(mixSeed(0x6b72616b, index))`. `active` is true from the window's start for its duration, only if it rises. `nextStart` is the next window that rises.
- **Level:** `krakenLevel(home, slain) = clamp(round(home) + floor(slain / 2), 1, 5)`.
- **Spawn:** `spawnTentacles(level, radius, towers, seed, firstId)`:
  - Draws from its own stream, `createRng(seed ^ 0x6b72)`.
  - Tentacle i stands at radius x 1.02 beside tower i mod n (evenly round the island when there are no towers), plus or minus 0.25 rad.
  - Its ids come after every other id in the battle.
- **Each tick, after the ships move:**
  1. A tentacle at 0 health is cut, with a `cut` event.
  2. Before its rise tick it does nothing; on that tick it rises, with a `tentacle` event.
  3. It keeps its grip while the gripped structure stands. Otherwise it grips the nearest standing structure: not a mine or a bonus target, and the keep only when nothing else stands, with ties going to the lower id.
  4. It takes squeeze x tick seconds of health from its grip.
  5. When its slap is ready, it hits the nearest of the player's ship, escorts and gunboats within 16 m (a `slap` event).
- **Targets:** risen, uncut tentacles join the player's targets and the towers' targets in a siege as `living` targets (2.6 m radius). The mortar and rockets choose them like structures when there is no lock.
- **End:** a siege ends `repelled` only when every ghost ship is sunk and every tentacle cut, `overrun` when the keep falls, and `dawn` at the limit.

## Server and client
- `POST /kraken/fight`: needs an afloat ship and the kraken up and unclaimed. It claims the window and stores a pending battle (`kind: 'kraken'`). The setup is the captain's siege setup with no ghost ships, no boarders, the kraken at their level and a 3:00 limit.
- `POST /kraken/finish { id, inputs }`: replays the battle. A win pays the level's reward up to the caps, adds 25 infamy and counts a kraken slain. Either way it writes a report.
- **Client:**
  - **Notice:** a "Fight the kraken" notice (waiting behind the ghost fleet). The title screen's "Fight the kraken" button starts `practice-kraken`.
  - **HUD:** tentacle health bars and a tip, and cannonballs loaded, not Salt Shot.
  - **Drawing:** curved, swaying tentacles that curl over their grip and sink when cut, with splashes, slaps and cut bursts.

## Error handling
| Case | Reply |
|---|---|
| The ship is in the Locker | 409 "Your ship lies in Davy Jones' Locker. Escape it first." |
| The kraken isn't up | 409 "The kraken sleeps. It rises again later." |
| Already fought this window | 409 "You have already fought the kraken this time." |
| A finish for another fight, or twice | 409 "That fight is already over." |

## Replays
Tentacles draw on their own random stream and take ids after everything else, so they never move another id or random number. A setup without `kraken` has no tentacles and no kraken result fields, and `kraken` is ignored outside sieges. Example tests check both.

## Correctness properties
**Property 1: The clock is shared and steady.** *For any* time, `krakenAt` says the kraken is up only inside a window that has one, for exactly its duration, and `nextStart` is the start of a later window that has one. Validates Requirement 1.1.
**Property 2: Tentacles rise in turn and are only hit once up.** *For any* kraken battle and inputs, no tentacle loses health before its rise tick, and rise ticks follow the schedule. Validates Requirement 2.1.
**Property 3: Tentacles squeeze the keep last.** *For any* kraken battle, a tentacle grips the keep only on ticks when no other structure that can be squeezed stands. Validates Requirement 2.2.
**Property 4: The fight ends by its rules and replays exactly.** *For any* kraken battle and inputs, a repelled result means every tentacle is cut, an overrun means the keep fell, and the replay matches the live battle. Validates Requirements 2.4, 2.5.
**Property 5: One fight per window, paid on a win.** The server starts a kraken fight only while the kraken is up, once per window, and pays and counts only a win from its own replay. Validates Requirements 1.3, 3.1.

## Testing strategy
- `src/sim/kraken.test.ts`:
  - Property 1: 200 random times between 2023 and 2030.
  - Properties 2 to 4: 30 random kraken sieges (levels 1 to 5, random towers, 0 or 1 ghost ship) with random firing plans, checked every tick.
  - Example tests: the keep-last case (a shrunk counterexample: two tentacles in one tick), a siege without a kraken, and a broadside cutting a risen tentacle.
- `src/server/events.test.ts`: Property 5 through the handler. It refuses while the kraken sleeps, starts once while it's up, refuses a second start, and pays nothing for a loss.
- Smoke test: in the practice fight tentacles rise in turn, and the Black Spot marks one.
