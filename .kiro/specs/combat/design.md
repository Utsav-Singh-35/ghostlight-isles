# Design Document: Combat

## Overview
`src/sim/battle.ts` holds a pure battle simulation that steps at the fixed 30 ticks per second. A battle is fully described by a `BattleSetup` (seed, mode, island, defenses, the player's loadout, the ghost fleet and the time limit) and the player's input events. The client runs the battle live and records its inputs; the server runs `runBattle(setup, events)` and trusts only its own result.

```mermaid
flowchart LR
  K[Keyboard] --> R[game/battleRunner.ts]
  R -->|BattleInput per tick| S[sim/battle.ts stepBattle]
  R -->|input events| B[backend: finish battle]
  B -->|runBattle setup + events| S2[same sim on the server]
  S --> V[render/battleLayer.ts]
  S --> H[ui/battleHud.ts]
```

## Data
```ts
type BattleMode = 'assault' | 'siege' | 'ambush';          // ambush: sea-events spec
type CrewState = 'none' | 'living' | 'ghost';
type DefenseType = 'cannonTower' | 'spiritLantern' | 'boneCatapult' | 'mine';
interface PlacedDefense { type: DefenseType; level: 1 | 2 | 3; slot: number }
interface Loadout {
  hull: number; cannon: number; salt: number; barrel: number; bats: number; mortar: number;
  gunner: CrewState; navigator: CrewState;
  boats?: number; shipClass?: ShipClass; escorts?: ShipClass[];   // landing-parties, fleet
  harpoon?: number; rockets?: number; ability?: AbilityId;        // fleet, captain-powers
}
interface BattleSetup {
  seed: number; mode: BattleMode;
  island: { radius: number; living: boolean; level: number; seed: number; slotCount: number; mineSlotCount: number };
  defenses: PlacedDefense[]; loadout: Loadout;
  fleet: { count: number; level: number }; timeLimitSeconds: number;
  extras?; party?; garrison?; walls?; boarders?; modifiers?; kraken?;   // later specs
}
interface BattleInput { rudder: number; sailLevel: number; flags: number; target?: number }
// flags: 1 port, 2 starboard, 4 barrel, 8 bats, 16 salt, 32 retreat;
// later specs add 64 mortar, 128 land, 256 harpoon, 512 rockets, 1024 ability
type InputEvent = readonly [tick: number, rudder: number, sailLevel: number, flags: number, target?: number];
```

- `BattleState` holds the tick and its `limit`, the ships' random number state (`rng`), the player and the ghosts (each a `Combatant`), the `Structure`s, the shots in flight, the burning zones, the weapon cooldowns, `revealUntil` (the Bat Swarm), `nextId`, the last tick's `events` and the `result`. Later specs add troops, support boats, escorts, tentacles and the captain's power.
- `BattleResult` has `reason`, `ticks`, `destruction`, `keepDestroyed`, `stars`, `shipSunk`, `ghostsSunk`, `ghostsTotal`, `hull` and `maxHull`. An assault ends `destroyed`, `sunk`, `retreat` or `time`; a siege ends `repelled`, `overrun` or `dawn`. Later specs add `lost` (landing-parties) and `tentaclesCut` and `tentaclesTotal` (kraken).
- Missing fields: a loadout without `mortar` has no mortar (level 0). Without `boats`, `escorts`, `harpoon`, `rockets` or `ability` it has none of those, and without `shipClass` it is a brig. A setup without the later fields has no bonus targets, troops, walls, boarders, bargain modifiers or kraken. An input event of four numbers has no lock.

Structures stand on a ring of slots at `LAYOUT.slotRing` (60%) of the island's radius; mines float on a ring `LAYOUT.mineMargin` outside the island's collision circle. Slot positions come from `slotPosition` and `mineSlotPosition` in `sim/layout.ts`, so the renderer and the simulation always agree. The keep stands at the centre with `DEFENSES.keep.hp` health for the island's level. A mine has 1 health.

## Rules

### Setting up (`createBattle`)
1. The setup is cleaned (see Error handling).
2. Ids go in a fixed order: the keep, the defenses, the bonus targets, the player and the ghosts. Troops, support boats, escorts and tentacles from later specs come after them.
3. Each defense's first shot waits 0.4 to 1.4 s.
4. The player starts at half sail and `BATTLE.startSpeed`. In an assault it starts `BATTLE.playerSpawnDistance` out, heading for the island; in a siege, `BATTLE.siegeSpawnMargin` off the shore, sailing along it.
5. A siege's ghosts start `GHOSTS.spawnRadius` out, heading in; an assault's start on the ring, sailing along it. Every other ghost circles the opposite way, and each fires first after 1 to 2.5 s.

### Each tick (`stepBattle`)
1. Retreat (flag 32) ends an assault, or an ambush, at once. A siege ignores it.
2. Which ghosts are revealed is worked out now, before anything moves. Towers aim by it this tick.
3. Ships move. The player's ship steps with `stepShip` and its class's stats, and every ghost with `GHOST_SHIP`, at `GHOSTS.slowFactor` of its top speed while slowed. Then `resolveCollisions` keeps each ship inside the arena and off the island. Siege ghosts steer onto the ring. An assault's ghosts patrol the ring and hunt the player once it comes within `GHOSTS.guardReach` of the ring, closing to `GHOSTS.huntDistance` and circling it.
4. The landing party, ghost boarders, troops, support boats, escorts and the kraken's tentacles move and act (later specs).
5. The player's weapons fire if held and ready.
   - A broadside fires `WEAPONS.cannon.balls` for the cannons' level (plus the ship class's extra) along that side. Each ball is aimed, with a lead, at the nearest hostile target within `WEAPONS.cannon.range` and inside `BATTLE.firingArc` (55°) either side of the beam, or 30 m straight out when there is none, then scattered by `WEAPONS.cannon.spread`.
   - The keep counts as in range from `BATTLE.keepReach` further out, because it stands at the heart of the island. Broadsides never aim at veiled ghosts.
   - That side then reloads for `WEAPONS.cannon.reloadSeconds` × `WEAPONS.gunnerReload`.
   - With Salt Shot loaded, the balls are `salt` shots with `WEAPONS.salt.damage`.
   - The Witchfire Barrel lands `WEAPONS.barrel.throwDistance` astern after `WEAPONS.barrel.flightSeconds` and becomes a burning zone.
   - The Bat Swarm reveals every ghost and mine for `WEAPONS.bats.revealSeconds`.
   - The mortar, harpoon, rockets and the captain's power fire here too (later specs).
