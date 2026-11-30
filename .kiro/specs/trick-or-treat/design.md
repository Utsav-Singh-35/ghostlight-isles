# Design Document: trick-or-treat

## Data
- `VISITS` (balance.ts): every 6 minutes, 60% chance, demand 8% (60 to 400), treat infamy 3, a 30% map chance, a trick of 2 ships with 1 boarder each over 120 s, and a 1.5x bounty.
- Answered callers are claimed as `visit:<round>`. Optional `Stats.visitsAnswered`; missing means 0.
- A trick is a pending battle of kind `trick`. Its target holds the caller's id, the demand and the name, so the finish needs nothing from the client.

## Rules
- `visitorAt(profile, now)`:
  1. round = floor(now / 6 min). No caller if the ship is sunk or the round is claimed.
  2. One draw from `createRng(hashSeed(id + ':visit:' + round))` decides whether anyone calls, and the next picks one of eight names.
  3. The demand is `demandFor(resources)`: 8% of gold plus cursed gold, rounded to tens and clamped to 60–400.
  4. The caller leaves when the round ends.
- `trickSetup(profile, seed)` is the captain's siege setup with 2 ships at their home level, 1 boarder each and a 120 s limit.
- **Settling a trick:** held = `repelled`, or `dawn` with the keep standing.
  - Repelled: pays round(demand x 1.5).
  - Otherwise: pays nothing extra.
  - Not held: takes min(demand, gold + cursed), cursed gold first.
  - Wreck ectoplasm is paid either way.

## Server and client
- `POST /visits/treat`: a caller must be there and the demand affordable. It spends it, adds infamy, claims and counts the caller, maybe grants a map, and writes a report.
- `POST /visits/refuse`: the ship afloat and a caller there. It claims and counts the caller, and stores the trick.
- `POST /visits/finish { id, inputs }`: replays and settles as above, and writes a report.
- **The client:** the caller's ship (black sails, a jack-o'-lantern figurehead, pumpkin lanterns) anchors 28 m off Last Light. A choice card sits in the left column, shown only while the captain is free and neither the fleet nor the kraken needs them.

## Error handling
| Case | Reply |
|---|---|
| No caller, or answered | 409 "Nobody is calling at Last Light." |
| Can't pay the demand | 400 "You haven't got N gold. Refuse them, or come back richer." |
| Refusing while sunk | 409 "Your ship lies in Davy Jones' Locker. Escape it first." |
| A finish for another trick, or twice | 409 "That trick is already over." |

## Replays
A trick is an ordinary siege setup, so it replays like any siege. Callers never touch a battle's random numbers.

## Correctness properties
**Property 1: Callers come from the id and the clock.** *For any* captain and time, `visitorAt` gives the same caller twice, none once answered or while sunk, and a demand that is a multiple of ten within its bounds. Validates Requirements 1.1, 1.4.
**Property 2: A treat costs exactly the demand; a trick pays or takes by the replay.** The server charges a treat exactly once, refuses one the captain can't pay, and settles a trick from its own replay. Validates Requirements 2.1, 2.2, 3.2, 3.3.

## Testing strategy
- `src/sim/progress.test.ts`: Property 1 over 200 random captains (any id, gold and cursed gold), times and sunk states.
- `src/server/events.test.ts`: Property 2 through the handler. It refuses a treat with nobody calling, pays one exactly, refuses a second, then refuses the next caller and loses the trick by doing nothing.
- Screenshots: the caller's card and ship at Last Light.
