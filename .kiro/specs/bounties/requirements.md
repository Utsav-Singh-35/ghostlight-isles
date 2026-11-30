# Requirements Document

## Introduction
Bounties give captains a reason to come back each day and to try every part of the game. Each day brings three tasks picked from a pool (sink ghost ships, capture a fort, board drifters, drive off the kraken and more), and each pays once. The server counts progress from the captain's own stats, so nothing can be claimed that didn't happen.

## Glossary
- **Day**: a calendar day in UTC.
- **Pool**: the nine bounties in `BOUNTIES.pool`, each with a stat, a goal, a text and a reward.
- **Board**: today's three bounties, the stats' counts when the day began (the base), and the ones claimed.
- **Progress**: a stat's count now minus its base, from 0 up to the goal.

## Requirements

### Requirement 1: Today's board
**User Story:** As a captain, I want a few clear tasks each day, so that I always have something to aim for.
#### Acceptance Criteria
1. Each day THE Board SHALL hold three different bounties from the pool, picked by the captain's id and the day, the same all day.
2. THE Progress SHALL count only what happened after the day's board began, and SHALL never pass the goal.
3. WHEN the day turns, THE Server SHALL start a new board before the first request that changes a counted stat or reads the board, so that day's progress starts at zero.
4. THE Captain's Log SHALL show the board: each bounty's text, progress, reward, and a Claim button once it is done.

### Requirement 2: Claiming
**User Story:** As a captain, I want to be paid once for each finished bounty, so that the reward feels earned.
#### Acceptance Criteria
1. WHEN the captain claims a finished bounty, THE Server SHALL pay its gold and ectoplasm up to the storage caps, mark it paid and count one bounty claimed.
2. IF the bounty isn't one of today's, is already paid, or isn't finished, THEN THE Server SHALL refuse with a reason and change nothing.

## Out of scope
- Weekly or shared bounties, streaks, and rerolling a board.
