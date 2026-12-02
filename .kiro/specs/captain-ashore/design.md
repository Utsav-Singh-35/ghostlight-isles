# Design Document: captain-ashore

## Overview
At sea the captain is a client-side walker (`ShoreWalk` in `src/sim/captain.ts`): the server never needs to know where he walks. In a battle he is part of the replayed simulation: `BattleState.captain` holds his place, and while ashore he is a `Troop` of type `captain` in `state.troops`, so enemy troops, towers, shots, Surgeons and the separation rules treat him like any troop with no new targeting code. His own moves come from the input, not from troop AI.

## Data
- `CAPTAIN` in `balance.ts`: `hp` 420, `speed` 5.2 m/s, `strikeDamage` 34, `structureDamage` 14, `reach` 2.6 m, `arc` 2.1 rad, `strikeSeconds` 0.55, `rowSeconds` 3, `rowSpeed` 9 m/s, `shoreBand` 7 m, `walkDirections` 64, `seaLandReach` 30 m, `keepRadius` 4.5 m.
- `TroopType` gains `captain`, which is not in `LIVING_TROOPS` or `TROOP_TYPES`: counts, recruiting and the shop never see it, and `cleanCounts` drops it. `TROOPS.types.captain` holds his troop stats for code that reads any troop's stats.
- `BattleSetup.captain?: boolean`. `sanitizeSetup` keeps it only as `true`, and never for an ambush. Missing means an old setup: no captain.
- `BattleState.captain: CaptainState | null`: `place`, `id` (his troop's id, 0 until he first lands), `hp` (kept between trips), `until` (the tick the jolly boat arrives), `x`, `z` (where it lands) and `fromX`, `fromZ` (where it put off, for drawing).
- `BattleInput.walk?: number` and a sixth number in `InputEvent`. `FLAG.captain` = 2048 (J: go ashore or back aboard), `FLAG.strike` = 4096 (Space); `ALL_FLAGS` widens to 8191.
- `BattleEvent` `{ type: 'captain', what, x, z }` with `what` one of `rows`, `lands`, `returns`, `aboard`, `abandons`, `falls`. Strikes are troop `strike` events with `troop: 'captain'`.
- At sea: `ShoreWalk` `{ islandId, place: 'rowing' | 'ashore' | 'returning', left, total, x, z, facing, fromX, fromZ, moving }` in world coordinates and seconds.

## Rules (each battle tick, in the order `stepBattle` runs)
1. **Helm.** The helm is manned when the captain is `aboard` or `fallen`, or the setup has no captain. Unmanned, the ship steps with rudder 0 and sail order 0, and step 2 (the player's guns, Witchfire, bats, mortar, harpoon, rockets) is skipped. The power needs the captain `aboard`.
2. **Arrivals.** `rowing` with `tick >= until`: his troop is pushed onto `troops` at (`x`, `z`), facing the island's centre, with `hp` (a new id from `nextId` the first time), and he is `ashore` (`lands`). `returning` with `tick >= until`: he is `aboard` (`aboard`).
3. **J** (`FLAG.captain`), at most one of:
   - `canGoAshore`: `aboard`, the ship afloat, and the ship within `TROOPS.landReach` of the island's collision radius (`TROOPS.boatLandReach` with a support boat afloat). He rows to `landingPoint` (the beach point at 0.95 of the beach radius on the line to the ship) for `rowTicks(distance)` = `secondsToTicks(max(CAPTAIN.rowSeconds, distance / CAPTAIN.rowSpeed))` (`rows`).
   - `canGoAboard`: `ashore`, his troop alive, the ship afloat, and `atShore` (at least the beach radius minus `CAPTAIN.shoreBand` from the centre). His troop is removed from `troops`, `hp` keeps its health, and he rows back for `rowTicks(distance to the ship)` (`returns`).
4. **On foot** (`ashore`, alive). His cutlass cooldown counts down. With a walk code, `walkStep` moves him `CAPTAIN.speed` × `TICK_SECONDS` (× `TROOPS.grabSlow` while slowed) along `walkHeading(code)` = (code − 1) / 64 × 2π: the step is pulled back inside the beach, pushed out of every standing structure (keep `TROOPS.keepRadius`, treasure 1.6 m, others 2.4 m) and dropped if `wallAllows` refuses it. He faces the walk direction. With `FLAG.strike` and the cutlass ready: he turns to the nearest enemy troop within reach (else the nearest enemy structure or gate within reach), then `strikeHits` takes every enemy troop within `CAPTAIN.reach` + 0.45 m whose bearing is within `CAPTAIN.arc` / 2 of his facing (any bearing within 0.5 m), and the nearest enemy structure (not a mine) or standing gate whose edge is within reach and inside the arc. Troops take `strikeDamage`, the structure or gate `structureDamage`. Enemy means `hostile(his side, their side, siege)`; in a siege the structures are his own.
5. **Troops.** `stepTroops` skips the captain's own turn (no AI), but he counts in every other troop's choice of foe, in Surgeons' healing and in separation. Towers aim at him as at any troop of his side (`troopTargets`), and shots deal him `TROOPS.shotDamageShare`.
6. **Sinking.** When the flagship sinks on a tick, a captain `aboard` or `returning` abandons ship: he is `rowing` to the beach point nearest the wreck for `rowTicks` (`abandons`). In a setup with a captain, a party still aboard with no landing yet rows ashore there too, landing at the same tick (Deckhands go down with the ship, as before).
7. **Falling.** When his troop is dead after the tick's damage, he is `fallen` (`falls`); his troop stays as a corpse. Dead Man's Call never raises him, and `troopLosses` never counts him.
8. **The end** (assault with a captain). `destroyed` and `time` as before; `sunk` only when the flagship is sunk and nobody fights on: the captain is not `rowing`, `ashore` or `returning`, no troop of the `player` side is alive, no landing is under way, and every escort is sunk. Old setups end `sunk` the tick the ship sinks, as before.

## At sea
- `canGoAshoreAtSea(island, ship, owned)`: the island is home or captured, and the ship is within `CAPTAIN.seaLandReach` of its shore. `startShoreWalk` rows him to the nearest beach point; `stepShoreWalk(walk, island, code, dt)` counts the boat down, then walks him like `walkStep` inside the beach and outside `CAPTAIN.keepRadius`; `returnAboard` rows him back; `stepShoreWalk` returns null when he is aboard.
- The game furls the ship's sails while he is away, points the chase camera at him with a fixed view heading (looking inland from where he landed, turned by dragging), and turns WASD into a walk code relative to that view.

## Server and client
- `fortSetup`, `raidSetup` and `siegeSetup` (and so the kraken fight and the trick) set `captain: true`; `seaAmbushSetup` does not. The practice scenarios use the same builders.
- No new routes: captures, raids and sieges replay with `runBattle`, which now reads walk codes, so the server checks the captain's fight like the rest.
- The client sends J as one tick of `FLAG.captain` per press, Space as `FLAG.strike` while held, and the walk code while he is ashore (`Keyboard.onFoot`, which also stops W and S from changing the sail order).
- The battle HUD's captain card (right column) says where he is and offers J: "Go ashore", "Back to the ship", or what to do instead ("Sail within 25 m of the shore", "Walk to the shore to go back aboard", "Your ship is lost: fight on!"). His health shows beside the hull while he is ashore. The camera follows him ashore and in the jolly boat.

## Error handling
| Case | Result |
|---|---|
| J out of reach, ship sunk, captain inland or fallen | Nothing; the captain card says why |
| J in an ambush or an old setup | Nothing |
| Walk code not a number, out of range or fractional | Rounded and clamped; not finite counts as 0 |
| Input event with other than 4, 5 or 6 numbers | Dropped by `sanitizeEvents` |
| J at sea by a haunted island | "The dead hold this shore. Take the fort first." |
| The model fails to load | One console error; the game plays on without the figure |

## Replays
Old setups have no `captain`: `state.captain` is null, the helm is always manned, no captain id is ever drawn from `nextId`, the end rule is the old one, and the new flags and walk codes are read but change nothing. Old events have four or five numbers and parse as before, with walk 0. The captain draws no random numbers; his id comes from `nextId` on the tick he first lands, which the replay reaches on the same tick from the same inputs.

## Correctness properties
**Property 1: The captain stays on his feet's ground.** *For any* battle with a captain and any inputs, while he is ashore he stays within the beach radius, never ends a tick inside a standing structure's radius or across a standing wall from where he started (unless the gate is open), and moves at most `CAPTAIN.speed` × `TICK_SECONDS` a tick. Validates Requirements 4.1.
**Property 2: He goes ashore only when he can, and the helm is unmanned while he is away.** *For any* battle and inputs, the captain starts rowing on a tick only when J was pressed and `canGoAshore` held (or the ship sank under him), starts returning only when J was pressed and `canGoAboard` held, and on every tick he is away the ship fires nothing and her sail order is 0. Validates Requirements 3.1, 3.3, 3.4, 3.5.
**Property 3: Strikes hit only enemies in front of him and in reach, once a cooldown.** *For any* battle and inputs, every troop a captain's strike hurts is an enemy within reach and inside the arc, his own side never loses health to his strikes, and two strikes are at least `CAPTAIN.strikeSeconds` apart. Validates Requirements 4.2, 4.3.
**Property 4: An assault lasts while anyone of the attacking side fights on.** *For any* assault with a captain and any inputs, the battle never ends `sunk` while the captain is rowing, ashore or returning, a party troop lives, the party is rowing in, or an escort floats; and whenever it ends `sunk`, the flagship is sunk and none of those hold. Validates Requirements 6.1, 6.2, 6.3.
**Property 5: He abandons ship the tick she sinks.** *For any* battle with a captain in which the flagship sinks while he is aboard or returning, he is rowing on that tick to a point on the beach, and lands after the distance-based time. Validates Requirements 5.1, 3.6.
**Property 6: Old setups play exactly as before.** *For any* old setup and any inputs, adding J, Space and walk codes to every input changes nothing in the battle. Validates Requirement 7.3.
**Property 7: Battles with a captain replay exactly.** *For any* setup with a captain and any inputs, the live battle and `runBattle` on the recorded events end the same, with the same state. Validates Requirement 7.1.
**Property 8: Untrusted walk codes and events are cleaned.** *For any* raw input and any raw event list, the walk code comes out a whole number from 0 to `CAPTAIN.walkDirections`, and only events of four, five or six finite numbers survive, in tick order. Validates Requirement 7.2.
**Property 9: A fallen captain isn't lost crew, and the helm comes back.** *For any* battle with a captain, the result's lost troops never include a captain, and on every tick after he falls with the ship afloat the ship answers the rudder and fires. Validates Requirements 4.5, 4.6.
**Property 10: At sea he stays on the island.** *For any* island, walk codes and step lengths from 0 to 0.1 s, `stepShoreWalk` keeps him within the beach and outside `CAPTAIN.keepRadius` of the centre, and moves him at most `CAPTAIN.speed` × dt. Validates Requirements 2.3.

## Testing strategy
- `src/sim/captain.test.ts`: fast-check builds fort assaults, raids and sieges with a captain (levels 1 to 5, parties, garrisons, escorts), and input plans of 20 to 60 segments mixing sailing toward the island, J, walk codes, Space and the old weapons, run for at most 2,400 ticks (Properties 1 to 9, 25 to 40 runs each), plus shore walks for Property 10. A fixed strong hull is set low in some runs so the ship sinks.
- Example tests: a captain who lands at a level 1 fort and cuts down a Bone Rattler; the ship sunk with the captain ashore keeps the battle going until he falls; an old setup sinking ends at once.
- `src/server/*.test.ts` already replay captures, raids and sieges through the handler, now with the captain in every setup.
- Smoke test: the practice fort lands the captain with J, walks him with W, strikes with Space and brings him back aboard.
