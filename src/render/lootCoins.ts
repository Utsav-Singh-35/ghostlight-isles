/**
 * Loot coins (combat spec, Requirement 7): gold coins that burst from each tower, treasure vault
 * and keep the captain breaks in an assault, arc out, spin, land and shrink away. Drawn only: the
 * coins read battle events and never write state, so battles, rewards and replays don't change.
 */
import * as THREE from 'three';
import type { BattleMode } from '../sim/battle';
import { TOWER_TYPES, type TowerType } from '../sim/layout';
import { clamp } from '../sim/math';
import { createRng, type Rng } from '../sim/rng';
import { PALETTE } from './palette';

/**
 * The coins' numbers. They live here, not in balance.ts, because they change only what is drawn.
 * Speeds in m/s, times in seconds, sizes in metres.
 */
export const LOOT_COINS = {
  /** A tower bursts `perTower + perLevel × level` coins: 7, 10 and 13. */
  perTower: 4,
  perLevel: 3,
  vault: 18,
  keep: 24,
  /** At most this many coins are out at once; a full pool reuses its oldest. */
  pool: 160,
  out: [1.5, 3.5],
  up: [5, 8],
  spin: [6, 14],
  gravity: 18,
  /** No coin lands further than this from where it burst. */
  reach: 4.5,
  /** A coin's life is `life` times 0.85 to 1; it shrinks away from `fade` of its life. */
  life: 2.4,
  fade: 0.75,
  /** A landed coin lies this far above the ground, and its spin settles flat over `settle`. */
  lift: 0.04,
  settle: 0.2,
  radius: 0.6,
  thickness: 0.14,
} as const;

/** How many coins burst when this structure is destroyed in a battle of this mode. */
export function lootCoins(mode: BattleMode, structure: string, level: number): number {
  if (mode !== 'assault') return 0;
  if (structure === 'keep') return Math.min(LOOT_COINS.pool, LOOT_COINS.keep);
  if (structure === 'vault') return Math.min(LOOT_COINS.pool, LOOT_COINS.vault);
  if (!TOWER_TYPES.includes(structure as TowerType)) return 0;
  const l = Number.isFinite(level) ? clamp(Math.floor(level), 1, 3) : 1;
  return Math.min(LOOT_COINS.pool, LOOT_COINS.perTower + LOOT_COINS.perLevel * l);
}

/** One coin's flight: where it burst, how it was thrown, and when its arc meets the ground. */
export interface CoinLaunch {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Outward direction (unit) and speed, upward speed. */
  readonly dx: number;
  readonly dz: number;
  readonly out: number;
  readonly up: number;
  readonly spin: number;
  readonly yaw: number;
  readonly life: number;
  /** The age at which it lands, at most `life`. */
  readonly land: number;
}

/** Where a coin is at one moment: place, its yaw and end-over-end turn, and its size (0 once gone). */
export interface CoinPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly flip: number;
  readonly scale: number;
}

type Ground = (x: number, z: number) => number;

const SEARCH_STEP = 1 / 60;

/** How far out a coin is at age `t` of its flight: its speed times the time, never past `reach`. */
function outAt(c: Pick<CoinLaunch, 'out'>, t: number): number {
  return Math.min(LOOT_COINS.reach, c.out * t);
}

function arcY(c: Pick<CoinLaunch, 'y' | 'up'>, t: number): number {
  return c.y + c.up * t - 0.5 * LOOT_COINS.gravity * t * t;
}

/** Throws one coin from (x, top, z), and finds when its arc first meets `ground`. */
export function coinLaunch(rng: Rng, x: number, top: number, z: number, ground: Ground): CoinLaunch {
  const a = rng.range(0, Math.PI * 2);
  const thrown = {
    x,
    y: top,
    z,
    dx: Math.sin(a),
    dz: Math.cos(a),
    out: rng.range(LOOT_COINS.out[0], LOOT_COINS.out[1]),
    up: rng.range(LOOT_COINS.up[0], LOOT_COINS.up[1]),
    spin: rng.range(LOOT_COINS.spin[0], LOOT_COINS.spin[1]) * (rng.next() < 0.5 ? -1 : 1),
    yaw: rng.range(0, Math.PI * 2),
    life: LOOT_COINS.life * rng.range(0.85, 1),
  };
  const under = (t: number) => {
    const d = outAt(thrown, t);
    return arcY(thrown, t) <= floor(ground, x + thrown.dx * d, z + thrown.dz * d);
  };
  // Step along the arc, then narrow the step it lands in. A coin that never meets the ground lands at the end of its life.
  let land = thrown.life;
  for (let t = SEARCH_STEP; t < thrown.life; t += SEARCH_STEP) {
    if (!under(t)) continue;
    let lo = t - SEARCH_STEP;
    let hi = t;
    for (let k = 0; k < 8; k++) {
      const mid = (lo + hi) / 2;
      if (under(mid)) hi = mid;
      else lo = mid;
    }
    land = hi;
    break;
  }
  return { ...thrown, land };
}

