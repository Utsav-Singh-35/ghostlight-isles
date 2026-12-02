/**
 * The kraken: a shared clock for when it rises off Last Light, and its tentacles in battle.
 * Tentacles rise one at a time just off the shore, squeeze a structure until it falls, and slap
 * ships that come close. Pure and deterministic; spawns use their own random stream.
 */
import { KRAKEN, TICK_SECONDS } from './balance';
import { TAU, clamp } from './math';
import { createRng, mixSeed } from './rng';
import { farReach, landDiscs, type IslandShape } from './shape';

export interface KrakenWindow {
  /** True while the kraken is up this window. */
  readonly active: boolean;
  readonly index: number;
  readonly startsAt: number;
  readonly endsAt: number;
  /** When the next window that has a kraken starts. */
  readonly nextStart: number;
}

const PERIOD = KRAKEN.periodSeconds * 1000;
const DURATION = KRAKEN.durationSeconds * 1000;
const OFFSET = KRAKEN.offsetSeconds * 1000;

/** True when the kraken rises in this window: the same answer for every player. */
export function krakenRises(index: number): boolean {
  return createRng(mixSeed(0x6b72616b, index)).next() < KRAKEN.chance;
}

/** The shared kraken clock, from the time alone. */
export function krakenAt(now: number): KrakenWindow {
  const index = Math.floor((now - OFFSET) / PERIOD);
  const startsAt = index * PERIOD + OFFSET;
  const endsAt = startsAt + DURATION;
  let next = index + 1;
  while (!krakenRises(next) && next < index + 50) next++;
  return { active: krakenRises(index) && now >= startsAt && now < endsAt, index, startsAt, endsAt, nextStart: next * PERIOD + OFFSET };
}

/** How strong the kraken that comes for this captain is, 1 to 5. */
export function krakenLevel(homeLevel: number, slain: number): number {
  return clamp(Math.round(homeLevel) + Math.floor(Math.max(0, slain) / 2), 1, KRAKEN.tentacles.length);
}

export interface Tentacle {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly hp: number;
  readonly maxHp: number;
  /** The tick it breaks the surface; until then it is under the water and can't be hit. */
  readonly riseTick: number;
  /** The structure it squeezes, or 0 for none yet. */
  readonly grip: number;
  readonly slapCooldown: number;
  readonly cut: boolean;
}

export type KrakenEvent =
  | { readonly type: 'tentacle'; readonly id: number; readonly x: number; readonly z: number }
  | { readonly type: 'slap'; readonly id: number; readonly x: number; readonly z: number; readonly toX: number; readonly toZ: number }
  | { readonly type: 'cut'; readonly id: number; readonly x: number; readonly z: number };

/** What a tentacle can squeeze. */
export interface Squeezable {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  hp: number;
  readonly destroyed: boolean;
  /** The keep is squeezed last, once nothing else stands. */
  readonly keep: boolean;
}

/** A ship a tentacle can slap. */
export interface Slappable {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  hp: number;
  readonly sunk: boolean;
}

const at = <T>(list: readonly T[], level: number): T => list[clamp(level, 1, list.length) - 1] as T;

/** Every tentacle of a kraken of this level, still under the water, beside the island's towers. */
export function spawnTentacles(level: number, islandRadius: number, towers: readonly { x: number; z: number }[], seed: number, firstId: number, shape?: IslandShape): Tentacle[] {
  const rng = createRng(seed ^ 0x6b72);
  const count = at(KRAKEN.tentacles, level);
  const hp = at(KRAKEN.hp, level);
  const offset = rng.range(0, TAU);
  const ring = islandRadius * 1.02;
  const out: Tentacle[] = [];
  for (let i = 0; i < count; i++) {
    const tower = towers.length > 0 ? towers[i % towers.length]! : null;
    const base = tower ? Math.atan2(tower.x, tower.z) : offset + (i / count) * TAU;
    const a = base + rng.range(-0.25, 0.25);
    // Just off the shore: past a shaped island's hills in that direction (island-shapes).
    const r = shape ? Math.max(ring, farReach(landDiscs(islandRadius, shape, 1), a) * 1.02) : ring;
    out.push({
      id: firstId + i,
      x: Math.sin(a) * r,
      z: Math.cos(a) * r,
      hp,
      maxHp: hp,
      riseTick: Math.max(1, Math.round((KRAKEN.firstRiseSeconds + i * KRAKEN.riseEverySeconds) / TICK_SECONDS)),
      grip: 0,
      slapCooldown: 0,
      cut: false,
    });
  }
  return out;
}

/** True once a tentacle is up and fighting. */
export function isUp(t: Tentacle, tick: number): boolean {
  return !t.cut && tick >= t.riseTick;
}

/**
 * One tick of the kraken: tentacles rise, grip the nearest standing structure (the keep last),
 * squeeze it, and slap the nearest ship in reach. Changes the working copies it is given.
 */
export function stepTentacles(
  tick: number,
  level: number,
  tentacles: Array<{ -readonly [K in keyof Tentacle]: Tentacle[K] }>,
  structures: readonly Squeezable[],
  ships: readonly Slappable[],
): KrakenEvent[] {
  const events: KrakenEvent[] = [];
  const squeeze = at(KRAKEN.squeezeDps, level) * TICK_SECONDS;
  const slap = at(KRAKEN.slapDamage, level);
  const slapTicks = Math.max(1, Math.round(KRAKEN.slapSeconds / TICK_SECONDS));
  for (const t of tentacles) {
    if (t.cut) continue;
    if (t.hp <= 0) {
      t.cut = true;
      events.push({ type: 'cut', id: t.id, x: t.x, z: t.z });
      continue;
    }
    if (tick < t.riseTick) continue;
    if (tick === t.riseTick) events.push({ type: 'tentacle', id: t.id, x: t.x, z: t.z });
    let held = structures.find((s) => s.id === t.grip && !s.destroyed && s.hp > 0);
    if (!held) {
      const standing = structures.filter((s) => !s.destroyed && s.hp > 0);
      const pool = standing.some((s) => !s.keep) ? standing.filter((s) => !s.keep) : standing;
      let best: Squeezable | undefined;
      let bestD = Infinity;
      for (const s of pool) {
        const d = Math.hypot(s.x - t.x, s.z - t.z);
        if (d < bestD || (d === bestD && best && s.id < best.id)) {
          best = s;
          bestD = d;
        }
      }
      held = best;
      t.grip = best?.id ?? 0;
    }
    if (held) held.hp = Math.max(0, held.hp - squeeze);
    t.slapCooldown = Math.max(0, t.slapCooldown - 1);
    if (t.slapCooldown > 0) continue;
    let victim: Slappable | undefined;
    let victimD = Infinity;
    for (const s of ships) {
      if (s.sunk) continue;
      const d = Math.hypot(s.x - t.x, s.z - t.z);
      if (d <= KRAKEN.slapRange && d < victimD) {
        victim = s;
        victimD = d;
      }
    }
    if (!victim) continue;
    victim.hp = Math.max(0, victim.hp - slap);
    t.slapCooldown = slapTicks;
    events.push({ type: 'slap', id: t.id, x: t.x, z: t.z, toX: victim.x, toZ: victim.z });
  }
  return events;
}
