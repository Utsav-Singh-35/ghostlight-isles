# Requirements Document

## Introduction
Bounties: three tasks a day that send the captain to every part of the game, each paid once.

## Requirements

### Requirement 1: Today's board
#### Acceptance Criteria
1. Each day (UTC) THE Board SHALL show three bounties picked from the pool by the captain's id and the day, with progress since the day began.
2. Progress SHALL count only what happened after the day's board began, and never pass the goal.

### Requirement 2: Claiming
#### Acceptance Criteria
1. THE Server SHALL pay a finished bounty once, up to the storage cap, and refuse an unfinished, claimed or unknown one with no change.
