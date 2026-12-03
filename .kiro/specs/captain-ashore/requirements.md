# Requirements Document

## Introduction
The captain is the player's own character: a pirate captain with a tricorn hat, a cutlass and a parrot, who stands at the wheel of the flagship. The player can take him ashore, walk him round their own islands at sea, and lead the fight on foot in a battle. In a battle he fights on after his ship sinks, so an assault ends only when the whole attacking side is beaten. It serves players who want a hero to play, and judges, who see a character, not only a ship.

## Glossary
- **Captain**: the player's character. In a battle he is a troop of type `captain` while ashore; at sea he is a walker on an island.
- **Helm**: the flagship's wheel. The captain stands there while aboard.
- **Jolly boat**: the small boat that rows the captain between the ship and a beach.
- **Place**: where the captain is: `aboard`, `rowing` (to the beach), `ashore`, `returning` (to the ship) or `fallen`.
- **Beach**: the ground troops may stand on, within `TROOPS.beach` of an island's radius.
- **Shore band**: the outer `CAPTAIN.shoreBand` metres of the beach, where the jolly boat can pick him up.
- **Walk code**: the input's walking direction: 0 for standing still, or 1 to `CAPTAIN.walkDirections` for a compass direction.
- **Strike**: one swing of the captain's cutlass.
- **Attacking side**: in an assault, the flagship, its escorts, the captain and the landing party.
- **Old setup**: a battle setup without the `captain` field, from before this system.

## Requirements

### Requirement 1: The captain at the helm
**User Story:** As a player, I want to see my captain at the wheel, so that I know who I am playing.
#### Acceptance Criteria
1. WHILE the captain is aboard, THE Renderer SHALL draw him at the flagship's wheel, at sea and in battle, in place of the plain helmsman.
2. THE Captain's model SHALL be a GLB of at most 300 KB under `public/models/`, with a CC0, CC-BY, OFL or MIT licence listed in `Documents/credits.md`.
3. IF the model cannot be loaded, THEN THE Game SHALL play on without him and log one error; nothing else SHALL fail.
4. THE Renderer SHALL play his idle, running, strike, fall and wave animations to match what he does, and SHALL draw him with a blue ring underfoot while ashore, like the player's troops.
5. WHILE the captain is on foot or in the jolly boat, at sea or in a battle, THE Camera SHALL follow him from above the ground he stands on, SHALL never go below the land under it, and SHALL rise over any hill that would come between it and him.

### Requirement 2: Going ashore at sea
**User Story:** As a player, I want to land my captain on my islands and walk around them, so that the world feels like a place.
#### Acceptance Criteria
1. WHEN the ship is within `CAPTAIN.seaLandReach` of the shore of Last Light or a captured island and the player presses J (or the prompt's button), THE Game SHALL row the captain to the nearest point of the beach (for `CAPTAIN.rowSeconds`, or the distance over `CAPTAIN.rowSpeed` when that is longer) and then give the player control of him.
2. WHILE the captain is away from the ship at sea, THE Ship SHALL furl her sails and hold where she is.
3. WHILE the captain is ashore at sea, THE Captain SHALL walk at `CAPTAIN.speed` in the direction W, A, S and D point relative to the camera, and SHALL stay on the island's beach and outside `CAPTAIN.keepRadius` of its centre.
4. WHEN the captain is in the shore band and the player presses J, THE Game SHALL row him back aboard on the same terms and give the player the ship again.
5. IF the island is haunted, THEN THE Game SHALL refuse to land him and say "The dead hold this shore. Take the fort first."
6. THE Context prompt SHALL show "J Go ashore" near such a shore, "J Back to the ship" while he is in the shore band, and "Walk to the shore to go back aboard" while he is inland.
7. WHILE the captain is ashore on Last Light, THE Captain SHALL stay at least each landmark's `walkRadius` (`HOME_LANDMARKS`: the barracks yard) from its centre and at least `CAPTAIN.towerClear` from every tower, and WHILE he is ashore on a captured island he SHALL cross its fort wall only through the open gate. (The owner's report, Dec 3: he walked through the barracks and the towers.)
8. IF something stands where the captain already is (a tower built on his spot), THEN THE Captain SHALL be able to walk out of it, and SHALL walk into nothing else.

