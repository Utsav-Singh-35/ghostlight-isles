import * as THREE from 'three';
import { TICK_SECONDS } from '../sim/balance';
import type { Tentacle } from '../sim/kraken';
import { clamp } from '../sim/math';
import { MeshBuilder } from './meshBuilder';
import { PALETTE } from './palette';

const SEGMENTS = 12;

/** One tapering ring of a tentacle: flesh on top, a red underside with pale suckers. */
function segmentGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  b.add(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0), PALETTE.krakenFlesh);
  b.add(new THREE.CylinderGeometry(0.62, 0.62, 1.02, 8, 1, true).scale(1, 1, 0.6).translate(0, 0.5, 0.55), PALETTE.krakenBelly);
  b.add(new THREE.SphereGeometry(0.28, 5, 4).translate(0, 0.5, 0.95), '#E8C8B8');
  return b.build();
}

/**
 * The kraken's tentacles: rising from the sea, swaying, curling over the structure each one
 * squeezes, and sinking back when cut. Drawn from the battle state only.
 */
export class TentacleSet {
  readonly mesh: THREE.InstancedMesh;
  private readonly material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: new THREE.Color(PALETTE.krakenBelly).multiplyScalar(0.35) });
  private readonly matrix = new THREE.Matrix4();
  private readonly quat = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly c = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly t = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly cutAt = new Map<number, number>();

  constructor(count: number) {
    this.mesh = new THREE.InstancedMesh(segmentGeometry(), this.material, Math.max(1, count * SEGMENTS));
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
  }

  /** Where a tentacle's tip is, for health bars. */
  tipOf(t: Tentacle, tick: number, out: THREE.Vector3): THREE.Vector3 {
    const rise = clamp(((tick - t.riseTick) * TICK_SECONDS) / 1.2, 0, 1);
    return out.set(t.x, 2 + 13 * rise, t.z);
  }

  update(tentacles: readonly Tentacle[], tick: number, time: number, gripAt: (id: number) => { x: number; y: number; z: number } | null): void {
    let n = 0;
    tentacles.forEach((t, i) => {
      if (tick < t.riseTick) return;
      if (t.cut && !this.cutAt.has(t.id)) this.cutAt.set(t.id, time);
      const sink = t.cut ? clamp((time - this.cutAt.get(t.id)!) / 1.6, 0, 1) : 0;
      if (sink >= 1) return;
      const rise = clamp(((tick - t.riseTick) * TICK_SECONDS) / 1.2, 0, 1) * (1 - sink);
      const grip = gripAt(t.grip);
      // A curve from the water to the tip: up, then over the gripped structure.
      this.a.set(t.x, -3, t.z);
      const sway = Math.sin(time * 1.7 + i * 1.9) * 3;
      const lean = Math.cos(time * 1.3 + i) * 2;
      if (grip) {
        this.c.set(grip.x + sway * 0.3, grip.y + 3 + Math.sin(time * 3 + i) * 0.6, grip.z + lean * 0.3);
        this.b.set(t.x + (grip.x - t.x) * 0.2, 16, t.z + (grip.z - t.z) * 0.2);
      } else {
        this.c.set(t.x + sway, 14, t.z + lean);
        this.b.set(t.x, 9, t.z);
      }
      // Rising and sinking lower the whole curve into the sea.
      const drop = (1 - rise) * 18;
      for (let k = 0; k < SEGMENTS; k++) {
        const u0 = k / SEGMENTS;
        const u1 = (k + 1) / SEGMENTS;
        this.bezier(u0, this.p).y -= drop;
        this.bezier(u1, this.t).y -= drop;
        const dir = this.s.subVectors(this.t, this.p);
        const len = dir.length();
        if (len < 1e-4) continue;
        this.quat.setFromUnitVectors(this.up, dir.multiplyScalar(1 / len));
        const radius = 2.3 * (1 - u0 * 0.8) * (t.cut ? 1 - sink * 0.5 : 1);
        this.matrix.compose(this.p, this.quat, this.s.set(radius, len * 1.08, radius));
        this.mesh.setMatrixAt(n++, this.matrix);
      }
    });
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private bezier(u: number, out: THREE.Vector3): THREE.Vector3 {
    const v = 1 - u;
    return out.set(v * v * this.a.x + 2 * v * u * this.b.x + u * u * this.c.x, v * v * this.a.y + 2 * v * u * this.b.y + u * u * this.c.y, v * v * this.a.z + 2 * v * u * this.b.z + u * u * this.c.z);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