6. Each standing tower with a target in range fires at the nearest hostile one. Spirit Lanterns may aim at any ghost, the others only at revealed ones. Cannon Towers and Spirit Lanterns lead moving targets. Bone Catapults lob at where the target is (±2 m), only between their `minRange` and `range`, with a splash.
7. Ghost ships fire bolts at the nearest target within `GHOSTS.range`: in a siege the nearest standing structure or the player's ship, in an assault only the player's ship.
8. Shots land when their flight time ends. A single-target shot hits the nearest hostile entity whose hit circle (`BATTLE.shipHitRadius`, `BATTLE.structureHitRadius`) contains the landing point; an area shot hits every hostile entity within its splash plus the entity's hit radius. Damage = base damage × the multiplier for the shot type against the target class (`DAMAGE_VS`). Salt Shot that hits a ghost slows it for `WEAPONS.salt.slowSeconds`.
9. Burning zones hurt every hostile entity within their radius (plus half its hit radius) by `dps × TICK_SECONDS`.
10. A mine with a hostile ship within `DEFENSES.mine.triggerRadius` explodes, hurting every hostile ship within `DEFENSES.mine.splash`, and is destroyed.
11. Structures at 0 health are destroyed, and ships at 0 health sink and stop.
12. End conditions are checked (Requirement 4), and the island is scored by `scoreIsland`.

"Hostile" means: for the player, the island's structures and ghosts in an assault, and the ghosts in a siege; for the island's towers and mines, the player's ship in an assault, and the ghosts in a siege; for ghosts, as in step 7. Later specs add to these lists. Support boats and escorts count as the player's ships for towers, ghosts and mines; towers also fire at enemy troops ashore; risen tentacles join the player's and the towers' targets in a siege. Shots in flight are capped at `BATTLE.maxShots`, and the oldest goes first.

`scoreIsland` counts the keep with weight `BATTLE.keepWeight` and each tower with weight 1; mines and bonus targets don't count. Destruction is the destroyed share, and stars follow Requirement 4.3. An assault ends `destroyed` once every structure except mines and bonus targets is down.

Two rules from the landing-parties spec raise health during a battle: Deckhands aboard patch the player's hull, and Deckhands ashore repair towers. Requirement 5.4 and Property 4 hold for battles without troops, which are the only battles Property 4 generates.

