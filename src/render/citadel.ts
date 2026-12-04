/**
 * Last Light's citadel (base-building 5): vinish.dev's castle pieces (CC BY 4.0, baked by
 * scripts/bake-castle.mjs into flat colours) placed round the lighthouse and merged into one mesh,
 * so the whole castle costs one draw call (and one in the shadow pass). Drawn only.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITADEL } from '../sim/balance';
import { citadelPieces, type CitadelPiece } from '../sim/citadel';

const BASE = `${import.meta.env.BASE_URL}models/vinish/`;
const FILES: Readonly<Record<CitadelPiece['kind'], string>> = { tower: 'round-corner-tower.glb', wall: 'curtain-wall.glb', gate: 'square-wall-tower.glb' };
/** How far each piece reaches from its centre along its length and depth, in the models' own metres. */
const FOOTPRINT: Readonly<Record<CitadelPiece['kind'], readonly [number, number]>> = { tower: [4.2, 4.2], wall: [5.01, 2.4], gate: [10.01, 3.6] };
/** Pieces sink this far into the ground at their lowest point, so a slope never shows a gap under them. */
const SINK = 0.35;

let pieces: Promise<Record<CitadelPiece['kind'], THREE.BufferGeometry>> | null = null;

/** The three pieces' geometry: positions and colours, loaded once. */
function loadPieces(): Promise<Record<CitadelPiece['kind'], THREE.BufferGeometry>> {
  pieces ??= (async () => {
    const loader = new GLTFLoader();
    const entries = await Promise.all(
      (Object.keys(FILES) as Array<CitadelPiece['kind']>).map(async (kind) => {
        const gltf = await loader.loadAsync(BASE + FILES[kind]);
        const mesh = gltf.scene.getObjectByProperty('isMesh', true) as THREE.Mesh | undefined;
        if (!mesh) throw new Error(`${FILES[kind]} has no mesh`);
        return [kind, mesh.geometry] as const;
      }),
    );
    return Object.fromEntries(entries) as Record<CitadelPiece['kind'], THREE.BufferGeometry>;
  })();
  return pieces;
}

/**
 * The citadel as one geometry in Last Light's coordinates (metres from its keep), each piece set on
 * the lowest ground under its footprint. `groundAt` takes Last Light's own coordinates.
 */
export async function buildCitadel(groundAt: (x: number, z: number) => number): Promise<THREE.BufferGeometry> {
  const models = await loadPieces();
  const parts: THREE.BufferGeometry[] = [];
  for (const p of citadelPieces()) {
    const [along, across] = FOOTPRINT[p.kind];
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    let low = Infinity;
    for (const [lx, lz] of [[0, 0], [along, across], [along, -across], [-along, across], [-along, -across], [along, 0], [-along, 0]] as const) {
      // three.js rotation.y maps (x, z) to (x cos + z sin, −x sin + z cos).
      const x = p.x + (lx * c + lz * s) * CITADEL.scale;
      const z = p.z + (-lx * s + lz * c) * CITADEL.scale;
      low = Math.min(low, groundAt(x, z));
    }
    const g = models[p.kind].clone();
    // Keep only what the island's flat-shaded vertex-colour material reads.
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'color') g.deleteAttribute(name);
    g.scale(CITADEL.scale, CITADEL.scale, CITADEL.scale);
    g.rotateY(p.yaw);
    g.translate(p.x, low - SINK, p.z);
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error('The citadel pieces did not merge');
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}
