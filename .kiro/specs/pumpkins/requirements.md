# Requirements Document

## Introduction
Pumpkins for Ghostlight Isles' Halloween look, asked for by the owner on Dec 4: jack-o'-lanterns on Last Light, pumpkin patches on the haunted forts' beaches, and Cannon Towers that fire flaming jack-o'-lanterns instead of iron balls. They serve the Costume Contest's judges and the players alike: the islands read as Halloween at a glance, and a Cannon Tower's shot is easy to pick out in a fight. Everything here is drawn only, so rules, rewards and replays don't change.

## Glossary
- **Jack-o'-lantern**: a pumpkin with a carved face lit from inside, in lantern gold.
- **Last Light**: the captain's home island. Its coordinates are metres from the keep (the lighthouse), north at −Z.
- **Citadel**: the castle round Last Light's lighthouse from home level 2 (base-building spec, Requirement 5).
- **Blocked ground**: the ground the captain ashore on Last Light never walks on: round the lighthouse (`CAPTAIN.keepRadius`) and the blocks of `lastLightGround` (the barracks, the citadel and the towers).
- **Pumpkin ammunition**: the stack of uncarved pumpkins drawn beside a Cannon Tower.
- **Renderer**: the code in `src/render/` that draws the simulation state and never changes it.
- **Base panel**: the panel where the captain builds defenses (base-building spec).

## Requirements

### Requirement 1: Jack-o'-lanterns on Last Light
**User Story:** As a captain, I want my home island dressed for Halloween, so that Last Light looks like a lit-up refuge in the haunted sea.
#### Acceptance Criteria
1. THE Renderer SHALL draw jack-o'-lanterns round the lighthouse's foot and on the barracks yard's walls, and WHILE the citadel stands, either side of its gate and along its walls. They SHALL show at sea and in the base view, like the citadel.
2. Every jack-o'-lantern on Last Light SHALL stand on blocked ground, so the captain never walks through one, and where no tower may be placed, so it never sits in a defense.
3. THE jack-o'-lanterns SHALL face outward and glow warm from their colour and bloom only, with no new light, and all of them together SHALL cost one draw call and none in the shadow pass.

### Requirement 2: Pumpkin patches on the forts
**User Story:** As a captain sailing past a haunted fort, I want its beach to look like a graveyard harvest, so that the forts fit the season.
#### Acceptance Criteria
1. THE Renderer SHALL draw pumpkin patches (pumpkins, one of them carved, among dead vines) on every haunted fort's beach, more on harder forts, chosen from the island's seed after the rest of the beach, so nothing else on it moves.
2. THE patches SHALL stand on the beach, outside the ring of tower slots, and SHALL go into the fort's merged mesh, so they cost no draw call.

### Requirement 3: The pumpkin cannon
**User Story:** As a captain, I want Cannon Towers to fire pumpkins, so that the island's guns look like Halloween and their shots stand out from the rest.
#### Acceptance Criteria
1. WHEN a Cannon Tower fires, THE Renderer SHALL draw its shot as a glowing jack-o'-lantern tumbling along the shot's arc, smaller than the Pumpkin Mortar's burning pumpkin, so the two read apart by size as well as by look.
2. THE Renderer SHALL draw pumpkin ammunition beside every Cannon Tower, on Last Light and in battles, as part of the tower's own model.
3. THE Cannon Tower's damage, range, reload and targets SHALL not change, and every recorded battle SHALL replay exactly as before.
4. THE Base panel's Cannon Tower line SHALL say that it fires pumpkins, in plain words.

## Out of scope
- A new defense type. The owner chose the look-only change on Dec 4 (option A); a Pumpkin Cannon with its own price and splash would need new rules and server checks.
- Pumpkins on rival players' islands beyond what their towers bring: raids draw the defender's island with the battle view's own props.
- Lighting pumpkins by the Blood Moon clock or by nearby ghosts (ideas for later).
