# Design Document: landing parties

## Overview
Troops are a new part of `BattleState`, stepped by `stepTroops` in `src/sim/troops.ts` from inside `stepBattle`, after ships move and before towers fire, so towers can aim at troops on the tick they arrive. Everything is pure and deterministic. Troop spawns draw from their own random stream (`setup.seed ^ 0x7f00d`), so adding a garrison never changes the ship battle's random numbers; the troop step itself uses no randomness.

## Data
- `TROOPS` in `balance.ts`: each troop type's health, damage, reach, seconds between hits, speed, space, price and the home level it needs; space aboard by hull level (`shipSpace`) and ashore by home level (`islandSpace`); the starting crew; the landing, repair, healing, taunt, gate and grapeshot numbers; and each fort level's garrison (`fortGarrison`) and boarders per ghost ship (`boarders`). Support boats steer with `SUPPORT_BOAT`.
- `Profile.troops?: { ship: TroopCounts; island: TroopCounts }`, counts of living troop types. Missing on old saves, which means the starting crew is not given retroactively (an empty crew).
- `Profile.weapons.boats?: number`, 0 to `TROOPS.maxBoats`. Missing means none.
- `BattleSetup` gains `party?` (living counts, aboard), `garrison?` (on the island: any troop types on a haunted island, living types only on a living one), `walls?` (`{ radius, gateX, gateZ, gateHp }`, haunted forts only), `boarders?` (ghost troops each ghost ship lands, sieges only) and `loadout.boats`.
- `BattleState` gains `troops`, `aboard` (counts still aboard), `landing` (`{ tick, x, z, done }` or null), `gate` (`{ x, z, hp, maxHp, destroyed }` or null), `wallRadius` (0 without walls), `boats`, `boarded` (ghost ids that have landed boarders) and `troopRng` (the troops' random number state).
- A `Troop` has an `id`, a `type`, a `side` (`player`, `island` or `ghost`), a position, `hp` and `maxHp`, a `cooldown`, `slowedUntil` (a Drowned Grabber's grip), its post, `facing` and `struckAt` (for drawing), `dead`, and `risenUntil` (Dead Man's Call, captain-powers spec).
- `BattleResult` gains `lost: { ship: TroopCounts; island: TroopCounts }`: dead party troops, and dead garrison troops when the garrison is the captain's own (sieges).

Old setups have none of the new fields, so they play exactly as before.

## Rules

### Each tick, inside `stepBattle`
1. **Landing.** L lands the party when `canLand` holds: an assault, no landing yet, the ship afloat, someone aboard besides Deckhands, and the ship within `TROOPS.landReach` of the shore (`TROOPS.boatLandReach` while a support boat is afloat). The landing point is on the beach, on the ship's side of the island. The party comes ashore `TROOPS.rowSeconds` later, as many as fit under `TROOPS.maxTroops`. Deckhands stay aboard.
2. **Boarders.** In a siege, the first time a ghost ship comes within its ring's radius plus 6 m of the centre, it lands `setup.boarders` Bone Rattlers on the beach nearest it.
3. **Dead Man's Call.** Troops it raised fall again when their time is up (captain-powers spec).
4. **`stepTroops`.** Each living troop, in id order, counts down its cooldown, then:
   - A Surgeon heals the most hurt ally within its reach by `TROOPS.surgeonHeal` per second, never past full. With nobody hurt, it follows the nearest ally.
   - A Deckhand ashore walks to the nearest damaged tower of its side and repairs it by `TROOPS.deckhandTowerRepair` per second, never past full and never the keep or treasure. With nothing to mend, it goes back to its post.
   - Any other troop picks a target by its habits (see Targets), walks to it, and strikes when it is in reach and ready. A Powder Monkey's strike deals `TROOPS.powderGateDamage` to the gate (or its damage to a structure) and `TROOPS.powderTroopDamage` to enemy troops within `TROOPS.powderSplash`, and then it dies. Anchor Brutes and Headless Bosuns also hit enemy troops within `TROOPS.heavySplash` of the target for half damage. A Drowned Grabber slows what it hits to `TROOPS.grabSlow` of its speed for `TROOPS.grabSeconds`.
   - Troops are then pushed apart to `TROOPS.spacing`, never off the beach or through a standing wall. Troops at 0 health fall, and a gate at 0 health opens.
5. **Support boats** move and fire grapeshot (see Support boats).
6. **Later in the tick** (combat spec): towers fire at enemy troops too, and a shot that hits a troop deals `TROOPS.shotDamageShare` of its damage. Deckhands still aboard patch the hull by `TROOPS.deckhandShipRepair` per second each, never past full. Troops struck down by shots fall.
7. **At the end**, `lost` counts the dead: the party's, and in a siege the garrison's. A troop raised by Dead Man's Call still counts as dead.

### Walls
`fortWalls(islandRadius, level, seed)` in `src/sim/layout.ts` decides the fort's style, its ring of corners and which wall carries the gate. The renderer builds the walls from the same function, so the gate the troops use is the gate you see. The wall stands `fortWallRadius` from the keep: 0.34 of the island's radius, kept between 8.5 m and 21 m (numbers in `layout.ts`). The wall ring's radius is the gate's distance from the centre. A troop step that would cross the ring is undone unless the troop is within `TROOPS.gateHalfWidth` of the gate and the gate is down. Troops whose target is on the other side head for the gate, walking around the ring when the gate is far round it. A fort's garrison stands guard on a ring halfway between the keep and the wall.

### Targets
| Troop | Goes for |
|---|---|
| Buccaneer, Rattler, Drowned Grabber, Headless Bosun | nearest enemy troop or structure (gate included) |
| Shieldbearer | nearest enemy troop, else structure |
| Lantern Archer, Wraith Archer | nearest enemy troop anywhere on the island, else structure, shooting from range and over walls |
| Powder Monkey | the gate while it stands, else the nearest structure, else the nearest enemy troop (its blast hurts every enemy troop within `TROOPS.powderSplash`) |
| Anchor Brute | nearest structure or gate; enemy troops only when there is neither (a garrison against boarders) |
| Surgeon | heals the most hurt ally within reach; otherwise follows the nearest ally |
| Deckhand (ashore) | the nearest damaged friendly structure, to repair it |

Every fighting troop except Anchor Brutes and Powder Monkeys switches to the nearest enemy Shieldbearer within `TROOPS.tauntRadius`. A melee troop whose target is on the other side of a standing wall goes for the gate instead, if the gate is its enemy's.

Defenders (the garrison in an assault) go only for enemy troops within `TROOPS.sight` of their post or of themselves, whatever their type, and walk back to their post otherwise. So a defending Anchor Brute or Powder Monkey fights troops. In a siege there are no walls and the structures are the garrison's own, so a garrison's Anchor Brutes and Powder Monkeys have nothing to attack and stand still.

Towers add enemy troops to their targets. Troops are always visible: they stand on land, in lantern light.

### Support boats
Boats steer like ships with the `SUPPORT_BOAT` stats, but `stepShip` caps every ship's speed at `SHIP.maxSpeed`, so a boat is no faster than the brig. They sail in formation 12 m behind the ship and 7 m to a side. Once the party is on its way, or the ship is within 70 m of the shore, they take station `TROOPS.boatStation` metres off the shore nearest the landing (or the ship), spread to either side. Every `TROOPS.grapeshot.reloadSeconds` a boat fires its pellets (`TROOPS.grapeshot`) at the nearest enemy troop within range and the troops within 3 m of it: never at a structure or a ship. Boats are targets of class `living` for towers, ghost ships and mines, and the kraken slaps them. A sunk boat is back at the next battle, because each battle's loadout comes from the profile.

## Server and client
- `POST /troops/recruit { type, post }`, `POST /troops/move { type, from }` and `POST /troops/dismiss { type, from }` run `recruitTroop`, `moveTroop` and `dismissTroop` from `sim/base.ts`. A refused command answers 400 with its reason and saves nothing. Space aboard is `TROOPS.shipSpace` for the hull level plus the flagship class's `space` (at least 2); ashore it is `TROOPS.islandSpace` for the home level.
- `POST /ship/upgrade { part: 'boats' }` buys the next support boat for `COSTS.boats`.
- `createProfile` gives a new captain `TROOPS.start`.
- **Setups.** A capture's `fortSetup` takes the crew aboard as the party, `TROOPS.fortGarrison` for the fort's level as the garrison, and walls from `fortWalls` with `TROOPS.gateHp`. A raid's `raidSetup` takes the crew aboard and, as the garrison, the defender's crew ashore, or `rivalGarrison` by home level for a rival. A siege's `siegeSetup` takes the crew aboard (it can't land), the crew ashore as the garrison, and `TROOPS.boarders` for the fleet's level.
- **After every battle**, `afterBattle` takes `result.lost` off the captain's crew with `subtractCounts`, never below zero. A profile without `troops` stays without. A raided captain's profile gets new resources, protection and a report, never a change of crew.
- **Client.** The Tavern tab shows each type's count aboard and ashore, the space used, "Recruit aboard" and "Recruit ashore" buttons with the price, and "Send one ashore" or "Take one aboard". In battle, the party line says what L will do, L or the Land button lands the party, and C follows the fight ashore; the camera goes ashore by itself once, when the party rows off. The result card adds "Crew lost: … Recruit more at the Tavern."
- The Tavern has no Dismiss button yet, so `/troops/dismiss` is reachable only through the API.

