import fc from 'fast-check';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TROOPS, WORLD } from '../sim/balance';
import { createRng } from '../sim/rng';
import { PLOT_IDS, homeShape, islandShape, landDiscs } from '../sim/shape';
import type { Island } from '../sim/world';
import { CameraRig, clearViewHeight } from './cameraRig';
import { HeightField } from './heightField';
import { buildTerrain, hillTerrains, mergeTerrain } from './islands';
import { vertexColorMaterial } from './meshBuilder';

const real = (min: number, max: number) => fc.double({ noNaN: true, noDefaultInfinity: true, min, max });

/** An island's terrain as the game draws it: the main hill and its shape's hills, merged. */
function terrainOf(island: Island): THREE.BufferGeometry {
  const { geometry } = buildTerrain(island, createRng(island.seed));
  return mergeTerrain(geometry, hillTerrains(island, { x: 0, z: 0 }));
}

/** Islands of every kind: seeded coastlines, and Last Light with any of its land. */
const anyIsland: fc.Arbitrary<Island> = fc
  .record({
    radius: real(15, 80),
    seed: fc.integer({ min: 0, max: 0x7fffffff }),
    home: fc.boolean(),
    plots: fc.subarray([...PLOT_IDS]),
    x: real(-900, 900),
    z: real(-900, 900),
  })
  .map((r): Island => {
    const shape = r.home ? homeShape(r.plots) : islandShape(r.seed, r.radius, r.radius * 2.5);
    return { id: 1, name: 'test', kind: r.home ? 'home' : 'haunted', x: r.x, z: r.z, radius: r.home ? WORLD.homeIslandRadius : r.radius, seed: r.seed, ...(shape ? { shape } : {}) };
  });

describe('captain-ashore spec: the camera on land', () => {
  // Feature: captain-ashore, Property 11. Validates: Requirements 1.5
  it('Property 11: the camera never looks through the ground', () => {
    fc.assert(
      fc.property(anyIsland, real(0, 1), real(0, 1), real(0, 1), real(-Math.PI, Math.PI), real(5, 70), real(0, 40), (island, pick, along, out, angle, run, start) => {
        const field = new HeightField(terrainOf(island), island.x, island.z);
        const ground = (x: number, z: number) => Math.max(0, field.heightAt(x, z));
        // The captain somewhere on the beach.
        const beach = landDiscs(island.radius, island.shape, TROOPS.beach, island);
        const disc = beach[Math.min(beach.length - 1, Math.floor(pick * beach.length))]!;
        const a = along * Math.PI * 2;
        const tx = disc.x + Math.sin(a) * disc.r * Math.sqrt(out);
        const tz = disc.z + Math.cos(a) * disc.r * Math.sqrt(out);
        const ty = ground(tx, tz) + 2;
        const cx = tx + Math.sin(angle) * run;
        const cz = tz + Math.cos(angle) * run;
        const h = Math.max(start, clearViewHeight(tx, ty, tz, cx, cz, ground));
        if (h < ground(cx, cz) + 1.5 - 1e-9) return false;
        const n = Math.max(1, Math.ceil(run / 2));
        for (let k = 1; k <= n; k++) {
          const f = k / n;
          if (ty + (h - ty) * f < ground(tx + (cx - tx) * f, tz + (cz - tz) * f) + 1.5 - 1e-9) return false;
        }
        return true;
      }),
      { numRuns: 200 },
    );
    // A height lookup agrees with a ray cast straight down onto the terrain, as drawn (double-sided).
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    const from = new THREE.Vector3();
    const material = vertexColorMaterial();
    fc.assert(
      fc.property(anyIsland, fc.array(fc.tuple(real(-2.6, 2.6), real(-2.6, 2.6)), { minLength: 1, maxLength: 30 }), (island, points) => {
        const geometry = terrainOf(island);
        const field = new HeightField(geometry, island.x, island.z);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(island.x, 0, island.z);
        mesh.updateMatrixWorld();
        for (const [u, v] of points) {
          const x = island.x + u * island.radius;
          const z = island.z + v * island.radius;
          ray.set(from.set(x, 500, z), down);
          const hit = ray.intersectObject(mesh, false)[0];
          const want = hit ? hit.point.y : -Infinity;
          const got = field.heightAt(x, z);
          if (hit ? Math.abs(got - want) > 1e-6 : got !== -Infinity) return false;
        }
        geometry.dispose();
        return true;
      }),
      { numRuns: 200 },
    );
    material.dispose();
  });

  // The owner's report (Dec 2): ashore on Last Light, the camera went inside the hill, because its
  // height was measured from sea level. Here the captain stands inland and the view is turned round
  // so the camera sits uphill of him, where the old 8.5 m camera was underground.
  it('ashore on Last Light, the camera stays above the hill and keeps him in view', () => {
    const home: Island = { id: 0, name: 'Last Light', kind: 'home', x: 0, z: 0, radius: WORLD.homeIslandRadius, seed: 12345 };
    const field = new HeightField(terrainOf(home));
    const surface = (x: number, z: number) => Math.max(0, field.heightAt(x, z));
    const listeners = new Map<string, (e: unknown) => void>();
    const element = { addEventListener: (type: string, f: (e: unknown) => void) => listeners.set(type, f), removeEventListener: () => {}, setPointerCapture: () => {} } as unknown as HTMLElement;
    const rig = new CameraRig(element, 16 / 9);
    rig.setView(0.34, 15);
    // He landed on the south shore and walked north, inland: the view looks inland (north).
    const captain = { x: 0, z: 14 };
    const view = Math.atan2(-captain.x, -captain.z);
    // Drag the view half round, so the camera is on the lighthouse's side of him.
    listeners.get('pointerdown')!({ clientX: 0, clientY: 0, pointerId: 1 });
    listeners.get('pointermove')!({ clientX: -Math.PI / 0.006, clientY: 0, pointerId: 1 });
    listeners.get('pointerup')!({ clientX: -Math.PI / 0.006, clientY: 0, pointerId: 1 });
    const y = surface(captain.x, captain.z);
    let t = 0;
    for (let k = 0; k < 120; k++) rig.update({ x: captain.x, z: captain.z, heading: view, speed: 0, y }, 1 / 60, (t += 1 / 60), 'chase', surface);
    const cam = rig.camera.position;
    // The old camera stood 15 sin 0.34 + 3.5 = 8.5 m above the sea, inside the hill here.
    expect(15 * Math.sin(0.34) + 3.5).toBeLessThan(surface(cam.x, cam.z) + 1.5);
    expect(cam.y).toBeGreaterThanOrEqual(surface(cam.x, cam.z) + 1.5);
    const run = Math.hypot(cam.x - captain.x, cam.z - captain.z);
    const chest = y + 2;
    for (let k = 1; k <= Math.ceil(run / 2); k++) {
      const f = k / Math.ceil(run / 2);
      expect(chest + (cam.y - chest) * f).toBeGreaterThanOrEqual(surface(captain.x + (cam.x - captain.x) * f, captain.z + (cam.z - captain.z) * f) + 1.5 - 1e-9);
    }
  });
});
