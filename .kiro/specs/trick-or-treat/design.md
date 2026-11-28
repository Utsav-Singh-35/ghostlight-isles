# Design Document: trick-or-treat

## Data
`VISITS` in balance.ts; `visits.ts` (`visitorAt`, `demandFor`); answered callers are claimed as `visit:<round>`. A trick is a pending battle of kind `trick` whose target holds the caller's id, demand and name.

## Correctness properties
**Property 1: Callers come from the id and the clock.** *For any* captain and time, `visitorAt` gives the same caller twice, none once answered or while sunk, and a demand that is a multiple of ten within its bounds. Validates Requirements 1.1, 1.3.
**Property 2: A treat costs exactly the demand; a trick pays or takes by the replay.** The server charges a treat exactly once, refuses one the captain can't pay, and settles a trick from its own replay. Validates Requirements 2.1, 3.2.