## Error handling
| Case | What the player sees |
|---|---|
| Recruiting an unknown type | 400 "Nobody of that kind drinks at this tavern." |
| A post other than aboard or ashore | 400 "Post them aboard or ashore." (recruit), "Move them from aboard or ashore." (move) or "Dismiss them from aboard or ashore." (dismiss) |
| An Anchor Brute below home level 2 | The Tavern's buttons say "Needs Last Light at level 2". The server answers 400 "An Anchor Brute needs Last Light at level 2." |
| No room | The button says "No room aboard" or "No room ashore". The server answers 400 "There is no room aboard. A bigger hull holds more." or "There is no room ashore. Upgrade Last Light for more." |
| The captain can't pay | The button says what is missing, such as "Needs 20 more gold". The server answers 400 with the price, such as "You need 120 gold." |
| Moving or dismissing an unknown type | 400 "There is nobody like that in your crew." |
| Moving or dismissing a troop the captain doesn't have there | 400 "You have no Cutlass Buccaneer aboard." (or ashore) |
| Moving with no room at the other end | The button says "No room there". The server answers 400 "There is no room aboard." or "There is no room ashore." |
| A third support boat | The shipwright offers none. The server answers 400 "Support boats is already at the highest level." |
| L too far out | Nothing happens. The party line says "Party of N aboard: sail within 25 m of the shore, then press L." (60 m with a support boat afloat) |
| L with nobody but Deckhands aboard | Nothing happens. The party line says "No landing party aboard. Recruit fighters at the Tavern (base panel) and post them aboard before you sail." |
| L in a siege, or a second time | Nothing happens. |
| A landing or boarders beyond `TROOPS.maxTroops` | Only as many as fit come ashore; the rest take no part and aren't lost. |
| Untrusted troop fields in a setup | `cleanCounts` keeps known types only (living only for a party, and for a garrison on a living island), whole numbers, and at most `TROOPS.maxTroops` in all; the garrison gets what the party leaves. Walls are kept only on haunted islands outside sieges: the radius is clamped to 4 m to 0.6 of the island's radius, the gate is moved onto the ring, and its health is clamped to 1 to 5000 (300 if not a number). Boarders are kept only in sieges, 0 to 6. An ambush drops every troop field. `loadout.boats` is clamped to 0 to `TROOPS.maxBoats`. |

