# Credits

## Third-party assets
Every model, texture, sound and font file under `public/` that we did not make ourselves must have a row here before it is committed. `npm run check:assets` fails if a file under `public/models/`, `public/audio/`, `public/textures/` or `public/fonts/` is missing from this table, or if its license is not CC0, CC-BY, OFL or MIT.

| File | Author | Source | License |
|---|---|---|---|
| `public/models/quaternius/captain.glb` | [Quaternius](https://quaternius.com/) (Pirate Captain, from the Pirate Kit) | [Poly Pizza](https://poly.pizza/m/sN18LyyHAU) | CC0 |
| `public/fonts/pirata-one.woff2` | Rodrigo Fuenzalida and Nicolas Massi (Pirata One, the title font) | [Google Fonts](https://fonts.google.com/specimen/Pirata+One) | OFL-1.1 |
| `public/fonts/pirata-one-OFL.txt` | Its license, kept with the font as the OFL asks | [google/fonts](https://github.com/google/fonts/tree/main/ofl/pirataone) | OFL-1.1 |
| `public/fonts/alegreya-sans-400.woff2` | The Alegreya Sans Project Authors, Huerta Tipografica (Alegreya Sans, the text font) | [Google Fonts](https://fonts.google.com/specimen/Alegreya+Sans) | OFL-1.1 |
| `public/fonts/alegreya-sans-500.woff2` | The Alegreya Sans Project Authors, Huerta Tipografica | [Google Fonts](https://fonts.google.com/specimen/Alegreya+Sans) | OFL-1.1 |
| `public/fonts/alegreya-sans-700.woff2` | The Alegreya Sans Project Authors, Huerta Tipografica | [Google Fonts](https://fonts.google.com/specimen/Alegreya+Sans) | OFL-1.1 |
| `public/fonts/alegreya-sans-OFL.txt` | Its license, kept with the font as the OFL asks | [google/fonts](https://github.com/google/fonts/tree/main/ofl/alegreyasans) | OFL-1.1 |
| `public/models/vinish/curtain-wall.glb` | "Curtain Wall" by [vinish.dev](https://vinish.dev/free-3d-models/), recoloured (the citadel's walls) | [vinish.dev castles](https://vinish.dev/free-3d-models/castles) | CC-BY-4.0 |
| `public/models/vinish/round-corner-tower.glb` | "Round Corner Tower" by [vinish.dev](https://vinish.dev/free-3d-models/), recoloured (the citadel's corners) | [vinish.dev castles](https://vinish.dev/free-3d-models/castles) | CC-BY-4.0 |
| `public/models/vinish/square-wall-tower.glb` | "Square Wall Tower" by [vinish.dev](https://vinish.dev/free-3d-models/), recoloured (the citadel's gatehouse) | [vinish.dev castles](https://vinish.dev/free-3d-models/castles) | CC-BY-4.0 |

The captain faces +Z. `scripts/pack-model.mjs` packed the original 651 KB GLB to 298 KB: five of its fourteen animations (Idle, Run, Sword, Death, Wave), 8-bit normals, joints and weights, and 16-bit positions and texture coordinates (KHR_mesh_quantization).

The citadel round Last Light's lighthouse is built from the three vinish.dev castle pieces above. `scripts/bake-castle.mjs` dropped their textures, UVs and normals and gave each material one flat colour (pale stone, light coping, slate roofs), which shrank them from 93, 270 and 435 KB to 36, 74 and 198 KB. Each file keeps vinish.dev's credit line in its glTF `asset.copyright` field, with a note of the change. The game merges the pieces into one mesh (`src/render/citadel.ts`).

Every other 3D model is built in code (`src/render/`), so it is our own work under the project's MIT license.
The logo, the Ghostlight Isles medallion (`Documents/brand/logo-full.png`, 1254 px, and the 480 px `logo.png` shown in the README), was designed by Utsav Singh for this project, under the project's MIT license.

## Libraries
| Library | License |
|---|---|
| [three.js](https://threejs.org/) | MIT |
| [Vite](https://vite.dev/) | MIT |
| [Vitest](https://vitest.dev/) | MIT |
| [fast-check](https://fast-check.dev/) | MIT |
| [TypeScript](https://www.typescriptlang.org/) | Apache-2.0 |
| [Playwright](https://playwright.dev/) (smoke test only) | Apache-2.0 |
| [MongoDB Node.js driver](https://github.com/mongodb/node-mongodb-native) (the game server's database) | Apache-2.0 |
| [@netlify/functions](https://github.com/netlify/primitives) (types for the Netlify Function) | MIT |
