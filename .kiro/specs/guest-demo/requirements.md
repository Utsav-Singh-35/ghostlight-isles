# Requirements Document
## Introduction
A judge who starts as a guest should see the whole game within minutes, not after hours of growing Last Light. So every new guest starts with a built-up demo base and a demo fleet, and only demo guests can raid three big demo islands. The demo is for guest accounts only: captains who sign up start from the beginning, demo guests and other captains never raid each other, and demo guests stay off other captains' leaderboards, so progress in the real game stays fair.
## Glossary
- **Demo captain**: a guest created with the demo base, marked `Profile.demo`. Only `/guest` makes one.
- **Demo base**: Last Light at its highest level with every plot of land, defenses on most of its spots, a garrison ashore and storage to build with (`DEMO` in balance.ts).
- **Demo fleet**: the demo captain's ships, ship weapons and landing party.
- **Demo island**: one of three big bases run by the game (`DEMO.islands`). It is raided like a rival, and only demo captains see it.
- **Fresh start**: the start every captain had before this change (`createProfile`): Last Light at level 1 with one Cannon Tower, 600 gold and a brig.
- **Other captain**: any captain who is not a demo captain: registered captains, and guests who started fresh (every guest made before this change, and guests made with `fresh`).
- **Rival**, **Raid list**, **Leaderboard**, **Protection**, **Storage**: as in the raids spec.
- **Spot**, **Placement rules**: as in the free-placement spec.
## Requirements
### Requirement 1: Guests start with the demo base
**User Story:** As a judge with a few minutes, I want my guest captain to start with a big base and a strong fleet, so that I can see building, raids and sieges at their best without growing an island first.
#### Acceptance Criteria
1. WHEN a guest captain is created, THE Handler SHALL give them the demo base: Last Light at level `DEMO.homeLevel` with every plot of land, `DEMO.towers` towers of each kind, `DEMO.mines` mines and `DEMO.troops.island` ashore, and SHALL mark them a demo captain.
2. THE Demo base SHALL obey the base rules: every tower and mine stands at a spot the placement rules allow, clear of the others of its kind, in a slot that exists, with at least `DEMO.freeTowerSpots` tower spots and `DEMO.freeMineSpots` mine spot left to build on.
3. THE Demo captain SHALL sail the demo fleet (`DEMO.fleet`, `DEMO.weapons`, `DEMO.troops.ship` aboard), with every troop inside the room aboard and ashore, and SHALL start with `DEMO.resources`, inside their storage, and no trial battles.
4. THE Demo base SHALL be built from the captain's id: two guests may differ in where their towers stand, but never in what they have.
5. WHERE a request to create a guest asks for a fresh start (`fresh: true`, used by tests and the `?fresh` address), THE Handler SHALL create the guest exactly as before this change, not as a demo captain.
### Requirement 2: Demo islands to raid
**User Story:** As a demo captain, I want a few big bases to raid, so that the raid I show is against a real fortress.
#### Acceptance Criteria
1. WHEN a demo captain opens the raid list, THE Handler SHALL list every demo island first, marked as a demo island, with its name, level, defenses, toughness and the loot it could lose, followed by the usual targets.
2. THE Handler SHALL build each demo island from its seed: its own coastline, the towers and mines `DEMO.islands` gives it at spots the placement rules allow, its garrison, and storage of `REWARDS.rivalFill` of a level-3 cap. Every raid on it SHALL meet the same island.
3. WHEN a demo captain raids a demo island, THE Handler SHALL replay the battle like any raid and pay `REWARDS.raidShare` times the destruction of the island's storage, and SHALL NOT protect the island afterwards, so every demo captain can raid it at any time.
4. IF a captain who is not a demo captain asks to raid a demo island, THEN THE Handler SHALL refuse with 403 and change nothing.
### Requirement 3: Demo captains and other captains stay apart
**User Story:** As a player who signed up, I want free demo fleets and demo bases kept out of my game, so that what I win and lose stays fair.
#### Acceptance Criteria
1. THE Raid list SHALL show a demo captain only demo islands, other demo captains and rivals, and SHALL show any other captain no demo captain and no demo island.
2. IF a demo captain asks to raid or find a captain who is not a demo captain, or another captain asks to raid a demo captain, THEN THE Handler SHALL refuse with 403 and change nothing.
3. THE Leaderboard SHALL list no demo captain except the caller.
### Requirement 4: Signing up starts your own captain
**User Story:** As a guest who enjoyed the demo, I want to sign up and play the real game, so that what I build is my own.
#### Acceptance Criteria
1. WHEN a demo captain registers, THE Handler SHALL keep their player id and give them the fresh start under their new username, no longer a demo captain. The demo base stays with guests.
2. WHEN a guest who started fresh registers, THE Handler SHALL keep every part of their progress, as before (accounts Requirement 2.4).
3. THE Sign-up form SHALL tell a demo captain, before they submit, that their new captain starts fresh, and its button SHALL say so.
### Requirement 5: Saying it plainly
**User Story:** As a judge, I want to be told that the big base is a demo for guests, so that I don't mistake it for the normal start.
#### Acceptance Criteria
1. THE Title screen, THE Captain bar and THE Base panel SHALL tell a demo captain that the demo base is for guest accounts only and that captains who sign up start fresh.
2. THE Raid list SHALL mark each demo island as a demo island for guests, and THE Leaderboard SHALL tell a demo captain that other captains don't see them on it.
3. THE README and the Devpost description SHALL say that guests start with the demo base and that it is for guest accounts only.
#### Requirement 6: A warning on phones and tablets
**User Story:** As a judge or player who opens the link on a phone or tablet, I want to be told at once that the game is made for a laptop or desktop, so that I don't take small text and missing controls for a broken game.
#### Acceptance Criteria
1. WHEN the game opens on a device whose main pointer is touch (coarse, with no hover), or in a window narrower than `SCREEN.minWidth` (700 px), THE Game SHALL show a warning over the page, before anything else, saying that Ghostlight Isles is designed for a laptop or desktop with a keyboard and a bigger screen.
2. THE warning SHALL say what goes wrong on a small touch screen (no keyboard to sail and fight, small text) and how to play properly (open the same link on a laptop or desktop), and SHALL offer a "Continue anyway" button that closes it.
3. WHEN the game opens on a laptop or desktop with a mouse or trackpad in a window at least `SCREEN.minWidth` wide, THE Game SHALL show no warning.
4. THE game SHALL keep loading behind the warning, and the warning's text SHALL be set with `textContent`.

## Out of scope
- Turning a captain made before this change into a demo captain. Old guests keep their own islands; a new guest (a private window, or another browser) gets the demo.
- Keeping the demo base after signing up.
- Demo islands at sea. Like rivals, they exist only in the raid list.
- A choice between the demo and a fresh start on the title screen. `?fresh` is a testing hook; signing up is the way to a fresh start.