## Replays
- Troop spawns draw from their own stream, `createRng(setup.seed ^ 0x7f00d)`, stored as `troopRng`. `stepTroops` uses no randomness: ties go to the lower id, and troops are pushed apart in id order. So a garrison or a landing never changes the ships' random numbers.
- Garrison troops take ids after the ghosts, and support boats after them. A landed party and boarders take the next free ids when they arrive.
- A landing is part of the recorded input (`FLAG.land`, 128). The keyboard keeps a quick tap of L until the next battle tick, so the live battle and the replay land on the same tick.
- A setup without `party`, `garrison`, `walls`, `boarders` or `loadout.boats` has no troops, no gate and no boats, and plays exactly as before.
- Property 7 checks a live battle against the server's replay with every troop feature on.

## Correctness properties
**Property 1: Space is never exceeded and every cost is exact.** *For any* sequence of recruit, move and dismiss commands, the ship's and the island's space never exceed their caps, each accepted recruit costs exactly its price, and every refused command changes nothing. Validates Requirements 1.2, 1.3.

**Property 2: Troops stay on land.** *For any* battle with any party, garrison and inputs, every troop alive at any tick is within the island's beach radius. Validates Requirement 3.1.

**Property 3: Walls hold until the gate falls.** *For any* fort battle, no troop is ever on the other side of the wall ring from where it was a tick before, unless the gate was down and the troop was in the gateway. Validates Requirements 4.2, 4.3.

