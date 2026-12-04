# How I used Kiro to build Ghostlight Isles

Draft for the Devpost "How I used Kiro" field. Facts come from `Documents/kiro-usage-log.md` and the repo. Lines marked **[check]** need your own answer before you paste this in.

---

I built Ghostlight Isles solo for Kiroween 2026: a 3D pirate base-building game in the browser with asynchronous raids, a ghost fleet and a server that replays every battle. I brought the idea and made the calls (3D over 2D, MongoDB accounts, asynchronous raids over live multiplayer). Kiro's agent wrote the specs, the code, the tests and the tooling, and checked its own work in a real browser.

The repo shows the result: 29 specs with 180 numbered correctness properties, 302 unit and property tests, a 149-check browser smoke test, and one commit per working feature.

## Kiro surfaces

I worked in the **Kiro IDE**, in chat with the agent, from the first brainstorm to the final README. **[check]** If you also used Kiro CLI, Web or Crew, say where and how it differed; otherwise keep this to the IDE.

## Spec-driven development

Every game system got a spec in `.kiro/specs/` before any of its code: sailing, combat, persistence, island capture, base building, raids, the ghost fleet, Davy Jones' Locker, sound and the tutorial. Each has requirements in EARS form, a design with numbered correctness properties, and a task list that ends in a browser smoke test.

The game needed this more than most projects. Raids are asynchronous: you attack a saved copy of another player's island, and the server replays your battle from its seed and your inputs before paying any loot. That only works if the rules are deterministic and written down exactly. A spec turned "the server replays raids" into checkable statements, such as "loot is bounded and conserved" and "a sunk ship can't capture, raid or fight a siege".

Compared with prompting feature by feature, specs changed three things:

- **The tests came first, in plain words.** Each property in a design became a fast-check test with the same number and name, so a failure points back to a sentence in the spec.
- **Requirements were revised on purpose.** When a test showed a rule was wrong, the spec changed with the code. Property 9 of the combat spec ("every keep is within reach") was added after an example test found forts whose keeps no ship could hit, and widened later when a balance report found the same problem on big islands.
- **Scope stayed honest.** Each spec says what is in and what is out, so features that weren't needed for judging stayed out.

## Property-based testing

fast-check runs every rule over hundreds of random inputs. Things it caught or guarded:

- **A floating-point bug in the waves** (sailing spec). `wavePhases` returned exactly 2π for t = 5e-324 s, because −5e-324 + 2π rounds to 2π. No hand-written example would try that time. The shrunk counterexample is now a regression test.
- **The server and the rules can't drift apart** (base-building Property 4). Random sequences of build, upgrade and remove commands go through the real request handler, and the saved profile must equal the pure rules applied in order, down to the refusal messages.
- **A shared clock with no server timer** (ghost-fleet Property 1). The Blood Moon is computed from the time alone, and the property checks it over 500 random times from 1970 to 2100.
- **Important sounds are never dropped** (sound Property 4). When a busy battle frame has more sounds than voices, sinkings, explosions and mines always play.

One lesson: calling `expect()` on every tick of thousands of simulated battles made a property take 12.7 s. Plain comparisons per tick and one `expect()` per run brought the battle suite to about 2.5 s.

## Agent hooks

Fifteen hooks in `.kiro/hooks/` automate the checks I would otherwise forget. They use seven of Kiro's triggers, and the command hooks have their own self-test (`npm run check:hooks`, 26 cases).

