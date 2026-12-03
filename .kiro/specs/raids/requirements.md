# Requirements Document

## Introduction
Asynchronous raids. A captain attacks a saved copy of another captain's island, or of a rival captain run by the game, while its owner may be offline. The server replays the raid, moves the loot, writes a report for the defender and protects the raided island for a while. A leaderboard ranks captains by infamy.

## Glossary
- **Rival**: one of ten captains run by the game, so the sea is never empty.
- **Storage**: a defender's gold, cursed gold and ectoplasm (a rival's storage is `REWARDS.rivalFill` of its cap).
- **Protection**: a time during which an island can't be raided.
- **Handler**: the game server's request handler, `handle()` in `src/server/api.ts` (persistence spec).
- **Target**: an island that can be raided: a real captain's or a rival's.
- **Raid ticket**: the pending battle the server keeps on the raider's profile from the start of a raid to its finish: an id and the battle setup.
- **Destruction**: the share of the island destroyed, 0 to 1, with the keep counting three times (combat spec).
- **Stars**: 0 to 3 for a battle: one for half the island destroyed, one for the keep, one for all of it.
- **Infamy**: a captain's score on the leaderboard. Raid stars, captures, sunk ghost ships, the kraken and treats for trick-or-treaters add to it.
- **Report**: one entry in a captain's log, newest first, at most `ECONOMY.maxReports` (20).
- **Captain's Log**: the panel L opens, with the captain's reports, the leaderboard, bounties and maps.
- **Toughness**: 1 to 5 stars. A base's comes from its rating: the levels of its towers and mines plus twice its home level. A haunted fort gets one star per fort level.
- **Username**: a registered captain's unique name (accounts spec).
- **Fort level** and **fort report**: a haunted island's level from 1 to 5 (island-capture spec), and the panel that describes a selected haunted island (fort-assault spec).

## Requirements

### Requirement 1: Choosing a target
**User Story:** As a captain, I want a list of islands to raid, so that I can pick a fight I can win.

#### Acceptance Criteria
1. WHEN the captain opens the raid list, THE Handler SHALL return up to 8 targets: at most 5 real captains who are not protected and not the caller, those whose rating is closest to the caller's first, then rivals who are not protected, each with its name, home level, number of defenses and the most it could lose. Demo captains and other captains never see each other here, and a demo captain sees the demo islands first (guest-demo Requirements 2.1, 3.1).
2. THE Handler SHALL refuse to raid the caller's own island, a protected island or an unknown target.

### Requirement 2: Raiding
**User Story:** As a raider, I want my loot to depend on how much I destroy, so that skill pays.

#### Acceptance Criteria
1. WHEN a raid starts, THE Handler SHALL snapshot the defender's defenses and home level into the battle setup.
2. WHEN a raid finishes, THE Handler SHALL replay it and take `REWARDS.raidShare × destruction` of the defender's storage at that moment, cursed gold first.
3. THE raider SHALL gain the loot up to their own storage cap; loot that doesn't fit is lost at sea.
4. THE Handler SHALL add `REWARDS.infamyPerStar` infamy per star to the raider.
5. THE Handler SHALL accept each raid ticket only once.

### Requirement 3: The defender's side
**User Story:** As a defender, I want to know what happened while I was away, and a breather after a raid.

#### Acceptance Criteria
1. WHEN a raid on a captain finishes, THE Handler SHALL write one report on the defender's profile saying who raided, the stars and what was taken.
2. WHEN a raid destroys anything, THE Handler SHALL protect the defender for `REWARDS.raidProtectionHours`.
3. THE Game SHALL show the time left on protection.

### Requirement 4: Leaderboard and log
**User Story:** As a captain, I want to see where I stand, so that infamy means something.

#### Acceptance Criteria
1. THE Handler SHALL return the 10 most infamous captains, real and rival, with the caller's own rank. Demo captains other than the caller are left out (guest-demo Requirement 3.3).
2. THE Game SHALL show the leaderboard and the captain's reports in the Captain's Log (L).

### Requirement 5: Finding rivals and paying them back
**User Story:** As a captain, I want to raid a player by username, strike back at whoever raided me, and see how tough an island is first, so that raids feel personal and fair.

#### Acceptance Criteria
1. WHEN a captain searches for a registered username (in any letter case), THE Handler SHALL answer that captain as a raid target, or 404 if there is none; a captain can't find themselves.
2. WHEN another captain raids a player's island, THE Report in the defender's log SHALL name the raider and let the defender raid them back with one button, under the usual protection rules.
3. THE Raid list and search SHALL show each target's toughness as 1 to 5 stars, from the strength of its defenses.
4. THE Fort report and island labels SHALL show each haunted fort's toughness as 1 to 5 stars, one per fort level.

## Out of scope
- Live raids, where the defender fights back as it happens. Live ship-to-ship play is out until after the hackathon.
- Lasting damage. A raid takes resources only; the defender's defenses, crew and troops are untouched.
- Rivals that raid players or run low. A rival's storage always refills to `REWARDS.rivalFill` of its cap.
- Finding guests or rivals by name. Search finds registered usernames only.
- Watching a raid on your own island. The defender gets the report only.
- Protection for raiders. Raiding neither gives the raider protection nor ends their own.
