import { describe, expect, it } from 'vitest';
import { FLAG, runBattle, type BattleSetup, type BattleState, type InputEvent } from './battle';
import { CAPTAIN } from './balance';
import { fortDifficulty, fortSetup, type DefenseType, type PlacedDefense } from './layout';
import { createRng, hashSeed } from './rng';
import { ambushSetup } from './sea';
import { generateWorld } from './world';

/**
 * Golden battles: forty battles of every kind, recorded before islands could change shape
 * (Dec 2). Setups without a shape must play exactly as they did then, so the server keeps
 * replaying battles that started before an update. Each fingerprint hashes everything a battle
 * decides: the result, the ships, the structures, every troop and the captain.
 */
/** The forts' ghost garrisons by level when these battles were recorded (Dec 2), before Bone Hounds and Wailing Banshees. */
const RECORDED_GARRISONS = [
  { rattler: 3 },
  { rattler: 4, grabber: 1 },
  { rattler: 4, grabber: 2, wraithArcher: 2 },
  { rattler: 5, grabber: 2, wraithArcher: 3, bosun: 1 },
  { rattler: 6, grabber: 3, wraithArcher: 3, bosun: 2 },
];

const GOLDEN: readonly string[] = [
  'a1e0c068',
  '91f4fae0',
  'e7bcb375',
  '66a084ee',
  'cecb3469',
  '16d0dc51',
  '21dc7dad',
  '0cec522e',
  '7017561b',
  '80d5acd0',
  'a314ebcf',
  'e5ff10ab',
  '40be5496',
  '9fb0bc24',
  'a61f186f',
  '550768c0',
  '4063f991',
  'a356e5c5',
  '6dcc41a2',
  '28dc6731',
  '792f8c4f',
  'cb1c6367',
  '8e22ff99',
  'a1bb69ad',
  '08738228',
  '2ad4653b',
  '9a94e27e',
  '60e6ec83',
  'e5969916',
  '09f01545',
  'a614914d',
  '69d3d588',
  'd8fe3c44',
  'f65c113e',
  '36f87066',
  '18d8a51e',
  'f804071d',
  'f7707c83',
  '76f9c7fe',
  'bf947918',
];

const world = generateWorld(hashSeed('ghostlight-2026'));
const TOWERS: readonly DefenseType[] = ['cannonTower', 'spiritLantern', 'boneCatapult'];
const FLAGS = [0, FLAG.port, FLAG.starboard, FLAG.port | FLAG.starboard, FLAG.land, FLAG.captain, FLAG.strike, FLAG.mortar | FLAG.harpoon, FLAG.rockets | FLAG.ability, FLAG.barrel | FLAG.bats, FLAG.salt | FLAG.port];

function goldenSetup(n: number): BattleSetup {
  const rng = createRng(0x601d + n * 7919);
  const seed = rng.int(0, 0x7fffffff);
  const loadout = {
    hull: rng.pick([40, 120, 260]),
    cannon: rng.int(1, 3),
    salt: rng.int(0, 2),
    barrel: rng.int(0, 2),
    bats: rng.int(0, 1),
    mortar: rng.int(0, 2),
    gunner: rng.pick(['none', 'living', 'ghost'] as const),
    navigator: rng.pick(['none', 'living', 'ghost'] as const),
    boats: rng.int(0, 2),
    escorts: rng.next() < 0.4 ? (['sloop'] as const) : ([] as const),
    harpoon: rng.int(0, 2),
    rockets: rng.int(0, 2),
    ability: rng.pick(['deadMansCall', 'wisp', 'blackSpot'] as const),
  };
  const party = { buccaneer: rng.int(0, 3), archer: rng.int(0, 2), powderMonkey: rng.int(0, 1), surgeon: rng.int(0, 1), deckhand: rng.int(0, 1) };
  const kind = n % 4;
  const captain = rng.next() < 0.6 ? { captain: true } : {};
  if (kind === 0) {
    // The island as it was before shapes: round. (Shaped forts are tested in shape.test.ts.)
    const { shape: _shape, ...island } = world.islands[1 + (n % (world.islands.length - 1))]!;
    void _shape;
    // The garrison as it was recorded: a saved setup carries its own, so newer fort tables don't touch it.
    return { ...fortSetup(island, loadout, seed, party), garrison: { ...RECORDED_GARRISONS[fortDifficulty(island) - 1]! }, ...captain };
  }
  const defenses: PlacedDefense[] = [];
  for (let s = 0; s < rng.int(1, 6); s++) defenses.push({ type: rng.pick(TOWERS), level: rng.pick([1, 2, 3] as const), slot: s });
  for (let m = 0; m < rng.int(0, 2); m++) defenses.push({ type: 'mine', level: 1, slot: m });
  const island = { radius: rng.range(30, 55), living: true, level: rng.pick([1, 2, 3] as const), seed: rng.int(0, 1e9), slotCount: 9, mineSlotCount: 3 };
  if (kind === 1) {
    return { seed, mode: 'assault', island, defenses, loadout, fleet: { count: 0, level: 1 }, timeLimitSeconds: 40, party, garrison: { buccaneer: rng.int(1, 3), archer: rng.int(0, 1) }, ...captain };
  }
  if (kind === 2) {
    const kraken = rng.next() < 0.3 ? { kraken: { level: rng.int(1, 3) } } : {};
    return { seed, mode: 'siege', island, defenses, loadout, fleet: { count: rng.int(1, 3), level: rng.int(1, 3) }, timeLimitSeconds: 40, party, garrison: { buccaneer: rng.int(1, 3), deckhand: 1 }, boarders: rng.int(0, 2), ...kraken, ...captain };
  }
  return ambushSetup(seed, loadout, { count: rng.int(1, 3), level: rng.int(1, 2) });
}

