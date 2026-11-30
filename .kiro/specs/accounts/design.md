# Design Document: accounts

## Overview
Accounts sit on the existing handler (`src/server/api.ts`), so the rules still run in three places: Netlify, Vite's servers and the browser when offline. Only the Store changes underneath: MongoDB on Netlify (and in `npm run dev` when configured), memory in tests and the preview server, localStorage offline.

```
Browser ── fetch /api/* ──► Netlify Function ──► handle(request, ctx) ──► MongoStore ──► Atlas: ghostlight
   │                                                    ▲
   └── offline: handle(request, ctx) ──► LocalStore ────┘ same rules
```

## Data
- `Profile.username?`: the username as the captain typed it. Missing for guests.
- `Profile.credentials?`: `{ passwordHash, tokenVersion, failures, windowStart, lockedUntil }`. Missing for guests, and never sent to the client.
- `Profile.tokenVersion?`: a guest's token version; missing means 0. A registered captain's lives in `credentials`.
- `Profile.tokenHash`: empty for captains made since accounts. Only old guest tokens use it.
- `IndexEntry.username?`: on a registered captain's leaderboard entry.
- `user:<lowercase username>` holds `{ id }`, the claim on a username.
- `ACCOUNTS` (balance.ts): usernames of 3 to 16 characters, passwords of 8 to 72, 600,000 PBKDF2 rounds, tokens that last 30 days, and a 15-minute lockout after 5 failures within 15 minutes.

Older saves keep working. A profile without `username` and `credentials` is a guest. One without `tokenVersion` is at version 0, so its tokens still work. One with a `tokenHash` still takes its old guest token until the guest registers.

## Store
`Store` gains two methods:

| Method | Meaning | MongoDB | Memory and localStorage |
|---|---|---|---|
| `get(key)` / `set(key, value)` | As before | `findOne` / `replaceOne(upsert)` | Map / localStorage |
| `create(key, value)` | Insert only if the key is new; returns whether it did | `insertOne`; duplicate key error 11000 means false | Check, then set (single-threaded) |
| `list(prefix)` | Every `[key, value]` whose key starts with `prefix` | `find({})` on the prefix's collection | Scan |

Keys are `<kind>:<id>`. `MongoStore` (`src/storage/mongoStore.ts`, Node only) maps each kind to a collection and stores the parsed JSON, so Atlas shows real documents:

| Key | Collection | `_id` |
|---|---|---|
| `player:<id>` | `players` | player id |
| `user:<lowercase username>` | `usernames` | lowercase username |
| `index:<id>` | `leaderboard` | player id |
| `rival:<id>` | `rivals` | rival id |
| anything else | `misc` | the whole key |

Each document is `{ _id, data, updatedAt }`, with `text` in place of `data` for a value that isn't JSON. `list(prefix)` only accepts a prefix of the form `<kind>:`. The client is cached at module level, so a warm Netlify Function reuses its connection. The database is `MONGODB_DB` (default `ghostlight`), whatever database the URI names.

The single `index` record becomes one `index:<id>` record per captain, so saving writes only your own entry. `readIndex` also reads an old single `index` record if one exists (saves made offline before this change).

## Rules
### Registering
`user:<lowercase>` holds `{ id }`. Registering:
1. Refuse a captain who already has credentials.
2. Validate the username and password.
3. Hash the password. This comes before the claim, so a failure here can't leave a name claimed by nobody.
4. `create('user:<lowercase>', { id })`. If it returns false, answer 409. Because MongoDB's `_id` is unique, two players asking at once can't both win.
5. Set `username`, `name = username` and `credentials` (the password hash, the token version + 1 and no failures), save, and answer with a new token.

