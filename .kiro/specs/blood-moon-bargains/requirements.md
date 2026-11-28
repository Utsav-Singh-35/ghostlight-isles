# Requirements Document

## Introduction
Blood Moon bargains: when the ghost fleet is sighted, the captain can strike one bargain for that Blood Moon. The Blood Moon becomes a choice instead of only a timer.

## Glossary
- **Bargain**: The Drowned King's Plunder, Dry Powder or The Veil.
- **Curse**: the Veil's price, a cursed start to the next capture or raid.

## Requirements

### Requirement 1: Striking a bargain
**User Story:** As a captain, I want to choose how this Blood Moon goes, so that the siege is my decision.
#### Acceptance Criteria
1. WHILE the ghost fleet is on its way, THE Game SHALL offer the three bargains with their gains and costs in plain words.
2. THE Server SHALL accept one bargain per Blood Moon, only while the fleet may still sail, and refuse anything else with no change.
3. Dry Powder SHALL cost exactly 10% of the captain's gold (cursed gold first) when struck.
4. The Veil SHALL stop the fleet coming this Blood Moon and curse the captain's next capture or raid.

### Requirement 2: What a bargain does
**User Story:** As a captain, I want each bargain to change the fight clearly, so that I can weigh it.
#### Acceptance Criteria
1. The Plunder SHALL double ghost ships' damage in the siege and double the cursed gold and ectoplasm the wrecks pay.
2. Dry Powder SHALL make the island's towers reload in 65% of their time in the siege.
3. A cursed capture or raid SHALL start with 70% of the ship's hull, and SHALL use up the curse.
4. Sieges without a bargain, and older setups, SHALL play exactly as before.
