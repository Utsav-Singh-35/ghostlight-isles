# Design Document: free-placement

## Overview
A defense keeps its slot as a name and gains a spot. The rules for spots live in `src/sim/placement.ts` and read Last Light's beach and hull line from `shape.ts`, so a spot on a headland bought a minute ago is checked the same way as one beside the lighthouse. The client checks spots as the pointer moves, for the marker; the server checks again before it saves.

## Data
- `PlacedDefense.x?`, `PlacedDefense.z?`: the spot, metres from the keep. Missing means the slot position, so old saves and setups don't change.
- `PLACEMENT` in balance.ts: `coastMargin` 3 m, `keepClear` 10 m, `towerSpacing` 6 m, `mineMin` 4 m, `mineMax` 30 m, `mineSpacing` 6 m, `maxSpot` 400 m, `footprint` 2.4 m (the marker's disc).
- `HOME_LANDMARKS` (island-shapes): the barracks `{ x 14, z −10, radius 6.5 }` and the dock's root `{ x 0, z 47, radius 5 }`.

## Rules
- **`placementProblem(type, x, z, ground, others)`**, in order: not finite → "Pick a spot on the island."; a tower: off the beach shrunk by `coastMargin` (every beach disc's radius less the margin), within `keepClear` of the keep, inside a landmark, within `towerSpacing` of another tower; a mine: `shoreGap` below `mineMin` or above `mineMax`, within `mineSpacing` of another mine. Null when allowed. `ground` is `{ radius, shape, landmarks }`; `others` are the same kind's spots.
- **`defenseSpot(d, island)`**: `(d.x, d.z)` when both are finite, else the slot position (towers `slotPosition`; mines `mineSlotPosition`, pushed out past a shape's far reach).
- **`fixSpots(profile)`**: every defense without a spot gets its slot position, using the spot limit it was built under (home level and land before the change).
- **Building** (`placeDefense(profile, type, x, z)`): type and unlock level as before; the lowest slot from 0 below the spot limit not used by its kind, else "Every spot is taken. Raise Last Light or buy land for more."; the placement rules against the same kind's spots; the price; then `{ type, level: 1, slot, x, z }`.
- **Moving** (`moveDefense(profile, type, slot, x, z)`): the defense must exist ("There is nothing there to move."); the rules against the other defenses of its kind; then only its spot changes.
- **Battles**: `cleanDefenses` keeps `x` and `z` only when both are finite and within `maxSpot` of the keep; `createBattle` stands each defense at `defenseSpot`.

## Server and client
- `POST /base/build { type, x, z }` places; `{ type, slot }` (no spot) builds by slot as before. `POST /base/move { type, slot, x, z }`. Each answers 400 with the reason, or saves and returns the profile. `/base/home` and `/base/land` fix spots first.
- Client: the base panel's Defenses tab lists each defense with Upgrade, Move and Remove, Place buttons per type with prices, and the spots used. Place or Move starts the placement view: `CameraRig.hold` stops the base view turning, `GameRenderer.pickHome(x, y)` raycasts the pointer onto Last Light's terrain (or the sea for mines), and `setPlacement` draws the footprint and range ring; the strip at the bottom says what a click does or why it can't. A pointer that moves more than 6 px between press and release is a drag. Escape and Cancel leave.
- `homeViews` (the sea's Last Light) and every battle use `defenseSpot`, so what you see is what fights.

## Error handling
| Case | Message |
|---|---|
| Spot breaks a rule | The rule's reason (Requirement 1.3) |
| No free spot | "Every spot is taken. Raise Last Light or buy land for more." |
| Moving what isn't there | "There is nothing there to move." |
| Type unknown or locked | As before ("That is not a defense you can build.", "… needs Last Light at level 2.") |
| Can't pay | "You need …" |

## Replays
Old setups' defenses have no spots, so every structure stands at its slot position, computed as before. A spot is a number in the setup, replayed as given; nothing about it is random.

## Picking up a defense
- `pickNearest(segments, x, y, reach)` in `src/render/pick.ts`: each defense on screen is a segment from its foot to its top (`GLOW_HEIGHT` of its type plus 1 m, so a tall Spirit Lantern can be clicked anywhere on it), or null when off screen; the pick is the segment nearest the pointer within `PICK_PIXELS` (26 CSS px), the first on a tie. `GameRenderer.homeDefenseSegments` projects them.
- A click in the base view with nothing being placed picks up the defense under it and starts a move (`beginPlacement(type, slot)`), naming it and its level. While moving, a click that picks the same defense ends the move without a request. The pointer turns to a hand over a defense.
## Correctness properties
**Property 1: The rules are exactly the rules.** *For any* shape, spot and other spots, `placementProblem` is null exactly when every condition of Requirement 1 holds for that kind, and otherwise names the first that fails. Validates Requirements 1.1, 1.2, 1.3.
**Property 2: Building on a spot.** *For any* captain and request, the server adds a defense only at an allowed spot, below the spot limit, with the lowest free slot of its kind and the price taken; a refused request changes nothing. Validates Requirements 2.1, 2.3.
**Property 3: Moving is free and moves only the spot.** *For any* captain and move, an accepted move changes one defense's spot to an allowed spot and nothing else (no resources, no level, no slot); a refused one changes nothing. Validates Requirements 2.2, 2.3.
**Property 4: Fixing spots never moves a defense.** *For any* captain, every defense stands in the same place before and after `fixSpots`, and raising Last Light or buying land leaves every defense where it stood. Validates Requirements 2.5, 4.3.
**Property 5: Battles stand defenses where they were placed.** *For any* setup with spots, each structure stands at its defense's spot when the spot is clean, and at its slot position otherwise. Validates Requirements 4.1, 4.2.

**Property 6: A click picks what it lands on.** *For any* defenses on screen (some off screen) and any click, `pickNearest` returns the defense whose foot-to-top segment passes nearest the click when that distance is at most the reach, and nothing when every one is farther. Validates Requirements 5.2.
## Testing strategy
- `src/sim/placement.test.ts`: fast-check generates Last Light's land (any plots), spots from −160 to 160 m and existing layouts (Properties 1, 4, 5; 200 runs).
- `src/server/placement.test.ts`: Properties 2 and 3 through the real handler, with random requests (bad types, bad numbers, taken spots, empty purses).
- `src/render/pick.test.ts`: Property 6 generates up to 30 segments anywhere on a 1920 x 1080 screen (some null, some a single point), clicks anywhere and reaches of 1 to 60 px, and checks the pick against a brute-force search (300 runs). An example: a click on the top of a tall lantern picks it, not the short tower whose foot is nearer.
- Smoke test: place a Cannon Tower by clicking Last Light in the base view, move it, and see a raid stand it there. The smoke test also clicks a built tower in the base view and checks that the move begins.
