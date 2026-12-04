/**
 * Pumpkins (pumpkins spec): one jack-o'-lantern model, where Last Light's jack-o'-lanterns stand,
 * and how each kind of shot is drawn, so Cannon Towers fire pumpkins. Drawn only: nothing here
 * touches the simulation, so rules, rewards and replays don't change.
 */
import * as THREE from 'three';
import { CITADEL, HOME_LANDMARKS } from '../sim/balance';
import { citadelPieces, citadelStands } from '../sim/citadel';
import { MeshBuilder, placed } from './meshBuilder';

/** The pumpkins' numbers. They change only what is drawn, so they live here, not in balance.ts. Metres. */
export const PUMPKINS = {
  /** Round the lighthouse: between its 3 m base and the captain's `CAPTAIN.keepRadius`. */
  ringRadius: 3.75,
  ringCount: 6,
  /** The barracks yard's half-width and wall-top height above its base (garrisons.ts). */
  yardHalf: 4.2,
  yardWallTop: 1.53,
  /** Gate pumpkins stand this far in front of the citadel's south wall line, and this far either side of the door. */
  gateOut: 1.45,
  gateSide: 1.2,
  gateSize: 0.45,
  /** Inside the citadel, where the captain never goes: one in each corner of the courtyard, this far out on x and z. */
  courtyard: [4.6, 3.1],
  courtyardSize: 0.75,
  /** A wall-top spot whose surface is steeper than this (the normal's y) is skipped. */
  maxSlope: 0.8,
  /** Body radius of Last Light's pumpkins, on the ground and on walls. */
  groundSize: 0.8,
  wallSize: 0.6,
  /** A Cannon Tower's pumpkin shot: body radius and tumble speed (rad/s); at most `pool` in flight. */
  cannonPumpkinSize: 0.55,
  tumble: 9,
  pool: 120,
} as const;

/** Colours: lit pumpkins (in the props' lit material) and glowing ones (unlit, for Last Light and shots). */
const LOOKS = {
  lit: { body: '#E07A1F', stem: '#4A5A2A', face: '#FFD27A', faceShade: 1.25 },
  glowing: { body: '#A84E18', stem: '#3E4A22', face: '#FFD27A', faceShade: 2.2 },
} as const;

/**
 * Adds a pumpkin to `b`: a ribbed, squashed body of radius `size` sitting on (x, y, z), a stem and,
 * when `carved`, a lit face on the side `yaw` turns toward (three.js `rotation.y` of +Z).
 */
export function addPumpkin(b: MeshBuilder, x: number, y: number, z: number, size: number, yaw: number, carved: boolean, look: keyof typeof LOOKS = 'lit'): void {
  const colours = LOOKS[look];
  const body = new THREE.SphereGeometry(1, 10, 6);
  const position = body.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const px = position.getX(i);
    const pz = position.getZ(i);
    const ribs = 1 + 0.08 * Math.cos(Math.atan2(px, pz) * 10);
    position.setXYZ(i, px * ribs, position.getY(i) * 0.72, pz * ribs);
  }
  const lift = 0.72 * size;
  b.add(body, colours.body, placed([x, y + lift, z], [0, yaw, 0], size));
  b.add(new THREE.CylinderGeometry(0.09, 0.14, 0.4, 5), colours.stem, placed([x, y + lift + 0.82 * size, z], [0.15, yaw, 0.1], size));
  if (!carved) return;
  // The face, a little proud of the ribs so no rib hides it: diamond eyes and a mouth with two teeth.
  const out = 1.06;
  const face = (lx: number, ly: number, geometry: THREE.BufferGeometry, roll: number, colour: string, shade: number) => {
    const fx = x + (Math.sin(yaw) * out + Math.cos(yaw) * lx) * size;
    const fz = z + (Math.cos(yaw) * out - Math.sin(yaw) * lx) * size;
    b.add(geometry, colour, placed([fx, y + lift + ly * size, fz], [0, yaw, roll], size), shade);
  };
  face(-0.34, 0.2, new THREE.BoxGeometry(0.24, 0.24, 0.1), Math.PI / 4, colours.face, colours.faceShade);
  face(0.34, 0.2, new THREE.BoxGeometry(0.24, 0.24, 0.1), Math.PI / 4, colours.face, colours.faceShade);
  face(0, -0.2, new THREE.BoxGeometry(0.7, 0.16, 0.1), 0, colours.face, colours.faceShade);
  face(-0.14, -0.15, new THREE.BoxGeometry(0.1, 0.08, 0.12), 0, colours.body, 1);
  face(0.14, -0.25, new THREE.BoxGeometry(0.1, 0.08, 0.12), 0, colours.body, 1);
}

