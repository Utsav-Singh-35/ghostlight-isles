# Requirements Document

## Introduction
Sea events make sailing a game of its own between battles:
- drifting fog banks that hide ghost ambushes;
- a flare that scouts the fog;
- Mary Celeste drifters to board;
- torn treasure maps that lead to buried chests guarded by ghosts.

Everything is worked out from the world seed and the clock, so the client and the server agree without talking, and the server replays every fight before it pays.

## Glossary
- **Round**: one 5-minute window of the sea's clock. Drifters and ambushes change each round.
- **Fog bank**: a drifting patch of thick fog, 70 to 120 m across. **Armed**: it hides a ghost ambush this round.
- **Depth**: how far into a fog bank the ship is, 0 at the edge and 1 at the heart.
- **Flare**: F at sea; lights 260 m of sea for 8 s.
- **Drifter**: an abandoned ship drifting on a slow loop. **Find**: what it holds (loot, a map or a ghost crew).
- **Treasure map**: a riddle that names an island and a shore; **dig spot**: just off that shore.
- **Ambush**: a battle at sea against ghost ships, round a bare reef or a treasure island's beach.
- **Sea level**: the fort level an island would have at that distance from Last Light, 1 to 5.
- **Claim**: the server's record that this captain has taken an event (`fog:<round>:<bank>`, `drift:<round>:<index>`).

## Requirements

### Requirement 1: Fog banks and the flare
**User Story:** As a captain, I want fog that hides danger and a flare to scout it, so that sailing takes judgement.
#### Acceptance Criteria
1. THE Sea SHALL hold six fog banks drifting round Last Light, the same for every player at the same time.
2. WHILE the ship is in a fog bank, THE Fog SHALL thicken around it by its depth, easing in and out.
3. WHEN the ship sails 60% of the way into an armed fog bank, THE Game SHALL start the ambush. IF the bank isn't armed, or this captain has already fought it this round, THEN THE Server SHALL refuse with a reason and change nothing.
4. WHILE an armed bank is within 120 m of the ship, THE Sea SHALL show faint green ghost-lights inside it.
5. WHEN the captain fires a flare (F, every 20 s), THE Sea SHALL light 260 m round the ship for 8 s: armed banks' ghost-lights glow bright, and drifters and treasure marks show through the fog. IF the flare is recharging, THEN THE Game SHALL say how many seconds are left.

### Requirement 2: Drifters
**User Story:** As a captain, I want to find abandoned ships, so that the sea rewards exploring.
#### Acceptance Criteria
1. THE Sea SHALL hold three drifters each round, each circling slowly on its own loop at least 90 m off every island.
2. WITHIN 24 m of a drifter, THE Prompt SHALL offer to board it (key 1). THE Server SHALL let each drifter be boarded once per captain. IF the drifter has drifted out of reach or was already searched, THEN it SHALL refuse with a reason.
3. THE Find SHALL be loot (half the time: 80 to 220 gold and 6 to 18 ectoplasm), a treasure map (a quarter, loot instead if three maps are held) or a ghost crew that springs an ambush (a quarter). THE Game SHALL show the drifter captain's last log entry.

### Requirement 3: Treasure maps
**User Story:** As a captain, I want maps that lead somewhere, so that I have a goal at sea.
#### Acceptance Criteria
1. Maps SHALL come from drifters, captured forts (40%), raids that earn stars (25%) and trick-or-treat treats (30%). A captain SHALL hold at most three.
2. A map SHALL read as a riddle: a compass bearing and rough distance from Last Light, the island's name with letters torn out, and which shore. THE Captain's Log SHALL list every map held.
3. THE Sea SHALL show a glowing X on the beach within 180 m, or under a flare. WITHIN 30 m of the dig spot, THE Prompt SHALL offer to dig (key 2).
4. WHEN the captain digs, THE Server SHALL start a fight with the chest's guardians (1 to 3 ghost ships at level 1 to 3 by fort level). IF the captain doesn't hold that map, THEN it SHALL refuse.
5. WHEN the replay shows every guardian sunk, THE Server SHALL pay the chest (250 to 900 gold, 15 to 55 ectoplasm by fort level) and remove the map. IF the fight is lost or fled, THEN the map SHALL stay.

### Requirement 4: Ambush battles
**User Story:** As a captain, I want sea fights to feel different from forts, so that the open sea is dangerous.
#### Acceptance Criteria
1. In an ambush THE Ghosts SHALL hunt the ship wherever it sails. There SHALL be no keep, no tower, no mine, no bonus target and no landing.
2. THE Ambush SHALL be won when every ghost ship is sunk, lost when the ship sinks, fled with Retreat, and end at dawn after 2:00. It SHALL replay exactly.
3. Each ghost ship sunk SHALL pay the usual wreck loot. A won fog or drifter ambush SHALL add 60 gold.
4. Fights at sea SHALL use the captain's ship, weapons, escorts and power like any battle, and a sinking SHALL send the ship to Davy Jones' Locker.

## Out of scope
- Fog that changes battles, or ambushes in the shared Blood Moon fleet.
- Other players seeing your flare, or fighting over the same drifter.