| Shot | vs living ship | vs ghost | vs structure |
|---|---|---|---|
| Cannonball | 1 | 0.5 (1 with a ghost Gunner) | 1 |
| Salt Shot | 0.4 | 1, plus slow | 0.4 |
| Cannon Tower | 1 | 0.5 | |
| Spirit Lantern | 0.4 | 1 | |
| Bone Catapult | 0.8 | 0.8 | |
| Ghost bolt | 1 | | 1 |
| Witchfire, mines | 1 | 1 | 1 (witchfire only) |
| Pumpkin (fort-assault) | 0.8 | 0.6 | 1 |
| Harpoon (fleet) | 1 | 0.75 | 1 |
| Rocket (fleet) | 1 | 0.5 | 1 |

A blank cell means 0. Troops take `TROOPS.shotDamageShare` of a shot's damage (landing-parties), and the Black Spot's mark takes `ABILITIES.blackSpot.damage` times as much (captain-powers).

## Server and client
- The client runs the battle live (`game/battleRunner.ts`) and records each change of input with `recordInput` as `[tick, rudder, sailLevel, flags, target]`. Before the first event the input is `DEFAULT_INPUT`: rudder 0, half sail, nothing held and no lock.
- Each kind of battle has a start route, which stores the setup, and a finish route, which replays `runBattle(setup, inputs)` from the stored setup and uses only its own result. The client never sends a setup. These routes and their refusals belong to the island-capture, raids, ghost-fleet, sea-events, kraken and trick-or-treat specs. Practice battles from the title screen never reach the server.
- When a battle ends, the client waits 1.4 s for the last explosions, then shows the result card built from the server's answer.
- In a siege after the player's ship sinks, the client plays the rest at four times the speed (`SIEGE_FAST_FORWARD`).
- The battle HUD shows, in words as well as bars, the time to dawn, the hull, both broadsides' reload, each weapon's and the power's cooldown, and the loaded ammo. Health bars float over standing structures (in a siege only damaged ones) and revealed ghosts, and a tip explains the threat at hand.

## Error handling
| Case | What happens |
|---|---|
| A setup with bad numbers | `sanitizeSetup` makes it safe. The seed becomes a 32-bit whole number and an unknown mode becomes an assault. The island's radius is clamped to 15 to 80 m (40 if not a number), its level to 1 to 3, its tower slots to 1 to 16 and its mine slots to 0 to 8. Defenses of unknown types, on slots that don't exist or on a slot already taken are dropped. The hull is clamped to 1 to 1000, the cannons to 1 to 3, the other weapons to 0 to 3, and each crew member to none, living or ghost. The fleet is clamped to 0 to `GHOSTS.maxFleet` ships of level 1 to `GHOSTS.maxLevel`, and the time limit to `BATTLE.minTimeLimitSeconds` to `BATTLE.maxTimeLimitSeconds`. |
| Bad input on a tick | `sanitizeBattleInput` clamps the rudder to [−1, 1] (0 if not finite), the sail setting to 0 to 2 (half sail if not finite), the flags to a whole number from 0 to 2047 and the lock to a whole number from 0 to 1000. |
| Bad input events | `sanitizeEvents` reads at most `BATTLE.maxInputEvents` entries. It drops any entry that isn't an array of four or five numbers with a finite tick, rounds the tick and clamps it into the longest battle, cleans the values as above and sorts by tick; on one tick the last event wins. Anything that isn't an array gives no events. |
| More than `BATTLE.maxShots` shots in flight | The oldest shot is dropped. |
| Retreat in a siege | Ignored. The HUD shows no Retreat button in a siege, because Last Light is never abandoned. |
| Starting a battle fails | A toast shows the server's message ("The server answered <status>." when it sent none), or "The tide turned and the message was lost. Try again." for any other failure. |
| Finishing a battle fails | The result card says "The tide turned" and "The battle could not be saved. Your progress is unchanged." |

