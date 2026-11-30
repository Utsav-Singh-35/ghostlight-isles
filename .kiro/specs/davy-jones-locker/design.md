# Design Document: Davy Jones' Locker

## Overview
`afterBattle` in `server/aftermath.ts` runs after every battle the server replays. It wears down ghost crew and, when the ship sank, drowns a living crew member and sets `sunk`. (It also counts `timesSunk`, uses up a trial battle and removes the troops that died.) `server/locker.ts` adds the routes; `sim/crew.ts` holds the pure crew commands and the toll for a failed escape.

## Data
- `LOCKER` (balance.ts): `puzzleSeconds` 90, `ferrymanCost` 30 ectoplasm, `goldLostOnFailure` 0.2.
- `CREW` (balance.ts): `ghostBattles` 3, `keepGhostCost` 40 ectoplasm, `hireCost` 150 gold.
- What the crew do in battle: `WEAPONS.gunnerReload` (none 1, living 0.8, ghost 0.65) and `BATTLE.navigatorRevealRadius` (20, 30 and 45 m). A ghost Gunner's cannonballs do full damage to ghosts; a ghost Navigator sees every hidden mine.
- `LOCKER_GRACE_SECONDS` (15) in `server/locker.ts`: grace for the network on top of `puzzleSeconds`.
- `Profile.sunk: boolean`. `Profile.crew: { gunner, navigator }`, each a `CrewSlot { state: 'none' | 'living' | 'ghost'; battlesLeft }`, where `battlesLeft` is 0 unless the slot holds a ghost. `stats.timesSunk`.
- A pending escape is `profile.battle = { id, kind: 'locker', setup: null, puzzleSeed, target: 'locker', startedAt }`, with `puzzleSeed` from `ctx.random()`.
- Each battle's `Loadout` carries the `gunner` and `navigator` states (`loadoutOf`).
- Older saves: `sunk`, `crew` and `stats.timesSunk` have been in every profile since its first version, so none needs a default. A battle setup without crew fields reads them as `none` (`sanitizeSetup`).

## Rules
1. **After every battle**, `afterBattle(profile, result, seed)`:
   1. Each ghost crew member loses one battle. At 0 the post becomes `{ state: 'none', battlesLeft: 0 }`.
   2. If `result.shipSunk`, the living crew are listed Gunner first and `living[seed % living.length]` becomes a ghost with `CREW.ghostBattles` battles. `timesSunk` rises by one and `sunk` becomes true.

   Wearing comes first, so a crew member who drowns in a battle keeps all `CREW.ghostBattles` battles.
2. **Escape.** `/locker/escape` stores a `locker` ticket with a new puzzle seed and sends `{ id, puzzleSeed, seconds }`. The client builds the same puzzle with `generatePuzzle(puzzleSeed)`.
3. **Finish.** `/locker/finish { id, orientation }` rebuilds the puzzle from the stored seed and cleans the layout with `sanitizeOrientation`. The ship escapes only if the layout solves the puzzle and the server's clock shows at most `puzzleSeconds + LOCKER_GRACE_SECONDS` since `startedAt`. Either way the ship is freed and the ticket cleared.
4. **Toll.** `lockerToll` takes `floor((gold + cursedGold) × goldLostOnFailure)`, from cursed gold first, then plain gold. Ectoplasm is untouched.
5. **Ferryman.** `/locker/pay` spends `LOCKER.ferrymanCost` with `spend()` and frees the ship.
6. **Keep.** `keepGhost` adds `CREW.ghostBattles` to a ghost's battles for `CREW.keepGhostCost`.
7. **Hire.** `hireCrew` puts a living crew member in an empty post for `CREW.hireCost`, cursed gold first.
8. Each way out writes a report: "You escaped Davy Jones' Locker", "The sea took its toll" or "You paid the Ferryman".

## Server and client
| Route | Checks | Does |
|---|---|---|
| `POST /locker/escape` | ship sunk | Hands out the escape (rule 2), replacing any escape still pending; answers `{ profile, ticket: { id, puzzleSeed, seconds } }` |
| `POST /locker/finish { id, orientation }` | ship sunk; `id` names the pending `locker` ticket | Frees the ship, for nothing if solved in time and for the toll otherwise (rules 3 and 4); answers `{ profile, outcome: { escaped, lost } }` |
| `POST /locker/pay` | ship sunk; the fare affordable | Pays the Ferryman and frees the ship (rule 5) |
| `POST /crew/keep { role }` | a known post holding a ghost; the cost affordable | Keeps the ghost (rule 6) |
| `POST /crew/hire { role }` | a known, empty post; the cost affordable | Hires a living crew member (rule 7) |

Captures, raids, sieges and every other battle start with `requireAfloat` (`server/capture.ts`).

The client:
- **Locker scene** (`ui/lockerView.ts`): while `sunk`, the game closes the base and side panels, stops the ship and turns the keys off. It dims, tints and blurs the 3D view toward a drowned teal (`canvas-drowned`), muffles the sound, and shows rising bubbles and the Ferryman's offer with two buttons: "Escape: solve the Lantern Lines (90 s)" and "Pay the Ferryman 30 ectoplasm". A note says the sea takes 20% of your gold if the escape fails.
- **Escape** (`ui/puzzleView.ts`): the board opens as "Escape Davy Jones' Locker", with a countdown ("N s before the deep keeps you", marked urgent in the last 15 s) and a "Give up" button. Solving, giving up and running out of time all send the layout to `/locker/finish`.
- **Back to Last Light:** a freed ship washes up beside Last Light (`washUp` puts the ship back at the start). The result card says "You rise from the deep" or "The sea took its toll". Paying shows the toast "The Ferryman takes his fare and rows you back to Last Light."
- **Shipwright** (base panel): each post shows "Gunner: alive", "a ghost, N battles left" or "gone", what it does (`crewEffect`), and "Keep for 3 more battles: 40 ectoplasm" or "Hire a new Gunner: 150 gold". A button the captain can't afford is disabled and says what is missing.

