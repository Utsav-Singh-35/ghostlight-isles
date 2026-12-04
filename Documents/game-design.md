# Ghostlight Isles: game design

Numbers marked **(code)** are live in `src/sim/balance.ts`; the code wins if the two disagree. All other numbers are starting values to tune when each system is built.

## The world
- A round sea **1,100 m** in radius (code), generated from a seed. **14 islands** (code): your home island, Last Light, at the centre, and 13 haunted islands.
- Islands keep at least **70 m** of open water between their shores and stay **140 m** inside the edge of the world (code). The first haunted island always sits 220 to 280 m ahead of where you start, so it shows through the fog straight away.
- Night by default. Fog hides islands beyond about 300 m, but their lantern glows show through it: warm amber for living islands, spectral green for haunted ones.

## Sailing
| Value | Number |
|---|---|
| Sail settings | Furled, Half sail, Full sail (W / S, one step per press) |
| Top speed at full sail | 14 m/s, about 27 knots (code) |
| Acceleration / slowing | 2.2 / 3.0 m/s² (code) |
| Sails unfurl or furl at | 60% per second (code) |
| Fastest turn, rudder hard over | 0.5 rad/s, about 29°/s (code) |
| Steering at rest | 30% of full strength, full strength from 6 m/s (code) |
| Speed lost with rudder hard over | 25% (code) |
| Rudder swing | 2.5 rudder units per second (code) |
| Ship collision radius | 4 m (code) |

Hitting an island stops a head-on ship. A glancing hit slides it along the shore at up to **40%** of top speed (code). The edge of the world works the same way.

## Resources
| Resource | From | Spent on |
|---|---|---|
| Gold | Captured islands (trickle per hour), raids, ghost wrecks | Building and upgrading |
| Cursed gold | Beating ghost ships: double value, but see below | Same as gold, once cleansed or spent |
| Ectoplasm | Beating ghost raids and ghost ships | Spirit Lanterns, keeping ghost crew, paying the Ferryman |

Storage caps per home-island level. Raids can take at most **30%** of what is in storage.

## Ship weapons (3 upgrade levels each)
| Weapon | Effect vs living | Effect vs ghosts | Notes |
|---|---|---|---|
| Cannon | Full damage, one target | Half damage | Broadsides with Q (port) and E (starboard), sides reload separately |
| Salt Shot | 40% damage | Full damage, slows ghosts | Salt is an old folk charm against spirits |
| Witchfire Barrel | Burns an area | Burns an area | Green fire, thrown over the stern |
| Bat Swarm | No damage | No damage | Shows a base's layout and hidden mines before an attack |
| Pumpkin Mortar | 80% damage, splash | 60% damage, splash | G lobs a burning pumpkin over walls: **45 / 60 / 80** damage, splash **6 / 7 / 8 m**, range **15 to 100 m**, 1.6 s flight, 8 s cooldown. Full damage to structures |

## Island defenses (3 upgrade levels each)
| Defense | Strong against | Notes |
|---|---|---|
| Cannon Tower | Living ships | Half damage to ghosts |
| Spirit Lantern | Ghosts | Full damage to ghosts and reveals them in fog. Weak against living ships |
| Bone Catapult | Groups | Area damage, slow, misses fast ships |
| Jack-o'-lantern Mines | Anything | Floating pumpkins that explode near ships. Hidden in fog until bats find them |

