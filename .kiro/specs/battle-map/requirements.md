# Requirements Document

## Introduction
A small map in the top-right corner of every battle shows the whole fight from above: the island, its walls and towers, every ship and every troop of both sides, with live counts and arrows at the edge for enemies coming from beyond it. The owner asked for it on Dec 4, to see where the enemy is coming from in a raid and how many troops each side has left. It serves players who lose track of the fight behind the camera, and judges who need to read a battle at a glance.

## Glossary
- **Map**: the square map at the top of the battle HUD's right column, north up.
- **Your side**: the attackers in a fort battle, raid or ambush (the player's troops, ships and captain); the island's garrison, its towers and the captain in a siege.
- **Their side**: everyone hostile to your side: the island's garrison and towers in an assault, the ghost fleet and its boarders in a siege, and every ghost ship.
- **Map range**: how far from the island's centre the map reaches, in metres.
- **Edge arrow**: a mark on the map's edge pointing at an enemy ship beyond the map range.
- **Hidden**: a ghost ship the fog hides (`isRevealed` is false) or a mine the player can't see (`isMineVisible` is false).

## Requirements

### Requirement 1: What the map shows
**User Story:** As a captain in a battle, I want a map of the whole fight, so that I can see where the enemy is and where my troops are without turning the camera.
#### Acceptance Criteria
1. WHILE a battle is on, THE Map SHALL show, from above with north up, the island's coastline, the fort wall if it has one, every structure (destroyed ones dimmed), your flagship, escorts and support boats, every ghost ship that isn't hidden, and every living troop.
2. THE Map SHALL tell the sides apart by shape as well as colour: your troops as blue circles, the enemy's as diamonds (red for the living, spectral green for the dead), ships as triangles pointing the way they sail, and your captain as a larger ringed dot.
3. IF an enemy ship that isn't hidden is beyond the map range, THEN THE Map SHALL show an edge arrow pointing at it instead of the ship.
4. THE Map SHALL never show a hidden ghost ship or a hidden mine, so the fog and the Spirit Lanterns keep their job.

### Requirement 2: Live counts
**User Story:** As a captain, I want to see how many troops and ships each side has left, so that I know who is winning.
#### Acceptance Criteria
1. THE Map SHALL show, under it, your living troops ashore and those still aboard, your ships afloat, their living troops, and their ships afloat, updated as the battle runs.
2. Their ships SHALL be counted whether hidden or not, so a ghost ship lurking in the fog still counts.

### Requirement 3: It costs nothing and changes nothing
**User Story:** As a player on a laptop, I want the map not to slow the game, and as the server, I want it never to touch the battle.
#### Acceptance Criteria
1. THE Map SHALL be drawn on a 2D canvas in the HUD, at most 15 times a second, and SHALL add no WebGL draw call.
2. THE Map SHALL only read the battle state; battles SHALL replay exactly as before.
3. WHEN the battle ends or the player leaves it, THE Map SHALL hide.

## Out of scope
- Clicking the map to steer or to lock a target.
- A map at sea outside battles.
- Turning the map with the camera; it stays north up, like the compass.
