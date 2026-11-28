# Requirements Document

## Introduction
Trick or Treat: now and then a rival captain drops anchor at Last Light with a demand. Give a treat and they leave in peace (sometimes leaving a treasure map); refuse and their haunted crew plays a trick on the island, which pays well if beaten.

## Requirements

### Requirement 1: Callers
#### Acceptance Criteria
1. THE Game SHALL work out from the captain's id and the clock whether a caller is at Last Light (in 60% of 6-minute rounds), who it is and what they demand (8% of the captain's gold, 60 to 400, in tens).
2. WHILE a caller waits, THE Game SHALL show who it is, the demand, and two buttons: Give a treat and Refuse.
3. A caller SHALL be answered once; an answered or sunk captain SHALL see no caller.

### Requirement 2: Treat
#### Acceptance Criteria
1. Giving a treat SHALL cost exactly the demand (refused with no change if the captain can't pay), add 3 infamy and sometimes (30%) give a treasure map.

### Requirement 3: Trick
#### Acceptance Criteria
1. Refusing SHALL start a short siege of Last Light by two haunted ships at the captain's home level.
2. Holding the island SHALL pay 1.5 times the demand if every ship is sunk; losing the keep SHALL cost the demand, or all the gold there is.
