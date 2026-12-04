# Ghostlight Isles

A 3D pirate game that runs in the browser. Sail a fog-covered sea at night, capture haunted islands, build defenses on your home island, raid other captains' islands while they're away, and keep your lighthouse lit when the ghost fleet sails under the Blood Moon.

Built solo with [Kiro](https://kiro.dev) for [Kiroween 2026](https://kiroween.devpost.com/), in the **Costume Contest** category.

![Sailing at night toward a haunted island](Documents/screenshots/02-sailing.png)

**Play:** https://ghostlight-isles.netlify.app/ (deployed from `main` on Netlify). Nothing to install; a guest captain is created on your first visit.

**The demo base is for guest accounts only.** So you can see everything in a few minutes, every new guest starts with a built-up Last Light (level 3, all its land, 16 towers and 5 mines), a galleon with two escorts, and three big demo islands to raid at the top of the raid list. Captains who sign up start from the beginning, and demo guests never raid, or get raided by, signed-up captains ([guest-demo spec](.kiro/specs/guest-demo)). A private window gives you a new demo guest.

## Try it in two minutes

1. Press **Set sail**. The **Captain's orders** card under your name tells you the next thing to try and ticks itself off as you go.
2. Sail at the green-lit island ahead, **Coffin Rock**, a level-1 fort. Press **1**, then circle it firing **Q** and **E** until its ghost light falls (about 40 seconds). Or sail close and press **J**: your captain rows ashore, and you fight on foot with **W A S D** and **Space**. The fort is yours once it falls, and it pays tribute.
3. Press **Summon the Blood Moon**. The night turns red, a bell tolls, and the ghost fleet comes for Last Light. Salt Shot is loaded for you: sail close to light the ghosts with your lantern, then sink them with **Q** and **E**.
4. Press **R** at sea and raid one of the demo islands at the top of the list (Bess Harrow is the biggest), then **L** to read the Captain's Log and the leaderboard.

Short on time? The title screen also has **Try a fort battle**, **Fight the kraken** and **Summon the Blood Moon**.

| | |
|---|---|
| ![Attacking a haunted fort](Documents/screenshots/04-fort-battle.png) | ![The Blood Moon](Documents/screenshots/13-blood-moon.png) |
| ![The ghost fleet besieges Last Light](Documents/screenshots/14-siege.png) | ![Davy Jones' Locker](Documents/screenshots/15-davy-jones-locker.png) |
| ![A guest's demo base: Last Light at level 3 with all its land](Documents/screenshots/25-demo-base.png) | ![Raiding Bess Harrow, the biggest demo island](Documents/screenshots/26-demo-raid.png) |

## Kiro at a glance
Built solo with Kiro, spec first. More in [How Kiro is used](#how-kiro-is-used) and [Documents/how-i-used-kiro.md](Documents/how-i-used-kiro.md).

| What | Where |
|---|---|
| **29 specs**, one per game system, each written before its code | [`.kiro/specs/`](.kiro/specs) |
| **178 correctness properties**, each a fast-check property test with the same number and name (296 tests in all) | next to the code as `*.test.ts`; `npm run check:specs` fails if one has no test |
| **15 hooks** on 7 triggers, including a commit gate and a push gate that refuse broken work | [`.kiro/hooks/`](.kiro/hooks) |
| **9 steering files**: the architecture rules, the performance budget and the game's numbers | [`.kiro/steering/`](.kiro/steering) |
| **A 147-check browser smoke test** that plays the real build in Chrome and fails above 150 draw calls | [`scripts/smoke.mjs`](scripts/smoke.mjs) |
| **What the checks caught**, feature by feature | [Documents/kiro-usage-log.md](Documents/kiro-usage-log.md) |

## What's in the game

- **Sailing:** a night sea with smooth wave lighting, ripples that catch the moon and lanterns, a reflected sky, whitecaps, surf along every coastline, fog and lantern light; 14 islands generated from a seed; three sail settings, steering with momentum and solid shores.
- **Accounts:** play as a guest at once, with the demo base. **Sign up** (title screen, the top-right button or the line under your name) picks a unique username and password and starts your own captain from the beginning (a guest from before the demo keeps everything); **Log in** brings a saved captain back on any device. Every captain is saved in MongoDB; passwords are salted PBKDF2 hashes and logins are signed tokens.
- **Raiding real players:** search any captain by username, see how tough their island is (1 to 5 stars) before you sail, and raid back whoever raided you from your log. New captains try every weapon in their first three battles.
- **Fleet:** own up to four ships (sloop, brig or galleon), choose your flagship and sail two escorts beside it that fight on their own. Fit a Harpoon Gun and a Rocket Volley alongside the cannons, mortar, Witchfire and bats.
- **Your captain:** a pirate captain with a tricorn, a cutlass, a hook and a parrot stands at your wheel. Press **J** by one of your islands to row him ashore and walk it. In a battle, J sends him over the side to fight on foot (**W A S D** to walk, **Space** to swing the cutlass) while the ship waits unmanned; J at the water's edge rows him back. If the ship sinks he takes the jolly boat for the beach, and the raid goes on until the whole attacking side is beaten.
- **Islands with their own coastlines:** every haunted island grows from its seed into a lumpy, lobed, long or twin island (a second hill joined by a sandy causeway, treated as one island). Ships run aground on the real coast, troops walk it, and the server replays battles on it.
- **Grow Last Light, and build where you like:** buy four headlands and Lantern Islet (with its causeway) to widen your island, each adding tower spots. Choose **Place** in the base panel and click a spot: a ring shows how far the defense reaches, red where it can't go. **Move** is free. Raiders and the ghost fleet fight your island exactly as you built it.
- **Crew and landing parties:** recruit Buccaneers, Shieldbearers, Lantern Archers, Powder Monkeys, Anchor Brutes, Surgeons and Deckhands at the Tavern, and post each aboard or ashore. In battle, press L near the shore to row the party in: they fight the fort's skeletons and wraiths behind its walls, and a Powder Monkey can blow the gate. Support gunboats clear the beach with grapeshot, and in a siege your garrison fights ghost boarders.
- **Capturing islands:** break a haunted island's fort from your ship before dawn. Forts come in five levels, built from their seed as wooden stockades, ruins, curtain walls or star forts around a ghost spire, a broken lighthouse or a skull tower. Click a fort's name for its report. The reward adds gold for every gun silenced, for time left before dawn, for island ghosts sunk and for treasure vaults cracked; powder stores blow up the towers beside them. Captured islands pay gold every minute.
- **Forts get harder the further you sail:** five fort levels, set by distance from Last Light. Harder islands are bigger, with taller walls, more and stronger towers, mines, a bigger keep and ghost ships that rise from the island to hunt you. A new ship takes the level-1 forts; level 5 needs a fully refitted ship.
- **Base building on Last Light:** Cannon Towers, Spirit Lanterns (they reveal ghosts), Bone Catapults and Jack-o'-lantern Mines, three levels each, placed wherever you click on Last Light, plus home upgrades for more spots and storage. The shipwright refits your hull, cannons, Salt Shot, Witchfire barrels, the Bat Swarm and the Pumpkin Mortar.
- **Raids (asynchronous multiplayer):** attack a saved copy of another captain's island while they're away. The server replays your battle from its seed and your inputs and pays loot only for what really happened. Raided islands get 4 hours of protection and a report. Ten rival captains keep the sea busy from the first minute, and a leaderboard ranks everyone by infamy.
- **The Blood Moon and the ghost fleet:** every 14 minutes the moon turns red for 6 minutes, for every player at once, and the fleet sails for your island. Its size grows with the cursed gold you hoard and the strength of your home.
- **Blood Moon bargains:** when the fleet is sighted, strike one bargain: double loot but ghosts hit twice as hard, faster towers for a tenth of your gold, or let the fleet pass and start your next attack with a cursed hull.
- **Fog banks and flares:** six fog banks drift round the sea; some hide a ghost ambush that rises when you sail deep in. Faint green ghost-lights warn you up close, and a flare (F) lights 260 m of sea for 8 seconds so you can scout a way round.
- **Mary Celeste drifters:** abandoned ships drift through the fog with their captain's last log entry. Board one for loot, a treasure map, or a ghost crew that never left.
- **Buried treasure:** torn maps from drifters, forts, raids and trick-or-treaters read as riddles (a bearing, a torn island name, a shore). Find the glowing X, dig, and sink the chest's ghost guardians.
- **The kraken:** on a shared clock a kraken rises off Last Light. Its tentacles break the surface one at a time, curl over your towers and squeeze them down. Cut them all before the lighthouse falls.
- **Trick or Treat:** rival captains drop anchor at Last Light with a demand. A treat buys peace and sometimes a map; refuse, and beat their haunted crew's trick for half as much again.
- **Captain's powers (X):** pick one at Last Light. Dead Man's Call raises your fallen troops as ghosts, the Will-o'-Wisp makes every enemy gun aim at a false light, and the Black Spot doubles the damage a target takes.
- **Ship costumes:** sails (black, patched, skull and bones, bat-wing, kraken ink), figureheads (skull, raven, jack-o'-lantern, drowned maiden, kraken), hull paint and lantern colour, unlocked by playing. Looks only, never stats.
- **Daily bounties:** three tasks a day in the Captain's Log, each paid once.
- **Cursed gold:** ghost loot spends like gold but draws bigger fleets until the chapel cleanses it.
- **Davy Jones' Locker:** when your ship sinks you wake on the seabed. Solve a timed Lantern Lines escape or pay the Ferryman in ectoplasm. One crew member drowns and returns as a ghost, stronger for three battles.
- **A cinematic night (High setting):** lanterns, ghost lights and the moon bloom; the picture is graded like a night film (cool moonlit shadows, warm lanterns, crimson under the Blood Moon) with a vignette and fine grain; the moon casts long soft shadows, except from the dead: ghosts cast none. Clouds drift across a moon with dark seas and a faint halo, stars fade behind them, bats cross its face and circle haunted forts, and mist lies on the water. Low keeps the plain look for slower laptops.
- **Sound made in code:** the sea, wind, cannons, ghostly wails, the fleet's bell and the Blood Moon's heartbeat, all synthesized with Web Audio. No audio files.
- **Offline play:** with no server, the same rules run in your browser and save on your device.

## How the spooky design does a job

- **Fog hides, lanterns reveal.** Ghosts stay faint, and your guns can't aim at them until your stern lantern, a Spirit Lantern or the Bat Swarm lights them, so a lantern is a weapon.
- **Danger shows from afar.** Harder forts stand on bigger islands with taller walls and more green braziers, and every label says the fort's level in words.
- **The grade can't break the colour code.** The cinematic grade's maths has a copy in TypeScript, and property tests prove lanterns stay amber, ghosts stay green and the two stay at least 90 degrees of hue apart at every brightness, with or without the Blood Moon.
- **The dead cast no shadow.** Living ships, towers and crews throw long moon shadows; ghost ships and ghost troops throw none.
- **Warm means living, green means dead.** Living ships and towers glow lantern orange (`#FFB347`); ghosts glow spectral green (`#5CFFB0`). Color is never the only cue: ghosts are see-through, shimmer, trail wisps and have their own silhouette, and labels say "haunted" or "yours" in words.
- **The Blood Moon is a warning.** Sky, sea and fog turn red, the fog thickens, a ship's bell tolls and a heartbeat starts. You know the fleet is coming without reading anything.
- **Sound is a second channel.** Every sinking, explosion and mine is always heard, even in the busiest moment of a battle, and sounds pan toward where they happened.
- **The Locker sounds and looks underwater.** The picture tints teal and blurs, bubbles rise and every sound is muffled, which makes the stakes of sinking clear.
- **Plain words in the interface.** Buttons say what they do ("Summon the Blood Moon", "Pay the Ferryman 30 ectoplasm"), and tips explain each threat as it appears.

## Controls

Ghostlight Isles is made for a laptop or desktop with a keyboard. On a phone, a tablet or a window narrower than 700 px, a card says so first; **Continue anyway** closes it.

In battle, every weapon on the right can also be clicked: a click fires it once, exactly as its key does.

| Key | At sea | In battle |
|---|---|---|
| W / S | Raise or lower the sails | Same |
| A / D | Steer | Same |
| Q / E | | Fire the port or starboard broadside |
| R | Open the raid list | Switch between cannonballs and Salt Shot |
| F | Fire a flare: lights the fog and shows which banks hide ghosts | Throw a Witchfire barrel (once the shipwright fits one) |
| X | | Use your captain's power |
| B | | Release the Bat Swarm (once the shipwright fits it) |
| G | | Fire the Pumpkin Mortar (once the shipwright fits it) |
| L | | Land your party when you're near the shore (or click the Land button) |
| H / V | | Fire the Harpoon Gun / the Rocket Volley (once fitted) |
| C | | Watch the fight ashore, or follow your ship again |
| T | | Lock your guns on the next target; click a health bar to lock that one |
| Click an island's name | Read its fort report | |
| 1 | Island actions (attack the fort, open your base), board a drifter | |
| 2 | Dig at a treasure map's X | |
| Tab | Open or close your base | |
| L | Captain's Log and leaderboard | |
| M | Sound on or off | Same |
| Esc | Close panels | |
| Mouse drag / scroll | Look around / zoom | Same |

URL options: `?seed=any-text` for a different archipelago (for exploring; progress only counts in the standard sea), `?quality=low` for Low graphics, `?skipIntro` to skip the title screen, `?scenario=practice-fort`, `practice-siege`, `practice-kraken` or `practice-ambush` for a practice battle, `?offline` to play without the server, and `?calm` to stop automatic Blood Moon sieges (for recording).

## Run it locally

You need Node.js 22 or newer.

```bash
npm install
npm run dev        # http://localhost:5173, with the game server at /api
```

| Command | What it does |
|---|---|
| `npm test` | All tests, including the property-based tests |
| `npm run typecheck` | TypeScript type check |
| `npm run build` | Type check, then a production build into `dist/` |
| `npm run smoke` | Opens the build in your installed Chrome or Edge, plays through every feature, checks the performance budget and saves screenshots |
| `npm run check:assets` | Checks that every third-party asset is credited with an allowed license |

**Deploy:** on Netlify choose *Add new site → Import an existing project*, pick this repository and deploy. `netlify.toml` sets the build, and the game server (`netlify/functions/api.mts`) stores captains in MongoDB. Before deploying, set `MONGODB_URI`, `MONGODB_DB` (`ghostlight`) and `JWT_SECRET` (at least 32 random characters) in the site's environment variables, and allow `0.0.0.0/0` under Network Access in Atlas. Without them the game still runs, saving on each player's device. For local development, copy `.env.example` to `.env`.

## How it's built

[![The same rules run in the browser and on the server: the pure simulation drives the game and is replayed by the server rules on Netlify before anything is saved to MongoDB](Documents/screenshots/architecture.png)](Documents/architecture.html)

- **TypeScript, Three.js and Vite**, with no game engine. Every texture and sound is made in code, and every model but two: the captain is Quaternius's CC0 Pirate Captain, packed from 651 KB to 298 KB by `scripts/pack-model.mjs` (core glTF and KHR_mesh_quantization, which three.js reads with no decoder), and Last Light's castle is built from three of vinish.dev's CC BY 4.0 castle pieces, recoloured flat by `scripts/bake-castle.mjs` and merged into one mesh. Both are credited in `Documents/credits.md`.
- **A deterministic simulation** in `src/sim/`: pure functions, a fixed 30 ticks per second and seeded randomness only. A battle is fully decided by its seed, the defender's layout and the attacker's inputs, which is what lets the server replay it.
- **One server, three places.** The game server's rules in `src/server/` use only web standards, so the same handler runs as a Netlify Function, inside Vite's dev and preview servers, and in the browser when offline.
- **The client is never trusted.** The server replays every fort battle, raid and siege, checks every puzzle answer, and charges every cost itself.
- **The renderer and the sound only read the simulation.** Waves, bobbing, wakes, glows and every sound come from the simulation's state and events.
- **Performance budget:** 60 fps on Intel Iris Xe integrated graphics at 1280×720, 68 to 141 draw calls across the smoke test's scenes (the busiest is the demo base; budget 150) and at most 4 point lights (budget 4). The smoke test fails the build if the budget is broken.

## How Kiro is used

Everything Kiro uses lives in [`.kiro/`](.kiro), and a running log of what each feature caught is in [Documents/kiro-usage-log.md](Documents/kiro-usage-log.md).

- **Specs:** [twenty-nine specs](.kiro/specs), one per game system, each written before its code: EARS requirements, a design with numbered correctness properties (178 in all), and tasks.
- **Property-based tests:** every correctness property is a fast-check test with the same number and name. They found a floating-point bug in the wave phases, and they keep the server and the rules from drifting apart. Example and balance tests from the same specs found forts whose keeps were out of reach, twice.
- **Steering:** product, tech and structure rules always load; simulation, rendering and testing conventions load only for matching files; the game design loads automatically for gameplay work, so balance numbers are always at hand.
- **Hooks:** fifteen, on seven triggers: a session brief; a guard that keeps secrets out of chat; a commit gate (no staged secrets or `.env`, and tests, types, specs, asset credits and integration must pass); a push gate (the build and the browser smoke test must pass); simulation tests after every rules change; design-doc sync when a number changes; a look-and-budget check for rendering changes; spec-before-code for new modules; a credit check for new assets; three "wire it in" hooks for new troop types, defense types and server features, adapted from the Kiroween 2025 Grand Prize winner; two hooks that log what shell commands write; and a finish line that sends type, spec, integration and rules-test failures back before the agent may stop. `npm run check:hooks` tests the hooks themselves.
- **A browser smoke test driven by the specs' tasks** plays every feature in real Chrome. It caught problems no unit test could: a glowing beam that swallowed puzzle clicks, and the Locker covering its own escape puzzle.

## Project documents

The idea brief, game design, build plan, submission checklist, Kiro usage log and credits are in [Documents/](Documents).

## License

[MIT](LICENSE). Third-party credits are in [Documents/credits.md](Documents/credits.md).
