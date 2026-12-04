# Build plan

Deadline: **Fri Dec 4, 2:00 PM PT = Sat Dec 5, 3:30 AM IST** (PT is UTC-8 in December, IST is UTC+5:30). Our target is to submit by **Fri Dec 4, 10:00 PM IST**, and features stop at **3:00 PM IST** so the video, the write-ups and the submission get seven hours.

## Features, in build order
Each feature gets its own spec in `.kiro/specs/`, passes its tests and the smoke test, and then gets one commit. Tick a box when the feature is committed.

- [x] **F1 Sailing** (spec `sailing`): 3D night sea, sky, fog, islands, a ship with two crew, sailing and steering, chase camera, HUD, intro screen, Low/High graphics. Fri Nov 27.
- [x] **F2 Combat core** (spec `combat`): deterministic battle simulation (cannons, towers, damage, sinking) with property tests, and the 3D battle view. Sat Nov 28.
- [x] **F3 Capturing islands** (spec `island-capture`): fort battles and the Lantern Lines puzzle. Sun Nov 29. Changed Nov 27 at the player's request: captures are battles only, forts get harder over five levels with bigger islands, island ghosts and a dawn clock, and the puzzle is kept for the Locker escape.
- [x] **F4 Accounts and saving** (spec `persistence`): guest login and saved progress, served by a Netlify Function with Netlify Blobs, or offline in the browser. Sun Nov 29.
- [x] **F5 Base building** (spec `base-building`): place and upgrade defenses on the home island, resources and storage. Mon Nov 30.
- [x] **F6 Raids** (spec `raids`): raid saved islands, server replay check in a Netlify Function, raid reports, protection timer, leaderboard. Tue Dec 1.
- [x] **F7 Ghost fleet** (spec `ghost-fleet`): the Blood Moon clock, ghost raids on the weakest island, cursed gold, Salt Shot and Spirit Lanterns. Tue Dec 1.
- [x] **F8 Davy Jones' Locker** (spec `davy-jones-locker`): sinking, the seabed escape puzzle, the Ferryman, ghost crew. Wed Dec 2.
- [x] **F9 Polish** (specs `sound`, `captains-orders`): sound made in code, the Captain's orders tutorial, a balance pass, bug fixes. Playtests with real people are still to do. Wed Dec 2 to Thu Dec 3.
- [ ] **Submission**: README, blog post, social post, video, Devpost write-up. Thu Dec 3 to Fri Dec 4. README done; the other texts are drafted in `Documents/` and wait for the live URL and the video.

## Checkpoints
| When (IST) | Check | If it fails |
|---|---|---|
| Fri Nov 27, night | The live URL shows the ship sailing at 60 fps on the laptop | Fix performance before adding features |
| **Sat Nov 28, night** | The 3D battle view works | Switch the renderer to 2D. The simulation stays the same |
| Tue Dec 1, 12:00 noon | Raids work end to end | Drop the server replay check to a simple sanity check, keep raids |
| Tue Dec 1, before 11:30 PM | Free Kiro credits requested (closes Wed Dec 2, 1:30 AM IST) | |
| Thu Dec 3, night | Everything playable, bugs only from here | Cut features from the list below |

## Cut list (cut from the top first)
1. Possession, Trick or Treat, Mary Celeste drifters, Kiro Crew app
2. Davy Jones' Locker (a sunk ship just respawns at home)
3. Bat Swarm and Jack-o'-lantern Mines
4. Bone Catapult
5. The Lantern Lines puzzle (capture by fort battle only)

Never cut: the Blood Moon, the ghost fleet, raids, the two-threat defense. They are what makes the game different.

## Commit rules
- One commit per working feature, after `npm test`, `npm run typecheck`, `npm run build`, `npm run smoke` and `npm run check:assets` pass.
- Commit messages say what the player can now do, for example "Add 3D night sea with a sailing ship".
- Push to `origin main` after each commit. Netlify redeploys the live URL from `main`.

## Dec 4: the owner's last list (the owner said go at 1:20 AM IST: do all of it, and set up the guest demo and the owner's account for the video)
Asked on Dec 4 at 1 AM IST. Each item gets its spec first, then code, tests, one commit and a push. Estimates are hours of work: 13.5 hours of them, and about 13.75 hours from 1:15 AM to the 3 PM IST feature freeze, so if anything runs late the coin and chests in D5 go first.

### Before the freeze
- [x] **D1 Fixes** (2 h)
  - The captain can no longer walk through buildings on Last Light (lighthouse, barracks, dock, defenses, walls); the same check in battles. The owner's screenshot (Dec 3, 23:05) shows him inside the barracks roof.
  - The Blood Moon lasts 6 minutes instead of 3 (`BLOOD_MOON` in `balance.ts`), shared and summoned.
  - Two to three times as many defenders on the three demo islands (the owner found too few enemies in guest raids).
