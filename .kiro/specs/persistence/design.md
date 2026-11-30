# Design Document: Persistence

## Overview
```mermaid
flowchart LR
  G[Game] --> S[net/session.ts]
  S --> B{net/backend.ts}
  B -->|online| F[Netlify Function api.mts] --> H[server/api.ts handle]
  B -->|offline| H2[server/api.ts handle in the browser]
  H --> NB[(MongoDB Atlas)]
  H2 --> LS[(localStorage)]
  H --> E[sim/economy.ts]
  H2 --> E
```
The handler is plain TypeScript using only web standards (`Request`, `Response`, `crypto`), so it runs unchanged in Netlify's Node runtime, Vite's dev and preview servers and the browser. Every rule that changes progress lives in `src/sim/` as pure functions (`economy.ts` for resources and tribute, `profile.ts` for the profile itself); the handler loads a profile, applies a rule and saves it.

## Data
```ts
interface Resources { gold: number; cursedGold: number; ectoplasm: number }
interface Profile {
  version: 1; id: string; name: string; tokenHash: string; createdAt: number;
  resources: Resources; homeLevel: 1 | 2 | 3; defenses: PlacedDefense[];
  weapons: Weapons; crew: { gunner: CrewSlot; navigator: CrewSlot };
  captured: number[]; tributeAt: number; infamy: number; protectedUntil: number;
  stats: Stats; reports: Report[]; battle: PendingBattle | null;
  // Later specs add more: the ghost fleet's clocks, the Locker, credentials, troops, the fleet, maps and others.
}
```
- `createProfile` makes a new captain with `ECONOMY.start` (600 gold, 0 cursed gold, 30 ectoplasm), home level 1, one level-1 Cannon Tower, and `tributeAt` set to the time it was made.
- `id` is 16 hex characters. `loadProfile` treats a record that isn't JSON, has a `version` other than 1, or has an `id` that doesn't match its key as no captain at all.
- `tokenHash` is the SHA-256 of an old guest token's secret. Captains made since the accounts spec have an empty one, which no token matches.
- Later specs add fields. The optional ones (`?` in `src/sim/profile.ts`) say in their own spec what a missing value means (none, 0 or the default), so a profile saved before a feature existed keeps working.
- `PublicProfile` is the profile without `tokenHash`, `credentials` and `tokenVersion`. Every reply uses it.
- Numbers (`ECONOMY` in balance.ts): `goldCap` 3,000 / 7,000 / 15,000 and `ectoplasmCap` 300 / 700 / 1,500 by home level, `tributePerMinute` 12, `nameMinLength` 2 and `nameMaxLength` 20. The body limit, `MAX_BODY_BYTES` (256 KB), is a server limit in `api.ts`.

Store records:

| Key | Holds |
|---|---|
| `player:<id>` | The profile |
| `index:<id>` | The captain's public entry (`IndexEntry`): name, username if registered, infamy, home level, protection, base rating and when it was saved. It feeds the leaderboard and the raid list. Before the accounts spec this was one shared `index` record; `readIndex` still reads it, but nothing writes it. |

## Rules
**The handler** (`handle()` in `src/server/api.ts`), for each request:
1. Strips `/api` from the path and finds the route, or answers 404.
2. Reads the body: none for GET. It refuses a body over `MAX_BODY_BYTES` (by its declared length, then by its text), JSON that doesn't parse, and JSON that isn't an object.
3. For a route that needs a captain, `authenticate` (`players.ts`) reads `Authorization: Bearer <token>`. A token in three parts is checked as a signed token (accounts spec). A token in two parts, `<id>.<32 hex digits>`, is an old guest token: the SHA-256 of its secret must match `tokenHash`, compared in constant time. Anything else answers 401.
4. Runs the route. A route that changes progress saves the whole profile with `saveProfile`, which also writes the captain's `index:<id>` entry.
5. Answers JSON with `cache-control: no-store`. An `HttpError` becomes its status and message; any other error is logged and answers 500.

