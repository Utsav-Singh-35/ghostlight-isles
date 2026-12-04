# Implementation Plan

- [x] 1. Rules
  - [x] 1.1 `sim/base.ts`: build, upgrade, remove, home upgrade, ship upgrades, costs and refunds
    - _Requirements: 1.1 to 1.5, 2.1, 2.2_
  - [x]* 1.2 Property tests
    - **Property 1: The base stays valid**
    - **Property 2: Costs are exact**
    - **Property 3: Refunds are exact**
    - **Validates: Requirements 1.1 to 1.5, 2.1, 2.2**

- [x] 2. Routes
  - [x] 2.1 `server/base.ts`
    - _Requirements: 1.1 to 2.3_
  - [x]* 2.2 Property test
    - **Property 4: The server and the rules agree**
    - **Validates: Requirements 1.1 to 2.3**

- [x] 3. Base view
  - [x] 3.1 Defenses on Last Light in the open sea, base camera
    - _Requirements: 3.1, 3.3_
  - [x] 3.2 Base panel with Defenses and Shipwright tabs
    - _Requirements: 3.2, 3.4_
  - [x] 3.3 Smoke test: build a Spirit Lantern from the panel
    - _Requirements: 1.1, 3.1, 3.2_

- [x] 4. A new captain's trial of every weapon
  - [x] 4.1 `trialBattles` on new profiles, lent weapons in `loadoutOf`, one trial battle used per finished battle
  - [x] 4.2 The trial on the captain bar and at the shipwright
  - _Requirements: 4.1 to 4.4_
  - [x]* 4.3 Property 5 and an example for old saves
- [x] 5. Dragging the base view: pan, turn, zoom out to all of Last Light (Dec 3, owner's request)
  - _Requirements: 3.5 to 3.8_
  - [x]* 5.1 Properties 6, 7 and an example test of the drag buttons
- [x] 6. Last Light's citadel from vinish.dev's castle pieces, from home level 2 (Dec 4, owner's request)
  - _Requirements: 5.1 to 5.4_
  - [x]* 6.1 Property 8, and an example that every piece stands within the keep's clear ground
- [x] 7. The citadel in sieges: the setup mark, troops round the castle, the keep attacked at its walls, the garrison outside, the captain's blocks, the drawing (Dec 4, the owner's report)
  - _Requirements: 5.4 to 5.8_
  - [x]* 7.1 Property 9, and examples: ghosts damage the keep from the walls; setups without the mark replay unchanged