| Hook | Trigger | What it does |
|---|---|---|
| **Session brief** | `SessionStart` | The time left, the submission items still open, the spec and property counts, uncommitted work and the last commit. |
| **Keep secrets out of chat** | `UserPromptSubmit` | Blocks a message that contains a real-looking secret (a MongoDB URL with a password, OAuth secrets, cloud or Git tokens, private keys), and says where secrets go and how to rotate them. Added after I pasted live credentials into the chat early on. |
| **Commit gate** | `PreToolUse` (shell) | Blocks `git commit` if a `.env` file or a secret is staged, or if the tests, the type check, the spec check or the asset-credit check fail. On the first feature commit it caught every test failing from a lowercase `c:\` path, because Vitest loaded itself twice. |
| **Push gate** | `PreToolUse` (shell) | Blocks `git push` unless the production build works and the browser smoke test passes, so GitHub always holds a build a judge can play. |
| **Simulation tests on save** | `PostFileSave` (`src/sim/`) | Runs the simulation tests and asks the agent to read any shrunk counterexample, decide whether the code, the property or the requirement is wrong, and log it. |
| **Design doc in step with balance** | `PostFileSave` (`balance.ts`) | Asks the agent to update the design doc, README and Devpost text when a number changes. |
| **Look and budget check** | `PostFileSave` (`src/render`, `src/ui`) | Reminds the agent of the art direction and the 150-draw-call, 4-light budget, and to look at a screenshot (`npm run shots`) before committing. |
| **Spec before code** | `PostFileCreate` (`src/sim`, `src/server`) | Asks which spec covers a new module, and to write one first if none does. |
| **Asset credits** | `PostFileCreate` (`public/`) | Checks that every third-party asset is credited with an allowed license. |
| **Wire in a new troop type** | `PostFileSave` (`troops.ts`) | If a troop type was added, wires it into every place a troop belongs: names, stats, Tavern line, ghost list, body and weapon arm, sound, design doc and tests, then lists the files it changed. |
| **Wire in a new defense type** | `PostFileSave` (`layout.ts`) | The same for towers and mines: names, costs, stats, battle rules, layouts, placement, model, base-panel line and design doc. |
| **Wire in a new server feature** | `PostFileCreate` (`src/server/`) | Imports a new module's routes into the API, checks every field it reads, calls it from the client and tests it through the test server. |
| **Log shell writes** | `PreToolUse` and `PostToolUse` (shell) | Notes every watched file before a shell command and logs what the command wrote, because Kiro's file hooks don't see shell writes. |
| **Finish line** | `Stop` | When a turn ends with uncommitted work, runs the type check, the spec check, the integration check and, if the game rules changed, the simulation tests, and sends any failure back to the agent. It reads changes from git, so shell writes count. |

The commit and push gates only fire for real `git` commands, not for a commit message or a file that happens to contain the words. The spec check (`npm run check:specs`) is what keeps "180 properties, each one tested" true: it fails if any property in a design has no test tagged `Feature: <spec>, Property N`, or if the README states the wrong count. Its first run found two properties that never said which requirement they validated.
### What earlier winners did, and what I took from it
On Dec 3 I looked at what earlier Kiro hackathon winners put in `.kiro/`. Devpost's winner pages refuse scripted visits, so I could check only winners whose repos name their prize.
- [Kiro InteractionKit](https://github.com/Harpita-P/Kiro-InteractionKit), the Kiroween 2025 Grand Prize winner, has specs for its two apps, five steering files, an MCP config and three hooks. The three hooks do one job each for hand, face and head gestures: when a gesture file is saved, the agent wires the new gesture into every place it belongs (the package's imports, the tracker's state, the controller, the test demo, the README) and lists the files it changed.
- [BlueKai](https://github.com/kevinl95/BlueKai), an Influencer Judges' Choice winner, has specs for two features and no hooks.

What I took, and what I changed:
- Here, three kinds of piece get added in many files at once: troop types, defense types and server features. Each now has a "wire it in" hook like theirs, in Kiro's current hook format (theirs use the older `.kiro.hook` one).
- An agent can skip a step in a prompt, so the steps a script can check became `npm run check:integration`, which the commit gate and the Finish line run. Writing it found two files that named the four ghost types one by one. `battle.ts` used such a list to decide which shots hurt ghosts, so a fifth ghost type would have been treated as living. Both files now call `isGhostTroop()`, and the check fails on any new list like it.
- A Kiroween 2026 entrant [counted that their file hooks saw about 5% of the agent's writes](https://dev.to/edycutjong/my-kiro-hooks-saw-5-of-the-writes-here-is-how-i-found-out-3ife), because most writes went through the shell. The same held here: I edit many files through PowerShell, and changing `balance.ts` that way never woke the design-doc hook. The shell hooks now log what each command writes, and the Finish line reads changes from git, so shell writes get the same checks. When I tested the shell hooks, Kiro IDE showed none of their output to the agent, whether they exited with 0 or 1. So the Finish line enforces the checks, and the shell hooks only keep the log.

## Steering

- **Always included:** `product.md` (pillars, scope, content rules), `tech.md` (stack, architecture rules, performance budget, security) and `structure.md` (folders and import rules).
- **Included by file match:** simulation conventions for `src/sim/`, rendering rules for `src/render/`, testing conventions for test files. They load only when they matter, which keeps context small.
- **Included automatically for gameplay work:** `game-design.md`, which pulls in the live design document, so balance numbers are always at hand.
- **Manual:** `hackathon.md`, which pulls in the submission checklist and the usage log for writing the README, the video script and this text.

What worked best was recording decisions with their reasons. Once `tech.md` said "we chose Netlify Blobs over Supabase on Nov 27 because Blobs needs no extra account or keys", later sessions followed it instead of reopening it. The performance budget in steering (150 draw calls, 4 point lights) became an automatic check in the smoke test.

## The browser smoke test

The last task of every spec is a smoke test in real Chrome (Playwright), which plays the feature and saves screenshots. It caught bugs no unit test could:

- the glowing puzzle beam was drawn over the mirrors and swallowed clicks;
- the full-screen Davy Jones' Locker layer covered its own escape puzzle;
- reviewing the screenshots showed an island label left floating over a siege.

## Custom agents, MCP and powers

- **Sub-agents:** on Nov 28 four helper agents ran in parallel to upgrade the 14 older specs to the new spec standard, each limited to its own spec folders and told never to renumber a property or a criterion; the spec check ran after each. Their reports showed where the code had drifted from the specs. I wrote no custom agent: steering and specs gave the built-in agent the project knowledge it needed.
- **Custom MCP servers:** two, in `scripts/mcp/` and registered in `.kiro/settings/mcp.json`, written on Dec 4 for the final checks before submitting. They speak MCP over stdio with no SDK (`protocol.mjs`, about 80 lines), so the project still adds no package.
  - **`ghostlight-dev`** gives the agent the repo's own facts: `spec_property` returns a property's statement, what it validates and every test tagged with it; `balance_value` reads a number from `src/sim/balance.ts` as it is on disk; `screenshot` renders a scene of the production build in Chrome and returns the picture, so the agent can see what it drew. The two read-only tools are auto-approved.
  - **`ghostlight-db`** answers questions about the live game from MongoDB, read-only: `game_stats` counts captains, sign-ups and recent play, and `leaderboard_top` lists the leaders. It reads the connection string from `.env` itself, so the secret never goes into `mcp.json` or the chat, and it returns only counts and public captain names. Its tools need approval each time.
  - `npm run check:mcp` tests both servers the way Kiro talks to them: the handshake, the tool list against Kiro's naming rules, each tool, bad input (a path instead of a spec name, shell characters in a scene), and that nothing but protocol messages reaches stdout. `--db` and `--shot` add the live database and a real render.
- **Powers:** **[check]** `tech.md` says to use the Kiro power for Netlify when deploying. Fill this in after you deploy.

## What I'd tell another builder

Write the rules down before the code, and give every rule a number and a test. Then let hooks run those tests for you. The agent moves fast, and the specs, property tests and hooks are what made that speed safe.
