# Design Document: bounties

## Data
`BOUNTIES` in balance.ts; `Profile.bounties?: { day, base, claimed }`. `bounties.ts`: `bountiesFor`, `refreshBounties`, `bountyBoard`, `claimBounty`. The server refreshes the board after authenticating every request, so a new day's counts start before anything that request does.

## Correctness properties
**Property 1: The board is steady for the day.** *For any* captain and time in a day, the board has three distinct bounties from the pool, the same all day, and each progress is between 0 and its goal. Validates Requirements 1.1, 1.2.
**Property 2: A bounty pays once.** *For any* sequence of stat changes and claims, each bounty is paid at most once, only when done, paying exactly its reward up to the cap; refused claims change nothing. Validates Requirement 2.1.
