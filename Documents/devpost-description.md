# Devpost project page: draft

Paste each section into the matching Devpost field. Replace the **[fill in]** items before submitting.

**Project name:** Ghostlight Isles

**Tagline (under 200 characters):** A 3D pirate game in your browser: capture haunted islands, build a base, raid other captains, and keep your lighthouse lit when the ghost fleet sails under the Blood Moon.

**Category:** Costume Contest

**Links**
- Play: **https://ghostlight-isles.netlify.app/**
- Code: https://github.com/Utsav-Singh-35/ghostlight-isles
- Video: **[fill in: YouTube URL]**

**Built with:** typescript, three.js, webgl2, vite, web-audio-api, web-crypto, netlify, netlify-functions, mongodb, vitest, fast-check, playwright, kiro

---

## Inspiration

I love base-building strategy games and pirate stories, but most of them need an install and an account before you can play. I wanted one that opens in a browser tab, gives you a ship in seconds, and uses Halloween for more than decoration. Folklore says that on Samhain the wall between the living and the dead grows thin. In Ghostlight Isles it never closed: every night the dead sail out of the fog, and only islands that keep their lanterns lit survive.

## What it does
**Who it's for:** players who like base-building strategy and pirate games but don't want an install, an account or a gaming PC. It opens in a browser tab on an ordinary laptop, and a guest is sailing within seconds. It is made for a laptop or desktop with a keyboard: a phone or tablet gets a short warning saying so, and in battle every weapon can be clicked as well as keyed.

**The problem it solves:** in most asynchronous multiplayer games the player's own browser reports how a raid went, so results can be faked. Ghostlight Isles trusts no client. The server replays every raid, capture and siege from its seed, the defender's saved layout and the attacker's recorded inputs, and pays only what the replay shows. The repo is MIT-licensed, so it is also a worked example of a deterministic, server-checked game built spec first with property tests.

You start with one small ship, two crew and one lit island, Last Light. Every other island is haunted.
- **Play the captain.** He stands at your wheel with his tricorn, cutlass and parrot. Row him ashore with J to walk your islands, or to lead the fight on foot in a raid: the ship waits unmanned, and if she sinks he swims for the beach and fights on. A raid ends only when the whole attacking side is beaten.
- **Islands with real coastlines.** Each haunted island has its own shape: headlands, coves, a long spine, or a twin joined by a sandy causeway. Ships ground on the coast you see, troops walk it, and the server replays battles on it.
- **Grow and lay out your home.** Buy headlands and an islet for Last Light, then place every tower, catapult, lantern and mine where you want it: a ring shows its reach before you pay. Raids and sieges fight your layout exactly as built.
- **A castle and pumpkins for your home.** From home level 2 a castle rises round Last Light's lighthouse, and jack-o'-lanterns light its gate, courtyard and walls. Click any defense on the island to pick it up and move it.
- **See the whole fight.** A map at the top right of every battle shows the island, both sides' ships and troops and live counts for each side, with arrows for ghost ships closing from beyond it.
- **Loot you can see.** Gold coins burst from every tower, vault and keep you break, and Cannon Towers fire glowing jack-o'-lanterns.
- **Sail** a foggy night sea in 3D. Island labels say in words whether an island is yours or haunted, how hard its fort is and how far away it is.
- **Capture islands** by breaking their forts before dawn: five fort levels, harder the further you sail, with walls, towers, mines, treasure vaults, powder stores and ghost ships that rise to hunt you. Land a party of Buccaneers, Shieldbearers, Archers, Powder Monkeys, Brutes and Surgeons to fight the fort's skeletons behind its walls.
- **Build your base and your fleet:** towers, Spirit Lanterns, catapults and Jack-o'-lantern Mines on Last Light; sloops, brigs and galleons with escorts that fight beside you; cannons, Salt Shot, Witchfire, a Bat Swarm, a Pumpkin Mortar, a Harpoon Gun and Rocket Volleys.
- **Raid real captains** by username while they're away. You fight a saved copy of their island, and the server replays the battle from its seed and your inputs before paying any loot. Raided captains can raid back from their log.
- **Survive the Blood Moon.** Every 14 minutes the moon turns red for 6 minutes, for every player at once and a ghost fleet sails for your island. Strike a bargain first: double loot for double danger, faster towers for a tenth of your gold, or let the fleet pass and curse your next attack.
- **Scout the fog.** Fog banks drift across the sea and some hide a ghost ambush. Faint green ghost-lights warn you up close, and a flare lights 260 m of sea so you can steer round them.
- **Board the Mary Celeste.** Abandoned ships drift with their captain's last log entry. Board one for loot, a torn treasure map, or a ghost crew that never left.
- **Dig up buried treasure.** Maps read as riddles: a bearing, an island's torn name, a shore. Find the glowing X, dig, and sink the chest's ghost guardians.
- **Fight the kraken.** On a shared clock it rises off Last Light, and its tentacles curl over your towers and squeeze them down.
- **Trick or treat.** Rival captains call with a demand. Pay for peace (and sometimes a map), or refuse and beat their haunted crew's trick.
- **Use a captain's power:** raise your fallen troops as ghosts, light a Will-o'-Wisp that every enemy gun aims at, or put the Black Spot on a target.
- **Dress your ship:** black or bat-wing sails, skull, raven, jack-o'-lantern or kraken figureheads, hull paint and lantern colours, unlocked by playing. Looks only, never stats.
- **Escape Davy Jones' Locker.** When your ship sinks you wake on the seabed: solve a timed Lantern Lines escape or pay the Ferryman. One crew member drowns and comes back as a ghost, stronger for three battles.
- **Daily bounties** and a leaderboard by infamy keep captains coming back.

