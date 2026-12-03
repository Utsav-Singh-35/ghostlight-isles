# Design Document: Ghost fleet

## Overview
`src/sim/bloodMoon.ts` (pure) computes the shared clock and the fleet. `src/server/ghosts.ts` adds the routes, and `/collect` in `src/server/account.ts` finishes a cleanse. The client polls nothing for the moon: it computes the clock from the server's time and the profile, shows a countdown, and starts the siege when the fleet arrives.

```ts
bloodMoonAt(nowMs): { active: boolean; index: number; startsAt: number; endsAt: number; nextStart: number }
moonIsUp(profile, nowMs): boolean            // shared window or summoned
fleetCanSail(profile, nowMs): boolean        // summoned, or shared window and not resting
moonEndsAt(profile, nowMs): number           // when the red moon ends for this captain
fleetFor(profile): { count: number; level: number }
siegeSetup(profile, seed): BattleSetup       // in server/ghosts.ts
```

## Data
- `BLOOD_MOON` (balance.ts): `periodSeconds` 840 and `durationSeconds` 360, so the moon is red for 6 minutes every 14 minutes (3 of 8 until Dec 4, when the owner asked for a longer Blood Moon). `summonCooldownSeconds` 120, `baseFleet` 2, `cursedGoldPerExtraShip` 150, `restMinutes` 6, `cleanseSeconds` 600.
- `GHOSTS`: `maxFleet` 8 and `maxLevel` 5. By fleet level 1 to 5, a ghost ship has 55 / 75 / 95 / 120 / 150 health (`hp`) and deals 7 / 9 / 11 / 13 / 15 damage (`damage`).
- `REWARDS`: 40 cursed gold (`ghostShipCursedGold`), 8 ectoplasm (`ghostShipEctoplasm`) and 5 infamy (`infamyPerGhostShip`) per ghost ship sunk; `raidShare` 0.3.
- A siege lasts `BATTLE.timeLimitSeconds` (150 s). Each ghost ship lands `TROOPS.boarders` ghost troops, 1 / 2 / 2 / 3 / 3 by fleet level (landing-parties spec).
- `Profile.summonedUntil`, `summonReadyAt` and `ghostRestUntil` are times in milliseconds, 0 for a new captain. A summoned moon is up while `summonedUntil` is in the future. `Profile.cleanse` is `{ amount, readyAt }` while the chapel works, otherwise null. The counts are `stats.ghostRaidsRepelled` and `stats.ghostShipsSunk`.
- A siege waiting to be finished is `profile.battle = { id, kind: 'ghost', setup, puzzleSeed: 0, target: 'home', startedAt }`.
- Older saves: all of these fields have been in the profile since its first version, so none needs a default. A captain saved before troops has no `troops`, and `crewOf` gives an empty party and garrison. A missing `bargain` means no bargain.

## Rules
1. **The clock.** `bloodMoonAt(now)` takes `index = floor(now / period)`. The window starts at `index × period` and stays up for `durationSeconds`; `nextStart` is one period after the start. It depends on the time alone, so every player and the server agree.
2. **Is the moon up?** `moonIsUp` is true during the shared window or while `summonedUntil > now`. `fleetCanSail` is true while a summoned moon is up, whatever the rest, or during the shared window once `ghostRestUntil <= now`.
3. **The fleet.** `fleetFor(profile)`: the count is `baseFleet + floor(cursedGold / cursedGoldPerExtraShip) + (homeLevel − 1)`, kept between 1 and `GHOSTS.maxFleet`. The level is `homeLevel + floor(ghostRaidsRepelled / 3)`, kept between 1 and `GHOSTS.maxLevel`.
4. **Summoning** sets `summonedUntil` to now + `durationSeconds` and `summonReadyAt` to now + `summonCooldownSeconds`. Only this captain's moon turns red.
5. **The siege setup.** `siegeSetup(profile, seed)`: mode `siege`; Last Light from the standard sea (its radius and seed, `living: true`, keep level = home level, slots from `LAYOUT.homeSlots` and `LAYOUT.homeMineSlots`); the captain's defenses; `loadoutOf(profile)`; `fleetFor(profile)`; `BATTLE.timeLimitSeconds`; the troops aboard as `party` and ashore as `garrison`; and `TROOPS.boarders` for the fleet level. The seed comes from `ctx.random()`.
6. **Bargains change the siege.** `/ghosts/defend` adds `siegeModifiers(bargainFor(profile, now))`: `{ ghostDamage: 2 }` for The Drowned King's Plunder, `{ towerReload: 0.65 }` for Dry Powder, nothing otherwise. After The Veil the fleet can't sail this Blood Moon (blood-moon-bargains spec).
7. **Settling a siege** (`/ghosts/finish`), in this order:
   1. Replay the stored setup with the sent inputs.
   2. `afterBattle` (davy-jones-locker spec): ghost crew wear down, a sunk ship goes to the Locker, and the troops that died are removed.
   3. The ghosts take `takeShare(resources, raidShare × destruction)`: that share of gold, cursed gold first, and the same share of ectoplasm.
   4. Each ghost ship sunk pays `ghostShipCursedGold` and `ghostShipEctoplasm`, doubled (`BARGAINS.plunder.loot`) when the stored setup carries `modifiers.ghostDamage`. `earn` stops at `capsFor(homeLevel)`; what doesn't fit is lost.
   5. Add `infamyPerGhostShip` per ship sunk, count the ships, and count a repelled siege when `reason` is `repelled`.
   6. Rest the island until now + `restMinutes`, set `summonedUntil` to 0, and write the report "Last Light held against the ghost fleet" or, if the keep fell, "The ghost fleet put out the lighthouse".