**Property 4: Nobody hurts their own side, and boats never hurt structures.** *For any* battle, no troop's health drops from an attack by its own side (a Powder Monkey's own blast, which it is meant to die in, is not an attack on itself), and no structure loses health on a tick when only support boats fired. Validates Requirements 3.5, 6.2.

**Property 5: Healing and repair stop at full.** *For any* battle, no troop's health exceeds its maximum and the ship's health never exceeds its hull. Validates Requirements 2.3, 3.2.

**Property 6: Landing happens once, and only near the shore.** *For any* inputs, the party lands at most once; if it lands, the ship was within the landing reach when L was pressed; and a battle where L is never pressed has no landed troops of the player. Validates Requirements 2.1, 2.2.

**Property 7: Battles with troops replay exactly.** *For any* setup with a party, garrison, walls, boarders and boats, playing the battle live tick by tick gives the same final state as the server's replay of the recorded inputs. Validates the fairness pillar.

**Property 8: Losses are exact.** *For any* finished battle, the captain's crew afterwards equals their crew before minus `result.lost`, never below zero, and a raided captain's crew is unchanged. Validates Requirements 7.1, 7.2.
**Property 9: The crew walks on dry land.** *For any* land Last Light owns, defenses on it, starting spots and frame times from 0 to 0.1 s, every walking troop stays on the beach and clear of every obstacle, moves at most its walking speed times the frame time, and each step stays on land and clear. Validates Requirements 8.1, 8.2.
**Property 10: A banshee's wail reaches exactly who is near her.** *For any* enemy troops standing at their posts round a Wailing Banshee ready to strike, after her tick, if she struck, every one within `TROOPS.wailRadius` of her has lost exactly her damage and is slowed, and every one farther away is untouched. Validates Requirements 9.1.
**Property 11: A hound runs down the back line.** *For any* troops round a Bone Hound about to strike, if an enemy ranged troop or Surgeon is within `TROOPS.sight`, the hound strikes or closes on the nearest of them, and on no other troop. Validates Requirements 9.1.
**Property 12: Boarders come as the setup says.** *For any* boarder mix and number of boarders, a landing holds that many troops, of each kind as many as its turns in the mix, and no mix means Bone Rattlers only. Validates Requirements 9.3, 9.4.

## The crew about Last Light
- Drawn only (`src/render/roam.ts`, used by `IslandGarrisons`): each troop ashore keeps its own random stream. It picks a spot on Last Light's beach (a hill chosen by its area, then a point in it), keeps it only if the spot and the straight walk there, checked every metre, stay on the beach and outside every obstacle (the lighthouse 8 m, the barracks 7.5 m, the dock 6 m, each defense 3 m), walks there at its troop type's speed, waits 1 to 4 s, and picks again. When no spot passes in 12 tries it waits and tries again, so a crowded island never stalls a frame. A troop whose ground changes under it (land bought, a defense built on its path) walks to the nearest clear spot first.
- Heights come from the island's `HeightField`, so walking costs no ray casts.
## More of the dead
- `hound` (Bone Hound: 40 health, 9 damage, 1.4 m, every 0.8 s, 5 m/s) and `banshee` (Wailing Banshee: 70 health, 7 damage, a 3.5 m wail every 2.2 s, 2.4 m/s), at the end of `GHOST_TROOPS`, so every older type keeps its place in spawn order and ids.
- In `stepTroops` a hound's foes are the enemy's ranged troops and Surgeons in sight (`TROOPS.sight`) when there are any, else the usual. A banshee strikes like any troop but hurts every enemy troop within `TROOPS.wailRadius` (4 m) of herself by her damage and slows them for `TROOPS.grabSeconds`; her blow draws a shockwave.
- `TROOPS.fortGarrison`: level 2 adds 1 Hound; level 3, 2 Hounds; level 4, 2 Hounds and 1 Banshee; level 5, 3 Hounds and 2 Banshees. Fort battles already saved keep the garrison in their setup, so they replay as before; the golden battles pin the garrison table they were recorded with.
- `BattleSetup.boarderMix?: GhostTroop[]` (cleaned to ghost types, at most 6). Boarder k of a landing is `boarderMix[k % length]`; missing or empty means Bone Rattlers. `siegeSetup` sets it from the fleet's level.
- Drawing: a glowing skeleton for the Grabber, the Wraith and the Banshee, one instanced mesh each, drawn only while one of them fights (from its last blow until it stops fighting), glowing through the see-through body, brightest at each blow. Skeletons already flare brighter at each blow. An instanced mesh with no one to draw costs no draw call (three.js r187 skips it), so the new kinds cost nothing until they appear.
## Troop models
- `troopBodyGeometry(type)` in `src/render/troopMeshes.ts` builds a troop's body, as the troop set does. The shared parts changed, so every living troop changed with them: `legs` are tapered trousers over boots with a cuff and a rounded toe; `arm` and `upperArm` are tapered sleeves; `head` adds round eyes, brows, a nose and ears, at the same size, so every hat still fits. The Deckhand, Buccaneer and Powder Monkey get rounded torsos; the Deckhand and the Anchor Brute get beards. Skeletons and ghosts keep their own shapes; the drowned Grabber keeps bare legs, and the Banshee's hem is raised 10 cm so she floats clear of the ground.
- Team colour: living bodies keep their `TEAM` placeholder parts, which the shader turns into the side's colour.

