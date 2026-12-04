# Design Document

## Overview
Two pieces: `mapView(state, size)` in `src/ui/mapView.ts`, a pure function from a battle state to what the map draws, and `BattleMap` in `src/ui/battleMap.ts`, which draws that on a 2D canvas inside the battle HUD. The battle state is only read, so nothing about battles or replays changes.

## Data
- `MapView` `{ size, scale, centre, land, wallRadius, markers, arrows, counts }`, all in canvas pixels with (0, 0) at the top left and north up: world x goes right and world z goes down (north is −Z).
- `MapMarker` `{ kind: 'troop' | 'captain' | 'ship' | 'boat' | 'tower' | 'store' | 'keep' | 'mine', team: 'mine' | 'enemy' | 'ghost', x, y, heading?, dim? }`.
- `MapArrow` `{ team: 'enemy' | 'ghost', x, y, angle }`: on the map's edge, `angle` pointing out at the ship.
- `MapCounts` `{ yours, aboard, yourShips, theirs, theirShips }`.
- No battle or save data is added.

## Rules (in the order `mapView` runs)
1. Your side is `'island'` in a siege and `'player'` otherwise, as `captainSide` says.
2. Map range: the island's farthest land (`farReach` over its shape, or its radius) times `MAP.rangeFactor` (1.1) plus `MAP.rangeMargin` (30 m), so ships circling the island stay on the map. `scale` = (size / 2 − `MAP.edgePixels`) / range.
3. Land: the island's beach discs from `landDiscs(radius, shape, 1)`, or one disc of its radius. The wall ring is `state.wallRadius` when it is above 0.
4. Structures: every structure except mines; `keep` for the keep, `store` for vaults and powder stores, `tower` for the rest; team `mine` in a siege, else `ghost` on a haunted island and `enemy` on a living one; `dim` when destroyed. Mines only while `isMineVisible` and standing.
5. Ships: your flagship while afloat, each escort and support boat afloat (team `mine`, with heading); each ghost ship afloat and not hidden: a marker when within range, an edge arrow otherwise.
6. Troops: every living troop. Those not hostile to your side (`hostile` in `troops.ts`) are `mine` (the captain is `captain`), so in a siege a landed party fights for Last Light; the hostile are `ghost` when their type is a ghost type or their side is `'ghost'`, else `enemy`.
7. Counts: `yours` = living troops not hostile to your side, except the captain, `aboard` = the party still aboard (0 in a siege), `yourShips` = flagship, escorts and boats afloat, `theirs` = hostile living troops, `theirShips` = ghost ships afloat, hidden or not.
8. Numbers: `MAP` in `mapView.ts` holds the range factor and margin, the edge inset and the redraw rate. They only change what is drawn, never a battle, so they stay out of `balance.ts`.

## Server and client
- Client only. `BattleHud` puts the map at the top of the right column, above Retreat and the weapons, and draws it from the battle state every frame it is shown, at most `MAP.redrawsPerSecond` times a second.
- The canvas is sized in CSS pixels times the device pixel ratio, so it stays sharp.

## Error handling
- Nothing to refuse: the map reads a battle state the game already trusts. A battle with no island (an ambush) draws only the sea, the ships and the counts.

## Replays
- `mapView` only reads the state; no setup field, random stream or id is added, so every battle replays exactly as before.

## Correctness properties
**Property 1: The counts are the battle's.** *For any* battle (fort, raid, siege, kraken or ambush) played for any number of ticks with any inputs, the map's counts equal a count made straight from the state by the rules above. Validates Requirements 2.1, 2.2.
**Property 2: Everything stays on the map.** *For any* such battle and map size from 120 to 400 px, every marker and edge arrow lies inside the map, and each visible ghost ship is a marker exactly when it is within the map range and an edge arrow pointing at it otherwise. Validates Requirements 1.1, 1.3.
**Property 3: The fog keeps its secrets.** *For any* such battle, no marker or arrow stands for a hidden ghost ship or a hidden mine. Validates Requirements 1.4.

## Testing strategy
- `src/ui/mapView.test.ts`: fast-check builds fort battles, demo raids, sieges, kraken nights and ambushes as `victory.test.ts` does, plays 0 to 1,200 ticks of random sailing, broadsides, landings and walking with `stepBattle`, and checks the properties (30 runs each, since every run plays a battle). An example checks the north-up mapping: a ship due east of the island is drawn right of the centre.
- The smoke test checks that the map shows in a fort battle with both counts filled in, and the draw-call budget is unchanged.