8. **The rest fits between moons.** `restMinutes` (6 minutes) is longer than what is left of the 6-minute moon after a siege, so each Blood Moon brings one siege. It is shorter than the 8 minutes between moons, so the next Blood Moon's fleet still comes. (Until Nov 28 the rest was 10 minutes, longer than the 8-minute period, so a siege often swallowed the next moon too.)
9. **Cursed gold.** `spend()` in `economy.ts` takes cursed gold before plain gold for every price. `/chapel/cleanse` moves all cursed gold into `cleanse` with `readyAt` = now + `cleanseSeconds`, so it stops drawing ships at once.
10. **Finishing a cleanse.** `/collect` runs `completeCleanse`: once `readyAt` has passed, it adds `amount` as plain gold up to the cap and clears `cleanse`, so it pays once.

## Server and client
| Route | Checks | Does |
|---|---|---|
| `POST /ghosts/summon` | `summonReadyAt` has passed | Raises a personal Blood Moon (rule 4); answers `{ profile, now }` |
| `POST /ghosts/defend` | ship afloat; `moonIsUp`; `fleetCanSail` | Stores a `ghost` battle with its setup (rules 5 and 6), replacing any battle still pending; answers `{ profile, ticket: { id, setup } }` |
| `POST /ghosts/finish { id, inputs }` | `id` names the pending `ghost` battle | Settles the siege (rule 7); answers `{ profile, outcome: { result, taken, rewards } }` |
| `POST /chapel/cleanse` | no cleanse running; some cursed gold | Starts the cleanse (rule 9) |
| `POST /collect` | none | Pays tribute, then finishes a cleanse whose time has come; answers `{ profile, gold, cleansed, now }` |

The client (`watchMoon` in `src/game/app.ts` runs every frame at sea):
- **Clock:** from the server's clock (`session.now()`). The captain bar says "Blood Moon rises in m:ss", "Blood Moon for m:ss · Last Light rests" or "Blood Moon · the ghost fleet reaches Last Light in m:ss".
- **Look:** while the moon is up the night eases to red (`bloodAmount`). The renderer blends the sky, horizon and moon toward the Blood Moon colours and raises the fog density from 0.0032 to 0.0046 (`gameRenderer.ts`). A siege always draws fully red.
- **Warning and countdown:** when the fleet may sail, the ship is afloat and the captain is at sea with no puzzle or result card open, a bell rings and the fleet arrives 20 s later, or 15 s after a summon (both set in `app.ts`). A notice says "The ghost fleet sails for Last Light. It arrives in N s." with a "Defend now" button. A page opened with `?calm` gets no fleet from the shared moon; summoning still works. The bargain card shows during this countdown (blood-moon-bargains spec).
- **The siege:** "The ghost fleet comes for Last Light", with Salt Shot loaded when the ship has it and no Retreat button. Once the ship sinks, the battle runs four ticks a frame to its end. The result card says "Last Light holds" or "The lighthouse went dark", then the wreck loot, what the ghosts carried off, and "Last Light rests until the next Blood Moon."
- **Summon:** the "Summon the Blood Moon" button in the HUD and on the title screen, then the toast "The moon turns red. The ghost fleet is coming for Last Light!" It does nothing in battle or in the Locker.
- **Base panel** (Defenses tab): "Next ghost fleet: N ships at level L" and "Every 150 cursed gold you hold adds a ship." Below it the chapel: a "Cleanse N cursed gold at the chapel" button, then "The chapel is cleansing N cursed gold: ready in M min.", then "N gold is cleansed and arrives with your next tribute."
- **Collecting:** the client calls `/collect` once a minute, and only while the captain holds a captured island.

## Error handling
| Case | Status and message |
|---|---|
| Summoning again within the cooldown | 409 "The moon answers again in N seconds." |
| Defending while the ship lies in the Locker | 409 "Your ship lies in Davy Jones' Locker. Escape it first." |
| Defending with no Blood Moon up | 409 "The ghost fleet only sails under a Blood Moon." |
| Defending while Last Light rests, or after The Veil | 409 "The fleet has already come this Blood Moon. Last Light rests." |
| A finish whose `id` is missing or too long | 400 `"id" must be text of at most 64 characters.` |
| A finish for another siege, or a second finish | 409 "That siege is already over." |
| Cleansing while the chapel is cleansing | 409 "The chapel is already cleansing gold." |
| Cleansing with no cursed gold | 400 "You have no cursed gold to cleanse." |
| Summoning in a custom `?seed` sea | Client only, a toast: "The ghost fleet only sails in the standard sea. Remove ?seed from the address." |
| Any refused request | The client shows the server's message as a toast for 6 s; without one, "The tide turned and the message was lost. Try again." |
| The finish request fails | Result card "The tide turned": "The battle could not be saved. Your progress is unchanged." |

