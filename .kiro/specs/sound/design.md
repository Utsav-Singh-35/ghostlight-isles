# Design Document: Sound

## Overview
Everything lives in `src/audio/`, a presentation layer like `src/render/`: it reads simulation events and never changes simulation state.

| File | Does |
|---|---|
| `audio/cues.ts` | Pure: maps battle events to cues, with loudness by distance, pan by side and the per-frame limit |
| `audio/synth.ts` | Builds the sounds from oscillators, noise and filters; holds the ambience and the effect buses |
| `audio/sound.ts` | What the game calls: unlocks audio on the first gesture, the on/off setting, frame updates, battle cues and interface cues |

The game (`game/app.ts`) passes the events it already drains each frame for the renderer to `Sound.battle()`, and calls `Sound.frame()` with the ship's speed, the Blood Moon's strength and whether the Locker is open.

## Data
- `CueName`, the battle sounds: `cannon`, `salt`, `tower`, `zap`, `catapult`, `barrel`, `mortar`, `hit`, `spiritHit`, `fireball`, `splash`, `thud`, `explosion`, `keepFalls`, `shipSinks`, `ghostWail`, `mine` and `bats`.
- `Cue { name, gain, pan }`, `Listener { x, z, rightX, rightZ }` and `SoundFrame { dt, speed, blood, underwater }`.
- `Effect`, the sounds not tied to a place: `click`, `turn`, `lit`, `solved`, `win`, `loss`, `coin`, `build`, `bell`, `order`, `heartbeat` and `bubble`.
- The setting is saved in `localStorage` under `ghostlight.sound` as `on` or `off`. Missing or unreadable means on.
- These numbers change nothing in play, so they live in `src/audio` rather than `balance.ts`:
  - `cues.ts`: `CUE_LIMIT` 7, `HALF_LOUDNESS_DISTANCE` 60 m, `MIN_GAIN` 0.05, `MAX_GAIN` 1.4, `MAX_PAN` 0.8, full pan at 40 m, and 10% louder for each extra event of a kind (at most four).
  - `synth.ts`: `MAX_VOICES` 48, a master volume of 0.55, and the muffle filter at 18,000 Hz open and 420 Hz under water.

## Rules

