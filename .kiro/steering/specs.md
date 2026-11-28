---
inclusion: fileMatch
fileMatchPattern: [".kiro/specs/**/*.md"]
---

# How we write specs

Every game system gets a spec in `.kiro/specs/<system>/` before its code: `requirements.md`, `design.md` and `tasks.md`. `npm run check:specs` (also run by the commit gate) checks the structure below, that every property has a tagged test, and that the README and write-ups state the right counts.

## requirements.md
- **Introduction:** what the system is for and who it serves, in two to four sentences.
- **Glossary:** every term the requirements use, defined once.
- **Requirements:** `### Requirement N: <name>`, each with a user story ("As a …, I want …, so that …") and numbered acceptance criteria in EARS form: `WHEN <event>, THE <component> SHALL <response>`, `WHILE <state>, …`, `IF <bad case>, THEN …`. Every criterion has SHALL and can be tested.
- Cover the bad cases, not only the happy path: refused commands change nothing, untrusted input is cleaned, the server has the last word.
- Say what is **out of scope** when it would otherwise be assumed.

## design.md
- **Data:** the types and fields added, and what a missing field means for older saves and setups (they must keep working).
- **Rules:** how it works, in the order the code runs. Every number lives in `src/sim/balance.ts`; the design names the constant.
- **Server and client:** the routes, what each checks and refuses, and what the client shows.
- **Error handling:** each refusal and the plain-words message the player sees.
- **Replays:** if it touches battles, why old battles still replay exactly (new state uses its own random stream and ids after the old ones; missing setup fields change nothing).
- **Correctness properties:** `**Property N: <rule>.** *For any* <inputs>, <what holds>. Validates Requirements X.Y.` Numbered from 1 with none missing. Prefer properties over examples; keep a shrunk counterexample as an example test when one turns up.
- **Testing strategy:** what fast-check generates, how runs are bounded, and which example tests cover the rest.

## tasks.md
Numbered tasks, each naming the requirements it covers; property tests are sub-tasks marked `*`. Tick them as they land.

## Tests
Tag each property's test with `// Feature: <spec>, Property N. Validates: Requirements X.Y` and name it `Property N: <rule>`, so the spec check can find it.
