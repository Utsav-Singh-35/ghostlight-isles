# Design Document: costumes

## Data
`COSTUMES` in balance.ts lists each part's options and the stat count that unlocks each. `costumes.ts`: `costumeOptions`, `costumeOf`, `setCostume`. Colours and shapes live in the renderer (`palette.ts`, `shipMesh.ts`).

## Correctness properties
**Property 1: Only unlocked looks are worn.** *For any* profile and sequence of costume requests, `costumeOf` only ever returns unlocked options, accepted requests change exactly one part, and refused ones change nothing. Validates Requirements 1.2, 1.3.
**Property 2: Costumes never change a battle.** *For any* profile and costume, its loadout is the same whatever the costume. Validates Requirement 2.2.
