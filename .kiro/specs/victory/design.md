# Design Document: victory
## Overview
Two pure functions decide the celebration from the finished battle, and the renderer and the HUD act on them. Nothing in the battle rules changes.
## Data
- No new saved data and no new setup fields. Old battles replay exactly, and the golden battles are untouched.
- `VICTORY_SECONDS` (3.6 s, in `src/game/app.ts`): how long the result card waits after a win. It is presentation timing, not a gameplay number. A battle without a win keeps the old 1.4 s.
## Rules (`src/sim/victory.ts`)
- `battleWon(setup, result)`:
  - a siege with the kraken (`setup.kraken`), or a fog ambush (`mode: 'ambush'`): won when the battle ended `repelled`;
  - any other siege, including a trick-or-treat raid: won when the keep stands;
  - an assault on a haunted island (`island.living: false`): won when the keep fell;
  - an assault on a living island (a raid): won with at least one star.
- `celebrants(state)`: nothing without a won result. Otherwise the ids of every troop of the winning side that isn't dead and has health left, in id order. The captain's troop is one of them while he stands ashore. The winning side is the captain's: `player` in an assault; in a siege, everyone but the ghosts (the garrison, the captain, and a party that went ashore).
## Drawing and sound
- `BattleLayer.celebrate(ids, time)` passes the set to `TroopSet.update`. A celebrating troop hops up to 0.55 m at 1.6 hops a second, its phase from its id. Its weapon arm sweeps between the top of its back-swing and its guard, over its head. It sways up to 0.6 rad round its facing. Only the drawing changes.
- `CaptainView.cheer`: ashore, the captain's model plays Wave and Sword in turn, 1.2 s each; at the helm it waves.
- The app shows the toast "Victory!" (tone good) and plays the synth effect `cheer`: six voices sliding up a sixth, panned across, with a breath of noise, then a second shout 0.45 s later. It moves the battle camera to the middle of the winners ashore (pitch 0.5, 26 m). The result card then waits `VICTORY_SECONDS`.
- The result cards of captures, raids, sieges, tricks and the practice battles keep their own rules, which are the same as `battleWon`; Property 1 checks each kind of battle against the card's rule.
## Correctness properties
**Property 1: Only a win is celebrated, and the card agrees.** *For any* finished battle of any kind (fort assault, raid, siege, kraken, ambush) with any inputs, `celebrants` is empty unless `battleWon` holds, and `battleWon` matches the result card's rule for that kind of battle. Validates Requirements 1.1, 1.3, 1.4.
**Property 2: Exactly the living winners celebrate.** *For any* finished battle that was won, every celebrant is a troop of the winning side that is alive, and every living troop of the winning side is a celebrant; the captain is one only while ashore and alive. Validates Requirements 1.2.
## Testing strategy
- `src/sim/victory.test.ts`: fast-check picks fort assaults on standard-sea islands of fort levels 1 and 2, raids on rivals and demo islands, sieges of new and demo captains, the kraken, and ambushes. It adds parties and input plans of 6 to 30 segments mixing sailing, broadsides, landing, J and Space, and plays each battle to its end with `runBattle` (30 runs per property). It checks Properties 1 and 2 against an oracle written in the test.
- Example tests: a fort taken by the test autopilot is a win with no celebrants (nobody landed); a demo base that holds a siege is a win whose celebrants are its standing garrison.
- Smoke test: the capture of Coffin Rock ends with a recorded celebration, and the result card still appears.
