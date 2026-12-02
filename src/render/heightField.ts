import type * as THREE from 'three';

/** Every triangle sits in each cell its outline touches, so a lookup tests only a few. Metres. */
const CELL = 4;

/**
 * A terrain's heights, for questions asked many times a frame (the camera's view checks): its
 * triangles binned into square cells. `heightAt` gives what a ray cast straight down would hit first
 * (the terrain is drawn double-sided, so any triangle counts), or -Infinity off the terrain.
 * Visual only: the simulation never asks.
 */
export class HeightField {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Nine numbers per triangle: ax ay az bx by bz cx cy cz, in world coordinates. */
  private readonly tris: Float64Array;
  private readonly cells = new Map<number, number[]>();

  /** `geometry` in its own coordinates, placed at (offsetX, 0, offsetZ) in the world. */
  constructor(geometry: THREE.BufferGeometry, offsetX = 0, offsetZ = 0) {
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const count = Math.floor((index ? index.count : position.count) / 3);
    this.tris = new Float64Array(count * 9);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let t = 0; t < count; t++) {
      let lowX = Infinity;
      let highX = -Infinity;
      let lowZ = Infinity;
      let highZ = -Infinity;
      for (let j = 0; j < 3; j++) {
        const v = index ? index.getX(t * 3 + j) : t * 3 + j;
        const x = position.getX(v) + offsetX;
        const z = position.getZ(v) + offsetZ;
        this.tris[t * 9 + j * 3] = x;
        this.tris[t * 9 + j * 3 + 1] = position.getY(v);
        this.tris[t * 9 + j * 3 + 2] = z;
        lowX = Math.min(lowX, x);
        highX = Math.max(highX, x);
        lowZ = Math.min(lowZ, z);
        highZ = Math.max(highZ, z);
      }
      minX = Math.min(minX, lowX);
      maxX = Math.max(maxX, highX);
      minZ = Math.min(minZ, lowZ);
      maxZ = Math.max(maxZ, highZ);
      for (let cx = Math.floor(lowX / CELL); cx <= Math.floor(highX / CELL); cx++) {
        for (let cz = Math.floor(lowZ / CELL); cz <= Math.floor(highZ / CELL); cz++) {
          const key = cellKey(cx, cz);
          const list = this.cells.get(key);
          if (list) list.push(t);
          else this.cells.set(key, [t]);
        }
      }
    }
    this.minX = minX;
    this.maxX = maxX;
    this.minZ = minZ;
    this.maxZ = maxZ;
  }

  /** True when (x, z) is within the terrain's outline box. */
  covers(x: number, z: number): boolean {
    return x >= this.minX && x <= this.maxX && z >= this.minZ && z <= this.maxZ;
  }

  /** The highest terrain straight below (x, z), or -Infinity where there is none. */
  heightAt(x: number, z: number): number {
    if (!this.covers(x, z)) return -Infinity;
    const list = this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (!list) return -Infinity;
    const p = this.tris;
    let best = -Infinity;
    for (const t of list) {
      const o = t * 9;
      const ax = p[o]!;
      const az = p[o + 2]!;
      const bx = p[o + 3]!;
      const bz = p[o + 5]!;
      const cx = p[o + 6]!;
      const cz = p[o + 8]!;
      // Barycentric weights of (x, z) in the triangle seen from above; an edge-on one has no area.
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const wa = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      const wb = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      const wc = 1 - wa - wb;
      const slack = -1e-9;
      if (wa < slack || wb < slack || wc < slack) continue;
      const y = wa * p[o + 1]! + wb * p[o + 4]! + wc * p[o + 7]!;
      if (y > best) best = y;
    }
    return best;
  }
}

function cellKey(cx: number, cz: number): number {
  return (cx + 32768) * 65536 + (cz + 32768);
}
