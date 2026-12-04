# Demo video script (target 2:45, hard limit 3:00)

Judges may stop at 3:00, so the game is on screen within the first five seconds and the whole loop is shown by 2:20. Record on the laptop the game was built on (Intel Iris Xe), in Chrome at 1920×1080 on the **High** setting, with the game's own sound. Use no music you didn't make; the game's sea, bells and wails are enough.

## Before recording
- Deploy first and record the live URL, so the video shows what judges will open.
- Open the game once in a fresh browser profile, so the Captain's orders start at 1 of 7 and the title screen shows Sign up and Log in.
- Use `?calm` so the shared Blood Moon and fog ambushes don't start in the middle of another scene. "Summon the Blood Moon" and "Fight the kraken" still work.
- For retakes, `?skipIntro` skips the title screen, and `?scenario=practice-kraken` or `?scenario=practice-ambush` opens those fights straight away. Taking Coffin Rock takes about 40 seconds of real play; record all of it and cut to the best 20 seconds.
- Keep the mouse still unless a shot needs it. Hide the bookmarks bar; use full screen (F11).

## Script
| Time | On screen | Voice-over |
|---|---|---|
| 0:00–0:07 | Title screen: the lighthouse blooming over the water, the ship, clouds crossing the moon | "The dead sail at night. Keep your lanterns lit. This is Ghostlight Isles, a 3D pirate strategy game built with Kiro." |
| 0:07–0:15 | Click **Set sail**; the ship gets under way | "It's for players who like base-building but won't install a game to try one. It runs in a browser tab, you're a guest captain in one click, and raids are fair because the server replays every battle." |
| 0:14–0:30 | Sail through the fog toward Coffin Rock; a fog bank with faint green lights ahead; press **F**: the flare lights the sea and the ghost-lights blaze | "Fog hides danger. Green lights in a fog bank mean ghosts wait inside; a flare shows you which fog to sail round. Warm light is the living, green is the dead." |
| 0:30–0:58 | At Coffin Rock press **1**. The map at the top right; a Cannon Tower's pumpkin arcs at you; circle firing Q and E; a tower falls and its gold bursts out; press **L** and the party rows ashore; the result card | "To take an island you break its fort before dawn. The map shows both sides live, but never a ghost the fog hides. Its towers fire pumpkins, and every tower you break spills its gold. The server replays the battle before the island is yours." |
| 0:58–1:12 | Press **Tab** on the demo base: the castle round the lighthouse, lit with jack-o'-lanterns; click a Cannon Tower, move it, click to set it down | "At home, Last Light grows into a castle lit by jack-o'-lanterns. Click any tower to move it: raids fight your layout exactly as you built it." |
| 1:12–1:38 | Press **Summon the Blood Moon**: the sky turns red, the bell tolls, the bargain card appears. Pick **The Drowned King's Plunder**. The siege: sail at a faint ghost until your lantern lights it, Salt Shot, it wails and sinks | "Every fourteen minutes the Blood Moon rises for six, for every player at once, and you choose a bargain: double loot for double danger, faster towers for gold, or safety now and a curse later. Ghosts hide in the fog until your lantern finds them." |
| 1:38–1:50 | **Fight the kraken**: tentacles rise beside the towers and curl over them; press **X**: the Black Spot marks one; it's cut | "Sometimes the kraken rises instead, and squeezes your towers until you cut it down." |
| 1:50–2:00 | Press **R**, raid a captain by username; a broadside; the result card with stars | "Raid real players while they're offline. The server checks the replay before it pays any loot, so a result can't be faked." |
| 2:00–2:06 | A sunk ship waking in Davy Jones' Locker: teal, blurred, bubbles, the Ferryman's offer | "Sink, and you wake in Davy Jones' Locker." |
| 2:06–2:46 | Kiro: `.kiro/specs/pumpkins/requirements.md`, then Property 1 in its `design.md`; the property test failing with its counterexample (see below); the commit gate blocking a commit; the push gate playing the game in Chrome; the Kiro chat calling `balance_value` on `BLOOD_MOON.periodSeconds` (840) from the `ghostlight-dev` MCP server | "I built it with Kiro, spec first: twenty-nine specs, one per system, and a hundred and eighty numbered properties, each one a property-based test. Here I move the pumpkins onto the captain's path, and the test finds the exact case and fails. Fifteen hooks run the checks for me. This commit is blocked because it holds a secret, and before every push the game plays itself in Chrome: a hundred and forty-nine checks, down to the draw-call budget. For the final checks I wrote two small MCP servers, so Kiro can look up any balance number or screenshot the build." |
| 2:46–2:55 | The live URL and the repo over the sailing view | "Ghostlight Isles. Play it free at ghostlight-isles.netlify.app. Built for Kiroween 2026." |

About 360 words of voice-over, which is about 2:35 at a calm 140 words a minute and leaves room for pauses. If a take runs long, shorten the kraken first, then the raid, then drop the MCP sentence. Keep the Kiro scene whole: it is what sets this entry apart.
## Shots to capture separately
- A Davy Jones' Locker shot (2:00). The quickest way: raid the strongest rival from the raid list with a new captain and sit under its guns until the ship sinks.
- A close-up of a ghost sinking with its wail, for the siege scene.
- The kraken from `?scenario=practice-kraken`: wait about 12 seconds for three tentacles to rise.
- The MCP clip: in the Kiro chat, ask "What is the Blood Moon's period in balance.ts?" and film the `balance_value` call returning 840. Check that no `.env` value or connection string is on screen.
- Bats crossing the moon: sail with the moon ahead (heading roughly south-west) and zoom out a little.
- For the Kiro scene: `npm run check:specs` in a terminal, and a commit blocked by the commit gate (stage a file containing `JWT_SECRET=` followed by a long random string, and try to commit it; then unstage and delete it).
- The property test catching a mistake: in `src/render/pumpkins.ts` set `ringRadius: 5`, run `npx vitest run src/render/pumpkins.test.ts` and film "Property 1: Pumpkins stay out of the way" failing with its counterexample, then set it back to `3.75` and run it again to show it pass. Don't commit the change.
- The battle map, a pumpkin shot and a loot burst: they all happen in the Coffin Rock battle; record the whole fight and cut.
