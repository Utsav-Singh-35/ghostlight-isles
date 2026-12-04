import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CAPTAIN, DEMO, WORLD } from '../sim/balance';
import { crewOf, slotsFor } from '../sim/base';
import { FLAG, createBattle, isMineVisible, isRevealed, stepBattle, type BattleSetup, type BattleState } from '../sim/battle';
import { demoIsland, demoIslandSetup, demoProfile } from '../sim/demo';
import { fortDifficulty, fortSetup } from '../sim/layout';
import { createProfile, loadoutOf, type Profile } from '../sim/profile';
import { hashSeed } from '../sim/rng';
import { ambushSetup } from '../sim/sea';
import { homeShape } from '../sim/shape';
import { hostile } from '../sim/troops';
import { generateWorld } from '../sim/world';
import { MAP, mapView } from './mapView';

const world = generateWorld(hashSeed('ghostlight-2026'));
const forts = world.islands.filter((i) => i.kind === 'haunted');
const captains: readonly Profile[] = [createProfile('aaaaaaaaaaaaaaaa', 'New', '', 0), demoProfile('0123456789abcdef', 'Demo', 0)];
const islands = DEMO.islands.map(demoIsland);
type Kind = 'fort' | 'raid' | 'siege' | 'kraken' | 'ambush';

/** A siege of a captain's Last Light, as the server builds one. */
function siegeOf(p: Profile, seed: number, fleet: number, kraken: number): BattleSetup {
  const slots = slotsFor(p.homeLevel, p.land);
  const shape = homeShape(p.land);
  return {
    seed,
    mode: 'siege',
    island: { radius: WORLD.homeIslandRadius, living: true, level: p.homeLevel, seed: 12345, slotCount: slots.towers, mineSlotCount: slots.mines, ...(shape ? { shape } : {}) },
    defenses: p.defenses,
    loadout: loadoutOf(p),
    fleet: { count: fleet, level: 1 + (seed % 3) },
    timeLimitSeconds: 60,
    party: crewOf(p).ship,
    garrison: crewOf(p).island,
    boarders: 1 + (seed % 3),
    boarderMix: ['rattler', 'hound', 'banshee'],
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
    fleet: fc.integer({ min: 1, max: 4 }),
  })
  .map(({ kind, seed, who, pick, fleet }): BattleSetup => {
    const p = captains[who]!;
    const party = crewOf(p).ship;
    if (kind === 'fort') {
      const fort = forts[pick % forts.length]!;
      return fortSetup(fort, loadoutOf(p), seed, party);
    }
    if (kind === 'raid') return demoIslandSetup(islands[pick % islands.length]!, loadoutOf(p), seed, party);
    if (kind === 'siege') return siegeOf(p, seed, fleet, 0);
    if (kind === 'kraken') return siegeOf(p, seed, 0, 1 + (pick % 2));
    return ambushSetup(seed, loadoutOf(p), { count: fleet, level: 1 });
  });

/** Sailing, broadsides, the bats, landing the party, J and Space, and walking, in segments. */
const plan = fc.array(
  fc.record({
    ticks: fc.integer({ min: 0, max: 200 }),
    rudder: fc.constantFrom(-1, 0, 1),
    sail: fc.integer({ min: 0, max: 2 }),
    flags: fc.subarray([FLAG.port, FLAG.starboard, FLAG.land, FLAG.captain, FLAG.strike, FLAG.bats, FLAG.salt]).map((f) => f.reduce((a, b) => a | b, 0)),
    walk: fc.integer({ min: 0, max: CAPTAIN.walkDirections }),
  }),
  { minLength: 1, maxLength: 6 },
);

function play(setup: BattleSetup, segments: ReadonlyArray<{ ticks: number; rudder: number; sail: number; flags: number; walk: number }>): BattleState {
  let state = createBattle(setup);
  for (const s of segments) {
    for (let k = 0; k < s.ticks && !state.result; k++) state = stepBattle(state, { rudder: s.rudder, sailLevel: s.sail, flags: k === 0 ? s.flags : s.flags & (FLAG.port | FLAG.starboard | FLAG.strike), walk: s.walk });
  }
  return state;
}

const size = fc.integer({ min: 120, max: 400 });

