# Requirements Document

## Introduction
Building up Last Light and the ship. The captain places defenses on the home island's tower and mine slots, upgrades them, raises the island's level for more slots and storage, and refits the ship at the shipwright. Every change goes through the server, which checks costs, slots and unlock levels.

## Glossary
- **Tower slot / mine slot**: places spread evenly round Last Light by `slotPosition` (towers ashore) and `mineSlotPosition` (mines in the water). Their number grows with the home level (`LAYOUT.homeSlots`, `LAYOUT.homeMineSlots`). Towers and mines are numbered apart, so a tower and a mine can share a slot number.
- **Spent**: everything paid for a defense so far (building plus upgrades).
- **Home level**: Last Light's level, 1 to 3 (`profile.homeLevel`). It sets the slots, the storage caps and the defenses that can be built.
- **Storage cap**: the most gold (plain and cursed together) and ectoplasm a captain can hold at their home level (`ECONOMY.goldCap`, `ECONOMY.ectoplasmCap`).
- **Shipwright**: the base panel's tab for the ship's parts, the fleet and the crew.
- **Trial battle**: one of a new captain's first battles, in which every ship weapon is lent at level 1 or more.
- **Handler**: the game server's request handler (`handle` in `src/server/api.ts`). It runs the same online and offline.

## Requirements

### Requirement 1: Defenses
**User Story:** As a captain, I want to build and upgrade defenses, so that my island survives players and ghosts.

#### Acceptance Criteria
1. WHEN the captain builds a defense on an empty slot, THE Handler SHALL charge `COSTS[type][0]` and place it at level 1.
2. WHEN the captain upgrades a defense below level 3, THE Handler SHALL charge the cost of the next level.
3. WHEN the captain removes a defense, THE Handler SHALL refund `COSTS.refund` of everything spent on it, rounded down, up to the storage cap.
4. THE Handler SHALL refuse a slot outside the home level's slots, an occupied slot, a defense the home level hasn't unlocked (`COSTS.unlockLevel`), or a cost the captain can't afford, and change nothing.
5. THE Handler SHALL keep mines on mine slots and towers on tower slots.

### Requirement 2: The home island and the ship
**User Story:** As a captain, I want to grow my island and my ship, so that I can take on stronger forts and fleets.

#### Acceptance Criteria
1. WHEN the captain upgrades Last Light below level 3, THE Handler SHALL charge `ECONOMY.homeUpgrade` and raise the slots and storage.
2. WHEN the captain upgrades the hull, cannons, Salt Shot, Witchfire or the Bat Swarm below level 3, THE Handler SHALL charge the cost of the next level; the Witchfire Barrel and the Bat Swarm start locked at level 0.
3. THE Handler SHALL use the new levels in every battle setup it hands out afterwards.

### Requirement 3: The base view
**User Story:** As a captain, I want to see my island while I build, so that the base feels like mine.

#### Acceptance Criteria
1. WHEN the captain presses Tab or the Base button while sailing, THE Game SHALL fly the camera to Last Light and open the base panel; WHEN they close it, THE Game SHALL return to the ship.
2. THE base panel SHALL list every slot with its defense, level, what it is strong against, and the cost of each action in words.
3. THE Renderer SHALL draw the captain's defenses on Last Light, in the open sea and in battles, at the same slot positions.
4. THE panel SHALL explain why an action is unavailable (cost, unlock level, slot full).
5. WHILE the base view is open, THE Camera SHALL pan when the captain drags with the left mouse button or one finger, so that the ground under the pointer follows it; SHALL turn and tilt when they drag with the right mouse button or with Shift held; and the mouse wheel SHALL zoom out far enough to see all of Last Light with its land.
6. THE Camera SHALL keep the point it looks at over Last Light, or the water just off it, however far the captain drags.
7. WHEN the captain pans, turns or zooms the base view, THE Camera SHALL stop turning by itself until the base view is next opened.
8. A click that moves the pointer no more than 6 px SHALL still place or move a defense.

### Requirement 4: A new captain's trial of every weapon
**User Story:** As a new player, I want to try every weapon in my first battles, so that I learn what each is for before I spend gold on it.

#### Acceptance Criteria
1. WHEN a captain is created, THE Profile SHALL hold `ECONOMY.trialBattles` (3) trial battles.
2. WHILE a captain has trial battles left, THE Loadout SHALL carry every ship weapon at level 1 or more (cannons, Salt Shot, Witchfire, Bat Swarm, Pumpkin Mortar, Harpoon Gun, Rocket Volley), and never below the levels they own.
3. WHEN a battle finishes, THE Server SHALL use up one trial battle. Captains saved before trials existed have none.
4. THE Shipwright and the captain bar SHALL say how many trial battles are left, and the battle HUD SHALL show lent weapons as ready.

### Requirement 5: Last Light's citadel
**User Story:** As a captain whose island has grown, I want my home to look like a castle, so that my base shows how far I've come. (The owner's request, Dec 3 and 4: "the home should look like a castle", using vinish.dev's castle models.)
#### Acceptance Criteria
1. WHILE Last Light is at home level `CITADEL.minHomeLevel` or above, THE Renderer SHALL draw a square citadel round the lighthouse: a round tower at each corner, curtain walls between them and a gatehouse facing the dock, built from vinish.dev's castle pieces (CC BY 4.0) in pale stone with a light coping, as one merged mesh.
2. THE citadel SHALL stand within `PLACEMENT.keepClear` of the keep, where no defense may be placed, so it never changes where defenses go.
3. WHILE the citadel stands, THE Captain ashore on Last Light SHALL walk round its walls and towers and never inside them, and the crew ashore SHALL walk round it.
4. THE citadel SHALL be drawn at sea, in the base view and, from Dec 4, in sieges of Last Light (5.5 to 5.8); raids, fort battles and ambushes SHALL not change.
5. WHEN a siege of Last Light starts while the citadel stands, THE Server SHALL mark its setup `citadel: true`, and THE Renderer SHALL draw the citadel round the lighthouse in the battle. A setup without the mark SHALL play exactly as before, so every recorded battle replays unchanged.
6. WHILE a siege's citadel stands, no troop SHALL step from outside its walls to inside them: troops SHALL walk round it, by its corners, to reach what lies beyond, and THE Captain ashore SHALL walk round its walls as he does at sea.
7. WHILE a siege's citadel stands, troops attacking the lighthouse SHALL do so from the citadel's walls, at the point of the walls nearest them, with their own reach.
8. WHILE a siege's citadel stands, Last Light's garrison SHALL start outside its walls.

## Out of scope
- The other rows of the Shipwright and the other tabs of the base panel. The Pumpkin Mortar is in the fort-assault spec, the Harpoon Gun, the Rocket Volley and the fleet in the fleet spec, support boats and the Tavern in the landing-parties spec, the crew in the davy-jones-locker spec, the chapel and the next fleet in the ghost-fleet spec, and the Captain tab in the captain-powers and costumes specs. They share `upgradeShip`, the panel and `src/server/base.ts`.
- Moving a defense to another slot. The captain removes it, gets half of what it cost back, and builds again.
- Choosing where slots stand. Raising the home level spreads the same slot numbers round a bigger ring, so existing defenses move.
- Defenses on captured islands. Only Last Light has a base.
- Damage that lasts between battles, and repairs. Every battle starts with every defense whole.
- Build or upgrade timers. Every change is instant.
- Lowering a level, or selling a ship part.
- Lending the hull, support boats or escorts during the trial. Only weapons are lent.

