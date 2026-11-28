# Design Document: blood-moon-bargains

## Data
- `Profile.bargain?: { moon, choice }`, where `moon` is `moonKey`: `s<summonedUntil>` for a summoned moon, `m<index>` for the shared one.
- `Profile.cursed?`: captures or raids left that start cursed.
- `BattleSetup.modifiers?: { ghostDamage?, towerReload?, startHull? }`, cleaned by `sanitizeSetup`.
- Numbers in `BARGAINS` (balance.ts).

## Rules
`strikeBargain` in `bargains.ts` checks the moon, records the choice and charges Dry Powder. The Veil sets `ghostRestUntil` past the moon's end (and ends a summoned moon). `/ghosts/defend` reads `bargainFor` and adds `siegeModifiers`; `/ghosts/finish` multiplies the wrecks' loot by `lootMultiplier`. Captures and raids add `curseModifiers` and call `liftCurse`.

## Correctness properties
**Property 1: One bargain per Blood Moon.** *For any* profile, time and sequence of choices, at most one bargain is accepted per moon, only while the fleet may sail; Dry Powder takes exactly its share of gold; refused bargains change nothing. Validates Requirements 1.2, 1.3.
**Property 2: The Veil keeps the fleet away and curses the next attack.** *For any* profile under a Blood Moon, after the Veil the fleet can't sail until the moon ends, and the curse count rises by one. Validates Requirement 1.4.
**Property 3: Modifiers change the battle as stated.** *For any* siege, ghost shots fired with the Plunder carry twice the normal damage, tower reloads with Dry Powder are 65% as long, and a cursed start begins at 70% of the hull; with no modifiers the battle is identical to the old one. Validates Requirements 2.1 to 2.4.
**Property 4: The server applies bargains.** The Plunder doubles a siege's loot, a cursed capture starts short of its hull and the curse is used up. Validates Requirements 2.1, 2.3.
