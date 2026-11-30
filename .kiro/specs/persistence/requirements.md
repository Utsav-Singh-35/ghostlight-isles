# Requirements Document

## Introduction
Guest captains, saving and the game server. A player gets a guest captain on first visit and keeps their progress. One request handler holds every rule that touches progress; it runs as a Netlify Function online (storing records in MongoDB since Nov 28), and in the browser (saving to localStorage) when no server is reachable, so the game always works and the rules are written once.

## Glossary
- **Handler**: `handle()` in `src/server/api.ts`, a function from a web `Request` to a `Response`. Feature modules add their routes to it with `route()` from `src/server/router.ts`.
- **Store**: where records are kept: MongoDB online (since Nov 28, with the accounts spec; Netlify Blobs before), localStorage offline, memory in tests, in the preview server and in the dev server when `MONGODB_URI` isn't set.
- **Profile**: one captain's saved progress.
- **Guest captain**: a captain without a username, made on a device's first visit with a generated name such as "Ashen Gull". Their token is the only way back in.
- **Token**: what a device sends to say which captain it plays. Since the accounts spec it is a signed JSON Web Token (see there). Guest tokens made before that, **old guest tokens**, are `<player id>.<secret>`, and the server keeps only a hash of the secret, the **token hash**.
- **Resources**: gold, cursed gold and ectoplasm.
- **Economy**: the pure resource rules in `src/sim/economy.ts`: caps, spending, earning and tribute.
- **Storage cap**: the most a captain can hold, set by the home island's level: `ECONOMY.goldCap` for gold and cursed gold together, and `ECONOMY.ectoplasmCap` for ectoplasm.
- **Tribute**: gold that captured islands pay for each whole minute.

## Requirements

### Requirement 1: Guest captains
**User Story:** As a judge, I want to play at once without signing up, so that I reach the fun in seconds.

#### Acceptance Criteria
1. WHEN the game starts without a saved token, THE Game SHALL create a guest captain with a generated name and save the token on the device.
2. WHEN the game starts with a saved token, THE Game SHALL load that captain's profile.
3. IF the server rejects the saved token, THEN THE Game SHALL create a new guest captain.
4. WHEN a player renames their captain, THE Handler SHALL accept 2 to 20 letters, digits, spaces, apostrophes or hyphens (after trimming, with at least one letter and no two spaces in a row), and reject anything else.

### Requirement 2: Security
**User Story:** As a player, I want my progress safe from other players, so that nobody else can spend my gold.

#### Acceptance Criteria
1. THE Handler SHALL store only a SHA-256 hash of each old guest token's secret, and nothing at all of a signed token.
2. WHEN a request carries no token, an unknown player or a wrong secret, THE Handler SHALL answer 401 and change nothing.
3. THE Handler SHALL reject request bodies over 256 KB and malformed JSON with 400.
4. THE Handler SHALL never return another player's token hash.

### Requirement 3: Resources
**User Story:** As a captain, I want gold, cursed gold and ectoplasm that behave predictably, so that I can plan my base.

#### Acceptance Criteria
1. THE Economy SHALL keep every resource a finite whole number, never below zero.
2. THE Economy SHALL cap gold plus cursed gold, and ectoplasm, at the storage of the home island's level; earnings above the cap are lost.
3. WHEN a captain pays gold, THE Economy SHALL spend cursed gold first.
4. IF a captain can't afford a cost, THEN THE Economy SHALL refuse it and change nothing.

### Requirement 4: Tribute
**User Story:** As a captain with captured islands, I want them to pay tribute, so that captures are worth it.

#### Acceptance Criteria
1. WHEN a captain collects tribute, THE Economy SHALL pay `ECONOMY.tributePerMinute` gold per captured island for each whole minute since the last collection, up to the storage cap.
2. THE Economy SHALL count each minute of tribute only once.

### Requirement 5: Online and offline
**User Story:** As a player with no connection to the server, I want the game to keep working, so that I never see a broken page.

#### Acceptance Criteria
1. WHEN `/api/health` answers `{ ok: true }` within 2.5 seconds, THE Game SHALL use the server.
2. IF the health check fails or takes longer, THEN THE Game SHALL run the same Handler in the browser with a localStorage Store, and say it is saving on this device.
3. THE Dev server and the preview server SHALL serve the Handler at `/api` with a memory Store; the dev server SHALL use MongoDB instead when `MONGODB_URI` is set (accounts spec, Requirement 4.5).

## Out of scope
- Usernames, passwords and logging in on another device: the accounts spec covers them.
- Moving a captain between online and offline play. An offline captain lives in this browser's localStorage and never reaches the server, and each kind of play keeps its own saved token.
- Merging saves. When one captain plays in two tabs or on two devices at once, the last save wins.
- Deleting, exporting or backing up a captain.
- Limits on how often a device may call the server. Only logins are limited (accounts spec).
