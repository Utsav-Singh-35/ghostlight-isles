# Requirements Document
## Introduction
A won battle should feel won. When the captain wins, the winners celebrate for a few seconds before the result card: the troops jump and wave their weapons, the captain waves and swings his cutlass, "Victory!" shows and the crew cheers. It serves every player, and the demo video. It is drawn only: no battle rule changes, so every battle replays as before.
## Glossary
- **Win**: what the result card calls a win. A capture when the fort's keep falls; a raid with at least one star; a siege or a trick-or-treat raid when Last Light's keep still stands; the kraken or a fog ambush when every enemy is sunk (the battle ends `repelled`).
- **Winning side**: the captain's side: the landing party (side `player`) in an assault, Last Light's garrison (side `island`) in a siege.
- **Winners**: the troops of the winning side still standing when the battle ends, the captain among them if he is ashore and alive.
- **Celebration**: the few seconds between the end of a won battle and the result card.
## Requirements
### Requirement 1: Who celebrates
**User Story:** As a captain, I want my surviving crew to cheer when we win, so that a hard win feels like one.
#### Acceptance Criteria
1. WHEN a battle ends in a win, THE Game SHALL show the winners celebrating for `VICTORY_SECONDS` before the result card appears.
2. THE Celebration SHALL include exactly the winners: no fallen troop, no troop of the losing side, and the captain only if he is ashore and alive.
3. WHEN a battle ends without a win, THE Game SHALL show no celebration and SHALL show the result card as before.
4. THE result card's win or loss SHALL come from the same rule (`battleWon`), so the celebration and the card never disagree.
### Requirement 2: How it looks and sounds
**User Story:** As a player, I want the win to be loud and clear, so that I notice it and enjoy it.
#### Acceptance Criteria
1. Celebrating troops SHALL jump and wave their weapons over their heads, each in its own rhythm, and turn about as they cheer; the captain SHALL wave and swing his cutlass in turn.
2. THE Game SHALL show "Victory!" in the bottom strip and play a cheer.
3. WHEN winners stand ashore, THE Camera SHALL go to them; otherwise it SHALL stay on the ship, where the captain at the helm waves.
4. THE Celebration SHALL be drawn and heard only: it SHALL NOT change the battle state or the inputs sent to the server.
### Out of scope
- Celebrations outside battles (captures at sea, raids on you while you're away).
- Emotes or celebrations chosen by the player.
