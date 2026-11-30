# Design Document: bounties

## Data
- `BOUNTIES` (balance.ts): `perDay` 3, and the pool:

  | Bounty | Goal | Pays |
  |---|---|---|
  | Ghost ships | 5 | 200 gold, 20 ectoplasm |
  | Capture | 1 | 250, 15 |
  | Raid | 1 | 200, 10 |
  | Siege | 1 | 200, 25 |
  | Drifters | 2 | 150, 15 |
  | Treasure | 1 | 200, 20 |
  | Ambush | 1 | 180, 20 |
  | Kraken | 1 | 300, 30 |
  | Visits | 2 | 120, 10 |

- `Profile.bounties?: { day, base, claimed }`; missing means no board yet. A new one is made on the next counted request.
- `Stats.bountiesClaimed?`; missing means 0.

## Rules
- `bountyDay(now) = floor(now / 1 day)`.
- `bountiesFor(id, day)` shuffles the pool with `createRng(hashSeed(id + ':bounty:' + day))` and takes the first three, so they're distinct and fixed for the day.
- `refreshBounties(profile, now)`: on a new day, records each of today's stats as it stands (`statCount`), with nothing claimed yet.
- `bountyBoard`: progress = clamp(stat − base, 0, goal); done when it reaches the goal.
- `claimBounty`:
  1. Refreshes the board, then refuses an unknown, paid or unfinished bounty.
  2. Pays with `earn` (up to the caps) and records it as paid.
  3. Adds one to `bountiesClaimed`, which unlocks gilded paint at 3.

## Server and client
- `api.ts` refreshes the board after authentication for the routes that change a counted stat or read the board: every battle finish, boarding, treating, refusing, and both bounty routes (`COUNTS_STATS`). The day's base is therefore taken before that request changes anything. Other routes leave the board alone, so a profile saved by them is unchanged.
- `GET /bounties` returns the board with text, goal, progress, done, claimed and rewards. `POST /bounties/claim { id }` returns the profile and what was paid, or 400 with the reason.
- The Captain's Log has a Bounties tab with a Claim button on each finished bounty.

## Error handling
| Case | Reply |
|---|---|
| Not one of today's | 400 "That isn't one of today's bounties." |
| Already paid | 400 "That bounty is already paid." |
| Not finished | 400 "Not yet: P of G." |

## Correctness properties
**Property 1: The board is steady for the day.** *For any* captain and time in a day, the board has three distinct bounties from the pool, the same all day, and each progress is between 0 and its goal. Validates Requirements 1.1, 1.2.
**Property 2: A bounty pays once.** *For any* sequence of stat changes and claims, each bounty is paid at most once, only when done, paying exactly its reward up to the cap; refused claims change nothing. Validates Requirement 2.

## Testing strategy
- `src/sim/progress.test.ts`:
  - Property 1: 200 random captains and times, comparing the board at two moments of the same day.
  - Property 2: random sequences of stat rises and claims, including unknown ids.
- `src/server/events.test.ts`: a new captain's board has three bounties at zero progress, and an early claim is refused.
- Smoke test: the Captain's Log shows today's three bounties.
