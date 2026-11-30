# Design Document: Sailing

## Overview
The simulation owns the rules and runs at a fixed 30 ticks per second. The renderer draws an interpolated view of the last two ticks at the display's frame rate. Everything visual (waves, bobbing, wake, glows) is computed in the renderer from the simulation state and the render clock, so it can never change the outcome of a step. This split is what later lets the server replay raids exactly.

```mermaid
flowchart LR
  K[Keyboard and mouse] --> I[game/input.ts]
  I -->|ShipInput each tick| L[game/loop.ts fixed 30 Hz]
  L -->|stepWorld| S[sim/world.ts and sim/ship.ts]
  S -->|previous and current WorldState| P[game/interpolate.ts]
  P -->|ship pose| R[render/gameRenderer.ts]
  P --> H[ui/hud.ts and ui/labels.ts]
  W[sim/world.ts generateWorld seed] --> S
  W --> R
```

## Components

| File | Responsibility |
|---|---|
| `sim/balance.ts` | Every gameplay number: `TICK_SECONDS`, `MAX_STEP_SECONDS`, `SHIP`, `WORLD` |
| `sim/math.ts` | `clamp`, `finiteOr`, `lerp`, `moveToward`, `wrapAngle`, `angleDelta`, `lerpAngle`, `headingToBearing` |
| `sim/rng.ts` | `createRng(seed)` (mulberry32), `hashSeed(text)` (FNV-1a), `mixSeed(seed, salt)` |
| `sim/ship.ts` | `ShipState`, `ShipInput`, `createShip`, `sanitizeInput`, `sanitizeDt`, `stepShip` |
| `sim/world.ts` | `Island`, `World`, `WorldState`, `generateWorld(seed)`, `createWorldState`, `stepWorld`, `resolveCollisions`, `collisionRadius`, `isAground` |
| `game/loop.ts` | Fixed-timestep loop with an accumulator; caps a frame at 0.25 s so a background tab can't cause a spiral |
| `game/input.ts` | Keyboard state: sail setting on key press, rudder from held keys; releases keys on window blur |
| `game/interpolate.ts` | `interpolateShip(previous, current, alpha)` |
| `game/app.ts` | Steps the world while sailing, draws each frame, and updates the HUD, the labels and the aground and slow-frame-rate notices |
| `render/palette.ts` | All colors |
| `render/waves.ts` | The four waves that move the surface and the eight ripples that only bend light. `sampleWaveHeight` and `sampleWaveSlope` for the CPU, `waveHeightGlsl`, `waveSlopeGlsl` and `rippleSlopeGlsl` for the GPU, all built from the same tables |
| `render/ocean.ts` | The sea shader, lit from the waves' slopes, with ripples, a reflected sky, the moon's road, foam, surf and lantern pools; a grid snapped to whole cells |
| `render/sky.ts` | Sky dome with gradient and moon, star points |
| `render/islands.ts` | Island terrain meshes and instanced props |
| `render/shipMesh.ts` | Procedural low-poly ship with sails, lanterns and two crew |
| `render/effects.ts` | Lantern glows and ghost wisps (one `Points` draw call each) and the foam wake (one mesh) |
| `render/cameraRig.ts` | Intro orbit, chase camera, mouse orbit and zoom from `MIN_ZOOM` (14 m) to `MAX_ZOOM` (70 m) |
| `render/gameRenderer.ts` | Creates the scene and draws a frame; reports stats |
| `ui/hud.ts`, `ui/intro.ts`, `ui/labels.ts`, `ui/notice.ts` | DOM overlay built with `textContent` only |
| `main.ts` | WebGL 2 check, URL options (`seed`, `quality`, `skipIntro`; `scenario`, `offline` and `calm` belong to other specs), the saved graphics setting, wiring, debug API |

## Data

