# Design Document: guest-demo
## Overview
New guests start with a built-up Last Light and a strong fleet, so a judge reaches the best parts of the game at once. Only `/guest` hands the demo out, and three rules keep it out of the real game: the raid list and raid starts, the leaderboard, and registering. A demo base is built by pure functions in `src/sim/demo.ts` from seeds, and it is an ordinary saved base, so every existing rule (building, moving, sieges, raids by other demo captains) takes it as it is.
## Data
- `Profile.demo?: true`: a demo captain. Missing means not, which covers every captain saved before this change. It is public, so the client can say so.
- `IndexEntry.demo?: true`: the same mark on the leaderboard entry, so the raid list and the leaderboard can filter without loading profiles. Missing means not.
- `DEMO` in balance.ts:
  - The base: `homeLevel` 3 and every plot of land; `towers` 6 Cannon Towers, 5 Spirit Lanterns and 5 Bone Catapults (16 of the 18 tower spots), `topShare` 0.6 of them at level 3 and the rest at level 2; `mines` 5 of the 6 mine spots, at `mineLevel` 2; `freeTowerSpots` 2 and `freeMineSpots` 1 (checked, not used to build).
  - The captain: `resources` 4,000 gold and 300 ectoplasm; `weapons` hull, cannons and Salt Shot at 3, every other weapon at 2, two support boats; `fleet` a galleon flagship with a brig and a sloop as escorts; `troops.ship` one of every kind (20 of the galleon's 22 places) and `troops.island` 13 of the 14 places ashore.
  - The spreading: `grid` 3 m between tower candidates, `mineGaps` 8, 13 and 18 m off the hull line, `mineRays` 60 directions.
  - `islands`: three demo islands, each `{ id, name, seed, towers by kind, topShare, mines, garrison, infamy }`, from 12 towers to 18 and garrisons of 16, 22 and 28 (raised on Dec 4 from 7, 9 and 11: the owner found too few defenders in guest raids). With the demo galleon's 13 aboard, the biggest battle holds 41 troops, under `TROOPS.maxTroops` (48), so no defender is cut.
- Battle setups don't change. A demo island's setup is an ordinary living-island assault with spots on every defense, so old setups and old battles are untouched.
## Rules
### Spreading defenses (`src/sim/demo.ts`)
- **Towers:** candidates lie on a `DEMO.grid` grid over the island's land and are kept where the placement rules allow a tower with nothing else built. Then farthest-point picking: each pick is the candidate farthest from the keep and from every tower picked so far (ties go to the earlier candidate in an `rng` shuffle), and must pass `placementProblem` against the earlier picks. So the result is always a base the placement rules accept. The headlands, the islet and the far hills fill first, because they lie farthest out.
- **Mines:** candidates lie in open water along `DEMO.mineRays` directions, at each of `DEMO.mineGaps` beyond the hull line there (`farReach`), kept where the placement rules allow a mine. Farthest-point picking as above, against the other mines.
- **Kinds and levels:** the towers' kinds are dealt out in a shuffled order, and `topShare` of them (rounded down) are level 3, also shuffled. Towers take slots 0, 1, 2… and mines likewise, so the free spots are the highest slots.
### The demo captain
- `demoProfile(id, name, now)`: `createProfile` (so every field a captain needs is there), then `homeLevel`, `land` (every plot, in catalogue order), `defenses` spread on `homeGround(PLOT_IDS)` with `createRng(hashSeed('demo-base:' + id))`, `resources`, `weapons`, `fleet`, `troops`, `trialBattles` 0 and `demo: true`.
- `/guest` makes a demo captain unless the body has `fresh: true`. Only `true` counts; anything else gets the demo.
### Demo islands
- `demoIsland(spec)`: the shape is `islandShape(hashSeed(spec.seed), R, R × SHAPES.maxReach)`, where R is Last Light's radius. The ground has no landmarks, because demo islands have no barracks or dock. Towers and mines are spread with `createRng(hashSeed(spec.seed))`.
- `demoIslandSetup(island, loadout, seed, party)`: a level-3 living assault, like `raidSetup`, with the island's shape and garrison, slot counts equal to its towers and its mines (every defense has a spot), and `captain: true`.
- `DEMO_ISLANDS` (in `src/server/rivals.ts`, next to the rivals) builds the three once. Storage is `capsFor(3)` times `REWARDS.rivalFill`, refilled every time like a rival's. No protection is ever kept for a demo island.
### Keeping apart (`src/server/raids.ts`)
- `/raids/targets`: a demo caller gets every demo island, then up to 5 unprotected demo captains closest in rating, then rivals up to the usual 8 (demo islands don't count toward the 8). Any other caller gets the old list with demo captains filtered out.
- `/raids/find/:username`: a demo caller is refused, because usernames belong to registered captains.
- `/raids/start`: a demo island for a caller who isn't a demo captain is refused; so is a captain target whose demo mark differs from the caller's. These checks come before anything is saved.
- `/raids/finish`: a demo island pays its storage share and is not protected afterwards.
- `/leaderboard`: entries skip demo captains other than the caller, and `you.of` counts the board the caller sees.
### Registering (`src/server/account.ts`)
- `/register`: a demo captain's profile becomes `createProfile(id, username, '', now)` with the new credentials, so everything from the demo is dropped and the mark goes with it. Any other guest keeps their profile, as before.
## Server and client
- `Session.start(offline, fresh)` sends `{ fresh: true }` when the address has `?fresh`, which only matters when a new guest is made.
- A demo captain sees it said plainly:
  - The captain bar's account button reads "Demo guest: sign up to start your own captain".
  - The title screen's account line says they play the demo base, which is for guests only.
  - The base panel's head adds a note: guests start with this demo base, and captains who sign up start small and build their own.
  - The raid list adds a note about demo islands, and marks each one "(demo island)".
  - The leaderboard adds a note that other captains don't see them on it.
  - The sign-up form says the new captain starts fresh at level 1 with 600 gold, and its button reads "Create account and start fresh".
- The captain's orders: building still counts when the player builds (the `did` list). The defense-count rule is skipped for demo captains, whose base starts built.
## Error handling
| Case | Status | Message |
|---|---|---|
| A captain who isn't a demo captain raids a demo island | 403 | Demo islands are only for guests playing the demo. |
| A demo captain raids or finds a captain who isn't a demo captain | 403 | Demo guests raid demo islands, rivals and other demo guests. Sign up to raid other captains. |
| Another captain raids a demo captain | 403 | That captain is a guest playing the demo, so their island can't be raided. |
## Replays
A raid on a demo island is an ordinary assault whose setup is saved with the pending battle and replayed by `runBattle`, like every raid. Nothing in the battle rules changes, so old battles replay exactly and the golden battles still pass.
## Correctness properties
**Property 1: A guest starts with a demo base that obeys the base rules.** *For any* guest id, name and time, the demo captain has Last Light at `DEMO.homeLevel` with every plot, exactly the demo's towers of each kind and its mines, every defense in a slot that exists with no slot used twice, every tower and mine at a spot `placementProblem` allows against the others of its kind, at least the free spots left, troops inside the room aboard and ashore, resources inside storage, no trial battles and the demo mark. Validates Requirements 1.1, 1.2, 1.3, 1.4.
**Property 2: A fresh start is the old start.** *For any* name and seed, `/guest` with `fresh: true` gives the captain `createProfile` gives, without the demo mark, and a guest made without it is a demo captain. Validates Requirements 1.1, 1.5.
**Property 3: Demo islands are big, legal and the same every time.** *For any* demo island, raid seed and attacker, its setup is a level-3 living assault with the island's own coastline, the towers and mines `DEMO.islands` gives it, all at spots the placement rules allow, the same defenses in every setup, and replaying any inputs gives the result of the battle that recorded them. Validates Requirements 2.2.
**Property 4: Demo islands never close.** *For any* run of raids on demo islands by demo captains, with any inputs, no demo island is ever protected, each raid pays `REWARDS.raidShare` times its destruction of the island's full storage (up to the raider's storage cap), and a raid start by a captain who isn't a demo captain is refused with 403 and saves nothing. Validates Requirements 2.3, 2.4.
**Property 5: Demo captains and other captains never meet.** *For any* set of captains, some demo and some not, some protected, and any caller among them, the caller's raid list holds no captain from the other side and holds demo islands, listed first, only for a demo caller; every raid start or find across the line is refused with 403 and saves nothing; and the leaderboard shows no demo captain but the caller. Validates Requirements 2.1, 3.1, 3.2, 3.3.
**Property 6: Signing up leaves the demo with guests.** *For any* demo captain, whatever they have done, registering keeps their id and gives them the fresh start under their username, without the demo mark; *for any* guest who started fresh, registering keeps everything but the login. Validates Requirements 4.1, 4.2.
## The small-screen warning
- `needsScreenWarning({ width, coarse, hover })` in `src/ui/screenWarning.ts`: true when the main pointer is coarse with no hover (a phone or tablet), or when the window is narrower than `SCREEN.minWidth` (700 px). A width that isn't a finite number leaves only the pointer rule. `SCREEN` lives in that file, not in `balance.ts`: it changes what is shown, not the game.
- `main.ts` asks once at start, from `matchMedia('(pointer: coarse)')`, `matchMedia('(hover: hover)')` and `innerWidth`, after the WebGL 2 check and before the game starts, so the game loads behind the warning.
- `showScreenWarning(parent)`: a full-screen dark layer with a card: the title "Best on a laptop or desktop", two short paragraphs, and the "Continue anyway" button, which removes it. All text through `textContent`.

**Property 7: The warning shows only where the game doesn't fit.** *For any* window width (including unknown ones) and pointer, the warning shows exactly when the pointer is touch-only or the width is a number below `SCREEN.minWidth`, so a laptop or desktop window at least that wide never sees it.
**Validates: Requirements 6.1, 6.3**

## Testing strategy
- `src/sim/demo.test.ts`: Property 1 on `demoProfile` for any id, name and time (200 runs). Property 3 over the three demo islands with any seed, loadout and a short random input plan, replayed by `runBattle` (30 runs, as battles are slow).
- `src/server/demo.test.ts`: Properties 2, 4, 5 and 6 through the handler with the test server (20 to 40 runs, since each one builds captains over HTTP), and an example for each refusal's message. Property 4 fights its raids with the test autopilot, which now retreats after a given tick, and fails unless some raids destroyed something, so its loot check is never empty.
- `src/server/balance.test.ts`, with the test autopilot, which only circles and fires: the demo fleet takes all three stars on the first demo island, a new captain's ship earns none on the biggest, and the demo base holds Last Light against at least 5 of 6 ghost fleets. So the islands are big but beatable, and the base is worth showing under siege. (Measured while building it: the demo fleet took 3 stars on the first two islands in 5 of 6 battles and 2 stars on Bess Harrow; a new ship never earned a star on any of them.)
- The test server's `guest()` asks for a fresh start, so every older server test keeps its fresh captain. The demo tests ask for the demo.
- Smoke test: the pages that check the fresh start add `?fresh`. A demo page checks the demo base and its notes, the demo islands at the top of the raid list, and a raid on one, with screenshots for the README.