**Guest captains** (`POST /guest`): the name is two words from fixed lists, picked with one random number, or the asked `name` if it follows the name rule. The id is 8 random bytes in hex. The new profile has an empty `tokenHash`, and the reply carries a signed token.

**The name rule** (`isValidName` in `account.ts`): after trimming, 2 to 20 letters, digits, spaces, apostrophes or hyphens, with at least one letter and no two spaces in a row. `/rename` saves the trimmed name.

**The economy** (`src/sim/economy.ts`, pure):
- `normalize` makes each resource a whole number of at least 0 and fits it in the caps, trimming plain gold before cursed gold.
- `spend` refuses (returns null) unless gold plus cursed gold covers the gold cost and ectoplasm covers its cost. Otherwise it takes the gold from cursed gold first.
- `earn` adds up to the caps, plain gold before cursed gold, and loses whatever doesn't fit.
- `takeShare` takes floor(share × (gold + cursed gold)), cursed gold first, and floor(share × ectoplasm). Raids use it.
- `tributeDue(captured, since, now)` pays `ECONOMY.tributePerMinute` × captured islands for each whole minute since `since`. Its `paidUntil` moves on by whole minutes only, so a part minute carries over to the next collection.
- `collectTribute` (`profile.ts`) pays that through `earn` and sets `tributeAt` to `paidUntil`. `/collect` then hands back a chapel cleanse that has finished (ghost-fleet spec).

**The client** (`src/net/`):
1. `connectBackend` asks `/api/health` and gives up after 2.5 s. An answer with `ok: true` means online.
2. Otherwise, or with `?offline` in the address, it runs `handle()` in the page. The store is a `LocalStore` (localStorage keys start with `ghostlight.db.`; memory when storage is blocked). Tokens are signed with a key kept in localStorage (`ghostlight.offlineSecret`), and passwords use 100,000 PBKDF2 rounds.
3. `Session.start` reads the token saved for that kind of play (`ghostlight.token.online` or `ghostlight.token.offline`) and loads `/profile`. A 401 makes a new guest, whose token it saves. Any other failure stops the start (see Error handling).
4. Each reply's `now` keeps the session's clock in step with the server's, and a reply's `profile` for this captain becomes the current one.
5. While the captain holds islands, the game posts `/collect` once a minute.

## Server and client
| Route | Needs | Does |
|---|---|---|
| `GET /api/health` | nothing | Answers `{ ok: true, now }`. On Netlify it answers 503 with `ok: false` until the server is set up (accounts spec) |
| `POST /api/guest` `{ name? }` | nothing | Makes a guest captain; returns `{ token, profile }` |
| `GET /api/profile` | a captain | Returns `{ profile, now }` |
| `POST /api/rename` `{ name }` | a guest | Renames the captain; returns `{ profile }` |
| `POST /api/collect` | a captain | Collects tribute; returns `{ profile, gold, cleansed, now }` |

Later features add their routes to the same router: each module calls `route()` from `router.ts`, and `api.ts` imports it.

Hosting:
- **Netlify:** `netlify/functions/api.mts` serves `/api/*` with the MongoDB store.
- **Vite:** the dev and preview servers serve `/api` through `devMiddleware.ts`, with a memory store (or MongoDB in `npm run dev` when `MONGODB_URI` is set). They answer `/api/health` at once and load the handler on the first other request.

What the player sees:
- **Captain bar:** "Captain <name>", the gold, cursed gold (when there is some) and ectoplasm, each with its storage cap in the tooltip, and "Saved online" or "Saved on this device".
- **Tribute:** a toast, "+N gold in tribute from your islands".

