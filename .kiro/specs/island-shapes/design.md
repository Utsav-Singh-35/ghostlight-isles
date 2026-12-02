# Design Document: island-shapes

## Overview
An island is a union of round hills. The main hill is the old circle, so everything that stood on it before stands there still; a shape only adds hills. Every rule that asked "is this inside the circle?" now asks the union (`src/sim/shape.ts`), and every rule keeps its old formula when there is no shape, so old setups replay to the bit.

## Data
- `Hill { x, z, r, h }`: centre and radius in shares of the island's radius, measured from the keep; `h` is the hill's height share (1 a normal hill, about 0.12 a sandbar). `IslandShape { hills: readonly Hill[] }`: the extra hills, at most `SHAPES.maxHills`.
- `Island.shape?` (the sea) and `BattleIsland.shape?` (a setup). Missing means round.
- `Profile.land?: readonly PlotId[]`: plots owned, in any order; missing means none. `PlotId` is `'eastPoint' | 'barracksPoint' | 'westPoint' | 'wreckersPoint' | 'islet'`.
- `SHAPES` in balance.ts: `maxHills` 8, `maxReach` 2.2, `clearance` 15 m, `styles` weights, lobe sizes. `LAND`: the plots' hills, `headlandCost`, `isletCost`, `isletLevel` 2, `headlandTowers` 1, `isletTowers` 2, `isletMines` 1, `homeReach` (Last Light's farthest headland reach, for its neighbours' limits).
- `HOME_LANDMARKS` (the barracks and the dock) moves into balance.ts so the rules and the renderer share it.

## Rules
- **Discs** (`shape.ts`): `landDiscs(radius, shape, share)` gives the main hill `{0, 0, radius × share}` then each hill `{x × radius, z × radius, r × radius × share}`; the beach uses `TROOPS.beach`. `hullDiscs(radius, shape)` gives each hill `r × radius × WORLD.collisionScale + SHIP.radius`; the main hill's is `collisionRadius`.
- **On the beach** (`toLand`): a point inside any beach disc stays; otherwise it goes to the edge of the disc whose edge is nearest. With one disc at the keep it is the old `toBeach`, formula for formula.
- **Shore distance** (`shoreGap`): the least of `|p − c| − r` over the hull discs, for "is the ship close enough to land" (the old `hypot − collisionRadius` for a round island).
- **Landing point** (`landingSpot`): on the beach disc whose edge is nearest the ship, at `inset` (0.95) of the way from its centre toward the ship: the old `(x / d) × beach × 0.95` for a round island.
- **At the shore** (`nearShore`): within `band` of the beach's edge: some of 16 points `band` away is off the beach. Round islands keep `hypot ≥ beach − band`.
- **Far reach** (`farReach(discs, angle)`): the farthest point of any disc along the ray from the keep. Ghost and escort rings, boat stations, mines without a position and tentacles go at the far reach plus their old margin; ships start at `max(old distance, far reach + BATTLE.spawnClearance)`.
- **Collisions** (`world.ts`): each hull disc pushes the ship out to its edge in turn, two passes; speed is capped by the impact as before. Round islands take the old code.
- **Generation** (`islandShape(seed, radius, limit)`): its own stream `seed ^ 0x5a9e`. Styles by weight: round (one or two lumps), lobed (two to four rim lobes), long (two big lobes nearly opposite), twin (an islet at 1.45 to 1.65 radii with a causeway of three sand hills). A style that can't fit `limit` falls back to a smaller one; hills that don't overlap are dropped. `generateWorld` computes each haunted island's limit after placing every island (Last Light counts as `LAND.homeReach`), then its shape: positions, radii and seeds don't change.
- **Plots**: `homeShape(land)` lists owned plots' hills in catalogue order, so the shape doesn't depend on buying order. `slotsFor(homeLevel, land)` adds their spots.
- **Buying** (`buyLand`): price by plot (headlands by how many are owned), Last Light level check for the islet; before adding the plot, every defense without a position is fixed at its slot position (free-placement), so nothing moves when the spot count grows.