```ts
type SailLevel = 0 | 1 | 2;

interface ShipState {
  x: number; z: number;     // metres
  heading: number;          // radians in (−π, π], 0 faces +Z
  speed: number;            // m/s, 0..SHIP.maxSpeed
  sailLevel: SailLevel;     // the order
  sail: number;             // deployment 0..1
  rudder: number;           // −1..1, actual rudder position
}

interface ShipInput { rudder: number; sailLevel: number }   // untrusted, sanitized by the simulation

interface Island { id: number; name: string; kind: 'home' | 'haunted'; x: number; z: number; radius: number; seed: number }
interface World { seed: number; radius: number; islands: Island[]; spawn: { x: number; z: number; heading: number } }
interface WorldState { tick: number; ship: ShipState }
```

Nothing here is saved, so there are no old saves to keep working. The world is rebuilt from its seed on every visit (`hashSeed` of `?seed=`, or of `WORLD.defaultSeed`), and the ship starts at the spawn. The only stored setting is the graphics setting, in `localStorage` under `ghostlight.quality`.

`stepShip(ship, input, dt, stats)` takes an optional `ShipStats`: ghost ships, support boats and ship classes pass their own. Left out, it is `SHIP`, so every caller from before it existed sails as it did.

## Rules

### The world
`generateWorld(seed)` runs once per visit:
1. `createRng(seed)` shuffles the 24 haunted names.
2. Last Light (id 0) goes at the centre with radius `WORLD.homeIslandRadius`.
3. The generator makes up to `WORLD.placementAttempts` tries to place haunted islands until there are `WORLD.islandCount`. The first goes `WORLD.firstIslandMinDistance` to `WORLD.firstIslandMaxDistance` from the centre, within `WORLD.firstIslandMaxAngle` of the spawn heading. Each later one goes `√u × (WORLD.radius − WORLD.edgeMargin)` out in any direction, for a random `u` in [0, 1).
4. The radius comes from the band in `FORTS.islandRadius` for `fortLevelAt(distance)`, so islands further out are bigger.
5. A try is thrown away if the shore would come closer than `WORLD.edgeMargin` to the edge, or closer than `WORLD.islandGap` to another island's shore.
6. Each island's own seed is `mixSeed(seed, id)`.
7. The ship spawns at (0, `WORLD.homeIslandRadius + WORLD.spawnOffset`) with heading 0, at rest with the sails furled.

### Each tick
While sailing, `game/app.ts` calls `stepWorld(world, state, keyboard.shipInput(), TICK_SECONDS)` once per tick. That runs `stepShip`, then `resolveCollisions`, and adds one to `tick`. Each frame draws `interpolateShip(previous, current, alpha)`.

### The ship step
For each step, with `dt` clamped to [0, `MAX_STEP_SECONDS`] and `stats` defaulting to `SHIP`:
1. Sanitize the input (Requirement 5.2).
2. `sail = moveToward(sail, sailLevel / SHIP.maxSailLevel, sailRate × dt)`
3. `rudder = moveToward(rudder, input.rudder, rudderRate × dt)`
4. `target = maxSpeed × sail × (1 − turnDrag × |rudder|)`; `speed = moveToward(speed, target, (speed < target ? accel : decel) × dt)`, then clamped to [0, `SHIP.maxSpeed`]
5. `steerage = minSteerage + (1 − minSteerage) × clamp(speed / steerageSpeed, 0, 1)`; `heading = wrapAngle(heading − rudder × maxTurnRate × steerage × dt)`
6. `x += sin(heading) × speed × dt`, `z += cos(heading) × speed × dt`

### Collisions
`resolveCollisions` pushes the ship out of any collision circle along the line from the island's centre (or straight back along the heading if the ship is exactly at the centre), then pulls it back inside the world's edge. In both cases `impact = clamp(how directly the bow points into the obstacle, 0, 1)` and `speed = min(speed, maxSpeed × shoreSlide × (1 − impact))`. World generation keeps islands far enough from each other and from the edge that at most one correction applies per step.

### What the player sees
- **HUD:** the bearing as a compass point and degrees, the sail setting by name with two pips, and the speed in knots (m/s × 1.943844).
- **Labels:** the five nearest islands whose shore is within `LABEL_RANGE` (350 m), each shown while it is in view. Each shows the name, then "Your home", "Yours" or "Haunted · fort N" with its toughness stars, then the distance to the shore rounded to 10 m.
- **Aground:** `isAground` is true within 0.05 m of a collision circle. The notice shows while the sails are more than 10% out.
- **Slow frame rate:** on High, after the first 3 s, an average under 40 fps for more than 5 s brings the hint once per visit.

