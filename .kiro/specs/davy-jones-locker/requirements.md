# Requirements Document

## Introduction
What happens when a ship sinks. The ship goes down to Davy Jones' Locker, where the captain either solves a timed Lantern Lines escape or pays the Ferryman in ectoplasm. One living crew member drowns and comes back as a ghost: stronger for a few battles, then fading unless kept with ectoplasm. Lost crew can be replaced at the shipwright.

## Glossary
- **Locker**: the state of a sunk ship (`profile.sunk`). A ship in the Locker can't capture, raid or defend, nor start any other battle or board a drifter.
- **Ghost crew**: a crew member with `state: 'ghost'` and a number of battles left. A ghost Gunner reloads faster and its cannonballs hit ghosts at full strength; a ghost Navigator sees ghosts and mines much further.
- **Post**: one of the two crew places aboard, the Gunner and the Navigator (`crew.gunner`, `crew.navigator`). A post is empty (`state: 'none'`) once its ghost fades.
- **Escape**: a Lantern Lines puzzle (see the `island-capture` spec) that the server hands out as a single-use ticket. It is solved **in time** when the answer reaches the server within `LOCKER.puzzleSeconds` plus `LOCKER_GRACE_SECONDS`.
- **Ferryman**: the other way out of the Locker: pay `LOCKER.ferrymanCost` and go at once.

## Requirements

### Requirement 1: Sinking
**User Story:** As a captain, I want sinking to matter without ending my game, so that risk feels real but fair.

#### Acceptance Criteria
1. WHEN the player's ship sinks in any battle the server replays, THE Handler SHALL send it to the Locker.
2. WHEN a ship sinks with living crew aboard, THE Handler SHALL turn one of them, chosen from the battle's seed, into a ghost with `CREW.ghostBattles` battles left.
3. WHILE the ship is in the Locker, THE Handler SHALL refuse captures, raids and sieges.

### Requirement 2: Escaping
**User Story:** As a sunk captain, I want a way back that I can earn or buy, so that I'm never stuck.

#### Acceptance Criteria
1. WHEN the captain chooses the escape, THE Handler SHALL hand out a Lantern Lines puzzle with `LOCKER.puzzleSeconds` to solve it.
2. WHEN the escape is solved in time, THE Handler SHALL free the ship with nothing lost.
3. WHEN the escape fails, runs out of time or is abandoned, THE Handler SHALL free the ship and take `LOCKER.goldLostOnFailure` of the captain's gold, cursed gold first.
4. WHEN the captain pays the Ferryman, THE Handler SHALL charge `LOCKER.ferrymanCost` and free the ship, or refuse if they can't afford it.
5. THE Game SHALL return a freed ship to Last Light.
6. IF the ship is afloat when the captain asks to escape, pay or finish, or a finish names an escape that is not the pending one, THEN THE Handler SHALL refuse it and change nothing.
7. WHEN an escape finishes, THE Handler SHALL rebuild the puzzle from the seed it chose, clean the sent mirror layout and time the escape by its own clock.

### Requirement 3: Ghost crew
**User Story:** As a captain, I want my drowned crew to come back, so that losses turn into a story.

#### Acceptance Criteria
1. WHEN any battle finishes, THE Handler SHALL take one battle from each ghost crew member, and a ghost with none left SHALL fade.
2. WHEN the captain keeps a ghost crew member, THE Handler SHALL charge `CREW.keepGhostCost` and add `CREW.ghostBattles` battles.
3. WHEN the captain hires for an empty post, THE Handler SHALL charge `CREW.hireCost` and add a living crew member.
4. THE shipwright SHALL show each crew member's state, what they do and the actions open to them.
5. IF the post is unknown, the captain can't pay, the crew member to keep is not a ghost or the post to fill is not empty, THEN THE Handler SHALL refuse with a reason and change nothing.

## Out of scope
- Losing the ship, its weapons or its escorts. Sinking costs a crew member and, after a failed escape, gold; the ship comes back as it was.
- Troops. The landing party and the garrison never drown or become ghost crew; the troops killed in a battle are removed by the `landing-parties` rules.
- Leaving the Locker with time. A sunk ship stays sunk until the captain escapes or pays.
- A practice escape. The puzzle only appears in the Locker.
- More posts than the Gunner and the Navigator, and Possession (a ghost crew member taking over an enemy tower), which is planned only if we get ahead of schedule.
- The puzzle generator, which lives in the `island-capture` spec.
