# Requirements Document

## Introduction
A captain's fleet: three classes of ship (sloop, brig and galleon), a choice of flagship, and up to two escorts that sail into battle beside it and fight on their own. The ship also gains two weapons: the Harpoon Gun, a long-range bolt at one target in any direction, and the Rocket Volley, a spread of rockets that also scatters troops. Everything runs in the replayable battle simulation, so the server checks every fight.

## Glossary
- **Ship class**: sloop, brig or galleon. Each changes the hull, speed, turning, broadside and room for troops.
- **Flagship**: the ship the captain sails and steers.
- **Escort**: another of the captain's ships that sails with the flagship and fights by itself.
- **Fleet**: every ship the captain owns, at most `FLEET.maxShips`.
- **Room aboard**: the space for the landing party on the flagship (`spaceFor(profile).ship`, landing-parties spec).
- **Shipwright**: the base panel's tab for the ship's parts, the fleet and the crew.
- **Locked target**: the structure or revealed ghost the captain chose with T or a click (fort-assault spec).
- **Revealed ghost ship**: a ghost ship that can be seen and aimed at: near the flagship's stern lantern or a standing Spirit Lantern, or while the Bat Swarm is out (`isRevealed`).
- **Trial**: a new captain's first `ECONOMY.trialBattles` battles, in which every ship weapon is lent at level 1 or more (base-building spec).

## Requirements

### Requirement 1: Owning ships
**User Story:** As a captain, I want to buy ships of different classes and choose which ones sail, so that I can shape my fleet to the fight.

#### Acceptance Criteria
1. THE Profile SHALL start with one brig, as its flagship, and captains saved before fleets SHALL read as that.
2. WHEN a captain buys a ship, THE Server SHALL charge exactly its class's price and add it, or refuse it with no change if the fleet is full or the captain can't pay.
3. WHEN a captain makes a ship the flagship, THE Server SHALL accept any ship they own, and that ship SHALL stop being an escort.
4. WHEN a captain sets a ship to sail as an escort, THE Server SHALL refuse the flagship, a ship already sailing, or a third escort, and change nothing.
5. THE Shipwright SHALL list the fleet with each ship's class and role, and offer every action above.

### Requirement 2: Ship classes
**User Story:** As a player, I want each class to feel different, so that choosing a flagship matters.

#### Acceptance Criteria
1. THE Loadout SHALL scale the hull, the top speed, the turning rate and the broadside's shots by the flagship's class, as in `FLEET.classes`.
2. THE Room aboard for troops SHALL change by the flagship's class.
3. THE Ship's model SHALL show its class: a small single-masted sloop, the two-masted brig, a big three-masted galleon.

### Requirement 3: Escorts in battle
**User Story:** As a captain attacking a fort, I want my other ships to fight beside me, so that I can take on stronger forts.

#### Acceptance Criteria
1. THE Battle SHALL put each escort beside the flagship at the start.
2. Escorts SHALL sail a ring round the island, each on its own heading, never onto land, and fire volleys at the nearest enemy structure or revealed ghost ship within range; they SHALL never fire at troops or their own side.
3. THE Island's towers and the ghost ships SHALL fire at escorts; an escort that sinks is back for the next battle.
4. IN a siege, escorts SHALL defend Last Light against the ghost ships.

### Requirement 4: New weapons
**User Story:** As a captain, I want more ways to fight, so that each fort can be taken more than one way.

#### Acceptance Criteria
1. WHEN the captain presses H with a Harpoon Gun fitted and ready, THE Ship SHALL fire one heavy bolt at the locked target, or the nearest target within range in any direction, and do nothing when none is in range.
2. WHEN the captain presses V with a Rocket Volley fitted and ready, THE Ship SHALL fire a spread of rockets at the locked target or the nearest structure within range, hurting structures, ships and enemy troops where each lands, never its own side.
3. THE Shipwright SHALL sell both in three levels, and a new captain's trial SHALL lend both.

### Requirement 5: Ship models
**User Story:** As a captain, I want each class of ship to look like the ship it is, so that a sloop, a brig and a galleon read apart at a glance and look like the pirate ships the owner chose as references.
#### Acceptance Criteria
1. THE Renderer SHALL draw every ship with railings along its decks, a painted wale along each side in its hull's trim colour, a crow's nest on the mainmast and a pennant at each masthead.
2. THE Renderer SHALL give a brig a raised forecastle and quarterdeck, and a galleon a raised forecastle, a two-tier stern castle with two rows of lit windows, and a second, lower row of gun ports.
3. The crew, the helm, the wheel and the lanterns SHALL stand on the decks, and no raised deck SHALL cover the helm, so the captain at the wheel is never inside the ship.
4. Every new part SHALL be merged into the ship's hull mesh, so the detail adds no draw call, and costumes SHALL still colour it (paint, figurehead, sails, lantern).
5. The models SHALL be our own geometry, matched by eye to the owner's reference ships, with nothing taken from their files. Speed, hull, guns and battles SHALL not change.

## Out of scope
- Selling, scrapping or losing a ship for good. A captain keeps every ship bought, and a sunk escort sails again in the next battle.
- Upgrading one ship on its own. The captain's hull, cannon and weapon levels apply to the flagship only; an escort has a fixed health by class and fires level-1 cannonballs.
- Steering escorts or giving them orders.
- Escorts in the open sea. They appear only in battles.
- Escorts with Salt Shot, Witchfire, the Bat Swarm, the mortar, the harpoon, rockets or troops aboard.
- Ship-to-ship battles between players. Live multiplayer waits until after the hackathon.