## Rendering
- **Sea:** an 800 m square grid (4 m cells on High, 8 m on Low) that follows the camera but snaps to whole cells, so vertices never slide over the waves. The vertex shader adds the four waves. The fragment shader lights the water smoothly from the waves' own slopes (`waveSlopeGlsl`), roughened by eight light-only ripples (four on Low) and drifting noise. It adds a Fresnel reflection of the night sky, the moon's road, foam on the highest crests, and surf along up to eight nearby shores (`OCEAN_SHORES`). Up to four pools of lantern light (`OCEAN_LIGHTS`) glow on the water: the ship's two lanterns, the lighthouse and the nearest ghost light. It applies fog and fades to the fog color before the grid's edge, so the sea has no visible end. Low also draws plainer foam.
- **Waves on the CPU:** each wave's phase is computed in double precision on the CPU, wrapped into [0, 2π) and sent as a uniform, so the GPU only works with small numbers and the CPU sample matches what is drawn.
- **Sky:** a gradient dome (not tone mapped, so its horizon exactly matches the fog color) with the moon and its halo drawn in the same shader, plus 1,400 twinkling star points (700 on Low). The cinematic-look spec adds clouds and the moon's face.
- **Islands:** a jittered radial terrain per island with face colors for sand, moss and rock; haunted islands use a grey, dead palette. Props (palms, dead trees, rocks, tombstones, lantern posts) are one `InstancedMesh` per type for the whole world. Last Light has a lighthouse and a dock.
- **Ship:** on the default brig, a lofted hull, deck, bulwarks, two masts, bowsprit and two crew merged into one vertex-colored mesh, plus four sail meshes that furl toward their yards, a flag, and a stern and a bow lantern. The fleet spec gives a sloop two sails and a galleon five. The lanterns burn the costume's color; the default, Amber, is `#FFB347`.
- **Glows and particles:** all lantern glows share one additive `Points` draw call that ignores fog, so lanterns show through it. Ghost wisps are another `Points` call, animated on the GPU. The wake is one mesh of flat foam patches lying on the waves, spawned at the stern into a ring buffer on the CPU (260 patches on High, 120 on Low).
- **Lights:** a hemisphere light, the moon as a directional light, and three point lights: the ship's stern lantern, Last Light's lighthouse and the nearest haunted island's ghost light.

### Draw-call estimate for the first slice (High)
| Item | Draw calls |
|---|---|
| Sky dome, stars | 2 |
| Sea | 1 |
| Island terrain | 14 |
| Instanced props and lantern glass | 7 |
| Lighthouse and dock | 2 |
| Ship (hull, 4 sails, flag, lantern) | 7 |
| Glows, wisps, wake | 3 |
| **Total** | **about 36** (budget 150) |

This table counts the first slice only. The open sea now also draws a bow lantern, the forts and their towers (island-capture), the garrisons (landing-parties), sea events, bats and mist. On High it adds the moon's shadow pass and the post-processing passes (cinematic-look spec), about 15 more by the rendering steering's count. The smoke test counts every pass of real frames through `renderer.info` and fails above 150.

