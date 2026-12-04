# Requirements Document

## Introduction
Ship battles for Ghostlight Isles. One deterministic battle simulation serves three kinds of fight: capturing a haunted fort, raiding a rival's island, and defending Last Light from the ghost fleet. The server replays every battle from its setup and the player's recorded inputs, so the simulation must give identical results for identical inputs.

## Glossary
- **Battle**: one fight at an island at the centre of a round arena.
- **Assault**: the player's ship attacks an island's defenses (fort captures and raids).
- **Siege**: ghost ships attack the player's island; its defenses and the player's ship fight back.
- **Structure**: a defense or the island's keep (the lighthouse on a living island, the ghost light on a haunted one). Mines are defenses, but they never count toward destruction, stars or the end of a battle.
- **Veiled**: a ghost ship that is not revealed. Only Spirit Lanterns can aim at veiled ghosts.
- **Input events**: the player's input recorded as `[tick, rudder, sailLevel, flags]` whenever it changes. The fort-assault spec adds a fifth number, the locked target.
- **Simulation**: the pure battle rules in `src/sim/battle.ts`.
- **Renderer**: the battle view in `src/render/battleLayer.ts`.
- **Game**: the battle runner, keyboard and battle HUD in `src/game/` and `src/ui/`.
- **Arena**: the circle of radius `BATTLE.arenaRadius` around the island that a battle is fought in.
- **Ring**: the circle ghost ships sail round the island, `GHOSTS.orbitMargin` outside its collision circle.
- **Ghost fleet**: the ghost ships that attack Last Light in a siege.
- **Lantern light**: the circle round the player's ship in which ghosts are revealed: 20 m, 30 m with a living Navigator, 45 m with a ghost one (`BATTLE.navigatorRevealRadius`).
- **Gunner**: a crew member who shortens the reload (`WEAPONS.gunnerReload`). A ghost Gunner's cannonballs hit ghosts at full strength.
- **Ambush**: a fight at sea in a fog bank against ghost ships (sea-events spec), with no keep.
- **Loot coins**: gold coins drawn bursting from a structure the player breaks (Requirement 7). Drawn only; the gold paid is the fort's reward or the raid's loot.

## Requirements

### Requirement 1: Ship weapons
**User Story:** As a captain, I want broadsides, salt shot, witchfire and bats, so that I have tools for living and dead enemies.

#### Acceptance Criteria
1. WHILE the player holds Q (port) or E (starboard) and that side has reloaded, THE Simulation SHALL fire a broadside of `WEAPONS.cannon.balls[level]` shots at the nearest hostile target within range and within the side's firing arc, or straight out to the side when there is none.
2. WHEN a broadside fires, THE Simulation SHALL reload that side for `WEAPONS.cannon.reloadSeconds`, shortened by the Gunner.
3. WHERE Salt Shot is loaded (R toggles it), THE Simulation SHALL deal full damage and a slow to ghosts and 40% damage to living ships and structures.
4. WHEN the player presses F and the Witchfire Barrel is unlocked and ready, THE Simulation SHALL throw a barrel astern that becomes a burning zone damaging every hostile ship and structure inside it.
5. WHEN the player presses B and the Bat Swarm is unlocked and ready, THE Simulation SHALL reveal all ghosts and mines for the swarm's duration.

### Requirement 2: Island defenses
**User Story:** As an island owner, I want defenses that are strong against different threats, so that building a good base takes thought.

#### Acceptance Criteria
1. THE Simulation SHALL make Cannon Towers deal full damage to living ships and half damage to ghosts.
2. THE Simulation SHALL make Spirit Lanterns deal full damage to ghosts and 40% damage to living ships, and reveal every ghost within their range.
3. THE Simulation SHALL make Bone Catapults lob slow area shots at a target's current position, without leading it.
4. WHEN a hostile ship comes within a Jack-o'-lantern Mine's trigger radius, THE Simulation SHALL explode the mine, damaging hostile ships in range, and remove it.
5. THE Simulation SHALL let defenses other than Spirit Lanterns aim only at ghosts that are revealed.

### Requirement 3: Ghost ships
**User Story:** As a defender, I want ghost ships that circle my island and fire at it, so that sieges feel dangerous. As an attacker, I want a haunted island's own ghosts to come for me, so that harder forts feel dangerous too.