## Replays
- **The server trusts only its own replay.** `/ghosts/defend` builds the setup from the stored profile with its own seed and stores it with the ticket. `/ghosts/finish` takes only `{ id, inputs }`, replays `runBattle(pending.setup, inputs)` and pays from that result: ghost ships sunk, destruction and `reason`. The loot multiplier comes from the stored setup's `modifiers`, never from the request. `runBattle` cleans the inputs (`sanitizeEvents`) and the setup (`sanitizeSetup`), and a siege ignores the retreat flag.
- **Older sieges replay exactly.** The fields added to the siege setup later (`party`, `garrison`, `boarders`, `modifiers`, `kraken`) are optional, and `sanitizeSetup` leaves a missing one out. Troops draw on their own random stream (`seed ^ 0x7f00d`), so a garrison never changes the ships' battle (landing-parties spec). A setup without `modifiers` plays exactly as one from before bargains (blood-moon-bargains Property 3).
- **The clock never enters a battle.** `BLOOD_MOON` and the rest only decide whether `/ghosts/defend` hands out a ticket, so changing them never changes a replay.

## Correctness Properties

**Property 1: The clock is regular.** *For any* time, the Blood Moon is up exactly during the first `durationSeconds` of its period; the next start is later than now and at most one period away; windows never overlap.
**Validates: Requirement 1.1**

**Property 2: Greed grows the fleet.** *For any* captain, adding cursed gold never shrinks the fleet, and the fleet stays between 1 and `GHOSTS.maxFleet` ships at a level between 1 and `GHOSTS.maxLevel`.
**Validates: Requirements 2.2, 2.3**

**Property 3: Sieges pay what the replay says.** *For any* recorded siege inputs, the captain gains the per-ship rewards for exactly the ghosts the replay sank (up to the cap) and loses exactly `takeShare(raidShare × destruction)` of what they held before the rewards.
**Validates: Requirements 3.1, 3.2**

**Property 4: The fleet keeps to the moon.** *For any* time and profile state, `/ghosts/defend` succeeds exactly when the moon is up and the island is not resting (a summoned moon ignores rest), and summoning respects its cooldown.
**Validates: Requirements 2.4, 2.5, 3.3**

**Property 5: Cleansing is exact and happens once.** *For any* cursed gold amount and collection times, cleansing returns that amount as plain gold (up to the cap) exactly once, and not before its time.
**Validates: Requirement 4.2**

## Testing strategy
- `src/sim/bloodMoon.test.ts`:
  - Property 1: 500 random times from 1970 to 2100. It checks `active` against the time modulo the period, the window's length, that `nextStart` lies ahead and at most one period away, and that the next window starts after this one ends.
  - Property 2: 300 runs over cursed gold from 0 to 15,000 (plus up to 15,000 more), home levels 1 to 3 and 0 to 40 sieges repelled.
  - Example test: a summoned moon ignores the shared clock and the rest; without one, the rest holds the fleet back only until it ends.
- `src/server/ghosts.test.ts`, through the handler with `testServer` (memory store, fake clock, seeded random numbers):
  - Property 3: 25 runs during a shared Blood Moon, with a Spirit Lantern and a Cannon Tower, random holdings and a server seed from 1 to 1,000,000. The inputs come from the scripted captain (both broadsides and Salt Shot), an idle captain, or up to 15 random input events. The stored resources must equal `earn(takeShare(...).left, loot)` worked out from the test's own replay.
  - Property 4: 120 runs over three periods, with or without a summon, and a rest that ends up to 10 minutes either side of now. `/ghosts/defend` must succeed exactly when `moonIsUp` and `fleetCanSail` hold, and a second summon straight away answers 409.
  - Property 5: 80 runs over cursed gold, gold and a wait of up to twice `cleanseSeconds`. A second cleanse answers 409; the first `/collect` pays the gold, up to the cap, only once it is ready; a second `/collect` pays nothing.
  - Example test: a siege outside a moon is refused; after a summon the fleet is 2 ships at level 1, and finishing ends the summoned moon, rests the island for exactly `restMinutes` and writes a report.
- Elsewhere: `src/server/balance.test.ts` holds at least 7 of 10 first sieges with the scripted captain firing, and loses all 10 when it idles. `src/server/events.test.ts` checks the Plunder's siege and loot, and that The Veil refuses `/ghosts/defend` (blood-moon-bargains Property 4). `src/server/locker.test.ts` refuses a sunk captain's siege (davy-jones-locker Property 4).
- Smoke test (`scripts/smoke.mjs`): on a page without `?calm`, "Summon the Blood Moon" turns the night red within 3 s and sets the fleet out. The siege then starts with ghosts afloat and no island labels over the battle (screenshots 13 and 14). The `practice-siege` scenario runs past 300 ticks within the draw-call budget (screenshot 06).