## Battles (code)
- One deterministic simulation runs every fight in a 240 m arena around the island, for up to **150 s**.
- **Assault** (fort captures and raids): your ship against the island's defenses. **Siege** (ghost raids): ghost ships against your island; your towers and your ship fight back.
- Broadsides: Q fires port, E fires starboard. **3 / 4 / 5** shots per side by cannon level, **14 / 17 / 21** damage each, range **64 m** (**86 m** against the keep, which stands at the island's heart), reload **2 s** (Gunner: ×0.8, ghost Gunner: ×0.65). Broadsides aim themselves at the nearest target within 55° of the beam.
- R swaps cannonballs and Salt Shot. F throws a Witchfire Barrel (burns for 6 s, 9 s cooldown). B sends the Bat Swarm (reveals everything for 6 to 10 s, 25 s cooldown). G fires the Pumpkin Mortar.
- **Target lock:** T cycles a lock through the targets your guns can see, and clicking a health bar locks that one. Broadsides fire at the lock when it is in their arc, and the mortar fires at the lock or the nearest structure in reach. The lock is part of each recorded input, so the server's replay aims the same way.
- Towers: Cannon Tower **6 / 9 / 13** damage, range 70 m; Spirit Lantern **9 / 12 / 16**, range 60 m; Bone Catapult **22 / 28 / 36** splash, range 96 m, doesn't lead its target. Mines: **30 / 40 / 52** damage when a hostile ship comes within 7 m.
- Ghost ships: **55 to 150** health and **7 to 15** damage by fleet level, range 66 m. They circle the island 8 m outside its shore.
- Ghosts are **veiled** in fog: only Spirit Lanterns can aim at them, unless a lantern, your ship's lantern (20 m, 30 m with a Navigator, 45 m with a ghost Navigator) or the Bat Swarm reveals them.
- Scoring: destruction counts every structure once and the keep three times. One star for 50%, one for the keep, one for 100%.

**A win is celebrated** (victory spec): for 3.6 s before the result card, the surviving troops hop and wave their weapons overhead, the captain waves and swings his cutlass, "Victory!" shows and the crew cheers. A win is what the card calls one: a fort's keep down, a raid with a star, Last Light's keep standing after a siege, every enemy sunk for the kraken or an ambush.

**Loot shows as it falls** (combat spec): gold coins burst from each tower, treasure vault and keep you break in a fort battle or a raid: 7, 10 or 13 for a tower by its level, 18 for a vault and 24 for the keep. None burst in a siege or an ambush. The coins are drawn only; the gold paid is what the result card lists.

**Pumpkins** (pumpkins spec, looks only): Cannon Towers fire glowing jack-o'-lanterns and keep a stack of pumpkin ammunition on top, with the same damage, range and reload as before. Jack-o'-lanterns stand round Last Light's lighthouse and on the barracks yard's walls and, from home level 2, at the citadel's gate, in its courtyard and on its walls, all where the captain never walks and no tower may stand. Every haunted fort has pumpkin patches on its beach, more on harder forts. Two of them tell you something. **The pumpkin clock:** the six jack-o'-lanterns round the lighthouse light one by one through the 8-minute calm between Blood Moons, one more every 80 seconds, and all six burn while a Blood Moon is up; the captain bar says how many are lit. **The ectoplasm cauldron** in the barracks yard fills with green ectoplasm, in tenths, as your ectoplasm store fills.

**Clicking weapons:** in battle, a click on any weapon on the right fires it once, through the same recorded input as its key, so replays don't change. **Small screens:** phones, tablets and windows narrower than 700 px get a warning that the game is made for a laptop or desktop, with **Continue anyway**.

## Base building (code)
Defenses go wherever the captain places them on Last Light (see Placing defenses); each home level allows this many, plus what bought land adds.

| Home level | Tower spots | Mine spots | Gold storage | Ectoplasm storage | Upgrade cost |
|---|---|---|---|---|---|
| 1 | 6 | 3 | 3,000 | 300 | (start) |
| 2 | 9 | 4 | 7,000 | 700 | 1,500 gold |
| 3 | 12 | 5 | 15,000 | 1,500 | 4,000 gold, 120 ectoplasm |

| Defense | Build | Level 2 | Level 3 | Needs home level |
|---|---|---|---|---|
| Cannon Tower | 200 gold | 450 gold | 900 gold | 1 |
| Spirit Lantern | 150 gold, 20 ecto | 350 gold, 40 ecto | 700 gold, 90 ecto | 1 |
| Bone Catapult | 450 gold | 900 gold | 1,700 gold | 2 |
| Jack-o'-lantern Mine | 100 gold | 220 gold | 450 gold | 1 |

Removing a defense refunds half of everything spent on it. Shipwright: Hull 700 / 1,800 gold (+60 ecto) for 210 / 270 health; Cannons 600 / 1,500 gold; Salt Shot 300 + 30 ecto / 900 + 80 ecto; Witchfire Barrel unlock 400, then 800 / 1,600 gold; Bat Swarm unlock 60 ecto, then 120 / 240 ecto; Pumpkin Mortar 500 gold + 20 ecto, then 1,000 + 40 / 2,000 + 80. A new captain starts with 600 gold, 30 ectoplasm, one Cannon Tower, cannons and Salt Shot at level 1, and a **trial**: for their first **3 battles** every ship weapon (Witchfire, Bat Swarm, Pumpkin Mortar too) sails at level 1 or their own level, whichever is higher.

## Crew (code)
- You start with two: a **Gunner** (reloads 20% faster) and a **Navigator** (your lantern shows ghosts **30 m** off in the fog instead of 20 m).
- When your ship sinks, one living crew member drowns and returns as a **ghost** for **3 battles** with a stronger ability. Ghost Gunner: reloads 35% faster and cannonballs hit ghosts at full strength. Ghost Navigator: shows ghosts 45 m off and every hidden mine.
- Each battle uses up one of a ghost's battles; then the post is empty. Keep a ghost for 3 more battles for **40 ectoplasm**, or hire a new living crew member for an empty post for **150 gold** (shipwright, in the base panel).

## Capturing islands (code)
Haunted islands are taken by battle only: destroy every tower and the keep (the ghost light at the island's heart) before dawn. Forts get harder the further they lie from Last Light. The level is `1 + floor((distance / 900 m)² × 5)`, so each level covers about a fifth of the sea, and the first island ahead of the start is always level 1.

| Level | Island radius | Towers | Tower levels | Mines | Keep level | Island ghosts | Dawn in | Pays |
|---|---|---|---|---|---|---|---|---|
| 1 | 26 to 34 m | 3 | 1 | 0 | 1 | none | 2:30 | 300 gold, 10 ectoplasm |
| 2 | 32 to 42 m | 4 | 1 to 2 | 1 | 1 | 1 at level 1 | 2:45 | 450 gold, 18 ectoplasm |
| 3 | 38 to 50 m | 5 | 2 | 2 | 2 | 2 at level 1 | 3:00 | 650 gold, 28 ectoplasm |
| 4 | 46 to 58 m | 6 | 2 to 3 | 3 | 3 | 2 at level 2 | 3:15 | 900 gold, 40 ectoplasm |
| 5 | 54 to 66 m | 7 | 2 to 3 | 3 | 3 | 3 at level 2 | 3:45 | 1200 gold, 55 ectoplasm |

- The first tower is always a Cannon Tower; the rest are Cannon Towers, Spirit Lanterns and, from level 2, Bone Catapults.
- **Island ghosts** rise on a ring around the island. They patrol it, hunt the attacker once it comes within 70 m of the ring (circling it 24 m away, inside a Navigator's lantern light) and fire only at the attacker. Your shots can sink them; cannonballs do half damage, Salt Shot full damage.
- Broadsides reach the keep 22 m further than other targets (86 m), so you needn't scrape the shore of a big island to hit it.
- Balance with the scripted autopilot: a new ship takes every level-1 fort and most level-2 forts, loses at level 3 (a ship with level-2 cannons, Salt Shot and hull takes it), and level 4 and 5 need a fully refitted ship.
- Each captured island pays 12 gold a minute in tribute, whatever its level.
- **Picking a fort:** click a haunted island's name for its fort report (towers, ghosts, treasure, dawn clock and pay). Press 1 to attack it from within 140 m.
- **Bonus targets** stand between the towers and never fire. **Treasure vaults** (health 90 / 130 / 180) pay **80 / 120 / 180 / 260 / 360** gold by fort level when cracked; levels 1 to 5 have 1, 1, 1, 2, 2 of them. **Powder stores** (health 50; levels 2 to 5 have 1, 1, 2, 2) blow up when destroyed: 90 damage to structures and 54 to your ship within 16 m, and one blast can set off the next. Neither counts toward destruction, stars or the end of the battle.
- **The reward** for a captured fort is the table's pay, plus **15 gold per tower level destroyed** ("guns silenced"), a speed bonus of up to **50%** of the base gold by the share of the dawn clock left, **15 gold** per island ghost sunk and the gold of every vault cracked. The server works it out from its own replay; if your storage is full, the result card says so.
- **How forts look** comes from the island's seed: a wooden stockade (levels 1 and 2 only), a ruin, a curtain wall or a star fort (mostly at levels 3 to 5), in one of four stones, with gibbets on the beach from level 2. The keep is a ghost spire at levels 1 and 2, a broken lighthouse at level 3 and a horned skull tower with burning eyes at levels 4 and 5. Forts show their towers and treasure from the open sea. Walls are pale stone with a moonlit coping and torches every few metres, and the gate glows; the beaches hold wrecked ships, bonfires, abandoned shacks, a treasure chest, a rowboat, skeletons and crows, more of them on harder forts.

The Lantern Lines puzzle is now only the escape from Davy Jones' Locker: rotate mirror tiles on a 5×5 grid to carry one beam of lantern light from the lighthouse to every spirit totem. The server picks a new seed for every escape, and every generated puzzle has a solution.

## Crew, landing parties and support boats (code)
Recruit fighters at the **Tavern** (base panel) and post each one **aboard** (the landing party) or **ashore** (Last Light's garrison). Space aboard is **8 / 12 / 16** by hull level; ashore **6 / 10 / 14** by home level. Moving a troop is free; the fallen are gone. A new captain starts with 3 Buccaneers and an Archer aboard, 2 Buccaneers and a Deckhand ashore.

| Troop | Health | Hits | Space | Cost | Does |
|---|---|---|---|---|---|
| Deckhand | 40 | none | 1 | 40 gold | Aboard: patches the hull 1.2/s. Ashore: mends towers 1.5/s (never the keep) |
| Cutlass Buccaneer | 70 | 12 every 1 s | 1 | 50 gold | Attacks the nearest enemy |
| Shieldbearer | 220 | 6 every 1 s | 3 | 120 gold | Every enemy troop within 8 m must fight it |
| Lantern Archer | 35 | 9 every 1.2 s, 14 m | 1 | 70 gold | Shoots troops first, over walls |
| Powder Monkey | 30 | blast | 1 | 90 gold | Runs at the gate (or a tower): 400 to the gate, then he's gone |
| Anchor Brute | 480 | 30 every 2 s, splash | 5 | 300 gold + 15 ecto | Smashes towers, the gate and the keep; ignores troops. Home level 2 |
| Ship's Surgeon | 50 | none | 2 | 110 gold | Heals the most hurt ally within 6 m, 10/s |

**Forts' ghost troops** guard the space inside the walls: Bone Rattlers (50 health), Drowned Grabbers (90, slow what they hit), Wraith Archers (30, 12 m), Headless Bosuns (400, heavy swings), Bone Hounds (40, fast, and they go first for Lantern Archers and Surgeons in sight) and Wailing Banshees (70; each wail hurts and slows every enemy troop within 4 m of her). Level 1 has 3 Rattlers; level 2 adds a Grabber and a Hound; level 5 has 6 Rattlers, 3 Grabbers, 3 Wraith Archers, 2 Bosuns, 3 Hounds and 2 Banshees. Ghost boarders in a siege come by the fleet's level: Rattlers at level 1, Hounds too from level 2, Banshees too from level 3. While a Grabber, a Wraith or a Banshee fights, its skeleton glows through its body; the skeletons flare at each blow. The wall has **one gate** (250 to 700 health by level); no troop crosses the wall until it falls.

**How the crew look:** drawn in code in the captain's chunky low-poly style: trousers over boots with a cuff and a toe, tapered sleeves and round hands, faces with eyes, brows, a nose and ears; the Deckhand and the Anchor Brute wear beards. Each wears the side's colour (blue yours, red the enemy's). Looks only: same size, same moves, same draw calls.

**Landing:** press **L** within **25 m** of the shore (**60 m** with a support boat afloat). Everyone aboard but the Deckhands rows ashore 3 s later, once per battle. Towers fire at troops too, at half damage.

**Support boats** (shipwright: 450 gold, then 900 gold + 20 ecto; up to 2) follow the ship, take station 12 m off the shore and fire grapeshot (4 pellets × 6, 30 m, every 1.5 s) at enemy troops only, never at towers. They have 70 health and are back for the next battle if sunk.

**Sieges:** each ghost ship lands 1 to 3 Rattlers on Last Light once; the garrison fights them. From home level 2, Last Light's castle stands in the siege too: no troop walks through it (they go round by its corners, 1.6 m clear of the walls), ghosts attack the lighthouse at the castle walls, the garrison starts in a ring 12 m out, and the captain walks round its walls.

**Raids:** a raided captain's island troops defend it, but the defender loses none: the raider fights a copy.

## The captain (code)
The player's own character, Quaternius's CC0 Pirate Captain (tricorn, cutlass, hook, peg leg and a parrot), stands at the wheel. Spec: `captain-ashore`. Numbers in `CAPTAIN`.

| Rule | Number |
|---|---|
| Health, kept between trips ashore | 420 |
| Walking speed | 5.2 m/s |
| Cutlass: damage to each enemy troop in the arc / to one structure or the gate | 34 / 14 |
| Cutlass reach and sweep | 2.6 m, 2.1 rad (about 120 degrees) |
| Time between strikes | 0.55 s |
| Jolly boat: at least, and rowing speed beyond that | 3 s, 9 m/s |
| Back aboard from the outer part of the beach | 7 m |
| At sea: land from this close to your island's shore | 30 m |

- **At sea:** J by Last Light or a captured island rows him ashore; W A S D walk him (relative to the camera, kept on the beach), and J at the water's edge rows him back. On Last Light he walks round the lighthouse, the barracks (6 m), every tower (2.4 m) and, from home level 2, the citadel's walls, corner towers and gatehouse; on a captured island he crosses the fort's wall only at its open gate. The ship furls her sails and waits. Haunted islands refuse: "The dead hold this shore. Take the fort first."
- **In battle:** J within landing reach (25 m, 60 m with a gunboat afloat) sends him ashore; there he is a troop of your side, so towers and enemy troops attack him and Surgeons heal him. Space swings the cutlass at the nearest enemy in reach. While he is away the helm is unmanned: the ship furls her sails and her guns and your power stay silent. If he falls, the crew takes the helm.
- **Abandon ship:** when the flagship sinks with him aboard, he rows for the nearest beach, and a party still aboard goes with him. An assault then lasts while he, a troop of the party or an escort fights on, and ends `sunk` only when the whole attacking side is beaten.

## Island shapes (code)
An island is its old circle (the main hill, which keeps the keep, walls, tower slots and treasure where they were) plus extra hills from its seed, in shares of its radius. Spec: `island-shapes`. Numbers in `SHAPES`.

| Style (chance) | Hills |
|---|---|
| Round with lumps (22%) | 1 or 2 lumps, radius 0.2 to 0.3, centred 0.8 to 0.92 out |
| Lobed (30%) | 2 to 4 rim lobes, radius 0.28 to 0.45, centred 0.7 to 0.95 out |
| Long (20%) | 2 big lobes nearly opposite, radius 0.5 to 0.6, centred 0.55 to 0.7 out |
| Twin (28%) | An islet of radius 0.42 to 0.58, 1.45 to 1.7 out, joined by a causeway of sand hills (radius 0.17, 0.22 apart) |

- An island reaches at most 2.5 radii from its keep, stays 40 m inside the sea's edge, and leaves 15 m of open water to its share of the gap to each neighbour (Last Light counts at its largest, 2.34 radii). Positions, radii and seeds never change.
- Ships run aground on every hill; ghosts, escorts and support boats sail rings that follow the hills; landing boats make for the nearest beach; ships start at least 30 m beyond the far reach.

## Growing Last Light (code)
Buy land in the base panel (Defenses tab, Grow Last Light). Numbers in `LAND`.

| Plot | Price | Adds |
|---|---|---|
| Headlands (East Point, Barracks Point, West Point, Wreckers' Point) | 300, then 700, 1,200 (+10 ectoplasm) and 1,800 gold (+30 ectoplasm), by how many you own | 1 tower spot each |
| Lantern Islet, with its causeway | 2,200 gold and 60 ectoplasm; needs Last Light at level 2 | 2 tower spots and 1 mine spot |

No plot covers the dock, the barracks or the ship's starting point. Buying land never moves a defense.

## Placing defenses (code)
Choose Place (a type) or Move (a defense) in the base panel, or click a defense on Last Light in the base view to pick it up, then click a spot on Last Light; the marker shows the footprint and range ring, warm where allowed and red where not. Esc, or clicking the same defense again, puts it back. Spec: `free-placement`. Numbers in `PLACEMENT`.

| Rule | Number |
|---|---|
| Towers stand inside the beach, at least this far from its edge | 3 m |
| ...this far from the lighthouse, so none stands on the citadel | 12 m |
| ...and from each other | 6 m |
| Towers stay off the barracks and the dock | 6.5 m and 5 m round them |
| Mines float this far outside the hull line, and this far apart | 4 to 30 m, 6 m |
| Moving a defense costs | nothing |

Spots still have a limit by home level (6, 9 and 12 towers; 3, 4 and 5 mines) plus land. Defenses built before placement keep their slot positions.

## Fleet and ship classes (code)
A captain owns up to **4 ships**, sails one as the **flagship** and up to **2 as escorts**. A new captain has one brig. Build ships at the shipwright; choose the flagship and which ships sail there too. **How they look** (fleet spec, looks only): every ship has railings, a painted wale, a crow's nest and masthead pennants; a brig adds a raised forecastle and quarterdeck; a galleon a forecastle, a two-tier stern castle with lit windows and a second, lower row of guns. They are our own models, built in code after the owner's two reference ships.

| Class | Hull | Speed | Turning | Broadside | Room aboard | Price |
|---|---|---|---|---|---|---|
| Sloop (one mast) | ×0.75 | ×1.18 | ×1.3 | −1 shot a side | −3 | 800 gold |
| Brig (two masts) | ×1 | ×1 | ×1 | standard | +0 | 1,200 gold |
| Galleon (three masts) | ×1.45 | ×0.82 | ×0.75 | +2 shots a side | +6 | 2,600 gold + 80 ecto |

**Escorts** start beside the flagship, sail a ring 22 m off the shore and fire a volley (3 shots, +/− their class's change, level-1 cannon damage) every 2.6 s at the nearest enemy structure or revealed ghost ship. They never fire at troops. Towers and ghost ships fire back; an escort that sinks (health 110 / 150 / 230 by class) is back for the next battle. In a siege they defend Last Light.

**New weapons** (shipwright, three levels; the new captain's trial lends both):
- **Harpoon Gun (H):** one heavy bolt, 40 / 55 / 75 damage, at the lock or the nearest target within 95 m in any direction, every 6 s. 75% damage to ghosts. 550 gold, then 1,100 + 30 ecto / 2,200 + 70 ecto.
- **Rocket Volley (V):** 6 rockets of 10 / 14 / 18 damage with 3 m splash on an area 25 to 85 m off, every 12 s. Half damage to ghosts; also hurts enemy troops ashore. 650 + 10 ecto, then 1,300 + 40 / 2,500 + 90.

## Raids (asynchronous multiplayer)
- **Toughness:** every raid target shows 1 to 5 red stars from its rating (each defense counts its level, the home level counts double): up to 6 is 1 star, 14 is 2, 24 is 3, 38 is 4, more is 5. Haunted forts show one star per fort level.
- **Finding captains:** search the raid list by username. When someone raids you, your log names them with a **Raid back** button; raiders get no protection, so revenge is always open.
- You attack a saved copy of another player's island. Its defenses fight on their own.
- The client sends the seed and your inputs. The server replays the battle and rejects any result that doesn't match.
- After being raided, an island gets **4 hours** of protection. The owner reads a raid report later.

## The demo for guests (code)
For guest accounts only, so a judge sees the whole game in minutes (`DEMO`, `.kiro/specs/guest-demo`).
- **The demo base:** every new guest's Last Light starts at level 3 with all five plots of land, 16 of its 18 tower spots built (6 Cannon Towers, 5 Spirit Lanterns, 5 Bone Catapults, 60% of them at level 3 and the rest at level 2) and 5 of its 6 mine spots (level 2), spread over every hill by the placement rules. Two tower spots and one mine spot are left free to build on.
- **The demo fleet:** a galleon flagship with a brig and a sloop as escorts; hull, cannons and Salt Shot at level 3, every other weapon at level 2 and two support boats; 20 troops aboard (one of every kind) and 13 ashore; 4,000 gold and 300 ectoplasm; no trial.
- **Demo islands:** three big bases run by the game, each with its own coastline: Rhea Thorne (12 towers, 4 mines, 16 defenders ashore), Silas Wake (15 towers, 5 mines, 22 defenders) and Bess Harrow (18 towers, 6 mines, 28 defenders). Only demo guests see and raid them, at the top of the raid list. Their storage is like a level 3 rival's, and they are never protected, so every demo guest can raid them at any time.
- **Kept apart:** demo guests raid demo islands, rivals and other demo guests only. Other captains never see or raid demo guests, and demo guests stay off other captains' leaderboards.
- **Signing up:** a demo guest who signs up starts fresh, like every captain who started before the demo (level 1, one Cannon Tower, 600 gold, a brig). The demo base stays with guests.
- `?fresh` in the address makes a new guest with the fresh start instead (for tests).

## The ghost fleet and the Blood Moon (code)
- Every **14 minutes** (counted from the Unix epoch) the moon turns red for **6 minutes**, for every player at once. The sky, sea and fog turn red and the fog thickens.
- When the Blood Moon rises, the fleet sails for **your** Last Light: a warning and a **20 s** countdown, then the siege (or press "Defend now"). After a siege the island **rests for 6 minutes**, so each Blood Moon brings one siege and the next one still comes.
- Fleet size: **2** ships, **+1 per 150 cursed gold** you hold, **+1 per home level above 1**, up to 8. Fleet level: your home level, **+1 per 3 sieges repelled**, up to 5.
- Each ghost ship sunk pays **40 cursed gold and 8 ectoplasm** and 5 infamy. If the ghosts destroy part of the island they take up to 30% of storage by destruction, cursed gold first.
- **"Summon the Blood Moon"** (HUD and title screen) raises a personal Blood Moon at once, for judges and the impatient; the fleet arrives **15 s** later (time to read the bargains; "Defend now" skips the wait). Once every 2 minutes.

## Cursed gold (code)
- Ghost loot is cursed gold. It counts as gold for building and is spent first, but every 150 held adds a ship to the next fleet.
- The chapel (base panel) takes all your cursed gold and returns it as plain gold after **10 minutes**.

## Davy Jones' Locker (code)
- When your ship sinks (in a fort battle, a raid or a siege), you wake on the seabed. While it lies there you can't capture, raid or fight a siege, and the ghost fleet leaves Last Light alone.
- **Escape:** solve a Lantern Lines puzzle within **90 s** and you wash up beside Last Light with nothing lost. If time runs out or you give up, the sea takes **20% of your gold** (cursed gold first), and you still wash up.
- **Pay the Ferryman:** **30 ectoplasm** and you go at once.
- The server issues each escape puzzle as a single-use ticket and checks the answer itself.

## Blood Moon bargains (code)
When the ghost fleet is sighted, the captain may strike **one bargain** for that Blood Moon:
- **The Drowned King's Plunder:** ghost shots hit **2x** as hard this siege, and the wrecks pay **2x** cursed gold and ectoplasm.
- **Dry Powder:** pay **10%** of your gold now (cursed gold first); your towers reload in **65%** of their time this siege.
- **The Veil:** the fleet passes Last Light by this Blood Moon; your next capture or raid starts with **70%** of the hull.

## Captain's powers (code)
Pick one at Last Light (base panel, Captain tab), free to change; press **X** in battle. Every power recharges in **40 s** and is spent only when it does something.
- **Dead Man's Call:** your fallen troops (never Deckhands) rise as ghosts at **60%** health for **12 s**, once each. They still count as lost.
- **Will-o'-Wisp:** a false light **30 m** out to sea; for **7 s** towers and ghost ships aim at it instead of your ship.
- **Black Spot:** the locked target (or the nearest enemy within **110 m**) takes **2x** damage for **10 s**. Captains from before powers have this one.

## The open sea (code)
- **Fog banks:** **6** banks, **70 to 120 m** across, drift round Last Light at **1.5 to 3.5 m/s**, 300 to 880 m out. Inside one the fog thickens. In each **5-minute round** half of them hide a **ghost ambush** that rises when you sail **60%** of the way to the heart. Faint green ghost-lights give an armed bank away within 120 m of its edge.
- **Flare (F at sea):** lights **260 m** of sea for **8 s**, every **20 s**: armed banks glow bright, and drifters and treasure marks show.
- **Ambushes** are fought round a bare reef (16 m): **2 to 3** ghost ships at level **1 to 3** by how far out the sea is. No keep, no towers, no landing; the ghosts hunt you anywhere. Each wreck pays the usual loot; sinking them all adds **60 gold**. Retreat sails clear. Time limit 2:00.
- **Mary Celeste drifters:** **3** a round, circling slowly on 40 m loops at least 90 m off any island; seen within 120 m or under a flare. Board within **24 m** (press 1), once each: **50%** loot (80 to 220 gold, 6 to 18 ectoplasm), **25%** a treasure map, **25%** a ghost crew (an ambush). Each shows its captain's last log entry.
- **Treasure maps:** hold up to **3**. From drifters, captured forts (**40%**), raids with stars (**25%**) and treats (**30%**). A map reads as a riddle: a compass bearing and rough distance from Last Light, the island's name with letters torn out, and which shore. Within **30 m** of the spot press **2** to dig: **1 to 3** guardian ghosts (level 1 to 3 by fort level) rise. Win for the chest: **250 / 350 / 480 / 650 / 900** gold and **15 / 20 / 30 / 40 / 55** ectoplasm by fort level. Lose and the map stays.

## The kraken (code)
- A shared clock: an **11-minute** period, shifted **5 minutes** from the Blood Moon's, with a kraken in **70%** of windows, up for **2:30**. One fight per captain per window; the title screen has a practice fight.
- Level = home level + 1 per 2 krakens slain (at most 5). Tentacles: **4 / 5 / 6 / 7 / 8**, health **90 / 120 / 150 / 185 / 220**. The first rises after 3 s, then one every **7 s**, just off the shore beside a tower.
- A risen tentacle squeezes the nearest standing structure (**5 to 13** damage a second; the keep only once nothing else stands) and slaps the nearest of your ships within **16 m** every 3 s (**10 to 22**). Your guns and towers hurt it as living flesh; the mortar and rockets aim at tentacles by themselves.
- Win by cutting every tentacle: **250 / 350 / 450 / 600 / 800** gold and **30 to 80** ectoplasm, 25 infamy, and the kraken costumes. Lose when the lighthouse falls. Time limit 3:00.

## Trick or Treat (code)
- In **60%** of 6-minute rounds a rival captain anchors off Last Light demanding **8%** of your gold (60 to 400, in tens).
- **Treat:** pay it, gain **3** infamy, and **30%** of the time they leave a treasure map.
- **Refuse:** their haunted crew raids Last Light: **2** ghost ships at your home level with 1 boarder each, 2:00. Sink both for **1.5x** the demand; lose the lighthouse and they take the demand.

## Ship costumes (code)
Looks only. Sails: canvas, black (free), patched (1 capture), skull and bones (1 raid won), bat-wing (5 ghost ships), kraken ink (1 kraken). Figureheads: none, skull (free), raven (3 captures), jack-o'-lantern (1 caller answered), drowned maiden (1 treasure), kraken (1 kraken). Hull paint: oak, tar black (free), bone white (1 siege held), drowned moss (1 drifter), gilded (3 bounties). Lanterns: amber, candlelight (free), pumpkin orange (1 treasure), witch violet (10 ghost ships). Lanterns stay warm or violet, never ghost green or enemy red.

## Bounties (code)
Three a day (UTC) from: sink 5 ghost ships, capture a fort, win a raid, hold a siege, board 2 drifters, dig up a treasure, beat a fog ambush, drive off the kraken, answer 2 callers. Each pays **120 to 300** gold and **10 to 30** ectoplasm, once. Only what happens after the day begins counts.

## If we are ahead of schedule
- **Possession:** a ghost crew member takes over one enemy tower per battle for 5 seconds.