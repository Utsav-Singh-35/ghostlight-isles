import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAPTAIN, DEMO, WORLD } from './balance';
import { crewOf, slotsFor } from './base';
import { FLAG, runBattle, type BattleSetup, type BattleState, type InputEvent } from './battle';
import { demoIsland, demoIslandSetup, demoProfile } from './demo';
import { fortDifficulty, fortSetup } from './layout';
import { createProfile, loadoutOf, type Profile } from './profile';
import { hashSeed } from './rng';
import { ambushSetup } from './sea';
import { homeShape } from './shape';
import { battleWon, celebrants } from './victory';
import { generateWorld } from './world';

const world = generateWorld(hashSeed('ghostlight-2026'));
const forts = world.islands.filter((i) => i.kind === 'haunted' && fortDifficulty(i) <= 2);
const captains: readonly Profile[] = [createProfile('aaaaaaaaaaaaaaaa', 'New', '', 0), demoProfile('0123456789abcdef', 'Demo', 0)];
const islands = DEMO.islands.map(demoIsland);
type Kind = 'fort' | 'raid' | 'siege' | 'kraken' | 'ambush';

/** A siege of a captain's Last Light, as the server builds one, with a short night. */
function siegeOf(p: Profile, seed: number, fleet: number, kraken: number): BattleSetup {
  const slots = slotsFor(p.homeLevel, p.land);
  const shape = homeShape(p.land);
  return {
    seed,
    mode: 'siege',
    island: { radius: WORLD.homeIslandRadius, living: true, level: p.homeLevel, seed: 12345, slotCount: slots.towers, mineSlotCount: slots.mines, ...(shape ? { shape } : {}) },
    defenses: p.defenses,
    loadout: loadoutOf(p),
    fleet: { count: fleet, level: 1 + (seed % 2) },
    timeLimitSeconds: 45,
    party: crewOf(p).ship,
    garrison: crewOf(p).island,
    boarders: 1 + (seed % 2),
    captain: true,
    ...(kraken ? { kraken: { level: kraken } } : {}),
  };
}

const battle = fc
  .record({
    kind: fc.constantFrom<Kind>('fort', 'raid', 'siege', 'kraken', 'ambush'),
    seed: fc.integer({ min: 1, max: 0x7fffffff }),
    who: fc.integer({ min: 0, max: captains.length - 1 }),
    pick: fc.nat(),
    fleet: fc.integer({ min: 1, max: 3 }),
  })
  .map(({ kind, seed, who, pick, fleet }) => {
    const p = captains[who]!;
    const party = crewOf(p).ship;
    const short = (s: BattleSetup): BattleSetup => ({ ...s, timeLimitSeconds: 45 });
    if (kind === 'fort') return short(fortSetup(forts[pick % forts.length]!, loadoutOf(p), seed, party));
    if (kind === 'raid') return short(demoIslandSetup(islands[pick % islands.length]!, loadoutOf(p), seed, party));
    if (kind === 'siege') return siegeOf(p, seed, fleet, 0);
    if (kind === 'kraken') return siegeOf(p, seed, 0, 1 + (pick % 2));
    return short(ambushSetup(seed, loadoutOf(p), { count: fleet, level: 1 }));
  });

/** Sailing, broadsides, landing the party, J and Space, and walking, in segments. */
const plan = fc.array(
  fc.record({
    ticks: fc.integer({ min: 10, max: 150 }),
    rudder: fc.constantFrom(-1, 0, 1),
    sail: fc.integer({ min: 0, max: 2 }),
    flags: fc.subarray([FLAG.port, FLAG.starboard, FLAG.land, FLAG.captain, FLAG.strike, FLAG.salt, FLAG.barrel, FLAG.mortar]).map((f) => f.reduce((a, b) => a | b, 0)),
    walk: fc.integer({ min: 0, max: CAPTAIN.walkDirections }),
  }),
  { minLength: 6, maxLength: 30 },
);

function play(setup: BattleSetup, segments: ReadonlyArray<{ ticks: number; rudder: number; sail: number; flags: number; walk: number }>): BattleState {
  const events: InputEvent[] = [];
  let tick = 1;
  for (const s of segments) {
    events.push(s.walk ? [tick, s.rudder, s.sail, s.flags, 0, s.walk] : [tick, s.rudder, s.sail, s.flags, 0]);
    tick += s.ticks;
  }
  return runBattle(setup, events);
}

/** The result card's rule, written out kind by kind. */
function cardSaysWin(s: BattleState): boolean {
  const r = s.result!;
  if (s.setup.mode === 'ambush') return r.reason === 'repelled';
  if (s.setup.mode === 'siege') return s.setup.kraken ? r.reason === 'repelled' : !r.keepDestroyed;
  return s.setup.island.living ? r.stars > 0 : r.keepDestroyed;
}

describe('victory spec: who celebrates', () => {
  // Feature: victory, Property 1. Validates: Requirements 1.1, 1.3, 1.4
  it('Property 1: only a win is celebrated, and the card agrees', () => {
    fc.assert(
      fc.property(battle, plan, (setup, segments) => {
        const s = play(setup, segments);
        const won = battleWon(s.setup, s.result!);
        if (won !== cardSaysWin(s)) return false;
        return won || celebrants(s).length === 0;
      }),
      { numRuns: 30 },
    );
  }, 120_000);

  // Feature: victory, Property 2. Validates: Requirements 1.2
  it('Property 2: exactly the living winners celebrate', () => {
    let wonWithTroops = 0;
    fc.assert(
      fc.property(battle, plan, (setup, segments) => {
        const s = play(setup, segments);
        if (!battleWon(s.setup, s.result!)) return true;
        const sides = s.setup.mode === 'siege' ? ['player', 'island'] : ['player'];
        const living = s.troops.filter((t) => sides.includes(t.side) && !t.dead && t.hp > 0).map((t) => t.id).sort((a, b) => a - b);
        const cheering = celebrants(s);
        if (cheering.length > 0) wonWithTroops++;
        if (JSON.stringify(cheering) !== JSON.stringify(living)) return false;
        // No ghost, no fallen troop, and the captain only while he stands ashore.
        const byId = new Map(s.troops.map((t) => [t.id, t]));
        if (cheering.some((id) => byId.get(id)!.side === 'ghost' || byId.get(id)!.dead)) return false;
        const captain = s.troops.find((t) => t.type === 'captain');
        const ashore = s.captain?.place === 'ashore' && captain !== undefined && !captain.dead && captain.hp > 0;
        return ashore === (captain !== undefined && cheering.includes(captain.id));
      }),
      { numRuns: 30 },
    );
    // Some runs must win with troops standing, or the property says nothing.
    expect(wonWithTroops).toBeGreaterThan(0);
  }, 120_000);

  it('a lost battle celebrates no one, and a held demo base cheers with its garrison', () => {
    const lost = { ...fortSetup(forts[0]!, loadoutOf(captains[0]!), 7919, {}), timeLimitSeconds: 5 };
    const s = runBattle(lost, [[1, 0, 0, 0, 0]]);
    expect(battleWon(s.setup, s.result!)).toBe(false);
    expect(celebrants(s)).toEqual([]);
    const held = runBattle(siegeOf(captains[1]!, 613, 1, 0), [[1, 0, 0, FLAG.port | FLAG.starboard, 0]]);
    expect(battleWon(held.setup, held.result!)).toBe(true);
    expect(celebrants(held).length).toBeGreaterThan(0);
    expect(celebrants(held).every((id) => held.troops.find((t) => t.id === id)!.side !== 'ghost')).toBe(true);
  }, 60_000);
});
