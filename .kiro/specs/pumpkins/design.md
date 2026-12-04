# Design Document

## Data
Nothing is saved and no setup changes. Old saves, layouts and recorded battles are untouched. The numbers below change only what is drawn, so they live in `PUMPKINS` in `src/render/pumpkins.ts`, not in `balance.ts` (as the battle map's `MAP` and the loot coins' `LOOT_COINS` do).

## Rules
- **One pumpkin model** (`addPumpkin(b, x, y, z, size, yaw, carved)` in `src/render/pumpkins.ts`): a ribbed, squashed ten-sided body, a green stem and, when carved, two triangle eyes and a jagged mouth on its +Z side in lantern gold, bright enough to bloom on High. `yaw` turns the face (three.js `rotation.y`). The Jack-o'-lantern Mine keeps its own model.
- **Last Light** (`lastLightPumpkins(homeLevel)`, metres from the keep):
  - Six round the lighthouse's foot, `ringRadius` (3.75 m) out, between the lighthouse's 3 m base and the captain's `CAPTAIN.keepRadius` (4.5 m), at `groundSize` (0.8 m body radius).
  - Seven on the barracks yard's walls: three along the back wall, one on each side wall and one on each gate post, in the yard's own frame (half-width 4.2 m, its gate turned to the lighthouse), on the wall tops 1.53 m up, at `wallSize` (0.6 m). The farthest is 4.94 m from the barracks' centre, inside its `walkRadius` (6 m) and its tower clearance (6.5 m).
  - From `CITADEL.minHomeLevel`: one either side of the gate, `gateOut` (1.45 m) in front of the south wall's line, inside the captain's `gateClear` (1.5 m), at `gateSize` (0.45 m); one in each corner of the courtyard at (±4.6, ±3.1), where the captain never goes, at `courtyardSize` (0.75 m); and one on each curtain wall section's centre, standing on whatever the citadel's mesh has on top there (found once by a ray cast down at it). A wall-top spot the ray misses, or that lands on a slope steeper than `maxSlope`, is skipped.
  - The first screenshot showed them at a 0.42 to 0.55 m radius as specks from the base view, so they grew to these sizes, and the courtyard ones were added where size costs nothing.
  - Each faces away from what it stands round: the lighthouse, the barracks' centre, or the dock for the gate and the curtain wall's outer side for the walls.
  - The renderer builds them into one mesh with an unlit vertex-colour material (`MeshBasicMaterial`): bodies a dark pumpkin orange, faces lantern gold above 1 so bloom catches them. Unlit materials cast no shadow, so it is one draw call in all. It is rebuilt when the home level changes the set, and disposed with the scene.
- **Fort patches**: `addClutter` in `fortMeshes.ts` adds `1 + floor(level / 2)` patches after everything else it places, using its own random stream (`seed ^ 0xc1a7`) and its free-angle helper, at 0.78 to 0.86 of the island's radius, where the rest of the beach clutter stands. Each patch is three to five pumpkins (0.4 to 0.7 m) within 1.7 m of a centre, the middle one carved, among four dead vines. Drawing them last means every other prop keeps its place.
- **Pumpkin cannon**:
  - `shotLook(kind)` in `src/render/pumpkins.ts` says how each shot kind is drawn: `'pumpkin'` for the Cannon Tower's `tower` shots, `'barrel'` for Witchfire Barrels, `'glow'` for salt, lantern, bolt, the Mortar's `pumpkin` and rockets, `'none'` for `fire` and `mine` (which never fly), and `'dark'` for the rest.
  - The battle layer draws `'pumpkin'` shots with an instanced, unlit jack-o'-lantern (body radius `cannonPumpkinSize`, 0.55 m, tumbling at `tumble`, 9 rad/s), at most `pool` (120) at once. The Mortar's pumpkin keeps its glow of 0.72 m radius, flickering, so the two read apart by size and look.
  - The Cannon Tower's model gains a stack of pumpkin ammunition at its foot: three uncarved pumpkins and one carved on top, behind the gun on its top platform, inside the tower's own footprint, so it moves and scales with the tower and costs nothing more.
  - The base panel's line: "Fires pumpkins. Strong against living ships. Half damage to ghosts, and it can only aim at revealed ones."

## Server and client
No server change. The client draws pumpkins from the home level and the battle state it already has.

## Error handling
None needed: no input. A citadel that fails to load leaves its wall-top pumpkins out and the rest stand.

## Replays
Nothing in `src/sim/` changes, so every battle replays exactly; `golden.test.ts` still passes unchanged. The fort patches use the clutter's own stream after its last draw, so even the other props stay where they were.

## Correctness properties
**Property 1: Pumpkins stay out of the way.** *For any* home level and any land Last Light owns, every jack-o'-lantern on Last Light stands on blocked ground and where a Cannon Tower would be refused, and there are wall and gate pumpkins only while the citadel stands.
**Validates: Requirements 1.1, 1.2**

**Property 2: Only Cannon Tower shots become pumpkins.** *For any* shot kind, including unknown ones, `shotLook` gives the pumpkin look to the Cannon Tower's shot and to no other, keeps the Mortar's pumpkin a glow, and every kind gets exactly one look.
**Validates: Requirements 3.1, 3.3**

## Testing strategy
- `src/render/pumpkins.test.ts`: Property 1 runs 200 home levels from −1 to 5 with any subset of the land plots, checking each pumpkin against `lastLightGround`, `CAPTAIN.keepRadius` and `placementProblem`. Property 2 runs every shot kind and random strings.
- Replays: no file in `src/sim/` changes, and `golden.test.ts` replays the recorded battles unchanged.
- Screenshots: `base` for Last Light, `fort3` for the patches and the cannon's pumpkins, before and after.
- Smoke test: the battle view draws Cannon Tower shots as pumpkins in the practice fort, and the demo base stays within 150 draw calls.
