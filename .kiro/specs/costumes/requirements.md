# Requirements Document

## Introduction
Ship costumes give the Costume Contest category something to see: sails, a figurehead, hull paint and lantern colour, unlocked by playing. They are looks only, so battles stay fair. Every lantern colour stays warm or violet, never ghost green or enemy red, so the colour code still reads at a glance.

## Glossary
- **Part**: sails, figurehead, hull paint or lanterns (`CostumeSlot`).
- **Option**: one look for a part, such as black sails or a raven figurehead.
- **Unlock**: the stat count an option needs (for example 1 kraken driven off); options with none are free.
- **Default look**: canvas sails, no figurehead, oak paint, amber lanterns.
- **Wardrobe**: the Captain tab's list of parts and options in the base panel.

## Requirements

### Requirement 1: Choosing a look
**User Story:** As a captain, I want to dress my ship for the night, so that it feels like mine and shows what I have done.
#### Acceptance Criteria
1. THE Wardrobe SHALL list every option for each part, mark the one worn, and say what unlocks each locked one in plain words.
2. WHEN the captain picks an unlocked option, THE Server SHALL save it, free, and change only that part.
3. IF the part or the option is unknown, or the option is locked, THEN THE Server SHALL refuse with a reason and change nothing.
4. Captains saved before costumes, and any saved option that is unknown or locked, SHALL show the default look for that part.

### Requirement 2: Showing it
**User Story:** As a player, I want the costume to show everywhere my ship does, so that it is worth choosing.
#### Acceptance Criteria
1. THE Captain's ship SHALL show its costume at sea, at Last Light and in battle: the sail colour and pattern, the figurehead, the hull paint and the lantern colour (including the lantern's light on the sea).
2. Costumes SHALL never change any battle number: the loadout SHALL be the same whatever the costume.
3. THE Lantern options SHALL stay warm or violet, so living ships never glow ghost green or enemy red.

## Out of scope
- Costumes for escorts (they fly your blue flag instead), troops or Last Light.
- Buying costumes with gold.
