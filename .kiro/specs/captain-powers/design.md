# Design Document: captain-powers

## Overview
A power is a field of the loadout and a flag in each tick's input. `stepBattle` handles it right after the ship's own weapons, so it can use the same target list and lock. Nothing about a power is random, so replays need no new random stream.

## Data
- `Profile.ability?: AbilityId`; missing means `blackSpot` (`abilityOf`). `Loadout.ability?`; missing means no power.
- `FLAG.ability` = 1024; `ALL_FLAGS` widens to 2047 so `sanitizeBattleInput` keeps it.
- `BattleState`: `abilityCooldown` (ticks), `abilityUntil` (tick the effect ends), `wisp` (`{x, z}` or null), `marked` (target id or 0).
- `Troop.risenUntil?`: set when raised; the troop falls again at that tick.
- `BattleEvent` `{ type: 'ability', ability, x, z, targetId, count }` for effects and sound.
- Numbers in `ABILITIES` (balance.ts): cooldown 40 s; Dead Man's Call 12 s at 60% health; Wisp 7 s at 30 m; Black Spot 10 s, x2, 110 m.

## Rules (each tick, in order)
1. Raised troops whose `risenUntil` has come fall again (a `fallen` event).
2. If X is held, a power is fitted and `abilityCooldown` is 0:
   - **Dead Man's Call:** the own side is `player` in an assault and `island` in a siege. Every troop of that side that is dead, was never raised and isn't a Deckhand gets `dead = false`, `hp = max(1, round(maxHp x 0.6))`, `cooldown = 0` and `risenUntil = tick + 12 s`. It counts as used only if at least one troop rose.
   - **Will-o'-Wisp:** the decoy goes 30 m beyond the ship along the line from the island's centre. That always counts as used.
   - **Black Spot:** the lock if it's in range (110 m + its `reach`), else the nearest candidate in range, using the same visible candidates as the broadsides (veiled ghosts can't be marked). It counts as used only if there was a target.
   - When used: `abilityUntil = tick + duration`, `abilityCooldown = 40 s` in ticks, and an `ability` event.
3. When `tick >= abilityUntil`, the decoy and the mark are cleared.
4. **Towers and ghost ships** aim from lists in which the decoy replaces the player's ship while it burns. Shots still land where they were aimed, and hit whatever is within reach there.
5. **Damage:** `hurt()` doubles what it deals to the marked id: shots, Witchfire and mines. Troop blows and powder blasts are dealt directly, so they aren't doubled.
6. **Losses:** `troopLosses` counts every troop that is dead or was raised.

## Server and client
- `POST /captain/ability { ability }`: saves the power and returns the profile. 400 "There is no such power." otherwise.
- The client sends X as `FLAG.ability` while the key is held, like every weapon. The base panel's Captain tab lists the powers with `ABILITY_TEXT`. The battle HUD's X meter shows the name and the state. The practice fort lends Dead Man's Call, the practice kraken fight the Black Spot and the practice ambush the Wisp.
- `teamOf()` draws a raised troop as `ghost`.

## Error handling
| Case | Result |
|---|---|
| Unknown power in `/captain/ability` | 400 "There is no such power.", profile unchanged |
| X while recharging | Nothing; the HUD shows the seconds left |
| X with nobody to raise, or no enemy in range | Nothing; no cooldown is spent |
| Lock on a veiled ghost | Not a candidate, so the nearest visible enemy is marked instead |

## Replays
The power reads only state that is already replayed (troops, targets, the lock in the input) and draws no random numbers. Old setups have no `ability`, so the flag is ignored and every earlier battle test passes unchanged.

## Correctness properties
**Property 1: Powers fire only when they can.** *For any* inputs, the cooldown starts only on a tick where X was pressed, the power was ready and it did something, and it never jumps while it runs. Validates Requirements 2.1, 2.6.
**Property 2: Dead Man's Call raises only your own dead, once, and they stay lost.** *For any* landing battle or siege, every raised troop was a fallen troop of the captain's own side (fallen before or during that tick) and not a Deckhand, no troop is raised twice, and the result's losses include every raised troop. Validates Requirement 2.2.
**Property 3: The Wisp draws every shot away from the ship.** *For any* battle, no tower or ghost ship fires with the ship as its target while the decoy burns. Validates Requirement 2.3.
**Property 4: Battles with powers replay exactly.** *For any* setup with a power and any inputs, the live battle and the server's replay end the same. Validates Requirements 3.1, 3.2.
**Property 5: Choosing a power.** *For any* request, the server saves a power only when it is one of the three, and changes nothing else in the profile. Validates Requirement 1.1.

## Testing strategy
- `src/sim/powers.test.ts`: fast-check builds assaults with a party and sieges with a garrison and ghost boarders, and input plans that mix sailing, landing, firing and X (Properties 1 to 4, 40 runs each). There are example tests for a siege where every defender has fallen and for the Black Spot marking a tower.
- `src/server/events.test.ts`: Property 5 through the real handler, including that the next capture's loadout carries the power.
- Smoke test: X puts the Black Spot on a kraken tentacle and lights the Will-o'-Wisp in an ambush.