Play as a guest at once. **The demo base is for guest accounts only:** every new guest starts with a built-up Last Light (level 3, all its land, 16 towers and 5 mines), a galleon with two escorts, and three big demo islands to raid, so you can see everything in a few minutes. **Sign up** to start your own captain from the beginning and keep it on any device; demo guests and signed-up captains never raid each other. A **Captain's orders** card walks new players through it, and judges can press **Summon the Blood Moon** or **Fight the kraken** at any time.
### How the spooky design does a job

- Fog hides ghosts, and your guns can't aim at them until a lantern lights them, so light is a weapon. Fog banks hide ambushes, and a flare is how you scout them.
- The cinematic grade (High setting) is tested so it can't break the colour code: lanterns stay amber and ghosts green at every brightness, and the dead cast no shadow.
- Only one event asks for your attention at a time, the most urgent first: the ghost fleet, then the kraken, then a caller.
- The battle map never shows a ghost ship the fog hides, but its count includes it, so the map can't undo the fog and still warns you something is out there.
- A Cannon Tower's pumpkin is small and tumbles; the Pumpkin Mortar's is big and burns, so you can tell whose fire is whose at a glance.
- The six jack-o'-lanterns round your lighthouse are a clock: they light one by one as the next Blood Moon nears, and all burn while it is up. A witch's cauldron in the barracks yard fills with ectoplasm as your store does. The captain bar and the base panel still give the exact numbers.
- Living things glow lantern orange; the dead glow spectral green. Color is never the only cue: ghosts are see-through, shimmer, trail wisps and have their own silhouette.
- When the Blood Moon rises, the sky, sea and fog turn red, a ship's bell tolls and a heartbeat starts, so you know the fleet is coming before you read anything.
- Every sound is made in code, and the important ones (a ship sinking, a tower falling, a ghost's wail) always play and pan toward where they happened.
- In Davy Jones' Locker the picture turns teal and blurs, bubbles rise and every sound is muffled.

## How I built it

- **A cinematic night on High:** bloom, a film grade with vignette and grain, soft moon shadows, drifting clouds over a detailed moon, bats and sea mist, all within the 150-draw-call budget. Low keeps the plain look.
- **TypeScript, Three.js and Vite**, with no game engine. Every texture and sound is made in code, and every model but two. The captain is Quaternius's CC0 Pirate Captain, which a small script of mine packed from 651 KB to 298 KB with core glTF quantization, so three.js loads it with no decoder. Last Light's castle is built from three of vinish.dev's CC BY 4.0 castle pieces, recoloured flat and merged into one mesh.
- **A deterministic simulation:** pure functions at 30 ticks per second with seeded randomness, so a battle is fully decided by its seed, the defender's layout and the attacker's inputs. The renderer and the sound only read it.
- **One server in three places:** the game's server rules use only web standards, so the same code runs as a Netlify Function with MongoDB, inside Vite's dev server, and in the browser when offline.
- **Kiro, spec first:** 29 specs written before their code, 177 numbered correctness properties, each one a fast-check property test, hooks that run tests on every rules change and block bad commits, and steering that holds the architecture rules, the performance budget and the game's numbers. More in the "How I used Kiro" section.

## Challenges I ran into

- **Keeps out of reach.** A test of a scripted captain attacking the first fort showed it could sink every tower but never the keep: broadsides didn't reach an island's centre from its shore. Later, a balance report showed the same on big islands for a captain sailing a little off the shore. Both times the fix came with a stronger property, so a balance change can't make forts untakeable again.
- **Trusting nobody.** The client is untrusted, so every capture, raid and siege is replayed on the server, puzzles are checked there, and every cost is charged there. Making the simulation deterministic enough for that took discipline: no `Math.random`, no clock, no DOM in the rules, enforced by a test.
- **Bugs only a browser shows.** The puzzle's glowing beam swallowed clicks, and the Locker's full-screen layer covered its own escape puzzle. A smoke test that plays the real build in Chrome found both.
- **Staying fast on a laptop.** The target was 60 fps on integrated graphics. The smoke test's scenes draw 68 to 141 draw calls (budget 150) with at most 4 point lights (budget 4), and the test fails if that budget is broken. All of an island's pumpkins are one mesh, the castle is one mesh and the loot coins are one instanced mesh, so each costs a single draw call (the castle one more for its shadow).

## Accomplishments that I'm proud of

- A complete loop (sail, capture, build, raid, survive, sink, escape) that a new player can try in two minutes.
- Fair asynchronous multiplayer with no way to fake a result.
- A spooky look and sound that carry real information.
- Sound with no audio files at all.

## What I learned

Writing rules down as numbered properties before the code made the work faster, not slower: each failing test pointed at one sentence in a spec, and the fix was either the code or that sentence. Hooks that run the checks automatically meant I never had to remember to.

## What's next for Ghostlight Isles

Playtests with real players first. After that: live ship-to-ship battles, clans and chat, Possession of enemy towers, the Flying Dutchman, and bargaining with ghost captains.

## Prior work

None. Everything in the repo was written during the hackathon, apart from open-source libraries.