## Replays
A battle is a pure function of its cleaned setup and its cleaned input events, so the server's replay matches the live battle (Properties 1, 2 and 8). Later features keep older battles exact:
- Fields a setup leaves out stay out. `sanitizeSetup` adds an optional field only when the raw setup has it, and a missing field means the feature isn't there.
- New state draws on its own random stream: troops on `createRng(seed ^ 0x7f00d)` and tentacles on `createRng(seed ^ 0x6b72)`. The ships, towers and shots keep `createRng(seed)`, whose state is stored in `BattleState.rng` after every tick.
- Entities from later specs take ids after the keep and the defenses, and troops, boats, escorts and tentacles come after everything else, so a setup without them keeps the ids it always had. Shots and burning zones take the next free id as they appear.
- New input flags use bits that were always 0 before (64 and up), and four-number input events replay with no lock.
- The server replays each battle once, at its finish route, from the setup it stored at the start. A battle started before a rule change and finished after it is replayed by the new rules, and the server's result stands.

## Correctness Properties

**Property 1: Same setup and inputs, same battle.** *For any* setup and input events, running the battle twice gives identical final states.
**Validates: Requirement 5.1**

**Property 2: A live battle replays exactly.** *For any* setup and any per-tick input stream, stepping live while recording change events, then replaying the events with `runBattle`, gives the same final state.
**Validates: Requirement 5.2**

**Property 3: The battle state stays valid.** *For any* setup and inputs, at every tick all numbers are finite, health stays in [0, max], every ship is inside the arena and outside the island's collision circle.
**Validates: Requirement 5.5**

**Property 4: Health never rises.** *For any* setup and inputs, no structure's or ship's health increases from one tick to the next.
**Validates: Requirement 5.4**

**Property 5: Every battle ends, with a consistent score.** *For any* setup and inputs, the battle ends within the time limit; destruction is in [0, 1]; stars equal (destruction ≥ 0.5) + keep destroyed + (destruction = 1).
**Validates: Requirements 4.1, 4.2, 4.3**

**Property 6: The two threats need two defenses.** *For any* level, a Cannon Tower's damage to a ghost is half its damage to a living ship, and a Spirit Lantern's damage to a living ship is 40% of its damage to a ghost.
**Validates: Requirements 2.1, 2.2**

**Property 7: Veiled ghosts can't be targeted by towers.** *For any* siege, every shot fired at a ghost by a defense other than a Spirit Lantern targets a ghost that was revealed on that tick.
**Validates: Requirements 2.5, 3.4**

**Property 8: Malformed inputs are harmless.** *For any* list of arbitrary input events (non-finite, out of order, out of range), `runBattle` finishes and gives the same result as running the sanitized list.
**Validates: Requirement 5.3**

**Property 9: Every keep is within reach.** *For any* island radius the world can generate, haunted or home, a ship sailing up to 16 m off the shore can reach the keep at the centre with its broadside, a ship at the shore can reach every tower slot, and ghosts circling Last Light can reach its keep. (Added after the scripted fort attack showed keeps out of range. Widened in the balance pass, when the autopilot sank every tower on Bonefire Isle but could not reach its keep: broadsides now reach the keep `BATTLE.keepReach` further than other targets.)
**Validates: Requirements 1.1, 3.2, 4.3**

**Property 10: The island's ghosts fight for it.** *For any* assault with ghost ships and any inputs, every shot fired by a ghost or a tower that hits something hits the player's ship, and the battle ends only when the fort falls, the ship sinks or dawn comes.
**Validates: Requirements 3.5, 3.6, 4.1**

