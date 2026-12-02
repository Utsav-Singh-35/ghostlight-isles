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
| 0:00–0:10 | Title screen: the lighthouse blooming over the water, the ship, clouds crossing the moon | "The dead sail at night. Keep your lanterns lit. This is Ghostlight Isles, a 3D pirate game that runs in a browser tab." |
| 0:10–0:20 | Click **Set sail**. Point at the Captain's orders card and the "Guest: sign up to keep this captain" line | "There's nothing to install. You play as a guest at once, sign up when you want to keep your captain, and the orders card tells you what to try next." |
| 0:20–0:40 | Sail through the fog toward Coffin Rock; a fog bank with faint green lights ahead; press **F**: the flare lights the sea and the ghost-lights blaze | "Fog hides danger. Green lights in a fog bank mean ghosts wait inside, and a flare shows you which fog to sail round. Warm light is the living, green is the dead, and the labels say it in words too." |
| 0:40–1:00 | At Coffin Rock press **1**; circle firing Q and E; press **L** and the party rows ashore; a tower falls, long moon shadows across the fort; the result card | "To take an island you break its fort before dawn: broadsides from the ship, and a landing party that storms the gate. The further you sail, the harder the forts. The server replays every battle before the island is yours." |
| 1:00–1:12 | Press **Tab**: the Captain tab, put on black sails and a skull figurehead; the camera shows the ship in costume | "Back at Last Light you build towers, recruit a crew and dress your ship. Costumes are looks only, unlocked by playing." |
| 1:12–1:42 | Press **Summon the Blood Moon**: the sky turns red, the bell tolls, the bargain card appears. Pick **The Drowned King's Plunder**. The siege: sail at a faint ghost until your lantern lights it, Salt Shot, it wails and sinks | "Every eight minutes the Blood Moon rises for every player at once, and you choose a bargain: double loot for double danger, faster towers for gold, or safety now and a curse later. Ghosts hide in the fog until your lantern finds them, and only Salt Shot hits them at full strength." |
| 1:42–1:58 | **Fight the kraken**: tentacles rise beside the towers and curl over them; press **X**: the Black Spot marks one; it's cut | "Sometimes the kraken rises instead. Its tentacles squeeze your towers, and your captain's power, here the Black Spot, doubles the damage one of them takes." |
| 1:58–2:12 | Press **R**, raid a captain by username; a broadside; the result card with stars; then **L** for the log, the bounties and the leaderboard | "You can raid real players while they're offline. You fight a saved copy of their island, and the server replays your battle before it pays any loot, so results can't be faked." |
| 2:12–2:20 | A sunk ship waking in Davy Jones' Locker: teal, blurred, bubbles, the Ferryman's offer | "Sink, and you wake in Davy Jones' Locker. Solve the escape in ninety seconds, or pay the Ferryman." |
| 2:20–2:47 | Kiro: the `.kiro/specs` folder; a property in `cinematic-look`; `npm run check:specs` passing; the commit gate blocking a commit; the push gate running the smoke test | "I built it with Kiro, spec first. Twenty-two specs and a hundred and twenty-three numbered properties, each one a property-based test. Even the colour grade is tested, so the film look can never turn a ghost the wrong colour. Nine hooks run the tests, keep secrets out of chat and the repo, and play the game in Chrome before every push." |
| 2:47–2:55 | The live URL and the repo over the sailing view | "Ghostlight Isles. Play it free at ghostlight-isles.netlify.app. Built for Kiroween 2026." |

About 370 words of voice-over, which fits 2:45 at a brisk, calm pace. If a take runs long, shorten the raid scene first, then the costume shot.

## Shots to capture separately
- A Davy Jones' Locker shot (2:12). The quickest way: raid the strongest rival from the raid list with a new captain and sit under its guns until the ship sinks.
- A close-up of a ghost sinking with its wail, for the siege scene.
- The kraken from `?scenario=practice-kraken`: wait about 12 seconds for three tentacles to rise.
- Bats crossing the moon: sail with the moon ahead (heading roughly south-west) and zoom out a little.
- For the Kiro scene: `npm run check:specs` in a terminal, and a commit blocked by the commit gate (stage a file containing `JWT_SECRET=` followed by a long random string, and try to commit it).
