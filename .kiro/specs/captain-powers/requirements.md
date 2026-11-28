# Requirements Document

## Introduction
Captain's powers: one active power a captain picks at Last Light and uses in battle with X, on a cooldown. Each one turns a spooky idea into a tactical choice: raise the dead, light a false lantern, or put the Black Spot on a target. They run inside the replayable battle simulation.

## Glossary
- **Power**: Dead Man's Call, Will-o'-Wisp or Black Spot.
- **Decoy**: the Will-o'-Wisp's false light out at sea.
- **Mark**: the target under the Black Spot.

## Requirements

### Requirement 1: Choosing a power
**User Story:** As a captain, I want to pick the power that suits my fights, so that battles play differently.
#### Acceptance Criteria
1. THE Base panel SHALL list the three powers with what each does, and THE Server SHALL save the one chosen, free, refusing anything else.
2. THE Loadout SHALL carry the chosen power; captains saved before powers SHALL have the Black Spot.

### Requirement 2: Using a power
**User Story:** As a captain in battle, I want one strong move on a cooldown, so that timing matters.
#### Acceptance Criteria
1. WHEN the captain presses X and the power is ready, THE Battle SHALL use it; it SHALL be spent (and the cooldown start) only when it does something.
2. Dead Man's Call SHALL raise the captain's own fallen troops (never Deckhands, each at most once) at 60% health for 12 s; they SHALL still count as lost.
3. Will-o'-Wisp SHALL place a decoy 30 m out to sea from the ship; for 7 s towers and ghost ships SHALL aim at the decoy and never at the ship.
4. Black Spot SHALL mark the locked target, or the nearest enemy within 110 m; for 10 s the mark SHALL take double damage and nothing else SHALL.
5. THE Battle HUD SHALL show the power, its key and its cooldown.

## Requirement 3: Fair play
#### Acceptance Criteria
1. Battles with powers SHALL replay exactly on the server.