## Error handling
| Situation | What the player sees |
|---|---|
| No WebGL 2 | The page is replaced by "This game needs WebGL 2" and "Ghostlight Isles draws its 3D sea with WebGL 2. Please open it in a current version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is turned on in the browser settings." There are no links and no Reload button. |
| The renderer can't start | "The game could not start" and "Your browser could not create a WebGL 2 context. Try another browser or turn on hardware acceleration.", with a Reload button |
| WebGL context lost | The loop stops. "The graphics stopped working" and "The browser lost its WebGL context, which can happen when the graphics driver restarts. Reload the page to keep sailing.", with a Reload button |
| Run aground | "Aground on <island name>. Steer away with A or D." |
| Running slowly on High | "Running slowly? Low graphics may help." with a "Switch to Low" button, which reloads with `?quality=low`. It shows once per visit and hides after 15 s. |
| Background tab | `requestAnimationFrame` pauses; when it resumes, the frame time is capped at 0.25 s |
| The window loses focus | Held keys are released, so the rudder centres |
| Typing in a text field, or a menu is open | Sailing keys are ignored |
| Bad URL options | `?quality=low` means Low and any other value means High; with no `quality`, the saved setting is used, else High. An empty `seed` means the standard sea; any other text is hashed, so it always works. |
| Bad input to the Simulation | `sanitizeInput` clamps the rudder to [−1, 1] and rounds and clamps the sail setting to 0, 1 or 2; non-finite values count as 0. `sanitizeDt` clamps dt to [0, `MAX_STEP_SECONDS`]; a non-finite dt counts as 0. |

