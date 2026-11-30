# Design Document: Raids

## Overview
`src/server/raids.ts` holds the routes and `src/server/rivals.ts` the rivals. Rivals have ids `rival-0` to `rival-9`, and names, home levels and layouts generated from fixed seeds (`rivalLayout`). Only their protection time is stored (`rival:<id>`). Real captains are found through the `index:<id>` entry each save writes. Toughness lives in `src/sim/toughness.ts`.

Every raided island uses Last Light's shape (radius `WORLD.homeIslandRadius`), with a terrain seed from the defender's id, so islands look different but play fair.

## Data
- Numbers in balance.ts: `REWARDS.raidShare` 0.3, `infamyPerStar` 10, `raidProtectionHours` 4 and `rivalFill` 0.6; `SEA.mapFromRaid` 0.25; `BATTLE.timeLimitSeconds` 150; `ECONOMY.maxReports` 20.
- `Profile.battle` holds the raid ticket: a `PendingBattle` `{ id, kind: 'raid', setup, puzzleSeed: 0, target, startedAt }`, where `target` is the defender's player id or a rival id.
- `Profile.protectedUntil`, `Profile.infamy`, `Profile.reports` (newest first) and `Stats.raidsWon`.
- `Report.from?: { id, name }`: the raider, on the report of a raid by another captain. It is missing on older reports and every other kind, which means no Raid back button.
- `IndexEntry.rating` (`baseRating`) and `IndexEntry.protectedUntil`, written on every save, choose and filter the raid list.
- `rival:<id>` holds `{ protectedUntil }` in the `rivals` collection. A missing record means the rival isn't protected.
- `RIVALS` (rivals.ts): ten names, home levels 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, infamy from 20 to 380, and layouts from `rivalLayout(hashSeed(id), level)`. Their crews ashore come from `rivalGarrison` (raids.ts): 2, 4 or 6 troops by home level.

## Rules
**Toughness** (`src/sim/toughness.ts`): `baseRating` adds the level of every tower and mine and twice the home level. `toughnessStars` gives 1 star up to a rating of 6, 2 up to 14, 3 up to 24, 4 up to 38 and 5 above that. A new captain's base (one level-1 tower at home level 1) has 1 star. A haunted fort gets one star per fort level (`fortToughness`).

**The raid list** (`GET /raids/targets`):
1. Reads every index entry, and drops the caller and every captain protected now.
2. Sorts the rest by how close their rating is to the caller's, most recently saved first on ties, and keeps 5.
3. Loads each one's profile and adds it as a target.
4. Fills the list up to 8 with rivals that aren't protected, in id order.

Each target has its id, name, kind, home level, number of defenses, infamy and toughness, and the most it could lose: floor(`raidShare` × (gold + cursed gold)) and floor(`raidShare` × ectoplasm).

**Search** (`GET /raids/find/:username`): finds the registered captain with that username in any letter case (`findByUsername`), protected or not, and answers them as a target.

**Starting** (`POST /raids/start { targetId }`):
1. Refuses a ship in Davy Jones' Locker, the caller's own id, a protected rival or captain, and an unknown id.
2. Builds the setup with `raidSetup`: an assault on a living island of the defender's home level, with Last Light's radius, the tower and mine slots of that home level (`slotsFor`), the defender's defenses as they are now, no ghost fleet and `BATTLE.timeLimitSeconds`. The seed comes from `ctx.random()`, and the island's shape from `hashSeed(defender id)` or the rival's seed. The raider brings their loadout and their party aboard; the defender's crew ashore, or the rival's garrison, defends.
3. A curse from the Veil bargain adds its modifiers and is used up (blood-moon-bargains spec).
4. Saves the ticket on the raider's profile, in place of any other pending battle, and returns it with the setup and the target's name.