function goldenEvents(n: number): InputEvent[] {
  const rng = createRng(0xe7e + n * 104729);
  const events: InputEvent[] = [[1, 0, 2, 0, 0]];
  let tick = rng.int(80, 240);
  for (let k = 0; k < 14; k++) {
    const walk = rng.next() < 0.5 ? rng.int(1, CAPTAIN.walkDirections) : 0;
    const flags = rng.pick(FLAGS);
    events.push(walk ? [tick, rng.pick([-1, 0, 1]), rng.int(0, 2), flags, 0, walk] : [tick, rng.pick([-1, 0, 1]), rng.int(0, 2), flags, 0]);
    tick += rng.int(10, 140);
  }
  return events;
}

const r = (v: number) => v;
/** Everything the battle decided, in a fixed order. */
function decided(s: BattleState): unknown {
  return {
    result: s.result,
    tick: s.tick,
    player: { hp: r(s.player.hp), x: r(s.player.ship.x), z: r(s.player.ship.z), h: r(s.player.ship.heading), v: r(s.player.ship.speed), sunk: s.player.sunk },
    ghosts: s.ghosts.map((g) => [g.id, r(g.hp), r(g.ship.x), r(g.ship.z), g.sunk]),
    structures: s.structures.map((t) => [t.id, t.type, r(t.x), r(t.z), r(t.hp), t.destroyed]),
    troops: s.troops.map((t) => [t.id, t.type, t.side, r(t.x), r(t.z), r(t.hp), t.dead]),
    escorts: s.escorts.map((e) => [e.id, r(e.hp), r(e.ship.x), r(e.ship.z), e.sunk]),
    boats: s.boats.map((b) => [b.id, r(b.hp), r(b.ship.x), r(b.ship.z), b.sunk]),
    tentacles: s.tentacles.map((t) => [t.id, r(t.x), r(t.z), r(t.hp), t.cut]),
    captain: s.captain,
    landing: s.landing,
    gate: s.gate,
    rng: s.rng,
    troopRng: s.troopRng,
    nextId: s.nextId,
  };
}

/** FNV-1a over the fingerprint's JSON, as 8 hex digits. */
function fingerprint(s: BattleState): string {
  const text = JSON.stringify(decided(s));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function goldenFingerprints(): string[] {
  return goldenBattles().map(fingerprint);
}

/** The forty battles, played to the end. */
export function goldenBattles(): BattleState[] {
  return Array.from({ length: 40 }, (_, n) => runBattle(goldenSetup(n), goldenEvents(n)));
}

describe('island-shapes spec: golden battles', () => {
  // Feature: island-shapes, Property 8. Validates: Requirement 3.4
  it('Property 8: old setups play as before', () => {
    expect(goldenFingerprints()).toEqual(GOLDEN);
  }, 120_000);
});