### Requirement 3: Going ashore in battle
**User Story:** As a captain in a battle, I want to lead the landing myself, so that I can fight where it matters.
#### Acceptance Criteria
1. WHEN the player presses J in an assault or a siege while the captain is aboard, the ship is afloat and she is within reach of the shore (`TROOPS.landReach`, or `TROOPS.boatLandReach` with a support boat afloat), THE Battle SHALL send him rowing to the beach point nearest the ship.
2. WHEN the jolly boat reaches the beach, THE Battle SHALL put the captain ashore there as a troop of his side (the party's side in an assault, the garrison's in a siege) with the health he had when he left.
3. WHILE the captain is rowing, ashore or returning, THE Ship's helm SHALL be unmanned: her sails SHALL furl, and her guns, her weapons and the captain's power SHALL not fire. Escorts, support boats and Deckhands SHALL carry on as before.
4. WHEN the player presses J while the captain is alive in the shore band and the ship is afloat, THE Battle SHALL take him off the island and row him back aboard, keeping his health.
5. IF J is pressed when none of those hold (out of reach, ship sunk, captain inland or fallen, an ambush, an old setup), THEN THE Battle SHALL change nothing.
6. WHILE the captain is rowing, nothing SHALL be able to hit him.

### Requirement 4: Fighting on foot
**User Story:** As a captain ashore, I want to cut my way to the keep, so that the fight on the island is mine to win.
#### Acceptance Criteria
1. WHILE the captain is ashore, THE Battle SHALL move him at most `CAPTAIN.speed` metres a second (slowed like any troop by a Drowned Grabber) in the input's walk direction, keep him on the beach and out of standing structures, and never let him through a standing wall except by the open gate.
2. WHEN the player holds Space and the cutlass is ready, THE Captain SHALL face the nearest enemy within reach (or keep his facing), strike every enemy troop within `CAPTAIN.reach` inside `CAPTAIN.arc` of where he faces for `CAPTAIN.strikeDamage`, and deal `CAPTAIN.structureDamage` to the nearest enemy structure or gate in that reach and arc; the cutlass SHALL then need `CAPTAIN.strikeSeconds` to be ready again.
3. THE Captain's strikes SHALL never hurt his own side.
4. WHILE the captain is ashore, enemy troops and towers SHALL be able to attack him like any troop of his side, and his side's Surgeons SHALL heal him.
5. WHEN the captain's health reaches 0, THE Captain SHALL fall for the rest of the battle; IF the ship is afloat, THEN the crew SHALL take the helm, so the player commands the ship again (the captain's power stays silent).
6. THE Battle result's lost troops SHALL never include the captain.

### Requirement 5: Abandoning ship
**User Story:** As a captain whose ship goes down, I want to swim for it and fight on, so that one bad volley doesn't end the battle.
#### Acceptance Criteria
1. WHEN the flagship sinks with a captain aboard or returning, THE Battle SHALL put him in the jolly boat on the same tick, rowing to the beach point nearest the wreck, for `CAPTAIN.rowSeconds` or the distance over `CAPTAIN.rowSpeed`, whichever is longer.
2. WHEN the flagship sinks in an assault with a captain while the landing party is still aboard and has not landed, THE Battle SHALL row the party (not the Deckhands) ashore beside him on the same terms.

### Requirement 6: Fighting to the last
**User Story:** As a raider, I want the battle to last while anyone of mine still fights, so that a sunk ship isn't the end.
#### Acceptance Criteria
1. WHILE any of the attacking side fights on (the captain rowing, ashore or returning; a troop of the party alive ashore; the party rowing in; an escort afloat), THE Battle SHALL NOT end because the flagship sank.
2. WHEN the flagship is sunk and none of the attacking side fights on, THE Battle SHALL end with the reason `sunk`.
3. THE Battle SHALL still end `destroyed` when every structure that counts is down, `time` at dawn, and `retreat` when the player retreats, whoever is ashore.
4. WHILE the flagship is sunk in a siege, THE Game SHALL fast-forward only when the captain is not fighting ashore.

### Requirement 7: Fair play and old battles
**User Story:** As a defender, I want battles with a captain checked like any other, so that nobody can fake one.
#### Acceptance Criteria
1. THE Input SHALL carry the walk code and the J and Space flags in each tick's input event, and THE Server SHALL replay battles with a captain exactly from the setup and the recorded events.
2. THE Battle SHALL clean untrusted input: a walk code SHALL be a whole number from 0 to `CAPTAIN.walkDirections`, anything else SHALL count as standing still, and events with four, five or six numbers SHALL be read; any other shape SHALL be dropped.
3. Old setups SHALL play exactly as before: the captain's flags and walk codes SHALL do nothing in them, and the battle SHALL end when the ship sinks.
4. THE Server SHALL give every capture, raid, siege, kraken fight and trick the captain; ambushes at sea SHALL have none.

## Out of scope
- The captain fighting at sea in an ambush, or swimming under player control.
- Landing on haunted islands outside a battle, or digging treasure on foot.
- Upgrading the captain, other captain models, or ranged weapons for him.
- Two players' captains meeting.