**Finishing** (`POST /raids/finish { id, inputs }`):
1. Refuses unless the raider's pending battle is this raid.
2. Replays it with `runBattle(setup, inputs)`.
3. The share is `raidShare` × destruction.
   - A rival gives that share of `rivalStorage`, and its storage never drops. It is protected for `raidProtectionHours` if anything was destroyed.
   - A captain loses that share of their storage as it is now (`takeShare`, cursed gold first). They are protected for `raidProtectionHours` if anything was destroyed, and get one report naming the raider (`from`). Their profile is saved.
4. The raider goes through `afterBattle` (crew, the Locker, troops lost, a trial battle used). They gain the loot through `earn`, up to their caps, and `infamyPerStar` × stars. With any stars they count a raid won and have a `SEA.mapFromRaid` chance of a treasure map. A "Raid on <name>" report goes in their log, and the ticket is cleared.
5. Returns the profile and `{ result, loot, targetName, map }`.

**The leaderboard** (`GET /leaderboard`): every captain's index entry and every rival, by infamy and then by name. It returns the top 10 with rank, name, infamy and kind, and the caller's rank out of everyone.

## Server and client
| Route | Does |
|---|---|
| `GET /raids/targets` | Up to 8 targets |
| `GET /raids/find/:username` | One registered captain as a target |
| `POST /raids/start { targetId }` | Snapshots the defender; returns a battle ticket |
| `POST /raids/finish { id, inputs }` | Replays, moves loot, writes the reports, protects the defender |
| `GET /leaderboard` | Top 10 by infamy and the caller's rank |

The client (`src/game/app.ts`):
- **Raid list (R or the Raid button):** "Raid an island", with a search box ("Find a captain by username"), a note on how stars are earned and how much can be taken, and a row per target. A row shows "Captain <name>" ("(a real player)" for captains), the toughness stars, the island level, defenses, infamy and what it could lose, and a "Raid <name>" button. A protected captain found by search gets a disabled "Protected for <time>" button instead.
- **The raid:** the battle is titled "Raid on Captain <name>". The result card shows the server's outcome: "You raided Captain <name>" or "Captain <name>'s island held", with the loot and the infamy gained.
- **Captain's Log (L):** the Reports tab lists reports, with a "Raid <name> back" button on raids by other captains. The Leaderboard tab shows the top 10 and "You are number N of M with I infamy."
- **Captain bar:** "protected from raids for <time>" while the captain is protected.
- **Forts:** island labels read "Haunted · fort N", then the stars, and the fort report starts with "Toughness", the stars and "(N of 5)".

## Error handling
| Case | What the player gets |
|---|---|
| `targetId` isn't text, or is over 40 characters | 400 `"targetId" must be text of at most 40 characters.` |
| The ship is in the Locker | 409 "Your ship lies in Davy Jones' Locker. Escape it first." |
| Raiding your own island | 400 "You can't raid your own island." |
| A protected rival | 409 "<Name>'s island is protected for now." |
| A protected captain | 409 "<Name>'s island is protected for another N minutes." |
| No such captain or rival | 404 "There is no such island." |
| A finish for another battle, or a second finish | 409 "That raid is already over." |
| Search: nobody has that username | 404 "No captain is called <name>." (the name cut to 20 characters) |
| Search: your own username | 400 "That's you. Find someone else to raid." |
| How refusals show | Search refusals appear under the search box ("Nobody answered." when there is no message). Other refusals appear as a toast (persistence spec). |