#### Acceptance Criteria
1. WHEN a siege starts, THE Simulation SHALL spawn the ghost fleet at the edge of the arena.
2. THE Simulation SHALL steer each ghost ship onto a ring around the island and fire at the nearest structure or the player's ship in range.
3. WHILE a ghost ship is slowed by Salt Shot, THE Simulation SHALL halve its top speed.
4. A ghost ship SHALL be revealed WHILE it is within range of a standing Spirit Lantern, within the player's lantern light, or the Bat Swarm is active.
5. WHEN an assault's setup includes ghost ships (a haunted fort's island ghosts), THE Simulation SHALL raise them on the ring around the island; they SHALL patrol the ring, hunt the player's ship WHILE it is within `GHOSTS.guardReach` of the ring, and fire only at the player's ship.
6. In an assault, THE Simulation SHALL let the player's weapons hit the island's ghosts, and SHALL never let the island's towers, mines or ghosts damage each other.

### Requirement 4: Ending and scoring
**User Story:** As a player, I want clear outcomes, so that I know what I won or lost.

#### Acceptance Criteria
1. THE Simulation SHALL end an assault when every structure is destroyed, the player's ship sinks, the player retreats, or the time limit passes.
2. THE Simulation SHALL end a siege when every ghost ship sinks, the keep is destroyed, or the time limit passes (the ghosts withdraw at dawn).
3. THE Simulation SHALL report destruction from 0 to 1, weighting the keep three times, and award stars: one for 50% destruction, one for destroying the keep, one for 100% destruction.
4. WHEN the player's ship sinks in a siege, THE Simulation SHALL keep running the battle with the island's defenses alone.

### Requirement 5: Determinism and replay
**User Story:** As the game server, I want to replay a battle from its inputs, so that results can't be faked.

#### Acceptance Criteria
1. THE Simulation SHALL produce identical states from the same setup and input events.
2. WHEN a battle played live is replayed from its recorded input events, THE Simulation SHALL produce the same final state.
3. THE Simulation SHALL sanitize input events: drop malformed ones, sort them by tick and clamp every value.
4. THE Simulation SHALL never raise a structure's or a ship's health during a battle.
5. THE Simulation SHALL keep every ship outside the island and inside the arena.

### Requirement 6: Battle view
**User Story:** As a player, I want to see the fight clearly, so that I can aim, dodge and understand what happened.

#### Acceptance Criteria
1. THE Renderer SHALL draw the island, its defenses and keep, ghost ships, shots in flight, burning zones, mines and explosions.
2. THE Renderer SHALL draw veiled ghosts faintly and revealed ghosts clearly, and hide unrevealed mines beyond 18 metres.
3. THE Game SHALL show health bars, the time left, both broadsides' reload, the loaded ammo and each ability's cooldown, in words as well as bars.
4. WHEN a battle ends, THE Game SHALL show the outcome, stars, destruction and rewards.
5. WHEN the player clicks a weapon on the battle HUD, THE Game SHALL fire it as a press of its key would, for one battle tick, through the same recorded input, so a judge who doesn't know the keys can fight and the click replays exactly like a key press. Each weapon SHALL say on hover that it can be clicked or keyed.

### Requirement 7: Loot coins
**User Story:** As a captain, I want gold coins to burst from what I break in a fort or a raid, so that I can see the loot I am fighting for. (The owner's Dec 4 request: the coin as loot after battles.)
#### Acceptance Criteria
1. WHEN a tower, a treasure vault or the keep is destroyed in an assault, THE Renderer SHALL burst gold coins from it: more for a higher-level tower, more again for a vault and most for the keep.
2. WHILE a siege or an ambush is fought, THE Renderer SHALL burst no coins, and a mine or a powder keg SHALL never burst coins.
3. THE coins SHALL arc out, spin, land and be gone within `LOOT_COINS.life` seconds, never under the ground beneath them and never further than `LOOT_COINS.reach` from what burst, so they never hide the fight.
4. THE coins SHALL be drawn only: battles, rewards and replays SHALL not change. They SHALL cost no draw call while none is out, and one (plus one in the shadow pass) while some are.

## Out of scope
- Battles between two live players. A raid is fought against a saved copy of the defender's island (raids spec), and live ship-to-ship play is out until after the hackathon.
- Ships hitting each other. Only the island and the arena's edge are solid; ships pass through each other.
- Boarding or capturing ships.
- Line of sight. Guns fire over the island at anything in range; only the reveal rules hide ghosts.
- Wind and waves. Neither changes a ship's speed or a shot's flight.
- Resuming a battle. A battle left unfinished, because the page was closed or reloaded, is lost; the server keeps only the latest battle it handed out.