## Error handling
| Case | What the player gets |
|---|---|
| No such route | 404 "There is nothing here." |
| A body over 256 KB | 400 "That request is too large." |
| A body that isn't valid JSON | 400 "That request is not valid JSON." |
| JSON that isn't an object | 400 "The request body must be a JSON object." |
| No token, a malformed or wrong one, or an unknown captain | 401 "Sign in again: this device has no valid captain." At start the game makes a new guest instead (Requirement 1.3). |
| `name` isn't text, or is over 60 characters | 400 `"name" must be text of at most 60 characters.` |
| A name that breaks the name rule | 400 "Names use 2 to 20 letters, numbers, spaces, apostrophes or hyphens." |
| A cost the captain can't pay (the base, ship, troop, crew and fleet routes) | 400 "You need <cost>.", such as "You need 450 gold and 40 ectoplasm." |
| Anything else that fails on the server | 500 "The server lost its bearings. Try again." |
| Netlify without `MONGODB_URI`, or without a `JWT_SECRET` of at least 32 characters | 503 "The game server is not set up yet." The health check fails, so the game plays on the device and says "Saved on this device". |
| The captain can't be loaded at start (any failure but a 401) | A notice: "Your captain could not be loaded. You can still sail; progress will not be saved." Its Retry button reloads the page. |
| A game action whose request never reaches the server, or fails in the page | A toast: "The tide turned and the message was lost. Try again." |
| An error reply with no message | A toast: "The server answered <status>." |
| Collecting tribute fails | Nothing; the game tries again a minute later. |

## Correctness Properties

**Property 1: Resources stay valid.** *For any* sequence of earnings, spending and tribute, every resource stays a whole number in [0, cap], with gold + cursed gold ≤ the gold cap.
**Validates: Requirements 3.1, 3.2**

**Property 2: Spending is exact and takes cursed gold first.** *For any* resources and cost, spending succeeds exactly when affordable; then gold + cursed gold drops by exactly the gold cost, cursed gold drops by min(cursed gold, cost), and ectoplasm drops by its cost. Otherwise nothing changes.
**Validates: Requirements 3.3, 3.4**

**Property 3: Tribute is counted once.** *For any* captured count and collection times, collecting at t1 then t2 pays the same as collecting once at t2 (when below the cap), and collecting twice at the same moment pays nothing the second time.
**Validates: Requirements 4.1, 4.2**

**Property 4: Profiles round-trip.** *For any* guest, the profile returned after a reload equals the one returned at creation, and no response contains a token hash.
**Validates: Requirements 1.2, 2.4**

**Property 5: Wrong tokens change nothing.** *For any* malformed or wrong token, every route that needs a captain answers 401 and the store is unchanged.
**Validates: Requirement 2.2**

**Property 6: Names are validated.** *For any* string, rename succeeds exactly when it matches the name rule.
**Validates: Requirement 1.4**

## Testing strategy
Handler tests use `testServer` (`src/server/testServer.ts`): a memory store, a fake clock and random numbers from a seeded `createRng`, so every run is reproducible.
- `src/sim/economy.test.ts`:
  - Property 1: a home level and up to 40 random steps (earn up to 20,000 of each resource, spend up to 8,000 gold and 800 ectoplasm, take a share from 0 to 1), checked after every step. 200 runs.
  - Property 2: resources inside a random level's caps and a random cost. 300 runs.
  - Property 3: 0 to 13 captured islands, a start time and two gaps of up to 10,000,000 ms each, paid in two parts or at once, then collected twice at the same moment through the profile. 300 runs.
  - An unnumbered property test (200 runs) checks that earning never lowers a resource and that `takeShare` takes cursed gold first.
- `src/server/api.test.ts`:
  - Property 4: random seeds, with or without one of three names. 40 runs.
  - Property 5: random strings up to 60 characters, old guest tokens with a random id and a zero secret, malformed tokens, and a real captain's id with a wrong secret, each against `/profile`, `/rename` and `/collect`. 60 runs.
  - Property 6: random strings up to 30 characters, name-like strings, and fixed cases such as "  Spaced  Out  ", "Émile Gris" and "<script>", checked against the name rule written out again in the test. 200 runs.
  - Examples: the health check, an unknown route, bad JSON, a JSON array and an oversized body; and tribute from two islands over 5 minutes 30 seconds paying 120 gold, then nothing.
- Smoke test: a guest is made online with 600 gold and is remembered after a reload; with `?offline` a captain is saved on the device and the captain bar says "Saved on this device".
