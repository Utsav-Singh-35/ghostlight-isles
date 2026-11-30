---
inclusion: fileMatch
fileMatchPattern: ["src/render/**/*.ts", "public/models/**"]
---
# Rendering and art direction

## Look
- Low-poly with flat shading, in the style of Kenney's 3D kits, for islands, forts and ships.
- The sea is the exception: it is lit smoothly from the waves' own slopes, with light-only ripples, a reflected sky, a moon road, foam on high crests and surf that follows each island's coastline (`src/render/ocean.ts`). Low draws half the ripples and plainer foam. No sweeping lighthouse beam: the owner found it distracting (Nov 28), so the lighthouse lights the sea with a steady pool.
- Haunted forts are built from their seed (`src/render/fortMeshes.ts`): a style (palisade, ruin, curtain wall or star fort), a stone and a keep by level (ghost spire, broken lighthouse, skull tower). Their towers and treasure show from the open sea, so a captain can size a fort up before attacking. Walls must read at night: pale stone, a light coping on top and torches along the outside. Beach clutter (wrecks, bonfires, shacks, bones) stays on the beach, outside the ring of tower slots, and goes into the same merged mesh, so it costs no draw calls.
- Night by default. The moon gives cold blue light, and lanterns give warm pools of light.
- **High is cinematic** (`postfx.ts`, `.kiro/specs/cinematic-look`): the scene goes into a 4x multisampled half-float target, then bloom on the bright things, then one finishing pass (colour fringe, the grade, vignette, Neutral tone mapping, sRGB, grain). The grade's numbers live in `grade.ts`, which also holds a TypeScript copy of its maths: change both together, and the property tests prove the colour code survives. The moon casts soft shadows on High; only visible, opaque, lit materials cast or receive them, so the dead cast no shadow. Clouds, the moon's face and halo, bats and sea mist add life; mist stays below 3 m and faint, so it never hides a ship or a ghost.
- Ghosts are see-through, glow spectral green and trail wisps. Living ships and towers are solid and lit warm.

| Use | Color |
|---|---|
| Sky top | `#050A14` |
| Horizon and fog | `#0E2230` |
| Deep water | `#082532` |
| Wave crests | `#1C5560` |
| Moonlight | `#CFE3FF` |
| Lantern (living) | `#FFB347` |
| Spectral (ghosts) | `#5CFFB0` |
| Blood Moon | `#C8102E` |
| Your troops | `#3D8BFF` (blue) |
| Enemy troops | `#E8432E` (red) |

All colors live in `src/render/palette.ts`.

## Rules
- Troops wear their side's colour on their clothes (blue yours, red the enemy's, green the dead) and glow a little so they read at night. Sides never rest on colour alone: a ring under your troops, a diamond under enemies.
- The renderer reads simulation state and never writes it. Bobbing, rolling and leaning are visual only.
- Wave math lives in `src/render/waves.ts`. The ocean shader and the CPU (for floating ships) both use it, so ships sit on the waves you see. Exactly four waves move the surface; the eight ripples only bend light and never move anything.
- Budget: at most 150 draw calls, 4 point lights and 1024 px textures. Use `InstancedMesh` or merged geometry for repeated props. Glow comes from emissive materials, additive glow sprites and bloom (High), not from extra lights. The draw-call count includes the shadow and post-processing passes (about 15 more on High).
- Models are GLB only, at most 300 KB each, stored in `public/models/<pack>/` and listed in `Documents/credits.md`. Record each model's forward axis so it can be turned to face +Z.
- Respect the Low graphics setting: pixel ratio 1, no antialiasing, no post-processing.