/** The lowest a coin may be at (x, z): just above the ground. Ground the terrain doesn't cover reads as a seabed 1.5 m down. */
function floor(ground: Ground, x: number, z: number): number {
  const h = ground(x, z);
  return (Number.isFinite(h) ? h : -1.5) + LOOT_COINS.lift;
}

/** A coin at age `t`: on its arc until it lands, then lying where it landed, shrinking away at the end of its life. */
export function coinAt(c: CoinLaunch, t: number, ground: Ground): CoinPose {
  const age = Number.isFinite(t) ? Math.max(0, t) : c.life;
  const flying = Math.min(age, c.land);
  const d = outAt(c, flying);
  const x = c.x + c.dx * d;
  const z = c.z + c.dz * d;
  const low = floor(ground, x, z);
  const y = age < c.land ? Math.max(arcY(c, flying), low) : low;
  // In the air it turns end over end; once down it settles flat (a multiple of π looks the same).
  const turned = c.spin * flying;
  const settled = Math.round(turned / Math.PI) * Math.PI;
  const flip = age < c.land ? turned : turned + (settled - turned) * Math.min(1, (age - c.land) / LOOT_COINS.settle);
  const fadeFrom = c.life * LOOT_COINS.fade;
  const scale = age >= c.life ? 0 : age <= fadeFrom ? 1 : 1 - (age - fadeFrom) / (c.life - fadeFrom);
  return { x, y, z, yaw: c.yaw, flip, scale };
}

/** The coins out in a battle: one instanced mesh, hidden while none is out. */
export class LootCoins {
  readonly mesh: THREE.InstancedMesh;
  /** Coins burst so far in this battle, for the debug API. */
  burst = 0;
  private readonly rng = createRng(0xc0175);
  private readonly coins: Array<{ launch: CoinLaunch; age: number }> = [];
  private readonly geometry: THREE.CylinderGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly size = new THREE.Vector3();

  constructor() {
    this.geometry = new THREE.CylinderGeometry(LOOT_COINS.radius, LOOT_COINS.radius, LOOT_COINS.thickness, 10);
    const gold = new THREE.Color(PALETTE.treasure);
    this.material = new THREE.MeshStandardMaterial({ color: gold, emissive: gold, emissiveIntensity: 0.8, metalness: 0.25, roughness: 0.35, flatShading: true });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, LOOT_COINS.pool);
    this.mesh.name = 'loot-coins';
    this.mesh.count = 0;
    this.mesh.visible = false;
    // The coins move every frame, so the mesh's bounds would always be stale.
    this.mesh.frustumCulled = false;
  }

  /** Bursts `count` coins from a structure's top at (x, top, z). */
  spawn(count: number, x: number, top: number, z: number, ground: Ground): void {
    for (let n = 0; n < count; n++) {
      if (this.coins.length >= LOOT_COINS.pool) this.coins.shift();
      this.coins.push({ launch: coinLaunch(this.rng, x, top, z, ground), age: 0 });
      this.burst++;
    }
  }

  update(dt: number, ground: Ground): void {
    let alive = 0;
    for (const coin of this.coins) {
      coin.age += dt;
      if (coin.age >= coin.launch.life) continue;
      const pose = coinAt(coin.launch, coin.age, ground);
      this.position.set(pose.x, pose.y + LOOT_COINS.thickness / 2, pose.z);
      this.rotation.setFromEuler(this.euler.set(pose.flip, pose.yaw, 0));
      this.size.setScalar(pose.scale);
      this.mesh.setMatrixAt(alive++, this.matrix.compose(this.position, this.rotation, this.size));
    }
    // Drop the coins whose life is over, oldest first (they are kept in the order they burst).
    for (let i = this.coins.length - 1; i >= 0; i--) if (this.coins[i]!.age >= this.coins[i]!.launch.life) this.coins.splice(i, 1);
    this.mesh.count = alive;
    this.mesh.visible = alive > 0;
    if (alive > 0) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
