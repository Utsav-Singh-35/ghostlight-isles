# Design Document: costumes

## Data
- `COSTUMES` (balance.ts) lists each part's options as `{ id, name, stat?, count? }`. An option with no `stat` is free.
  - Sails: canvas, black, patched (1 capture), skull (1 raid won), bat-wing (5 ghost ships), kraken ink (1 kraken).
  - Figureheads: none, skull, raven (3 captures), jack-o'-lantern (1 caller), drowned maiden (1 treasure), kraken (1 kraken).
  - Paint: oak, tar, bone (1 siege held), moss (1 drifter), gilded (3 bounties).
  - Lanterns: amber, candle, pumpkin (1 treasure), witch violet (10 ghost ships).
- `Profile.costume?: { sail, figurehead, paint, lantern }`; missing means the default look.
- Colours and shapes live in the renderer: `COSTUME_LOOK` (palette.ts), and the figureheads and sail patterns in `shipMesh.ts`.

## Rules
- `statCount(profile, stat)` reads a stat, treating a missing one as 0.
- `costumeOptions(profile, slot)` marks each option unlocked or not, with a hint such as "Unlocks after 1 kraken driven off".
- `costumeOf(profile)` returns the costume worn, with any unknown or locked id replaced by that part's default.
- `setCostume(profile, slot, id)` checks the part, then the option, then that it is unlocked, and replaces exactly that part of `costumeOf(profile)`.

## Server and client
- `POST /captain/costume { slot, id }` returns the profile, or 400 with the reason.
- **The Wardrobe:** each part is a row of swatch buttons. The one worn is filled; locked ones are disabled, with their hint below.
- **The renderer:** rebuilds the ship when the class or costume changes. The figurehead merges into the hull, so it costs no draw call. The sail pattern is drawn in vertex colours, bat-wing sails are cut in scallops, and the lantern's colour also tints its point light and its pool on the sea.
- Escorts sail plain with your blue flag. The drifters and the caller's ship reuse costumes for their looks: patched and moss for the derelicts, black with pumpkins for the caller.

## Error handling
| Case | Reply |
|---|---|
| Unknown part | 400 "There is no such part of the ship." |
| Unknown option | 400 "There is no such costume." |
| Locked option | 400 "<Name>: unlocks after <count> <what>." |

## Replays
Costumes never enter the loadout or the battle setup (Property 2), so battles are untouched.

## Correctness properties
**Property 1: Only unlocked looks are worn.** *For any* profile and sequence of costume requests, `costumeOf` only ever returns unlocked options, accepted requests change exactly one part, and refused ones change nothing. Validates Requirements 1.2 to 1.4.
**Property 2: Costumes never change a battle.** *For any* profile and costume, its loadout is the same whatever the costume. Validates Requirement 2.2.

## Testing strategy
- `src/sim/progress.test.ts`: fast-check captains with random stats (so some options unlock) and random request sequences, including unknown parts and ids (Property 1, 200 runs). Random costume strings check that the loadout never changes (Property 2). An example test covers a locked option and an old captain wearing locked ids.
- `src/server/events.test.ts`: the route saves black sails and refuses kraken-ink sails for a new captain.
- Smoke test: the wardrobe dresses the ship in black sails and a skull figurehead, and locked options say what unlocks them. Screenshots check the look.
