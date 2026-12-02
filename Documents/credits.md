# Credits

## Third-party assets
Every model, texture, sound and font file under `public/` that we did not make ourselves must have a row here before it is committed. `npm run check:assets` fails if a file under `public/models/`, `public/audio/`, `public/textures/` or `public/fonts/` is missing from this table, or if its license is not CC0, CC-BY, OFL or MIT.

| File | Author | Source | License |
|---|---|---|---|
| `public/models/quaternius/captain.glb` | [Quaternius](https://quaternius.com/) (Pirate Captain, from the Pirate Kit) | [Poly Pizza](https://poly.pizza/m/sN18LyyHAU) | CC0 |

The captain faces +Z. `scripts/pack-model.mjs` packed the original 651 KB GLB to 298 KB: five of its fourteen animations (Idle, Run, Sword, Death, Wave), 8-bit normals, joints and weights, and 16-bit positions and texture coordinates (KHR_mesh_quantization). Every other 3D model is built in code (`src/render/`), so it is our own work under the project's MIT license.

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
