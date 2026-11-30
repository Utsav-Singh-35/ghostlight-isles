# Requirements Document

## Introduction
Trick or Treat brings Halloween's oldest custom to Last Light. Now and then a rival captain drops anchor off the island with a demand. Give a treat and they leave in peace, sometimes with a treasure map in thanks; refuse and their haunted crew plays a trick on the island, which pays well if the captain beats it. Callers come from the captain's id and the clock, so the server knows who is calling without being told.

## Glossary
- **Round**: one 6-minute window of the callers' clock.
- **Caller**: a rival captain at anchor off Last Light for one round. 60% of rounds have one.
- **Demand**: what the caller asks: 8% of the captain's gold, in tens, from 60 to 400.
- **Treat**: paying the demand. **Trick**: the short siege that follows a refusal.
- **Answered**: a caller the captain has treated or refused (`visit:<round>` claimed).

## Requirements

### Requirement 1: Callers
**User Story:** As a captain, I want visitors at my island, so that Last Light feels lived in and the theme is everywhere.
#### Acceptance Criteria
1. THE Game SHALL work out from the captain's id and the clock whether a caller is at Last Light, who they are and what they demand.
2. WHILE a caller waits and nothing more urgent is happening (the ghost fleet, the kraken), THE Game SHALL show who it is, the demand, what refusing risks and pays, and two buttons: "Give a treat (N gold)" and "Refuse".
3. THE Caller's ship SHALL ride at anchor off Last Light, sails furled and lanterns lit.
4. A caller SHALL be answered once. IF the caller is answered, or the captain's ship is in Davy Jones' Locker, THEN THE Game SHALL show no caller, and THE Server SHALL refuse to treat or trick.

### Requirement 2: Treat
**User Story:** As a captain, I want a peaceful way out, so that I can avoid a fight.
#### Acceptance Criteria
1. WHEN the captain gives a treat, THE Server SHALL charge exactly the demand (cursed gold first), add 3 infamy, count the caller answered, and in 30% of treats (if the captain holds fewer than three maps) give a treasure map.
2. IF the captain can't pay the demand, THEN THE Server SHALL refuse with a reason and change nothing.

### Requirement 3: Trick
**User Story:** As a captain, I want refusing to be a gamble, so that it is a real choice.
#### Acceptance Criteria
1. WHEN the captain refuses, THE Server SHALL start a short siege of Last Light: two haunted ships at the captain's home level, one boarder each, 2:00 long.
2. WHEN the replay shows both ships sunk, THE Server SHALL pay 1.5 times the demand in gold and the wrecks' ectoplasm.
3. IF the lighthouse falls, THEN THE Server SHALL take the demand, or all the gold there is if less. IF dawn comes with the lighthouse standing, THEN nothing SHALL be taken.

## Out of scope
- Treat chests that a defender sets out for raiders (an idea from the brief).
- Callers who are real players.