/** One of Last Light's jack-o'-lanterns, in metres from the keep, and what it stands on. */
export interface HomePumpkin {
  readonly x: number;
  readonly z: number;
  /** The way its face looks (three.js `rotation.y` of +Z). */
  readonly yaw: number;
  readonly size: number;
  /** The ground; the barracks yard's wall top; or the top of the citadel's mesh, found by the renderer. */
  readonly on: 'ground' | 'barracks' | 'citadel';
  /** True for the pumpkins that come with the citadel. */
  readonly castle: boolean;
}

const BARRACKS = HOME_LANDMARKS.find((l) => l.name === 'barracks')!;
/** The yard turns its gate (−X) toward the lighthouse, as `islands.ts` draws it. */
const YARD_YAW = Math.atan2(-BARRACKS.z, BARRACKS.x);

/** Where Last Light's jack-o'-lanterns stand at this home level. */
export function lastLightPumpkins(homeLevel: number): HomePumpkin[] {
  const out: HomePumpkin[] = [];
  for (let k = 0; k < PUMPKINS.ringCount; k++) {
    const a = ((k + 0.25) / PUMPKINS.ringCount) * Math.PI * 2;
    out.push({ x: Math.sin(a) * PUMPKINS.ringRadius, z: Math.cos(a) * PUMPKINS.ringRadius, yaw: a, size: PUMPKINS.groundSize, on: 'ground', castle: false });
  }
  const h = PUMPKINS.yardHalf;
  const c = Math.cos(YARD_YAW);
  const s = Math.sin(YARD_YAW);
  // Along the yard's walls, clear of its corner posts: the back wall, both sides, and the gate posts.
  for (const [lx, lz] of [[h, 0], [h, h * 0.62], [h, -h * 0.62], [0, h], [0, -h], [-h, 1.05], [-h, -1.05]] as const) {
    // three.js rotation.y maps (x, z) to (x cos + z sin, −x sin + z cos).
    const dx = lx * c + lz * s;
    const dz = -lx * s + lz * c;
    out.push({ x: BARRACKS.x + dx, z: BARRACKS.z + dz, yaw: Math.atan2(dx, dz), size: PUMPKINS.wallSize, on: 'barracks', castle: false });
  }
  if (citadelStands(homeLevel)) {
    for (const side of [-1, 1]) out.push({ x: side * PUMPKINS.gateSide, z: CITADEL.halfDepth + PUMPKINS.gateOut, yaw: 0, size: PUMPKINS.gateSize, on: 'ground', castle: true });
    const [cx, cz] = PUMPKINS.courtyard;
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const) {
      out.push({ x: sx * cx, z: sz * cz, yaw: Math.atan2(sx * cx, sz * cz), size: PUMPKINS.courtyardSize, on: 'ground', castle: true });
    }
    for (const p of citadelPieces()) if (p.kind === 'wall') out.push({ x: p.x, z: p.z, yaw: p.yaw, size: PUMPKINS.wallSize, on: 'citadel', castle: true });
  }
  return out;
}

export type ShotLook = 'pumpkin' | 'glow' | 'barrel' | 'dark';

/** How a shot of this kind is drawn: Cannon Towers' shots as pumpkins, the rest as before. */
export function shotLook(kind: string): ShotLook {
  if (kind === 'tower') return 'pumpkin';
  if (kind === 'barrel') return 'barrel';
  if (kind === 'salt' || kind === 'lantern' || kind === 'bolt' || kind === 'pumpkin' || kind === 'rocket') return 'glow';
  return 'dark';
}

/** A glowing jack-o'-lantern of radius 1 centred on the origin, facing +Z: the Cannon Tower's shot. */
export function cannonPumpkinGeometry(): THREE.BufferGeometry {
  const b = new MeshBuilder();
  addPumpkin(b, 0, -0.72, 0, 1, 0, true, 'glowing');
  return b.build();
}
