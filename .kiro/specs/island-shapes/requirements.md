# Requirements Document

## Introduction
Islands stop being circles. Every haunted island gets its own coastline from its seed (lumps, headlands, a long spine, or a twin: a second hill joined by a sandy causeway and treated as one island), and the captain can buy land to grow Last Light the same way. The shape is gameplay, not only looks: ships run aground on it, troops and the captain walk it, and the server replays battles on it. It serves players who want a world that looks made rather than stamped, and a home they can shape.

## Glossary
- **Hill**: one round piece of an island, given in shares of the island's radius: its centre, its radius and its height.
- **Main hill**: the island's old circle, centred on the keep with the island's radius. Every island has it, so towers, walls, the keep and treasure keep their places.
- **Shape**: the extra hills an island has beyond its main hill (`IslandShape.hills`). No shape (or no hills) is a round island.
- **Land**: the union of an island's hills.
- **Beach**: where troops and the captain may stand: each hill shrunk to `TROOPS.beach` of its radius.
- **Hull line**: where a ship's centre runs aground: each hill's radius × `WORLD.collisionScale` plus the hull's radius.
- **Far reach**: how far from the keep the land (or the hull line) reaches in a direction.
- **Twin island**: a shape with an islet hill well off the main hill, joined to it by a causeway of low sand hills.
- **Plot**: a piece of land Last Light can buy: one of four headlands, or Lantern Islet with its causeway (`LAND`).
- **Old setup**: a battle setup without `island.shape`, from before shapes existed.
- **Standard sea**: the world from `WORLD.defaultSeed`, where progress counts.

## Requirements

### Requirement 1: Haunted islands get their own coastlines
**User Story:** As a player sailing the sea, I want each island to have its own outline, so that the world looks made, not stamped.
#### Acceptance Criteria
1. WHEN the world is generated, THE World SHALL give every haunted island a shape from its own seed: round with small lumps, lobed, long, or twin, without changing any island's position, radius or seed.
2. THE World SHALL keep each haunted island's far reach within `SHAPES.maxReach` times its radius and within half the open water to its nearest neighbour less `SHAPES.clearance`, counting Last Light at its largest (`LAND.homeReach`).
3. Every hill of a shape SHALL overlap the main hill or an earlier hill, and every hill's beach SHALL overlap the main hill's beach or an earlier hill's beach, so an island is one piece and every part of its beach can be walked to.

### Requirement 2: Sailing round shaped islands
**User Story:** As a captain, I want my ship to run aground on the coast I see, so that the shapes are real.
#### Acceptance Criteria
1. WHEN a ship moves, THE World SHALL push it out of every hill's hull line, stopping a head-on hit and letting a glancing one slide along the shore as before.
2. THE Aground notice SHALL name an island whenever the ship touches any of its hills' hull lines.

### Requirement 3: Battles on shaped islands
**User Story:** As a raider, I want battles fought on the island's real shape, so that coves and causeways change how I attack.
#### Acceptance Criteria
1. THE Battle setup SHALL carry the island's shape, and THE Battle SHALL use it for the hull line, for the beach that troops and the captain stay on, for landing points (the beach point nearest the ship), for how close a ship must be to land, for the rings ghost ships and escorts sail, for support boats' stations, for mines without a placed position and for the kraken's tentacles, and SHALL start every ship outside the far reach.
2. THE keep, walls, tower slots and treasure SHALL stay where they stand on the main hill.
3. THE Server SHALL replay battles on shaped islands exactly from the setup and the recorded inputs.
4. Old setups SHALL play exactly as before.
5. IF a setup's shape is malformed (not finite, too many hills, hills out of range, or a hill touching nothing), THEN THE Battle SHALL drop what is wrong and play on with the rest.

### Requirement 4: Growing Last Light
**User Story:** As a captain, I want to buy land for Last Light, so that my home grows the way I choose.
#### Acceptance Criteria
1. THE Base panel SHALL list Last Light's plots with their names, prices and what each adds, and mark the ones owned.
2. WHEN the captain buys a plot, THE Server SHALL check that the plot exists, that it isn't owned, that the captain can pay (each headland costs `LAND.headlandCost` by how many are owned; Lantern Islet costs `LAND.isletCost` and needs Last Light at `LAND.isletLevel`), take the price and add the plot.
3. IF the plot doesn't exist, is owned, needs a higher Last Light or can't be paid for, THEN THE Server SHALL refuse with the reason and change nothing.
4. Each headland SHALL add `LAND.headlandTowers` tower spots, and Lantern Islet `LAND.isletTowers` tower spots and `LAND.isletMines` mine spots, to the limits by home level.
5. THE Sea, the base view, raids against the captain and sieges of Last Light SHALL use Last Light's shape with its land.
6. Buying land SHALL NOT move a defense that is already built.
7. No plot SHALL cover the dock, the barracks, the ship's starting point, or come within `SHAPES.clearance` of another island of the standard sea.

### Requirement 5: Drawing shapes
**User Story:** As a judge, I want the shapes to look like islands, so that the world reads at a glance.
#### Acceptance Criteria
1. THE Renderer SHALL draw each hill as a low-poly hill, all of one island merged into one mesh, with surf and shallows along every hill's shore; causeway hills SHALL be low sand.
2. WHEN Last Light's land changes, THE Renderer SHALL redraw Last Light at once, and the draw-call and point-light budgets SHALL hold.

## Out of scope
- Drawing a coastline freehand, or reshaping haunted islands.
- Selling land back.
- Islands not joined to their main hill, or towers off the main hill on haunted forts.