### Battle cues, each rendered frame
1. `cueOf` maps each event to one cue or none:

   | Event | Cue |
   |---|---|
   | A broadside or an escort's volley fires | `cannon` |
   | Salt Shot fires | `salt` |
   | A Cannon Tower fires; a support boat's grapeshot | `tower` |
   | A Spirit Lantern or a ghost ship fires; a Wraith Archer shoots | `zap` |
   | A Bone Catapult or the Harpoon Gun fires | `catapult` |
   | The Witchfire Barrel is thrown | `barrel` |
   | The Pumpkin Mortar or the Rocket Volley fires | `mortar` |
   | Witchfire or a pumpkin lands | `fireball` |
   | Salt Shot, a lantern bolt or a ghost bolt hits | `spiritHit` |
   | Any other shot hits; a troop's blow | `hit` |
   | A shot misses ashore (inside the island's radius); a living troop's arrow | `thud` |
   | A shot misses at sea; the landing party comes ashore | `splash` |
   | A structure other than the keep is destroyed; a powder store goes up; a support boat or escort sinks; a Powder Monkey's blast; the gate falls | `explosion` |
   | The keep is destroyed | `keepFalls` |
   | The player's ship sinks | `shipSinks` |
   | A ghost ship sinks | `ghostWail` |
   | A mine bursts | `mine` |
   | The Bat Swarm flies | `bats` |
   | Heals, fallen troops, kraken events and captain's powers | none |

2. Loudness is `max(MIN_GAIN, 1 / (1 + (d / 60 m)²))` for an event `d` metres from the listener. The Bat Swarm has no place, so it plays at the listener.
3. Pan is the event's offset along the camera's right vector divided by 40 m, clamped to ±1 and scaled to `MAX_PAN` (0.8).
4. Several events of the same kind in one frame become one cue with the loudest one's pan, 10% louder for each extra event up to four extra, and never above `MAX_GAIN`.
5. Cues are ranked critical, then notable (hits, spirit hits, fireballs and the Bat Swarm), then the rest, and by loudness within a rank; the first `CUE_LIMIT` (7) play. There are 5 critical cues, so they always fit.
6. The synth starts each cue 5 to 15 ms ahead, at a random offset. A voice cap in the synth (48 sources) protects slow machines: past it, new voices are skipped until some end.

### Ambience, each rendered frame
- The sea is two slow swells of brown noise, one in each ear. The rush of water along the hull plays at a level of 0.02 + 0.14 × the ship's share of top speed, and the wind at 0.03 + 0.05 × the Blood Moon's strength.
- The drone plays at 0.12 × the Blood Moon's strength. While the strength is above 0.5, a heartbeat plays at 0.8 × the strength, every 1.25 − 0.3 × strength seconds.
- While the Locker is open the muffle filter closes to 420 Hz, and a bubble rises every 0.25 to 1.15 s.
- Each level eases toward its target; a change of less than 1% is skipped.
- In battle the speed is the ship's (0 once it sinks), the strength is 1 in a siege and 0 otherwise, and the muffle stays open.

### Interface sounds
| When | Effect |
|---|---|
| The player clicks any button in the game's overlay | `click` |
| A mirror turns in a Lantern Lines puzzle | `turn` |
| A totem lights; a ghost crew member is kept; a power is chosen | `lit` |
| The puzzle is solved | `solved` |
| A result card shows a win or a loss (a neutral card is silent) | `win`, a rising phrase, or `loss`, a falling one |
| A build, upgrade, removal, refit, flagship or escort change, troop move or dismissal, or costume change succeeds | `build`, two knocks |
| Tribute arrives; gold is cleansed; crew or troops are hired; a ship is bought; a bounty is claimed; a drifter's loot is taken; a treat is given | `coin` |
| The ghost fleet is summoned or sets sail for Last Light; a flare goes up; a fog ambush springs | `bell` |
| A captain's order is done | `order` |

### Unlocking and the setting
1. `Sound` listens for the first `pointerdown` or `keydown`. Only then, and only if sound is on, does it create the `AudioContext` (or `webkitAudioContext`) and the `Synth`. If neither exists, or creating one fails, sound is marked unavailable and stays silent.
2. `apply()` runs audio only while sound is on and the tab is visible. It sets the master volume to full or 0, and resumes or suspends the context. It runs on each gesture while sound is on, on every toggle and on every `visibilitychange`.
3. Cues and effects play only while sound is on and the context is running.
4. `toggle()` flips the setting, saves it, and then unlocks (on) or applies (off).

## Signal chain
Effects and ambience feed a low-pass "muffle" filter (open at 18,000 Hz, or closed to about 420 Hz in the Locker), then a master gain, a compressor and the speakers. Ghostly sounds, bells, chimes and bubbles also feed a reverb made from a generated 2.6 s impulse response. Noise comes from two generated buffers: white noise for effects, the rush of water and the wind, and brown noise with matched ends (so the loop never clicks) for the sea.

## Server and client
- There is no server part.
- `game/app.ts` makes one `Sound`. In battle it passes each frame's events with the listener at the ship, the camera's right from `renderer.screenRight()`, and the island's radius. It calls `frame()` every rendered frame, at sea and in battle.
- The HUD's sound button reads "Sound: On" or "Sound: Off" (titled "Turn sound on or off (M)"). The button and M both toggle, with a toast: "Sound on. Press M to turn it off." or "Sound off. Press M to turn it on."
- `window.__ghostlight.sound()` returns `{ enabled, state, cues }` for the smoke test. `state` is the audio context's state, `waiting` before the first gesture, or `unavailable`.

## Error handling
| Case | What the player sees or hears |
|---|---|
| The browser has no Web Audio | Silence, with no error; the game plays on |
| Creating the audio context fails | Silence; a console warning "Sound is unavailable:", not shown in the game |
| Before the first click or key press | Silence; nothing is created yet |
| The browser refuses storage | The on/off choice lasts for this visit only |
| The browser refuses to resume or suspend audio | The error is ignored; the next gesture or toggle tries again |
| More than 48 voices at once | New voices are skipped until some end |
| More than 7 kinds of cue in one frame | The least important are dropped; critical cues never are |

## Replays
Sound never changes a battle. `src/audio` imports only types from `src/sim`, and it reads the events the battle runner has already produced. Its random numbers (noise, timing and bubbles) come from `Math.random` in the audio layer, outside the simulation, so the server's replay never meets them.

## Correctness Properties

**Property 1: Cues are well formed.** *For any* battle events and listener, every cue has a finite gain in [`MIN_GAIN`, `MAX_GAIN`] and a pan in [−`MAX_PAN`, `MAX_PAN`], no cue name appears twice, and there are at most `CUE_LIMIT` cues.
**Validates: Requirements 1.1, 1.4**

**Property 2: Nearer is never quieter.** *For any* two distances, the nearer one is at least as loud, and no distance is silent.
**Validates: Requirement 1.2**

**Property 3: Sounds come from their side.** *For any* listener and event, the pan has the sign of the event's offset along the listener's right, and the mirror image of the event pans the other way by the same amount.
**Validates: Requirement 1.3**

**Property 4: News is never dropped.** *For any* battle events, every critical cue among them is in the plan.
**Validates: Requirement 1.5**

## Testing strategy
- `src/audio/cues.test.ts`: fast-check generates battle events: shots fired and landed of ten kinds (ball, salt, tower, lantern, stone, bolt, barrel, fire, mine and pumpkin), structures destroyed (the four defenses and the keep), the player's or a ghost ship sinking, mines, powder blasts and the Bat Swarm. Positions run from −400 to 400 m, listeners face any way, and island radii run from 0 to 120 m.
  - Property 1: 200 runs of up to 80 events. It also checks that every kind of cue the events make is planned unless the frame is full.
  - Property 2: 200 runs of two distances from 0 to 5,000 m, as numbers and as a mine placed at that distance.
  - Property 3: 200 runs of offsets up to ±300 m, mirrored across the listener's forward line, and the same offset as a ghost ship sinking.
  - Property 4: 200 runs of up to 120 events.
  - Example tests: a broadside beside the ship is full loudness and centred; three ghosts sinking in one frame make one wail at 1.2; a miss splashes 80 m out from a 50 m island and thuds 20 m in.
- Troop, grapeshot, kraken and power events, harpoon and rocket shots, and boats sinking are not generated. Their mapping is a fixed lookup in `cueOf`.
- The synth and the ambience have no unit tests; the smoke test checks that audio runs and that battles start cues.
- Smoke test: no audio starts before the first key press, and pressing W starts it; a fort battle starts cues; M turns sound off and the HUD says "Sound: Off"; the HUD button turns it back on.
