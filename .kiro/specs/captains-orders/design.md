# Design Document: Captain's orders

## Overview
| File | Does |
|---|---|
| `game/orders.ts` | Pure: the list of orders, `observe()` (adds whatever a sighting shows is done), `currentOrder()`, and reading and writing the saved done set (`readDone`, `writeDone`) |
| `ui/ordersView.ts` | The card: the title "Captain's orders · N of M", the instruction, one mark per order, and a "Hide" button |
| `game/app.ts` | Each frame at sea, builds a sighting from the ship, the nearby island, the profile and the actions just taken, then shows the current order |

The card sits inside the captain bar's column, so it hides whenever the captain bar does (title screen, battles). Orders don't touch the simulation or the server.

## Data
- `ORDERS`, in order, each `{ id, text }`:

  | # | Id | Text |
  |---|---|---|
  | 1 | `sail` | Press W to raise the sails. Press it again for full sail. |
  | 2 | `steer` | Steer with A and D. |
  | 3 | `island` | Sail to a haunted island. Their names glow green. |
  | 4 | `capture` | Take the island: press 1, then sail around its fort firing Q and E until the ghost light falls. |
  | 5 | `build` | Press Tab and build a defense on Last Light, your home. |
  | 6 | `moon` | Press "Summon the Blood Moon" and hold Last Light against the ghost fleet. |
  | 7 | `raid` | Press R and raid a rival captain's island. |

- `Sighting`: `sailLevel`, `turned` (radians turned in total this visit), `nearHaunted`, `did` (orders just carried out) and `captain`. `captain` holds counts from the profile (captured islands, defenses, raids won, ghost raids repelled, ghost ships sunk), or `null` before the captain has loaded.
- `localStorage`:
  - `ghostlight.orders`: the done ids as a JSON list, in order (`writeDone`). Missing or unreadable means nothing is done, and unknown ids are dropped (`readDone`).
  - `ghostlight.orders.hidden`: `1` once the card is hidden for good. Missing means the card shows.
- `STEER_RADIANS` is π/3 (60°). The starting number of defenses comes from `createProfile` (one). These are tutorial numbers, not gameplay numbers, so they live in `game/orders.ts` rather than `balance.ts`.

## Rules
Each rendered frame at sea, `updateOrders` runs these steps in order:
1. If the card was hidden for good, the sea isn't the standard one, or the game isn't sailing (the title screen or a battle), it hides the card and stops.
2. It adds the heading change since the last frame to `turned`.
3. `nearHaunted` is true when the nearest island whose shore is within 140 m (`ATTACK_RANGE`) is haunted and not the captain's.
4. `observe(done, sighting)` returns the done set plus every order the sighting shows. It never removes one.
5. If the set grew, it is saved. The "order" chime plays only if the captain had already loaded on an earlier frame, so orders ticked from an old profile while loading are silent.
6. It shows the first order not done (`currentOrder`, numbered from 1), or the finished message when none is left.

| Order | Done when |
|---|---|
| Sail | the sail setting is at least Half sail |
| Steer | the ship has turned 60° in total |
| Island | a haunted island is in reach, or the captain owns one |
| Capture | the profile has a captured island |
| Build | the player built a defense, or the profile has more than the starting defense |
| Moon | the player started a siege, or the profile shows a repelled ghost raid or a sunk ghost ship |
| Raid | the player started a raid, or the profile shows a won raid |

The game adds `build`, `moon` and `raid` to `did` only after the server accepts `POST /base/build`, `POST /ghosts/defend` or `POST /raids/start`. Upgrading a defense isn't building, and a kraken fight isn't a siege.

## Server and client
- There are no routes. Nothing about the orders is sent to the server.
- The card's title reads "Captain's orders · N of 7", above the order's text. Seven round marks follow: filled for done orders, and a thicker, pulsing ring for the current one, so shape tells them apart as well as color. With reduced motion the ring stops pulsing but stays thicker. The card's border flashes once when a new order appears, and the card is `aria-live="polite"`, so screen readers read each new order.
- "Hide" (titled "Hide the captain's orders for good") hides the card and saves `ghostlight.orders.hidden`.
- When every order is done, the card says "Captain's orders · done" and "Every order carried out. The sea is yours, captain." for 8 s, then hides for good.
- The chime is the `order` effect, two soft notes (sound spec).
- During the Locker's escape puzzle the game is still sailing, so the card stays up, under the Locker's full-screen overlay.
- `window.__ghostlight.orders()` returns `{ visible, current, done }` for the smoke test.

## Error handling
| Case | What the player sees |
|---|---|
| Saved progress is unreadable or names orders that don't exist | Only the known orders count as done; nothing else shows |
| The browser refuses storage (a private window) | The card works, but progress and "Hide" last for this visit only |
| A sea opened with `?seed=` | No card |
| The captain hasn't loaded | No card, since the captain bar is hidden; only the sail and steer orders can tick |
| The server refuses a build, siege or raid | Nothing ticks; the server's reason shows as a toast |

## Correctness Properties

**Property 1: Done orders stay done.** *For any* saved done set and any sequence of sightings, each `observe()` returns a superset of what it was given.
**Validates: Requirement 2.4**

**Property 2: The current order is the first one not done.** *For any* done set, `currentOrder()` returns the first order in the list that isn't done, numbered from 1, and returns nothing exactly when every order is done.
**Validates: Requirements 1.1, 1.3**

**Property 3: A seasoned captain skips ahead.** *For any* profile counts, `observe()` marks capture, build, moon and raid done exactly when the counts show them, whatever the ship is doing.
**Validates: Requirement 2.2**

**Property 4: Saved progress reads back.** *For any* done set, saving and reading gives the same set; *for any* stored text, reading never throws and returns only known orders.
**Validates: Requirement 2.4**

## Testing strategy
- `src/game/orders.test.ts`: fast-check generates done sets (any subset of the seven orders), sightings (sail level 0 to 2, 0 to 10 rad turned, an island in reach or not, any of `build`, `moon` and `raid` just done, and profile counts of 0 to 12 or no captain) and stored text (any string, any JSON text or nothing).
  - Property 1: 200 runs of up to 20 sightings.
  - Properties 2 and 3: 200 runs each. Property 3 also checks the island, sail and steer orders.
  - Property 4: 200 runs that write a done set and read it back, and 200 runs that read random text.
  - Example test: a new captain starts with the sails, and reading `["sail","steer","kraken"]` keeps only the sail and steer orders.
- Smoke test: a new captain sees order 1 of 7, pressing W moves the card to order 2, and capturing the first fort ticks off the island and capture orders.
