# Requirements Document

## Introduction
The kraken is a boss fight at home. On a clock shared by every player, a kraken rises off Last Light. Its tentacles break the surface one at a time beside the towers, curl over a structure and squeeze it down, and slap ships that come close. The captain's towers, ship, escorts and gunboats must cut every tentacle before the lighthouse is dragged under. It gives defending Last Light a second kind of threat, and makes a strong moment for the video.

## Glossary
- **Kraken window**: one 11-minute period of the shared kraken clock. 70% of windows have a kraken, up for 2:30.
- **Kraken level**: 1 to 5; the captain's home level plus one for every two krakens they have driven off.
- **Tentacle**: a target that rises at a set time, squeezes one structure and slaps nearby ships. **Cut** once its health is gone.
- **Grip**: the structure a tentacle is squeezing.
- **Claim**: the server's record that this captain has fought this window (`kraken:<index>`).

## Requirements

### Requirement 1: When the kraken rises
**User Story:** As a player, I want the kraken to be a rare shared event, so that it feels like an occasion.
#### Acceptance Criteria
1. THE Kraken clock SHALL be worked out from the time alone, the same for every player. In a window that has a kraken, it SHALL be up for exactly 150 s.
2. WHILE the kraken is up and this captain hasn't fought it, THE Game SHALL show a notice with the time left and a Fight button. The ghost fleet's warning SHALL take priority over it.
3. WHEN the captain asks to fight, THE Server SHALL start one fight per captain per window. IF the kraken isn't up, or the captain has already fought this window, or their ship is in Davy Jones' Locker, THEN it SHALL refuse with a reason and change nothing.
4. THE Title screen SHALL offer a practice kraken fight that saves nothing.

### Requirement 2: The fight
**User Story:** As a captain, I want a fight unlike the ghost fleet, so that defending Last Light has variety.
#### Acceptance Criteria
1. THE Tentacles SHALL rise one at a time, the first after 3 s and then one every 7 s, just off the shore beside the island's towers. IF a tentacle hasn't risen, THEN nothing SHALL hurt it.
2. WHILE risen, a tentacle SHALL squeeze the nearest standing structure (the keep only once nothing else stands) and slap the nearest of the captain's ships within 16 m every 3 s.
3. THE Ship's weapons, the escorts and the towers SHALL treat tentacles as living targets (gunboats keep to troops); the Pumpkin Mortar and the Rocket Volley SHALL aim at them without a lock; the ship SHALL start with cannonballs loaded.
4. THE Battle SHALL be won when every tentacle is cut, lost when the keep falls, and end at dawn after 3:00.
5. Sieges without a kraken, and every setup from before the kraken, SHALL play exactly as before, and kraken battles SHALL replay exactly.
6. THE Battle HUD SHALL show each risen tentacle's health, a tip that explains the fight, and the tentacles cut at the end.

### Requirement 3: Reward
**User Story:** As a captain, I want driving off the kraken to pay, so that it is worth the risk.
#### Acceptance Criteria
1. WHEN the server's replay shows every tentacle cut, THE Server SHALL pay the level's gold and ectoplasm up to the storage caps, add 25 infamy and count one kraken slain. IF the fight is lost, THEN it SHALL pay nothing.
2. THE Kraken slain count SHALL unlock the kraken figurehead and sails, and count toward the kraken bounty.

## Out of scope
- A kraken at sea or in raids on other captains.
- Tentacles that move, or a body to target.
