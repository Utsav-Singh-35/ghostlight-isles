# Requirements Document

## Introduction
The kraken: on a shared clock, a kraken rises off Last Light. Its tentacles break the surface one at a time beside the towers, squeeze a structure until it falls and slap ships that come close. The captain's towers, ship and fleet must cut every tentacle before the lighthouse is dragged down. A boss fight anyone can join, and a good moment for the video.

## Glossary
- **Kraken window**: one period of the shared kraken clock (11 minutes), with a kraken in 70% of them.
- **Tentacle**: a target that rises, squeezes and slaps.

## Requirements

### Requirement 1: When the kraken rises
**User Story:** As a player, I want the kraken to be a rare shared event, so that it feels like an occasion.
#### Acceptance Criteria
1. THE Kraken clock SHALL be the same for every player and come from the time alone; it SHALL rise for 150 s in the windows that have one.
2. WHILE the kraken is up, THE Game SHALL show a notice with a Fight button; THE Server SHALL start one fight per captain per window and refuse others.
3. THE Title screen SHALL offer a practice fight with the kraken.

### Requirement 2: The fight
**User Story:** As a captain, I want a fight unlike the ghost fleet, so that defending Last Light has variety.
#### Acceptance Criteria
1. Tentacles SHALL rise one at a time (the first after 3 s, then every 7 s), just off the shore beside the island's towers, and SHALL not be hit before they rise.
2. A risen tentacle SHALL squeeze the nearest standing structure, the keep only once nothing else stands, and slap the nearest of the captain's ships within 16 m every 3 s.
3. The ship's weapons and the towers SHALL hurt tentacles; the mortar and rockets SHALL aim at them without a lock.
4. THE Battle SHALL be won when every tentacle is cut, and lost when the keep falls.
5. Battles without a kraken SHALL play exactly as before, and kraken battles SHALL replay exactly.

### Requirement 3: Reward
#### Acceptance Criteria
1. Winning SHALL pay the level's gold and ectoplasm, add infamy and count toward the kraken costume and bounty.
