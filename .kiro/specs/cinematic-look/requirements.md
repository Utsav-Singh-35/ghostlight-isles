# Requirements Document

## Introduction
A cinematic night for Ghostlight Isles, so the game looks finished and the spooky look keeps doing its job. On the High setting the picture is graded like a night film: lanterns and ghost lights bloom, moonlit shadows lean cool and lanterns warm, the edges fall into a vignette, and fine grain hides banding in the dark sky. The moon casts long soft shadows, clouds drift across it, bats cross its face and mist lies on the water. The Low setting stays as it is, for slow laptops. The low-poly models stay: realism comes from light, not from heavy assets, so the game keeps its 15 MB download and 60 fps target.

## Glossary
- **High / Low**: the two graphics settings (`?quality=low`, or the HUD button).
- **Post-processing**: passes drawn after the scene: bloom, then the finishing pass (grade, vignette, grain, aberration, tone mapping).
- **Bloom**: a soft glow around the brightest parts of the picture.
- **Grade**: the colour changes the finishing pass makes; `src/render/grade.ts` holds its numbers and a CPU copy of its maths.
- **Colour code**: warm amber means living, spectral green means dead, blue is your troops, red the enemy's (the rendering steering).
- **Blood Moon amount**: how red the night is, 0 to 1, as the renderer already eases it.
- **Shadow role**: whether a mesh casts and receives moon shadows.

## Requirements

### Requirement 1: Post-processing on High
**User Story:** As a player on a capable computer, I want the night to look like a film, so that the world feels real and spooky.
#### Acceptance Criteria
1. WHILE the setting is High, THE Renderer SHALL draw the scene into a multisampled half-float target and finish it with bloom and the finishing pass.
2. WHILE the setting is Low, THE Renderer SHALL use pixel ratio 1, no antialiasing, no post-processing and no shadows, exactly as before.
3. IF the device can't render to half-float targets, THEN THE Renderer SHALL draw without post-processing instead of failing.
4. THE Bloom SHALL catch only bright things (lantern glass, ghost lights, braziers, the moon, a flare) and leave mid-tones alone.
5. THE Finishing pass SHALL add a vignette, film grain and a slight colour fringe at the edges, none of them strong enough to hide a target, a ghost or a health bar.

### Requirement 2: The colour code survives the grade
**User Story:** As a player, I want the colours that tell me what is alive and what is dead to stay true, so that a prettier picture never costs me information.
#### Acceptance Criteria
1. THE Grade SHALL keep the lantern amber, spectral green, your blue and the enemy's red in their own hue families at every brightness they are drawn at, with or without the Blood Moon, and warm and green SHALL stay at least 90 degrees of hue apart.
2. THE Grade SHALL never make a brighter light look darker than a dimmer one of the same colour.
3. WHILE the Blood Moon rises, THE Grade SHALL push only the dark tones toward crimson; bright lights SHALL keep their hue.

### Requirement 3: Moonlight and shadows on High
**User Story:** As a player, I want the moon to cast real shadows, so that islands and forts have depth at night.
#### Acceptance Criteria
1. WHILE the setting is High, THE Moon SHALL cast soft shadows from ships, towers, walls, the keep, troops, trees and terrain onto islands and decks.
2. THE Dead SHALL cast no shadow: ghost ships, ghost troops, mist, fog banks, glows and every see-through or unlit material SHALL neither cast nor receive moon shadows.
3. THE Shadows SHALL follow the camera at sea and cover the whole island in battle, and SHALL not shimmer as the camera moves.

### Requirement 4: The night sky
**User Story:** As a player, I want a sky that moves, so that the sea feels alive at night.
#### Acceptance Criteria
1. THE Sky SHALL show clouds that drift slowly, lit silver near the moon and crimson under the Blood Moon, and stars SHALL fade behind them.
2. THE Moon SHALL show darker seas on its face and a faint halo about 22 degrees across, as cold nights do.
3. THE Horizon SHALL still meet the fog with no visible seam.

### Requirement 5: Life in the night
**User Story:** As a player, I want the night to be full of small movements, so that the spooky theme is everywhere.
#### Acceptance Criteria
1. Bats SHALL flock over the nearest haunted island (or the battle island) and flit across the moon's face, at most one draw call for all of them.
2. Low mist SHALL drift over the water near the camera, below 3 m and faint, so it never hides a ship or a ghost.
3. THE Ship's lantern SHALL flicker gently, like a flame.

### Requirement 6: Budget and comfort
**User Story:** As a judge on an ordinary laptop, I want the game to stay smooth, so that the first two minutes feel good.
#### Acceptance Criteria
1. THE Frame SHALL stay within 150 draw calls and 4 point lights, counting the shadow and post-processing passes, in every scene the smoke test visits.
2. THE Debug readout SHALL say whether post-processing and shadows are on, so the smoke test can check both settings.
3. WHEN the player's system asks for reduced motion, THE Renderer SHALL hold the grain still and stop the lantern flicker.
4. THE Renderer SHALL dispose of every target, pass, geometry and material it creates.

## Out of scope
- Photoreal models and textures: they would break the download and frame-rate budget and the low-poly look the art direction is built on.
- Screen-space ambient occlusion, reflections, god rays and depth of field: costly, and depth of field hides targets.
- Weather (rain, lightning): flashes can trouble players with photosensitivity.
