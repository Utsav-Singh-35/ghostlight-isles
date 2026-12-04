<div align="center">

<img src="Documents/brand/logo.png" alt="Ghostlight Isles" width="260" />

### A 3D pirate strategy game that runs in a browser tab

**The dead sail at night. Keep your lanterns lit.**

Built with **[Kiro](https://kiro.dev)** for **[Kiroween 2026](https://kiroween.devpost.com/)**, in the **Costume Contest** category

<p>
<a href="https://ghostlight-isles.netlify.app/"><img src="https://img.shields.io/badge/Play%20now-ghostlight--isles.netlify.app-FFB347?style=for-the-badge" alt="Play now" /></a>
<img src="https://img.shields.io/badge/Kiroween%202026-Costume%20Contest-5CFFB0?style=for-the-badge" alt="Kiroween 2026, Costume Contest" />
</p>
<p>
<img src="https://img.shields.io/badge/Built%20with-Kiro-9046FF?style=flat-square" alt="Built with Kiro" />
<img src="https://img.shields.io/badge/specs-29-0E2230?style=flat-square" alt="29 specs" />
<img src="https://img.shields.io/badge/correctness%20properties-180-0E2230?style=flat-square" alt="180 correctness properties" />
<img src="https://img.shields.io/badge/tests-302%20passing-2E7D4F?style=flat-square" alt="302 tests passing" />
<img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript strict" />
<img src="https://img.shields.io/badge/Three.js-WebGL%202-000000?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js" />
<img src="https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
<img src="https://img.shields.io/badge/Netlify-Functions-00C7B7?style=flat-square&logo=netlify&logoColor=white" alt="Netlify Functions" />
<img src="https://img.shields.io/badge/MongoDB-Atlas-47A248?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB Atlas" />
<img src="https://img.shields.io/badge/license-MIT-lightgrey?style=flat-square" alt="MIT license" />
</p>

[**Play in two minutes**](#-play-in-two-minutes) · [**How it plays**](#-how-it-plays) · [**See it in action**](#-see-it-in-action) · [**Spooky design that does a job**](#-spooky-design-that-does-a-job) · [**Built with Kiro**](#-built-with-kiro) · [**Architecture**](#-architecture) · [**Team**](#-meet-the-developers) · [**For developers**](#-for-developers)

<br />

<img src="Documents/screenshots/01-intro.png" alt="The title screen: the lighthouse glowing over a night sea" width="100%" />

</div>

---

## 🎮 Play in two minutes

Open **https://ghostlight-isles.netlify.app/** on a laptop or desktop. Nothing to install, and no sign-up: a guest captain is created on your first visit.

1. Press **Set sail**. The **Captain's orders** card under your name tells you the next thing to try and ticks itself off as you go.
2. Sail at the green-lit island ahead, **Coffin Rock**, a level-1 fort. Press **1**, then circle it firing **Q** and **E** until its ghost light falls (about 40 seconds). Or sail close and press **J**: your captain rows ashore and fights on foot with **W A S D** and **Space**.
3. Press **Summon the Blood Moon**. The night turns red, a bell tolls and the ghost fleet comes for Last Light. Sail close to light the ghosts with your lantern, then sink them with **Q** and **E**.
4. Press **R** at sea and raid one of the demo islands at the top of the list (Bess Harrow is the biggest), then **L** to read the Captain's Log and the leaderboard.

Short on time? The title screen also has **Try a fort battle**, **Fight the kraken** and **Summon the Blood Moon**.

> **The demo base is for guest accounts only.** Every new guest starts with a built-up Last Light (level 3, all its land, 16 towers and 5 mines), a galleon with two escorts, and three big demo islands to raid. Captains who sign up start from the beginning, and demo guests never raid, or get raided by, signed-up captains ([guest-demo spec](.kiro/specs/guest-demo)). A private window gives you a new demo guest.

## 🧩 The problem

<table>
<tr>
<td width="33%" valign="top">

### 🎭 Raids that can be faked
In most browser raid games, your own browser reports how the raid went. Anyone who edits that report can claim a win and loot they never earned.

</td>
<td width="33%" valign="top">

### 💾 Too much before the fun
Strategy games ask for an install, an account and a gaming PC before you fight a single battle.

</td>
<td width="33%" valign="top">

### 🌫️ Spooky looks that get in the way
Halloween themes pile on darkness and fog that hide exactly what the player needs to see.

</td>
</tr>
</table>

## 💡 The solution

**Ghostlight Isles** is a pirate base-building game where:

- ⚖️ **the server decides every battle.** It picks the seed, keeps the setup, and replays your inputs before it pays any loot. Your browser never reports a result.
- ⚡ **you play in seconds,** in a browser tab on an ordinary laptop, as a guest, with a demo base ready to show the whole game.
- 🏮 **every spooky effect does a job.** Fog hides ghosts, your lantern reveals them, and the Blood Moon warns you the fleet is coming.

---

## 🔄 How it plays

```mermaid
flowchart LR
    A["⛵ 1. Set sail<br/>a guest captain at once"] --> B["🏰 2. Take a fort<br/>break it before dawn"]
    B --> C["🏝️ 3. Build Last Light<br/>towers where you click"]
    C --> D["⚔️ 4. Raid captains<br/>a saved copy of their island"]
    D --> E["🌕 5. Survive the Blood Moon<br/>the ghost fleet sails"]
    E --> B
    E -. "your ship sinks" .-> F["🫧 Davy Jones' Locker<br/>escape, or pay the Ferryman"]
    F -.-> A

    classDef lantern fill:#0E2230,stroke:#FFB347,stroke-width:2px,color:#FFE6C0;
    classDef ghost fill:#0B2A22,stroke:#5CFFB0,stroke-width:2px,color:#CFFFE8;
    classDef blood fill:#3A0A12,stroke:#C8102E,stroke-width:2px,color:#FFD6DC;
    class A,C,D lantern;
    class B,F ghost;
    class E blood;
```

| | Step | What happens |
|:-:|---|---|
| ⛵ | **1. Set sail** | A night sea with fog banks, drifting wrecks and 14 islands grown from a seed. Three sail settings, steering with momentum, and solid shores. |
| 🏰 | **2. Take a fort** | Break a haunted fort before dawn with broadsides, Witchfire, bats, a mortar, a harpoon and rockets, or land your crew and your captain to fight on foot. Five fort levels, harder the further you sail. Captured islands pay gold every minute. |
| 🏝️ | **3. Build Last Light** | Place Cannon Towers (they fire pumpkins), Spirit Lanterns, Bone Catapults and Jack-o'-lantern Mines wherever you click. Buy headlands to widen the island, and refit your ship at the shipwright. |
| ⚔️ | **4. Raid captains** | Search any captain by username, see their island's strength in stars, and attack a saved copy of it while they're away. Raided islands get 4 hours of protection and a report. |
| 🌕 | **5. Survive the Blood Moon** | Every 14 minutes the moon turns red for 6, for every player at once. Strike a bargain, then defend Last Light against the ghost fleet. Hoarded cursed gold draws bigger fleets. |
| 🫧 | **If you sink** | You wake in Davy Jones' Locker. Solve the Lantern Lines escape or pay the Ferryman in ectoplasm. One crew member drowns and comes back as a ghost. |

### ⚖️ How a raid stays fair

The browser plays the battle; the server decides what it was worth.

```mermaid
sequenceDiagram
    autonumber
    actor Captain
    participant Game as Browser
    participant Server as Game server
    participant DB as MongoDB

    Captain->>Game: Raid Bess Harrow
    Game->>Server: Start a raid
    Server->>DB: Load the defender's island
    Note over Server: Server picks the seed<br/>and keeps the battle setup
    Server-->>Game: A ticket: seed and setup
    Captain->>Game: Steer, fire, land the crew
    Note over Game: The same rules run here,<br/>30 ticks a second
    Game->>Server: Finish: the inputs only
    Note over Server: Replays the battle from<br/>its own setup and your inputs
    Server->>DB: Pay the loot its replay found,<br/>protect the defender, write both logs
    Server-->>Game: Stars, loot, the report
```

The same replay checks every fort battle and every Blood Moon siege, and the server charges every cost itself. A battle is fully decided by its seed, the defender's layout and the attacker's inputs, because the rules in `src/sim/` are pure and deterministic: a fixed 30 ticks per second and seeded randomness only.

---

## 📸 See it in action

<table>
<tr>
<td width="50%" valign="top">

**⛵ Sail a fog-covered sea**<br/>
<sub>Smooth wave lighting, a moon road and surf along every coastline.</sub>
<img src="Documents/screenshots/02-sailing.png" alt="Sailing at night toward a haunted island" width="100%" />

</td>
<td width="50%" valign="top">

**🏰 Break a haunted fort before dawn**<br/>
<sub>The map at the top right shows both sides live.</sub>
<img src="Documents/screenshots/04-fort-battle.png" alt="Attacking a haunted fort" width="100%" />

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🗡️ Fight on foot as your captain**<br/>
<sub>J rows him ashore; W A S D and Space to fight.</sub>
<img src="Documents/screenshots/22-captain-ashore.png" alt="The captain ashore at a fort" width="100%" />

</td>
<td width="50%" valign="top">

**🏴‍☠️ Your crew and the dead**<br/>
<sub>Living crews wear your colour; the dead glow green and see-through.</sub>
<img src="Documents/screenshots/18-crew-lineup.png" alt="The crew and the ghost troops" width="100%" />

</td>
</tr>
<tr>
<td width="50%" valign="top">

**🏝️ Build Last Light where you click**<br/>
<sub>A ring shows each defense's reach, red where it can't go.</sub>
<img src="Documents/screenshots/24-place-defense.png" alt="Placing a defense on Last Light" width="100%" />

</td>
<td width="50%" valign="top">

**🎃 A guest's demo base**<br/>
<sub>Level 3, all its land, 16 towers and 5 mines.</sub>
<img src="Documents/screenshots/25-demo-base.png" alt="A guest's demo base" width="100%" />

</td>
</tr>
</table>

### 🌕 When the Blood Moon rises

Sky, sea and fog turn red, a bell tolls, and the ghost fleet sails for your castle.

<table>
<tr>
<td width="50%" valign="top"><img src="Documents/screenshots/13-blood-moon.png" alt="The Blood Moon" width="100%" /></td>
<td width="50%" valign="top"><img src="Documents/screenshots/28-siege-castle.png" alt="The ghost fleet besieges Last Light's castle" width="100%" /></td>
</tr>
</table>

### 🐙 More of the sea

<table>
<tr>
<td align="center" width="25%"><img src="Documents/screenshots/19-kraken.png" alt="The kraken" width="100%" /><br/><sub>The kraken squeezes your towers</sub></td>
<td align="center" width="25%"><img src="Documents/screenshots/20-ambush.png" alt="A fog-bank ambush" width="100%" /><br/><sub>A ghost ambush in a fog bank</sub></td>
<td align="center" width="25%"><img src="Documents/screenshots/26-demo-raid.png" alt="Raiding a demo island" width="100%" /><br/><sub>Raiding Bess Harrow</sub></td>
<td align="center" width="25%"><img src="Documents/screenshots/15-davy-jones-locker.png" alt="Davy Jones' Locker" width="100%" /><br/><sub>Davy Jones' Locker</sub></td>
</tr>
</table>

---

## 🏮 Spooky design that does a job

```mermaid
flowchart LR
    F["🌫️ Fog<br/>ghosts stay faint"] --> L{"🏮 Lit by your lantern,<br/>a Spirit Lantern<br/>or the bats?"}
    L -- no --> H["Your guns can't aim at it"]
    L -- yes --> S["👻 Revealed: shimmer, wisps,<br/>its own silhouette"]
    S --> K["💥 Your guns can fire"]

    classDef lantern fill:#0E2230,stroke:#FFB347,stroke-width:2px,color:#FFE6C0;
    classDef ghost fill:#0B2A22,stroke:#5CFFB0,stroke-width:2px,color:#CFFFE8;
    class F,H ghost;
    class L,K lantern;
    class S ghost;
```

| | |
|---|---|
| 🏮 **A lantern is a weapon** | Ghosts stay faint and your guns can't aim at them until your stern lantern, a Spirit Lantern or the Bat Swarm lights them. |
| 🎨 **Warm means living, green means dead** | Living ships and towers glow lantern orange (`#FFB347`); ghosts glow spectral green (`#5CFFB0`). Colour is never the only cue: ghosts are see-through, shimmer, trail wisps and have their own silhouette, and labels say "haunted" or "yours" in words. |
| 🧪 **The grade can't break the colour code** | The cinematic grade's maths has a copy in TypeScript, and property tests prove lanterns stay amber, ghosts stay green and the two stay at least 90 degrees of hue apart at every brightness, with or without the Blood Moon. |
| 🌕 **The Blood Moon is a warning** | Sky, sea and fog turn red, the fog thickens, a bell tolls and a heartbeat starts. You know the fleet is coming without reading anything. |
| 🏰 **Danger shows from afar** | Harder forts stand on bigger islands with taller walls and more green braziers, and every label says the fort's level in words. |
| 👤 **The dead cast no shadow** | Living ships, towers and crews throw long moon shadows; ghost ships and ghost troops throw none. |
| 🔊 **Sound is a second channel** | Every sinking, explosion and mine is heard even in the busiest moment, and sounds pan toward where they happened. All of it is made in code with Web Audio. |
| 🫧 **The Locker feels underwater** | The picture tints teal and blurs, bubbles rise and every sound is muffled, so the cost of sinking is clear. |
| 🔤 **Plain words** | Buttons say what they do ("Summon the Blood Moon", "Pay the Ferryman 30 ectoplasm"), and tips explain each threat as it appears. |

---

## 🤖 Built with Kiro

Built with Kiro, spec first. Everything Kiro uses lives in [`.kiro/`](.kiro). The full story is in [Documents/how-i-used-kiro.md](Documents/how-i-used-kiro.md), and a log of what each check caught, feature by feature, is in [Documents/kiro-usage-log.md](Documents/kiro-usage-log.md).

```mermaid
flowchart LR
    R["📋 Requirements<br/>EARS"] --> D["📐 Design<br/>numbered properties"]
    D --> T["✅ Tasks"]
    T --> C["⌨️ Code"]
    C --> P["🧪 Property tests<br/>fast-check"]
    P --> G1{"🚪 Commit gate<br/>secrets · tests · types<br/>specs · credits"}
    G1 --> G2{"🚪 Push gate<br/>build + Chrome smoke test<br/>draw-call budget"}
    G2 --> N["🌐 Netlify"]
    C -. "save in src/sim" .-> H["🪝 Rules tests run"]
    C -. "agent stops" .-> FL["🪝 Finish line<br/>failures sent back"]

    classDef lantern fill:#0E2230,stroke:#FFB347,stroke-width:2px,color:#FFE6C0;
    classDef ghost fill:#0B2A22,stroke:#5CFFB0,stroke-width:2px,color:#CFFFE8;
    class R,D,T,C,N lantern;
    class P,G1,G2,H,FL ghost;
```

| What | Where |
|---|---|
| **29 specs**, one per game system, each written before its code: EARS requirements, a design with numbered correctness properties, and tasks | [`.kiro/specs/`](.kiro/specs) |
| **180 correctness properties**, each a fast-check property test with the same number and name (302 tests in all) | next to the code as `*.test.ts`; `npm run check:specs` fails if one has no test |
| **15 hooks** on 7 triggers, including a commit gate and a push gate that refuse broken work | [`.kiro/hooks/`](.kiro/hooks) |
| **9 steering files**: the architecture rules, the performance budget and the game's numbers | [`.kiro/steering/`](.kiro/steering) |
| **2 custom MCP servers**: the repo's specs, balance numbers and screenshots for the agent, and read-only live player stats from MongoDB | [`scripts/mcp/`](scripts/mcp), registered in [`.kiro/settings/mcp.json`](.kiro/settings/mcp.json) |
| **A 149-check browser smoke test** that plays the real build in Chrome and fails above 150 draw calls | [`scripts/smoke.mjs`](scripts/smoke.mjs) |

<details>
<summary><b>What the specs, tests and hooks do</b></summary>

- **Specs:** twenty-nine, one per game system, each written before its code.
- **Property-based tests:** every correctness property is a fast-check test with the same number and name. They found a floating-point bug in the wave phases, and they keep the server and the rules from drifting apart. Example and balance tests from the same specs found forts whose keeps were out of reach, twice.
- **Steering:** product, tech and structure rules always load; simulation, rendering and testing conventions load only for matching files; the game design loads automatically for gameplay work, so balance numbers are always at hand.
- **Hooks:** fifteen, on seven triggers: a session brief; a guard that keeps secrets out of chat; a commit gate (no staged secrets or `.env`, and tests, types, specs, asset credits and integration must pass); a push gate (the build and the browser smoke test must pass); simulation tests after every rules change; design-doc sync when a number changes; a look-and-budget check for rendering changes; spec-before-code for new modules; a credit check for new assets; three "wire it in" hooks for new troop types, defense types and server features, adapted from the Kiroween 2025 Grand Prize winner; two hooks that log what shell commands write; and a finish line that sends type, spec, integration and rules-test failures back before the agent may stop. `npm run check:hooks` tests the hooks themselves.
- **The browser smoke test** follows the specs' tasks and plays every feature in real Chrome. It caught problems no unit test could: a glowing beam that swallowed puzzle clicks, and the Locker covering its own escape puzzle.

</details>

---

## 🏗️ Architecture

[![The same rules run in the browser and on the server: the pure simulation drives the game and is replayed by the server rules on Netlify before anything is saved to MongoDB](Documents/screenshots/architecture.png)](Documents/architecture.html)

- **One set of rules, everywhere.** `src/sim/` is pure, deterministic TypeScript. The browser runs it to play; the server runs it to replay.
- **One server, three places.** The server's rules in `src/server/` use only web standards, so the same handler runs as a Netlify Function, inside Vite's dev and preview servers, and in the browser when offline.
- **The client is never trusted.** The server replays every fort battle, raid and siege, checks every puzzle answer and charges every cost itself.
- **The renderer and the sound only read the simulation.** Waves, bobbing, wakes, glows and every sound come from its state and events.

### Tech stack

| Area | Technology |
|---|---|
| **Game** | TypeScript (strict) and Three.js (WebGL 2), bundled by Vite. No game engine |
| **Rules** | A pure, deterministic simulation at 30 ticks per second with seeded randomness |
| **Server** | One Netlify Function on web standards (`Request`, `Response`, Web Crypto) |
| **Database** | MongoDB Atlas, through the `mongodb` driver, the server's only package |
| **Accounts** | Unique usernames, salted PBKDF2 password hashes and HS256 login tokens, all with Web Crypto |
| **Sound** | Synthesized in code with Web Audio. No audio files |
| **Art** | Built in code, apart from two credited models: Quaternius's CC0 Pirate Captain and three of vinish.dev's CC BY 4.0 castle pieces |
| **Tests** | Vitest and fast-check, plus a Chrome smoke test with Playwright |

### Performance budget

| | Budget | Measured |
|---|---|---|
| Frame rate | 60 fps on integrated graphics | Intel Iris Xe at 1280×720 |
| Draw calls | 150 a frame | 68 to 144 across the smoke test's scenes |
| Point lights | 4 a frame | 4 at most |
| Each model file | 300 KB | the captain, packed from 651 KB to 298 KB |

The smoke test fails the build if the budget is broken. **Low** graphics (`?quality=low`) turns off post-processing for slower laptops.

---

## ⌨️ Controls

Made for a laptop or desktop with a keyboard. On a phone, a tablet or a window narrower than 700 px, a card says so first; **Continue anyway** closes it. In battle, every weapon on the right can also be clicked: a click fires it once, exactly as its key does.

| Key | At sea | In battle |
|---|---|---|
| W / S | Raise or lower the sails | Same |
| A / D | Steer | Same |
| Q / E | | Fire the port or starboard broadside |
| R | Open the raid list | Switch between cannonballs and Salt Shot |
| F | Fire a flare: lights the fog and shows which banks hide ghosts | Throw a Witchfire barrel (once fitted) |
| X | | Use your captain's power |
| B / G | | Release the Bat Swarm / fire the Pumpkin Mortar (once fitted) |
| H / V | | Fire the Harpoon Gun / the Rocket Volley (once fitted) |
| L | Captain's Log and leaderboard | Land your party near the shore |
| C | | Watch the fight ashore, or follow your ship again |
| T | | Lock your guns on the next target; click a health bar to lock that one |
| J | Row your captain ashore by your islands | Send your captain over the side to fight on foot |
| 1 / 2 | Island actions, board a drifter / dig at a map's X | |
| Tab | Open or close your base | |
| M | Sound on or off | Same |
| Esc | Close panels | |
| Mouse drag / scroll | Look around / zoom | Same |

<details>
<summary><b>Everything in the game</b></summary>

- **Accounts:** play as a guest at once, with the demo base. **Sign up** picks a unique username and password and starts your own captain from the beginning; **Log in** brings a saved captain back on any device.
- **Fleet:** own up to four ships (sloop, brig or galleon), choose your flagship and sail two escorts that fight on their own. Fit a Harpoon Gun and a Rocket Volley alongside the cannons, mortar, Witchfire and bats.
- **Your captain:** a pirate captain with a tricorn, a cutlass, a hook and a parrot stands at your wheel. Row him ashore to walk your islands, or send him over the side to fight on foot. If the ship sinks he takes the jolly boat for the beach.
- **Islands with their own coastlines:** every haunted island grows from its seed into a lumpy, lobed, long or twin island. Ships run aground on the real coast, troops walk it, and the server replays battles on it.
- **Crew and landing parties:** recruit Buccaneers, Shieldbearers, Lantern Archers, Powder Monkeys, Anchor Brutes, Surgeons and Deckhands at the Tavern, and post each aboard or ashore. Press L near the shore to row the party in; a Powder Monkey can blow the gate. Support gunboats clear the beach with grapeshot.
- **Forts get harder the further you sail:** five levels, built from their seed as wooden stockades, ruins, curtain walls or star forts round a ghost spire, a broken lighthouse or a skull tower. Click a fort's name for its report.
- **Last Light's castle:** from home level 2 it stands in every siege as a real wall that troops walk round.
- **Blood Moon bargains:** double loot but ghosts hit twice as hard, faster towers for a tenth of your gold, or let the fleet pass and start your next attack with a cursed hull.
- **Fog banks and flares:** six fog banks drift round the sea; some hide a ghost ambush. A flare (F) lights 260 m of sea for 8 seconds.
- **Mary Celeste drifters:** abandoned ships drift through the fog with their captain's last log entry. Board one for loot, a treasure map, or a ghost crew that never left.
- **Buried treasure:** torn maps read as riddles. Find the glowing X, dig, and sink the chest's ghost guardians.
- **The kraken:** its tentacles rise one at a time, curl over your towers and squeeze them down.
- **Trick or Treat:** rival captains drop anchor with a demand. A treat buys peace; refuse, and beat their haunted crew's trick.
- **Captain's powers (X):** Dead Man's Call raises your fallen troops as ghosts, the Will-o'-Wisp makes every enemy gun aim at a false light, and the Black Spot doubles the damage a target takes.
- **Ship costumes and daily bounties:** sails, figureheads, hull paint and lantern colour unlocked by playing (looks only, never stats), and three paid tasks a day.
- **Cursed gold:** ghost loot spends like gold but draws bigger fleets until the chapel cleanses it.
- **A cinematic night (High):** bloom, a night-film grade, soft moon shadows, clouds, bats and sea mist. Low keeps the plain look.
- **Offline play:** with no server, the same rules run in your browser and save on your device.

URL options: `?seed=any-text` for a different archipelago, `?quality=low` for Low graphics, `?skipIntro` to skip the title screen, `?scenario=practice-fort`, `practice-siege`, `practice-kraken` or `practice-ambush` for a practice battle, `?offline` to play without the server, and `?calm` to stop automatic Blood Moon sieges (for recording).

</details>

---

## 👥 Meet the Developers

<div align="center">

### The team behind Ghostlight Isles

</div>

<table align="center">
<tr>
<td align="center" width="33%">
<h3>Utsav Singh</h3>
<p>
<a href="https://github.com/Utsav-Singh-35" target="_blank"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"/></a>
<a href="https://www.linkedin.com/in/utsavsingh35/" target="_blank"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>
<a href="https://utsavsingh35.vercel.app/" target="_blank"><img src="https://img.shields.io/badge/Portfolio-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Portfolio"/></a>
</p>
</td>
<td align="center" width="33%">
<h3>Om Singh</h3>
<p>
<a href="https://github.com/Jayom5797" target="_blank"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"/></a>
<a href="https://www.linkedin.com/in/5797omsingh/" target="_blank"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>
<a href="https://om07.vercel.app/" target="_blank"><img src="https://img.shields.io/badge/Portfolio-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Portfolio"/></a>
</p>
</td>
<td align="center" width="33%">
<h3>Vikas Tiwari</h3>
<p>
<a href="https://github.com/Cyberexe1" target="_blank"><img src="https://img.shields.io/badge/GitHub-181717?style=for-the-badge&logo=github&logoColor=white" alt="GitHub"/></a>
<a href="https://www.linkedin.com/in/1045-vikas-tiwari/" target="_blank"><img src="https://img.shields.io/badge/LinkedIn-0A66C2?style=for-the-badge&logo=linkedin&logoColor=white" alt="LinkedIn"/></a>
<a href="https://www.vikas-tiwari.in" target="_blank"><img src="https://img.shields.io/badge/Portfolio-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Portfolio"/></a>
</p>
</td>
</tr>
</table>

<div align="center"><sub>Utsav Singh built the game with Kiro through Dec 4, 2026. Om Singh and Vikas Tiwari build it with him from then on, on their own machines.</sub></div>

---

## 🛠️ For developers

<details>
<summary><b>Repository, build, run and deploy</b></summary>

### Repository

| Path | Contents |
|---|---|
| `.kiro/` | Kiro specs, hooks and steering |
| `src/sim/` | The game's rules: pure and deterministic, with tests beside the code |
| `src/render/` | The Three.js scene: ocean, sky, islands, ships, troops, camera. Reads the simulation only |
| `src/audio/` | Sound made in code with Web Audio |
| `src/game/` | The fixed-timestep loop, keyboard input and interpolation |
| `src/ui/` | The HUD, menus and buttons, in plain DOM |
| `src/server/` | The game server's rules, on web standards only |
| `src/net/` | The online or offline backend and the signed-in session |
| `src/storage/` | The MongoDB store, used only by the server |
| `netlify/functions/api.mts` | The Netlify Function that runs the server |
| `scripts/` | The smoke test, asset and spec checks, model packing, hook helpers |
| `Documents/` | Idea brief, game design, build plan, submission checklist, Kiro usage log, credits, screenshots |

### Run it locally

You need Node.js 22 or newer.

```bash
git clone https://github.com/Utsav-Singh-35/ghostlight-isles.git
cd ghostlight-isles
npm install
npm run dev        # http://localhost:5173, with the game server at /api
```

Without a database the game still runs, saving each player's captain on their own device. To save to MongoDB locally, copy `.env.example` to `.env` and fill in `MONGODB_URI`, `MONGODB_DB` and `JWT_SECRET`.

| Command | What it does |
|---|---|
| `npm test` | All tests, including the property-based tests |
| `npm run test:sim` | Simulation tests only |
| `npm run typecheck` | TypeScript type check |
| `npm run build` | Type check, then a production build into `dist/` |
| `npm run smoke` | Opens the build in your installed Chrome or Edge, plays through every feature, checks the performance budget and saves screenshots |
| `npm run check:specs` | Fails if any correctness property has no tagged test, or a document's counts are out of date |
| `npm run check:assets` | Checks that every third-party asset is credited with an allowed license |

### Deploy

On Netlify choose *Add new site → Import an existing project*, pick this repository and deploy. `netlify.toml` sets the build, and the game server (`netlify/functions/api.mts`) stores captains in MongoDB. Before deploying, set `MONGODB_URI`, `MONGODB_DB` (`ghostlight`) and `JWT_SECRET` (at least 32 random characters) in the site's environment variables, and allow `0.0.0.0/0` under Network Access in Atlas.

</details>

---

<div align="center">

<img src="Documents/brand/logo.png" alt="Ghostlight Isles" width="110" />
<br />

<sub>[MIT](LICENSE) licensed. Third-party credits are in [Documents/credits.md](Documents/credits.md). Project documents are in [Documents/](Documents).</sub>

</div>
