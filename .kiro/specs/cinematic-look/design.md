# Design Document: cinematic-look

## Overview
Rendering only: the simulation, replays and the server don't change. The work lives in `src/render/`:
- `grade.ts`: the grade's numbers (`GRADE`, `BLOOM`) and a CPU copy of its maths, for property tests.
- `postfx.ts`: the High pipeline: `RenderPass`, `UnrealBloomPass`, then one finishing pass.
- `shadows.ts`: shadow roles and the moon's shadow camera.
- `bats.ts`, `mist.ts`: the night's small movements.
- `sky.ts`: clouds, the moon's face and halo.

## Pipeline (High)
1. **Scene** into a 4x multisampled `HalfFloatType` target (the renderer's own antialiasing is off on High: it would only smooth the last full-screen pass). Linear light, no tone mapping yet.
2. **Bloom:** `UnrealBloomPass` at half resolution, `BLOOM.threshold` 0.6, strength 0.6, radius 0.55, added onto the scene.
3. **Finishing pass** (one full-screen pass):
   1. Colour fringe: red and blue sampled a little outward, by `GRADE.aberration` x distance from the centre squared.
   2. Grade in linear light, the same steps as `gradeLinear()`: exposure; shadow tint (cool, easing to crimson with the Blood Moon) by darkness; highlight tint (warm) by brightness; saturation from 0.84 in the darks to 1.08 in the brights; then brightness restored to what the light had before toning, and contrast applied to brightness alone.
   3. Vignette: up to 30% darker at the corners, aspect-corrected.
   4. Khronos PBR Neutral tone mapping (as before, so hues stay true), then sRGB.
   5. Grain: about 3% of animated noise in display values, which also dithers the sky's gradients. Held still for reduced motion.

Tints are scaled to luminance 1 so they change hue, not brightness. Draw calls: about 13 for bloom and 1 for finishing. The renderer counts every pass, because `info.autoReset` is off and the frame resets it once.

## Shadows (High)
- `PCFShadowMap` (three r187 removed the soft variant), a 2048 map, `radius` 3. The moon's `DirectionalLight` casts.
- **Roles:** a mesh casts and receives only if its material is visible, opaque and lit (Lambert, Phong, Standard, Physical or Toon). See-through, unlit (Basic), custom shader and point materials do neither. Ghost ships and ghost troops are see-through, so the dead cast no shadow. Roles are applied to the whole scene every 30 frames, so meshes made later pick theirs up.
- **Camera:** orthographic, 2 x 110 m wide and 2 x 70 m tall in light space. The light is low, so ground along it squeezes into a shorter height. Centred on the camera's target at sea and on the island in battle, and snapped to whole shadow texels so edges don't crawl. `bias` -0.0004 and `normalBias` 0.12 hold back acne on flat-shaded slopes.
- **The light's angle:** the shadow-casting moonlight comes from about 30 degrees up, though the moon you see stands at 13. From 13 degrees flat ground takes almost no direct light and shadows don't read. Its share of the night's light rises on High (moon 2.7, sky 1.8), so shadows read; the visible moon and its road on the sea don't move.

## Sky
- **Clouds:** four octaves of value noise on a plane above the sea (direction over height), drifting 0.004 per second. Dense cloud is darker than the sky; edges near the moon catch silver light (`uMoonColor`, so crimson under the Blood Moon). The horizon band stays cloud-free, so it still matches the fog.
- **Stars** evaluate the same cloud function in their vertex shader and fade behind cloud.
- **Moon:** noise maria on the disc, and a faint halo ring at 22 degrees with a reddish inner edge.

## Bats and mist
- **Bats:** 36 instances of one silhouette (body and two wings). The wings flap in the vertex shader from a per-bat phase, so the CPU only moves each bat once a frame. Two flocks: 24 circle the nearest haunted island's keep at 22 to 48 m (or the battle island), and 12 cross the moon about 260 m from the camera. They're fogged and near-black with a faint violet sheen, and read as silhouettes against the moonlit sky.
- **Mist:** 40 billboards on a grid that moves with the camera, 0.4 to 2.6 m up and 18 to 40 m wide. Opacity is at most 0.07, fading near the camera and with distance. One draw call.

## Error handling
- No `EXT_color_buffer_float`: post-processing stays off, with no antialiasing. The game still runs and the readout says so.
- WebGL context loss: handled as before (a notice and Reload).
- Resizing resizes the composer and the bloom targets with the renderer.

## Correctness properties
**Property 1: The colour code survives the grade.** *For any* Blood Moon amount from 0 to 1 and any brightness from x0.4 to x2.4 (how glows are drawn), the graded lantern's hue stays from 18 to 52 degrees, spectral green's from 128 to 178, your blue's from 200 to 236 and the enemy red's at most 20 or at least 340. Validates Requirement 2.1.
**Property 2: Warm and green never meet.** *For any* Blood Moon amount and brightnesses of the two, the graded lantern and spectral green are at least 90 degrees of hue apart. Validates Requirement 2.1.
**Property 3: Brighter in, brighter out.** *For any* colour, Blood Moon amount and brightnesses k1 < k2, the graded picture is no darker at k2 than at k1. Validates Requirement 2.2.
**Property 4: The Blood Moon reddens only the dark.** *For any* colour bright enough to be a light (luminance 0.25 or more), its graded hue is the same at every Blood Moon amount; and *for any* dark colour with some red in it (at least 5% of its light), its red share never falls as the Blood Moon rises; a dark colour with no red keeps its red share to within one percentage point. Validates Requirement 2.3.
**Property 5: The dead cast no shadow.** *For any* material description, a mesh casts and receives moon shadows exactly when its material is visible, opaque and lit; see-through, unlit, custom shader and point materials never do. Validates Requirements 3.1, 3.2.

## Testing strategy
- fast-check drives `grade.ts` (Properties 1 to 4) with doubles for brightness and the Blood Moon amount, and random colours for Property 3. `shadows.ts` exposes a pure `shadowRole()` for Property 5.
- The smoke test checks that High has post-processing and shadows on and Low has both off. It also checks the draw-call and light budget in every scene, now counting shadow and post-processing passes.
- Screenshots of the sea, the base, a fort battle, the kraken and a Blood Moon are reviewed by eye for anything that hides information (`npm run shots`).
