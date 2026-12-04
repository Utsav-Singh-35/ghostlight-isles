# Design Document

## Data
Nothing is saved and no setup changes. Old saves, layouts and recorded battles are untouched. The numbers below change only what is drawn, so they live in `PUMPKINS` in `src/render/pumpkins.ts`, not in `balance.ts` (as the battle map's `MAP` and the loot coins' `LOOT_COINS` do).

## Rules
- **One pumpkin model** (`addPumpkin(b, x, y, z, size, yaw, carved)` in `src/render/pumpkins.ts`; made richer on Dec 4 at the owner's request): an eight-lobed body squashed to 0.74 of its height, each triangle shaded by how deep in a crease it lies; a stem curved in three pieces; and, when carved, a leaf, a curling vine and a jack-o'-lantern's face that follows the body's curve: triangle eyes and nose and a nine-block grin with four teeth left standing, in lantern gold bright enough to bloom on High. `yaw` turns the face (three.js `rotation.y`). Uncarved pumpkins use a coarser body. The Jack-o'-lantern Mine keeps its own model.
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

- **The pumpkin clock** (`pumpkinClock(now, moonUp)`): with the calm `BLOOD_MOON.periodSeconds - durationSeconds` (8 minutes) split into `ringCount` (6) steps, the number lit is the whole steps since the last shared Blood Moon set, 0 to 5; while a Blood Moon is up for the captain (`moonIsUp`) it is 6. The six ring pumpkins carry `clock` indices 0 to 5 and light in that order, round the lighthouse; an unlit one gets the `dark` look, its face a dull ember. The app passes the count to `GameRenderer.setPumpkinClock` every frame, which rebuilds the mesh only when the count changes (about every 80 s). The captain bar's line reads "Blood Moon rises in 4:10 · 2 of 6 pumpkins lit".

- **The ectoplasm cauldron** (`cauldronFill(ectoplasm, cap)` and `addCauldron`): the share full, `floor(10 × ectoplasm / cap) / 10`, 0 for no ectoplasm or a cap of 0 or less, 1 at or over the cap. The cauldron stands at `cauldron` (−2.4, −2.6) in the barracks yard's frame, between the gate and the weapon rack, inside the barracks' `walkRadius`: a black iron pot (radius 0.75 m) on three legs over a few embers, with a disk of ectoplasm in `PALETTE.spectral` above 1, so bloom catches it, rising from the pot's floor to its brim, and three bubbles once it holds any. Green is the colour of the dead, and ectoplasm is what ghosts leave, so it keeps the colour code. The app passes `cauldronFill(profile.resources.ectoplasm, capsFor(profile.homeLevel).ectoplasm)` on every profile change; `GameRenderer.setCauldron` rebuilds the pumpkin mesh only when the tenth changes.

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

**Property 3: The pumpkins count down to the Blood Moon.** *For any* time and whether a Blood Moon is up, the number lit is a whole number from 0 to 6; it is 6 exactly while a moon is up; through a calm it never falls; and it reaches 5 before the next shared moon rises.
**Validates: Requirements 4.1, 4.2**

**Property 4: The cauldron shows the store.** *For any* ectoplasm amount and cap, including none, negative, unknown and over-full ones, the fill is a whole number of tenths from 0 to 1; it is 0 with no ectoplasm and 1 at or over the cap; and with the cap fixed it never falls as the ectoplasm grows.
**Validates: Requirements 5.1**

## Testing strategy
- `src/render/pumpkins.test.ts`: Property 1 runs 200 home levels from −1 to 5 with any subset of the land plots, checking each pumpkin against `lastLightGround`, `CAPTAIN.keepRadius` and `placementProblem`. Property 2 runs every shot kind and random strings. Property 3 runs 200 times from 0 to 10 years of epoch milliseconds, with the moon up or not, and walks each calm in 200 steps. Property 4 runs 200 pairs of amounts and caps from −100 to 20,000, with NaN and infinities mixed in.
- Replays: no file in `src/sim/` changes, and `golden.test.ts` replays the recorded battles unchanged.
- Screenshots: `base` for Last Light, `fort3` for the patches and the cannon's pumpkins, before and after.
- Smoke test: the battle view draws Cannon Tower shots as pumpkins in the practice fort, and the demo base stays within 150 draw calls.
