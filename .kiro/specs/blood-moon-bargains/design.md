# Design Document: blood-moon-bargains

## Overview
A bargain is stored on the profile against the Blood Moon it was struck for. The server reads it when it builds the next siege, and turns it into battle modifiers that the simulation cleans and applies. The curse works the same way for captures and raids.

## Data
- `Profile.bargain?: { moon: string; choice: BargainId }` and `Profile.cursed?: number`.
- `BattleSetup.modifiers?: { ghostDamage?, towerReload?, startHull? }`. `sanitizeSetup` clamps ghost damage to 0.5–3, tower reload to 0.3–2 and starting hull to 0.2–1, and leaves the field out when the setup has none.
- Numbers in `BARGAINS`: plunder (ghost damage x2, loot x2), gunpowder (tower reload x0.65, 10% of gold), veil (1 cursed attack, 70% starting hull).

## Rules
- `strikeBargain(profile, choice, now)` (`bargains.ts`):
  1. Refuses an unknown choice.
  2. Refuses if no Blood Moon is up or the fleet may not sail (`fleetCanSail`).
  3. Refuses if `bargainFor()` already finds a bargain for this moon key.
  4. Records `{ moon: moonKey(), choice }`. Dry Powder spends `floor((gold + cursed) x 0.1)`. The Veil sets `summonedUntil` to now if a summoned moon was up, raises `ghostRestUntil` to at least the moon's end and now + `restMinutes` (5 minutes), and adds 1 to `cursed`.
- `siegeModifiers(choice)` gives `{ghostDamage: 2}`, `{towerReload: 0.65}` or nothing. `curseModifiers(profile)` gives `{startHull: 0.7}` while `cursed > 0`, and `liftCurse` takes one away.
- **Battle:** ghost bolts are launched with `GHOSTS.damage x ghostDamage`, and a tower that has just fired waits its reload x `towerReload`. `createBattle` starts the ship at `max(1, round(hull x startHull))` of its unchanged maximum.

## Server and client
- `POST /ghosts/bargain { choice }` returns 409 with the reason on refusal. Otherwise it writes the report and returns `{ profile, paid, now }`.
- `POST /ghosts/defend` adds `siegeModifiers(bargainFor(profile, now))` to the siege setup. `POST /ghosts/finish` doubles the wrecks' loot when the setup carries `ghostDamage`.
- `POST /captures/start` and `POST /raids/start` add the curse's modifiers and use it up in the same save.
- The client shows the bargain card while the fleet's countdown runs, the captain is free and no bargain is struck. "No bargain" remembers the moon key locally. The Veil calls the fleet off on screen at once.

## Error handling
| Case | Reply |
|---|---|
| Unknown bargain | 409 "There is no such bargain." |
| No Blood Moon, or the fleet has already come or rests | 409 "Bargains are struck while the ghost fleet is on its way." |
| A second bargain the same moon | 409 "You have already struck a bargain this Blood Moon." |
| The fleet arrives while the card is open | The siege starts and the card hides; the bargain may still be struck before `/ghosts/defend` |

## Replays
Modifiers are part of the setup the server makes and keeps, so the replay applies them the same way. A setup without `modifiers` (or with an empty object) plays exactly as before: Property 3 checks that both give the same result.

## Correctness properties
**Property 1: One bargain per Blood Moon.** *For any* profile, time and sequence of choices, at most one bargain is accepted per moon, only while the fleet may sail; Dry Powder takes exactly its share of gold; refused bargains change nothing. Validates Requirements 1.2, 1.3.
**Property 2: The Veil keeps the fleet away and curses the next attack.** *For any* profile under a Blood Moon, after the Veil the fleet can't sail until the moon ends, and the curse count rises by one. Validates Requirement 1.4.
**Property 3: Modifiers change the battle as stated.** *For any* siege, ghost shots fired with the Plunder carry twice the normal damage, tower reloads with Dry Powder are 65% as long, and a cursed start begins at 70% of the hull; with no modifiers the battle is identical to the old one. Validates Requirements 2.1 to 2.4.
**Property 4: The server applies bargains.** The Plunder doubles a siege's loot, a cursed capture starts short of its hull and the curse is used up. Validates Requirements 2.1, 2.3.

## Testing strategy
- `src/sim/bargains.test.ts`: fast-check profiles at random points of the moon's period, summoned or not, resting or not, with random choice sequences (Properties 1 and 2, 200 runs). Random sieges at fleet levels 1 to 5 check every ghost bolt's damage and every tower reload (Property 3). There are example tests for the Veil under a summoned moon (a shrunk counterexample) and the cursed start.
- `src/server/events.test.ts`: Property 4 through the handler: summon, the Plunder, defend, finish, then the Veil, a cursed capture and a clean one.
