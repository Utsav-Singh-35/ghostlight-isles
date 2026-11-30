# Requirements Document

## Introduction
Blood Moon bargains turn the Blood Moon from a timer into a decision. When the ghost fleet is sighted, the captain may strike one bargain for that Blood Moon: more loot for more danger, faster towers for gold, or safety now for a curse later. The server records the bargain and builds it into the siege it creates, so the replay includes it.

## Glossary
- **Bargain**: The Drowned King's Plunder (`plunder`), Dry Powder (`gunpowder`) or The Veil (`veil`).
- **Moon key**: which Blood Moon a bargain belongs to: `s<summonedUntil>` for a summoned moon, `m<index>` for the shared one (`moonKey`).
- **Curse**: the Veil's price. Each cursed attack (`Profile.cursed`) starts short of hull.
- **Modifiers**: the changes a bargain or curse makes to one battle (`BattleSetup.modifiers`).

## Requirements

### Requirement 1: Striking a bargain
**User Story:** As a captain, I want to choose how this Blood Moon goes, so that the siege is my decision.
#### Acceptance Criteria
1. WHILE the ghost fleet is on its way, THE Game SHALL offer the three bargains with their gains and costs in plain words, and a "No bargain" choice that hides the offer for that Blood Moon.
2. THE Server SHALL accept one bargain per Blood Moon, only while the fleet may still sail, and IF a bargain is unknown, already struck or out of time, THEN it SHALL refuse with a reason and change nothing.
3. WHEN Dry Powder is struck, THE Server SHALL charge exactly 10% of the captain's gold, rounded down, cursed gold first.
4. WHEN The Veil is struck, THE Server SHALL stop the fleet coming this Blood Moon (ending a summoned moon), let the island rest at least `BLOOD_MOON.restMinutes` (5 minutes), and add one cursed attack.
5. THE Server SHALL write a report of the bargain to the Captain's Log.

### Requirement 2: What a bargain does
**User Story:** As a captain, I want each bargain to change the fight clearly, so that I can weigh it.
#### Acceptance Criteria
1. WHILE The Drowned King's Plunder holds, THE Siege SHALL double the ghost ships' shot damage, and THE Server SHALL double the cursed gold and ectoplasm their wrecks pay.
2. WHILE Dry Powder holds, THE Island's towers SHALL reload in 65% of their usual time in the siege.
3. WHEN a cursed captain starts a capture or a raid, THE Battle SHALL start their ship at 70% of its hull, and THE Server SHALL use up one cursed attack.
4. Sieges without a bargain, and every setup from before bargains, SHALL play exactly as before.

## Out of scope
- Bargains for raids between players, or more than one bargain per moon.
- Bargaining in words with ghost captains (kept for after the hackathon).