## Error handling
| Case | Status and message |
|---|---|
| Escaping or paying while the ship is afloat | 409 "Your ship is afloat." |
| A finish for another escape, a second finish, or a finish while afloat | 409 "That escape is already over." |
| A finish whose `id` is missing or too long | 400 `"id" must be text of at most 64 characters.` |
| Paying without 30 ectoplasm | 400 "The Ferryman wants 30 ectoplasm." The client disables the button, with the tip "You have N ectoplasm." |
| Keeping or hiring for an unknown post | 400 "There is no such post aboard." |
| Keeping a crew member who isn't a ghost | 400 "Your Gunner is not a ghost." (or Navigator) |
| Keeping without the ectoplasm | 400 "You need 40 ectoplasm." |
| Hiring for a post that isn't empty | 400 "You already have a Gunner." (or Navigator) |
| Hiring without the gold | 400 "You need 150 gold." |
| Any battle while the ship lies in the Locker | 409 "Your ship lies in Davy Jones' Locker. Escape it first." |
| An escape that is late, wrong or given up | Not refused: 200 with `escaped: false`. Result card "The sea took its toll": "You wash up beside Last Light, N gold lighter." |
| Any refused request | The client shows the server's message as a toast for 6 s. |

## Replays
- **Sinking comes from the server's replay.** `afterBattle` reads `result.shipSunk` from the replay each finish route runs, never from the client. The drowned crew member is picked with the stored setup's seed, so the same replay always drowns the same one.
- **Crew changes never reach a battle already handed out.** The crew's states go into the setup's loadout when the ticket is made. A keep, a hire or a ghost fading later changes only the next setup. A setup without `gunner` or `navigator` reads them as `none`, as before.
- **The escape is not a battle.** The server checks it from its own seed, the cleaned layout and its own clock, so a client can't claim a solve.

## Correctness Properties

**Property 1: Sinking drowns one crew member and sends the ship down.** *For any* battle result and crew, a sinking sets `sunk` and turns exactly one living crew member (if there is one) into a ghost with `CREW.ghostBattles` battles; a battle without sinking changes no living crew member.
**Validates: Requirements 1.1, 1.2**

**Property 2: Ghosts fade on schedule.** *For any* sequence of battles and keeps, each ghost crew member loses one battle per battle, fades at zero, and each keep adds exactly `CREW.ghostBattles` for exactly its cost.
**Validates: Requirements 3.1, 3.2**

**Property 3: The Locker lets go exactly once, at the right price.** *For any* outcome (solved in time, solved late, wrong, abandoned) the ship is freed once; only a solution in time costs nothing, and any other outcome takes exactly floor(`goldLostOnFailure` × (gold + cursed gold)), cursed gold first.
**Validates: Requirements 2.2, 2.3**

**Property 4: A sunk ship can't fight.** *For any* sunk captain, captures, raids and sieges are refused and nothing changes.
**Validates: Requirement 1.3**

**Property 5: The Ferryman's price is exact.** *For any* resources, paying frees the ship and costs exactly `LOCKER.ferrymanCost` when affordable, and changes nothing otherwise.
**Validates: Requirement 2.4**

## Testing strategy
- `src/server/locker.test.ts`:
  - Property 1: 300 runs of `afterBattle` on a made-up result, with random Gunner and Navigator slots (none, living, or a ghost with 1 to 9 battles), sunk or not, and any seed.
  - Property 2: 300 runs. A ghost Gunner starts with 1 to 6 battles and 300 ectoplasm, then takes up to 20 steps, each a battle or a keep. After every step the post holds exactly the expected battles, each keep costs exactly `CREW.keepGhostCost`, and a keep after fading is refused.
  - Property 3: 60 runs through the handler (`testServer`: memory store, fake clock, seeded random numbers). Each escape is solved, solved late (the clock moved past `puzzleSeconds + LOCKER_GRACE_SECONDS`), wrong (the starting layout) or abandoned (an empty layout), with 0 to 2,500 gold and 0 to 400 cursed gold. The ship is freed, the toll is exact and comes from cursed gold first, and a second finish answers 409.
  - Property 4: 20 runs. A sunk captain under a summoned moon tries a fort capture, a capture with no method, a raid on a rival and a siege. Each answers 409 and the store is unchanged.
  - Property 5: 60 runs over 0 to 100 ectoplasm, with 100 gold that must stay untouched.
  - Example test: hiring is refused for a filled post and fills an empty one for exactly `CREW.hireCost`.
- The puzzle itself is covered by island-capture Properties 1 to 4 (`src/sim/puzzle.test.ts`).
- Smoke test (`scripts/smoke.mjs`): the ship sinks in a raid on the strongest island in the list. The Locker shows, one crew member is now a ghost, and pressing 1 opens nothing. "Escape" opens the puzzle; turning every mirror that differs from the solution frees the ship with "You rise from the deep", and the server marks it afloat (screenshots 15 and 16).