describe('battle-map spec: what the map shows', () => {
  // Feature: battle-map, Property 1. Validates: Requirements 2.1, 2.2
  it("Property 1: the counts are the battle's", () => {
    fc.assert(
      fc.property(battle, plan, size, (setup, segments, px) => {
        const s = play(setup, segments);
        const siege = s.setup.mode === 'siege';
        const me = siege ? 'island' : 'player';
        const alive = s.troops.filter((t) => !t.dead && t.hp > 0);
        const want = {
          yours: alive.filter((t) => !hostile(me, t.side, siege) && t.type !== 'captain').length,
          aboard: siege ? 0 : Object.values(s.aboard).reduce((a, b) => a + (b ?? 0), 0),
          yourShips: (s.player.sunk ? 0 : 1) + s.escorts.filter((e) => !e.sunk).length + s.boats.filter((b) => !b.sunk).length,
          theirs: alive.filter((t) => hostile(me, t.side, siege)).length,
          theirShips: s.ghosts.filter((g) => !g.sunk).length,
        };
        expect(mapView(s, px).counts).toEqual(want);
      }),
      { numRuns: 30 },
    );
  }, 120_000);

  // Feature: battle-map, Property 2. Validates: Requirements 1.1, 1.3
  it('Property 2: everything stays on the map', () => {
    fc.assert(
      fc.property(battle, plan, size, (setup, segments, px) => {
        const s = play(setup, segments);
        const view = mapView(s, px);
        const inside = (p: { x: number; y: number }) => p.x >= 0 && p.x <= px && p.y >= 0 && p.y <= px;
        if (!view.markers.every(inside) || !view.arrows.every(inside)) return false;
        for (const g of s.ghosts) {
          if (g.sunk || !isRevealed(s, g)) continue;
          const near = Math.hypot(g.ship.x, g.ship.z) <= view.range;
          const marker = view.markers.some((m) => m.id === g.id);
          const arrow = view.arrows.find((a) => a.id === g.id);
          if (near !== marker || near === (arrow !== undefined)) return false;
          if (arrow && Math.abs(arrow.angle - Math.atan2(g.ship.z, g.ship.x)) > 1e-9) return false;
        }
        // North up: your flagship is drawn on the side of the centre it sails on.
        const flag = view.markers.find((m) => m.kind === 'ship' && m.team === 'mine');
        if (flag && !s.player.sunk && Math.abs(s.player.ship.x) > 2 && Math.hypot(s.player.ship.x, s.player.ship.z) < view.range) {
          if (Math.sign(flag.x - px / 2) !== Math.sign(s.player.ship.x)) return false;
        }
        return true;
      }),
      { numRuns: 30 },
    );
  }, 120_000);

  // Feature: battle-map, Property 3. Validates: Requirements 1.4
  it('Property 3: the fog keeps its secrets', () => {
    fc.assert(
      fc.property(battle, plan, size, (setup, segments, px) => {
        const s = play(setup, segments);
        const view = mapView(s, px);
        const hidden = new Set(s.ghosts.filter((g) => !isRevealed(s, g)).map((g) => g.id));
        if (view.markers.some((m) => m.id !== undefined && hidden.has(m.id)) || view.arrows.some((a) => hidden.has(a.id))) return false;
        const seenMines = s.structures.filter((m) => m.type === 'mine' && !m.destroyed && isMineVisible(s, m)).length;
        return view.markers.filter((m) => m.kind === 'mine').length === seenMines;
      }),
      { numRuns: 30 },
    );
  }, 120_000);

  it('north is up: east is right of the centre, south below it', () => {
    const s = createBattle(fortSetup(forts.find((f) => fortDifficulty(f) === 1)!, loadoutOf(captains[0]!), 7, {}));
    const view = mapView(s, 200);
    const keep = view.markers.find((m) => m.kind === 'keep')!;
    expect(keep.x).toBeCloseTo(100, 6);
    expect(keep.y).toBeCloseTo(100, 6);
    const ship = view.markers.find((m) => m.kind === 'ship' && m.team === 'mine')!;
    expect(Math.sign(ship.x - 100)).toBe(Math.sign(s.player.ship.x));
    expect(Math.sign(ship.y - 100)).toBe(Math.sign(s.player.ship.z));
    expect(view.scale).toBeCloseTo((100 - MAP.edgePixels) / view.range, 9);
  });
});
