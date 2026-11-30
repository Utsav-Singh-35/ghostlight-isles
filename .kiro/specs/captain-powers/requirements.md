# Requirements Document

## Introduction
Captain's powers give every battle one decisive move. A captain picks a power at Last Light and uses it with X, once per cooldown. Each power is a piece of sea folklore turned into a tactical choice: raise your own dead, light a false lantern that draws the enemy's fire, or put the Black Spot on a target. Powers run inside the replayable battle simulation, so the server's replay decides what they did.

## Glossary
- **Power**: Dead Man's Call, Will-o'-Wisp or Black Spot (`AbilityId`). One per captain.
- **Cooldown**: the 40 s after a power is used before it can be used again (`ABILITIES.cooldownSeconds`).
- **Working**: the time a power's effect lasts after use (`abilityUntil`).
- **Raised troop**: one of the captain's fallen troops brought back by Dead Man's Call (`Troop.risenUntil` set).
- **Decoy**: the Will-o'-Wisp's false light out at sea (`BattleState.wisp`, target id `DECOY_ID` −1).
- **Mark**: the target under the Black Spot (`BattleState.marked`).
- **Own side**: the landing party in an assault, the garrison in a siege.

## Requirements

### Requirement 1: Choosing a power
**User Story:** As a captain, I want to pick the power that suits my fights, so that battles play differently from captain to captain.
#### Acceptance Criteria
1. THE Base panel (Captain tab) SHALL list the three powers with what each does, and WHEN the captain chooses one, THE Server SHALL save it, free, and refuse anything that isn't a power with no change.
2. THE Loadout SHALL carry the chosen power into every capture, raid, siege, ambush, kraken fight and trick; captains saved before powers SHALL have the Black Spot.
3. THE Base panel SHALL mark the chosen power and say how long the cooldown is.

### Requirement 2: Using a power
**User Story:** As a captain in battle, I want one strong move on a cooldown, so that timing it well wins fights.
#### Acceptance Criteria
1. WHEN the captain presses X and the power is ready, THE Battle SHALL use it; it SHALL be spent, and the cooldown SHALL start, only when it does something.
2. WHEN Dead Man's Call is used, THE Battle SHALL raise every fallen troop of the captain's own side (never Deckhands, each troop at most once per battle) at 60% of its health for 12 s, after which they SHALL fall again; raised troops SHALL still count as lost.
3. WHEN the Will-o'-Wisp is used, THE Battle SHALL place a decoy 30 m out to sea from the ship (away from the island), and for 7 s every tower and ghost ship SHALL aim at the decoy and never at the ship.
4. WHEN the Black Spot is used, THE Battle SHALL mark the locked target if it is within 110 m (plus the keep's extra reach), or else the nearest enemy within that range, and for 10 s the mark SHALL take double damage from shots, Witchfire and mines; nothing else SHALL.
5. THE Battle HUD SHALL show the power's name, its key (X) and whether it is Ready, Working or recharging (seconds left).
6. IF the captain presses X while the power recharges, or while Dead Man's Call has nobody to raise, or while the Black Spot has no enemy in range, THEN THE Battle SHALL change nothing.
7. THE Renderer SHALL draw raised troops as ghosts (green, see-through), the decoy as a warm light with sparks, and the mark as a black ring over the target.

### Requirement 3: Fair play
**User Story:** As a defender, I want powers to be checked like everything else, so that nobody can fake one.
#### Acceptance Criteria
1. Battles with powers SHALL replay exactly on the server from the setup and the recorded inputs.
2. Setups without a power, from before powers existed, SHALL play exactly as before, and the X flag SHALL do nothing in them.

## Out of scope
- Powers for defenders or for the ghost fleet.
- More than one power at once, or upgrading powers.
- Possession of enemy towers (kept for after the hackathon).