## Replays
The voyage at sea is never replayed: the server doesn't see it. Battles are, and every ship in a battle moves with `stepShip` and `resolveCollisions` and draws its random numbers from `createRng`. So:
- Changing `stepShip`, `resolveCollisions`, `sanitizeInput`, `createRng` or `mixSeed`, or the `SHIP`, `WORLD.collisionScale`, `WORLD.shoreSlide` and `MAX_STEP_SECONDS` numbers, changes how every battle plays. A battle started before such a change and finished after it is replayed by the new rules (see the combat spec's Replays).
- `stepShip`'s `stats` defaults to `SHIP`, and `classStats` returns `SHIP` itself for a brig, so a setup from before ship classes sails exactly as before.
- `Rng.state()` lets a battle keep its generator's state between ticks and carry on from it.

## Correctness Properties
*A property is a statement that must hold for every valid input, not just for chosen examples. Each property below becomes one fast-check test with the same number and title.*

**Property 1: The ship's state stays valid.** *For any* valid ship state, any input (including out-of-range and non-finite values) and any dt (including non-finite), the next state has finite values, speed in [0, maxSpeed], deployment in [0, 1], sail setting in {0, 1, 2}, rudder in [−1, 1] and heading in (−π, π].
**Validates: Requirements 1.5, 2.4, 5.2, 5.3**

**Property 2: Sails, rudder and speed change at limited rates.** *For any* valid state in open water and any input, one step changes the deployment by at most sailRate × dt, the rudder by at most rudderRate × dt, and the speed by at most accel × dt upward and decel × dt downward.
**Validates: Requirements 1.3, 1.4, 2.2**

**Property 3: Furled sails stop the ship.** *For any* valid state and any rudder input, holding the sail setting at Furled for `1 / sailRate + maxSpeed / decel` seconds (plus two ticks for rounding) brings the speed to exactly 0.
**Validates: Requirement 1.6**

**Property 4: The rudder turns the ship the right way.** *For any* valid state with the rudder already hard over and dt in [0.001, 0.1], a starboard rudder lowers the heading (raises the bearing) and a port rudder raises it; with the rudder centred and no rudder input, the heading does not change.
**Validates: Requirement 2.3**

**Property 5: The ship moves along its heading.** *For any* valid state in open water and any input, the step's displacement has length speed′ × dt and points along heading′.
**Validates: Requirement 2.5**

**Property 6: Islands and the world's edge are solid.** *For any* seed, any start outside every collision circle and inside the world, and any sequence of inputs, the ship never ends a step inside a collision circle or outside the world.
**Validates: Requirements 4.1, 4.2**

**Property 7: No teleporting.** *For any* seed, valid start, input and dt, one step moves the ship at most 2 × maxSpeed × dt.
**Validates: Requirement 4.3**

**Property 8: Same inputs, same result.** *For any* seed, start and input sequence, running the sequence twice gives identical states.
**Validates: Requirement 5.1**

**Property 9: The archipelago is well formed.** *For any* seed, the world has `islandCount` islands, the home island at the centre, at least `islandGap` of water between shores, every shore at least `edgeMargin` inside the edge, unique names, a spawn outside every collision circle, and the first haunted island 220 to 280 m out within 20° of the spawn heading.
**Validates: Requirements 3.1, 3.3, 3.4, 3.5, 3.6**

**Property 10: The archipelago is reproducible.** *For any* seed, generating the world twice gives identical worlds.
**Validates: Requirement 3.2**

**Property 11: The random number generator is reproducible and in range.** *For any* seed, two generators give the same sequence; `next()` is in [0, 1); `int(a, b)` is an integer in [a, b].
**Validates: Requirements 3.2, 5.1**

**Property 12: The simulation is pure.** The source files in `src/sim/` (excluding tests) never mention `Math.random`, `Date`, `performance`, timers, `document`, `window` or `three`.
**Validates: Requirement 5.4** (a static check rather than a generated-input test)

**Property 13: Wave heights are bounded.** *For any* position and time, the sampled wave height is within ± the sum of the wave amplitudes.
**Validates: Requirement 6.2**

**Property 14: Heading interpolation takes the short way round.** *For any* two headings and any t in [0, 1], `lerpAngle` returns the start at t = 0, the end at t = 1, and in between stays on the shorter arc between them.
**Validates: Requirement 6.5**

**Property 15: The sea's slope matches its height.** *For any* position and time, `sampleWaveSlope` equals the rate of change of `sampleWaveHeight` along x and along z (checked by central differences), and the shader's `waveSlope` is generated from the same wave table.
**Validates: Requirement 6.6**

## Testing strategy
- **`src/sim/ship.test.ts`:** fast-check generates any valid ship state (position within ±1000 m, any heading, speed, deployment, sail setting and rudder). Inputs are either in range or anything a broken client might send: any double, NaN, ±Infinity and −0. dt is in [0, `MAX_STEP_SECONDS`] or any number. Properties 1, 2, 4 and 5 run 300 times. Property 3 runs 100 times, each holding Furled for `ceil((1 / sailRate + maxSpeed / decel) / TICK_SECONDS) + 2` ticks with random rudder. Example tests fix the conventions: heading 0 moves toward +Z, heading π/2 toward +X, headings π, π/2, 0 and −π/2 have bearings 0°, 90°, 180° and 270°, and a starboard turn raises the bearing.
- **`src/sim/world.test.ts`:** Properties 6 to 10 run 200 times each over any 32-bit seed. A start is generated near a shore heading at it, near the world's edge heading out, or anywhere in open water, then 1 to 90 steps of random rudder, sail setting and dt follow, so collisions happen in most runs. Example tests: different seeds give different worlds; the ship starts at the spawn, at rest, in open water; a ship sailing straight at an island runs aground and stops.
- **`src/sim/rng.test.ts`:** Property 11 runs 200 times, drawing 50 `next()` values and 20 `int(lo, hi)` values per seed. Further checks: `shuffle` keeps every element exactly once, and `hashSeed` and `mixSeed` give 32-bit unsigned integers.
- **`src/sim/purity.test.ts`:** Property 12 scans every non-test file in `src/sim/`, with comments stripped, for `Math.random`, `Date`, `performance`, `setTimeout`, `setInterval`, `requestAnimationFrame`, `document`, `window` and imports from `three`.
- **`src/render/waves.test.ts`:** Properties 13 and 15 run 200 times each over positions within ±1500 m and times up to 100,000 s (10,000 s for the slope, checked by central differences 1 mm apart). Example tests: wrapped phases give the same heights as unwrapped ones; a regression for t = 5e-324, where a phase rounded to exactly 2π; ripples only light the sea and Low leaves half of them out; the shader code is built from the same wave table.
- **`src/game/interpolate.test.ts`:** Property 14 runs 200 times, plus an example that crossing ±π goes the short way.
- **Smoke test** (`npm run smoke`, Playwright driving the installed Chrome or Edge against the production build at 1280×720): the title screen shows while the camera circles the ship; Set sail hands control to the player; two presses of W set full sail; the ship sails more than 20 m from the spawn and holding D turns it; High stays within 150 draw calls and 4 point lights and draws the cinematic look; Low uses pixel ratio 1, has no post-processing or shadows and stays within 150 draw calls; no console errors. It saves screenshots 01 to 03 to `Documents/screenshots/`.