- [x] **D2 Click a building to move it** (1 h): in the base view, a click on a defense on Last Light picks it up; it follows the pointer with its range ring, and a click on a clear spot puts it down (free, through the `/base/move` route the base panel's "Move (free)" button already uses). Esc or a click on the same building puts it back. A drag still pans the view. The lighthouse, barracks and dock stay where they are.
- [x] **D3 UI overhaul** (3.5 h): self-hosted OFL fonts (a display face for titles, a plain sans for text), one type scale, the same panels, buttons and key caps everywhere, a cleaner HUD layout, and the bottom-right corner kept clear of the Netlify badge.
- [x] **D4 Battle minimap, top right** (1.5 h): the island, walls and towers, every ship and boat, troops of both sides as dots (shapes as well as colours), live counts for each side, and arrows at the edge for enemies coming from off the map. The weapons stayed in the right column, under the map, where they fit. Shown in fort battles, raids and sieges.
- [ ] **D5 Models** (5.5 h)
  - [x] Castle walls, towers and a gate round Last Light's keep from vinish.dev (CC BY 4.0), textures replaced by flat colours so they match the low-poly look and stay under 300 KB. This also covers the earlier "castle walls on the demo base" item.
  - [x] The coin as the gold symbol in the HUD (D3's coin chip) and as loot: gold coins burst from each tower, vault and keep broken in a fort battle or a raid (combat Requirement 7). Built in code, because the owner's coin files have no licence.
  - [ ] New ships for the sloop, brig and galleon, and the ghost fleet. Not done before the freeze: the owner's ship files have no licence, and swapping the code-built ships for Kenney's would have to redo the sails, costumes, ghost looks and damage that hang off them.
  - [x] Pumpkins (Dec 4, the owner's request after the freeze line): jack-o'-lanterns on Last Light, pumpkin patches on the forts' beaches, and Cannon Towers that fire jack-o'-lanterns, looks only (spec `pumpkins`).
  - [ ] Chests for fort treasure. Forts already show a code-built chest with gold spilling out, and the owner's chest files have no licence.
  - Ships, coin and chests come from the owner's files if their licences allow it, else from Kenney's Pirate Kit and Watercraft Kit (CC0).

- [x] **Accounts for the video**: `scripts/demo-account.mjs <username> [--write]` gives a registered account the demo base, fleet and crew, keeping its login, reports, infamy and captured islands, after a backup. The owner runs it; new guests get the demo base by themselves.

### If the freeze moves to about 7 PM IST
- [ ] **D6 Day after each Blood Moon** (4 h): 3 minutes of daylight after every Blood Moon, shared or summoned (cycle: Blood Moon 6 min, Day 3 min, night 5 min). By day the ghost fleet doesn't sail, fog-bank ambushes don't come, the fog thins, and the sun lights the sea and Last Light. Recovery: half of the troops lost defending Last Light in that Blood Moon come back at dawn, and the Tavern hires at half price until dusk. Battles keep their night look, so their visuals and replays don't change.

### After the freeze, or after the hackathon
- Escorts that follow behind, attack on K, and carry marines (sloop 2, brig 4, galleon 6).
- The Ghost Captain boss on forts of level 2 and up.
- Captain attacks: an Attack button on the captain card and a Shift spin attack.
- The ten rivals rebuilt as bigger bases, and a script the owner runs to upgrade their own account.
- Captured islands keep the troops left on them (in blue); their ships and gold become yours; half the coin from real players' islands.
- Barren islands to settle: build there, train troops, and the island becomes yours.

### Not used, and why
- The Kingdom Hearts 2 Jack Sparrow model: ripped from a game ("Model ripped by Roxas358"), of a Disney Pirates of the Caribbean character. The content rules forbid both.
- `Pirate.rar` (a realistic UE4 pirate character, 631 MB): its marketplace licence doesn't allow sharing the files from a public repo and site, its textures clash with the low-poly look, and one skinned mesh per troop would break the 150 draw-call budget.
- The CGTrader pirate island pack and Sketchfab models: CGTrader's licence has the same problem, and Sketchfab downloads need a login. Kenney's CC0 Pirate Kit covers the same docks, huts, palisades and props.
- `castle-with-keep.glb` (69 MB): the vinish.dev viewer's export with 13 large textures. The original files from the same page are 91 KB to 1.7 MB.

### Hosting
The "Powered by Netlify" badge comes from Netlify (new public projects on the Free plan since Aug 19, 2026), not from our code. Turn it off at Project configuration > General > Powered by Netlify badge. If the plan locks that setting, move to Vercel: one function that wraps the same handler, the repo imported on vercel.com, and the three environment variables set there.