## Replays
- **The server makes the setup.** `/raids/start` takes only a target id. It snapshots the defender's defenses, home level and crew ashore, adds the raider's loadout and party, picks the seed with `ctx.random()`, and keeps the whole setup in the ticket on the raider's profile. The client gets a copy to play live, and never sends a setup back.
- **The server trusts only its own replay.** `/raids/finish` takes only the ticket id and the inputs. `runBattle` replays the stored setup after `sanitizeSetup` cleans it and `sanitizeEvents` cleans the inputs: malformed events are dropped, values clamped and sorted by tick, and at most `BATTLE.maxInputEvents` are kept. The client never sends its result. Stars, loot, infamy, protection and both reports come from the replay, and the result card shows what the server sent back. The ticket is then cleared, so it pays once.
- **The live raid and the replay agree** because raids use the assault rules, which give the same battle for the same setup and inputs (combat spec, Properties 1 and 2).
- **Old raids still replay exactly.** The setup is frozen when the raid starts, so a defender who builds, or a rival layout that changes, doesn't touch a raid in flight. Setup fields added since (`party` and `garrison` with landing parties, `modifiers` with bargains) are left out when missing, and `sanitizeSetup` keeps them out, so older setups play as before. Troops draw from their own random stream (landing-parties spec).
- **Other rolls stay outside the battle.** The treasure map roll uses `ctx.random()` after the replay, and `afterBattle` picks the crew member lost to a sinking from the setup's seed, so neither moves a battle's random numbers.

## Correctness Properties

**Property 1: Loot is bounded and conserved.** *For any* raid inputs and defender storage, the defender loses at most `REWARDS.raidShare` of each resource, scaled by the replay's destruction, and the raider gains at most what the defender lost.
**Validates: Requirements 2.2, 2.3**

**Property 2: Protected and own islands are off limits.** *For any* target id, starting a raid on the caller, a protected captain or an unknown id is refused and changes nothing.
**Validates: Requirements 1.2, 3.2**

**Property 3: One report and fair protection per raid.** *For any* finished raid on a captain, the defender gains exactly one report, and is protected afterwards exactly when the replay destroyed something.
**Validates: Requirements 3.1, 3.2**

**Property 4: Infamy follows stars.** *For any* finished raid, the raider's infamy rises by exactly `REWARDS.infamyPerStar` × the replay's stars. Validates Requirement 2.4.

**Property 5: Toughness grows with defenses.** *For any* base, its toughness is a whole number from 1 to 5, and adding a defense, upgrading one or raising the home level never lowers it. Validates Requirement 5.3.

**Property 6: Revenge finds the raider.** *For any* raid on a player that destroys anything or not, the defender's new report names the raider's id, and starting a raid on that id faces the raider's own base. Validates Requirements 5.1, 5.2.

## Testing strategy
- `src/server/raids.test.ts` runs through the handler with `testServer` (a memory store, a fake clock and seeded random numbers). Each raid is played with one of three input plans: the test autopilot (`testAutopilot.ts`), a retreat on the first tick, or up to 20 random input events (ticks 1 to 4,500, any rudder and sail, any mix of broadsides, barrel, bats and Salt Shot).
  - Property 1: random seeds, plans and defender storage (up to 2,500 gold, 500 cursed gold and 300 ectoplasm), against a captain with two defenses or a rival. 30 runs.
  - Property 2: each of five targets: yourself, a protected captain, an unknown id, an open captain and a rival. 30 runs.
  - Properties 3 and 4: one test on random seeds and plans, which also checks that a second finish of the same ticket answers 409. 25 runs.
  - Property 6: random seeds and plans, with a raider who has two defenses. 30 runs.
  - Examples: the list has 8 targets and never the caller, and the leaderboard has 10 entries in order with the caller's rank; search finds a username in any letter case with its toughness, and answers 404 for nobody and 400 for yourself.
  - Every replay plays a whole battle, so these runs are fewer than the default 200, and the tests for Properties 1, 3, 4 and 6 get 60 to 120 seconds.
- `src/sim/toughness.test.ts`: Property 5 on random bases (up to 17 defenses of any type at levels 1 to 3, home levels 1 to 3), each with a defense added, one upgraded and the home level raised. 200 runs. An example pins a new captain at 1 star, a full level-3 base at 5, one star per fort level, and `NaN` at 1 star.
- Smoke test: R lists 8 islands to raid, each with its toughness stars; choosing one starts the raid; Retreat ends it with a result card from the server; the Captain's Log reports the raid; the leaderboard shows the top 10; the fort report shows its toughness in stars.