## Loot coins
Drawn only, in `src/render/lootCoins.ts`. Its numbers live in `LOOT_COINS` there, not in `balance.ts`, because they change only what is drawn (as the battle map's `MAP` does).
- `lootCoins(mode, structure, level)`: in an assault, a tower bursts `perTower + perLevel × level` coins (7, 10 and 13 at levels 1 to 3), a treasure vault `vault` (18) and the keep `keep` (24). A mine or a powder keg bursts none, and nothing bursts in a siege, where what falls is the captain's own, or in an ambush, which has no structures. No burst is bigger than `pool`.
- `coinLaunch(rng, x, top, z)`: each coin leaves the structure's top in a random direction at `out` 1.5 to 3.5 m/s outward and `up` 5 to 8 m/s upward, spinning at 6 to 14 rad/s about a tilted axis, with a life of `life` × 0.85 to 1 (2.4 s at most).
- `coinAt(launch, t, ground)`: the coin's place, turn and size at age `t`. It falls at `gravity` (18 m/s²) and stops where its arc meets the ground beneath it, lying flat as its spin dies; outward travel stops at `reach` (4.5 m). From `life × 0.75` it shrinks, and from `life` on its size is 0. It is never under `ground(x, z) + lift` (0.04 m). Where the terrain doesn't reach, the ground reads as a seabed 1.5 m down, so a coin thrown over the sea sinks under the waves. The ground is the battle island's `HeightField`, a few triangle tests per lookup, so a burst of 24 coins costs well under a millisecond.
- `LootCoins`: one `InstancedMesh` of `pool` (160) ten-sided coins in the treasure gold (`PALETTE.treasure`), 1.2 m across so they read from a ship 60 m off, lit and glowing so they glint at night and catch the bloom on High. It is hidden while no coin is out, so it costs nothing then; while coins are out it is one draw call, plus one in the shadow pass on High. A full pool reuses its oldest coins.
- The battle layer bursts coins on each `destroyed` event, reading the structure's level from the state. Battles, rewards and replays don't change: the coins read events and never write state.

**Property 11: Coins come only from loot.** *For any* battle mode, destroyed structure and level, a burst has coins only in an assault and only for a tower, a treasure vault or the keep; a higher-level tower never bursts fewer than a lower one; and no burst is bigger than the pool.
**Validates: Requirements 7.1, 7.2**

**Property 12: Coins fall and go.** *For any* launch, ground and time, a coin is never under the ground beneath it, never further than `reach` from where it burst, and gone from its life on.
**Validates: Requirements 7.3**

## Clicking a weapon
- `Keyboard.tap(code)` in `src/game/input.ts` marks a key as pressed for the next battle tick only: `battleInput()` treats a tapped key as held, then forgets every tap. Taps are ignored while the keyboard is disabled (menus, the title screen), as keys are.
- The battle HUD's eight weapon meters (Q, E, F, B, G, H, V, X) are buttons in all but tag: `role="button"`, a hover title ("Click, or press Q") and a pointer cursor. A click calls `onWeapon(code)`, which the app wires to `keyboard.tap`.
- Replays: a tap becomes the same `FLAG` bit in the same recorded input as a held key, so the server sees nothing new.

**Property 13: A click fires once.** *For any* set of weapon taps made while the keyboard is enabled, the next battle tick's flags carry exactly those weapons' bits and the tick after carries none of them; taps made while it is disabled carry nothing.
**Validates: Requirements 6.5**

## Testing strategy
- **Generators** (`src/sim/battle.test.ts`, "combat spec"): fast-check generates setups. Each is an assault or a siege on an island of radius 26 to 62 m, living or haunted, with keep level 1 to 3, 4 to 12 tower slots and 0 to 5 mine slots. It has up to 14 defenses of any type and level on slots 0 to 11, so some are thrown out; any loadout (cannons 1 to 3, other weapons 0 to 3, any Gunner and Navigator); 0 to 8 ghost ships of level 1 to 5; and a 5 to 30 s clock. Input plans are up to 16 stretches of 1 to 120 ticks of rudder, sail setting and any mix of broadsides, Witchfire, Bat Swarm and Salt Shot, never retreat. Each run plays the battle live while recording inputs, and the clock bounds it.
- **Runs:** Properties 1 to 5, 7, 8 and 10 run 60 times each, with a 60 s timeout. Property 6 runs 20 times over the three levels. Property 9 runs 200 times over island radii and distances off the shore. Property 8 feeds random tuples of any double, out-of-range integers and `fc.anything()`.
- **Loot coins** (`src/render/lootCoins.test.ts`): Property 11 runs every mode, every structure type and an unknown one, at levels −1 to 5 and fractions. Property 12 runs 200 launches from `coinLaunch` with any seed, at structure tops 0 to 12 m over grounds that are flat, sloped or random bumps from −3 to 9 m, sampled at 0 to 3 s and at the moment of landing. An example test checks a coin lands and lies still before it shrinks.
- **Example tests:** a captain circling the first fort of the standard sea and firing both broadsides takes it; two Spirit Lanterns and two Cannon Towers repel a small fleet on their own; Cannon Towers alone can't see ghosts in the fog; retreating ends an assault at once with nothing destroyed.
- **Smoke test:** breaking the standard sea's first fort bursts at least 24 loot coins, its keep's share. The practice fort battle runs more than 400 ticks, T locks a target, both broadsides fire and the inputs are recorded, Retreat ends it with a result card, and Back to the sea returns to sailing. The practice siege runs. Every battle scene stays within 150 draw calls. In the standard sea, the autopilot breaks the first fort and the server captures it.