## Server and client
- `POST /base/land { plot }`: `buyLand`, then save. 400 with the reason otherwise.
- `raidSetup` and `siegeSetup` (and so kraken fights and tricks) set `island.shape` from the defender's `land`; rivals get `islandShape(rival seed)`; `fortSetup` takes the island's shape. Ambushes stay round.
- The client keeps the generated world and a sea world with Last Light's current shape for sailing and aground checks; the renderer rebuilds Last Light's terrain and surf when land changes (`setHomeShape`). The base panel's Land list buys plots.

## Error handling
| Case | Message |
|---|---|
| Unknown plot | "There is no such land." |
| Already owned | "You already own that land." |
| Islet below Last Light level 2 | "Lantern Islet needs Last Light at level 2." |
| Can't pay | "You need …" (the price) |
| Malformed shape in a setup | Bad hills dropped; the battle plays on |

## Replays
An old setup has no `island.shape`, so every rule takes its old formula (the helpers branch on a missing shape, never on an empty one) and nothing new draws random numbers. Shapes are generated outside the battle, from their own stream, and carried in the setup, so a replay never regenerates them. The forty golden battles in `golden.test.ts`, recorded before this change, prove it.

## Correctness properties
**Property 1: Shapes are one piece and keep their limits.** *For any* seed, radius and limit, every hill overlaps the main hill or an earlier hill, every hill's beach overlaps an earlier beach, the far reach stays within the limit and `SHAPES.maxReach` radii, and there are at most `SHAPES.maxHills` hills. Validates Requirements 1.1, 1.2, 1.3.
**Property 2: The standard sea keeps its islands apart.** *For any* set of Last Light's plots, no two islands of the standard sea bring their land within `SHAPES.clearance` of each other, no island moved from the round world, and no plot covers the dock, the barracks or the starting point. Validates Requirements 1.2, 4.7.
**Property 3: Points go to the beach.** *For any* shape and point, `toLand` returns a point on the beach, leaves a point already on it where it is, and never moves a point farther than it was from the nearest beach disc's edge. Validates Requirement 3.1.
**Property 4: Ships stay out of the land.** *For any* shaped island and ship, after `resolveCollisions` the ship's centre is outside every hull disc. Validates Requirement 2.1.
**Property 5: Landing points are on the beach.** *For any* shape and ship position off the island, `landingSpot` is on the beach. Validates Requirement 3.1.
**Property 6: Battles keep to the shape.** *For any* battle on a shaped island and any inputs, every living troop (the captain too) stands on the beach and the flagship's centre is never inside a hull disc at the end of a tick. Validates Requirements 3.1, 3.2.
**Property 7: Battles on shaped islands replay exactly.** *For any* shaped setup and inputs, the live battle and `runBattle` on the recorded events end in the same state. Validates Requirement 3.3.
**Property 8: Old setups play as before.** *For any* of the forty golden battles (every mode, with landings, sinkings and the captain), the battle without a shape ends with the fingerprint recorded before shapes existed. Validates Requirement 3.4.
**Property 9: Buying land.** *For any* captain and request, the server adds a plot only when it exists, isn't owned, Last Light is high enough and the price (by how many headlands are owned) is paid; it changes nothing else, never moves a defense, and a refused request changes nothing. Validates Requirements 4.2, 4.3, 4.4, 4.6.
**Property 10: Malformed shapes are cleaned.** *For any* raw shape, `sanitizeSetup` keeps at most `SHAPES.maxHills` finite hills within range, each touching the main hill or an earlier one, and a battle with it runs. Validates Requirement 3.5.

## Testing strategy
- `src/sim/shape.test.ts`: fast-check generates seeds, radii from 15 to 80 m, limits, points from −250 to 250 m and raw shapes (Properties 1, 3, 4, 5, 10; 200 runs, 100 for battles), the standard sea with every subset of plots (Property 2, all 32 subsets), and shaped fort assaults, raids and sieges with input plans of up to 12 segments (Properties 6, 7; 25 runs).
- `src/sim/golden.test.ts`: Property 8.
- `src/server/land.test.ts`: Property 9 through the real handler, and that a raid against a captain with land fights on that shape.
- Smoke test: buying a headland redraws Last Light and adds a tower spot.