**Property 13: Every troop is drawn whole.** *For any* troop type, its body has triangles; a living troop has team-coloured parts; a walking troop's feet touch the ground (its lowest point within 5 cm of it), and a floating ghost's are off it; and the body stays within 1.1 m of its centre to either side and to the front and back, its old footprint (the widest old body, the Anchor Brute's, reaches 1.03 m).
**Validates: Requirements 11.1, 11.2**

## Testing strategy
- `src/sim/troops.test.ts`: Properties 10 and 11 build any arrangement of a banshee or hound, its allies and 1 to 8 enemy troops of any living type within 30 m, and run one `stepTroops` tick (200 runs each). Property 12 runs sieges with and without a mix through `createBattle` and the battle's ticks until every ghost ship has landed (40 runs).
- `src/render/troopMeshes.test.ts`: Property 13 builds every troop type's body (100 runs) and checks its triangles, team colour, feet and footprint.
- `src/render/roam.test.ts`: Property 9 runs 200 times over any land, up to 18 towers anywhere on or off it, any seed, a walking speed of 1.9 to 5.2 m/s and up to 400 frames of 0 to 0.1 s, checking every frame. Example tests: a walker crosses more than 25 m of the island in a minute, and one caught where a tower is built is placed again on clear ground. The smoke test checks that the crew ashore move about in the base view.
- **`src/sim/troops.test.ts`:** fast-check generates three kinds of battle: fort assaults with walls from `fortWalls` and a ghost garrison, raids on living islands with a living garrison, and sieges with boarders. Each has an island of radius 28 to 60 m, up to 7 random defenses, a random party (up to 5 Buccaneers, 2 Shieldbearers, 3 Archers, 2 Powder Monkeys, a Brute, a Surgeon and 2 Deckhands), 0 to 2 support boats, 0 to 3 ghost ships and a 25 to 60 s clock. Each input plan sails in at full sail for 120 to 420 ticks, then plays up to 8 stretches that steer, fire both broadsides and press L. Properties 2, 3, 5, 6 and 7 run 40 times and Property 4 25 times, each checked on every tick, with a 60 s timeout.
- **`src/server/troops.test.ts`:** Property 1 runs 120 random sequences of up to 25 recruit, move and dismiss commands through the handler, including unknown types and posts, from 0 to 3,000 gold at home levels 1 to 3. Property 8 runs 30 times: a capture or a raid through the handler, with or without a landing, or a siege through `siegeSetup` and `afterBattle`, because a siege needs a Blood Moon to start through the handler. It also checks that the raided captain's crew is unchanged. An example checks the starting crew and refuses a Brute below home level 2, and aboard a new ship without room.
- **Example tests:** a Powder Monkey blows the gate open and the party walks through it; a Lantern Archer shoots over a standing wall; a Shieldbearer draws the Rattlers to itself; each ghost ship lands its boarders once in a siege; Deckhands aboard patch the hull, and older setups have no troops at all. Two regressions come from Property 4 (support boats in a siege fire only at ghost boarders; a Powder Monkey spends itself on the gate and hurts nobody on its side), and one shrunk counterexample from Property 3 (a troop jostled just after the gate still crossed by the gate).
- **Smoke test:** in the practice fort battle, holding L near the shore lands the party with a gunboat in support; the Tavern shows the starting crew aboard and ashore and recruits an Archer ashore; the crew lineup scenario stays within the draw-call budget.