### Passwords
PBKDF2-SHA256 through `crypto.subtle.deriveBits`, 16-byte random salt, 32-byte hash, stored as `pbkdf2-sha256$<iterations>$<salt hex>$<hash hex>`. The iteration count is stored with the hash, so it can rise later without breaking old passwords. Online it is `ACCOUNTS.passwordIterations`, 600,000 (OWASP's advice for PBKDF2-SHA256 in 2023). Offline play uses 100,000, so a phone doesn't stall, and tests pass 1,000 through `ServerContext.passwordIterations` to stay fast. Comparison is constant-time.

A password must be valid text: one with an unpaired UTF-16 surrogate is refused, because encoding turns every such character into the same one, so two passwords could hash alike.

### Logging in
1. With no registered captain under that username, the server checks the password against a decoy hash, so the refusal takes as long as a wrong password, and answers 401.
2. While `credentials.lockedUntil` is ahead, it answers 429 before checking the password.
3. A wrong password, or one the rules refuse, counts a failure in `credentials`. A failure more than `ACCOUNTS.loginWindowMinutes` (15) after `windowStart` starts a new window. When a window reaches `ACCOUNTS.maxLoginFailures` (5) failures, the username is locked for `ACCOUNTS.lockoutMinutes` (15) and the count starts again. Then it answers 401 with the same message as for an unknown username.
4. The right password clears the count and answers a new token and the profile.

### Tokens
A JWT: `base64url(header).base64url(payload).base64url(signature)`, header `{"alg":"HS256","typ":"JWT"}`, payload `{ sub, ver, iat, exp }` in seconds, valid `ACCOUNTS.tokenDays` (30 days). Verification:
1. Exactly three parts, each in canonical base64url.
2. The header is exactly HS256 (rejects `none` and every other algorithm).
3. The 32-byte signature verifies with `crypto.subtle.verify` (constant time).
4. `exp` is in the future, `sub` is a player id, and `ver` equals the captain's token version: `credentials.tokenVersion` for a registered captain, `tokenVersion` (0 when missing) for a guest.

Guest tokens issued before this change (`<id>.<32 hex>`) still work through the old hash check, until the guest registers.

The secret is `ServerContext.jwtSecret`: `JWT_SECRET` online and in `npm run dev` (when it has at least 32 characters), a fixed test secret in tests, a random per-process secret in the preview server (and in the dev server without one), and a random secret kept in localStorage offline (offline tokens only ever meet this browser's own handler).

## Server and client
| Route | Auth | Does |
|---|---|---|
| `POST /guest` | no | Creates a guest; answers `{ token, profile }` with a JWT |
| `POST /register` | guest | `{ username, password }` → claims the username for this guest; answers `{ token, profile }` |
| `POST /login` | no | `{ username, password }` → `{ token, profile }`; 401 for a wrong login, 429 while the username is locked |
| `POST /rename` | guest | As before; refused for registered captains |

`PublicProfile` drops `tokenHash`, `credentials` (the password hash, token version and login counters) and a guest's `tokenVersion`. It keeps `username`, so the client knows whether this is a guest.

The client (`src/net/session.ts`, `src/ui/accountPanel.ts`):
- **Account button:** the HUD button reads "Sign up / Log in" for a guest and the username for a registered captain. It opens the Account panel, only while sailing.
- **Account panel, for a guest:** "Playing as <name>, a guest" and "A guest lives only in this browser.", then two tabs:
  - **Sign up:** username, password and "Confirm password", "Show password", and "Create account and keep my captain". The username hint says as you type whether it will be accepted. A success closes the panel and shows "Welcome aboard, <username>. Your captain is saved to your account." The page doesn't reload, since the captain stays the same.
  - **Log in:** username ("Letters in any case") and password, with a note that this switches the browser to that captain and keeps the guest for later.
- **Account panel, for a registered captain:** "Signed in as <username>", where the captain is saved, and "Log out".
- **Switching captains:** `login` keeps a guest's token in `ghostlight.guestToken.<online|offline>`, saves the new token and reloads. `logout` puts the guest's token back (or none, so a new guest is made) and reloads. `register` replaces the token and drops the kept guest token.
- **Title screen:** a guest reads "Playing as a guest, saved in this browser. Sign up to keep your captain on any device, or log in to one you saved before." Its Sign up and Log in buttons set sail and open the panel on that tab. A registered captain reads "Signed in as <username>. Set sail to carry on."
- **Captain bar:** "Captain <name> · Guest" for a guest, and a button that reads "Guest: sign up to keep this captain" or "Signed in as <username> · Account".

## Configuration
| Variable | Where | Meaning |
|---|---|---|
| `MONGODB_URI` | Netlify, local `.env` | Atlas connection string. Never committed |
| `MONGODB_DB` | Netlify, local `.env` | Database name. Optional: `ghostlight` when left out |
| `JWT_SECRET` | Netlify, local `.env` | At least 32 random characters. Never committed |

`.env.example` lists them without values. The Netlify Function answers every request, the health check included, with 503 and `ok: false` when `MONGODB_URI` is missing or `JWT_SECRET` is missing or shorter than 32 characters, so the game falls back to playing on the device.

## Error handling
| Case | What the player gets |
|---|---|
| `username` or `password` isn't text, or is over 200 characters | 400 `"username" must be text of at most 200 characters.` (or `"password"`) |
| Registering with a username that breaks the rule | 400 "Usernames use 3 to 16 letters, numbers or underscores, and start with a letter." |
| Registering with a password that breaks the rule | 400 "Passwords need 8 to 72 characters." |
| The username is taken, in any letter case | 409 "The username <username> is taken. Try another." |
| A registered captain registers again | 400 "You already have the username <username>." |
| A registered captain renames | 400 "Your name is your username, so it stays as it is." |
| Logging in with an unknown username, or a wrong password | 401 "Wrong username or password." |
| A username locked after 5 failures | 429 "Too many wrong passwords. Try again in N minutes." ("1 minute" when one is left) |
| A token that is altered, expired, signed with another key or older than the captain's token version | 401 "Sign in again: this device has no valid captain." |
| The form's own checks, before it asks the server | "Usernames use 3 to 16 letters, numbers or _, starting with a letter.", "Passwords need 8 to 72 characters." or "The two passwords don't match." |
| Any refusal while signing up or logging in | The form shows the server's message under the fields, or "Something went wrong. Try again." when there is none. |

| Online, `MONGODB_URI` missing, or `JWT_SECRET` missing or under 32 characters | 503 "The game server is not set up yet." on every route; the client plays offline |
| Online, the database doesn't answer the health check within 4.5 s (wrong password, blocked address, paused cluster) | 503 "The game server cannot reach its database."; the client plays offline, the connection string is never logged, and the next request opens a fresh connection (`src/storage/serverless.ts`) |
## Correctness properties
**Property 1: Usernames are unique, ignoring case.** *For any* sequence of registrations with usernames drawn from a small pool in mixed case, at most one captain holds each lowercase username; every refused registration answers 409 or 400 and leaves the store unchanged. Validates Requirements 1.2, 1.3.

**Property 2: Usernames and passwords are validated.** *For any* text, registration succeeds only when the username and password follow the rules in Requirement 1.1. Validates Requirement 1.1.

**Property 3: Registering keeps progress.** *For any* guest with any progress, the profile after registering equals the profile before, except for `username`, `name` and the credentials. Validates Requirement 1.4.

**Property 4: Only the right password logs in.** *For any* registered captain and any other password, logging in with the other password answers 401 with no token, and logging in with the right password in any letter case of the username answers that captain's profile. Validates Requirements 2.1, 2.2.

**Property 5: Altered tokens are refused.** *For any* valid token, changing any one character, swapping in another payload, signing with another secret, setting `alg` to `none`, or letting it expire makes every authenticated route answer 401 and change nothing. Validates Requirement 3.3.

**Property 6: No secret leaves the server.** *For any* registered captain and password, no response contains the password, `passwordHash`, `tokenHash` or `tokenVersion`, and no stored record contains the password. Validates Requirements 3.1, 3.2.

**Property 7: Stores keep the contract.** *For any* sequence of `set`, `create` and `list` calls, a store behaves like a map: `create` succeeds only for new keys, `get` returns the last value written, and `list(prefix)` returns exactly the keys with that prefix. Checked for the memory store, and for MongoDB when `MONGODB_TEST_URI` is set. Validates Requirements 4.2, 4.3.

## Testing strategy
- `src/storage/serverless.test.ts`: the Netlify entry with a fake store. The health check fails until both settings are right, passes only when the database answers, fails fast for a database that errors or never answers (and never logs the connection string), and a warm function keeps one store.
- `src/server/accounts.test.ts` runs Properties 1 to 6 through the handler with `testServer`: a memory store, a fake clock, seeded random numbers and 1,000 PBKDF2 rounds. Hashing is still the slow part, so each property test gets 60 seconds.
  - Property 1: 1 to 8 registrations drawn from six usernames that clash in mixed case (`Mara_Vane`, `mara_vane`, `MARA_VANE`, `Kit_Reed`, `kit_REED`, `Bo3`), on random seeds. 60 runs.
  - Property 2: random strings, strings of letters, digits and underscores, and edge cases (2, 3, 16 and 17 characters, a leading digit or underscore, "Émile", a space), with random passwords and ones of 7, 8, 72 and 73 characters, checked against the rules written out again in the test. 200 runs.
  - Property 3: a guest with random gold, ectoplasm, captured islands, infamy and home level registers. 60 runs.
  - Property 4: a random password of 8 to 40 characters and any other string; the right one logs in with the username in mixed case. 60 runs.
  - Property 5: one character of a real token changed (any position, any base64url character or a dot), and five forged tokens (another secret, `alg: none`, a swapped payload, another signature, an old token version), against `/profile`, `/collect` and `/register`. 200 runs. Then the real token stops working after 31 days.
  - Property 6: random passwords with symbols. It registers, logs in, and reads the profile, the raid list and the leaderboard, then checks that no reply holds the password or the name of a secret field, and no stored record holds the password. 40 runs.
  - Examples: the lockout after 5 failures and its end after 15 minutes; old failures forgotten after the window and cleared on a success; registering twice; renaming a registered captain; unknown usernames answered like wrong passwords; old guest tokens working until the guest registers; tokens from before registration stopping; two captains saving at once keeping both leaderboard entries; the old single `index` record still read.
- `src/storage/stores.test.ts`: Property 7 on 1 to 25 random `set`, `create` and `list` calls over five kinds of key, with JSON and other values, against a model map. 200 runs on the memory store, and 8 runs on throwaway MongoDB databases (dropped afterwards) when `MONGODB_TEST_URI` is set. An example checks that each kind of key goes to its own collection.
- Smoke test: the title screen and the captain bar offer a guest Sign up; the panel opens on Sign up; a short password and a mistyped confirmation are refused with reasons; creating an account keeps the captain under the username and drops "Guest"; a reload stays logged in; logging out goes back to a guest; logging in with the username in another letter case brings the captain back.
