# Requirements Document

## Introduction
Sea events make sailing a game of its own: drifting fog banks that hide ghost ambushes, a flare that lights the fog, Mary Celeste drifters to board, and torn treasure maps that lead to buried chests guarded by ghosts. Everything comes from the world seed and the clock, so the client and the server agree without talking, and the server replays every fight.

## Glossary
- **Round**: one 5-minute window of the sea's clock. Drifters and ambushes change each round.
- **Fog bank**: a drifting patch of thick fog.
- **Drifter**: an abandoned ship drifting on a slow loop.
- **Ambush**: a battle at sea against ghost ships, round a bare reef or a treasure island's beach.
- **Flare**: F at sea; lights the sea round the ship for a few seconds.

## Requirements

### Requirement 1: Fog banks and the flare
**User Story:** As a captain, I want fog that hides danger and a flare to scout it, so that sailing takes judgement.
#### Acceptance Criteria
1. THE Sea SHALL hold six fog banks drifting round Last Light, the same for every player at the same time.
2. WHILE the ship is in a fog bank, THE Fog SHALL thicken around it.
3. Some fog banks hide an ambush each round. WHEN the ship sails deep into one (60% of the way to its heart), THE Game SHALL start the ambush; THE Server SHALL refuse a bank with no ambush, or one already fought this round.
4. WHEN the captain fires a flare (F, every 20 s), THE Game SHALL show for 8 s, within 260 m, which fog banks hide ghosts, and every drifter and treasure mark.

### Requirement 2: Drifters
**User Story:** As a captain, I want to find abandoned ships, so that the sea rewards exploring.
#### Acceptance Criteria
1. Three drifters SHALL drift each round on slow loops clear of every island.
2. WITHIN 24 m of a drifter, THE Prompt SHALL offer to board it; THE Server SHALL let each drifter be boarded once per captain.
3. A drifter SHALL hold loot (half the time), a treasure map (a quarter) or a ghost crew that springs an ambush (a quarter), and show its captain's last log entry.

### Requirement 3: Treasure maps
**User Story:** As a captain, I want maps that lead somewhere, so that I have a goal at sea.
#### Acceptance Criteria
1. Maps SHALL come from drifters, captured forts (40%), raids with stars (25%) and trick-or-treat gifts; a captain holds at most three.
2. A map SHALL read as a riddle: a bearing and distance from Last Light, the island's torn name, and which shore.
3. WITHIN 30 m of the dig spot, THE Prompt SHALL offer to dig; digging SHALL start a fight with the chest's ghost guardians, and winning SHALL pay the chest and use up the map.

### Requirement 4: Ambush battles
#### Acceptance Criteria
1. In an ambush the ghosts SHALL hunt the ship wherever it sails; there is no keep, no tower and no landing.
2. THE Ambush SHALL be won when every ghost is sunk and lost when the ship sinks; it SHALL replay exactly.
3. Each ghost sunk SHALL pay the usual wreck loot; a won fog or drifter ambush SHALL add 60 gold.
