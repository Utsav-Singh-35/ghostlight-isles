# Requirements Document

## Introduction
Captains place their towers, catapults, lanterns and mines where they want them on Last Light, instead of in fixed slots: click a spot in the base view, see the defense's range before you pay, and move it later for free. The server checks every spot, and raids and sieges fight the layout exactly as placed. It serves base-builders who want their island to be their own plan.

## Glossary
- **Defense**: a Cannon Tower, Spirit Lantern, Bone Catapult (all three "towers") or a Jack-o'-lantern Mine.
- **Spot**: a defense's place, in metres from Last Light's keep (`PlacedDefense.x`, `z`).
- **Spot limit**: how many towers, and how many mines, Last Light can hold: by home level (`LAYOUT.homeSlots`, `LAYOUT.homeMineSlots`) plus its land (island-shapes).
- **Slot**: a defense's number among its kind, from 0 below the spot limit. It names the defense in commands; it no longer fixes where it stands.
- **Slot position**: where a defense without a spot stands, as before this system (`slotPosition`, `mineSlotPosition`).
- **Placement view**: the base view while the captain is choosing a spot.
- **Landmark**: something on Last Light a tower may not stand on: the barracks and the dock (`HOME_LANDMARKS`).

## Requirements

### Requirement 1: Where defenses may go
**User Story:** As a captain, I want clear rules for where a defense can go, so that I can plan my island.
#### Acceptance Criteria
1. THE Placement rules SHALL accept a tower only on Last Light's beach at least `PLACEMENT.coastMargin` from its edge, at least `PLACEMENT.keepClear` from the keep, clear of every landmark and at least `PLACEMENT.towerSpacing` from every other tower.
2. THE Placement rules SHALL accept a mine only in open water between `PLACEMENT.mineMin` and `PLACEMENT.mineMax` outside the hull line, and at least `PLACEMENT.mineSpacing` from every other mine.
3. IF a spot breaks a rule, THEN THE Placement rules SHALL give one plain reason: "Towers stand on dry land, away from the water's edge.", "Too close to the lighthouse.", "Leave the barracks and the dock clear.", "Too close to another tower.", "Mines float in open water, off the shore.", "Too far out: mines must lie within 30 m of the shore." or "Too close to another mine."

### Requirement 2: Building and moving
**User Story:** As a captain, I want to build on a spot and move what I've built, so that my layout can change as I learn.
#### Acceptance Criteria
1. WHEN the captain builds a defense on a spot, THE Server SHALL check the type, the home level it needs, the spot limit, the placement rules and the price, then add it at level 1 with the lowest free slot and the spot, and take the price.
2. WHEN the captain moves a defense to a spot, THE Server SHALL check the placement rules (not counting the defense being moved) and move it, keeping its type, level and slot, for free.
3. IF a build or a move is refused, THEN THE Server SHALL answer with the reason and change nothing.
4. THE Server SHALL still accept a build by slot without a spot, as before.
5. WHEN the captain builds, moves, raises Last Light or buys land, THE Server SHALL first fix every defense without a spot at its slot position, so a growing spot limit never moves a defense.

### Requirement 3: Placing in the base view
**User Story:** As a captain, I want to see where a defense goes and what it covers before I pay, so that I place it well.
#### Acceptance Criteria
1. WHEN the captain chooses Place (a type) or Move (a defense) in the base panel, THE Game SHALL enter the placement view: the camera stops turning, and a marker follows the pointer over Last Light showing the defense's footprint and its range ring, warm where the spot is allowed and red where it isn't, with the reason in words.
2. WHEN the captain clicks an allowed spot, THE Game SHALL send the build or move and leave the placement view; a drag SHALL turn the camera and place nothing.
3. WHEN the captain presses Escape or Cancel, THE Game SHALL leave the placement view and change nothing.
4. THE Base panel SHALL show how many tower and mine spots are used of the limit, and offer Upgrade, Move and Remove for each defense.

### Requirement 4: Battles fight the layout as placed
**User Story:** As a defender, I want raids and sieges to fight my towers where I put them, so that my plan matters.
#### Acceptance Criteria
1. THE Battle SHALL stand each defense with a spot at its spot, and each defense without one at its slot position as before.
2. THE Battle SHALL clean untrusted spots: a spot that isn't two finite numbers within `PLACEMENT.maxSpot` of the keep SHALL be ignored, leaving the slot position.
3. Old setups and old saves SHALL play and look exactly as before.

### Requirement 5: Picking up a defense on the island
**User Story:** As a captain, I want to click a building on Last Light and move it, so that I can rearrange my base where I see it instead of finding it in a list. (The owner's request, Dec 4.)
#### Acceptance Criteria
1. WHILE the base view is open and nothing is being placed, WHEN the captain clicks a defense on Last Light (a click that moves the pointer no more than 6 px), THE Game SHALL pick it up: enter the placement view for moving that defense, as Move in the base panel does, and name it and its level in the bottom strip.
2. THE Game SHALL pick the defense drawn nearest the click: the one whose line on screen from its foot to its top passes nearest the pointer, within `PICK_PIXELS`; IF no defense is that close, THEN THE click SHALL pick up nothing.
3. WHILE a defense is picked up, WHEN the captain clicks it again, presses Escape or chooses Cancel, THE Game SHALL put it back where it was and send nothing.
4. A drag SHALL pan the view and pick up nothing. The lighthouse, the barracks and the dock SHALL never be picked up.
5. WHILE the pointer is over a defense that a click would pick up, THE Game SHALL show the pointer as a hand.

## Out of scope
- Placing defenses on haunted forts or rival islands (their layouts are generated).
- Rotating defenses, walls built by the player, or undo.
