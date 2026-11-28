# Design Document: captain-powers

## Data
- `Profile.ability?: AbilityId`; missing means `blackSpot`. `Loadout.ability?`.
- `FLAG.ability` (1024). `BattleState.abilityCooldown`, `abilityUntil`, `wisp`, `marked`.
- `Troop.risenUntil?`: a raised troop fights until this tick, then falls again.
- Numbers in `ABILITIES` (balance.ts): cooldown 40 s; Dead Man's Call 12 s at 60%; Wisp 7 s, 30 m; Black Spot 10 s, x2, 110 m.

## Rules
- The power is checked after the ship's weapons each tick. Dead Man's Call raises side `player` in an assault, the garrison (`island`) in a siege. Old setups have no power and play as before.
- The decoy replaces the ship in the target lists that towers and ghost ships aim from; shots still hit whatever they land on.
- Losses count every troop that died, raised or not.

## Correctness properties
**Property 1: Powers fire only when they can.** *For any* inputs, the cooldown starts only on a tick where X was pressed, the power was ready and it did something, and never while the cooldown runs. Validates Requirement 2.1.
**Property 2: Dead Man's Call raises only your own dead, once, and they stay lost.** *For any* landing battle, every raised troop was a fallen troop of the captain's side, no troop is raised twice, and the result's losses include every raised troop. Validates Requirement 2.2.
**Property 3: The Wisp draws every shot away from the ship.** *For any* battle, no tower or ghost ship fires with the ship as its target while the decoy burns. Validates Requirement 2.3.
**Property 4: Battles with powers replay exactly.** *For any* setup with a power and any inputs, the live battle and the replay end the same. Validates Requirement 3.1.
**Property 5: Choosing a power.** *For any* request, the server saves a power only when it is one of the three, and changes nothing else. Validates Requirement 1.1.
